// The project a run is built from, against the Julia engine's
// (tools/project_fixtures.jl writes tests/fixtures/project.json): every
// bundled example and models made to reach the checks, each as the project it
// is read into -- by a hash of its text -- or the message it is refused with.
// And one model with something of everything in it, spoilt in one place at a
// time.

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <fstream>

#include "check.hpp"
#include "engine/builder.hpp"
#include "engine/project.hpp"
#include "util/json.hpp"

using namespace kompartment;

static std::string bits(double x) {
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

static Json strings(const std::vector<std::string>& v) { return Json::array(v); }
static Json opt(const std::optional<std::string>& s) { return s ? Json(*s) : Json(); }

static Json dump(const Project& p) {
    Json blocks = Json::object(), off = Json::object();
    for (const auto& c : block_collections()) {
        blocks.set(c, Json(JArray(p.blocks_of(c))));
        auto it = p.switched_off.find(c);
        if (it != p.switched_off.end()) {
            Json names = Json::array();
            for (const Json& b : it->second) names.push(b.get("qname"));
            off.set(c, names);
        }
    }
    std::vector<std::string> disabled(p.disabled.begin(), p.disabled.end());
    std::sort(disabled.begin(), disabled.end());
    std::vector<std::string> keys;
    for (const auto& [k, v] : p.implicitly_disabled) keys.push_back(k);
    std::sort(keys.begin(), keys.end());
    Json implicit = Json::object();
    for (const auto& k : keys) implicit.set(k, Json(p.implicitly_disabled.at(k)));
    DecayModel dm = p.decay_model();
    Json lambdas = Json::array(), parents = Json::array(), grid = Json::array();
    for (double x : dm.lambdas) lambdas.push(Json(bits(x)));
    for (const auto& ps : dm.parents) {
        Json row = Json::array();
        for (const auto& q : ps) row.push(Json::array({Json(q.index), Json(bits(q.lambda)), Json(bits(q.ratio))}));
        parents.push(row);
    }
    for (double t : p.time_grid()) grid.push(Json(bits(t)));
    return Json::object({
        {"name", p.name}, {"description", p.description}, {"simulation", p.simulation},
        {"output_mode", Json(p.output_mode)}, {"decay_unit", Json(p.decay_unit)},
        {"index_lists", p.index_lists}, {"chains", p.chains},
        {"material_list", opt(p.material_list_name)}, {"nuclide_list", opt(p.nuclide_list_name)},
        {"scenario", opt(p.scenario)}, {"scenario_read", opt(p.index_space.scenario())}, {"scenarios", strings(p.scenarios)},
        {"blocks", blocks}, {"switched_off", off}, {"disabled", strings(disabled)},
        {"implicitly_disabled", implicit},
        {"systems", strings(p.systems)}, {"transports", strings(p.transports)},
        {"derived_lists", strings(std::vector<std::string>(p.derived_lists.begin(), p.derived_lists.end()))},
        {"decay", Json::object({{"names", strings(dm.names)}, {"lambdas", lambdas}, {"parents", parents}})},
        {"grid", grid},
    });
}

// A model with something of everything in it, and something else -- or nothing -- in one place:
// what it is read into, or what is said of it as it is read or as its system is built.
static void spoilt_places(const Json& fx) {
    const Json& whole = fx.get("whole");
    int refused = 0;
    for (const Json& row : fx.get("spoilt").arr()) {
        Json model = whole.copy();
        if (!row.get("apart").as_bool()) {
            for (const char* key : {"farfields", "waste_packages", "events"}) model.erase(key);
            model["transfers"].arr().pop_back();
        }
        const JArray& path = row.get("at").arr();
        Json* at = &model;
        for (std::size_t i = 0; i + 1 < path.size(); i++)
            at = path[i].is_string() ? &(*at)[path[i].as_string()] : &(*at)[static_cast<std::size_t>(path[i].as_int())];
        const Json& last = path.back();
        const bool named = last.is_string();
        const std::size_t k = named ? 0 : static_cast<std::size_t>(last.as_int());
        if (row.has("to")) (named ? (*at)[last.as_string()] : (*at)[k]) = row.get("to").copy();
        else if (named) at->erase(last.as_string());
        else at->arr().erase(at->arr().begin() + static_cast<std::ptrdiff_t>(k));

        const std::string where = json_text(row.get("at"), 0) + (row.has("to") ? " := " + json_text(row.get("to"), 0) : " left out");
        std::string hash, said;
        try {
            auto p = std::make_shared<const Project>(model);
            hash = fnv(json_text(dump(*p), 0));
            Builder b(p);
        } catch (const ValidationError& e) {
            said = e.what();
        } catch (const BuildError& e) {
            said = e.what();
        } catch (const std::exception& e) {
            said = std::string("threw: ") + e.what();
        }
        const std::string there = row.has("error") ? row.get("error").as_string() : "";
        CHECK_MSG(said == there, where + " is refused with: " + said + "\n   there: " + there);
        CHECK_MSG(hash == (row.has("hash") ? row.get("hash").as_string() : ""), where + ": the project differs");
        refused += !there.empty();
    }
    std::printf("a model spoilt at %zu places, %d of them refused\n", fx.get("spoilt").arr().size(), refused);
}

int main() {
    Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_CPP_DIR) + "/tests/fixtures/project.json"));
    const char* dumps = std::getenv("KOMPARTMENT_FIXTURE_DUMPS");
    for (const Json& row : fx.get("cases").arr()) {
        const std::string& name = row.get("name").as_string();
        Json model = row.has("example")
                         ? parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/examples/" + row.get("example").as_string() + ".json"))
                         : row.get("model");
        try {
            Json before = model.copy();
            Project p(model);
            CHECK_MSG(before == model, name + ": the model handed in is left as it was");
            Json d = dump(p);
            if (dumps && *dumps) std::ofstream(std::string(dumps) + "/" + name + ".cpp.json") << json_text(d, 1);
            if (row.has("hash")) CHECK_MSG(fnv(json_text(d, 0)) == row.get("hash").as_string(), name + ": the project differs");
            else CHECK_MSG(false, name + " is refused there: " + row.get("error").as_string());
        } catch (const ValidationError& e) {
            if (row.has("error")) CHECK_MSG(row.get("error").as_string() == e.what(), name + " is refused with: " + e.what() + "\n   there: " + row.get("error").as_string());
            else CHECK_MSG(false, name + " is read there, refused here: " + e.what());
        } catch (const std::exception& e) {
            CHECK_MSG(false, name + " threw: " + e.what());
        }
    }
    spoilt_places(fx);
    return check::summary("test_project");
}
