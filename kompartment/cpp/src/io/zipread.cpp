#include "io/zipread.hpp"

#include <algorithm>
#include <cmath>
#include <memory>
#include <string_view>

#include "importers/inflate.hpp"

#ifdef KOMPARTMENT_HAVE_ZLIB
#include <zlib.h>
#endif

namespace kompartment {

namespace {

std::uint32_t le16(const unsigned char* p) { return static_cast<std::uint32_t>(p[0]) | (static_cast<std::uint32_t>(p[1]) << 8); }
std::uint32_t le32(const unsigned char* p) { return le16(p) | (le16(p + 2) << 16); }

/// Megabytes, as the application rounds them in what it says (`Math.round(n / 1048576)`).
std::string mb(std::uint64_t n) { return std::to_string(static_cast<long long>(std::floor(static_cast<double>(n) / 1048576.0 + 0.5))); }

/// How much is read or inflated at a time.
constexpr std::size_t PIECE = std::size_t{1} << 22;

const char* const NO_ZIP64 = "This archive needs ZIP64, which no results file does: it is not one this application wrote.";

}  // namespace

ZipReader::ZipReader(const std::string& path) : in_(path, std::ios::binary) {
    if (!in_) throw DatasetError("The file to open is not there to be read.");
    in_.seekg(0, std::ios::end);
    file_size_ = static_cast<std::uint64_t>(in_.tellg());
    // The end record sits in the last 64 KB, after a comment of its own.
    const std::uint64_t from = file_size_ > 0x10000 + 22 ? file_size_ - 0x10000 - 22 : 0;
    std::string tail(static_cast<std::size_t>(file_size_ - from), '\0');
    read_at(from, tail.data(), tail.size());
    const auto* t = reinterpret_cast<const unsigned char*>(tail.data());
    std::int64_t end = -1;
    for (std::int64_t p = static_cast<std::int64_t>(tail.size()) - 22; p >= 0; p--) {
        if (le32(t + p) == 0x06054b50) {
            end = p;
            break;
        }
    }
    if (end < 0) throw DatasetError("This does not look like a ZIP archive.");
    const std::uint64_t count = le16(t + end + 10);
    const std::uint64_t cd_size = le32(t + end + 12);
    const std::uint64_t cd_at = le32(t + end + 16);
    if (count == 0xffff || cd_size == 0xffffffff || cd_at == 0xffffffff) throw DatasetError(NO_ZIP64);
    if (cd_at + cd_size > from + static_cast<std::uint64_t>(end)) throw DatasetError("The central directory is damaged");
    std::string cd(static_cast<std::size_t>(cd_size), '\0');
    read_at(cd_at, cd.data(), cd.size());
    const auto* c = reinterpret_cast<const unsigned char*>(cd.data());
    std::uint64_t p = 0;
    for (std::uint64_t i = 0; i < count; i++) {
        if (p + 46 > cd_size || le32(c + p) != 0x02014b50) throw DatasetError("The central directory is damaged");
        const std::uint32_t flags = le16(c + p + 8);
        Entry e;
        e.method = le16(c + p + 10);
        e.packed = le32(c + p + 20);
        e.size = le32(c + p + 24);
        const std::uint64_t name_len = le16(c + p + 28), extra_len = le16(c + p + 30), comment_len = le16(c + p + 32);
        e.local = le32(c + p + 42);
        if (p + 46 + name_len + extra_len + comment_len > cd_size)
            throw DatasetError("The central directory runs past the end of this " + std::to_string(file_size_) + "-byte archive");
        e.name.assign(cd.data() + p + 46, static_cast<std::size_t>(name_len));
        p += 46 + name_len + extra_len + comment_len;
        if (flags & 1) throw DatasetError("'" + e.name + "' is encrypted.");
        if (e.packed == 0xffffffff || e.size == 0xffffffff || e.local == 0xffffffff) throw DatasetError(NO_ZIP64);
        if (e.method == 0 && e.packed != e.size) {
            throw DatasetError("'" + e.name + "' is stored, and says it is " + std::to_string(e.size) + " bytes and takes " +
                               std::to_string(e.packed) + "; the archive is damaged.");
        }
        if (!e.name.empty() && e.name.back() == '/') continue;
        entries_.push_back(std::move(e));
    }
}

const ZipReader::Entry* ZipReader::find(const std::string& name) const {
    for (auto it = entries_.rbegin(); it != entries_.rend(); ++it)
        if (it->name == name) return &*it;
    return nullptr;
}

bool ZipReader::has(const std::string& name) const { return find(name) != nullptr; }

std::uint64_t ZipReader::size(const std::string& name) const {
    const Entry* e = find(name);
    return e ? e->size : 0;
}

void ZipReader::read_at(std::uint64_t at, char* into, std::size_t count) {
    in_.clear();
    in_.seekg(static_cast<std::streamoff>(at));
    in_.read(into, static_cast<std::streamsize>(count));
    if (static_cast<std::size_t>(in_.gcount()) != count)
        throw DatasetError("The file stops short of what its directory says: it is damaged, or still being written.");
}

std::uint64_t ZipReader::data_at(const Entry& e) {
    if (e.local + 30 > file_size_) {
        throw DatasetError("'" + e.name + "' says its data begins at byte " + std::to_string(e.local) + ", which is outside this " +
                           std::to_string(file_size_) + "-byte archive.");
    }
    unsigned char head[30];
    read_at(e.local, reinterpret_cast<char*>(head), sizeof head);
    if (le32(head) != 0x04034b50) throw DatasetError("The local header for '" + e.name + "' is damaged");
    const std::uint64_t at = e.local + 30 + le16(head + 26) + le16(head + 28);
    if (at > file_size_ || e.packed > file_size_ - at) {
        throw DatasetError("'" + e.name + "' claims " + std::to_string(e.packed) + " bytes from " + std::to_string(at) +
                           ", which runs past the end of this " + std::to_string(file_size_) + "-byte archive.");
    }
    return at;
}

std::string ZipReader::read(const std::string& name) {
    std::string out;
    out.reserve(static_cast<std::size_t>(size(name)));
    each(name, [&](const char* data, std::size_t n) { out.append(data, n); });
    return out;
}

void ZipReader::check(const std::string& name) {
    const Entry* found = find(name);
    if (!found) throw DatasetError("The archive holds no '" + name + "'.");
    const Entry& e = *found;
    data_at(e);
    if (e.method != 0 && e.method != 8) {
        throw DatasetError("'" + name + "' uses compression method " + std::to_string(e.method) +
                           ", which is not supported (only stored and deflate are).");
    }
    // The allowance, as the application's reader keeps it: refused on what the directory says,
    // before a byte is inflated.
    if (e.method == 8 && e.size > INFLATE_ALLOWANCE) {
        throw DatasetError("'" + name + "' says it expands to " + mb(e.size) + " MB, past the " + mb(INFLATE_ALLOWANCE) +
                           " MB this reader will decompress. No real model is that large.");
    }
    if (e.method == 8 && inflated_ + e.size > INFLATE_ALLOWANCE) {
        throw DatasetError("'" + name + "' takes this archive past the " + mb(INFLATE_ALLOWANCE) + " MB this reader will decompress in total: " +
                           mb(inflated_) + " MB have come out already and this entry adds " + mb(e.size) +
                           " more. No real project expands that far, so the archive is either damaged or built to exhaust memory.");
    }
}

void ZipReader::each(const std::string& name, const std::function<void(const char*, std::size_t)>& put) {
    check(name);
    const Entry& e = *find(name);
    const std::uint64_t at = data_at(e);
    if (e.method == 0) {
        std::unique_ptr<char[]> buf(new char[PIECE]);
        for (std::uint64_t done = 0; done < e.packed;) {
            const std::size_t n = static_cast<std::size_t>(std::min<std::uint64_t>(PIECE, e.packed - done));
            read_at(at + done, buf.get(), n);
            put(buf.get(), n);
            done += n;
        }
        return;
    }
    // Deflated, within the allowance (`check`), which it is charged to now.
    inflated_ += e.size;
    std::uint64_t total = 0;
    auto damaged = [&](const std::string& why) { return DatasetError("Could not decompress '" + name + "': " + why); };
    auto as_said = [&] {
        if (total != e.size) {
            throw DatasetError("'" + name + "' inflated to " + std::to_string(total) + " bytes but the directory says " + std::to_string(e.size) +
                               "; the archive looks damaged.");
        }
    };
#ifdef KOMPARTMENT_HAVE_ZLIB
    z_stream z{};
    if (inflateInit2(&z, -15) != Z_OK) throw damaged("zlib would not start");
    std::unique_ptr<z_stream, void (*)(z_stream*)> ending(&z, [](z_stream* s) { inflateEnd(s); });
    std::unique_ptr<char[]> packed(new char[PIECE]);
    std::unique_ptr<char[]> out(new char[PIECE]);
    std::uint64_t read = 0;
    for (;;) {
        if (z.avail_in == 0 && read < e.packed) {
            const std::size_t n = static_cast<std::size_t>(std::min<std::uint64_t>(PIECE, e.packed - read));
            read_at(at + read, packed.get(), n);
            read += n;
            z.next_in = reinterpret_cast<Bytef*>(packed.get());
            z.avail_in = static_cast<uInt>(n);
        }
        z.next_out = reinterpret_cast<Bytef*>(out.get());
        z.avail_out = static_cast<uInt>(PIECE);
        const int r = inflate(&z, Z_NO_FLUSH);
        const std::size_t n = PIECE - z.avail_out;
        total += n;
        if (total > e.size) as_said();
        if (n) put(out.get(), n);
        if (r == Z_STREAM_END) break;
        // Nothing more could be done: with room to write into, there was nothing left to read.
        if (r == Z_BUF_ERROR) {
            if (z.avail_in == 0 && read == e.packed) throw damaged("the data stops short");
            continue;
        }
        if (r != Z_OK) throw damaged(z.msg ? z.msg : "the data is damaged");
    }
    as_said();
#else
    std::string packed(static_cast<std::size_t>(e.packed), '\0');
    read_at(at, packed.data(), packed.size());
    eco::InflateResult got = eco::raw_inflate(packed, static_cast<std::size_t>(e.size), static_cast<std::size_t>(e.size));
    if (got.damage) throw damaged(*got.damage);
    total = got.out.size();
    as_said();
    put(got.out.data(), got.out.size());
#endif
}

}  // namespace kompartment
