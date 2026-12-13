// A run's own index of its outputs (engine/runner.cpp): what a run the engine holds keeps of
// every series it can report -- each label, and what its series is read from, not the whole
// descriptor (on the largest assessment the descriptors are 1.3 GB of a held run). Run on the
// models of the application's test/fixtures/byblock.json -- a unit that changes within a block,
// a nuclide second in its index, values for the run, derived values, far-field paths summing
// their cells, recorders, waste packages -- each series read through the index is the one read
// through its whole descriptor, to the bit, and the descriptors handed over a run at a time are
// the list `outputs_of` makes.

#include <cstring>

#include "check.hpp"
#include "engine/runner.hpp"
#include "util/json.hpp"

using namespace kompartment;

namespace {

/// Two descriptors alike, a derived value's `at` and `period` -- NaN where they are not given -- as alike as JSON writes them.
bool alike(const Json& a, const Json& b) { return json_text(a, 0) == json_text(b, 0); }

bool same_bits(const std::vector<double>& a, const std::vector<double>& b) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); i++)
        if (!check::same_bits(a[i], b[i])) return false;
    return true;
}

}  // namespace

int main() {
    const Json fixture = parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/test/fixtures/byblock.json"));
    for (const Json& c : fixture.get("cases").arr()) {
        const std::string name = c.get("name").as_string();
        auto project = std::make_shared<const Project>(c.get("model"));
        Results res = run_project(project, nullptr, RunOptions{});
        const std::vector<Json> whole = outputs_of(*res.system, *res.project);
        // Handed over a descriptor at a time, the index made in the same pass: the list as it is made whole.
        std::vector<Json> streamed;
        res.each_output([&](const Json& o) { streamed.push_back(o); });
        CHECK_MSG(streamed.size() == whole.size(), name + ": " + std::to_string(streamed.size()) + " descriptors handed over of " +
                                                       std::to_string(whole.size()));
        bool same_list = streamed.size() == whole.size();
        for (std::size_t k = 0; same_list && k < whole.size(); k++) same_list = alike(streamed[k], whole[k]);
        CHECK_MSG(same_list, name + ": the descriptors handed over are not the list's");
        CHECK_EQ(res.output_count(), whole.size());
        // Each found by its label, and its series read through what the index keeps the one read through it whole.
        std::size_t found = 0, read = 0;
        for (const Json& o : whole) {
            const std::string& label = o.get("label").as_string();
            if (!res.has(label)) continue;
            found++;
            const Json slim = res.find_output(label);
            CHECK_MSG(!slim.has("block") && !slim.has("index") && slim.get("label") == Json(label),
                      name + ": " + label + " is kept whole, or under another label");
            if (same_bits(res.series_many({slim})[0], res.series_many({o})[0])) read++;
            else CHECK_MSG(false, name + ": " + label + " reads differently through the index");
        }
        CHECK_EQ(found, whole.size());
        CHECK_EQ(read, whole.size());
        // Asked for whole, as the command line's result files and a calibration ask, the list is made then.
        const std::vector<Json>& listed = res.outputs();
        bool same = listed.size() == whole.size();
        for (std::size_t k = 0; same && k < whole.size(); k++) same = alike(listed[k], whole[k]);
        CHECK_MSG(same, name + ": the list asked for whole is not the list");
        // And one the index cannot find is refused as before.
        bool refused = false;
        try {
            res.find_output("Nowhere [Xx-0]");
        } catch (const std::out_of_range&) {
            refused = true;
        }
        CHECK(refused && !res.has("Nowhere [Xx-0]"));
    }
    // An index made whole -- a probabilistic run's, shared by its realisations -- answers the same way.
    {
        const Json& c = fixture.get("cases").arr()[0];
        auto project = std::make_shared<const Project>(c.get("model"));
        Results res = run_project(project, nullptr, RunOptions{});
        const std::vector<Json> whole = outputs_of(*res.system, *res.project);
        Results shared = run_project(project, nullptr, RunOptions{});
        shared.share_outputs(index_outputs(whole));
        bool same = shared.output_count() == whole.size();
        for (const Json& o : whole) {
            const std::string& label = o.get("label").as_string();
            same = same && alike(shared.find_output(label), o) && same_bits(shared.series(label), res.series(label));
        }
        CHECK_MSG(same, "an index made whole answers otherwise");
    }
    return check::summary("test_outputs");
}
