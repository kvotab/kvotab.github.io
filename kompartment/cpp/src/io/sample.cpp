#include "io/sample.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

#include "engine/project.hpp"
#include "engine/runlog.hpp"
#include "io/dataset.hpp"
#include "io/zip.hpp"
#include "util/errors.hpp"
#include "util/jsnum.hpp"

namespace kompartment {

namespace {

const char* const SAMPLE_DIR = "results/sample/";

/// Little-endian bytes of numbers, as every machine this builds for holds them.
template <typename T>
std::string le_bytes(const std::vector<T>& v) {
    std::string out(v.size() * sizeof(T), '\0');
    if (!v.empty()) std::memcpy(out.data(), v.data(), out.size());
    return out;
}

/// Each of a list of input numbers (from 1) counted from 0.
Json from_zero(const Json& list) {
    Json out = Json::array();
    for (const Json& k : list.arr()) out.push(Json(k.as_int() - 1));
    return out;
}

}  // namespace

Json sample_stats(const Json& stats) {
    Json out = stats;
    const Json& tornado = stats.get("tornado");
    if (tornado.is_object() && tornado.has("swung")) {
        out = out.shallow();
        Json mine = tornado.shallow();
        mine.set("swung", from_zero(tornado.get("swung")));
        out.set("tornado", mine);
    }
    const Json& gsa = stats.get("gsa");
    if (gsa.is_object() && gsa.get("factors").is_array()) {
        out = out.shallow();
        Json factors = Json::array();
        for (const Json& f : gsa.get("factors").arr()) {
            if (f.is_object() && f.has("members")) {
                Json mine = f.shallow();
                mine.set("members", from_zero(f.get("members")));
                factors.push(mine);
            } else {
                factors.push(f);
            }
        }
        Json mine = gsa.shallow();
        mine.set("factors", factors);
        out.set("gsa", mine);
    }
    return out;
}

namespace {

/// The series a row to a series, one after another, read where the sample holds them.
template <typename T>
ZipSource rows_source(std::string name, const std::vector<std::vector<T>>& rows) {
    ZipSource s;
    s.name = std::move(name);
    for (const auto& row : rows) s.size += row.size() * sizeof(T);
    const auto* held = &rows;
    s.each = [held](const ZipSource::Put& put) {
        for (const auto& row : *held) put(reinterpret_cast<const char*>(row.data()), row.size() * sizeof(T));
    };
    return s;
}

/// The sample as an archive's entries, its series read where the sample holds them rather than
/// laid end to end first (`sample_entries`).
std::vector<ZipSource> sample_sources(const ProbabilisticResults& r, const Json& stamp, bool series) {
    const long long n = r.iterations;
    const std::size_t times = r.t.size();
    const std::size_t kept = r.single() ? r.values32.size() : r.values.size();
    // A series is held a realisation to a row, as the file has it: each realisation's times
    // one after another.
    for (std::size_t j = 0; j < kept; j++)
        if (r.held() != n)
            throw ArgumentError("series " + std::to_string(j + 1) + " is " + std::to_string(r.held()) + " \xc3\x97 " + std::to_string(times) + ", not " +
                                std::to_string(n) + " \xc3\x97 " + std::to_string(times) + ": a part of a run cannot be written as a sample");
    // Each input's values, an input after another.
    std::vector<double> draws;
    draws.reserve(r.samples.data.size());
    for (std::size_t k = 0; k < r.samples.inputs; k++)
        for (long long i = 0; i < r.samples.realisations; i++) draws.push_back(r.samples(k, i));
    Json outputs = Json::array();
    Json flat = Json::array();
    Json drawn_from = Json::array();
    for (const Json& o : r.outputs) {
        outputs.push(o);
        flat.push(Json(0));
        drawn_from.push(Json(-1));
    }
    for (const Json& inp : r.inputs) {
        outputs.push(inp.get("output"));
        flat.push(Json(1));
        drawn_from.push(Json(inp.get("k").as_int() - 1));
    }
    Json plan = Json::array();
    for (const auto& e : r.plan) plan.push(e.json());
    Json meta = Json::object({
        {"format", Json(SAMPLE_FORMAT)},
        {"kind", Json("kompartment-sample")},
        {"stamp", stamp},
        {"iterations", Json(n)},
        {"times", Json(static_cast<long long>(times))},
        {"precision", Json(r.single() ? "float32" : "double")},
        {"kept", Json(static_cast<long long>(kept))},
        {"outputs", outputs},
        {"flat", flat},
        {"drawnFrom", drawn_from},
        {"plan", plan},
        {"stats", sample_stats(r.stats)},
    });
    if (!series) meta.set("onEngine", Json(true));
    std::vector<ZipSource> entries;
    entries.push_back(zip_bytes(std::string(SAMPLE_DIR) + "meta.json", json_text(meta, 1)));
    entries.push_back(zip_view(std::string(SAMPLE_DIR) + "t.f64", reinterpret_cast<const char*>(r.t.data()), r.t.size() * sizeof(double)));
    if (series) {
        if (r.single()) entries.push_back(rows_source(std::string(SAMPLE_DIR) + "series.f32", r.values32));
        else entries.push_back(rows_source(std::string(SAMPLE_DIR) + "series.f64", r.values));
    }
    entries.push_back(zip_bytes(std::string(SAMPLE_DIR) + "draws.f64", le_bytes(draws)));
    entries.push_back(zip_bytes(std::string(SAMPLE_DIR) + "ran.u8", std::string(r.ran.begin(), r.ran.end())));
    return entries;
}

/// The model and the sample as an archive's entries (`sample_archive`).
std::vector<ZipSource> sample_archive_sources(const ProbabilisticResults& r, const SampleArchiveOptions& options) {
    const Json& raw = options.project ? *options.project : r.project->raw;
    std::string name = options.inner ? *options.inner : slug(raw.get("name")) + ".json";
    std::vector<ZipSource> entries;
    entries.push_back(zip_bytes(name, json_text(raw, 2)));
    Json stamp = options.stamp ? *options.stamp : Json(iso_utc(std::chrono::system_clock::now()));
    for (auto& e : sample_sources(r, stamp, options.series)) entries.push_back(std::move(e));
    return entries;
}

}  // namespace

std::vector<std::pair<std::string, std::string>> sample_entries(const ProbabilisticResults& r, const Json& stamp, bool series) {
    std::vector<std::pair<std::string, std::string>> entries;
    for (const ZipSource& s : sample_sources(r, stamp, series)) {
        std::string bytes;
        bytes.reserve(static_cast<std::size_t>(s.size));
        s.each([&](const char* data, std::size_t size) { bytes.append(data, size); });
        entries.emplace_back(s.name, std::move(bytes));
    }
    return entries;
}

std::string sample_archive(const ProbabilisticResults& r, const SampleArchiveOptions& options) {
    return zip_archive(sample_archive_sources(r, options), options.compress, options.modified);
}

void write_sample_archive(const ProbabilisticResults& r, const SampleArchiveOptions& options, const std::string& path) {
    write_zip(path, sample_archive_sources(r, options), options.compress, options.modified);
}

namespace {

/// Little-endian numbers out of an entry's bytes: as many whole ones as fit.
template <typename T>
std::vector<T> numbers_of(const std::string& bytes) {
    std::vector<T> out(bytes.size() / sizeof(T));
    if (!out.empty()) std::memcpy(out.data(), bytes.data(), out.size() * sizeof(T));
    return out;
}

/// A whole number as the application's `toLocaleString` writes it in English: grouped in threes.
std::string grouped(unsigned long long n) {
    std::string s = std::to_string(n);
    for (int i = static_cast<int>(s.size()) - 3; i > 0; i -= 3) s.insert(static_cast<std::size_t>(i), ",");
    return s;
}

/// `Math.round(Number(v))` of a count of the meta: 0, which no count may be, for what is no
/// number -- and for what no count can be, past what a double holds whole.
long long count_of(const Json& v) {
    const double x = v.is_number() ? v.as_double() : std::nan("");
    return std::isfinite(x) && std::fabs(x) < 9007199254740992.0 ? static_cast<long long>(std::floor(x + 0.5)) : 0;
}

/// JavaScript's truth of an entry of `flat`.
bool truthy(const Json& v) {
    if (v.is_null()) return false;
    if (v.is_bool()) return v == Json(true);
    if (v.is_number()) return !(v.as_double() == 0 || std::isnan(v.as_double()));
    if (v.is_string()) return !v.as_string().empty();
    return true;
}

/// A plan entry as the sample's meta writes it (`PlanEntry::json`).
PlanEntry plan_entry(const Json& e) {
    PlanEntry p;
    if (!e.is_object()) return p;
    if (e.get("slot").is_number()) p.slot = static_cast<int>(e.get("slot").as_double());
    if (!e.get("name").is_null()) p.name = js_text(e.get("name"));
    const Json& index = e.get("index");
    if (index.is_object())
        for (const auto& [list, name] : index.obj()) p.index.set(list, js_text(name));
    p.spec = e.get("spec");
    return p;
}

/// Each of a list of input numbers (from 0) counted from 1 again.
Json from_one(const Json& list) {
    Json out = Json::array();
    for (const Json& k : list.arr()) out.push(Json(k.as_int() + 1));
    return out;
}

/// A run's statistics as it holds them: `sample_stats`' inputs counted from 1 again.
Json stats_back(const Json& stats) {
    if (!stats.is_object()) return Json::object();
    Json out = stats.copy();
    const Json& tornado = stats.get("tornado");
    if (tornado.is_object() && tornado.get("swung").is_array()) {
        Json mine = tornado.shallow();
        mine.set("swung", from_one(tornado.get("swung")));
        out.set("tornado", mine);
    }
    const Json& gsa = stats.get("gsa");
    if (gsa.is_object() && gsa.get("factors").is_array()) {
        Json factors = Json::array();
        for (const Json& f : gsa.get("factors").arr()) {
            if (f.is_object() && f.get("members").is_array()) {
                Json mine = f.shallow();
                mine.set("members", from_one(f.get("members")));
                factors.push(mine);
            } else {
                factors.push(f);
            }
        }
        Json mine = gsa.shallow();
        mine.set("factors", factors);
        out.set("gsa", mine);
    }
    return out;
}

/// Every kept series end to end, read from where they lie straight into where the run holds
/// them, a series after another, a piece -- which may end inside a number -- at a time.
template <typename T>
void read_series(ZipReader& file, const std::string& name, std::vector<std::vector<T>>& into, std::size_t kept, std::size_t each) {
    into.clear();
    if (!kept) return;
    into.assign(kept, std::vector<T>(each));
    const std::size_t width = each * sizeof(T);
    if (!width) return;
    std::size_t j = 0, byte = 0;
    file.each(name, [&](const char* data, std::size_t size) {
        while (size && j < kept) {
            const std::size_t n = std::min(size, width - byte);
            std::memcpy(reinterpret_cast<char*>(into[j].data()) + byte, data, n);
            data += n;
            size -= n;
            byte += n;
            if (byte == width) {
                byte = 0;
                j++;
            }
        }
    });
}

}  // namespace

ProbabilisticResults open_sample(ZipReader& file, std::shared_ptr<const Project> project, Json* meta_out) {
    const std::string dir = SAMPLE_DIR, META = dir + "meta.json", T = dir + "t.f64", DRAWS = dir + "draws.f64", RAN = dir + "ran.u8";
    if (!file.has(META)) throw DatasetError("The file carries no probabilistic run.");
    const Json meta = parse_json(file.read(META));
    const Json& format = meta.get("format");
    if (format.is_number() && format.as_double() > SAMPLE_FORMAT) {
        throw DatasetError("the probabilistic run was written by a newer version of this editor (format " + js_text(format) +
                           "; this one reads " + std::to_string(SAMPLE_FORMAT) + ")");
    }
    const long long n = count_of(meta.get("iterations")), times = count_of(meta.get("times"));
    const Json outputs = meta.get("outputs").is_array() ? meta.get("outputs") : Json::array();
    const Json flat = meta.get("flat").is_array() ? meta.get("flat") : Json::array();
    const Json plan = meta.get("plan").is_array() ? meta.get("plan") : Json::array();
    if (!(n >= 1) || !(times >= 1) || flat.arr().size() != outputs.arr().size())
        throw DatasetError("the probabilistic run does not say what it holds");
    const bool single = meta.get("precision") == Json("float32");
    const std::string named = dir + (single ? "series.f32" : "series.f64");
    if (meta.get("onEngine") == Json(true)) throw DatasetError("The probabilistic run in the file was written without its series.");
    for (const std::string& name : {T, named, DRAWS, RAN})
        if (!file.has(name)) throw DatasetError("the probabilistic run has no " + name.substr(dir.size()));
    std::size_t kept = 0;
    for (const Json& f : flat.arr()) kept += truthy(f) ? 0 : 1;
    // How many there should be of each, said as the application says it -- and a count past what
    // 64 bits hold, which no file holds, said as one.
    auto as_said = [](std::uint64_t got, std::initializer_list<std::uint64_t> factors, const char* what) {
        std::uint64_t want = 1;
        bool past = false;
        for (std::uint64_t x : factors) {
            if (x && want > UINT64_MAX / x) past = true;
            else want *= x;
        }
        if (past || got != want) {
            throw DatasetError("the probabilistic run has " + grouped(got) + " " + what + " where it says " +
                               (past ? std::string("more than any file holds") : grouped(want)) + "; the archive is damaged");
        }
    };
    const auto runs = static_cast<std::uint64_t>(n), at = static_cast<std::uint64_t>(times);
    ProbabilisticResults r;
    r.t = numbers_of<double>(file.read(T));
    as_said(r.t.size(), {at}, "times");
    as_said(file.size(named) / (single ? 4 : 8), {kept, runs, at}, "numbers in its series");
    const std::vector<double> draws = numbers_of<double>(file.read(DRAWS));
    as_said(draws.size(), {plan.arr().size(), runs}, "draws");
    const std::string ran = file.read(RAN);
    as_said(ran.size(), {runs}, "realisations");
    // Within what the file holds, so the product is too.
    const std::size_t each = static_cast<std::size_t>(runs * at);
    // The series made room for only where they will read.
    file.check(named);
    if (single) read_series(file, named, r.values32, kept, each);
    else read_series(file, named, r.values, kept, each);
    r.precision = single ? "float32" : "double";
    r.iterations = n;
    r.first = 1;
    r.last = n;
    r.ran.assign(ran.begin(), ran.end());
    // The kept series, and each varied parameter as the input it was drawn as.
    const Json drawn = meta.get("drawnFrom").is_array() ? meta.get("drawnFrom") : Json::array();
    for (std::size_t k = 0; k < outputs.arr().size(); k++) {
        if (!truthy(flat.arr()[k])) {
            r.outputs.push_back(outputs.arr()[k]);
            continue;
        }
        const long long from = k < drawn.arr().size() && drawn.arr()[k].is_number() ? drawn.arr()[k].as_int() : -1;
        r.inputs.push_back(Json::object({{"output", outputs.arr()[k]}, {"k", Json(from + 1)}}));
    }
    for (const Json& e : plan.arr()) {
        r.plan.push_back(plan_entry(e));
        r.names.push_back(sample_slot_name(r.plan.back()));
    }
    r.samples = ValueTable(r.plan.size(), n);
    for (std::size_t k = 0; k < r.plan.size(); k++)
        for (long long i = 0; i < n; i++) r.samples(k, i) = draws[k * static_cast<std::size_t>(n) + static_cast<std::size_t>(i)];
    r.stats = stats_back(meta.get("stats"));
    r.project = std::move(project);
    if (meta_out) *meta_out = meta;
    return r;
}

}  // namespace kompartment
