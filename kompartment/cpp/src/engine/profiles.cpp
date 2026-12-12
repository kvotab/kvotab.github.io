#include "engine/profiles.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <memory>
#include <unordered_map>
#include <unordered_set>

#include "engine/builder.hpp"
#include "engine/farfield.hpp"
#include "engine/farfield_domain.hpp"
#include "engine/flows.hpp"
#include "engine/flows_detail.hpp"
#include "engine/indexspace.hpp"
#include "engine/project.hpp"
#include "engine/system.hpp"
#include "engine/transport.hpp"
#include "model/names.hpp"

namespace kompartment {

using namespace flows_detail;

namespace {

constexpr double Inf = std::numeric_limits<double>::infinity();

/// Which transport a name stands for (`transportOf`): the sub-system itself, or its Begin or its End --
/// a part names the chain by a block, so that a rename or a move carries it along. None for a name that
/// is none of them.
std::optional<std::string> transport_of(const Project& project, const std::string& chain) {
    const std::vector<std::string> paths = transport_paths(project);
    auto has = [&](const std::string& p) { return std::find(paths.begin(), paths.end(), p) != paths.end(); };
    if (has(chain)) return chain;
    const JArray& blocks = project.blocks_of("compartments");
    auto role_is = [](const Json& b, const char* role) {
        const Json& r = b.get("transport");
        return r.is_string() && r.as_string() == role;
    };
    const Json* block = nullptr;
    for (const Json& c : blocks)
        if (name_or_qname(c) == chain) {
            block = &c;
            break;
        }
    if (!block) {
        // A Begin or an End that is switched off is not among the project's blocks, and its transport is
        // off with it: the chain is then the sub-system the name stands in, which the reader says is off.
        const std::size_t dot = chain.rfind('.');
        const std::string parent = dot == std::string::npos ? std::string() : chain.substr(0, dot);
        if (!project.disabled.count(chain) || !has(parent)) return std::nullopt;
        bool begin = false, end = false;
        for (const Json& c : blocks) {
            if (system_of(c) != parent) continue;
            begin = begin || role_is(c, "begin");
            end = end || role_is(c, "end");
        }
        return begin && end ? std::nullopt : std::optional<std::string>(parent);
    }
    if (!role_is(*block, "begin") && !role_is(*block, "end")) return std::nullopt;
    const std::string path = system_of(*block);
    return has(path) ? std::optional<std::string>(path) : std::nullopt;
}

/// Which nuclides a reading is of (`chosen`): the one asked for where the chain has it, else its first;
/// all of them for `ALL_NUCLIDES`. `picked` their positions, none for a chain not by nuclide.
struct Chosen {
    std::optional<std::string> nuclide;
    std::optional<std::vector<int>> picked;
};

Chosen chosen(const std::vector<std::string>& names, const std::optional<std::string>& asked) {
    if (names.empty()) return {};
    if (asked && *asked == ALL_NUCLIDES && names.size() > 1) {
        std::vector<int> all(names.size());
        for (std::size_t i = 0; i < all.size(); i++) all[i] = static_cast<int>(i);
        return {std::string(ALL_NUCLIDES), all};
    }
    int at = -1;
    if (asked)
        for (std::size_t i = 0; i < names.size(); i++)
            if (names[i] == *asked) {
                at = static_cast<int>(i);
                break;
            }
    const int i = std::max(0, at);
    return {names[static_cast<std::size_t>(i)], std::vector<int>{i}};
}

/// Refuses a reading too large to hand over (`sized`).
void sized(const std::string& chain, std::size_t times, std::size_t cells) {
    if (static_cast<double>(times) * static_cast<double>(cells) > PROFILE_MOST)
        throw ProfileError("'" + chain + "' is " + commas(cells) + " places at " + commas(times) +
                           " output times, which is more than can be drawn: report the run at fewer times.");
}

/// Adds the states up into the reading (`gather`): `sources[c]` the states place `c` holds, added in
/// order onto nothing, at every output time -- `values[k * cells + c]`.
std::vector<double> gather(const std::vector<Vec>& y, std::size_t times, const std::vector<std::vector<int>>& sources) {
    const std::size_t cells = sources.size();
    std::vector<double> values(times * cells);
    for (std::size_t k = 0; k < times; k++) {
        const Vec& row = y[k];
        for (std::size_t c = 0; c < cells; c++) {
            double sum = 0;
            for (int j : sources[c]) sum += row[static_cast<std::size_t>(j)];
            values[k * cells + c] = sum;
        }
    }
    return values;
}

/// The rock combination `o` of a path is laid out over, as a run that starts from `X` has it
/// (`geometryAt`): each matrix layer's thickness, and the flow-wetted surface per volume of water. Laid
/// out here, as `FarfPath::lay_out` lays the matched layers out, and kept by nothing: the path's own are
/// as they were.
struct Geometry {
    std::vector<double> d;
    double aw = 0;
};

Geometry geometry_at(FarfPath& F, const double* X, int o) {
    const int nnuc = F.nnuc;
    const int first_slot = o * nnuc;
    const FarfSetting& s = F.read_setting(X, first_slot);
    const double aw = wetted_surface(F.surface, s);
    const double pen_dep = s.pen_dep, first = s.pen_dep_0, tw = s.tw, pe = s.pe;
    std::vector<double> d(static_cast<std::size_t>(F.nm));
    if (F.matched) {
        for (int m = 0; m < nnuc; m++) {
            const FarfSetting& n = F.read_setting(X, first_slot + m);
            if (auto rock = rock_setting_problem(n)) throw FarfError(*rock);
        }
        auto scales = [&]() {
            double L = Inf;
            for (int m = 0; m < nnuc; m++) {
                const FarfSetting& n = F.read_setting(X, first_slot + m);
                double v = penetration_scale(n.de_m, n.eps_m + n.rho_m * n.kd_m, F.lam[static_cast<std::size_t>(m)], 1 + n.kd_f * aw, aw, tw, pe);
                if (v < L) L = v;
            }
            return L;
        };
        std::vector<double> h(d.size());
        matched_grid(d.data(), h.data(), pen_dep, F.nm, first, scales);
    } else {
        layer_depths(d.data(), pen_dep, F.nm, aw, first);
    }
    return {d, aw};
}

/// A far-field path, cell by cell (`pathProfile`).
Profile path_profile(Results& results, const Entry& entry, const std::optional<std::string>& asked) {
    System& sys = *results.system;
    const Builder& b = *sys.builder;
    const IndexSpace& space = *b.space;
    const std::size_t T = results.t.size();
    const FarfLayout& f = *entry.farf;
    if (f.laplace)
        throw ProfileError("'" + entry.name + "' is worked out semi-analytically and has no cells to show: a path worked out on cells has.");
    const FarfStructure& g = *f.structure;
    std::vector<std::string> names;
    if (f.list_name) names = space.index_names(*f.list_name);
    const Chosen ch = chosen(names, asked);
    const int along = g.n_f + g.n_b;
    const int layers = g.n_m;
    sized(entry.name, T, static_cast<std::size_t>(along) * static_cast<std::size_t>(layers + 1));
    const std::vector<int> ms = ch.picked ? *ch.picked : std::vector<int>{0};
    std::vector<std::vector<int>> sources(static_cast<std::size_t>(along * (layers + 1)));
    for (int k = 0; k < along; k++)
        for (int j = 0; j <= layers; j++) {
            const int cell = cell_index(k, j, layers);
            std::vector<int>& from = sources[static_cast<std::size_t>(k * (layers + 1) + j)];
            for (int o = 0; o < f.other_width; o++) {
                const int base = entry.base + o * f.ncells * f.nnuc + cell * f.nnuc;
                for (int m : ms) from.push_back(base + m);
            }
        }
    Profile p;
    p.chain = entry.name;
    p.kind = "farfield";
    p.nuclide = ch.nuclide;
    p.nuclides = names;
    // The release is an inventory a unit of time; what a cell holds is the inventory.
    const Json& u = entry.block.get("unit");
    std::string unit = u.is_null() ? std::string() : js_str(u);
    if (const std::size_t at = unit.rfind('/'); at != std::string::npos) unit.erase(at);
    p.unit = unit.empty() ? std::string("Bq") : unit;
    p.along = along;
    // The cells past the release point stand for rock downstream of it.
    p.release = g.downstream ? g.n_f : along;
    p.layers = layers;
    // The rock the cells are of, where the path is one path: the water's own depth in front of the first
    // layer, then each layer's, as the run starts with them.
    if (f.other_width == 1 && T > 0) {
        try {
            const std::vector<double>& X = sys.evaluate_algebraic(results.t[0], results.y[0].data());
            if (auto* F = dynamic_cast<FarfPath*>(sys.data.FARF[static_cast<std::size_t>(entry.farf_index)].get())) {
                const Geometry geo = geometry_at(*F, X.data(), 0);
                if (geo.d.size() == static_cast<std::size_t>(layers) && geo.aw > 0 && std::isfinite(geo.aw)) {
                    std::vector<double> depth(static_cast<std::size_t>(layers + 1));
                    depth[0] = 1 / geo.aw;
                    std::copy(geo.d.begin(), geo.d.end(), depth.begin() + 1);
                    p.depth = depth;
                }
            }
        } catch (...) {
            // A path whose layers cannot be laid out again is drawn by their numbers.
            p.depth.reset();
        }
    }
    p.times = T;
    p.values = gather(results.y, T, sources);
    return p;
}

/// A transport, compartment by compartment (`transportProfile`).
Profile transport_profile(Results& results, const std::string& path, const std::optional<std::string>& asked) {
    System& sys = *results.system;
    const Builder& b = *sys.builder;
    const IndexSpace& space = *b.space;
    const std::size_t T = results.t.size();
    auto found = b.project->transport_elements.find(path);
    if (found == b.project->transport_elements.end() || found->second.empty())
        throw ProfileError("'" + path + "' is switched off, or is no chain in this run: it has no compartments to show.");
    const std::vector<std::string>& elements = found->second;
    std::unordered_map<std::string, const Entry*> by_name;
    for (const EntryPtr& s : b.states)
        if (s->kind == "compartment") by_name[s->name] = s.get();
    std::vector<const Entry*> states;
    for (const std::string& q : elements) {
        auto it = by_name.find(q);
        if (it == by_name.end()) throw ProfileError("'" + path + "' is not in this run as the chain it is now: run the model again.");
        states.push_back(it->second);
    }
    const Entry& first = *states.front();
    int m = -1;
    for (std::size_t i = 0; i < first.dims.size(); i++)
        if (b.is_nuclide_dim(first.dims[i])) {
            m = static_cast<int>(i);
            break;
        }
    std::vector<std::string> names;
    if (m >= 0) names = space.index_names(first.dims[static_cast<std::size_t>(m)]);
    const Chosen ch = chosen(names, asked);
    sized(path, T, states.size());
    std::optional<std::unordered_set<int>> wanted;
    if (ch.picked) wanted = std::unordered_set<int>(ch.picked->begin(), ch.picked->end());
    std::vector<std::vector<int>> sources;
    for (const Entry* s : states) {
        std::vector<int> from;
        for (int off = 0; off < s->width; off++) {
            if (wanted && !wanted->count(positions(space, s->dims, off)[static_cast<std::size_t>(m)])) continue;
            from.push_back(s->base + off);
        }
        sources.push_back(std::move(from));
    }
    // What the run's own series of Begin are in, at the nuclides read (`chainUnit`): none where the
    // nuclides added up are in more than one.
    const std::unordered_map<std::string, std::string> units = material_units(sys);
    std::vector<std::string> seen;
    auto unit_of = [&](const std::optional<std::string>& material) {
        const std::string u = unit_at(first, material, units);
        if (std::find(seen.begin(), seen.end(), u) == seen.end()) seen.push_back(u);
    };
    if (ch.picked)
        for (int i : *ch.picked) unit_of(names[static_cast<std::size_t>(i)]);
    else
        unit_of(std::nullopt);
    Profile p;
    p.chain = path;
    p.kind = "transport";
    p.nuclide = ch.nuclide;
    p.nuclides = names;
    p.unit = seen.size() > 1 ? std::nullopt : std::optional<std::string>(seen.empty() ? std::string() : seen.front());
    p.along = p.release = static_cast<int>(states.size());
    p.layers = 0;
    std::vector<std::string> local;
    for (const std::string& q : elements) local.push_back(q.substr(q.rfind('.') + 1));
    p.names = local;
    p.times = T;
    p.values = gather(results.y, T, sources);
    return p;
}

}  // namespace

Profile chain_profile(Results& results, const std::optional<std::string>& chain, const std::optional<std::string>& nuclide) {
    const std::string name = chain ? *chain : std::string();
    const Builder& b = *results.system->builder;
    for (const EntryPtr& s : b.states)
        if (s->kind == "farfield" && s->name == name) return path_profile(results, *s, nuclide);
    if (auto path = transport_of(*results.project, name)) return transport_profile(results, *path, nuclide);
    throw ProfileError(name.empty() ? std::string("No chain is named.") : "'" + name + "' is no far-field path and no transport of this run.");
}

std::string profile_answer(const Profile& p) {
    Json header = Json::object({{"chain", Json(p.chain)}, {"kind", Json(p.kind)}, {"nuclide", optional_text(p.nuclide)},
                                {"nuclides", Json::array(p.nuclides)}, {"unit", optional_text(p.unit)},
                                {"along", Json(static_cast<long long>(p.along))}, {"release", Json(static_cast<long long>(p.release))},
                                {"layers", Json(static_cast<long long>(p.layers))},
                                {"depth", p.depth ? Json(static_cast<long long>(p.depth->size())) : Json()}});
    if (p.names) header.set("names", Json::array(*p.names));
    header.set("times", Json(static_cast<long long>(p.times)));
    std::vector<const std::vector<double>*> series;
    if (p.depth) series.push_back(&*p.depth);
    series.push_back(&p.values);
    return with_series(header, series);
}

}  // namespace kompartment
