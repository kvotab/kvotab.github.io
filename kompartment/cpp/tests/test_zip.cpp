// The ZIP writer (src/io/zip.cpp), and the archives written with it as they are made
// (`write_zip`, `write_dataset_archive`, `write_sample_archive`): the bytes of the archive made
// whole in memory, and the bytes the writer made before it wrote as it goes -- kept here as it
// was (`whole_zip`, with the check sum it took a byte at a time) -- whatever pieces an entry is
// handed over in.

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <ctime>
#include <filesystem>
#include <random>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#ifdef KOMPARTMENT_HAVE_ZLIB
#include <zlib.h>
#endif

#include "check.hpp"
#include "engine/probabilistic.hpp"
#include "engine/project.hpp"
#include "engine/runner.hpp"
#include "io/dataset.hpp"
#include "io/sample.hpp"
#include "io/zip.hpp"
#include "util/json.hpp"

using namespace kompartment;
namespace fs = std::filesystem;

namespace {

void put16(std::string& out, std::uint32_t v) {
    out.push_back(static_cast<char>(v & 0xff));
    out.push_back(static_cast<char>((v >> 8) & 0xff));
}
void put32(std::string& out, std::uint32_t v) {
    put16(out, v & 0xffff);
    put16(out, (v >> 16) & 0xffff);
}

/// The check sum as the writer took it before: a byte at a time, from a table.
std::uint32_t table_crc32(const std::string& bytes) {
    static const auto table = [] {
        std::vector<std::uint32_t> t(256);
        for (std::uint32_t i = 0; i < 256; i++) {
            std::uint32_t c = i;
            for (int k = 0; k < 8; k++) c = (c & 1) ? 0xedb88320u ^ (c >> 1) : c >> 1;
            t[i] = c;
        }
        return t;
    }();
    std::uint32_t c = 0xffffffffu;
    for (unsigned char b : bytes) c = table[(c ^ b) & 0xff] ^ (c >> 8);
    return c ^ 0xffffffffu;
}

/// The writer as it was before it wrote as it goes: every entry whole, deflated in one go.
std::string whole_zip(const std::vector<std::pair<std::string, std::string>>& entries, bool compress, double modified,
                      std::uint64_t inflate_limit) {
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
    std::string io, central;
    std::uint32_t count = 0;
    std::uint64_t inflated = 0;
    for (const auto& [name, raw] : entries) {
        bool fits = inflated + raw.size() <= inflate_limit;
        std::string packed = (compress && fits) ? deflate_bytes(raw) : std::string();
        bool use = !packed.empty() && packed.size() < raw.size();
        if (use) inflated += raw.size();
        const std::string& data = use ? packed : raw;
        std::uint32_t method = use ? 8 : 0;
        std::uint32_t crc = table_crc32(raw);
        std::uint32_t offset = static_cast<std::uint32_t>(io.size());
        put32(io, 0x04034b50);
        put16(io, 20);
        put16(io, 0x0800);
        put16(io, method);
        put16(io, time);
        put16(io, date);
        put32(io, crc);
        put32(io, static_cast<std::uint32_t>(data.size()));
        put32(io, static_cast<std::uint32_t>(raw.size()));
        put16(io, static_cast<std::uint32_t>(name.size()));
        put16(io, 0);
        io += name;
        io += data;
        put32(central, 0x02014b50);
        put16(central, 20);
        put16(central, 20);
        put16(central, 0x0800);
        put16(central, method);
        put16(central, time);
        put16(central, date);
        put32(central, crc);
        put32(central, static_cast<std::uint32_t>(data.size()));
        put32(central, static_cast<std::uint32_t>(raw.size()));
        put16(central, static_cast<std::uint32_t>(name.size()));
        put16(central, 0);
        put16(central, 0);
        put16(central, 0);
        put16(central, 0);
        put32(central, 0);
        put32(central, offset);
        central += name;
        count++;
    }
    std::uint32_t cd_offset = static_cast<std::uint32_t>(io.size());
    io += central;
    put32(io, 0x06054b50);
    put16(io, 0);
    put16(io, 0);
    put16(io, count);
    put16(io, count);
    put32(io, static_cast<std::uint32_t>(central.size()));
    put32(io, cd_offset);
    put16(io, 0);
    return io;
}

/// An entry handed over `piece` bytes at a time (the last piece shorter). `bytes` must outlive it.
ZipSource in_pieces(const std::string& name, const std::string& bytes, std::size_t piece) {
    ZipSource s;
    s.name = name;
    s.size = bytes.size();
    const std::string* held = &bytes;
    s.each = [held, piece](const ZipSource::Put& put) {
        for (std::size_t at = 0; at < held->size(); at += piece) put(held->data() + at, std::min(piece, held->size() - at));
    };
    return s;
}

std::uint32_t u16(const std::string& zip, std::size_t at) {
    return static_cast<std::uint32_t>(static_cast<unsigned char>(zip[at]) | static_cast<unsigned char>(zip[at + 1]) << 8);
}
std::uint32_t u32(const std::string& zip, std::size_t at) { return u16(zip, at) | u16(zip, at + 2) << 16; }

/// Each entry's name and how it is kept -- 0 stored, 8 deflated -- from its local header.
std::vector<std::pair<std::string, std::uint32_t>> methods_of(const std::string& zip) {
    std::vector<std::pair<std::string, std::uint32_t>> out;
    for (std::size_t at = 0; at + 30 <= zip.size() && u32(zip, at) == 0x04034b50;) {
        const std::uint32_t method = u16(zip, at + 8), packed = u32(zip, at + 18), name_len = u16(zip, at + 26), extra = u16(zip, at + 28);
        out.emplace_back(zip.substr(at + 30, name_len), method);
        at += 30 + name_len + extra + packed;
    }
    return out;
}

/// One entry's bytes, inflated where it is deflated; empty when it is not there.
std::string entry_of(const std::string& zip, const std::string& name) {
    for (std::size_t at = 0; at + 30 <= zip.size() && u32(zip, at) == 0x04034b50;) {
        const std::uint32_t method = u16(zip, at + 8), packed = u32(zip, at + 18), size = u32(zip, at + 22), name_len = u16(zip, at + 26),
                            extra = u16(zip, at + 28);
        const std::size_t data = at + 30 + name_len + extra;
        if (zip.compare(at + 30, name_len, name) == 0) {
            if (method == 0) return zip.substr(data, size);
#ifdef KOMPARTMENT_HAVE_ZLIB
            std::string out(size, '\0');
            z_stream zs{};
            if (inflateInit2(&zs, -MAX_WBITS) != Z_OK) return "";
            zs.next_in = reinterpret_cast<Bytef*>(const_cast<char*>(zip.data() + data));
            zs.avail_in = packed;
            zs.next_out = reinterpret_cast<Bytef*>(out.data());
            zs.avail_out = size;
            const int done = inflate(&zs, Z_FINISH);
            inflateEnd(&zs);
            return done == Z_STREAM_END ? out : "";
#else
            return "";
#endif
        }
        at = data + packed;
    }
    return "";
}

/// A smooth series of doubles, which deflate makes a little smaller, as a run's states.
std::string smooth_doubles(std::size_t n) {
    std::string out(n * 8, '\0');
    for (std::size_t k = 0; k < n; k++) {
        const double v = std::exp(-static_cast<double>(k) / 5000.0) * (1 + 1e-3 * std::sin(static_cast<double>(k)));
        std::memcpy(out.data() + k * 8, &v, 8);
    }
    return out;
}

/// Bytes deflate cannot make smaller.
std::string random_bytes(std::size_t n, unsigned seed) {
    std::mt19937 gen(seed);
    std::string out(n, '\0');
    for (char& c : out) c = static_cast<char>(gen() & 0xff);
    return out;
}

template <typename T>
std::string bytes_of(const std::vector<T>& v) {
    return std::string(reinterpret_cast<const char*>(v.data()), v.size() * sizeof(T));
}

/// What a call says when it throws, or "" when it does not.
template <typename F>
std::string refusal(F&& f) {
    try {
        f();
    } catch (const std::exception& e) {
        return e.what();
    }
    return "";
}

}  // namespace

int main() {
    std::random_device seed;
    const fs::path scratch = fs::temp_directory_path() / ("kompartment-test-zip-" + std::to_string(seed()));
    fs::create_directories(scratch);
    const std::string written = (scratch / "written.zip").string();

    // The check sum: the standard one, zlib's where there is zlib, carried on over pieces.
    CHECK_EQ(crc32("123456789"), 0xcbf43926u);
    CHECK_EQ(crc32(""), 0u);
    {
        const std::string data = random_bytes(100003, 7);
        CHECK_EQ(crc32(data), table_crc32(data));
        for (std::size_t piece : {std::size_t{1}, std::size_t{3}, std::size_t{977}, std::size_t{65536}}) {
            std::uint32_t c = 0;
            for (std::size_t at = 0; at < data.size(); at += piece) c = crc32_more(c, data.data() + at, std::min(piece, data.size() - at));
            CHECK_MSG(c == crc32(data), "the check sum carried on over pieces of " + std::to_string(piece));
        }
        CHECK_EQ(crc32_more(crc32(data), data.data(), 0), crc32(data));
    }

    // Entries handed over in pieces: the bytes the writer made of them whole before, and the same
    // written to a file -- deflated or not, under the reader's allowance or past it.
    const std::string smooth = smooth_doubles(40000);
    const std::string noise = random_bytes(100000, 3);
    const std::string zeros(200000, '\0');
    const std::string mixed = smooth.substr(0, 100000) + noise.substr(0, 50000) + zeros.substr(0, 100000) + smooth.substr(100000);
    std::string model = "{\n  \"name\": \"A model\",\n  \"compartments\": [";
    for (int k = 0; k < 40; k++) model += std::string(k ? "," : "") + "\n    {\"name\": \"C" + std::to_string(k) + "\", \"initial\": 0}";
    model += "\n  ]\n}";
    const std::vector<std::pair<std::string, std::string>> whole = {
        {"a-model.json", model}, {"results/empty.f64", ""},      {"results/one", "x"},          {"results/smooth.f64", smooth},
        {"results/noise", noise}, {"results/zeros.f64", zeros}, {"results/mixed.f64", mixed},
    };
    const double modified = 1700000000;
    for (std::size_t piece : {std::size_t{1}, std::size_t{7}, std::size_t{4096}, std::size_t{65536}, std::size_t{1} << 20}) {
        std::vector<ZipSource> sources;
        for (const auto& [name, bytes] : whole) sources.push_back(in_pieces(name, bytes, piece));
        for (bool compress : {true, false})
            for (std::uint64_t limit : {std::uint64_t{256} << 20, std::uint64_t{500000}, std::uint64_t{0}}) {
                if (piece < 4096 && !(compress && limit == (std::uint64_t{256} << 20))) continue;   // a byte at a time is slow: once
                const std::string before = whole_zip(whole, compress, modified, limit);
                const std::string what = "pieces of " + std::to_string(piece) + (compress ? ", deflated" : ", stored") + ", limit " + std::to_string(limit);
                CHECK_MSG(zip_archive(sources, compress, modified, limit) == before, "in memory, as before: " + what);
                write_zip(written, sources, compress, modified, limit);
                CHECK_MSG(check::read_file(written) == before, "written as it goes, as before: " + what);
            }
    }
    CHECK(zip_archive(whole) == whole_zip(whole, true, 0, std::uint64_t{256} << 20));

    // Which entries are deflated: those deflate makes smaller, while the deflated total stays
    // within the reader's allowance -- the empty one, a byte, and noise are stored.
    {
        const auto methods = methods_of(zip_archive(whole, true, 0, 300000));
        const std::vector<std::pair<std::string, std::uint32_t>> want = {
            {"a-model.json", 8}, {"results/empty.f64", 0}, {"results/one", 0}, {"results/smooth.f64", 0},
            {"results/noise", 0}, {"results/zeros.f64", 8}, {"results/mixed.f64", 0},
        };
        // smooth (320,000 bytes) would pass 300,000 with the model: stored; zeros fit after it.
        CHECK(methods == want);
        const auto all = methods_of(zip_archive(whole, true, 0, std::uint64_t{256} << 20));
        CHECK(all.size() == whole.size() && all[3].second == 8 && all[6].second == 8 && all[4].second == 0);
        for (const auto& [name, bytes] : whole) CHECK_MSG(entry_of(zip_archive(whole), name) == bytes, "read back: " + name);
    }

    // Refused: an entry or an archive past 4 GB, which needs ZIP64, before it is read; an entry
    // whose pieces are not the size it said; and a file that could not be written whole is not
    // left behind.
    {
        auto unread = [](std::uint64_t size) {
            ZipSource s;
            s.name = "results/y.f64";
            s.size = size;
            s.each = [](const ZipSource::Put&) { throw std::logic_error("read"); };
            return s;
        };
        const std::string past = refusal([&] { zip_archive(std::vector<ZipSource>{unread(0x100000000ull)}); });
        CHECK_MSG(past.find("is 4294967296 bytes, which needs ZIP64") != std::string::npos, "an entry past 4 GB: " + past);
        const std::string archive = refusal([&] { zip_archive(std::vector<ZipSource>{zip_bytes("m.json", "{}"), unread(0xffffffffull - 40)}); });
        CHECK_MSG(archive == "the archive would be larger than 4 GB, which needs ZIP64", "an archive past 4 GB: " + archive);
        ZipSource short_one = in_pieces("results/t.f64", smooth, 4096);
        short_one.size += 8;
        const std::string mismatch = refusal([&] { write_zip(written, {zip_bytes("m.json", "{}"), short_one}); });
        CHECK_MSG(mismatch == "'results/t.f64' gave 320000 bytes, not the 320008 it said it has", "a source short of its size: " + mismatch);
        CHECK_MSG(!fs::exists(written), "a file that could not be written whole is removed");
        const std::string nowhere = refusal([&] { write_zip((scratch / "no such folder" / "x.zip").string(), {zip_bytes("m.json", "{}")}); });
        CHECK_MSG(nowhere.rfind("Cannot write ", 0) == 0, "a file that cannot be opened: " + nowhere);
    }

    // A run's archive written as it is made: the bytes of the one made in memory, the states as
    // the run holds them a time at a time, and the recorders' histories after them.
    {
        auto project = std::make_shared<const Project>(parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/recorders.json")));
        Results res = run_project(project);
        ArchiveOptions o;
        o.stamp = Json("2026-01-02T03:04:05.678Z");
        o.log = Json::array({Json("a line"), Json("another")});
        for (bool states : {true, false})
            for (bool compress : {true, false}) {
                o.states = states;
                o.compress = compress;
                const std::string made = dataset_archive(res, o);
                write_dataset_archive(res, o, o.states ? written : (scratch / "light.zip").string());
                CHECK_MSG(check::read_file(o.states ? written : (scratch / "light.zip").string()) == made,
                          std::string("a run's archive written as it is made") + (states ? "" : ", without its states") + (compress ? "" : ", stored"));
            }
        o.states = true;
        o.compress = true;
        const std::string zip = dataset_archive(res, o);
        std::string y;
        for (const auto& row : res.y) y += bytes_of(row);
        CHECK(!res.y.empty() && entry_of(zip, "results/y.f64") == y);
        CHECK(entry_of(zip, "results/t.f64") == bytes_of(res.t));
        std::string mem;
        for (const Recorder& m : res.kept.mem) mem += bytes_of(m.history.t) + bytes_of(m.history.v);
        CHECK_MSG(!mem.empty() && entry_of(zip, "results/mem.f64") == mem, "the recorders' histories, each its times then its values");
        const Json meta = parse_json(entry_of(zip, "results/meta.json"));
        CHECK(meta.get("stamp") == Json("2026-01-02T03:04:05.678Z"));
        CHECK(meta.get("log") == o.log);
        const auto names = methods_of(zip);
        CHECK(names.size() >= 4 && names[0].first == slug(project->raw.get("name")) + ".json" && names[1].first == "results/meta.json" &&
              names[2].first == "results/t.f64" && names[3].first == "results/y.f64");
    }

    // A sample's archive written as it is made: the same bytes, its series read where the sample
    // holds them, and `sample_entries` laying them end to end as before.
    {
        const Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/probabilistic.json"));
        auto project = std::make_shared<const Project>(fx.get("models").get("every kind"));
        ProbabilisticOptions po;
        po.iterations = 12;
        po.seed = Json(3);
        po.threads = 1;
        const ProbabilisticResults prob = run_probabilistic(project, po);
        SampleArchiveOptions so;
        so.stamp = Json("then");
        for (bool series : {true, false}) {
            so.series = series;
            write_sample_archive(prob, so, written);
            CHECK_MSG(check::read_file(written) == sample_archive(prob, so), std::string("a sample's archive written as it is made") + (series ? "" : ", without its series"));
        }
        std::string held;
        if (prob.single())
            for (const auto& m : prob.values32) held += bytes_of(m);
        else
            for (const auto& m : prob.values) held += bytes_of(m);
        bool found = false;
        for (const auto& [name, bytes] : sample_entries(prob, Json("then"), true))
            if (name == (prob.single() ? "results/sample/series.f32" : "results/sample/series.f64")) found = !held.empty() && bytes == held;
        CHECK_MSG(found, "the series laid end to end, a series after another");
    }

    std::error_code ignored;
    fs::remove_all(scratch, ignored);
    return check::summary("test_zip");
}
