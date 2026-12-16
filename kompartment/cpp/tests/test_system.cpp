// A built system against the Julia engine's, with parity on
// (tools/system_fixtures.jl writes tests/fixtures/system.json): the initial
// state, the slots that never move, and at a few instants and states the
// derivative and every algebraic slot, to the bit. Then, with parity off, the
// derivative from the merged matrix against the one summed term by term, and the
// same derivatives shared with threads that help against them made on one thread,
// to the bit -- the clock's own slots too, every statement of their pass handed out.

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <memory>
#include <thread>
#include <vector>

#include "check.hpp"
#include "engine/builder.hpp"
#include "engine/system.hpp"
#include "engine/tree.hpp"
#include "engine/vm.hpp"
#include "util/helpers.hpp"
#include "util/json.hpp"
#include "util/parity.hpp"

using namespace kompartment;

static std::string bits(double x) {
    if (std::isnan(x)) return "nan";
    std::uint64_t u;
    std::memcpy(&u, &x, 8);
    char buf[20];
    std::snprintf(buf, sizeof buf, "%016llx", static_cast<unsigned long long>(u));
    return buf;
}
static std::string fnv(const std::string& text) {
    std::uint64_t h = 0xcbf29ce484222325ULL;
    for (unsigned char b : text) h = (h ^ b) * 0x100000001b3ULL;
    char buf[20];
    std::snprintf(buf, sizeof buf, "%016llx", static_cast<unsigned long long>(h));
    return buf;
}
static std::string nums(const std::vector<double>& v) {
    std::string s;
    for (double x : v) {
        if (!s.empty()) s += ",";
        s += bits(x);
    }
    return s;
}

// The states the derivative is asked at: the initial one, and two made from it.
static std::vector<std::vector<double>> states(const std::vector<double>& y0) {
    std::size_t n = y0.size();
    std::vector<std::vector<double>> out(3, y0);
    for (std::size_t i = 1; i <= n; i++) {
        out[1][i - 1] = y0[i - 1] * (1.0 + 0.25 * static_cast<double>((i * 7) % 5)) + 0.5 * static_cast<double>((i * 3) % 4);
        out[2][i - 1] = std::fabs(y0[i - 1]) * 0.3 + 1e-3 * static_cast<double>(i);
    }
    return out;
}

int main() {
    Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/system.json"));
    const char* dumps = std::getenv("KOMPARTMENT_FIXTURE_DUMPS");
    std::vector<std::string> skipped;
    // Three threads helping, kept looking, every derivative shared in chunks of a few rows.
    Helpers helpers(1);
    std::vector<std::thread> helping;
    for (int h = 0; h < 3; h++) helping.emplace_back([&] { helpers.help(); });
    helpers.stay_awake(true);
    share_derivative_from(0, 8);
    share_statements_from(2, 1);
    const DerivativesShared shared_before = derivatives_shared();
    const StatementsShared statements_before = statements_shared();
    int merged_models = 0, moving_models = 0, shared_calls = 0;
    for (const Json& row : fx.get("cases").arr()) {
        const std::string& name = row.get("name").as_string();
        Json model = row.has("example")
                         ? parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/" + row.get("example").as_string() + ".json"))
                         : row.get("model");
        try {
            auto project = std::make_shared<const Project>(model);
            set_parity(true);
            System sys(project);
            std::map<std::string, std::string> out;
            std::vector<double> y0 = sys.initial_state();
            out["y0"] = nums(y0);
            {
                // (Only the slots that never move: the others hold whatever was last worked out.)
                std::vector<double> still;
                for (int i = 0; i < sys.nalg; i++)
                    if (sys.builder->slot_class[static_cast<std::size_t>(i)] == 0) still.push_back(sys.X[static_cast<std::size_t>(i)]);
                out["invariant"] = nums(still);
            }
            sys.prime_recorders(sys.start_time, y0);
            double t0 = sys.start_time, t1 = sys.end_time;
            double times[3] = {t0, t0 + 0.37 * (t1 - t0), t1};
            std::vector<std::vector<double>> ys = states(y0);
            std::vector<std::vector<double>> exact;
            for (int k = 0; k < 3; k++) {
                std::vector<double> X = sys.evaluate_algebraic(times[k], ys[static_cast<std::size_t>(k)].data());
                std::vector<double> dy = sys.dydt(times[k], ys[static_cast<std::size_t>(k)]);
                out["X" + std::to_string(k + 1)] = nums(X);
                out["dy" + std::to_string(k + 1)] = nums(dy);
                exact.push_back(dy);
            }
            if (dumps && *dumps) {
                std::ofstream f(std::string(dumps) + "/" + name + ".system.cpp.txt");
                for (auto [k, v] : out) {
                    for (char& ch : v)
                        if (ch == ',') ch = '\n';
                    f << "## " << k << "\n" << v << "\n";
                }
            }
            for (const auto& [key, hash] : row.get("values").obj()) CHECK_MSG(fnv(out[key]) == hash.as_string(), name + ": " + key + " differs");

            // The quickest way to the same derivative: the terms merged, the products fused.
            set_parity(false);
            System fast(project);
            fast.prime_recorders(fast.start_time, y0);
            System copy = fast.clone();
            for (int k = 0; k < 3; k++) {
                std::vector<double> dy = fast.dydt(times[k], ys[static_cast<std::size_t>(k)]);
                std::vector<double> again = copy.dydt(times[k], ys[static_cast<std::size_t>(k)]);
                bool close = true, same = true;
                double scale = 0;
                for (double v : exact[static_cast<std::size_t>(k)])
                    if (std::isfinite(v)) scale = std::max(scale, std::fabs(v));
                for (std::size_t i = 0; i < dy.size(); i++) {
                    double want = exact[static_cast<std::size_t>(k)][i];
                    if (std::isnan(want) || std::isinf(want)) continue;
                    if (!(std::fabs(dy[i] - want) <= 1e-9 * std::max(scale, 1e-300))) close = false;
                    if (!check::same_bits(dy[i], again[i])) same = false;
                }
                CHECK_MSG(close, name + ": the merged derivative " + std::to_string(k + 1) + " is not the summed one");
                CHECK_MSG(same, name + ": a copy's derivative " + std::to_string(k + 1) + " differs from its system's");
            }

            // Shared with the threads that help, the same derivatives to the bit: at a new
            // instant (every entry worked out again), at the same instant with another state
            // (those moving with the state), and once more as it was.
            {
                System alone(project), shared(project);
                alone.prime_recorders(alone.start_time, y0);
                shared.prime_recorders(shared.start_time, y0);
                if (shared.assembler.merged) merged_models++;
                if (shared.assembler.merged && shared.assembler.moves == 2) moving_models++;
                for (int k = 0; k < 3; k++) {
                    for (const int s : {k, (k + 1) % 3, k}) {
                        const std::vector<double>& y = ys[static_cast<std::size_t>(s)];
                        std::vector<double> want = alone.dydt(times[k], y);
                        std::vector<double> got;
                        {
                            HelpersHere here(&helpers, 0);
                            got = shared.dydt(times[k], y);
                        }
                        bool same = want.size() == got.size() && alone.X.size() == shared.X.size();
                        for (std::size_t i = 0; same && i < want.size(); i++) same = check::same_bits(want[i], got[i]);
                        for (std::size_t i = 0; same && i < alone.X.size(); i++) same = check::same_bits(alone.X[i], shared.X[i]);
                        CHECK_MSG(same, name + ": the derivative shared at instant " + std::to_string(k + 1) + ", state " + std::to_string(s + 1) +
                                            " is not the one made on one thread, or its slots are not");
                        shared_calls++;
                    }
                }
            }
        } catch (const NotSupported&) {
            skipped.push_back(name);
        } catch (const std::exception& e) {
            CHECK_MSG(false, name + " threw: " + e.what());
        }
    }
    set_parity(false);
    // Events moving out of one block at their expected rates, two moves each: their terms land
    // in the block's own entry of the merged matrix, several of them, each added in its order --
    // shared, in the same order, to the bit. Their rates and fractions made up, 24 ways.
    {
        std::uint64_t seed = 29;
        auto uniform = [&] {
            seed = seed * 6364136223846793005ULL + 1442695040888963407ULL;
            return static_cast<double>(seed >> 11) * 0x1p-53;
        };
        int several = 0;
        for (int variant = 0; variant < 24; variant++) {
            Json model = parse_json(R"({"name": "moves", "nuclides": ["Cs-137", "Sr-90"], "simulation": {"end_time": 100},
                "parameters": [{"name": "k1", "value": 0.2}, {"name": "k2", "value": 0.05}],
                "compartments": [{"name": "A", "initial": "1"}, {"name": "B", "initial": "0.5"}, {"name": "C", "initial": "0"}],
                "transfers": [{"name": "AB", "from": "A", "to": "B", "rate": "k1"}, {"name": "BC", "from": "B", "to": "C", "rate": "k2"}],
                "events": []})");
            for (int e = 0; e < 3; e++) {
                Json actions = Json::array();
                for (int a = 0; a < 2; a++)
                    actions.push(Json::object({{"kind", Json("move")}, {"from", Json("A")}, {"to", Json(a == 0 ? "B" : "C")}, {"fraction", Json(0.05 + 0.9 * uniform())}}));
                char rate[32];
                std::snprintf(rate, sizeof rate, "%.17g", 1e-3 + 0.05 * uniform());
                model["events"].push(Json::object({{"name", Json("Ev" + std::to_string(e))}, {"timing", Json("poisson")}, {"rate", Json(std::string(rate))},
                                                   {"from", Json(10)}, {"until", Json("50")}, {"actions", actions}}));
            }
            try {
                auto project = std::make_shared<const Project>(model);
                System alone(project), shared(project);
                if (!shared.assembler.merged) {
                    CHECK_MSG(false, "the moves' model is merged with parity off");
                    continue;
                }
                std::vector<std::int32_t> dests = shared.assembler.merged->extra_dest;
                std::sort(dests.begin(), dests.end());
                if (std::adjacent_find(dests.begin(), dests.end()) != dests.end()) several++;
                std::vector<double> y0 = alone.initial_state();
                alone.prime_recorders(alone.start_time, y0);
                shared.prime_recorders(shared.start_time, y0);
                std::vector<std::vector<double>> ys = states(y0);
                for (const double at : {0.0, 20.0, 30.0, 60.0}) {
                    for (const auto& y : ys) {
                        std::vector<double> want = alone.dydt(at, y);
                        std::vector<double> got;
                        {
                            HelpersHere here(&helpers, 0);
                            got = shared.dydt(at, y);
                        }
                        bool same = want.size() == got.size();
                        for (std::size_t i = 0; same && i < want.size(); i++) same = check::same_bits(want[i], got[i]);
                        CHECK_MSG(same, "moves, variant " + std::to_string(variant + 1) + ": the derivative shared at " + std::to_string(at) +
                                            " is not the one made on one thread");
                        shared_calls++;
                    }
                }
            } catch (const std::exception& e) {
                CHECK_MSG(false, std::string("moves threw: ") + e.what());
            }
        }
        CHECK_MSG(several == 24, std::to_string(several) + " of the moves' models with several terms in one entry");
    }
    // Two far-field paths, each refreshed by whichever thread takes it, their travel times
    // running out at 30,000 and 50,000 years: the same derivative while both are positive, and
    // after, the same complaint -- where both have run out, the first path's, as on one thread.
    // Neither path's release is read as a rate, which would refresh the path before the
    // derivative is put together, on this thread.
    {
        Json model = parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/farfield.json"));
        Json second = model["farfields"][0].copy();
        second.set("name", Json("Rock2"));
        model["farfields"][0].set("tw", Json("50 - time/1000"));
        second.set("tw", Json("30 - time/1000"));
        model["farfields"].push(second);
        Json transfers = Json::array();
        for (const Json& tr : model.get("transfers").arr())
            if (!(tr.get("name") == Json("Release"))) transfers.push(tr);
        transfers.push(Json::object({{"name", Json("Leach2")}, {"from", Json("Vault")}, {"to", Json("Rock2")}, {"rate", Json("leach_rate")},
                                     {"multiply_by_donor", Json(true)}}));
        model.set("transfers", transfers);
        int refused = 0;
        std::string at_both;
        try {
            auto project = std::make_shared<const Project>(model);
            System alone(project), shared(project);
            CHECK_MSG(shared.assembler.merged && shared.assembler.lin_farf.size() == 2, "the two paths' model has two paths in its merged matrix");
            std::vector<double> y0 = alone.initial_state();
            alone.prime_recorders(alone.start_time, y0);
            shared.prime_recorders(shared.start_time, y0);
            for (const double at : {0.0, 20000.0, 40000.0, 60000.0}) {
                std::vector<double> want, got;
                std::string want_error, got_error;
                try {
                    want = alone.dydt(at, y0);
                } catch (const std::exception& e) {
                    want_error = e.what();
                }
                try {
                    HelpersHere here(&helpers, 0);
                    got = shared.dydt(at, y0);
                } catch (const std::exception& e) {
                    got_error = e.what();
                }
                CHECK_MSG(want_error == got_error, "two paths at " + std::to_string(at) + ": shared, '" + got_error + "'; on one thread, '" + want_error + "'");
                if (!want_error.empty()) {
                    refused++;
                    if (at == 60000.0) at_both = want_error;
                    continue;
                }
                bool same = want.size() == got.size();
                for (std::size_t i = 0; same && i < want.size(); i++) same = check::same_bits(want[i], got[i]);
                CHECK_MSG(same, "two paths at " + std::to_string(at) + ": the derivative shared is not the one made on one thread");
                shared_calls++;
            }
        } catch (const std::exception& e) {
            CHECK_MSG(false, std::string("two paths threw: ") + e.what());
        }
        CHECK_MSG(refused == 2 && at_both.find("-10") != std::string::npos,
                  "the two paths refused at 40,000 and 60,000, the first one's travel time at 60,000: " + at_both);
    }
    // A rate over twenty nuclides that looks a point up, one that is no number from 100 on, so
    // every element of its statement fails there, on whichever thread works it out: the same
    // complaint as on one thread, the helpers among those who met it, and between the
    // complaints the same derivative and slots, to the bit. Its elements handed out three at a
    // time, the last run two.
    {
        const char* names[] = {"H-3",    "C-14",   "Cl-36",  "Ca-41",  "Ni-59",  "Ni-63",  "Se-79",  "Sr-90",   "Zr-93",  "Nb-94",
                               "Mo-93",  "Tc-99",  "Pd-107", "Sn-126", "I-129",  "Cs-135", "Cs-137", "Sm-151",  "Ag-108m", "Ho-166m"};
        Json model = parse_json(R"json({"name": "lookup", "simulation": {"end_time": 1000},
            "compartments": [{"name": "A", "initial": "1"}, {"name": "B", "initial": "0"}],
            "transfers": [{"name": "AB", "from": "A", "to": "B", "rate": "k * interpolationUseEndValues(time, 0, 1, log(k * (100 - time)), 2)"}]})json");
        Json nuclides = Json::array(), by = Json::object();
        for (int i = 0; i < 20; i++) {
            nuclides.push(Json(names[i]));
            by.set(names[i], Json(1e-3 * (i + 1)));
        }
        model.set("nuclides", nuclides);
        model.set("parameters", Json::array());
        model["parameters"].push(Json::object({{"name", Json("k")}, {"values_by_nuclide", by}, {"default", Json(1e-3)}}));
        int complaints = 0, same_calls = 0;
        long long helped_failing = 0;
        std::string complaint;
        share_statements_from(2, 3);   // runs of three elements, the last of two
        try {
            auto project = std::make_shared<const Project>(model);
            System alone(project), shared(project);
            std::vector<double> y0 = alone.initial_state();
            alone.prime_recorders(alone.start_time, y0);
            shared.prime_recorders(shared.start_time, y0);
            const long long shared_before_lookups = statements_shared().shared;
            for (int k = 0; k < 40; k++) {
                const double at = k % 2 == 0 ? 10.0 + k : 200.0 + k;
                std::vector<double> want, got;
                std::string want_error, got_error;
                try {
                    want = alone.dydt(at, y0);
                } catch (const std::exception& e) {
                    want_error = e.what();
                }
                const long long helped = statements_shared().by_helpers;
                try {
                    HelpersHere here(&helpers, 0);
                    got = shared.dydt(at, y0);
                } catch (const std::exception& e) {
                    got_error = e.what();
                }
                CHECK_MSG(want_error == got_error, "the lookup at " + std::to_string(at) + ": shared, '" + got_error + "'; on one thread, '" + want_error + "'");
                if (!want_error.empty()) {
                    complaints++;
                    complaint = want_error;
                    helped_failing += statements_shared().by_helpers - helped;
                    continue;
                }
                bool same = want.size() == got.size() && alone.X.size() == shared.X.size();
                for (std::size_t i = 0; same && i < want.size(); i++) same = check::same_bits(want[i], got[i]);
                for (std::size_t i = 0; same && i < alone.X.size(); i++) same = check::same_bits(alone.X[i], shared.X[i]);
                CHECK_MSG(same, "the lookup at " + std::to_string(at) + ": the derivative shared, or its slots, not the one made on one thread");
                same_calls++;
                shared_calls++;
            }
            CHECK_MSG(statements_shared().shared > shared_before_lookups, "the lookup's statement is handed out");
        } catch (const std::exception& e) {
            CHECK_MSG(false, std::string("the lookup threw: ") + e.what());
        }
        share_statements_from(2, 1);
        CHECK_MSG(complaints == 20 && same_calls == 20 && complaint.find("lookup point") != std::string::npos && helped_failing > 0,
                  "the lookup: " + std::to_string(complaints) + " complaints ('" + complaint + "'), " + std::to_string(same_calls) +
                      " derivatives, " + std::to_string(helped_failing) + " failed runs taken by helpers");
    }
    // Statements a pass must not split, made here, since no model of the fixtures compiles one:
    // one whose every element reads the slot the element before it writes, and one whose
    // elements write each slot twice. Both are worked out whole on this thread, before a
    // statement that is handed out; the slots the same as on one thread, every time, to the bit.
    {
        auto from_slot = [](int first, int width) {
            std::vector<int> v;
            for (int k = 0; k < width; k++) v.push_back(first + k);
            return v;
        };
        auto statement = [](std::vector<int> outs, TNodePtr tree) {
            auto s = std::make_shared<Stmt>();
            s->width = static_cast<int>(outs.size());
            s->out = outs[0];
            s->outs = std::make_shared<const std::vector<int>>(std::move(outs));
            s->tree = std::move(tree);
            return s;
        };
        const int width = 64;
        std::vector<int> twice;
        std::vector<double> numbers;
        for (int k = 0; k < width; k++) {
            twice.push_back(200 + k / 2);
            numbers.push_back(k + 1.0);
        }
        const std::vector<std::shared_ptr<Stmt>> statements = {
            statement(from_slot(100, width), std::make_shared<TBin>(BinOp::Add, make_leaf(LeafKind::X, from_slot(99, width)), k_leaf(1.0))),
            statement(twice, k_leaf(numbers)),
            statement(from_slot(300, width), std::make_shared<TBin>(BinOp::Mul, make_leaf(LeafKind::X, from_slot(0, width)), k_leaf(2.0))),
        };
        const StatementsShared before = statements_shared();
        const Program program(statements);
        CHECK_MSG(statements_shared().refused - before.refused == 2 && program.worth_sharing(),
                  "statements not to be split: " + std::to_string(statements_shared().refused - before.refused) + " refused");
        ModelData data;
        std::vector<double> y(1, 0.0), P(1, 0.0), alone_work, shared_work;
        int same = 0;
        for (int round = 0; round < 300; round++) {
            std::vector<double> alone(400), shared;
            for (std::size_t i = 0; i < alone.size(); i++) alone[i] = static_cast<double>(i % 97) * 0.5 + round;
            shared = alone;
            EvalContext on_one{1.0, y.data(), alone.data(), P.data(), &data};
            program.run(on_one, alone_work);
            EvalContext handed_out{1.0, y.data(), shared.data(), P.data(), &data};
            program.run_shared(handed_out, shared_work, helpers);
            bool equal = true;
            for (std::size_t i = 0; equal && i < alone.size(); i++) equal = check::same_bits(alone[i], shared[i]);
            same += equal ? 1 : 0;
        }
        const StatementsShared after = statements_shared();
        CHECK_MSG(same == 300 && after.shared - before.shared == 300,
                  "statements not to be split, beside one handed out: " + std::to_string(same) + " of 300 passes the same, " +
                      std::to_string(after.shared - before.shared) + " statements handed out");
    }
    share_derivative_from(SHARE_DERIVATIVE_WORK, DERIVATIVE_CHUNK);
    share_statements_from(SHARE_STATEMENT_FROM, STATEMENT_CHUNK);
    helpers.stop();
    for (auto& th : helping) th.join();
    const DerivativesShared shared_after = derivatives_shared();
    const StatementsShared statements_after = statements_shared();
    CHECK_MSG(statements_after.shared > statements_before.shared && statements_after.by_helpers > statements_before.by_helpers,
              "the clock's statements handed out: " + std::to_string(statements_after.shared - statements_before.shared));
    std::printf("statements of the clock's pass handed out: %lld, %lld runs of their elements taken by helpers; %lld statements compiled not to be split\n",
                statements_after.shared - statements_before.shared, statements_after.by_helpers - statements_before.by_helpers, statements_after.refused);
    CHECK_MSG(merged_models > 20 && moving_models > 0 && shared_after.shared - shared_before.shared > 100 &&
                  shared_after.by_helpers > shared_before.by_helpers,
              "derivatives shared: " + std::to_string(merged_models) + " merged models, " + std::to_string(moving_models) +
                  " moving with the state, " + std::to_string(shared_after.shared - shared_before.shared) + " shared");
    std::printf("derivatives shared against one thread's: %d calls on %d models (%d moving with the state), %lld shared, %lld chunks of rows taken by helpers\n",
                shared_calls, merged_models, moving_models, shared_after.shared - shared_before.shared, shared_after.by_helpers - shared_before.by_helpers);
    if (!skipped.empty()) {
        std::string names;
        for (const auto& s : skipped) names += (names.empty() ? "" : ", ") + s;
        std::printf("not built here yet (%zu): %s\n", skipped.size(), names.c_str());
    }
    return check::summary("test_system");
}
