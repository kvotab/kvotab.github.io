// What a scene's arrows and the diagram's holdings read of a run (engine/flows), against the
// application's own (test/fixtures/flows.json, written by test/flows-fixtures.mjs): the same run's
// states, as the application solved them, given to this engine's build of the same model, and every
// name, unit and number of what each question comes to compared -- the numbers to the bit. And the
// answers as the engine sends them to the page: a header and then the series.

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <memory>
#include <string>
#include <vector>

#include "check.hpp"
#include "engine/flows.hpp"
#include "engine/project.hpp"
#include "engine/runner.hpp"
#include "engine/system.hpp"
#include "util/json.hpp"
#include "util/parity.hpp"

using namespace kompartment;

namespace {

constexpr double NaN = std::numeric_limits<double>::quiet_NaN();

std::vector<double> numbers(const Json& a) {
    std::vector<double> out;
    for (const Json& v : a.arr()) out.push_back(v.is_null() ? NaN : v.as_double());
    return out;
}

std::optional<std::string> text(const Json& v) { return v.is_string() ? std::optional<std::string>(v.as_string()) : std::nullopt; }

/// The largest difference between two series as a share of the larger peak; 0 where they are the
/// same to the bit, NaN where they are of different lengths.
double worst(const std::vector<double>& a, const std::vector<double>& b) {
    if (a.size() != b.size()) return NaN;
    double peak = 0, out = 0;
    for (std::size_t i = 0; i < a.size(); i++) {
        if (std::isfinite(a[i])) peak = std::max(peak, std::fabs(a[i]));
        if (std::isfinite(b[i])) peak = std::max(peak, std::fabs(b[i]));
    }
    for (std::size_t i = 0; i < a.size(); i++) {
        if (check::same_bits(a[i], b[i]) || (std::isnan(a[i]) && std::isnan(b[i]))) continue;
        out = std::max(out, std::fabs(a[i] - b[i]) / (peak > 0 ? peak : 1.0));
    }
    return out;
}

std::vector<std::string> strings(const Json& a) {
    std::vector<std::string> out;
    for (const Json& v : a.arr()) out.push_back(v.as_string());
    return out;
}

/// An answer read back as the page reads it: the header, and the series after it.
struct Read {
    Json header;
    std::vector<double> data;
};
Read read_answer(const std::string& bytes) {
    Read out;
    const auto* u = reinterpret_cast<const unsigned char*>(bytes.data());
    const std::uint32_t n = u[0] | (u[1] << 8) | (u[2] << 16) | (static_cast<std::uint32_t>(u[3]) << 24);
    out.header = parse_json(bytes.substr(4, n));
    std::size_t at = 4 + n;
    while (at % 8 != 0) at++;
    out.data.resize((bytes.size() - at) / 8);
    if (!out.data.empty()) std::memcpy(out.data.data(), bytes.data() + at, out.data.size() * 8);
    return out;
}

}  // namespace

int main() {
    const Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/test/fixtures/flows.json"));
    double most = 0;   // the largest difference met, to say whether everything was to the bit
    int compared = 0;
    for (const Json& c : fx.get("cases").arr()) {
        const std::string name = c.get("name").as_string();
        auto project = std::make_shared<const Project>(c.get("model"));
        Results r;
        r.project = project;
        r.system = std::make_shared<System>(project);
        r.t = numbers(c.get("t"));
        for (const Json& row : c.get("y").arr()) r.y.push_back(numbers(row));

        for (const Json& q : c.get("holdings").arr()) {
            const std::optional<std::string> family = text(q.get("family"));
            const Json& want = q.get("expected");
            const std::string tag = name + ", holdings of " + (family ? *family : std::string("the largest family"));
            Holdings h = held_and_carried(r, family);
            CHECK_MSG(h.family == text(want.get("family")), tag + ": the family is " + (h.family ? *h.family : "none"));
            bool families = h.families.size() == want.get("families").size();
            for (std::size_t j = 0; families && j < h.families.size(); j++)
                families = h.families[j].first == want.get("families")[j].get("name").as_string() &&
                           check::same_bits(h.families[j].second, want.get("families")[j].get("start").as_double());
            CHECK_MSG(families, tag + ": the families or what each held at the start differ");
            CHECK_MSG(h.unit == text(want.get("unit")), tag + ": the unit is " + (h.unit ? "'" + *h.unit + "'" : std::string("none")));
            for (const char* part : {"held", "carried"}) {
                const std::vector<NamedSeries>& got = std::string(part) == "held" ? h.held : h.carried;
                const Json& expected = want.get(part);
                bool names = got.size() == expected.size();
                for (std::size_t j = 0; names && j < got.size(); j++) names = got[j].name == expected[j].get("name").as_string();
                CHECK_MSG(names, tag + ": what is " + part + " is not the application's list");
                for (std::size_t j = 0; names && j < got.size(); j++) {
                    const double w = worst(got[j].series, numbers(expected[j].get("series")));
                    most = std::max(most, std::isnan(w) ? 1.0 : w);
                    compared++;
                    CHECK_MSG(w < 1e-12, tag + ": " + got[j].name + " " + part + " differs by " + std::to_string(w));
                }
            }
            // As the engine sends it: the header, and every series after it in order.
            Read a = read_answer(holdings_answer(h, r.t.size()));
            std::vector<double> flat;
            for (const auto& s : h.held) flat.insert(flat.end(), s.series.begin(), s.series.end());
            for (const auto& s : h.carried) flat.insert(flat.end(), s.series.begin(), s.series.end());
            bool same = a.data.size() == flat.size();
            for (std::size_t j = 0; same && j < flat.size(); j++) same = check::same_bits(a.data[j], flat[j]);
            CHECK_MSG(same && a.header.get("times").as_int() == static_cast<long long>(r.t.size()) &&
                          strings(a.header.get("held")).size() == h.held.size() && a.header.get("unit") == want.get("unit") &&
                          a.header.get("family") == want.get("family"),
                      tag + ": the answer as sent does not read back");
        }

        for (const Json& q : c.get("flows").arr()) {
            const std::optional<std::string> nuclide = text(q.get("nuclide"));
            const Json& want = q.get("expected");
            const std::string tag = name + ", arrows of " + (nuclide ? *nuclide : std::string("no nuclide"));
            SceneFlows f = scene_flows(r, scene_shapes(q.get("shapes")), nuclide);
            CHECK_MSG(f.nuclide == text(want.get("nuclide")), tag + ": the nuclide said");
            CHECK_MSG(f.unit == text(want.get("unit")), tag + ": the unit is " + (f.unit ? "'" + *f.unit + "'" : std::string("none")));
            const Json& expected = want.get("arrows");
            bool ends = f.arrows.size() == expected.size();
            for (std::size_t j = 0; ends && j < f.arrows.size(); j++)
                ends = f.arrows[j].from == text(expected[j].get("from")) && f.arrows[j].to == text(expected[j].get("to")) &&
                       f.arrows[j].lines == strings(expected[j].get("lines")) && f.arrows[j].others == strings(expected[j].get("others"));
            CHECK_MSG(ends, tag + ": " + std::to_string(f.arrows.size()) + " arrows, not the application's " + std::to_string(expected.size()) +
                                " of the same ends, lines and far ends");
            for (std::size_t j = 0; ends && j < f.arrows.size(); j++) {
                const double w = worst(f.arrows[j].series, numbers(expected[j].get("series")));
                most = std::max(most, std::isnan(w) ? 1.0 : w);
                compared++;
                CHECK_MSG(w < 1e-12, tag + ": an arrow differs by " + std::to_string(w));
            }
            Read a = read_answer(scene_flows_answer(f, r.t.size()));
            CHECK_MSG(a.data.size() == f.arrows.size() * r.t.size() && a.header.get("arrows").size() == f.arrows.size() &&
                          a.header.get("unit") == want.get("unit"),
                      tag + ": the answer as sent does not read back");
        }
    }
    // Too many numbers to draw: refused before any is worked out, in the application's words.
    {
        const Json& c = fx.get("cases")[2];
        auto project = std::make_shared<const Project>(c.get("model"));
        Results r;
        r.project = project;
        r.system = std::make_shared<System>(project);
        r.t.assign(4000000, 0.0);
        std::string said;
        try {
            scene_flows(r, scene_shapes(c.get("flows")[0].get("shapes")), std::string(ALL_NUCLIDES));
        } catch (const std::exception& e) {
            said = e.what();
        }
        CHECK_MSG(said.rfind("What moves between the shapes is ", 0) == 0 && said.find("4,000,000 output times") != std::string::npos,
                  "too many arrows at too many times: " + said);
    }
    std::printf("%d series compared, the largest difference %.3g of its peak%s\n", compared, most, most == 0 ? " (all to the bit)" : "");
    // Where the inventory goes: every family the holdings are asked of, its places and routes to the bit.
    int accounted = 0;
    for (const Json& c : fx.get("cases").arr()) {
        const std::string name = c.get("name").as_string();
        auto project = std::make_shared<const Project>(c.get("model"));
        Results r;
        r.project = project;
        r.system = std::make_shared<System>(project);
        r.t = numbers(c.get("t"));
        for (const Json& row : c.get("y").arr()) r.y.push_back(numbers(row));
        for (const Json& q : c.get("accounts").arr()) {
            const Json& want = q.get("expected");
            const std::string tag = name + " (" + (q.get("family").is_string() ? q.get("family").as_string() : "the most") + ")";
            const Account a = flow_account(r, text(q.get("family")));
            CHECK_MSG(a.family == text(want.get("family")), tag + ": the family");
            bool families = a.families.size() == want.get("families").size();
            for (std::size_t j = 0; families && j < a.families.size(); j++)
                families = a.families[j].first == want.get("families")[j].get("name").as_string() &&
                           check::same_bits(a.families[j].second, want.get("families")[j].get("start").as_double());
            CHECK_MSG(families, tag + ": the families or what each held at the start");
            if (want.has("unit")) CHECK_MSG(a.unit == text(want.get("unit")), tag + ": the unit is " + (a.unit ? "'" + *a.unit + "'" : std::string("none")));
            CHECK_MSG(worst(a.t, numbers(want.get("t"))) == 0, tag + ": the output times");
            const Json& places = want.get("places");
            bool named = a.places.size() == places.size();
            for (std::size_t j = 0; named && j < a.places.size(); j++)
                named = a.places[j].key == places[j].get("key").as_string() && a.places[j].label == places[j].get("label").as_string() &&
                        a.places[j].block == places[j].get("block").as_string();
            CHECK_MSG(named, tag + ": the places are not the application's");
            for (std::size_t j = 0; named && j < a.places.size(); j++) {
                const double w = worst(a.places[j].series, numbers(places[j].get("series")));
                CHECK_MSG(w == 0, tag + ": " + a.places[j].key + " differs by " + std::to_string(w));
                accounted++;
            }
            const Json& links = want.get("links");
            bool routes = a.links.size() == links.size();
            for (std::size_t j = 0; routes && j < a.links.size(); j++)
                routes = a.links[j].kind == links[j].get("kind").as_string() && a.links[j].name == links[j].get("name").as_string() &&
                         a.links[j].from == links[j].get("from").as_string() && a.links[j].to == links[j].get("to").as_string();
            CHECK_MSG(routes, tag + ": the routes are not the application's");
            for (std::size_t j = 0; routes && j < a.links.size(); j++) {
                const double w = worst(a.links[j].cum, numbers(links[j].get("cum")));
                CHECK_MSG(w == 0, tag + ": " + a.links[j].kind + " " + a.links[j].name + " to " + a.links[j].to + " differs by " + std::to_string(w));
                accounted++;
            }
            Read sent = read_answer(account_answer(a));
            std::vector<double> flat = a.t;
            for (const AccountPlace& p : a.places) flat.insert(flat.end(), p.series.begin(), p.series.end());
            for (const AccountLink& l : a.links) flat.insert(flat.end(), l.cum.begin(), l.cum.end());
            CHECK_MSG(worst(sent.data, flat) == 0 && sent.header.get("times").as_int() == static_cast<long long>(a.t.size()) &&
                          sent.header.get("places").size() == a.places.size() && sent.header.get("links").size() == a.links.size(),
                      tag + ": the answer as sent does not read back");
        }
    }
    CHECK_MSG(accounted == 101, std::to_string(accounted) + " series of where it goes compared");
    std::printf("%d series of where it goes compared, all to the bit\n", accounted);
    return check::summary("test_flows");
}
