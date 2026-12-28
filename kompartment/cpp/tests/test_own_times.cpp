// Probabilistic runs that keep each realisation on its own times (`own_times`): its times and
// its kept series are those of the realisation replayed as a run -- the solver's steps and the
// output times -- to the bit, on one thread and on several, and its series at the output times
// are those a run on the output times alone keeps; a model spaced otherwise is refused, and a
// realisation that fails has the output times with NaN at them. The result file: every
// realisation on its own times (`/time` a times x realisations matrix, each realisation's times
// first in its column and zeros after them, `n_times` beside it), one by its number on its own
// times, their mean on the output times, `/time_n_times` for more realisations than an
// attribute holds, and a time origin taken off the times and not the zeros.
//
// The Python and Julia packages' runs and files are the same to the byte (python/tests/test_exports.py,
// RealisationsOnTheirOwnTimes; julia/test/engine/probabilistic.jl).

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <memory>
#include <string>
#include <tuple>
#include <variant>
#include <vector>

#include "check.hpp"
#include "engine/probabilistic.hpp"
#include "engine/project.hpp"
#include "engine/runner.hpp"
#include "io/hdf5.hpp"
#include "io/resultfile.hpp"
#include "util/errors.hpp"
#include "util/json.hpp"
#include "util/parity.hpp"

using namespace kompartment;

namespace {

Json example(const std::string& name) {
    return parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/" + name + ".json"));
}

/// The biosphere example, its output times spaced so, `points` of them.
Json biosphere(const char* spacing, int points = 20) {
    Json raw = example("biosphere");
    raw["simulation"].set("spacing", Json(spacing));
    raw["simulation"].set("output_points", Json(points));
    return raw;
}

ProbabilisticOptions options(int iterations, int threads, bool own) {
    ProbabilisticOptions o;
    o.iterations = iterations;
    o.seed = Json(3);
    o.threads = threads;
    o.own_times = own;
    return o;
}

const H5Dataset* dataset_at(const H5Group& root, const std::string& name) {
    const H5Node* n = root.child(name);
    return n != nullptr && !n->is_group() ? static_cast<const H5Dataset*>(n) : nullptr;
}

/// The dataset of a series, by its label (the attribute `name`), anywhere in the tree.
const H5Dataset* series_at(const H5Group& group, const std::string& label) {
    for (const auto& [name, node] : group.children()) {
        if (node->is_group()) {
            if (const H5Dataset* d = series_at(static_cast<const H5Group&>(*node), label)) return d;
            continue;
        }
        const Json* named = node->attrs.find("name");
        if (named != nullptr && named->is_string() && named->as_string() == label) return static_cast<const H5Dataset*>(node.get());
    }
    return nullptr;
}

std::vector<double> doubles(const H5Dataset& d) {
    if (const auto* v = std::get_if<std::vector<double>>(&d.data)) return *v;
    if (const auto* f = std::get_if<std::vector<float>>(&d.data)) return std::vector<double>(f->begin(), f->end());
    return {};
}

long long dim(const H5Dataset& d, std::size_t k) { return d.dims && d.dims->size() > k ? (*d.dims)[k].as_int() : -1; }

}  // namespace

int main() {
    set_parity(true);
    auto project = std::make_shared<const Project>(biosphere("both"));
    const ProbabilisticResults grid = run_probabilistic(project, options(5, 1, false));
    CHECK(!grid.on_own_times && grid.own_t.empty());
    CHECK(grid.times_of(2) == grid.t);

    // Every realisation on its own times, as it runs replayed, on any number of threads.
    ProbabilisticResults own;
    for (int threads : {1, 2, 8}) {
        own = run_probabilistic(project, options(5, threads, true));
        CHECK(own.on_own_times);
        CHECK_EQ(own.own_t.size(), std::size_t{5});
        CHECK(own.t == grid.t);
        for (std::size_t w = 0; w < own.outputs.size(); w++)
            for (long long i = 0; i < 5; i++)
                for (std::size_t j = 0; j < own.t.size(); j++) CHECK_BITS(own.value(w, i, j), grid.value(w, i, j));
        for (long long i = 0; i < 5; i++) {
            DesignOptions d;
            d.iterations = 5;
            d.seed = Json(3);
            Replay replay = run_realisation(project, i + 1, d);
            CHECK_MSG(replay.results.t == own.times_of(i), "realisation " + std::to_string(i + 1) + " on " + std::to_string(threads) + " threads");
            CHECK(own.times_of(i).size() > own.t.size());
            std::vector<std::vector<double>> cols = replay.results.series_many(own.outputs);
            for (std::size_t w = 0; w < own.outputs.size(); w++) {
                const std::vector<double> mine = own.own_series(w, i);
                CHECK_EQ(mine.size(), cols[w].size());
                for (std::size_t j = 0; j < mine.size() && j < cols[w].size(); j++) CHECK_BITS(mine[j], cols[w][j]);
            }
        }
    }

    // Spaced otherwise, refused before anything runs.
    for (const auto& [spacing, said] : {std::pair<const char*, const char*>{"log", "a grid"}, {"solver", "the solver's steps alone"}}) {
        std::string message;
        try {
            run_probabilistic(std::make_shared<const Project>(biosphere(spacing)), options(2, 1, true));
        } catch (const ArgumentError& e) {
            message = e.what();
        }
        CHECK_MSG(message.find(std::string("spaced 'both' (this model's are ") + said + ")") != std::string::npos, spacing + (": " + message));
    }

    // A realisation that fails: the output times, and NaN at them.
    {
        Json raw = biosphere("both");
        for (Json& p : raw["parameters"].arr())
            if (p.get("name") == "geoTransit")
                p.set("pdf", parse_json(R"({"kind": "pg", "values": [2e-4, 2e-4, 1e308, 2e-4], "inorder": true, "pos": 0})"));
        for (int threads : {1, 2}) {
            ProbabilisticOptions o = options(4, threads, true);
            o.seed = Json(1);
            const ProbabilisticResults p = run_probabilistic(std::make_shared<const Project>(raw), o);
            CHECK(p.ran == (std::vector<std::uint8_t>{1, 1, 0, 1}));
            CHECK(p.times_of(2) == p.t);
            bool all_nan = true;
            for (double x : p.own_series(0, 2)) all_nan = all_nan && std::isnan(x);
            CHECK(all_nan);
            CHECK(p.times_of(3).size() > p.t.size());
        }
    }

    // The file: every realisation on its own times.
    {
        ProbabilisticTreeOptions o;
        const auto tree = probabilistic_tree(own, o);
        const H5Dataset* time = dataset_at(*tree, "time");
        CHECK(time != nullptr);
        std::size_t rows = 0;
        for (const auto& ti : own.own_t) rows = std::max(rows, ti.size());
        if (time != nullptr) {
            CHECK_EQ(dim(*time, 0), static_cast<long long>(rows));
            CHECK_EQ(dim(*time, 1), 5LL);
            const Json* counts = time->attrs.find("n_times");
            CHECK(counts != nullptr && counts->is_array() && counts->size() == 5);
            for (std::size_t i = 0; counts != nullptr && i < 5; i++) CHECK_EQ(counts->arr()[i].as_double(), static_cast<double>(own.own_t[i].size()));
            CHECK(time->attrs.find("probabilistic") != nullptr && *time->attrs.find("probabilistic") == Json(true));
            const std::vector<double> t = doubles(*time);
            for (std::size_t i = 0; i < 5; i++)
                for (std::size_t j = 0; j < rows; j++) CHECK_BITS(t[j * 5 + i], j < own.own_t[i].size() ? own.own_t[i][j] : 0.0);
        }
        CHECK(dataset_at(*tree, "time_n_times") == nullptr);
        int seen = 0;
        for (std::size_t w = 0; w < own.outputs.size(); w++) {
            const Json& td = own.outputs[w].get("timeDependent");
            if (td.is_bool() && !td.as_bool()) continue;
            const H5Dataset* d = series_at(*tree, own.outputs[w].get("label").as_string());
            CHECK(d != nullptr);
            if (d == nullptr) continue;
            seen++;
            CHECK_EQ(dim(*d, 0), static_cast<long long>(rows));
            const std::vector<double> v = doubles(*d);
            for (long long i = 0; i < 5; i++) {
                const std::vector<double> mine = own.own_series(w, i);
                for (std::size_t j = 0; j < rows; j++)
                    CHECK_BITS(v[j * 5 + static_cast<std::size_t>(i)], j < mine.size() ? static_cast<double>(static_cast<float>(mine[j])) : 0.0);
            }
        }
        CHECK(seen > 0);

        // One by its number on its own times; the mean on the output times.
        o.want = Json(3);
        const auto one = probabilistic_tree(own, o);
        CHECK(doubles(*dataset_at(*one, "time")) == own.own_t[2]);
        o.want = Json("mean");
        const auto mean = probabilistic_tree(own, o);
        CHECK(doubles(*dataset_at(*mean, "time")) == own.t);

        // A time origin is taken off each realisation's times, and the zeros after them stay.
        const Stamp when = Stamp::local(2026, 12, 2, 10, 0, 0);
        ProbabilisticSaveOptions so;
        so.time_origin = 10;
        so.now = when;
        const std::string path = std::string(std::getenv("TMPDIR") ? std::getenv("TMPDIR") : "/tmp") + "/kompartment_own_times_test.h5";
        save_probabilistic(own, path, so);
        const std::string shifted = check::read_file(path);
        std::remove(path.c_str());
        ProbabilisticTreeOptions plain;
        plain.now = when;
        auto expected = probabilistic_tree(own, plain);
        auto* et = const_cast<H5Dataset*>(dataset_at(*expected, "time"));
        auto& data = std::get<std::vector<double>>(et->data);
        for (std::size_t i = 0; i < 5; i++)
            for (std::size_t j = 0; j < own.own_t[i].size(); j++) data[j * 5 + i] -= 10;
        CHECK_MSG(shifted == write_hdf5(*expected), "a time origin shifts the own times and not the zeros after them");
    }

    // More realisations than an attribute holds: their numbers of times in /time_n_times.
    {
        Json raw = example("decay-chain");
        raw["simulation"].set("spacing", Json("both"));
        raw["simulation"].set("output_points", Json(12));
        raw["simulation"].set("end_time", Json(1000));
        raw["simulation"].set("rtol", Json(1e-3));
        raw["simulation"].set("abstol", Json(1e-3));
        raw.set("parameters", parse_json(R"([{"name": "k", "value": 0.01, "unit": "1/year",
            "pdf": {"kind": "logu", "params": {"min": 1e-3, "max": 1e-1}, "inorder": true, "pos": 0}}])"));
        raw["compartments"].push(parse_json(R"({"name": "Out", "unit": "Bq", "handle_decay": true,
            "initial": {"Pu-241": "0", "Am-241": "0", "Np-237": "0", "U-233": "0", "Th-229": "0"}})"));
        raw["transfers"].push(parse_json(R"({"name": "Leak", "from": "Waste", "to": "Out", "rate": "k"})"));
        const long long n = static_cast<long long>(MOST_N_TIMES_ATTRIBUTE) + 1;
        ProbabilisticOptions o = options(static_cast<int>(n), 0, true);
        const ProbabilisticResults many = run_probabilistic(std::make_shared<const Project>(raw), o);
        const auto tree = probabilistic_tree(many, ProbabilisticTreeOptions{});
        const H5Dataset* time = dataset_at(*tree, "time");
        const H5Dataset* counts = dataset_at(*tree, "time_n_times");
        CHECK(time != nullptr && time->attrs.find("n_times") == nullptr && dim(*time, 1) == n);
        CHECK(counts != nullptr && counts->dt == H5Type::I32);
        if (counts != nullptr) {
            const std::vector<double> c = doubles(*counts);
            CHECK_EQ(c.size(), static_cast<std::size_t>(n));
            for (std::size_t i = 0; i < c.size(); i++) CHECK_EQ(c[i], static_cast<double>(many.own_t[i].size()));
        }
    }
    // A sub-system named among the series kept (`held_sums`): on its own times a sum is its parts there,
    // added in their order, to the bit -- on one thread and on several -- and at the output times what a run
    // on them alone keeps.
    {
        auto sub = std::make_shared<const Project>(parse_json(R"({"name": "sub-systems", "simulation": {"start_time": 0,
            "end_time": 10, "output_points": 5, "spacing": "both", "solver": "ndf", "rtol": 1e-6, "abstol": 1e-9, "time_unit": "year"},
          "index_lists": [{"name": "N", "indices": [{"name": "a"}, {"name": "b"}]}],
          "systems": ["Vault", "Vault.Inner"],
          "parameters": [{"name": "k", "value": 0.05, "unit": "1/year", "pdf": {"kind": "logu", "params": {"min": 0.01, "max": 0.2}}}],
          "compartments": [{"name": "Waste", "system": "Vault", "initial": "1", "index_lists": ["N"]},
                           {"name": "Buffer", "system": "Vault", "initial": "0", "index_lists": ["N"]},
                           {"name": "Core", "system": "Vault.Inner", "initial": "2", "index_lists": ["N"]},
                           {"name": "Rock", "initial": "0", "index_lists": ["N"]}],
          "transfers": [{"name": "leach", "from": "Vault.Waste", "to": "Vault.Buffer", "rate": "k", "index_lists": ["N"]},
                        {"name": "core", "from": "Vault.Inner.Core", "to": "Vault.Buffer", "rate": "k * 0.5", "index_lists": ["N"]},
                        {"name": "escape", "from": "Vault.Buffer", "to": "Rock", "rate": "0.5", "index_lists": ["N"]}],
          "expressions": [], "inflows": []})"));
        const std::vector<std::string> keep{"Vault", "Vault.Waste", "Vault.Buffer", "Vault.Inner.Core"};
        ProbabilisticOptions on_grid = options(4, 1, false);
        on_grid.keep = keep;
        const ProbabilisticResults grid_only = run_probabilistic(sub, on_grid);
        for (int threads : {1, 4}) {
            ProbabilisticOptions o = options(4, threads, true);
            o.keep = keep;
            const ProbabilisticResults r = run_probabilistic(sub, o);
            auto at = [&](const std::string& label) {
                for (std::size_t w = 0; w < r.outputs.size(); w++)
                    if (r.outputs[w].get("label").is_string() && r.outputs[w].get("label").as_string() == label) return w;
                return r.outputs.size();
            };
            const std::size_t sum = at("Vault [b]");
            CHECK_MSG(sum < r.outputs.size() && r.outputs[sum].get("kind") == "system", "no sum of Vault [b]");
            if (sum >= r.outputs.size()) continue;
            for (long long i = 0; i < 4; i++) {
                const std::vector<double> got = r.own_series(sum, i);
                std::vector<double> want(got.size(), 0.0);
                for (const char* member : {"Vault.Waste [b]", "Vault.Buffer [b]", "Vault.Inner.Core [b]"}) {
                    const std::vector<double> part = r.own_series(at(member), i);
                    CHECK_EQ(part.size(), got.size());
                    for (std::size_t j = 0; j < want.size() && j < part.size(); j++) want[j] += part[j];
                }
                CHECK(got.size() > r.t.size());
                for (std::size_t j = 0; j < got.size(); j++) CHECK_BITS(got[j], want[j]);
                for (std::size_t j = 0; j < r.t.size(); j++) CHECK_BITS(r.value(sum, i, j), grid_only.value(sum, i, j));
            }
        }
    }
    // How far along the realisations being solved are (`on_part`): heard while they are solved, within
    // bounds, each by the output times it has passed, not by its share of the span, the count rising,
    // the last with nothing being solved -- and no number changed by it.
    {
        CHECK(grid_share({0, 10, 20, 30}, 15) == 0.5 && grid_share({0, 10, 20, 30}, -1) == 0.0 && grid_share({0, 10, 20, 30}, 30) == 1.0 &&
              grid_share({0, 10, 20, 30}, 0) == 0.25 && grid_share({0, 10, 20, 30}, std::nan("")) == 0.0);
        auto bio = std::make_shared<const Project>(biosphere("both"));
        for (int threads : {1, 4}) {
            std::vector<std::tuple<long long, long long, double>> heard;
            ProbabilisticOptions told = options(6, threads, false);
            told.on_part = [&](long long done, long long total, double part) { heard.emplace_back(done, total, part); };
            const ProbabilisticResults with = run_probabilistic(bio, told);
            const ProbabilisticResults plain = run_probabilistic(bio, options(6, threads, false));
            for (std::size_t w = 0; w < plain.outputs.size(); w++)
                for (long long i = 0; i < 6; i++)
                    for (std::size_t j = 0; j < plain.t.size(); j++) CHECK_BITS(with.value(w, i, j), plain.value(w, i, j));
            bool bounded = !heard.empty(), some = false, rising = true, by_times = true;
            long long was = 0;
            for (const auto& [done, total, part] : heard) {
                const double passed = part * static_cast<double>(plain.t.size());
                by_times = by_times && std::fabs(passed - std::round(passed)) < 1e-9;
                bounded = bounded && total == 6 && done >= 0 && done <= 6 && part >= 0.0 && part <= threads;
                some = some || part > 0.0;
                rising = rising && done >= was;
                was = done;
            }
            CHECK_MSG(bounded && some && rising && by_times, "on " + std::to_string(threads) + " threads: " + std::to_string(heard.size()) + " heard");
            CHECK(!heard.empty() && std::get<0>(heard.back()) == 6 && std::get<2>(heard.back()) == 0.0);
        }
    }
    return check::summary("test_own_times");
}
