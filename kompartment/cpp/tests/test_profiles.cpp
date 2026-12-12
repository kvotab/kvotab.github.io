// What a Profile part reads of a run (engine/profiles), against the application's own
// (test/fixtures/profiles.json, written by test/profiles-fixtures.mjs): the same run's states, as the
// application solved them, given to this engine's build of the same model, and every field and number of
// what each chain comes to compared -- the numbers to the bit -- or the words it is refused in. And the
// answer as the engine sends it to the page: a header, then the depths, then the values.

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <memory>
#include <string>
#include <vector>

#include "check.hpp"
#include "engine/profiles.hpp"
#include "engine/project.hpp"
#include "engine/runner.hpp"
#include "engine/system.hpp"
#include "util/json.hpp"

using namespace kompartment;

namespace {

constexpr double NaN = std::numeric_limits<double>::quiet_NaN();

std::vector<double> numbers(const Json& a) {
    std::vector<double> out;
    for (const Json& v : a.arr()) out.push_back(v.is_null() ? NaN : v.as_double());
    return out;
}

std::optional<std::string> text(const Json& v) { return v.is_string() ? std::optional<std::string>(v.as_string()) : std::nullopt; }

std::vector<std::string> strings(const Json& a) {
    std::vector<std::string> out;
    for (const Json& v : a.arr()) out.push_back(v.as_string());
    return out;
}

/// The same numbers, to the bit (a NaN the same as a NaN).
bool same(const std::vector<double>& a, const std::vector<double>& b) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); i++)
        if (!check::same_bits(a[i], b[i]) && !(std::isnan(a[i]) && std::isnan(b[i]))) return false;
    return true;
}

/// An answer read back as the page reads it: the header, and the numbers after it.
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

Results run_of(const Json& c) {
    auto project = std::make_shared<const Project>(c.get("model"));
    Results r;
    r.project = project;
    r.system = std::make_shared<System>(project);
    r.t = numbers(c.get("t"));
    for (const Json& row : c.get("y").arr()) r.y.push_back(numbers(row));
    return r;
}

}  // namespace

int main() {
    const Json fx = parse_json(check::read_file(std::string(KOMPARTMENT_REPO) + "/test/fixtures/profiles.json"));
    int compared = 0, refused = 0;
    for (const Json& c : fx.get("cases").arr()) {
        const std::string name = c.get("name").as_string();
        Results r = run_of(c);
        for (const Json& q : c.get("profiles").arr()) {
            const std::optional<std::string> chain = text(q.get("chain")), nuclide = text(q.get("nuclide"));
            const std::string tag = name + ", " + (chain ? *chain : "no chain") + " of " + (nuclide ? *nuclide : "none");
            if (q.has("error")) {
                std::string said;
                try {
                    chain_profile(r, chain, nuclide);
                } catch (const ProfileError& e) {
                    said = e.what();
                } catch (const std::exception& e) {
                    said = std::string("not a ProfileError: ") + e.what();
                }
                CHECK_MSG(said == q.get("error").as_string(), tag + ": refused as '" + said + "'");
                refused++;
                continue;
            }
            const Json& want = q.get("expected");
            const Profile p = chain_profile(r, chain, nuclide);
            CHECK_MSG(p.chain == want.get("chain").as_string() && p.kind == want.get("kind").as_string(), tag + ": the chain or its kind");
            CHECK_MSG(p.nuclide == text(want.get("nuclide")) && p.nuclides == strings(want.get("nuclides")), tag + ": the nuclides");
            CHECK_MSG(p.unit == text(want.get("unit")), tag + ": the unit is " + (p.unit ? "'" + *p.unit + "'" : std::string("none")));
            CHECK_MSG(p.along == want.get("along").as_int() && p.release == want.get("release").as_int() &&
                          p.layers == want.get("layers").as_int() && static_cast<long long>(p.times) == want.get("times").as_int(),
                      tag + ": the places, the release point, the layers or the times");
            CHECK_MSG(want.has("names") ? (p.names && *p.names == strings(want.get("names"))) : !p.names, tag + ": the names");
            CHECK_MSG(want.get("depth").is_null() ? !p.depth : (p.depth && same(*p.depth, numbers(want.get("depth")))),
                      tag + ": the depths");
            CHECK_MSG(same(p.values, numbers(want.get("values"))), tag + ": the values differ");
            compared++;
            Read a = read_answer(profile_answer(p));
            const std::size_t depth = a.header.get("depth").is_null() ? 0 : static_cast<std::size_t>(a.header.get("depth").as_int());
            const std::vector<double> values(a.data.begin() + static_cast<long>(std::min(depth, a.data.size())), a.data.end());
            CHECK_MSG(depth == (p.depth ? p.depth->size() : 0) && same(values, p.values) &&
                          (!p.depth || same(std::vector<double>(a.data.begin(), a.data.begin() + static_cast<long>(depth)), *p.depth)) &&
                          a.header.get("chain") == want.get("chain") && a.header.get("times").as_int() == want.get("times").as_int(),
                      tag + ": the answer as sent does not read back");
        }
    }
    CHECK_MSG(compared == 40 && refused == 14, std::to_string(compared) + " read and " + std::to_string(refused) + " refused");
    // Too many numbers to draw: refused before any is read, in the application's words.
    {
        Results r = run_of(fx.get("cases")[0]);
        r.y.clear();
        r.t.assign(static_cast<std::size_t>(PROFILE_MOST / (25 * 21)) + 1, 0.0);
        std::string said;
        try {
            chain_profile(r, std::string("Rock"), std::nullopt);
        } catch (const ProfileError& e) {
            said = e.what();
        }
        CHECK_MSG(said == "'Rock' is 525 places at 60,953 output times, which is more than can be drawn: report the run at fewer times.",
                  "too many places at too many times: " + said);
    }
    std::printf("%d chains read, every value and depth to the bit; %d refused in the application's words\n", compared, refused);
    return check::summary("test_profiles");
}
