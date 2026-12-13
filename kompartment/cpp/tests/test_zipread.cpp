// A results file opened by the engine (`open` jobs, src/service.cpp): the archive read from where
// it lies on disk (src/io/zipread.cpp) as the application's reader reads it -- stored and deflated,
// a piece at a time, within its allowance, and what will not read refused in its words -- and the
// run and the probabilistic run put back from it (`open_run`, `open_sample`): what they write again
// is what the run and the sample that made the file write, byte for byte.

#include <cstdint>
#include <cstring>
#include <filesystem>
#include <random>
#include <string>
#include <utility>
#include <vector>

#include "check.hpp"
#include "engine/probabilistic.hpp"
#include "engine/project.hpp"
#include "engine/runner.hpp"
#include "io/dataset.hpp"
#include "io/sample.hpp"
#include "io/zip.hpp"
#include "io/zipread.hpp"
#include "util/json.hpp"

using namespace kompartment;
namespace fs = std::filesystem;

namespace {

std::string random_bytes(std::size_t n, unsigned seed) {
    std::mt19937 g(seed);
    std::string s(n, '\0');
    for (auto& c : s) c = static_cast<char>(g() & 0xff);
    return s;
}

/// Doubles of a smooth curve, which deflate shrinks.
std::string smooth_doubles(std::size_t n) {
    std::string s(n * 8, '\0');
    for (std::size_t i = 0; i < n; i++) {
        const double x = static_cast<double>(i / 16) * 0.5;
        std::memcpy(s.data() + i * 8, &x, 8);
    }
    return s;
}

template <typename T>
std::string bytes_of(const std::vector<T>& v) {
    return std::string(reinterpret_cast<const char*>(v.data()), v.size() * sizeof(T));
}

/// What a call refused, in its words; empty where it did not.
template <typename F>
std::string refusal(F&& f) {
    try {
        f();
    } catch (const std::exception& e) {
        return e.what();
    }
    return "";
}

bool says(const std::string& said, const std::string& part) { return said.find(part) != std::string::npos; }

void put16(std::string& out, std::uint32_t v) {
    out.push_back(static_cast<char>(v & 0xff));
    out.push_back(static_cast<char>((v >> 8) & 0xff));
}
void put32(std::string& out, std::uint32_t v) {
    put16(out, v & 0xffff);
    put16(out, (v >> 16) & 0xffff);
}

/// An archive of one entry laid out by hand, its directory saying what it is told to: its
/// flags, its method, how large it says it is, and how many bytes it says it takes in the
/// archive (`packed`; as many as it has when negative).
std::string one_entry(const std::string& name, const std::string& data, std::uint32_t flags, std::uint32_t method, std::uint32_t size,
                      long long packed = -1) {
    const std::uint32_t takes = packed < 0 ? static_cast<std::uint32_t>(data.size()) : static_cast<std::uint32_t>(packed);
    std::string out;
    put32(out, 0x04034b50);
    put16(out, 20);
    put16(out, flags);
    put16(out, method);
    put32(out, 0);
    put32(out, 0);
    put32(out, takes);
    put32(out, size);
    put16(out, static_cast<std::uint32_t>(name.size()));
    put16(out, 0);
    out += name + data;
    const std::uint32_t cd = static_cast<std::uint32_t>(out.size());
    put32(out, 0x02014b50);
    put16(out, 20);
    put16(out, 20);
    put16(out, flags);
    put16(out, method);
    put32(out, 0);
    put32(out, 0);
    put32(out, takes);
    put32(out, size);
    put16(out, static_cast<std::uint32_t>(name.size()));
    put16(out, 0);
    put16(out, 0);
    put16(out, 0);
    put16(out, 0);
    put32(out, 0);
    put32(out, 0);
    out += name;
    const std::uint32_t cd_size = static_cast<std::uint32_t>(out.size()) - cd;
    put32(out, 0x06054b50);
    put16(out, 0);
    put16(out, 0);
    put16(out, 1);
    put16(out, 1);
    put32(out, cd_size);
    put32(out, cd);
    put16(out, 0);
    return out;
}

void write_bytes(const std::string& path, const std::string& bytes) {
    std::ofstream f(path, std::ios::binary);
    f.write(bytes.data(), static_cast<std::streamsize>(bytes.size()));
}

/// An archive's entries, read back by the engine's own reader, as name and bytes.
std::vector<std::pair<std::string, std::string>> entries_of(const std::string& path, const std::vector<std::string>& names) {
    ZipReader z(path);
    std::vector<std::pair<std::string, std::string>> out;
    for (const auto& n : names) out.emplace_back(n, z.read(n));
    return out;
}

}  // namespace

int main() {
    std::random_device seed;
    const fs::path scratch = fs::temp_directory_path() / ("kompartment-test-zipread-" + std::to_string(seed()));
    fs::create_directories(scratch);
    const std::string path = (scratch / "file.zip").string();

    // The reader against the writer: every entry whole, and a piece at a time, deflated or
    // stored -- what deflate shrinks deflated, past a piece's size, and what it does not stored.
    {
        const std::vector<std::pair<std::string, std::string>> whole = {
            {"a-model.json", "{\n  \"name\": \"A model\"\n}"}, {"results/empty.f64", ""}, {"results/one", "x"},
            {"results/smooth.f64", smooth_doubles(1500000)},  {"results/noise", random_bytes(5000000, 3)},
            {"results/zeros.f64", std::string(9000000, '\0')},
        };
        for (bool compress : {true, false}) {
            std::vector<ZipSource> sources;
            for (const auto& [name, bytes] : whole) sources.push_back(zip_view(name, bytes.data(), bytes.size()));
            write_zip(path, sources, compress);
            ZipReader z(path);
            for (const auto& [name, bytes] : whole) {
                std::string pieces;
                std::size_t count = 0;
                z.each(name, [&](const char* data, std::size_t size) {
                    pieces.append(data, size);
                    count++;
                });
                CHECK_MSG(pieces == bytes && z.size(name) == bytes.size(), name + (compress ? ", deflated" : ", stored"));
                CHECK_MSG(z.read(name) == bytes, name + " whole");
                if (bytes.size() > (std::size_t{1} << 22)) CHECK_MSG(count > 1, name + " a piece at a time");
            }
            CHECK(!z.has("results/nowhere") && z.size("results/nowhere") == 0);
            CHECK(refusal([&] { z.read("results/nowhere"); }) == "The archive holds no 'results/nowhere'.");
        }
    }

    // Refused, in the application's words: what is not an archive, one cut short, an encrypted
    // entry, a method other than stored and deflate, an entry past the reader's allowance, and
    // deflated data that is damaged.
    {
        write_bytes(path, "not an archive at all, and longer than an end record");
        CHECK(refusal([&] { ZipReader z(path); }) == "This does not look like a ZIP archive.");
        CHECK(refusal([&] { ZipReader z((scratch / "missing.zip").string()); }) == "The file to open is not there to be read.");
        // An entry that says it takes more of the archive than there is of it.
        write_bytes(path, one_entry("results/t.f64", "abcdefgh", 0, 0, 1000, 1000));
        const std::string cut = refusal([&] { ZipReader(path).read("results/t.f64"); });
        CHECK_MSG(says(cut, "'results/t.f64' claims 1000 bytes from 43, which runs past the end of this"), "an entry cut short: " + cut);
        // A directory that is not where its end record says.
        const std::string data = smooth_doubles(200000);
        write_zip(path, {zip_view("results/t.f64", data.data(), data.size())}, false);
        const std::string whole = check::read_file(path);
        write_bytes(path, whole.substr(0, 1000) + whole.substr(whole.size() - 22 - 46 - 13));
        CHECK(refusal([&] { ZipReader z(path); }) == "The central directory is damaged");
        write_bytes(path, one_entry("results/x", "abc", 1, 0, 3));
        CHECK(refusal([&] { ZipReader z(path); }) == "'results/x' is encrypted.");
        // Stored, and saying it is more than it takes: what is made to hold it would be made of nothing.
        write_bytes(path, one_entry("results/x", "abc", 0, 0, 5));
        CHECK(refusal([&] { ZipReader z(path); }) == "'results/x' is stored, and says it is 5 bytes and takes 3; the archive is damaged.");
        write_bytes(path, one_entry("results/x", "abc", 0, 12, 3));
        CHECK(refusal([&] { ZipReader(path).read("results/x"); }) ==
              "'results/x' uses compression method 12, which is not supported (only stored and deflate are).");
        write_bytes(path, one_entry("results/x", "abc", 0, 8, 300u << 20));
        CHECK(refusal([&] { ZipReader(path).read("results/x"); }) ==
              "'results/x' says it expands to 300 MB, past the 256 MB this reader will decompress. No real model is that large.");
        write_bytes(path, one_entry("results/x", "\xff\xff\xff\xff", 0, 8, 10));
        CHECK_MSG(says(refusal([&] { ZipReader(path).read("results/x"); }), "Could not decompress 'results/x': "), "damaged deflated data");
    }

    // A run put back from its file onto a build of its model, the recorders' histories with it:
    // its states, times, statistics and timings what the run's are, every series the run's to the
    // bit, and the archive it writes the run's, with states and without; a file whose run is not
    // of the model, damaged, or not there, refused.
    {
        const std::string repo = KOMPARTMENT_REPO;
        auto project = std::make_shared<const Project>(parse_json(check::read_file(repo + "/examples/recorders.json")));
        Results res = run_project(project);
        ArchiveOptions o;
        o.stamp = Json("2026-01-02T03:04:05.678Z");
        o.log = Json::array({Json("a line"), Json("another")});
        for (bool compress : {true, false}) {
            o.compress = compress;
            o.states = true;
            write_dataset_archive(res, o, path);
            ZipReader file(path);
            Json meta;
            Results back = open_run(file, project, &meta);
            CHECK(meta.get("stamp") == o.stamp && meta.get("log") == o.log);
            CHECK(back.t == res.t && back.y == res.y);
            CHECK_MSG(!res.kept.mem.empty() && back.kept.mem.size() == res.kept.mem.size(), "the recorders, as many as the run's");
            for (std::size_t i = 0; i < res.kept.mem.size() && i < back.kept.mem.size(); i++) {
                const Recorder& a = res.kept.mem[i];
                const Recorder& b = back.kept.mem[i];
                CHECK_MSG(a.history.t == b.history.t && a.history.v == b.history.v && a.recording == b.recording &&
                              check::same_bits(a.total_time, b.total_time) && check::same_bits(a.last_time, b.last_time) &&
                              check::same_bits(a.reset_sum, b.reset_sum),
                          "recorder " + std::to_string(i));
            }
            bool same = true;
            const auto want = res.series_many(res.outputs());
            const auto got = back.series_many(back.outputs());
            same = want.size() == got.size();
            for (std::size_t k = 0; same && k < want.size(); k++)
                for (std::size_t j = 0; same && j < want[k].size(); j++) same = check::same_bits(want[k][j], got[k][j]);
            CHECK_MSG(same && !want.empty(), std::string("every series the run's, to the bit") + (compress ? "" : ", stored"));
            for (bool states : {true, false}) {
                o.states = states;
                CHECK_MSG(dataset_archive(back, o) == dataset_archive(res, o),
                          std::string("the archive written again") + (states ? "" : ", without its states") + (compress ? "" : ", stored"));
            }
        }
        o.states = true;
        o.compress = true;
        write_dataset_archive(res, o, path);
        auto other = std::make_shared<const Project>(parse_json(check::read_file(repo + "/examples/four-compartment.json")));
        CHECK(refusal([&] {
                  ZipReader file(path);
                  open_run(file, other);
              }) == "The stored run does not describe this model\xe2\x80\x99s state vector, so the numbers in it cannot be read against it.");
        // A meta that says one state more than the file has numbers for.
        std::vector<std::string> names = {slug(project->raw.get("name")) + ".json", "results/meta.json", "results/t.f64", "results/y.f64"};
        auto entries = entries_of(path, names);
        Json meta = parse_json(entries[1].second);
        const long long states = meta.get("states").as_int();
        meta.set("states", Json(states + 1));
        entries[1].second = json_text(meta, 2);
        std::vector<ZipSource> sources;
        for (const auto& [name, bytes] : entries) sources.push_back(zip_view(name, bytes.data(), bytes.size()));
        write_zip(path, sources);
        const std::size_t times = res.t.size();
        const std::string damaged = refusal([&] {
            ZipReader file(path);
            open_run(file, project);
        });
        CHECK_MSG(says(damaged, "The trajectory is ") && says(damaged, " numbers and the file says it should be ") &&
                      says(damaged, std::to_string(times) + " times \xc3\x97 ") && says(damaged, "The archive is damaged."),
                  "a trajectory not as long as the file says: " + damaged);
        write_zip(path, {zip_view(names[0], entries[0].second.data(), entries[0].second.size())});
        CHECK(refusal([&] {
                  ZipReader file(path);
                  open_run(file, project);
              }) == "The file holds a model and no run.");
    }

    // A probabilistic run put back from its file, held in double and in float32: what it writes
    // again is the run's own, entry for entry, with its series and without; the inputs it was
    // drawn as, and their names, the run's. One written without its series, or damaged, refused.
    {
        const Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/probabilistic.json"));
        auto project = std::make_shared<const Project>(fx.get("models").get("every kind"));
        for (bool single : {false, true}) {
            ProbabilisticOptions po;
            po.iterations = 12;
            po.seed = Json(3);
            po.threads = 1;
            // Held in float32: past what it may hold of doubles, and let come to more than that.
            if (single) {
                po.most_bytes = 64;
                po.large = true;
            }
            const ProbabilisticResults prob = run_probabilistic(project, po);
            CHECK_MSG(prob.single() == single, single ? "held in float32" : "held in double");
            SampleArchiveOptions so;
            so.stamp = Json("then");
            write_sample_archive(prob, so, path);
            ZipReader file(path);
            Json meta;
            const ProbabilisticResults back = open_sample(file, project, &meta);
            CHECK(meta.get("stamp") == Json("then"));
            for (bool series : {true, false})
                CHECK_MSG(sample_entries(back, Json("then"), series) == sample_entries(prob, Json("then"), series),
                          std::string("the sample written again") + (series ? "" : ", without its series") + (single ? ", float32" : ""));
            CHECK(back.names == prob.names && back.iterations == prob.iterations && back.held() == prob.held() && back.ran == prob.ran);
            CHECK_MSG(!prob.inputs.empty() && back.inputs.size() == prob.inputs.size(), "the varied parameters, as the inputs they were drawn as");
            for (std::size_t k = 0; k < prob.inputs.size() && k < back.inputs.size(); k++)
                CHECK(back.inputs[k].get("k") == prob.inputs[k].get("k") && back.inputs[k].get("output") == prob.inputs[k].get("output"));
        }
        ProbabilisticOptions po;
        po.iterations = 6;
        po.seed = Json(2);
        po.threads = 1;
        const ProbabilisticResults prob = run_probabilistic(project, po);
        SampleArchiveOptions so;
        so.series = false;
        write_sample_archive(prob, so, path);
        CHECK(refusal([&] {
                  ZipReader file(path);
                  open_sample(file, project);
              }) == "The probabilistic run in the file was written without its series.");
        std::vector<std::pair<std::string, std::string>> entries = sample_entries(prob, Json("then"), true);
        for (auto& [name, bytes] : entries)
            if (name == "results/sample/ran.u8") bytes += '\x01';
        std::vector<ZipSource> sources;
        for (const auto& [name, bytes] : entries) sources.push_back(zip_view(name, bytes.data(), bytes.size()));
        write_zip(path, sources);
        CHECK(refusal([&] {
                  ZipReader file(path);
                  open_sample(file, project);
              }) == "the probabilistic run has 7 realisations where it says 6; the archive is damaged");
        write_zip(path, {zip_bytes("m.json", "{}")});
        CHECK(refusal([&] {
                  ZipReader file(path);
                  open_sample(file, project);
              }) == "The file carries no probabilistic run.");
    }

    std::error_code ignored;
    fs::remove_all(scratch, ignored);
    return check::summary("test_zipread");
}
