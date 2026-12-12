#include "engine/flows.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <limits>
#include <memory>
#include <stdexcept>
#include <unordered_map>
#include <unordered_set>

#include "engine/builder.hpp"
#include "engine/farfield_domain.hpp"
#include "engine/flows_detail.hpp"
#include "engine/indexspace.hpp"
#include "engine/project.hpp"
#include "engine/system.hpp"

namespace kompartment {

// The helpers of the readings, those engine/flows_detail.hpp names shared with engine/profiles.cpp.
namespace flows_detail {

constexpr double NaN = std::numeric_limits<double>::quiet_NaN();
/// Where a route ends that is not a place of the account (`OUTSIDE`).
const std::string OUTSIDE = "(outside)";

std::string name_or_qname(const Json& block) {
    const Json& q = block.get("qname");
    return q.is_string() ? q.as_string() : block.get("name").as_string();
}

std::optional<std::string> text_of(const Json& v) {
    return v.is_string() ? std::optional<std::string>(v.as_string()) : std::nullopt;
}

/// Every state by its name (`stateByName`): compartments, a set of waste packages' two inventories,
/// far-field paths -- every state the layout has, not only the compartments the builder looks up.
std::unordered_map<std::string, EntryPtr> states_by_name(const Builder& b) {
    std::unordered_map<std::string, EntryPtr> out;
    for (const EntryPtr& s : b.states) out.emplace(s->name, s);
    return out;
}

/// The position along each of `dims` of the tuple at `off` (`positions`).
std::vector<int> positions(const IndexSpace& space, const std::vector<std::string>& dims, int off) {
    const std::vector<int>& strides = space.strides(dims);
    std::vector<int> out(dims.size());
    int rest = off;
    for (std::size_t i = 0; i < dims.size(); i++) {
        out[i] = rest / strides[i];
        rest -= out[i] * strides[i];
    }
    return out;
}

/// Where an index of a block of `source_dims` reads a state (`locator`): the builder's projection,
/// evaluated rather than written as code; not `ok` where the projection cannot be made.
struct Locator {
    bool ok = false;
    bool scalar = false;
    int base = 0;
    std::vector<ProjTerm> terms;
    /// The state at these positions along the source dimensions, or -1 for none.
    long long at(const std::vector<int>& pos) const {
        if (scalar) return base;
        long long off = base;
        for (const ProjTerm& term : terms) {
            if (term.fixed >= 0) {
                off += static_cast<long long>(term.fixed) * term.stride;
                continue;
            }
            const int v = pos[static_cast<std::size_t>(term.from)];
            const int p = term.table ? (v >= 0 && v < static_cast<int>(term.table->size()) ? (*term.table)[static_cast<std::size_t>(v)] : -1) : v;
            if (!(p >= 0)) return -1;
            off += static_cast<long long>(p) * term.stride;
        }
        return off;
    }
};

Locator locator(const IndexSpace& space, const std::vector<std::string>& source_dims, const EntryPtr& entry, const std::string& owner) {
    Locator out;
    if (!entry) return out;
    out.base = entry->base;
    if (entry->dims.empty()) {
        out.ok = true;
        out.scalar = true;
        return out;
    }
    try {
        ProjContext ctx;
        ctx.owner = owner;
        ctx.target = entry->name;
        out.terms = space.projection(source_dims, entry->dims, nullptr, &ctx);
        out.ok = true;
    } catch (...) {
        out.ok = false;
    }
    return out;
}

/// What a state, a slot or a parameter is counted in at an index whose material is `material`
/// (`unitAt`): what its entry states -- a set of waste packages' inventories theirs, an inventory
/// unit -- or else its block, and where neither does, the unit of the material.
std::string unit_at(const Entry& entry, const std::optional<std::string>& material,
                    const std::unordered_map<std::string, std::string>& material_units) {
    std::string unit;
    if (entry.kind == "waste_package") unit = entry.unit;
    else if (entry.block.get("unit").is_string()) unit = entry.block.get("unit").as_string();
    if (!unit.empty() || !material) return unit;
    auto it = material_units.find(*material);
    return it == material_units.end() ? std::string() : it->second;
}

/// A place of the account: a state of a compartment or a set of waste packages.
struct Place {
    std::string key;
    std::string block;   // the state's own name
    std::string owner;   // the block of the model it is of
    int state = 0;
};

/// A way an amount of a family moves (a route of `familyRoutes`): its `kind` ("transfer", "in",
/// "out", "decay" or "ingrowth"), `name`, the transfer or source it is of (`line`, none for decay,
/// ingrowth and what a set of waste packages does within itself), its two ends (a place's key or
/// `OUTSIDE`), and what its rate is made of -- a slot of the algebra (`slot`, times the donor's
/// inventory where `by_donor`), a decay constant times a state's inventory (`lam`, `state`), or the
/// parents' shares (`parents`).
struct Route {
    std::string kind, name;
    std::optional<std::string> line;
    std::string from, to;
    int slot = -1;
    long long donor = -1;   // the donor's state for one that moves by its inventory; -1 none
    bool by_donor = false;
    double lam = 0;
    long long state = -1;
    std::vector<std::pair<double, long long>> parents;
};

/// One family's places, and every route of it (`familyRoutes`).
struct FamilyRoutes {
    std::vector<std::pair<std::string, double>> families;
    std::optional<std::string> chosen;
    std::vector<Place> places;
    std::vector<Route> routes;
};

FamilyRoutes family_routes(Results& results, const std::optional<std::string>& family) {
    const Builder& b = *results.system->builder;
    const IndexSpace& space = *b.space;
    const Project& project = *results.project;
    const std::vector<Vec>& y = results.y;
    FamilyRoutes out;
    const std::unordered_map<std::string, EntryPtr> state_by_name = states_by_name(b);

    // --- the places: every compartment's state, with its family ------------------------------
    std::unordered_map<int, std::string> family_of;
    std::unordered_map<int, std::size_t> place_of;   // state -> index into `all`
    std::vector<Place> all;
    std::vector<std::string> family_order;
    std::unordered_map<std::string, std::vector<std::size_t>> places_by_family;
    for (const EntryPtr& s : b.states) {
        if (s->kind != "compartment" && s->kind != "waste_package") continue;
        int m = -1;
        for (std::size_t i = 0; i < s->dims.size(); i++)
            if (b.is_nuclide_dim(s->dims[i])) {
                m = static_cast<int>(i);
                break;
            }
        for (int off = 0; off < s->width; off++) {
            const std::vector<std::string> tuple = s->dims.empty() ? std::vector<std::string>{} : space.tuple_at(s->dims, off);
            const std::string fam = m >= 0 ? tuple[static_cast<std::size_t>(m)] : std::string(UNINDEXED_FAMILY);
            std::string others;
            for (std::size_t i = 0; i < tuple.size(); i++) {
                if (static_cast<int>(i) == m) continue;
                others += (others.empty() ? "" : ", ") + tuple[i];
            }
            Place p;
            p.key = s->name + (others.empty() ? "" : " [" + others + "]");
            p.block = s->name;
            p.owner = s->qname.empty() ? s->name : s->qname;
            p.state = s->base + off;
            family_of[p.state] = fam;
            place_of[p.state] = all.size();
            if (!places_by_family.count(fam)) family_order.push_back(fam);
            places_by_family[fam].push_back(all.size());
            all.push_back(std::move(p));
        }
    }
    for (const std::string& fam : family_order) {
        double start = 0;
        for (std::size_t j : places_by_family[fam]) {
            const double v = y.empty() ? NaN : y[0][static_cast<std::size_t>(all[j].state)];
            start += std::isnan(v) ? 0.0 : v;   // `Number(...) || 0`
        }
        out.families.emplace_back(fam, start);
    }
    if (out.families.empty()) return out;
    if (family && places_by_family.count(*family)) {
        out.chosen = *family;
    } else {
        // The one with the most at the start; the first of those that tie.
        std::size_t best = 0;
        for (std::size_t j = 1; j < out.families.size(); j++)
            if (out.families[j].second > out.families[best].second) best = j;
        out.chosen = out.families[best].first;
    }
    for (std::size_t j : places_by_family[*out.chosen]) out.places.push_back(all[j]);
    auto in_family = [&](long long off) {
        if (off < 0) return false;
        auto it = family_of.find(static_cast<int>(off));
        return it != family_of.end() && it->second == *out.chosen;
    };

    auto key_of = [&](long long state) -> const std::string& { return all[place_of.at(static_cast<int>(state))].key; };
    auto slot_route = [](const std::string& kind, const std::string& name, const std::optional<std::string>& line,
                         const std::string& from, const std::string& to, int slot, long long donor, bool by_donor) {
        Route r;
        r.kind = kind;
        r.name = name;
        r.line = line;
        r.from = from;
        r.to = to;
        r.slot = slot;
        r.donor = donor;
        r.by_donor = by_donor;
        return r;
    };

    // --- the routes ---------------------------------------------------------------------------
    // The sets of waste packages whose release a transfer carries on to a block.
    std::unordered_set<std::string> carried;
    for (const Json& tr : project.blocks_of("transfers")) {
        const std::string line = name_or_qname(tr);
        auto ai = b.alg_by_name.find(line);
        if (ai == b.alg_by_name.end()) continue;
        const EntryPtr& alg = ai->second;
        const std::optional<std::string> from = text_of(tr.get("from")), to = text_of(tr.get("to"));
        EntryPtr src, tgt;
        if (from && !from->empty()) {
            auto w = b.waste_by_name.find(*from);
            if (w != b.waste_by_name.end()) {
                // Out of a waste package, the release leaves its exposed inventory.
                if (to && !to->empty() && state_by_name.count(*to)) carried.insert(w->second->q);
                src = w->second->exposed;
            } else {
                auto st = state_by_name.find(*from);
                if (st != state_by_name.end()) src = st->second;
            }
        }
        if (to && !to->empty()) {
            auto st = state_by_name.find(*to);
            if (st != state_by_name.end()) tgt = st->second;
        }
        const std::string owner = tr.get("name").as_string();
        const Locator find_src = locator(space, alg->dims, src, owner);
        const Locator find_tgt = locator(space, alg->dims, tgt, owner);
        const bool by_donor = js_truthy(tr.get("multiply_by_donor")) && src;
        for (int off = 0; off < alg->width; off++) {
            const std::vector<int> pos = positions(space, alg->dims, off);
            const long long d = find_src.ok ? find_src.at(pos) : -1;
            const long long r = find_tgt.ok ? find_tgt.at(pos) : -1;
            const bool from_here = in_family(d) && place_of.count(static_cast<int>(d));
            const bool to_here = in_family(r) && place_of.count(static_cast<int>(r));
            if (!from_here && !to_here) continue;
            out.routes.push_back(slot_route(from_here && to_here ? "transfer" : from_here ? "out" : "in", line, line,
                                            from_here ? key_of(d) : OUTSIDE, to_here ? key_of(r) : OUTSIDE, alg->base + off, d,
                                            by_donor));
        }
    }
    // A set of waste packages' own moves: what fails, from the intact packages to the exposed
    // inventory; and a release no transfer carries, out of the model.
    for (const EntryPtr& W : b.waste_layout) {
        for (int off = 0; off < W->width; off++) {
            const long long p = W->intact->base + off;
            const long long e = W->exposed->base + off;
            if (!in_family(p)) continue;
            out.routes.push_back(slot_route("transfer", W->q + " fail", std::nullopt, key_of(p), key_of(e), W->hazard_slot->base, p, true));
            if (carried.count(W->q)) continue;
            out.routes.push_back(slot_route("out", W->q + " release", std::nullopt, key_of(e), OUTSIDE, W->release_slot->base + off, -1, false));
        }
    }
    for (const Json& s : project.blocks_of("inflows")) {
        const std::string line = name_or_qname(s);
        auto ai = b.alg_by_name.find(line);
        const std::optional<std::string> to = text_of(s.get("to"));
        if (ai == b.alg_by_name.end() || !to) continue;
        auto st = state_by_name.find(*to);
        if (st == state_by_name.end()) continue;
        const EntryPtr& alg = ai->second;
        const Locator find_tgt = locator(space, alg->dims, st->second, s.get("name").as_string());
        if (!find_tgt.ok) continue;
        for (int off = 0; off < alg->width; off++) {
            const long long r = find_tgt.at(positions(space, alg->dims, off));
            if (!in_family(r) || !place_of.count(static_cast<int>(r))) continue;
            out.routes.push_back(slot_route("in", line, line, OUTSIDE, key_of(r), alg->base + off, -1, false));
        }
    }
    // Decay and ingrowth, from the same tables the derivative reads.
    const std::optional<std::string>& material_list = project.material_list_name;
    std::unordered_map<std::string, DecayTables> tables;
    auto table_for = [&](const std::string& list) -> const DecayTables& {
        auto it = tables.find(list);
        if (it != tables.end()) return it->second;
        const DecayModel model = material_list && list == *material_list ? project.decay_model() : project.decay_model_for(list);
        return tables.emplace(list, decay_tables(model, space.list_size(list))).first->second;
    };
    for (const EntryPtr& s : b.states) {
        if ((s->kind != "compartment" && s->kind != "waste_package") || !material_list) continue;
        if (s->block.get("handle_decay").is_bool() && !s->block.get("handle_decay").as_bool()) continue;
        int m = -1;
        for (std::size_t i = 0; i < s->dims.size(); i++)
            if (b.is_nuclide_dim(s->dims[i])) {
                m = static_cast<int>(i);
                break;
            }
        if (m < 0) continue;
        const DecayTables& D = table_for(s->dims[static_cast<std::size_t>(m)]);
        const int stride_m = space.strides(s->dims)[static_cast<std::size_t>(m)];
        for (int off = 0; off < s->width; off++) {
            const long long si = s->base + off;
            if (!in_family(si)) continue;
            const int nm = positions(space, s->dims, off)[static_cast<std::size_t>(m)];
            const std::string& key = key_of(si);
            const double lam = D.lam[static_cast<std::size_t>(nm)];
            if (lam > 0) {
                Route r;
                r.kind = "decay";
                r.name = "decay";
                r.from = key;
                r.to = OUTSIDE;
                r.lam = lam;
                r.state = si;
                out.routes.push_back(r);
            }
            const int o = D.ioff[static_cast<std::size_t>(nm)], c = D.icnt[static_cast<std::size_t>(nm)];
            if (c > 0) {
                Route r;
                r.kind = "ingrowth";
                r.name = "ingrowth";
                r.from = OUTSIDE;
                r.to = key;
                for (int q = 0; q < c; q++)
                    r.parents.emplace_back(D.icoef[static_cast<std::size_t>(o + q)],
                                           si + static_cast<long long>(D.ipar[static_cast<std::size_t>(o + q)] - nm) * stride_m);
                out.routes.push_back(std::move(r));
            }
        }
    }
    return out;
}

/// The unit a family's places are counted in (`familyUnit`): "" none, none more than one.
std::optional<std::string> family_unit(const Builder& b, const std::string& chosen, const std::vector<Place>& places,
                                       const std::unordered_map<std::string, std::string>& units) {
    const std::optional<std::string> material = chosen == UNINDEXED_FAMILY ? std::nullopt : std::optional<std::string>(chosen);
    const std::unordered_map<std::string, EntryPtr> state_by_name = states_by_name(b);
    std::optional<std::string> unit;
    for (const Place& p : places) {
        auto it = state_by_name.find(p.block);
        const std::string u = it == state_by_name.end() ? std::string() : unit_at(*it->second, material, units);
        if (!unit) unit = u;
        else if (u != *unit) return std::nullopt;
    }
    return unit ? unit : std::optional<std::string>(std::string());
}

bool moves(const std::vector<double>& series) {
    for (double v : series)
        if (v != 0.0) return true;   // NaN moves too
    return false;
}

/// `n` with a comma between thousands, as `toLocaleString('en-US')` writes it.
std::string commas(std::size_t n) {
    std::string digits = std::to_string(n), out;
    for (std::size_t i = 0; i < digits.size(); i++) {
        if (i > 0 && (digits.size() - i) % 3 == 0) out += ',';
        out += digits[i];
    }
    return out;
}

Json optional_text(const std::optional<std::string>& v) { return v ? Json(*v) : Json(); }

std::string with_series(const Json& header, const std::vector<const std::vector<double>*>& series) {
    const std::string text = json_text(header, 0);
    std::string out;
    const std::uint32_t n = static_cast<std::uint32_t>(text.size());
    unsigned char len[4] = {static_cast<unsigned char>(n & 0xff), static_cast<unsigned char>((n >> 8) & 0xff),
                            static_cast<unsigned char>((n >> 16) & 0xff), static_cast<unsigned char>((n >> 24) & 0xff)};
    out.append(reinterpret_cast<const char*>(len), 4);
    out += text;
    while (out.size() % 8 != 0) out.push_back('\0');
    for (const std::vector<double>* s : series) {
        const std::size_t at = out.size();
        out.resize(at + s->size() * 8);
        // Little-endian, as every machine this runs on is.
        if (!s->empty()) std::memcpy(&out[at], s->data(), s->size() * 8);
    }
    return out;
}

}  // namespace flows_detail

using namespace flows_detail;

Holdings held_and_carried(Results& results, const std::optional<std::string>& family) {
    System& sys = *results.system;
    const Builder& b = *sys.builder;
    const IndexSpace& space = *b.space;
    const std::size_t T = results.t.size();
    FamilyRoutes fr = family_routes(results, family);
    Holdings out;
    out.families = fr.families;
    if (!fr.chosen) {
        out.unit = std::string();
        return out;
    }
    const std::string chosen = *fr.chosen;
    out.family = chosen;

    // --- what each block holds ------------------------------------------------------------------
    std::unordered_map<std::string, std::size_t> held_at;
    auto series_of = [&](const std::string& name) {
        auto it = held_at.find(name);
        if (it != held_at.end()) return it->second;
        held_at[name] = out.held.size();
        out.held.push_back({name, std::vector<double>(T, 0.0)});
        return out.held.size() - 1;
    };
    std::vector<std::pair<std::size_t, int>> adds;
    for (const Place& p : fr.places) adds.emplace_back(series_of(p.owner), p.state);
    // A far-field path's cells are not places of the account, but the path holds what they do.
    for (const EntryPtr& s : b.states) {
        if (s->kind != "farfield" || !s->farf) continue;
        const FarfLayout& f = *s->farf;
        int m = -1;
        if (f.list_name) {
            const std::vector<std::string> names = space.index_names(*f.list_name);
            for (std::size_t i = 0; i < names.size(); i++)
                if (names[i] == chosen) {
                    m = static_cast<int>(i);
                    break;
                }
        } else if (chosen == UNINDEXED_FAMILY) {
            m = 0;
        }
        const int cells = held_cells(s->block);
        if (m < 0 || !(cells > 0)) continue;
        const std::size_t series = series_of(s->name);
        for (int o = 0; o < f.other_width; o++) {
            const int base = s->base + o * f.ncells * f.nnuc;
            for (int cell = 0; cell < cells; cell++) adds.emplace_back(series, base + cell * f.nnuc + m);
        }
    }
    for (std::size_t k = 0; k < T; k++) {
        const Vec& row = results.y[k];
        for (const auto& [series, state] : adds) out.held[series].series[k] += row[static_cast<std::size_t>(state)];
    }

    // --- what each line carries -------------------------------------------------------------------
    // Only the routes that are of a line: decay, ingrowth and what a set of waste packages does
    // within itself are drawn as no line.
    std::vector<Route> lined;
    for (const Route& r : fr.routes)
        if (r.line) lined.push_back(r);
    std::vector<std::vector<double>> rates(lined.size(), std::vector<double>(T, 0.0));
    if (!lined.empty()) {
        for (std::size_t k = 0; k < T; k++) {
            const Vec& row = results.y[k];
            const std::vector<double>& X = sys.evaluate_algebraic(results.t[k], row.data());
            for (std::size_t j = 0; j < lined.size(); j++) {
                const Route& r = lined[j];
                const double v = r.by_donor ? X[static_cast<std::size_t>(r.slot)] * (r.donor >= 0 ? row[static_cast<std::size_t>(r.donor)] : 0.0)
                                            : X[static_cast<std::size_t>(r.slot)];
                rates[j][k] = std::isfinite(v) ? v : NaN;
            }
        }
    }
    std::vector<NamedSeries> carried;
    std::unordered_map<std::string, std::size_t> carried_at;
    for (std::size_t j = 0; j < lined.size(); j++) {
        const std::string& line = *lined[j].line;
        auto it = carried_at.find(line);
        if (it == carried_at.end()) {
            carried_at[line] = carried.size();
            carried.push_back({line, rates[j]});
            continue;
        }
        std::vector<double>& had = carried[it->second].series;
        for (std::size_t k = 0; k < T; k++) had[k] += rates[j][k];
    }
    for (auto& c : carried)
        if (moves(c.series)) out.carried.push_back(std::move(c));
    out.unit = family_unit(b, chosen, fr.places, material_units(sys));
    return out;
}

Account flow_account(Results& results, const std::optional<std::string>& family) {
    System& sys = *results.system;
    const Builder& b = *sys.builder;
    const std::vector<double>& t = results.t;
    const std::size_t T = t.size();
    const std::vector<Vec>& y = results.y;
    FamilyRoutes fr = family_routes(results, family);
    Account out;
    out.t = t;
    if (!fr.chosen) return out;
    out.family = fr.chosen;
    out.families = fr.families;
    const std::vector<Route>& routes = fr.routes;
    std::vector<std::vector<double>> rates(routes.size(), std::vector<double>(T, 0.0));
    bool needs_x = false;
    for (const Route& r : routes) needs_x = needs_x || r.kind == "transfer" || r.kind == "in" || r.kind == "out";
    for (std::size_t k = 0; k < T; k++) {
        const Vec& row = y[k];
        const std::vector<double>* X = needs_x ? &sys.evaluate_algebraic(t[k], row.data()) : nullptr;
        for (std::size_t j = 0; j < routes.size(); j++) {
            const Route& r = routes[j];
            double v;
            if (r.slot >= 0) {
                const double x = (*X)[static_cast<std::size_t>(r.slot)];
                v = r.by_donor ? x * (r.donor >= 0 ? row[static_cast<std::size_t>(r.donor)] : 0.0) : x;
            } else if (r.kind == "decay") {
                v = r.lam * row[static_cast<std::size_t>(r.state)];
            } else {
                v = 0;
                for (const auto& [coef, at] : r.parents) v += coef * row[static_cast<std::size_t>(at)];
            }
            rates[j][k] = std::isfinite(v) ? v : NaN;
        }
    }
    // Added up between the output times, where both ends are numbers. A route that never carried
    // anything is no route of this account.
    for (std::size_t j = 0; j < routes.size(); j++) {
        const std::vector<double>& rate = rates[j];
        std::vector<double> cum(T, 0.0);
        double total = 0;
        for (std::size_t k = 1; k < T; k++) {
            const double dt = t[k] - t[k - 1];
            const double a = rate[k - 1], c = rate[k];
            if (dt > 0 && std::isfinite(a) && std::isfinite(c)) total += 0.5 * (a + c) * dt;
            cum[k] = total;
        }
        if (moves(cum)) out.links.push_back({routes[j].kind, routes[j].name, routes[j].from, routes[j].to, std::move(cum)});
    }
    // What no route accounts for, place by place: its change of inventory less what the routes
    // brought and took.
    std::unordered_map<std::string, std::vector<double>> series;
    for (const Place& p : fr.places) {
        std::vector<double> s(T);
        for (std::size_t k = 0; k < T; k++) s[k] = y[k][static_cast<std::size_t>(p.state)];
        series[p.key] = std::move(s);
    }
    for (const Place& p : fr.places) {
        const std::vector<double>& s = series.at(p.key);
        std::vector<double> other(T);
        for (std::size_t k = 0; k < T; k++) other[k] = s[k] - s[0];
        for (std::size_t li = 0; li < out.links.size(); li++) {
            const AccountLink& l = out.links[li];
            if (l.to == p.key)
                for (std::size_t k = 0; k < T; k++) other[k] -= l.cum[k];
            if (l.from == p.key)
                for (std::size_t k = 0; k < T; k++) other[k] += l.cum[k];
        }
        // As Math.max takes it: what is not a number is the most, and nothing then.
        double biggest = 0;
        for (double v : other) biggest = (std::isnan(biggest) || std::isnan(v)) ? NaN : std::max(biggest, std::fabs(v));
        if (biggest > 0) out.links.push_back({"other", "other", OUTSIDE, p.key, std::move(other)});
    }
    // Nor is a place that never held anything and that no route touches.
    std::unordered_set<std::string> touched;
    for (const AccountLink& l : out.links) {
        touched.insert(l.from);
        touched.insert(l.to);
    }
    std::vector<Place> kept;
    for (const Place& p : fr.places)
        if (touched.count(p.key) || moves(series.at(p.key))) kept.push_back(p);
    out.unit = family_unit(b, *fr.chosen, kept.empty() ? fr.places : kept, material_units(sys));
    for (const Place& p : kept) out.places.push_back({p.key, p.key, p.block, series.at(p.key)});
    return out;
}

std::vector<SceneShape> scene_shapes(const Json& raw) {
    std::vector<SceneShape> out;
    if (!raw.is_array()) return out;
    for (const Json& sh : raw.arr()) {
        SceneShape s;
        if (sh.is_object()) {
            s.id = text_of(sh.get("id"));
            const Json& series = sh.get("series");
            if (series.is_array())
                for (const Json& ref : series.arr()) {
                    if (!ref.is_object() || !ref.get("block").is_string() || ref.get("block").as_string().empty()) continue;
                    SceneShape::Shown shown;
                    shown.block = ref.get("block").as_string();
                    const Json& index = ref.get("index");
                    // An index named by anything but text matches no tuple's name (`===`).
                    if (index.is_object())
                        for (const auto& [list, name] : index.obj())
                            shown.index.emplace_back(list, name.is_string() ? name.as_string() : std::string(1, '\0') + json_text(name, 0));
                    s.series.push_back(std::move(shown));
                }
        }
        out.push_back(std::move(s));
    }
    return out;
}

SceneFlows scene_flows(Results& results, const std::vector<SceneShape>& shapes, const std::optional<std::string>& nuclide) {
    System& sys = *results.system;
    const Builder& b = *sys.builder;
    const IndexSpace& space = *b.space;
    const Project& project = *results.project;
    const std::size_t T = results.t.size();
    const std::unordered_map<std::string, std::string> units = material_units(sys);
    const std::unordered_map<std::string, EntryPtr> state_by_name = states_by_name(b);

    // --- which shapes show each block, and at which of its indices ---------------------------------
    struct Showing {
        std::size_t i;
        const std::vector<std::pair<std::string, std::string>>* index;
    };
    std::unordered_map<std::string, std::vector<Showing>> shows;
    std::vector<std::optional<std::string>> ids;
    for (std::size_t i = 0; i < shapes.size(); i++) {
        ids.push_back(shapes[i].id);
        for (const auto& ref : shapes[i].series) shows[ref.block].push_back({i, &ref.index});
    }

    /// An end of a move: the block it is of, where along each of its dimensions, its family and unit.
    struct End {
        std::string block;
        std::vector<std::string> dims, tuple;
        std::string family;
        std::optional<std::string> unit;   // none where its kind says none
    };
    auto end_of = [&](const std::string& kind, const std::string& name, const std::string& qname, const std::string& unit_own,
                      const Json& block, const std::vector<std::string>& dims, int base, long long off) -> std::optional<End> {
        if (off < 0) return std::nullopt;
        End e;
        e.block = qname.empty() ? name : qname;
        e.dims = dims;
        e.tuple = dims.empty() ? std::vector<std::string>{} : space.tuple_at(dims, static_cast<int>(off - base));
        int m = -1;
        for (std::size_t i = 0; i < dims.size(); i++)
            if (b.is_nuclide_dim(dims[i])) {
                m = static_cast<int>(i);
                break;
            }
        e.family = m >= 0 ? e.tuple[static_cast<std::size_t>(m)] : std::string(UNINDEXED_FAMILY);
        if (kind == "compartment" || kind == "waste_package") {
            const std::optional<std::string> md = material_dim(sys, dims);
            std::optional<std::string> material;
            if (md)
                for (std::size_t i = 0; i < dims.size(); i++)
                    if (dims[i] == *md && i < e.tuple.size()) {
                        material = e.tuple[i];
                        break;
                    }
            Entry probe;
            probe.kind = kind;
            probe.unit = unit_own;
            probe.block = block;
            e.unit = unit_at(probe, material, units);
        }
        return e;
    };
    auto end_of_entry = [&](const EntryPtr& entry, long long off) -> std::optional<End> {
        if (!entry) return std::nullopt;
        return end_of(entry->kind, entry->name, entry->qname, entry->unit, entry->block, entry->dims, entry->base, off);
    };

    /// The shapes that show an end, by their place in the list: a shape shows its block's ends, and
    /// one that names a sub-system by its path the ends of everything in it.
    auto seen_by = [&](const std::optional<End>& end) {
        std::vector<std::size_t> out;
        if (!end) return out;
        auto take = [&](const std::vector<Showing>& list) {
            for (const Showing& s : list) {
                if (std::find(out.begin(), out.end(), s.i) != out.end()) continue;
                bool all = true;
                for (const auto& [list_name, value] : *s.index) {
                    auto d = std::find(end->dims.begin(), end->dims.end(), list_name);
                    if (d == end->dims.end() || end->tuple[static_cast<std::size_t>(d - end->dims.begin())] != value) {
                        all = false;
                        break;
                    }
                }
                if (all) out.push_back(s.i);
            }
        };
        auto own = shows.find(end->block);
        if (own != shows.end()) take(own->second);
        // The sub-systems the block is in, the nearest first.
        for (std::size_t cut = end->block.rfind('.'); cut != std::string::npos && cut > 0;
             cut = cut == 0 ? std::string::npos : end->block.rfind('.', cut - 1)) {
            auto within = shows.find(end->block.substr(0, cut));
            if (within != shows.end()) take(within->second);
        }
        return out;
    };

    const bool every = nuclide && *nuclide == ALL_NUCLIDES;
    const std::string wanted_family = nuclide ? *nuclide : std::string(UNINDEXED_FAMILY);
    auto wanted = [&](const std::optional<End>& end) { return end && (every || end->family == wanted_family); };

    // --- booking each move to its arrows -------------------------------------------------------------
    struct Building {
        std::optional<std::string> from, to;
        std::vector<double> series;
        std::vector<std::string> lines, others;
        std::unordered_set<std::string> lines_seen, others_seen;
    };
    std::vector<Building> arrows;
    std::unordered_map<std::string, std::size_t> arrow_at;
    auto arrow_of = [&](const std::optional<std::string>& from, const std::optional<std::string>& to) {
        const std::string key = (from ? *from : std::string()) + std::string(1, '\0') + (to ? *to : std::string());
        auto it = arrow_at.find(key);
        if (it != arrow_at.end()) return it->second;
        arrow_at[key] = arrows.size();
        arrows.push_back({from, to, {}, {}, {}, {}, {}});
        return arrows.size() - 1;
    };
    struct Move {
        int slot = 0;
        long long donor = -1;
        bool by_donor = false;
        std::vector<std::pair<std::size_t, std::optional<std::string>>> into;   // arrow, what is at its far end
        std::string line;
        std::optional<std::string> unit;
        bool unit_said = false;
        bool carried = false;
    };
    std::vector<Move> moves_;
    auto book = [&](const std::optional<End>& src, const std::optional<End>& tgt, int slot, long long donor, bool by_donor,
                    const std::string& line, const std::string& from, const std::string& to) {
        if (!wanted(src) && !wanted(tgt)) return;
        const std::vector<std::size_t> fs = seen_by(src), ts = seen_by(tgt);
        Move mv;
        if (!fs.empty() && !ts.empty()) {
            for (std::size_t a : fs)
                for (std::size_t c : ts)
                    if (a != c) mv.into.emplace_back(arrow_of(ids[a], ids[c]), std::nullopt);
        } else if (!fs.empty()) {
            for (std::size_t a : fs) mv.into.emplace_back(arrow_of(ids[a], std::nullopt), to);
        } else if (!ts.empty()) {
            for (std::size_t c : ts) mv.into.emplace_back(arrow_of(std::nullopt, ids[c]), from);
        }
        if (mv.into.empty()) return;
        mv.slot = slot;
        mv.donor = donor;
        mv.by_donor = by_donor;
        mv.line = line;
        // `src?.unit ?? tgt?.unit`
        if (src && src->unit) {
            mv.unit = src->unit;
            mv.unit_said = true;
        } else if (tgt && tgt->unit) {
            mv.unit = tgt->unit;
            mv.unit_said = true;
        }
        moves_.push_back(std::move(mv));
    };

    // --- the moves of the model -------------------------------------------------------------------------
    // Out of a set of waste packages, what moves leaves their exposed inventory.
    auto entry_of = [&](const std::optional<std::string>& name) -> EntryPtr {
        if (!name) return nullptr;
        auto w = b.waste_by_name.find(*name);
        if (w != b.waste_by_name.end()) return w->second->exposed;
        auto s = state_by_name.find(*name);
        return s == state_by_name.end() ? nullptr : s->second;
    };
    // The blocks whose release a transfer carries on: what no transfer carries has left the model.
    std::unordered_set<std::string> carried;
    for (const Json& tr : project.blocks_of("transfers")) {
        const std::string line = name_or_qname(tr);
        auto ai = b.alg_by_name.find(line);
        if (ai == b.alg_by_name.end()) continue;
        const EntryPtr& alg = ai->second;
        const std::optional<std::string> from_name = text_of(tr.get("from")), to_name = text_of(tr.get("to"));
        if (from_name && !from_name->empty()) carried.insert(*from_name);
        const EntryPtr src = entry_of(from_name && !from_name->empty() ? from_name : std::nullopt);
        const EntryPtr tgt = entry_of(to_name && !to_name->empty() ? to_name : std::nullopt);
        const std::string owner = tr.get("name").as_string();
        const Locator find_src = locator(space, alg->dims, src, owner);
        const Locator find_tgt = locator(space, alg->dims, tgt, owner);
        const bool by_donor = js_truthy(tr.get("multiply_by_donor")) && src;
        for (int off = 0; off < alg->width; off++) {
            const std::vector<int> pos = positions(space, alg->dims, off);
            const long long d = find_src.ok ? find_src.at(pos) : -1;
            const long long r = find_tgt.ok ? find_tgt.at(pos) : -1;
            const std::optional<End> from = end_of_entry(src, d);
            const std::optional<End> to = end_of_entry(tgt, r);
            book(from, to, alg->base + off, d, by_donor, line,
                 from ? from->block : (from_name && !from_name->empty() ? *from_name : OUTSIDE),
                 to ? to->block : (to_name && !to_name->empty() ? *to_name : OUTSIDE));
        }
    }
    // A source delivers into a compartment, or into a far-field path.
    for (const Json& s : project.blocks_of("inflows")) {
        const std::string line = name_or_qname(s);
        auto ai = b.alg_by_name.find(line);
        const std::optional<std::string> to_name = text_of(s.get("to"));
        const EntryPtr tgt = entry_of(to_name && !to_name->empty() ? to_name : std::nullopt);
        if (ai == b.alg_by_name.end() || !tgt) continue;
        const EntryPtr& alg = ai->second;
        const Locator find_tgt = locator(space, alg->dims, tgt, s.get("name").as_string());
        if (!find_tgt.ok) continue;
        for (int off = 0; off < alg->width; off++) {
            const long long r = find_tgt.at(positions(space, alg->dims, off));
            const std::optional<End> to = end_of_entry(tgt, r);
            book(std::nullopt, to, alg->base + off, -1, false, line, line, to ? to->block : OUTSIDE);
        }
    }
    // A release no transfer carries on leaves the model: a set of waste packages', and a far-field path's.
    for (const EntryPtr& W : b.waste_layout) {
        if (carried.count(W->q)) continue;
        const EntryPtr& exposed = W->exposed;
        if (!exposed || !W->release_slot) continue;
        for (int off = 0; off < W->width; off++)
            book(end_of_entry(exposed, exposed->base + off), std::nullopt, W->release_slot->base + off, -1, false, W->q, W->q, OUTSIDE);
    }
    for (const EntryPtr& p : b.farf_layout) {
        const EntryPtr& rel = p->alg_release;
        if (carried.count(p->name) || !rel) continue;
        for (int off = 0; off < rel->width; off++)
            book(end_of("farfield", p->name, std::string(), std::string(), Json(), rel->dims, 0, off), std::nullopt, rel->base + off, -1,
                 false, p->name, p->name, OUTSIDE);
    }

    if (static_cast<double>(arrows.size()) * static_cast<double>(T) > FLOWS_MOST)
        throw std::runtime_error("What moves between the shapes is " + commas(arrows.size()) + " arrows at " + commas(T) +
                                 " output times, which is more than can be drawn: report the run at fewer times.");
    for (auto& a : arrows) a.series.assign(T, 0.0);

    // --- worked out at every output time ------------------------------------------------------------------
    if (!moves_.empty())
        for (std::size_t k = 0; k < T; k++) {
            const Vec& row = results.y[k];
            const std::vector<double>& X = sys.evaluate_algebraic(results.t[k], row.data());
            for (Move& mv : moves_) {
                const double v = mv.by_donor ? X[static_cast<std::size_t>(mv.slot)] * (mv.donor >= 0 ? row[static_cast<std::size_t>(mv.donor)] : 0.0)
                                             : X[static_cast<std::size_t>(mv.slot)];
                const double said = std::isfinite(v) ? v : NaN;
                if (said != 0.0) mv.carried = true;
                for (const auto& [arrow, other] : mv.into) arrows[arrow].series[k] += said;
            }
        }
    std::vector<std::optional<std::string>> unit_list;   // in the order first met, as a Set keeps them
    for (const Move& mv : moves_) {
        if (!mv.carried) continue;
        if (mv.unit_said && std::find(unit_list.begin(), unit_list.end(), mv.unit) == unit_list.end()) unit_list.push_back(mv.unit);
        for (const auto& [arrow, other] : mv.into) {
            Building& a = arrows[arrow];
            if (a.lines_seen.insert(mv.line).second) a.lines.push_back(mv.line);
            if (other && a.others_seen.insert(*other).second) a.others.push_back(*other);
        }
    }
    SceneFlows out;
    out.nuclide = nuclide;
    out.unit = unit_list.size() > 1 ? std::nullopt : (unit_list.empty() ? std::optional<std::string>(std::string()) : unit_list[0]);
    for (auto& a : arrows)
        if (moves(a.series)) out.arrows.push_back({a.from, a.to, std::move(a.series), std::move(a.lines), std::move(a.others)});
    return out;
}

std::string holdings_answer(const Holdings& h, std::size_t times) {
    Json families = Json::array(), held = Json::array(), carried = Json::array();
    for (const auto& [name, start] : h.families) families.push(Json::object({{"name", Json(name)}, {"start", Json(start)}}));
    std::vector<const std::vector<double>*> series;
    for (const NamedSeries& s : h.held) {
        held.push(Json(s.name));
        series.push_back(&s.series);
    }
    for (const NamedSeries& s : h.carried) {
        carried.push(Json(s.name));
        series.push_back(&s.series);
    }
    Json header = Json::object({{"family", optional_text(h.family)}, {"families", families}, {"unit", optional_text(h.unit)},
                                {"held", held}, {"carried", carried}, {"times", Json(static_cast<long long>(times))}});
    return with_series(header, series);
}

std::string account_answer(const Account& a) {
    Json families = Json::array(), places = Json::array(), links = Json::array();
    for (const auto& [name, start] : a.families) families.push(Json::object({{"name", Json(name)}, {"start", Json(start)}}));
    std::vector<const std::vector<double>*> series{&a.t};
    for (const AccountPlace& p : a.places) {
        places.push(Json::object({{"key", Json(p.key)}, {"label", Json(p.label)}, {"block", Json(p.block)}}));
        series.push_back(&p.series);
    }
    for (const AccountLink& l : a.links) {
        links.push(Json::object({{"kind", Json(l.kind)}, {"name", Json(l.name)}, {"from", Json(l.from)}, {"to", Json(l.to)}}));
        series.push_back(&l.cum);
    }
    Json header = Json::object({{"family", optional_text(a.family)}, {"families", families}});
    if (a.family) header.set("unit", optional_text(a.unit));
    header.set("places", places);
    header.set("links", links);
    header.set("times", Json(static_cast<long long>(a.t.size())));
    return with_series(header, series);
}

std::string scene_flows_answer(const SceneFlows& f, std::size_t times) {
    Json arrows = Json::array();
    std::vector<const std::vector<double>*> series;
    for (const SceneArrow& a : f.arrows) {
        arrows.push(Json::object({{"from", optional_text(a.from)}, {"to", optional_text(a.to)}, {"lines", Json::array(a.lines)},
                                  {"others", Json::array(a.others)}}));
        series.push_back(&a.series);
    }
    Json header = Json::object({{"nuclide", optional_text(f.nuclide)}, {"unit", optional_text(f.unit)}, {"arrows", arrows},
                                {"times", Json(static_cast<long long>(times))}});
    return with_series(header, series);
}

}  // namespace kompartment
