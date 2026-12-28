// Probabilistic runs against the Julia package's (tools/probabilistic_fixtures.jl writes
// tests/fixtures/probabilistic.json): for every bundled example and models made up to
// reach each branch, under seeds, Latin hypercube or not, varied lists, keep lists, ranges
// of realisations, tornadoes, every sensitivity method, float32 holding and the size
// refusal -- the times, the kept series' descriptors and every value of every realisation
// to the bit in the precision held, the samples, which ran, the inputs, the statistics, the
// run log, the sample archive's entries, the bands under several percentiles and masks, the
// service's answers and refusals, a series' quantiles, mean and median intervals; the
// realisations replayed as runs; one realisation's series taken out by hand-made
// descriptors; `percentiles_for` on odd lists. Or the refusal, in the same words.
//
// Every run is made on one thread and compared; then again on two and on eight, which must
// give the same text to the last bit. Besides: progress is said once a realisation, in
// order, and what it throws stops the run and comes out once the threads have stopped.
//
// KOMPARTMENT_PROB_ONLY=text runs only the cases whose name holds it (for a sanitizer build).

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <functional>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#include "check.hpp"
#include "engine/analysis.hpp"
#include "engine/builder.hpp"
#include "engine/probabilistic.hpp"
#include "engine/project.hpp"
#include "engine/runlog.hpp"
#include "engine/runner.hpp"
#include "engine/split.hpp"
#include "engine/system.hpp"
#include "io/dataset.hpp"
#include "io/sample.hpp"
#include "service.hpp"
#include "stats/pdf.hpp"
#include "stats/sample.hpp"
#include "util/errors.hpp"
#include "util/json.hpp"
#include "util/jsnum.hpp"
#include "util/parity.hpp"

using namespace kompartment;

namespace {

constexpr double NaN = std::numeric_limits<double>::quiet_NaN();

std::string bits(double x) {
    if (std::isnan(x)) return "nan";
    std::uint64_t u;
    std::memcpy(&u, &x, 8);
    char buf[20];
    std::snprintf(buf, sizeof buf, "%016llx", static_cast<unsigned long long>(u));
    return buf;
}
std::string bits32(float x) {
    if (std::isnan(x)) return "nan";
    std::uint32_t u;
    std::memcpy(&u, &x, 4);
    char buf[12];
    std::snprintf(buf, sizeof buf, "%08x", static_cast<unsigned>(u));
    return buf;
}
std::string fnv(const std::string& text) {
    std::uint64_t h = 0xcbf29ce484222325ULL;
    for (unsigned char b : text) h = (h ^ b) * 0x100000001b3ULL;
    char buf[20];
    std::snprintf(buf, sizeof buf, "%016llx", static_cast<unsigned long long>(h));
    return buf;
}
std::string kept(const std::string& text) { return text.size() <= 300 ? "=" + text : "#" + fnv(text); }
std::string nums(const std::vector<double>& v) {
    std::string s;
    for (std::size_t i = 0; i < v.size(); i++) s += (i ? "," : "") + bits(v[i]);
    return s;
}
std::string nums32(const std::vector<float>& v) {
    std::string s;
    for (std::size_t i = 0; i < v.size(); i++) s += (i ? "," : "") + bits32(v[i]);
    return s;
}
std::string joined(const std::vector<std::string>& parts, const std::string& by) {
    std::string s;
    for (std::size_t i = 0; i < parts.size(); i++) s += (i ? by : "") + parts[i];
    return s;
}

/// The inputs' search as it was, slot by slot (`distributed_slots` before it passed over at once
/// a block none of whose entries has a distribution of its own): what it must still find.
std::vector<PlanEntry> slots_one_by_one(const System& sys) {
    const Builder& b = *sys.builder;
    std::vector<PlanEntry> out;
    for (const auto& pt : b.point_layout) {
        const Json spec = pdf_spec(pt->spec);
        if (!pdf_complete(spec)) continue;
        out.push_back(PlanEntry{pt->slot, pd_js_str(Json(pt->name)) + "@" + pd_js_number_str(pt->at), pt->index, spec});
    }
    const IndexSpace& space = *b.space;
    for (const auto& entry : b.param_layout) {
        const std::vector<std::string>& dims = entry->dims;
        for (int off = 0; off < entry->width; off++) {
            Tup tup = dims.empty() ? Tup() : tuple_by_list(space, dims, off);
            Tup at = space.pin_scenario(strings_of(entry->block.get("index_lists")), tup);
            const Json spec = pdf_spec(value_at(entry->block, "pdf", at));
            if (!pdf_complete(spec)) continue;
            out.push_back(PlanEntry{entry->base + off, entry->name, tup, spec});
        }
    }
    return out;
}

std::string said(const std::function<std::string()>& f) {
    try {
        return f();
    } catch (const ArgumentError& e) {
        return std::string("error:ArgumentError:") + e.what();
    } catch (const JuliaError& e) {
        if (e.kind == "ErrorException") return std::string("error:ErrorException:") + e.what();
        return "error:" + e.kind;
    } catch (const SolverError& e) {
        return "error:SolverError:" + e.message;
    } catch (const BuildError& e) {
        return std::string("error:BuildError:") + e.what();
    } catch (const std::invalid_argument& e) {
        return std::string("error:ArgumentError:") + e.what();
    }
}

std::string tdump(const Json& v) {
    switch (v.type()) {
        case Json::Type::Null: return "null";
        case Json::Type::Bool: return v.as_bool() ? "true" : "false";
        case Json::Type::Int: return "i" + std::to_string(v.as_int());
        case Json::Type::Float: return "f" + bits(v.as_double());
        case Json::Type::String: return "s(" + v.as_string() + ")";
        case Json::Type::Array: {
            std::string s = "[";
            for (std::size_t i = 0; i < v.size(); i++) s += (i ? "," : "") + tdump(v[i]);
            return s + "]";
        }
        case Json::Type::Object: {
            std::string s = "{";
            bool first = true;
            for (const auto& [k, x] : v.obj()) {
                s += (first ? "" : ";") + k + "=" + tdump(x);
                first = false;
            }
            return s + "}";
        }
    }
    return "";
}

std::vector<std::string> strings(const Json& list) {
    std::vector<std::string> out;
    for (const Json& v : list.arr()) out.push_back(v.as_string());
    return out;
}

ProbabilisticOptions options_of(const Json& o, int threads) {
    ProbabilisticOptions p;
    if (o.has("iterations")) p.iterations = o.get("iterations").as_double();
    p.seed = o.has("seed") ? o.get("seed") : Json(1);
    if (o.has("latin")) p.latin = o.get("latin").as_bool();
    if (o.has("varied")) p.varied = strings(o.get("varied"));
    if (o.has("keep")) p.keep = strings(o.get("keep"));
    p.threads = threads;
    if (o.has("range")) p.range = std::make_pair(o.get("range")[0].as_double(), o.get("range")[1].as_double());
    if (o.has("tornado")) p.tornado = o.get("tornado");
    if (o.has("gsa")) p.gsa = o.get("gsa");
    if (o.has("most_bytes")) p.most_bytes = o.get("most_bytes").as_int();
    if (o.has("asked_bytes")) p.asked_bytes = o.get("asked_bytes").as_int();
    if (o.has("large")) p.large = o.get("large").as_bool();
    return p;
}

Json array_of(std::size_t n, const std::function<Json(std::size_t)>& f) {
    Json a = Json::array();
    for (std::size_t i = 0; i < n; i++) a.push(f(i));
    return a;
}

/// The masks a case's bands are read under, made from the number of realisations.
std::vector<std::pair<std::string, Json>> masks(long long n) {
    const std::size_t m = static_cast<std::size_t>(std::max(0LL, n));
    std::vector<Json> mixed = {Json(1), Json(0), Json(0.5), Json(), Json("x"), Json(NaN), Json(true), Json(false), Json(-0.0), Json(2)};
    return {{"none", Json()},
            {"bools", array_of(m, [](std::size_t i) { return Json(i % 3 != 1); })},
            {"ints", array_of(m, [](std::size_t i) { return Json((i * 7) % 4 == 0 ? 0 : 1); })},
            {"mixed", array_of(m, [&](std::size_t i) { return mixed[i % mixed.size()]; })},
            {"short", array_of(m > 0 ? m - 1 : 0, [](std::size_t) { return Json(1); })},
            {"off", array_of(m, [](std::size_t) { return Json(0); })}};
}

std::vector<std::pair<std::string, Json>> percentile_lists() {
    return {{"default", Json()},
            {"tenths", Json::array({Json(0.1), Json(0.9)})},
            {"again", Json::array({Json(0.9), Json(0.5), Json(0.05), Json(0.5)})},
            {"odd", Json::array({Json(0), Json(1), Json(-1), Json("0.25"), Json(true), Json(), Json("x"), Json(NaN), Json(0.75)})},
            {"text", Json("0.3")}};
}

std::string bands_text(const std::vector<Band>& bs) {
    std::vector<std::string> lines;
    for (const Band& b : bs) {
        std::vector<std::string> q, n;
        for (const auto& y : b.q) q.push_back(nums(y));
        for (long long c : b.sd.n) n.push_back(std::to_string(c));
        lines.push_back("q=" + joined(q, ";") + " at=" + nums(b.quantiles) + " mean=" + nums(b.mean) + " sd=" + nums(b.sd.sd) + " n=" + joined(n, ",") +
                        " med=" + joined({nums(b.med.err_lo), nums(b.med.err_hi), nums(b.med.body_lo), nums(b.med.body_hi)}, ";") +
                        " flat=" + (b.flat ? "true" : "false"));
    }
    return joined(lines, "\n");
}

/// The questions the service is asked of a kept sample, made from its shape.
std::vector<std::pair<std::string, Json>> questions(long long n, long long count) {
    const std::size_t c = static_cast<std::size_t>(count);
    Json all = array_of(c, [](std::size_t k) { return Json(static_cast<long long>(k)); });
    const std::size_t m = static_cast<std::size_t>(std::max(0LL, n));
    auto Q = [](std::initializer_list<std::pair<std::string, Json>> items) { return Json::object(items); };
    return {{"realisations", Q({{"series", all}})},
            {"realisations", Json::object()},
            {"realisations", Q({{"series", Json(1)}})},
            {"column", Q({{"series", Json::array({Json(0), Json(count - 1)})}, {"at", Json(1)}})},
            {"column", Q({{"series", Json::array({Json(count - 1)})}, {"at", Json(1000000)}})},
            {"column", Q({{"series", Json::array({Json(0)})}, {"at", Json(-3)}})},
            {"column", Q({{"series", all}})},
            {"realisation", Q({{"series", all}, {"index", Json(n - 1)}})},
            {"realisation", Q({{"series", Json::array({Json(0)})}, {"index", Json(1000000)}})},
            {"realisation", Q({{"series", Json::array({Json(count - 1)})}, {"index", Json(-2)}})},
            {"bands", Q({{"percentiles", Json::array({Json(0.1), Json(0.9)})},
                         {"mask", array_of(m, [](std::size_t i) { return Json((i * 7) % 4 == 0 ? 0 : 1); })}})},
            {"bands", Q({{"percentiles", Json()}, {"mask", Json()}})},
            {"bands", Q({{"mask", array_of(m + 1, [](std::size_t) { return Json(1); })}})},
            {"realisations", Q({{"series", Json::array({Json(count)})}})},
            {"realisations", Q({{"series", Json::array({Json(true)})}})},
            {"realisations", Q({{"series", Json::array({Json(1.0)})}})},
            {"realisations", Q({{"series", Json::array({Json(-1)})}})},
            {"realisations", Q({{"series", Json("ab")}})},
            {"column", Q({{"series", Q({{"a", Json(1)}})}})},
            {"column", Q({{"series", Json::array({Json(0)})}, {"at", Json(2.5)}})},
            {"realisation", Q({{"series", Json::array({Json(0)})}, {"index", Json("x")}})},
            {"series", Q({{"labels", Json::array({Json("x")})}})},
            {"forget", Json::object()}};
}

std::string answer(const std::string& op, const ProbabilisticResults& prob, const Json& q) {
    std::string bytes = sample_answer_bytes(Json(op), prob, q);
    std::vector<double> v(bytes.size() / 8);
    if (!v.empty()) std::memcpy(v.data(), bytes.data(), v.size() * 8);
    return nums(v);
}

std::string entries_text(const std::vector<std::pair<std::string, std::string>>& entries) {
    std::vector<std::string> lines;
    for (const auto& [name, bytes] : entries) {
        if (name.size() >= 5 && name.compare(name.size() - 5, 5, ".json") == 0) lines.push_back(name + ":\n" + bytes);
        else lines.push_back(name + "=" + std::to_string(bytes.size()) + ":" + fnv(bytes));
    }
    return joined(lines, "\n");
}

std::string labels_of(const std::vector<std::pair<double, std::vector<double>>>& qs) {
    std::vector<std::string> parts;
    for (const auto& [q, y] : qs) parts.push_back(bits(q) + ":" + nums(y));
    return joined(parts, ";");
}

std::string spread_text(const MedianSpread& m) { return joined({nums(m.err_lo), nums(m.err_hi), nums(m.body_lo), nums(m.body_hi)}, ";"); }

std::string run_case(const Json& c, const Json& model, int threads) {
    auto project = std::make_shared<const Project>(model);
    ProbabilisticOptions o = options_of(c.get("options"), threads);
    ProbabilisticResults prob;
    std::string refused = said([&] {
        prob = run_probabilistic(project, o);
        return std::string();
    });
    if (!refused.empty()) return refused;
    const long long n = prob.iterations;
    std::vector<std::string> names = prob.names;
    Json plan = Json::array();
    for (const auto& e : prob.plan) plan.push(e.json());
    Json outputs = Json::array();
    for (const Json& x : prob.outputs) outputs.push(x);
    std::vector<std::string> lines = {"precision=" + prob.precision + " iterations=" + std::to_string(n) + " range=" + std::to_string(prob.first) + ":" +
                                          std::to_string(prob.last) + " held=" + std::to_string(prob.ran.size()),
                                      "plan=" + tdump(plan), "names=" + joined(names, "|"), "outputs=" + tdump(outputs), "t=" + nums(prob.t)};
    const std::size_t series = prob.single() ? prob.values32.size() : prob.values.size();
    for (std::size_t w = 0; w < series; w++)
        lines.push_back("series " + std::to_string(w + 1) + "=" + (prob.single() ? nums32(prob.values32[w]) : nums(prob.values[w])));
    std::string ran;
    for (std::uint8_t r : prob.ran) ran += std::to_string(r);
    Json inputs = Json::array();
    for (const Json& x : prob.inputs) inputs.push(x);
    lines.push_back("samples=" + nums(prob.samples.data));
    lines.push_back("ran=" + ran);
    lines.push_back("inputs=" + tdump(inputs));
    Json stats = prob.stats.shallow();
    stats.erase("ms");
    stats.erase("threads");
    lines.push_back("stats=" + tdump(stats));
    lines.push_back("labels=" + joined(prob.labels(), "|"));
    if (!prob.outputs.empty()) {
        const std::string label = prob.outputs.back().get("label").as_string();
        lines.push_back("realisations " + label + "=" + nums(prob.realisations(label)));
    }
    lines.push_back("no such label=" + said([&] { return nums(prob.realisations(std::string("no such label"))); }));
    if (!prob.names.empty()) lines.push_back("sample " + prob.names.back() + "=" + nums(prob.sample(prob.names.back())));
    prob.stats = prob.stats.shallow();
    prob.stats.set("ms", Json(1234.5));
    prob.stats.set("threads", Json(1));
    lines.push_back("log\n" + run_log(prob));
    prob.stats.set("threads", Json(3));
    lines.push_back("log\n" + joined(probabilistic_log_lines(prob), "\n"));
    for (bool whole : {true, false})
        lines.push_back(std::string("entries ") + (whole ? "true" : "false") + "\n" + said([&] { return entries_text(sample_entries(prob, Json("then"), whole)); }));
    const long long count = static_cast<long long>(an_count(prob));
    for (const auto& [pname, pct] : percentile_lists())
        for (const auto& [mname, mask] : masks(n)) {
            if (!(pname == "default" || mname == "none" || mname == "mixed")) continue;
            const Json* m = mask.is_null() ? nullptr : &mask;
            lines.push_back("bands " + pname + " " + mname + "\n" + said([&] { return bands_text(bands(prob, pct, m)); }));
        }
    for (const auto& [op, q] : questions(n, count)) lines.push_back("answer " + op + " " + json_text(q, 0) + "=" + said([&] { return answer(op, prob, q); }));
    if (count > 0) {
        const std::string label = an_output(prob, 1).get("label").as_string();
        const Json mask = masks(n)[1].second;
        lines.push_back("quantiles=" + said([&] { return labels_of(quantiles(prob, label)); }));
        lines.push_back("quantiles again=" + said([&] { return labels_of(quantiles(prob, label, {0.9, 0.1, 0.9}, &mask)); }));
        lines.push_back("mean=" + said([&] { return nums(realisations_mean(prob, label, &mask)); }));
        lines.push_back("median spread=" + said([&] { return spread_text(median_spread(prob, label, 1.959964, &mask)); }));
        const std::string last = an_output(prob, static_cast<std::size_t>(count)).get("label").as_string();
        lines.push_back("median spread last=" + said([&] { return spread_text(median_spread(prob, last, 1.0)); }));
    }
    return joined(lines, "\n");
}

std::string replay_case(const Json& c, const Json& model) {
    auto project = std::make_shared<const Project>(model);
    ProbabilisticOptions o = options_of(c.get("options"), 1);
    Replay r;
    std::string refused = said([&] {
        r = run_realisation(project, c.get("number").as_int(), o);
        return std::string();
    });
    if (!refused.empty()) return refused;
    Results& res = r.results;
    std::vector<std::string> counts, values;
    for (const char* key : {"nsteps", "nfailed", "nfevals", "events", "jumps", "restarts"})
        if (res.stats.has(key)) counts.push_back(std::string(key) + "=" + js_text(res.stats.get(key)));
    for (const auto& v : r.values) values.push_back(v.name + "=" + bits(v.value) + ":" + (v.held ? "true" : "false"));
    return "number=" + std::to_string(r.number) + " iterations=" + std::to_string(r.iterations) + " values=" + joined(values, "|") +
           "\npoints=" + std::to_string(res.t.size()) + " " + joined(counts, " ") + "\n" + res.to_csv();
}

std::string take_case(const Json& c, const Json& model) {
    auto project = std::make_shared<const Project>(model);
    auto sys = std::make_shared<System>(project);
    RunOptions options;
    options.on_grid = c.get("on_grid").as_bool();
    Results res = run_project(project, sys, options);
    std::vector<double> grid = project->time_grid();
    std::vector<Json> kept_;
    for (const Json& k : c.get("kept").arr()) kept_.push_back(k);
    std::vector<std::string> lines = {"rows=" + std::to_string(res.t.size()) + " grid=" + std::to_string(grid.size())};
    for (const auto& v : take_realisation(res, kept_, grid)) lines.push_back(nums(v));
    return joined(lines, "\n");
}

}  // namespace

int main() {
    // What auto learns of a model is kept in this process only: a sample's realisations are
    // solved in parts by what it has learned (`realisations_in_parts`), and a file of this
    // machine's would decide some here.
#if defined(_WIN32)
    _putenv_s("KOMPARTMENT_SPLIT_MEMORY", "0");
#else
    setenv("KOMPARTMENT_SPLIT_MEMORY", "0", 1);
#endif
    Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/probabilistic.json"));
    const char* dumps = std::getenv("KOMPARTMENT_FIXTURE_DUMPS");
    const char* only_env = std::getenv("KOMPARTMENT_PROB_ONLY");
    const std::string only = only_env ? only_env : "";
    set_parity(true);
    std::map<std::string, Json> examples;
    auto model_of = [&](const Json& c) {
        if (c.has("example")) {
            const std::string& ex = c.get("example").as_string();
            if (!examples.count(ex)) examples[ex] = parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/" + ex + ".json"));
            return examples[ex];
        }
        return fx.get("models").get(c.get("model").is_string() ? c.get("model").as_string() : c.get("name").as_string());
    };
    std::string all;
    int n = 0, runs = 0, refused = 0, threaded = 0;
    auto record = [&](const Json& c, const std::string& text) {
        std::string head = "## " + c.get("name").as_string() + " " + json_text(c.get("options"), 0);
        all += (n++ ? "\n\n" : "") + head + "\n" + text;
        CHECK_MSG(kept(text) == c.get("out").as_string(),
                  head + "\n   here:  " + kept(text).substr(0, 300) + "\n   there: " + c.get("out").as_string().substr(0, 300));
    };
    for (const Json& c : fx.get("cases").arr()) {
        if (!only.empty() && c.get("name").as_string().find(only) == std::string::npos) continue;
        const Json model = model_of(c);
        std::string text;
        try {
            text = run_case(c, model, 1);
        } catch (const std::exception& e) {
            text = std::string("raised here: ") + e.what();
        }
        record(c, text);
        runs++;
        if (text.rfind("error:", 0) == 0) {
            refused++;
            continue;
        }
        // The same run on two threads and on eight: the same, to the bit.
        for (int threads : {2, 8}) {
            std::string again;
            try {
                again = run_case(c, model, threads);
            } catch (const std::exception& e) {
                again = std::string("raised here: ") + e.what();
            }
            CHECK_MSG(again == text, c.get("name").as_string() + " " + json_text(c.get("options"), 0) + ": on " + std::to_string(threads) +
                                         " threads it differs from one");
            threaded++;
        }
    }
    for (const Json& c : fx.get("replays").arr()) {
        if (!only.empty() && c.get("name").as_string().find(only) == std::string::npos) continue;
        std::string text;
        try {
            text = replay_case(c, model_of(c));
        } catch (const std::exception& e) {
            text = std::string("raised here: ") + e.what();
        }
        record(c, text);
    }
    for (const Json& c : fx.get("takes").arr()) {
        if (!only.empty() && c.get("name").as_string().find(only) == std::string::npos) continue;
        std::string text;
        try {
            text = take_case(c, fx.get("models").get(c.get("name").as_string()));
        } catch (const std::exception& e) {
            text = std::string("raised here: ") + e.what();
        }
        record(c, text);
    }
    if (dumps && *dumps) std::ofstream(std::string(dumps) + "/probabilistic.cpp.txt", std::ios::binary) << all;

    // The inputs' search finds what it found slot by slot, in the same order, in every model of
    // these cases, of the designs' and of the bundled examples: blocks with a distribution of
    // their own, on some of their entries, on both, and with none.
    if (only.empty() || only == "slots") {
        Json designs = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/design.json"));
        std::vector<std::pair<std::string, Json>> models;
        for (const auto& [name, m] : fx.get("models").obj()) models.emplace_back("probabilistic: " + name, m);
        for (const auto& [name, m] : designs.get("models").obj()) models.emplace_back("design: " + name, m);
        for (const auto& file : std::filesystem::directory_iterator(std::string(KOMPARTMENT_REPO) + "/examples"))
            if (file.path().extension() == ".json") models.emplace_back("example: " + file.path().stem().string(), parse_json(check::read_file(file.path().string())));
        // Kd over the zones with its own distribution and none on its entries, which every zone
        // then draws from; its own not complete; its entries' alone; and none at all.
        auto kd_made = [&](const char* what, const std::function<void(Json&)>& change) {
            Json m = fx.get("models").get("every kind").copy();
            for (Json& p : m["parameters"].arr())
                if (p.get("name") == Json("Kd")) change(p);
            models.emplace_back(std::string("made up: ") + what, m);
        };
        kd_made("Kd's own for every zone", [](Json& p) {
            for (Json& e : p["entries"].arr()) e.erase("pdf");
        });
        kd_made("Kd's own not complete", [](Json& p) {
            for (Json& e : p["entries"].arr()) e.erase("pdf");
            p.set("pdf", parse_json(R"({"kind": "unif", "params": {"min": 0.1}})"));
        });
        kd_made("Kd's own as text", [](Json& p) {
            for (Json& e : p["entries"].arr()) e.erase("pdf");
            p.set("pdf", Json("unif(min=0.1,max=1)"));
        });
        kd_made("one of Kd's entries as text", [](Json& p) { p["entries"].arr()[1].set("pdf", Json("unif(min=0.1,max=1)")); });
        kd_made("Kd's entries' alone", [](Json& p) { p.erase("pdf"); });
        kd_made("Kd's none", [](Json& p) {
            for (Json& e : p["entries"].arr()) e.erase("pdf");
            p.set("pdf", Json());
        });
        int built = 0, found = 0, on_entries = 0, own = 0, none = 0, own_wide = 0;
        for (const auto& [name, m] : models) {
            std::unique_ptr<System> sys;
            try {
                sys = std::make_unique<System>(std::make_shared<const Project>(m));
            } catch (...) {
                continue;
            }
            built++;
            const std::vector<PlanEntry> quick = distributed_slots(*sys), slow = slots_one_by_one(*sys);
            bool same = quick.size() == slow.size();
            for (std::size_t k = 0; same && k < quick.size(); k++) same = json_text(quick[k].json(), 0) == json_text(slow[k].json(), 0);
            CHECK_MSG(same, name + ": the inputs' search finds " + std::to_string(quick.size()) + " slots, slot by slot " + std::to_string(slow.size()));
            found += static_cast<int>(slow.size());
            for (const auto& entry : sys->builder->param_layout) {
                bool listed = false;
                for (const Json& e : entry->block.get("entries").is_array() ? entry->block.get("entries").arr() : JArray{})
                    if (e.has("pdf")) listed = true;
                if (listed) on_entries++;
                else if (pd_truthy(entry->block.get("pdf"))) {
                    own++;
                    if (entry->width > 1 && pdf_complete(entry->block.get("pdf"))) own_wide++;
                } else {
                    none++;
                }
            }
        }
        CHECK_MSG(built >= 60 && found >= 200 && on_entries >= 10 && own >= 100 && own_wide >= 1 && none >= 50,
                  "the inputs' search tried on " + std::to_string(built) + " models, " + std::to_string(found) + " slots; blocks with a distribution on an entry " +
                      std::to_string(on_entries) + ", of their own " + std::to_string(own) + " (" + std::to_string(own_wide) + " over an index list), none " +
                      std::to_string(none));
    }

    // `percentiles_for` on odd lists.
    {
        auto lists = percentile_lists();
        const Json& want = fx.get("percentiles");
        CHECK_EQ(want.size(), lists.size());
        for (std::size_t k = 0; k < lists.size() && k < want.size(); k++)
            CHECK_MSG(nums(percentiles_for(lists[k].second)) == want[k].as_string(), "percentiles_for " + lists[k].first);
    }

    // Progress: once a realisation, one call at a time, `done` rising to the total; and what it
    // throws stops the run, coming out once every thread has finished the realisation it was on.
    if (only.empty() || only == "progress") {
        auto project = std::make_shared<const Project>(fx.get("models").get("every kind"));
        ProbabilisticOptions o;
        o.iterations = 40;
        o.threads = 8;
        std::vector<long long> seen;
        std::atomic<int> inside{0};
        bool overlapped = false;
        o.on_progress = [&](long long done, long long total) {
            if (inside.fetch_add(1) != 0) overlapped = true;
            seen.push_back(done);
            CHECK_EQ(total, 40);
            inside.fetch_sub(1);
        };
        ProbabilisticResults prob = run_probabilistic(project, o);
        CHECK_EQ(seen.size(), std::size_t{40});
        bool rising = true;
        for (std::size_t k = 0; k < seen.size(); k++) rising = rising && seen[k] == static_cast<long long>(k + 1);
        CHECK_MSG(rising, "progress counts each realisation once, rising");
        CHECK(!overlapped);
        CHECK(prob.stats.get("threads").as_int() == std::min(8, static_cast<int>(std::max(1u, std::thread::hardware_concurrency()))));

        struct Stop : std::exception {};
        ProbabilisticOptions s = o;
        long long calls = 0;
        s.on_progress = [&](long long done, long long) {
            calls++;
            if (done == 3) throw Stop();
        };
        bool stopped = false;
        try {
            run_probabilistic(project, s);
        } catch (const Stop&) {
            stopped = true;
        }
        CHECK_MSG(stopped, "what progress throws comes out of the run");
        // (The threads busy when it threw finish the realisation they are on, and say so.)
        CHECK_MSG(calls >= 3 && calls < 40, "the run stops: " + std::to_string(calls) + " realisations said");

        // A first realisation that fails fails the run, whatever the other threads did.
        auto first = std::make_shared<const Project>(fx.get("models").get("first fails"));
        ProbabilisticOptions f;
        f.iterations = 30;
        f.threads = 8;
        std::string failed = said([&] {
            run_probabilistic(first, f);
            return std::string();
        });
        CHECK_MSG(failed.rfind("error:SolverError:A starts at Infinity", 0) == 0, "the first realisation's failure fails the run: " + failed);
    }

    // A replayed realisation solved in its parts, where a run of the model would be split, is the
    // realisation solved whole: each part set by name as the whole build was (`set_inputs`). The
    // biosphere; the waste packages with an earthquake at a drawn rate, whose occurrences every
    // part draws from the seed and the number; the far field with a nuclide added and its Kd
    // drawn, whose path's layers are the realisation's; and a tornado's point, which draws no
    // events -- as the application's own test of its split replay. Every series at every time,
    // within so much of the larger of its peak and the model's absolute tolerance.
    {
        set_parity(false);
        auto load = [](const char* name) { return parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/" + name + ".json")); };
        auto pdf_of = [](const char* text) { return parse_json(text); };
        Json bio = load("biosphere");
        Json wp = load("waste-packages");
        for (std::size_t k = 0; k < wp["parameters"].size(); k++)
            if (wp["parameters"][k].get("name") == Json("quake_rate"))
                wp["parameters"][k].set("pdf", pdf_of(R"({"kind": "logu", "params": {"min": 1e-6, "max": 1e-4}, "values": null, "trmin": null, "trmax": null, "inorder": true, "pos": 0})"));
        Json ff = load("farfield");
        ff["nuclides"].push(Json("I-129"));
        ff["simulation"].set("spacing", Json("log"));
        ff["simulation"].erase("output_times");
        ff.set("expressions", Json::array());
        if (!ff["compartments"][0].get("entries").is_array()) ff["compartments"][0].set("entries", Json::array());
        ff["compartments"][0]["entries"].push(pdf_of(R"({"index": {"Radionuclides": "I-129"}, "initial": "1e12"})"));
        for (std::size_t k = 0; k < ff["parameters"].size(); k++)
            if (ff["parameters"][k].get("name") == Json("Kd_matrix")) {
                ff["parameters"][k]["entries"].push(pdf_of(R"({"index": {"Radionuclides": "I-129"}, "value": 0})"));
                ff["parameters"][k].set("pdf", pdf_of(R"({"kind": "unif", "params": {"min": 0.0005, "max": 0.002}})"));
            }
        auto as_split = [](const Json& m, const char* mode) {
            Json c = m.copy();
            c["simulation"].set("split", Json(mode));
            return std::make_shared<const Project>(c);
        };
        auto worst_of = [](Results& a, Results& b, double abstol) {
            if (a.t != b.t) return std::numeric_limits<double>::infinity();
            const std::vector<Json>& oa = a.outputs();
            const std::vector<Json>& ob = b.outputs();
            if (oa.size() != ob.size()) return std::numeric_limits<double>::infinity();
            std::vector<std::vector<double>> A = a.series_many(oa), B = b.series_many(ob);
            double worst = 0;
            for (std::size_t k = 0; k < A.size(); k++) {
                if (!(oa[k].get("label") == ob[k].get("label"))) return std::numeric_limits<double>::infinity();
                double peak = 0;
                for (double x : A[k])
                    if (std::isfinite(x)) peak = std::max(peak, std::fabs(x));
                for (std::size_t j = 0; j < A[k].size(); j++) worst = std::max(worst, std::fabs(A[k][j] - B[k][j]) / std::max(peak, abstol));
            }
            return worst;
        };
        struct Case {
            const char* name;
            Json model;
            DesignOptions d;
            long long number;
            double most;
        };
        DesignOptions eight;
        eight.seed = Json(5);
        eight.iterations = 8;
        DesignOptions five;
        five.seed = Json(7);
        five.iterations = 5;
        DesignOptions tornado;
        tornado.tornado = pdf_of(R"({"low": 0.05, "high": 0.95})");
        for (const Case& c : {Case{"the biosphere", bio, eight, 4, 1e-4}, Case{"the waste packages", wp, eight, 7, 1e-4},
                              Case{"the far field", ff, five, 3, 1e-8}, Case{"a tornado of the biosphere", bio, tornado, 5, 1e-4}}) {
            Replay whole = run_realisation(as_split(c.model, "off"), c.number, c.d);
            Replay parts = run_realisation(as_split(c.model, "on"), c.number, c.d);
            const Json& split = parts.results.stats.get("split");
            CHECK_MSG(split.get("used") == Json(true) && split.get("workers").as_double() >= 2,
                      std::string(c.name) + ": the replay was not split: " + json_text(split.get("why"), 0));
            CHECK_MSG(whole.results.stats.get("split").get("used") == Json(false), std::string(c.name) + ": the replay split off was split");
            const Json& abstol = c.model.get("simulation").get("abstol");
            const double worst = worst_of(parts.results, whole.results, abstol.is_number() ? abstol.as_double() : 0.0);
            CHECK_MSG(worst < c.most, std::string(c.name) + ": the parts differ from the whole by " + std::to_string(worst));
            // The same inputs said either way.
            bool same = parts.values.size() == whole.values.size();
            for (std::size_t k = 0; same && k < parts.values.size(); k++)
                same = parts.values[k].name == whole.values[k].name && check::same_bits(parts.values[k].value, whole.values[k].value);
            CHECK_MSG(same, std::string(c.name) + ": the replay's inputs differ split and whole");
        }

        // The rule, on plans made up for it: split, and expected at least half as many times
        // faster as there are threads.
        {
            SplitPlan p;
            p.use = true;
            p.predicted = 5.0;
            CHECK(realisations_in_parts(p, 10));
            p.predicted = 4.99;
            CHECK(!realisations_in_parts(p, 10));
            CHECK(realisations_in_parts(p, 9));
            p.predicted.reset();
            CHECK_MSG(!realisations_in_parts(p, 2), "a plan that predicts nothing");
            p.predicted = 8.0;
            p.use = false;
            CHECK_MSG(!realisations_in_parts(p, 2), "a plan that does not split");
        }

        // A sample of a model a run of which would be split, and expected to be quick enough for
        // it, is solved two realisations at a time, each in its parts on every thread, as a
        // replayed one is: the same sample solved side by side, each whole, to within so much of
        // every series' peak in every realisation; the same draws, the same realisations run;
        // `threads` 2 and `parts` how many threads each was split over. What decides is what
        // auto has learned of the model here: a split measured at 8 times a whole solve.
        const int here = static_cast<int>(std::max(1u, std::thread::hardware_concurrency()));
        const int four = std::min(4, here);
        // Once a run of the model has been timed as well (`solve_ms`), its parts are solved apart.
        auto learned = [](const Json& model, double gain, double solve_ms = 0) {
            split_memory_forget();
            auto project = std::make_shared<const Project>(model);
            Json known = Json::object({{"gain", Json(gain)}, {"bins", Json(4LL)}});
            if (solve_ms > 0) known.set("solve_ms", Json(solve_ms));
            split_remember(split_memory_key(layout_signature(System(project))), known);
            return project;
        };
        auto sample_worst = [](const ProbabilisticResults& a, const ProbabilisticResults& b, double abstol) {
            constexpr double inf = std::numeric_limits<double>::infinity();
            if (a.outputs.size() != b.outputs.size() || a.t != b.t || a.held() != b.held() || a.ran != b.ran || a.single() != b.single() ||
                a.samples.data.size() != b.samples.data.size())
                return inf;
            for (std::size_t k = 0; k < a.samples.data.size(); k++)
                if (!check::same_bits(a.samples.data[k], b.samples.data[k])) return inf;
            double worst = 0;
            for (std::size_t w = 0; w < a.outputs.size(); w++) {
                if (!(a.outputs[w].get("label") == b.outputs[w].get("label"))) return inf;
                for (long long i = 0; i < a.held(); i++) {
                    double peak = 0;
                    for (std::size_t j = 0; j < a.times(); j++)
                        if (std::isfinite(b.value(w, i, j))) peak = std::max(peak, std::fabs(b.value(w, i, j)));
                    for (std::size_t j = 0; j < a.times(); j++) {
                        const double x = a.value(w, i, j), y = b.value(w, i, j);
                        if (std::isnan(x) != std::isnan(y)) return inf;
                        if (std::isfinite(x) && std::isfinite(y) && x != y) worst = std::max(worst, std::fabs(x - y) / std::max(peak, abstol));
                    }
                }
            }
            return worst;
        };
        auto same_sample = [&](const ProbabilisticResults& a, const ProbabilisticResults& b) { return sample_worst(a, b, 0.0) == 0.0; };
        auto parts_of = [](const ProbabilisticResults& r) { return r.stats.get("parts").is_number() ? r.stats.get("parts").as_int() : 0LL; };
        // How many at a time in parts on so many threads: two, each over half of them, or one where
        // half would be one thread, which is no split.
        auto at_a_time = [](long long threads, long long held) { return threads / 2 >= 2 ? std::min<long long>(PROB_IN_PARTS_AT_ONCE, held) : 1LL; };
        for (const Case& c : {Case{"the biosphere", bio, eight, 0, 1e-4}, Case{"the waste packages", wp, eight, 0, 1e-4},
                              Case{"the far field", ff, five, 0, 1e-8}, Case{"a tornado of the biosphere", bio, tornado, 0, 1e-4}}) {
            ProbabilisticOptions o;
            static_cast<DesignOptions&>(o) = c.d;
            o.threads = 4;
            ProbabilisticResults parts = run_probabilistic(learned(c.model, 8.0), o);
            ProbabilisticResults whole = run_probabilistic(as_split(c.model, "off"), o);
            // Each task keeps the parts it builds for the realisations it solves after
            // (`keep_parts`): none kept or every one, the same sample to the bit; kept, each
            // task builds its parts once, not every realisation -- half as many builds at most.
            long long builds[2] = {0, 0};
            for (const double most : {0.0, std::numeric_limits<double>::infinity()}) {
                ProbabilisticOptions k = o;
                k.keep_parts = most;
                const long long before = parts_built();
                ProbabilisticResults r = run_probabilistic(learned(c.model, 8.0), k);
                builds[most > 0] = parts_built() - before;
                CHECK_MSG(same_sample(r, parts), std::string(c.name) + (most > 0 ? ": every part kept" : ": none kept") + ", not the same sample");
            }
            if (four >= 2)
                CHECK_MSG(builds[1] > 0 && 2 * builds[1] <= builds[0],
                          std::string(c.name) + ": " + std::to_string(builds[1]) + " parts built kept, " + std::to_string(builds[0]) + " not");
            if (four >= 2) {
                const long long at = at_a_time(four, parts.held());
                CHECK_MSG(parts.stats.get("threads").as_int() == at && parts_of(parts) >= 2 && parts_of(parts) <= four / at,
                          std::string(c.name) + ": not in parts, two at a time, each over half the threads: " + json_text(parts.stats, 0));
                const std::string log = run_log(parts);
                CHECK_MSG(log.find("  " + in_parts_text(at) + ", each split over " + std::to_string(parts_of(parts)) + " threads in its independent parts\n") !=
                                  std::string::npos &&
                              log.find("  over ") == std::string::npos,
                          std::string(c.name) + ": the log says how: " + log);
            }
            CHECK_MSG(!whole.stats.has("parts") && whole.stats.get("threads").as_int() == std::min<long long>(four, whole.held()),
                      std::string(c.name) + ": split off, not side by side: " + json_text(whole.stats, 0));
            const Json& abstol = c.model.get("simulation").get("abstol");
            const double worst = sample_worst(parts, whole, abstol.is_number() ? abstol.as_double() : 0.0);
            CHECK_MSG(worst < c.most, std::string(c.name) + ": the sample in parts differs from the sample whole by " + std::to_string(worst));
            // Each realisation solved so is its replay -- split as a run of the model on as many
            // threads as each was split over is -- to the bit: two at a time, neither solved with
            // the other's inputs.
            if (four >= 2) {
                RunOptions run;
                run.threads = static_cast<int>(parts_of(parts));
                run.on_grid = true;
                auto project = learned(c.model, 8.0);
                long long differs = -1;
                for (long long i = 0; differs < 0 && i < parts.held(); i++) {
                    Replay replay = run_realisation(project, i + 1, c.d, run);
                    const std::vector<std::vector<double>> taken = take_realisation(replay.results, parts.outputs, parts.t);
                    bool same = taken.size() == parts.outputs.size() && replay.results.stats.get("split").get("used") == Json(true);
                    for (std::size_t w = 0; same && w < taken.size(); w++)
                        for (std::size_t j = 0; same && j < parts.times(); j++) same = check::same_bits(taken[w][j], parts.value(w, i, j));
                    if (!same) differs = i + 1;
                }
                CHECK_MSG(differs < 0, std::string(c.name) + ": realisation " + std::to_string(differs) + " in parts is not its replay");
            }
            // Its realisations on two threads: one after another -- half of two threads is one, which
            // is no split -- each split over both; the same within the tolerance, not to the bit: a
            // part's steps are its own.
            if (here >= 2) {
                o.threads = 2;
                ProbabilisticResults two = run_probabilistic(learned(c.model, 8.0), o);
                CHECK_MSG(parts_of(two) == 2 && two.stats.get("threads").as_int() == 1,
                          std::string(c.name) + ": on two threads " + json_text(two.stats, 0));
                CHECK_MSG(sample_worst(two, whole, abstol.is_number() ? abstol.as_double() : 0.0) < c.most, std::string(c.name) + ": on two threads");
            }
        }

        // Side by side, each whole, as before -- the same sample to the bit -- where the rule
        // says so: a split measured at 1.5 times a whole solve, on four threads; splitting
        // switched off; a split asked for of a model too small for auto to split; one thread;
        // each realisation kept on its own times, which differ in every part.
        {
            ProbabilisticOptions o;
            static_cast<DesignOptions&>(o) = eight;
            o.threads = 4;
            ProbabilisticResults whole = run_probabilistic(as_split(bio, "off"), o);
            ProbabilisticResults little = run_probabilistic(learned(bio, 1.5), o);
            CHECK_MSG((parts_of(little) > 0) == (four >= 2 && 1.5 >= four / 2.0), "a split of 1.5: " + json_text(little.stats, 0));
            if (parts_of(little) == 0) CHECK_MSG(same_sample(little, whole), "a split of 1.5: the sample whole, to the bit");
            learned(bio, 8.0);
            ProbabilisticResults off = run_probabilistic(as_split(bio, "off"), o);
            CHECK_MSG(parts_of(off) == 0 && same_sample(off, whole), "off: " + json_text(off.stats, 0));
            split_memory_forget();
            ProbabilisticResults on = run_probabilistic(as_split(bio, "on"), o);
            CHECK_MSG(parts_of(on) == 0 && same_sample(on, whole), "on, 16 states: " + json_text(on.stats, 0));
            o.threads = 1;
            ProbabilisticResults one = run_probabilistic(learned(bio, 8.0), o);
            CHECK_MSG(parts_of(one) == 0 && one.stats.get("threads").as_int() == 1 && same_sample(one, whole), "one thread: " + json_text(one.stats, 0));
            Json both = bio.copy();
            both["simulation"].set("spacing", Json("both"));
            ProbabilisticOptions t = o;
            t.threads = 4;
            t.own_times = true;
            ProbabilisticResults own = run_probabilistic(learned(both, 8.0), t);
            CHECK_MSG(parts_of(own) == 0 && own.stats.get("threads").as_int() == std::min<long long>(four, own.held()), "own times: " + json_text(own.stats, 0));
        }

        // Fewer realisations at once than the threads, where the memory has room for no more
        // (`at_once`): in their parts, one at a time over every thread or two over half of them
        // each -- the same realisations within the tolerance either way -- and side by side, each
        // whole, no more threads than that: the same sample to the bit.
        if (four >= 2) {
            ProbabilisticOptions o;
            static_cast<DesignOptions&>(o) = eight;
            o.threads = 4;
            o.at_once = 1;
            ProbabilisticResults one = run_probabilistic(learned(bio, 8.0), o);
            CHECK_MSG(one.stats.get("threads").as_int() == 1 && parts_of(one) >= 2 && parts_of(one) <= four,
                      "one at once, in parts: " + json_text(one.stats, 0));
            CHECK_MSG(run_log(one).find("  one after another, each split over " + std::to_string(parts_of(one)) + " threads in its independent parts\n") !=
                          std::string::npos,
                      "one at once: " + run_log(one));
            o.at_once = 2;
            ProbabilisticResults two = run_probabilistic(learned(bio, 8.0), o);
            const long long at = at_a_time(four, 2);
            CHECK_MSG(two.stats.get("threads").as_int() == at && parts_of(two) >= 2 && parts_of(two) <= four / at,
                      "two at once, in parts: " + json_text(two.stats, 0));
            const Json& bio_abstol = bio.get("simulation").get("abstol");
            CHECK_MSG(sample_worst(one, two, bio_abstol.is_number() ? bio_abstol.as_double() : 0.0) < 1e-4,
                      "in parts, one at a time and two: not the same realisations within the tolerance");
            ProbabilisticResults side = run_probabilistic(as_split(bio, "off"), o);
            o.at_once = 0;
            ProbabilisticResults every = run_probabilistic(as_split(bio, "off"), o);
            CHECK_MSG(parts_of(side) == 0 && side.stats.get("threads").as_int() == 2 && same_sample(side, every),
                      "two at once, side by side: " + json_text(side.stats, 0));
            // More at once than the threads is the threads.
            o.at_once = 16;
            ProbabilisticResults many = run_probabilistic(as_split(bio, "off"), o);
            CHECK_MSG(many.stats.get("threads").as_int() == std::min<long long>(four, many.held()), "sixteen at once on four threads: " +
                                                                                                         json_text(many.stats, 0));
        }

        // A realisation whose split does not add up -- a part of this model cannot start -- is
        // solved whole, and the rest side by side, each whole: the sample whole, to the bit. (Its
        // transfer's rate drawn, so that there is a sample.) Those side by side are those the two
        // solving in parts had not taken: two, or three where one of them had finished its first
        // before the other took one.
        {
            Json fx_split = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/split.json"));
            Json fails = fx_split.get("models").get("a part that fails").copy();
            fails["parameters"].push(pdf_of(R"({"name": "k", "value": 0.1, "index_lists": [], "pdf": {"kind": "unif", "params": {"min": 0.05, "max": 0.15}}})"));
            fails["transfers"][0].set("rate", Json("k"));
            ProbabilisticOptions o;
            o.iterations = 4;
            o.threads = 4;
            ProbabilisticResults tried = run_probabilistic(learned(fails, 8.0), o);
            ProbabilisticResults whole = run_probabilistic(as_split(fails, "off"), o);
            const long long side = tried.stats.get("threads").as_int();
            CHECK_MSG(parts_of(tried) == 0 && (four >= 2 ? side == 2 || side == std::min(four, 3) : side == 1),
                      "a part that fails: " + json_text(tried.stats, 0));
            CHECK_MSG(same_sample(tried, whole), "a part that fails: the sample whole, to the bit");
        }

        // How far along, and a stop, in parts: the bar hears from inside the realisations being
        // solved -- two at a time, so up to two of them along -- and a stop asked for inside one
        // stops its parts, the other's and the run. So where their parts are solved apart, more
        // of them than each has threads and one after another, with no clock between them.
        for (const double solve_ms : {0.0, 40000.0}) {
            if (four < 2) break;
            ProbabilisticOptions o;
            static_cast<DesignOptions&>(o) = eight;
            o.threads = 4;
            std::vector<long long> done;
            long long parts_heard = 0;
            o.on_progress = [&](long long d, long long) { done.push_back(d); };
            double most_along = 0;
            o.on_part = [&](long long, long long total, double part) {
                CHECK_EQ(total, 8);
                most_along = std::max(most_along, part);
                if (part > 0) parts_heard++;
            };
            ProbabilisticResults heard = run_probabilistic(learned(bio, 8.0, solve_ms), o);
            CHECK_MSG(parts_of(heard) >= 2 && done.size() == 8 && done.back() == 8, "progress in parts: " + json_text(heard.stats, 0));
            CHECK_MSG(parts_heard > 0 && most_along <= PROB_IN_PARTS_AT_ONCE,
                      "the bar hears how far along the realisations in parts are: " + std::to_string(most_along));
            RunOptions replay;
            replay.threads = static_cast<int>(parts_of(heard));
            const Json split = run_realisation(learned(bio, 8.0, solve_ms), 1, eight, replay).results.stats.get("split");
            CHECK_MSG(split.get("used") == Json(true) && split.has("apart") == (solve_ms > 0 && parts_of(heard) < 4),
                      "a realisation's parts apart once a run of the model is timed: " + split.get("why").as_string());
            ProbabilisticOptions s;
            static_cast<DesignOptions&>(s) = eight;
            s.threads = 4;
            // Asked from both realisations' parts at once.
            std::atomic<long long> asked{0};
            s.stopped = [&] { return ++asked > 1; };
            std::string kind;
            try {
                run_probabilistic(learned(bio, 8.0, solve_ms), s);
            } catch (const SolverError& e) {
                kind = e.kind;
            }
            CHECK_MSG(kind == "aborted", "a stop inside a realisation in parts: '" + kind + "'");
        }
        split_memory_forget();
    }

    // A realisation restarts at the times it drew. The year a source opens is drawn, and the
    // switch times name it: 100 a year for five years, and nothing leaves. Restarted at the
    // model's own year the solver steps over the source, and every realisation holds nothing.
    {
        auto drawn = std::make_shared<const Project>(parse_json(R"json({"name": "Drawn", "simulation": {"start_time": 0, "end_time": 1000, "output_points": 11,
            "spacing": "linear", "solver": "ndf", "rtol": 1e-6, "abstol": 1e-9, "time_unit": "year",
            "switch_times": ["t_on", "t_off"]},
            "parameters": [{"name": "t_on", "value": 400, "pdf": {"kind": "unif", "params": {"min": 100, "max": 900},
                "values": null, "trmin": null, "trmax": null, "inorder": true, "pos": 0}}],
            "expressions": [{"name": "t_off", "equation": "t_on + 5"}],
            "compartments": [{"name": "Lake", "initial": "0"}],
            "inflows": [{"name": "Leak", "to": "Lake", "rate": "if(time > t_on, if(time <= t_off, 100, 0), 0)"}]})json"));
        for (const char* tornado : {"", R"({"low": 0.1, "high": 0.9})"}) {
            ProbabilisticOptions o;
            o.iterations = 6;
            o.seed = Json(3);
            if (*tornado) o.tornado = parse_json(tornado);
            for (long long k = 0; k < (*tornado ? 3 : 6); k++) {
                Replay one = run_realisation(drawn, k, o);
                const double held = one.results.y.back()[0];
                CHECK_MSG(std::fabs(held / 500.0 - 1.0) < 1e-4, "opened at " + std::to_string(one.values[0].value) + ", and holds " + std::to_string(held));
            }
        }
    }

    set_parity(false);
    std::printf("%d cases (%d runs, %d refused, %d run again on more threads)\n", n, runs, refused, threaded);
    return check::summary("test_probabilistic");
}
