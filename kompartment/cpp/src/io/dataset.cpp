#include "io/dataset.hpp"

#include <algorithm>
#include <chrono>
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

}  // namespace kompartment
