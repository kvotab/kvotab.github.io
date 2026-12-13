#include "io/dataset.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

#include "engine/runlog.hpp"
#include "io/zip.hpp"
#include "util/jsnum.hpp"

namespace kompartment {

namespace {

// The run's statistics and timings as the application names them.
Json stats_named(const Json& stats) {
    std::vector<std::string> keys = stats.is_object() ? stats.obj().keys() : std::vector<std::string>{};
    std::sort(keys.begin(), keys.end());
    Json out = Json::object();
    for (const auto& k : keys) {
        if (k == "held") continue;
        std::string name = k == "solver_points" ? "solverPoints" : k == "thinned_by" ? "thinnedBy" : k == "steps_by" ? "stepsBy"
                           : k == "krylov_iters" ? "krylovIters" : k;
        out.set(name, stats.get(k));
    }
    return out;
}

Json timing_named(const Json& timing) {
    Json out = Json::object();
    for (const auto& [ours, theirs] : {std::pair<const char*, const char*>{"build_ms", "buildMs"}, {"solve_ms", "solveMs"}, {"total_ms", "totalMs"}})
        if (timing.has(ours)) out.set(theirs, timing.get(ours));
    return out;
}

const char* recorder_kind(RecorderKind k) {
    switch (k) {
        case RecorderKind::MinMax: return "min_max";
        case RecorderKind::RunningMean: return "running_mean";
        case RecorderKind::Snapshot: return "snapshot";
        default: return "delay";
    }
}

}  // namespace

std::string layout_signature(const System& sys, bool counts) {
    std::string s, m;
    for (const auto& x : sys.builder->states) {
        if (!s.empty()) s += ",";
        s += x->kind + ":" + x->name + "@" + std::to_string(x->base) + "+" + std::to_string(x->width);
    }
    for (const auto& r : sys.builder->recorders) {
        if (!m.empty()) m += ",";
        m += r->kind + ":" + r->entry->name + "@" + std::to_string(r->mem) + "+" + std::to_string(r->width);
    }
    const std::string n = counts ? std::to_string(sys.nstate) + "," + std::to_string(sys.nalg) + "," + std::to_string(sys.nparam)
                                 : std::to_string(sys.nstate);
    return "v" + std::to_string(DATASET_FORMAT) + "|n=" + n + "|s=" + s + "|m=" + m;
}

std::string state_signature(const System& sys) {
    std::vector<std::string> lists;
    std::string dims;
    bool first = true;
    for (const auto& x : sys.builder->states) {
        if (!first) dims += ",";
        first = false;
        for (std::size_t k = 0; k < x->dims.size(); ++k) {
            const std::string& d = x->dims[k];
            if (std::find(lists.begin(), lists.end(), d) == lists.end()) lists.push_back(d);
            if (k) dims += "*";
            dims += d;
        }
    }
    std::string order;
    for (std::size_t k = 0; k < lists.size(); ++k) {
        if (k) order += ";";
        order += lists[k] + ":";
        try {
            const auto names = sys.builder->space->index_names(lists[k]);
            for (std::size_t j = 0; j < names.size(); ++j) {
                if (j) order += ",";
                order += names[j];
            }
        } catch (...) {
            order += "?";
        }
    }
    return layout_signature(sys, false) + "|d=" + dims + "|o=" + order;
}

std::string slug(const Json& name) {
    std::string text = name.is_null() ? std::string() : js_text(name);
    std::string s;
    bool gap = false;
    for (unsigned char c : text) {
        bool keep = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_';
        if (keep) {
            if (gap && !s.empty()) s.push_back('-');
            gap = false;
            s.push_back(static_cast<char>(c >= 'A' && c <= 'Z' ? c - 'A' + 'a' : c));
        } else {
            gap = true;
        }
    }
    return s.empty() ? "model" : s;
}

namespace {

/// The bytes of numbers as they lie, little-endian, as every machine this builds for holds them.
template <typename T>
const char* bytes_of(const std::vector<T>& v) {
    return reinterpret_cast<const char*>(v.data());
}

/// A model and its run as an archive's entries, read from where the run holds them: the
/// states a time at a time and the recorders' histories one after another, as the archive
/// lays them end to end -- not copied end to end first.
std::vector<ZipSource> dataset_sources(Results& res, const ArchiveOptions& options) {
    const Json& raw = res.project->raw;
    std::string inner = slug(raw.get("name")) + ".json";
    std::size_t nstate = res.y.empty() ? 0 : res.y[0].size();
    std::string held;
    if (res.stats.get("held").is_array()) {
        for (const Json& h : res.stats.get("held").arr()) {
            std::int32_t v = static_cast<std::int32_t>(h.as_double());
            held.append(reinterpret_cast<const char*>(&v), 4);
        }
    }
    // Every recorder's history end to end, its times then its values, as the run left them.
    std::uint64_t mem_size = 0;
    Json recorders = Json::array();
    if (options.states)
        for (const Recorder& m : res.kept.mem) {
            mem_size += (m.history.t.size() + m.history.v.size()) * 8;
            recorders.push(Json::object({{"kind", Json(recorder_kind(m.kind))}, {"n", Json(static_cast<long long>(m.history.t.size()))},
                                         {"recording", Json(m.recording)}, {"totalTime", Json(m.total_time)}, {"lastTime", Json(m.last_time)},
                                         {"resetSum", Json(m.reset_sum)}}));
        }
    const Json& name = raw.get("name");
    Json meta = Json::object({
        {"format", Json(DATASET_FORMAT)},
        {"kind", Json("ecolego-results")},
        {"model", Json(inner)},
        {"name", name.is_null() ? Json("") : name},
        {"stamp", options.stamp ? *options.stamp : Json(iso_utc(std::chrono::system_clock::now()))},
        {"times", Json(static_cast<long long>(res.t.size()))},
        {"states", Json(static_cast<long long>(nstate))},
        {"outputs", Json(static_cast<long long>(res.outputs().size()))},
        {"signature", Json(layout_signature(*res.system))},
        {"stats", stats_named(res.stats)},
        {"timing", timing_named(res.timing)},
        {"recorders", recorders},
        {"log", options.log},
    });
    if (!options.states) meta.set("onEngine", Json(true));
    if (options.extra.is_object())
        for (const auto& [k, v] : options.extra.obj()) meta.set(k, v);
    std::vector<ZipSource> entries;
    entries.push_back(zip_bytes(inner, json_text(raw, 2)));
    entries.push_back(zip_bytes("results/meta.json", json_text(meta, 2)));
    entries.push_back(zip_view("results/t.f64", bytes_of(res.t), res.t.size() * 8));
    if (options.states) {
        ZipSource y;
        y.name = "results/y.f64";
        for (const auto& row : res.y) y.size += row.size() * 8;
        const auto* rows = &res.y;
        y.each = [rows](const ZipSource::Put& put) {
            for (const auto& row : *rows) put(bytes_of(row), row.size() * 8);
        };
        entries.push_back(std::move(y));
    }
    if (!held.empty()) entries.push_back(zip_bytes("results/held.i32", std::move(held)));
    if (mem_size) {
        ZipSource mem;
        mem.name = "results/mem.f64";
        mem.size = mem_size;
        const auto* kept = &res.kept.mem;
        mem.each = [kept](const ZipSource::Put& put) {
            for (const Recorder& m : *kept) {
                put(bytes_of(m.history.t), m.history.t.size() * 8);
                put(bytes_of(m.history.v), m.history.v.size() * 8);
            }
        };
        entries.push_back(std::move(mem));
    }
    return entries;
}

}  // namespace

std::string dataset_archive(Results& res, const ArchiveOptions& options) {
    return zip_archive(dataset_sources(res, options), options.compress);
}

void write_dataset_archive(Results& res, const ArchiveOptions& options, const std::string& path) {
    write_zip(path, dataset_sources(res, options), options.compress);
}

namespace {

/// Little-endian numbers out of an entry's bytes, as every machine this builds for holds them:
/// as many whole ones as fit.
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

/// A count of the meta (`meta.states ?? 0`): what is no number, none -- and what no count can
/// be, past what a double holds whole, none either.
std::size_t count_of(const Json& v) {
    const double x = v.is_number() ? v.as_double() : 0.0;
    return x > 0 && x < 9007199254740992.0 ? static_cast<std::size_t>(x) : 0;
}

/// The file's statistics and timings under this engine's names, which its archives write under
/// the application's (`stats_named`, `timing_named`).
Json stats_ours(const Json& stats) {
    Json out = Json::object();
    if (!stats.is_object()) return out;
    for (const auto& [k, v] : stats.obj()) {
        const std::string name = k == "solverPoints" ? "solver_points" : k == "thinnedBy" ? "thinned_by" : k == "stepsBy" ? "steps_by"
                                 : k == "krylovIters" ? "krylov_iters" : k;
        out.set(name, v);
    }
    return out;
}

Json timing_ours(const Json& timing) {
    Json out = Json::object();
    if (!timing.is_object()) return out;
    for (const auto& [ours, theirs] : {std::pair<const char*, const char*>{"build_ms", "buildMs"}, {"solve_ms", "solveMs"}, {"total_ms", "totalMs"}})
        if (timing.has(theirs)) out.set(ours, timing.get(theirs));
    return out;
}

}  // namespace

Results open_run(ZipReader& file, std::shared_ptr<const Project> project, Json* meta_out) {
    const std::string META = "results/meta.json", T = "results/t.f64", Y = "results/y.f64", HELD = "results/held.i32",
                      MEM = "results/mem.f64";
    if (!file.has(META)) throw DatasetError("The file holds a model and no run.");
    const Json meta = parse_json(file.read(META));
    const Json& format = meta.get("format");
    if (format.is_number() && format.as_double() > DATASET_FORMAT) {
        throw DatasetError("These results were written by a newer version of this editor (format " + js_text(format) + "; this one reads " +
                           std::to_string(DATASET_FORMAT) + "). The model in the file opens either way.");
    }
    std::vector<double> t = file.has(T) ? numbers_of<double>(file.read(T)) : std::vector<double>{};
    const std::size_t nstate = count_of(meta.get("states"));
    const std::uint64_t have = file.size(Y) / 8;
    if (nstate ? have % nstate != 0 || have / nstate != t.size() : have != 0) {
        throw DatasetError("The trajectory is " + grouped(have) + " numbers and the file says it should be " +
                           grouped(static_cast<unsigned long long>(t.size()) * nstate) + " (" + grouped(t.size()) + " times \xc3\x97 " +
                           grouped(nstate) + " states). The archive is damaged.");
    }
    const std::uint64_t want = have;
    Results res;
    res.project = std::move(project);
    res.system = std::make_shared<System>(res.project);
    // Read against the build before a state is read: numbers that do not describe its state
    // vector would read as plausible values against the wrong labels -- and rows narrower than
    // it would be read past their ends.
    const Json& signature = meta.get("signature");
    if (!signature.is_string() || layout_signature(*res.system) != signature.as_string() ||
        nstate < static_cast<std::size_t>(std::max(0, res.system->nstate)))
        throw DatasetError("The stored run does not describe this model\xe2\x80\x99s state vector, so the numbers in it cannot be read against it.");
    // Time-major, a row a time: straight from where they lie into the rows that hold them, a
    // piece -- which may end inside a number -- at a time; the rows made only for states that
    // will read. Bytes past the last whole number are left, as the application leaves them.
    if (want) file.check(Y);
    if (!t.empty()) res.y.assign(t.size(), Vec(nstate));
    if (want) {
        const std::size_t width = nstate * 8;
        std::size_t row = 0, byte = 0;
        file.each(Y, [&](const char* data, std::size_t size) {
            while (size && row < res.y.size()) {
                const std::size_t n = std::min(size, width - byte);
                std::memcpy(reinterpret_cast<char*>(res.y[row].data()) + byte, data, n);
                data += n;
                size -= n;
                byte += n;
                if (byte == width) {
                    byte = 0;
                    row++;
                }
            }
        });
    }
    res.t = std::move(t);
    res.stats = stats_ours(meta.get("stats"));
    if (file.has(HELD)) {
        Json held = Json::array();
        for (std::int32_t h : numbers_of<std::int32_t>(file.read(HELD))) held.push(Json(static_cast<long long>(h)));
        res.stats.set("held", held);
    }
    res.timing = timing_ours(meta.get("timing"));
    // The histories of the blocks that remember, as the run left them, where the run reads them.
    res.kept = run_state(*res.system);
    const std::vector<double> mem = file.has(MEM) ? numbers_of<double>(file.read(MEM)) : std::vector<double>{};
    const Json& recorders = meta.get("recorders");
    if (recorders.is_array()) {
        std::size_t from = 0, i = 0;
        auto clamp = [&](std::size_t x) { return static_cast<std::ptrdiff_t>(std::min(x, mem.size())); };
        for (const Json& r : recorders.arr()) {
            const std::size_t n = count_of(r.get("n"));
            if (i < res.kept.mem.size()) {
                Recorder& m = res.kept.mem[i];
                m.history.t.assign(mem.begin() + clamp(from), mem.begin() + clamp(from + n));
                m.history.v.assign(mem.begin() + clamp(from + n), mem.begin() + clamp(from + 2 * n));
                m.recording = r.get("recording") == Json(true);
                if (r.get("totalTime").is_number()) m.total_time = r.get("totalTime").as_double();
                if (r.get("lastTime").is_number()) m.last_time = r.get("lastTime").as_double();
                if (r.get("resetSum").is_number()) m.reset_sum = r.get("resetSum").as_double();
            }
            from += 2 * n;
            i++;
        }
    }
    if (meta_out) *meta_out = meta;
    return res;
}

}  // namespace kompartment
