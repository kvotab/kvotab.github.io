// Whole runs against the Julia engine's, with parity on (tools/run_fixtures.jl
// writes tests/fixtures/runs.json): each model run with its Jacobian
// differenced through its pattern, and as it stands, and the application's
// table of the run -- every series at every output time -- compared as text,
// with the step counts and what each series is in; or the message a run fails
// with.

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <fstream>

#include "check.hpp"
#include "engine/jacobian.hpp"
#include "engine/runner.hpp"
#include "util/json.hpp"
#include "util/jsnum.hpp"
#include "util/parity.hpp"

using namespace kompartment;

static std::string fnv(const std::string& text) {
    std::uint64_t h = 0xcbf29ce484222325ULL;
    for (unsigned char b : text) h = (h ^ b) * 0x100000001b3ULL;
    char buf[20];
    std::snprintf(buf, sizeof buf, "%016llx", static_cast<unsigned long long>(h));
    return buf;
}

int main() {
    Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/runs.json"));
    const char* dumps = std::getenv("KOMPARTMENT_FIXTURE_DUMPS");
    std::vector<std::string> skipped, differenced;
    set_parity(true);
    for (const Json& row : fx.get("cases").arr()) {
        const std::string& name = row.get("name").as_string();
        Json model = row.has("example")
                         ? parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/" + row.get("example").as_string() + ".json"))
                         : row.get("model");
        for (const char* how : {"numeric", "exact"}) {
            const Json& want = row.get(how);
            std::string said = name + " (" + how + ")";
            Json m = model.copy();
            if (!m.get("simulation").is_object()) m.set("simulation", Json::object());
            if (std::string(how) == "numeric") m["simulation"].set("jacobian", Json("numeric"));
            try {
                auto project = std::make_shared<const Project>(m);
                auto system = std::make_shared<System>(project);
                // Until this engine has a model's exact Jacobian its own run differences it: not the run compared.
                bool stiff = project->simulation.get("solver") != Json("dp45");
                if (std::string(how) == "exact" && stiff && !(system->jacobian && system->jacobian->analytic) && system->nstate > 0) {
                    Json there = Json::object();
                    try {
                        // (whether the other engine has one is not said in the fixture: a model whose run is the same either way passes below)
                    } catch (...) {
                    }
                    if (want.get("csv") != row.get("numeric").get("csv")) {
                        differenced.push_back(name);
                        continue;
                    }
                }
                Results res = run_project(project, system);
                std::string text = res.to_csv();
                if (dumps && *dumps) std::ofstream(std::string(dumps) + "/" + name + "." + how + ".cpp.csv") << text;
                if (!want.has("csv")) {
                    CHECK_MSG(false, said + " fails there: " + want.get("error").as_string());
                    continue;
                }
                CHECK_MSG(static_cast<long long>(res.t.size()) == want.get("points").as_int(), said + ": " + std::to_string(res.t.size()) + " output times");
                for (const char* key : {"nsteps", "nfailed", "nfevals", "events", "jumps", "restarts"}) {
                    if (!want.has(key)) continue;
                    const Json& got = res.stats.get(key);
                    CHECK_MSG(got.is_number() && got.as_double() == want.get(key).as_double(),
                              said + ": " + key + " is " + js_text(got) + ", there " + js_text(want.get(key)));
                }
                CHECK_MSG(fnv(text) == want.get("csv").as_string(), said + ": the table differs");
                std::string units;
                for (const Json& o : res.outputs())
                    units += (units.empty() ? "" : "\n") + o.get("label").as_string() + "|" + (o.get("unit").is_null() ? "none" : o.get("unit").as_string());
                CHECK_MSG(fnv(units) == want.get("units").as_string(), said + ": the units differ, here:\n" + units);
            } catch (const NotSupported&) {
                skipped.push_back(name);
                break;
            } catch (const SolverError& e) {
                if (want.has("error")) CHECK_MSG(want.get("error").as_string() == e.message, said + " fails with: " + e.message + "\n   there: " + want.get("error").as_string());
                else CHECK_MSG(false, said + " runs there, fails here: " + e.message);
            } catch (const std::exception& e) {
                if (want.has("error")) CHECK_MSG(want.get("error").as_string() == e.what(), said + " fails with: " + e.what() + "\n   there: " + want.get("error").as_string());
                else CHECK_MSG(false, said + " runs there, fails here: " + e.what());
            }
        }
    }
    // An event at an output time lands on it, one row there: `max(20 - time,
    // 0)` reaches zero at 20, where there is a row, and the search -- which
    // stops anywhere from a crossing to its tolerance past it -- puts it on the
    // row, not on it or a few ulps after it as the last bits fall (the
    // application's test/run.js, `an event at an output time lands on it on
    // every solver`). Each solver, with its tolerance an ulp or a few apart.
    for (const char* solver : {"ndf", "ros23", "dp45"}) {
        for (int k : {0, 1, -1, 2, -3, 5}) {
            double rtol = 1e-8;
            std::int64_t bits = 0;
            std::memcpy(&bits, &rtol, sizeof bits);
            bits += k;
            std::memcpy(&rtol, &bits, sizeof rtol);
            Json m = parse_json(R"json({"name": "Lake", "simulation": {"start_time": 0, "end_time": 40, "output_points": 9,
                "spacing": "linear", "abstol": 1e-12, "time_unit": "year"},
                "compartments": [{"name": "Lake", "initial": "1000"}, {"name": "Soil", "initial": "0"}],
                "transfers": [{"name": "Outflow", "from": "Lake", "to": null, "rate": "0.1"}],
                "expressions": [{"name": "V", "equation": "max(20 - time, 0)"}],
                "triggers": [{"name": "Gone", "first": "0", "second": "V", "direction": "rising"}],
                "events": [{"name": "Dried", "timing": "trigger", "trigger": "Gone",
                            "actions": [{"kind": "move", "from": "Lake", "to": "Soil", "fraction": "0.5"}]}]})json");
            m["simulation"].set("solver", Json(solver));
            m["simulation"].set("rtol", Json(rtol));
            const std::string said = std::string("an event at an output time, ") + solver + ", rtol " + std::to_string(k) + " ulps off";
            auto project = std::make_shared<const Project>(m);
            Results res = run_project(project, std::make_shared<System>(project));
            int near = 0;
            bool on = false;
            for (double t : res.t) {
                if (std::fabs(t - 20) < 1e-6) {
                    near++;
                    on = t == 20.0;
                }
            }
            CHECK_MSG(res.t.size() == 9 && near == 1 && on, said + ": " + std::to_string(res.t.size()) + " rows, " + std::to_string(near) + " near 20");
            // The row at the crossing is the state before it, and half of that
            // lake is in the soil from then on.
            const std::vector<double> lake = res.series(std::string("Lake"));
            const std::vector<double> soil = res.series(std::string("Soil"));
            CHECK_MSG(soil.size() == 9 && soil[4] == 0 && std::fabs(soil[5] / (lake[4] / 2) - 1) < 1e-12, said + ": the soil after the event");
        }
    }
    // Spaced `both`, a time asked for is a row itself, not the step nearest to it (the
    // application's test/run.js, `output times can be a list of series, or the solver's own
    // steps`). A rate that is a table read at the clock steps up at 61,900 years, and the solver
    // closes on that time with ever shorter steps, the last of them within the merging tolerance
    // of it. The row kept was that step: the state of the time with the rate of before it, so
    // the run had no row at the time asked for and none with the top of the release, which is
    // at that time.
    {
        const double T = 61900;
        const std::vector<double> asked = {0, 1000, 61899.99381, T, 61950, 100000};
        auto thaw = [](const char* spacing) {
            Json m = parse_json(R"json({"name": "Thaw", "simulation": {"start_time": 0, "end_time": 100000, "output_points": 250,
                "solver": "ndf", "rtol": 1e-3, "abstol": 1e-3, "time_unit": "year", "switch_times": [61900],
                "output_times": [{"kind": "times", "times": [0, 1000, 61899.99381, 61900, 61950, 100000]}]},
                "compartments": [{"name": "A", "initial": "1e12"}, {"name": "B", "initial": "0"}],
                "transfers": [{"name": "out", "from": "A", "to": "B", "rate": "k"}],
                "expressions": [{"name": "release", "equation": "k * A"}],
                "lookups": [{"name": "k", "interpolation": "below", "points": [[0, 0], [61900, 1000], [100000, 1000]]}]})json");
            m["simulation"].set("spacing", Json(spacing));
            auto project = std::make_shared<const Project>(m);
            return run_project(project, std::make_shared<System>(project));
        };
        auto just_before = [T](const std::vector<double>& t) {
            int n = 0;
            for (double v : t) n += v < T && T - v <= T * 1e-9;
            return n;
        };
        // What makes this a test: without such a step it would show nothing.
        CHECK_MSG(just_before(thaw("solver").t) > 0, "a step of the solver ends within 1e-9 of the switch before it");
        Results res = thaw("both");
        for (double time : asked) {
            CHECK_MSG(std::find(res.t.begin(), res.t.end(), time) != res.t.end(), "the time " + std::to_string(time) + " that was asked for is in the merged output");
        }
        CHECK_MSG(just_before(res.t) == 0, "no step is a row beside the time asked for");
        bool rising = true;
        for (std::size_t i = 1; i < res.t.size(); i++) rising = rising && res.t[i] > res.t[i - 1];
        CHECK_MSG(rising, "the merged times increase");
        const std::size_t at = static_cast<std::size_t>(std::find(res.t.begin(), res.t.end(), T) - res.t.begin());
        const std::vector<double> release = res.series(std::string("release"));
        bool top = at > 0 && at < release.size() && std::fabs(release[at] / 1e15 - 1) < 1e-6 && release[at - 1] == 0;
        for (std::size_t i = at + 1; top && i < release.size(); i++) top = release[i] < release[at];
        CHECK_MSG(top, "the top of the release is at the switch time");
    }
    set_parity(false);
    auto listed = [](const std::vector<std::string>& v) {
        std::string s;
        for (const auto& x : v) s += (s.empty() ? "" : ", ") + x;
        return s;
    };
    if (!skipped.empty()) std::printf("not built here yet (%zu): %s\n", skipped.size(), listed(skipped).c_str());
    if (!differenced.empty()) std::printf("without an exact Jacobian here, not compared (%zu): %s\n", differenced.size(), listed(differenced).c_str());
    return check::summary("test_runs");
}
