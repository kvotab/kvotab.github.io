#include "io/zip.hpp"

#include <algorithm>
#include <array>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <memory>
#include <stdexcept>

#ifdef KOMPARTMENT_HAVE_ZLIB
#include <zlib.h>
#endif

namespace kompartment {

namespace {

void put16(std::string& out, std::uint32_t v) {
    out.push_back(static_cast<char>(v & 0xff));
    out.push_back(static_cast<char>((v >> 8) & 0xff));
}
void put32(std::string& out, std::uint32_t v) {
    put16(out, v & 0xffff);
    put16(out, (v >> 16) & 0xffff);
}

#ifdef KOMPARTMENT_HAVE_ZLIB
// The most zlib takes or gives in one go: its lengths are `unsigned int`.
constexpr std::size_t ZLIB_MOST = std::size_t{1} << 30;
#endif

/// Where an archive goes as it is written: kept in memory, or into a file.
class Sink {
public:
    virtual ~Sink() = default;
    virtual void put(const char* data, std::size_t size) = 0;
    void put(const std::string& bytes) { put(bytes.data(), bytes.size()); }
    std::uint64_t at() const { return at_; }

protected:
    std::uint64_t at_ = 0;
};

class StringSink final : public Sink {
public:
    using Sink::put;
    std::string bytes;
    void put(const char* data, std::size_t size) override {
        bytes.append(data, size);
        at_ += size;
    }
};

class FileSink final : public Sink {
public:
    using Sink::put;
    explicit FileSink(const std::string& path) : path_(path), out_(path, std::ios::binary | std::ios::trunc) {
        if (!out_) throw std::runtime_error("Cannot write " + path);
    }
    void put(const char* data, std::size_t size) override {
        out_.write(data, static_cast<std::streamsize>(size));
        if (!out_) throw std::runtime_error("Cannot write " + path_);
        at_ += size;
    }
    void close() {
        out_.close();
        if (!out_) throw std::runtime_error("Cannot write " + path_);
    }

private:
    std::string path_;
    std::ofstream out_;
};

/// Each piece of an entry, and a refusal where its pieces are not the size it said it is: an
/// archive whose headers say other lengths than its data has is read wrong by every reader.
void read_whole(const ZipSource& e, const ZipSource::Put& put) {
    std::uint64_t seen = 0;
    e.each([&](const char* data, std::size_t size) {
        // An empty vector's data may be null, and zlib takes a null piece for a new sum.
        if (size == 0) return;
        seen += size;
        put(data, size);
    });
    if (seen != e.size)
        throw std::logic_error("'" + e.name + "' gave " + std::to_string(seen) + " bytes, not the " + std::to_string(e.size) + " it said it has");
}

/// The entry deflated a piece at a time into `packed`, and its check sum on the way. False,
/// and `packed` empty, where this build has no zlib, where zlib failed, and where the deflated
/// bytes come to as many as the entry's own -- it is stored then, and deflating the rest of it
/// would be time thrown away.
bool deflate_source(const ZipSource& e, std::string& packed, std::uint32_t& crc, int level = 6) {
#ifdef KOMPARTMENT_HAVE_ZLIB
    z_stream s{};
    if (deflateInit2(&s, level, Z_DEFLATED, -15, 8, Z_DEFAULT_STRATEGY) != Z_OK) return false;
    // At most as large as the entry, or it is not kept: never grown past it.
    packed.reserve(static_cast<std::size_t>(e.size));
    std::array<unsigned char, 1 << 16> out{};
    bool ok = true, larger = false;
    crc = 0;
    // What deflate has made so far, taken out until it has no more to give for now.
    auto drain = [&](int flush) {
        int rc = Z_OK;
        do {
            s.next_out = out.data();
            s.avail_out = static_cast<uInt>(out.size());
            rc = deflate(&s, flush);
            if (rc == Z_STREAM_ERROR) {
                ok = false;
                return rc;
            }
            packed.append(reinterpret_cast<const char*>(out.data()), out.size() - s.avail_out);
            if (packed.size() >= e.size) {
                larger = true;
                return rc;
            }
        } while (flush == Z_FINISH ? rc == Z_OK : s.avail_out == 0);
        return rc;
    };
    try {
        read_whole(e, [&](const char* data, std::size_t size) {
            if (!ok || larger) return;
            crc = crc32_more(crc, data, size);
            while (size > 0 && ok && !larger) {
                const std::size_t take = std::min(size, ZLIB_MOST);
                s.next_in = reinterpret_cast<Bytef*>(const_cast<char*>(data));
                s.avail_in = static_cast<uInt>(take);
                drain(Z_NO_FLUSH);
                data += take;
                size -= take;
            }
        });
    } catch (...) {
        deflateEnd(&s);
        throw;
    }
    int rc = Z_STREAM_ERROR;
    if (ok && !larger) {
        s.next_in = nullptr;
        s.avail_in = 0;
        rc = drain(Z_FINISH);
    }
    deflateEnd(&s);
    if (!ok || larger || rc != Z_STREAM_END) {
        packed = std::string();
        return false;
    }
    return true;
#else
    (void)e;
    (void)packed;
    (void)crc;
    (void)level;
    return false;
#endif
}

/// The archive into `sink`, an entry at a time (`zip_archive`).
void write_entries(Sink& sink, const std::vector<ZipSource>& entries, bool compress, double modified, std::uint64_t inflate_limit) {
    // The count is 16 bits in the end record.
    if (entries.size() > 0xffff) throw std::runtime_error(std::to_string(entries.size()) + " entries need ZIP64");
    // A date and time as a ZIP entry carries them: MS-DOS, local time, no year before 1980.
    std::time_t when = static_cast<std::time_t>(modified);
    std::tm tm{};
#if defined(_WIN32)
    localtime_s(&tm, &when);
#else
    localtime_r(&when, &tm);
#endif
    int year = std::max(1980, tm.tm_year + 1900);
    std::uint32_t date = static_cast<std::uint32_t>(((year - 1980) << 9) | ((tm.tm_mon + 1) << 5) | std::max(1, tm.tm_mday)) & 0xffff;
    std::uint32_t time = static_cast<std::uint32_t>((tm.tm_hour << 11) | (tm.tm_min << 5) | (tm.tm_sec >> 1)) & 0xffff;
    std::string central;
    std::uint32_t count = 0;
    std::uint64_t inflated = 0;
    for (const ZipSource& e : entries) {
        if (e.size > 0xffffffffull) throw std::runtime_error("'" + e.name + "' is " + std::to_string(e.size) + " bytes, which needs ZIP64");
        bool fits = inflated + e.size <= inflate_limit;
        std::string packed;
        std::uint32_t crc = 0;
        const bool summed = compress && fits && deflate_source(e, packed, crc);
        bool use = summed && packed.size() < e.size;
        if (use) inflated += e.size;
        const std::uint64_t data_size = use ? packed.size() : e.size;
        const std::uint64_t offset = sink.at();
        // Where the next entry or the directory starts is 32 bits in the headers, and a number
        // past them would be written as something else entirely. Said before a stored entry is
        // read: its size is known, and a gigabyte read to be refused is time.
        if (offset + 30 + e.name.size() + data_size > 0xffffffffull)
            throw std::runtime_error("the archive would be larger than 4 GB, which needs ZIP64");
        // Stored: read once for its check sum, since the header that carries it comes first,
        // and once more to be written (from the start: a deflate given up on summed only a part).
        if (!summed) {
            crc = 0;
            read_whole(e, [&](const char* data, std::size_t size) { crc = crc32_more(crc, data, size); });
        }
        std::uint32_t method = use ? 8 : 0;
        std::string head;
        put32(head, 0x04034b50);
        put16(head, 20);
        put16(head, 0x0800);
        put16(head, method);
        put16(head, time);
        put16(head, date);
        put32(head, crc);
        put32(head, static_cast<std::uint32_t>(data_size));
        put32(head, static_cast<std::uint32_t>(e.size));
        put16(head, static_cast<std::uint32_t>(e.name.size()));
        put16(head, 0);
        head += e.name;
        sink.put(head);
        if (use) sink.put(packed);
        else read_whole(e, [&](const char* data, std::size_t size) { sink.put(data, size); });
        put32(central, 0x02014b50);
        put16(central, 20);
        put16(central, 20);
        put16(central, 0x0800);
        put16(central, method);
        put16(central, time);
        put16(central, date);
        put32(central, crc);
        put32(central, static_cast<std::uint32_t>(data_size));
        put32(central, static_cast<std::uint32_t>(e.size));
        put16(central, static_cast<std::uint32_t>(e.name.size()));
        put16(central, 0);
        put16(central, 0);
        put16(central, 0);
        put16(central, 0);
        put32(central, 0);
        put32(central, static_cast<std::uint32_t>(offset));
        central += e.name;
        count++;
    }
    std::uint32_t cd_offset = static_cast<std::uint32_t>(sink.at());
    std::string end;
    put32(end, 0x06054b50);
    put16(end, 0);
    put16(end, 0);
    put16(end, count);
    put16(end, count);
    put32(end, static_cast<std::uint32_t>(central.size()));
    put32(end, cd_offset);
    put16(end, 0);
    sink.put(central);
    sink.put(end);
}

}  // namespace

std::uint32_t crc32_more(std::uint32_t crc, const char* data, std::size_t size) {
#ifdef KOMPARTMENT_HAVE_ZLIB
    // zlib's: the same sum, and many times quicker over a run's gigabyte of states.
    while (size > 0) {
        const std::size_t take = std::min(size, ZLIB_MOST);
        crc = static_cast<std::uint32_t>(::crc32(crc, reinterpret_cast<const Bytef*>(data), static_cast<uInt>(take)));
        data += take;
        size -= take;
    }
    return crc;
#else
    static const std::array<std::uint32_t, 256> table = [] {
        std::array<std::uint32_t, 256> t{};
        for (std::uint32_t i = 0; i < 256; i++) {
            std::uint32_t c = i;
            for (int k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320u ^ (c >> 1) : c >> 1;
            t[i] = c;
        }
        return t;
    }();
    std::uint32_t c = crc ^ 0xffffffffu;
    const auto* p = reinterpret_cast<const unsigned char*>(data);
    for (std::size_t i = 0; i < size; i++) c = table[(c ^ p[i]) & 0xff] ^ (c >> 8);
    return c ^ 0xffffffffu;
#endif
}

std::uint32_t crc32(const std::string& bytes) { return crc32_more(0, bytes.data(), bytes.size()); }

std::string deflate_bytes(const std::string& raw, int level) {
#ifdef KOMPARTMENT_HAVE_ZLIB
    z_stream s{};
    if (deflateInit2(&s, level, Z_DEFLATED, -15, 8, Z_DEFAULT_STRATEGY) != Z_OK) return "";
    std::string out;
    out.resize(deflateBound(&s, static_cast<uLong>(raw.size())));
    s.next_in = reinterpret_cast<Bytef*>(const_cast<char*>(raw.data()));
    s.avail_in = static_cast<uInt>(raw.size());
    s.next_out = reinterpret_cast<Bytef*>(out.data());
    s.avail_out = static_cast<uInt>(out.size());
    int rc = deflate(&s, Z_FINISH);
    std::size_t made = s.total_out;
    deflateEnd(&s);
    if (rc != Z_STREAM_END) return "";
    out.resize(made);
    return out;
#else
    (void)raw;
    (void)level;
    return "";
#endif
}

ZipSource zip_bytes(std::string name, std::string bytes) {
    auto held = std::make_shared<const std::string>(std::move(bytes));
    ZipSource s;
    s.name = std::move(name);
    s.size = held->size();
    s.each = [held](const ZipSource::Put& put) { put(held->data(), held->size()); };
    return s;
}

ZipSource zip_view(std::string name, const char* data, std::size_t size) {
    ZipSource s;
    s.name = std::move(name);
    s.size = size;
    s.each = [data, size](const ZipSource::Put& put) { put(data, size); };
    return s;
}

std::string zip_archive(const std::vector<ZipSource>& entries, bool compress, double modified, std::uint64_t inflate_limit) {
    StringSink sink;
    write_entries(sink, entries, compress, modified, inflate_limit);
    return std::move(sink.bytes);
}

std::string zip_archive(const std::vector<std::pair<std::string, std::string>>& entries, bool compress, double modified,
                        std::uint64_t inflate_limit) {
    std::vector<ZipSource> sources;
    sources.reserve(entries.size());
    for (const auto& [name, bytes] : entries) sources.push_back(zip_view(name, bytes.data(), bytes.size()));
    return zip_archive(sources, compress, modified, inflate_limit);
}

void write_zip(const std::string& path, const std::vector<ZipSource>& entries, bool compress, double modified,
               std::uint64_t inflate_limit) {
    // Opened first: a file that cannot be opened is not this writer's to remove.
    auto sink = std::make_unique<FileSink>(path);
    try {
        write_entries(*sink, entries, compress, modified, inflate_limit);
        sink->close();
    } catch (...) {
        sink.reset();
        std::error_code ignored;
        std::filesystem::remove(path, ignored);
        throw;
    }
}

}  // namespace kompartment
