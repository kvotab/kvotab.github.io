# What a scene's arrows and the diagram's holdings read of a run, worked out from its states where the
# run is held: the application's `heldAndCarried` (src/sim/flows.js) and `sceneFlows`
# (src/sim/sceneflows.js), number for number, as the C++ engine's engine/flows works them out. An
# engine that holds a run for its page answers these itself, so that a run of an assessment's size is
# not sent over for a picture.
#
#     h = held_and_carried(results; family="I-129")              # what each block holds, each line carries
#     f = scene_flows(results; shapes=shapes, nuclide=ALL_NUCLIDES)  # what moves between a scene's shapes
#
# Each is worked out at every output time from the stored states, by the derivative's own arithmetic:
# a transfer carries its value times its donor's inventory, or its value alone where it is an absolute
# flux; a source delivers its value; each index carried to its two ends through the projection the
# builder writes. Nothing is solved again.

"""What is of no nuclide, as the audit names it (`UNINDEXED`)."""
const UNINDEXED_FAMILY = "not by nuclide"
"""A scene's nuclide that is every nuclide together (`ALL_NUCLIDES`)."""
const ALL_NUCLIDES = "*"
"""The most numbers a reading of arrows hands over: arrows times output times (`FLOWS_MOST`)."""
const FLOWS_MOST = 32e6
const _FLOWS_OUTSIDE = "(outside)"

"""The position (from 0) along each of `dims` of the tuple at `off` (from 0)."""
function _flows_positions(space::IndexSpace, dims, off::Int)
    st = strides(space, dims)
    out = Vector{Int}(undef, length(dims))
    rest = off
    for i in eachindex(dims)
        out[i] = div(rest, st[i])
        rest -= out[i] * st[i]
    end
    return out
end

"""Where an index of a block of some dimensions reads a state (`locator`): the builder's projection, evaluated."""
struct _FlowsLocator
    ok::Bool
    scalar::Bool
    base::Int
    terms::Vector{ProjTerm}
end

function _flows_locator(space::IndexSpace, source_dims, entry, owner)
    entry === nothing && return _FlowsLocator(false, false, 0, ProjTerm[])
    isempty(entry.dims) && return _FlowsLocator(true, true, entry.base, ProjTerm[])
    terms = try
        projection(space, source_dims, entry.dims, Dict{String,String}(), (owner=owner, target=entry.name))
    catch
        return _FlowsLocator(false, false, entry.base, ProjTerm[])
    end
    return _FlowsLocator(true, false, entry.base, terms)
end

"""The state (from 0) at positions `pos` (from 0) along the source dimensions, or -1 for none."""
function _flows_at(L::_FlowsLocator, pos::Vector{Int})
    L.scalar && return L.base
    off = L.base
    for term in L.terms
        if term.fixed >= 0
            off += term.fixed * term.stride
            continue
        end
        v = pos[term.from]
        p = term.table === nothing ? v : (0 <= v < length(term.table) ? term.table[v+1] : -1)
        p >= 0 || return -1
        off += p * term.stride
    end
    return off
end

"""
What a state is counted in at an index whose material is `material` (`unitAt`): what its entry
states -- a set of waste packages' inventories theirs -- or else its block, and where neither does,
the unit of the material.
"""
function _flows_unit_at(entry::Entry, material, units)
    u = entry.kind == "waste_package" ? string(get(entry, :unit, "")) :
        (entry.block isa AbstractDict && get(entry.block, "unit", nothing) isa AbstractString ? String(entry.block["unit"]) : "")
    (!isempty(u) || material === nothing) && return u
    return get(units, material, "")
end

_flows_name(block) = (q = get(block, "qname", nothing); q isa AbstractString ? String(q) : String(block["name"]))
_flows_text(v) = v isa AbstractString ? String(v) : nothing
_flows_moves(series) = any(v -> !(v == 0.0), series)

"""
A way an amount of a family moves (a route of `familyRoutes`): its `kind` ("transfer", "in", "out",
"decay" or "ingrowth"), `name`, the transfer or source it is of (`line`, `nothing` for decay, ingrowth and
what a set of waste packages does within itself), its two ends (a place's key or `(outside)`), and what
its rate is made of -- a slot of the algebra (`slot`, times the donor's inventory where `by_donor`), a
decay constant times a state's inventory (`lam`, `state`), or the parents' shares (`parents`). States
and slots from 0; -1 for none.
"""
struct _FlowsRoute
    kind::String
    name::String
    line::Union{Nothing,String}
    from::String
    to::String
    slot::Int
    donor::Int
    by_donor::Bool
    lam::Float64
    state::Int
    parents::Vector{Tuple{Float64,Int}}
end
_flows_slot_route(kind, name, line, from, to, slot, donor, by_donor) =
    _FlowsRoute(kind, name, line, from, to, slot, donor, by_donor, 0.0, -1, Tuple{Float64,Int}[])

function _flows_nuclide_dim(b::Builder, dims)
    for (i, d) in enumerate(dims)
        is_nuclide_dim(b, d) && return i
    end
    return 0
end

"""
One family's places and every route of it (`familyRoutes`): every state that holds some of it, and every
way an amount of it moves, `_FlowsRoute`s -- the routes of a line those whose `line` is a transfer or a
source; decay, ingrowth and what a set of waste packages does within itself are of none.
"""
function _flows_family_routes(results::Results, family)
    b = results.system.builder
    space = b.space
    project = results.project
    y = results.y
    state_by_name = Dict{String,Entry}(s.name => s for s in b.states)
    family_of = Dict{Int,String}()
    place_of = Dict{Int,Int}()
    places_all = NamedTuple{(:key, :block, :owner, :state),Tuple{String,String,String,Int}}[]
    order = String[]
    by_family = Dict{String,Vector{Int}}()
    for s in b.states
        (s.kind == "compartment" || s.kind == "waste_package") || continue
        m = _flows_nuclide_dim(b, s.dims)
        for off in 0:s.width-1
            tuple = isempty(s.dims) ? String[] : tuple_at(space, s.dims, off)
            fam = m > 0 ? String(tuple[m]) : UNINDEXED_FAMILY
            others = String[String(tuple[i]) for i in eachindex(tuple) if i != m]
            key = isempty(others) ? s.name : "$(s.name) [$(join(others, ", "))]"
            owner = get(s, :qname, nothing)
            owner = owner isa AbstractString && !isempty(owner) ? String(owner) : s.name
            state = s.base + off
            family_of[state] = fam
            push!(places_all, (key=key, block=s.name, owner=owner, state=state))
            place_of[state] = length(places_all)
            haskey(by_family, fam) || (push!(order, fam); by_family[fam] = Int[])
            push!(by_family[fam], length(places_all))
        end
    end
    families = Tuple{String,Float64}[]
    for fam in order
        start = 0.0
        for j in by_family[fam]
            v = isempty(y) ? NaN : y[1][places_all[j].state+1]
            start += isnan(v) ? 0.0 : v
        end
        push!(families, (fam, start))
    end
    routes = _FlowsRoute[]
    isempty(families) && return (families=families, chosen=nothing, places=places_all[1:0], routes=routes)
    chosen = if family !== nothing && haskey(by_family, family)
        String(family)
    else
        best = 1
        for j in 2:length(families)
            families[j][2] > families[best][2] && (best = j)
        end
        families[best][1]
    end
    places = places_all[by_family[chosen]]
    in_family(off) = off >= 0 && get(family_of, off, nothing) == chosen
    key_of(state) = places_all[place_of[state]].key
    # The sets of waste packages whose release a transfer carries on to a block.
    carried = Set{String}()
    for tr in project.blocks["transfers"]
        line = _flows_name(tr)
        alg = get(b.alg_by_name, line, nothing)
        alg === nothing && continue
        from, to = _flows_text(get(tr, "from", nothing)), _flows_text(get(tr, "to", nothing))
        src = nothing
        if from !== nothing && !isempty(from)
            w = get(b.waste_by_name, from, nothing)
            # Out of a waste package, the release leaves its exposed inventory.
            w !== nothing && to !== nothing && !isempty(to) && haskey(state_by_name, to) && push!(carried, w[:q])
            src = w !== nothing ? w[:exposed] : get(state_by_name, from, nothing)
        end
        tgt = (to !== nothing && !isempty(to)) ? get(state_by_name, to, nothing) : nothing
        owner = String(tr["name"])
        find_src = _flows_locator(space, alg.dims, src, owner)
        find_tgt = _flows_locator(space, alg.dims, tgt, owner)
        by_donor = js_truthy(get(tr, "multiply_by_donor", nothing)) && src !== nothing
        for off in 0:alg.width-1
            pos = _flows_positions(space, alg.dims, off)
            d = find_src.ok ? _flows_at(find_src, pos) : -1
            r = find_tgt.ok ? _flows_at(find_tgt, pos) : -1
            from_here = in_family(d) && haskey(place_of, d)
            to_here = in_family(r) && haskey(place_of, r)
            (from_here || to_here) || continue
            kind = from_here && to_here ? "transfer" : from_here ? "out" : "in"
            push!(routes, _flows_slot_route(kind, line, line, from_here ? key_of(d) : _FLOWS_OUTSIDE,
                                            to_here ? key_of(r) : _FLOWS_OUTSIDE, alg.base + off, d, by_donor))
        end
    end
    # A set of waste packages' own moves: what fails, from the intact packages to the exposed
    # inventory; and a release no transfer carries, out of the model.
    for W in b.waste_layout
        intact, exposed = W[:intact], W[:exposed]
        for off in 0:W.width-1
            p = intact.base + off
            e = exposed.base + off
            in_family(p) || continue
            push!(routes, _flows_slot_route("transfer", "$(W[:q]) fail", nothing, key_of(p), key_of(e),
                                            W[:hazard_slot].base, p, true))
            W[:q] in carried && continue
            push!(routes, _flows_slot_route("out", "$(W[:q]) release", nothing, key_of(e), _FLOWS_OUTSIDE,
                                            W[:release_slot].base + off, -1, false))
        end
    end
    for s in project.blocks["inflows"]
        line = _flows_name(s)
        alg = get(b.alg_by_name, line, nothing)
        to = _flows_text(get(s, "to", nothing))
        (alg === nothing || to === nothing) && continue
        tgt = get(state_by_name, to, nothing)
        tgt === nothing && continue
        find_tgt = _flows_locator(space, alg.dims, tgt, String(s["name"]))
        find_tgt.ok || continue
        for off in 0:alg.width-1
            r = _flows_at(find_tgt, _flows_positions(space, alg.dims, off))
            (in_family(r) && haskey(place_of, r)) || continue
            push!(routes, _flows_slot_route("in", line, line, _FLOWS_OUTSIDE, key_of(r), alg.base + off, -1, false))
        end
    end
    # Decay and ingrowth, from the same tables the derivative reads.
    material_list = project.material_list_name
    tables = Dict{String,DecayTables}()
    table_for(lst) = get!(tables, lst) do
        model = lst == material_list ? decay_model(project) : decay_model_for(project, lst)
        decay_tables(model, list_size(space, lst))
    end
    for s in b.states
        (s.kind == "compartment" || s.kind == "waste_package") || continue
        material_list === nothing && continue
        (s.block isa AbstractDict && get(s.block, "handle_decay", nothing) === false) && continue
        m = _flows_nuclide_dim(b, s.dims)
        m == 0 && continue
        D = table_for(s.dims[m])
        stride_m = strides(space, s.dims)[m]
        for off in 0:s.width-1
            si = s.base + off
            in_family(si) || continue
            nm = _flows_positions(space, s.dims, off)[m]
            key = key_of(si)
            lam = D.lam[nm+1]
            if lam > 0
                push!(routes, _FlowsRoute("decay", "decay", nothing, key, _FLOWS_OUTSIDE, -1, -1, false, lam, si,
                                          Tuple{Float64,Int}[]))
            end
            o, c = D.ioff[nm+1], D.icnt[nm+1]
            if c > 0
                parents = Tuple{Float64,Int}[(D.icoef[o+q+1], si + (D.ipar[o+q+1] - nm) * stride_m) for q in 0:c-1]
                push!(routes, _FlowsRoute("ingrowth", "ingrowth", nothing, _FLOWS_OUTSIDE, key, -1, -1, false, 0.0, -1,
                                          parents))
            end
        end
    end
    return (families=families, chosen=chosen, places=places, routes=routes)
end

"""
    held_and_carried(results; family=nothing) -> NamedTuple

What every block holds of one family and what every line carries of it, at each output time
(`heldAndCarried`): `(family, families, unit, held, carried)`, `held` and `carried` each a list of
`name => series`. A block holds what its states of the family do, added up -- a compartment over its
other indices, a set of waste packages its intact and its exposed inventory, a far-field path the
cells this side of its release point; a line carries its routes' rates added up. `family` nothing:
the one with the most inventory at the start. `unit` "" none, `nothing` more than one. A line that
never carries any of the family is left out.
"""
function held_and_carried(results::Results; family=nothing)
    sys = results.system
    b = sys.builder
    space = b.space
    T = length(results.t)
    fr = _flows_family_routes(results, family)
    fr.chosen === nothing &&
        return (family=nothing, families=fr.families, unit="", held=Pair{String,Vector{Float64}}[], carried=Pair{String,Vector{Float64}}[])
    chosen = fr.chosen
    held = Pair{String,Vector{Float64}}[]
    held_at = Dict{String,Int}()
    series_of(name) = get!(held_at, name) do
        push!(held, name => zeros(T))
        length(held)
    end
    adds = Tuple{Int,Int}[]
    for p in fr.places
        push!(adds, (series_of(p.owner), p.state))
    end
    # A far-field path's cells are not places of the account, but the path holds what they do.
    for s in b.states
        (s.kind == "farfield" && haskey(s, :farf)) || continue
        f = s[:farf]
        m = if f.list_name !== nothing
            something(findfirst(==(chosen), index_names(space, f.list_name)), 0) - 1
        else
            chosen == UNINDEXED_FAMILY ? 0 : -1
        end
        cells = held_cells(s.block)
        (m < 0 || !(cells > 0)) && continue
        series = series_of(s.name)
        for o in 0:f.other_width-1
            base = s.base + o * f.ncells * f.nnuc
            for cell in 0:cells-1
                push!(adds, (series, base + cell * f.nnuc + m))
            end
        end
    end
    for k in 1:T
        row = results.y[k]
        for (series, state) in adds
            held[series].second[k] += row[state+1]
        end
    end
    # Only the routes that are of a line: decay, ingrowth and what a set of waste packages does
    # within itself are drawn as no line.
    lined = filter(r -> r.line !== nothing, fr.routes)
    rates = [zeros(T) for _ in lined]
    if !isempty(lined)
        for k in 1:T
            row = results.y[k]
            X = evaluate_algebraic!(sys, results.t[k], row)
            for (j, r) in enumerate(lined)
                v = r.by_donor ? X[r.slot+1] * (r.donor >= 0 ? row[r.donor+1] : 0.0) : X[r.slot+1]
                rates[j][k] = isfinite(v) ? v : NaN
            end
        end
    end
    carried = Pair{String,Vector{Float64}}[]
    carried_at = Dict{String,Int}()
    for (j, r) in enumerate(lined)
        at = get(carried_at, r.line, 0)
        if at == 0
            push!(carried, r.line => rates[j])
            carried_at[r.line] = length(carried)
        else
            carried[at].second .+= rates[j]
        end
    end
    filter!(c -> _flows_moves(c.second), carried)
    # What the family's places are counted in: "" none, nothing more than one.
    material = chosen == UNINDEXED_FAMILY ? nothing : chosen
    units = material_units(sys)
    state_by_name = Dict{String,Entry}(s.name => s for s in b.states)
    unit = nothing
    mixed = false
    for p in fr.places
        e = get(state_by_name, p.block, nothing)
        u = e === nothing ? "" : _flows_unit_at(e, material, units)
        if unit === nothing
            unit = u
        elseif u != unit
            mixed = true
            break
        end
    end
    return (family=chosen, families=fr.families, unit=mixed ? nothing : something(unit, ""), held=held, carried=carried)
end

"""What a family is counted in (`familyUnit`): what its places are, "" where they have none, `nothing`
where they are counted in more than one."""
function _flows_family_unit(sys, b::Builder, chosen, places)
    material = chosen == UNINDEXED_FAMILY ? nothing : chosen
    units = material_units(sys)
    state_by_name = Dict{String,Entry}(s.name => s for s in b.states)
    unit = nothing
    for p in places
        e = get(state_by_name, p.block, nothing)
        u = e === nothing ? "" : _flows_unit_at(e, material, units)
        if unit === nothing
            unit = u
        elseif u != unit
            return nothing
        end
    end
    return something(unit, "")
end

"""
    flow_account(results; family=nothing) -> NamedTuple

Where the inventory goes (`flowAccount`): the account of one family over a run -- what each of its places
held at every output time, and what each route carried from the start to every output time, added up
between the output times by the trapezium rule; what no route accounts for is each place's change of
inventory less every route, a route of its own (`other`). `(family, families, unit, t, places, links)`,
a place `(key, label, block, series)` and a link `(kind, name, from, to, cum)`; `family` nothing, and
nothing else, for a run with no compartment.
"""
function flow_account(results::Results; family=nothing)
    sys = results.system
    b = sys.builder
    t = Float64.(results.t)
    T = length(t)
    y = results.y
    fr = _flows_family_routes(results, family)
    Place = NamedTuple{(:key, :label, :block, :series),Tuple{String,String,String,Vector{Float64}}}
    Link = NamedTuple{(:kind, :name, :from, :to, :cum),Tuple{String,String,String,String,Vector{Float64}}}
    fr.chosen === nothing && return (family=nothing, families=Tuple{String,Float64}[], unit=nothing, t=t, places=Place[],
                                      links=Link[], held=0)
    routes = fr.routes
    rates = [zeros(T) for _ in routes]
    needs_x = any(r -> r.kind in ("transfer", "in", "out"), routes)
    for k in 1:T
        row = y[k]
        X = needs_x ? evaluate_algebraic!(sys, t[k], row) : nothing
        for (j, r) in enumerate(routes)
            v = if r.slot >= 0
                r.by_donor ? X[r.slot+1] * (r.donor >= 0 ? row[r.donor+1] : 0.0) : X[r.slot+1]
            elseif r.kind == "decay"
                r.lam * row[r.state+1]
            else
                g = 0.0
                for (coef, at) in r.parents
                    g += coef * row[at+1]
                end
                g
            end
            rates[j][k] = isfinite(v) ? v : NaN
        end
    end
    # Added up between the output times, where both ends are numbers. A route that never
    # carried anything is no route of this account.
    links = Link[]
    for (j, r) in enumerate(routes)
        rate = rates[j]
        cum = zeros(T)
        total = 0.0
        for k in 2:T
            dt = t[k] - t[k-1]
            a, c = rate[k-1], rate[k]
            (dt > 0 && isfinite(a) && isfinite(c)) && (total += 0.5 * (a + c) * dt)
            cum[k] = total
        end
        any(v -> v != 0, cum) && push!(links, (kind=r.kind, name=r.name, from=r.from, to=r.to, cum=cum))
    end
    # What no route accounts for, place by place: its change of inventory less what the routes
    # brought and took.
    series = Dict{String,Vector{Float64}}(p.key => Float64[y[k][p.state+1] for k in 1:T] for p in fr.places)
    for p in fr.places
        s = series[p.key]
        other = Float64[s[k] - s[1] for k in 1:T]
        for l in links
            l.to == p.key && (other .-= l.cum)
            l.from == p.key && (other .+= l.cum)
        end
        biggest = 0.0
        for v in other
            biggest = max(biggest, abs(v))
        end
        biggest > 0 && push!(links, (kind="other", name="other", from=_FLOWS_OUTSIDE, to=p.key, cum=other))
    end
    # Nor is a place that never held anything and that no route touches.
    touched = Set{String}()
    for l in links
        push!(touched, l.from, l.to)
    end
    kept = filter(p -> p.key in touched || any(v -> v != 0, series[p.key]), fr.places)
    return (family=fr.chosen, families=fr.families,
            unit=_flows_family_unit(sys, b, fr.chosen, isempty(kept) ? fr.places : kept), t=t,
            places=Place[(key=p.key, label=p.key, block=p.block, series=series[p.key]) for p in kept], links=links)
end

"""
    scene_flows(results; shapes, nuclide=nothing) -> NamedTuple

What moves between a scene's shapes over a run (`sceneFlows`): `(nuclide, unit, arrows)`, each arrow
`(from, to, series, lines, others)` -- `from` and `to` shapes' ids, one of them `nothing` for what
leaves or enters the scene; `lines` the transfers and sources that carry something along it; `others`,
of one that leaves or enters the scene, what is at its far end. `shapes` as a scene gives them:
`[{"id", "series": [{"block", "index": {list => name}}]}]`; `nuclide` one, every one together
(`ALL_NUCLIDES`), or nothing for what is of no nuclide. An arrow that never carries anything is left
out. Refused past `FLOWS_MOST` numbers.
"""
function scene_flows(results::Results; shapes=Any[], nuclide=nothing)
    sys = results.system
    b = sys.builder
    space = b.space
    project = results.project
    T = length(results.t)
    units = material_units(sys)
    state_by_name = Dict{String,Entry}(s.name => s for s in b.states)

    # --- which shapes show each block, and at which of its indices ------------------------------
    shows = Dict{String,Vector{Tuple{Int,Vector{Pair{String,Any}}}}}()
    ids = Union{Nothing,String}[]
    for (i, shape) in enumerate(shapes isa AbstractVector ? shapes : Any[])
        push!(ids, shape isa AbstractDict ? _flows_text(get(shape, "id", nothing)) : nothing)
        series = shape isa AbstractDict ? get(shape, "series", nothing) : nothing
        series isa AbstractVector || continue
        for ref in series
            ref isa AbstractDict || continue
            block = get(ref, "block", nothing)
            (block isa AbstractString && !isempty(block)) || continue
            index = get(ref, "index", nothing)
            pairs = Pair{String,Any}[String(l) => v for (l, v) in (index isa AbstractDict ? index : Dict{String,Any}())]
            push!(get!(shows, String(block), Tuple{Int,Vector{Pair{String,Any}}}[]), (i, pairs))
        end
    end

    # An end of a move: the block it is of, where along each of its dimensions, its family and unit.
    function end_of(kind, name, qname, unit_own, block, dims, base, off)
        off < 0 && return nothing
        tuple = isempty(dims) ? String[] : String.(tuple_at(space, dims, off - base))
        m = _flows_nuclide_dim(b, dims)
        family = m > 0 ? tuple[m] : UNINDEXED_FAMILY
        unit = nothing
        if kind == "compartment" || kind == "waste_package"
            md = _material_dim(sys, dims)
            material = md === nothing ? nothing : (i = findfirst(==(md), dims); i === nothing || i > length(tuple) ? nothing : tuple[i])
            probe = Entry(kind=kind, block=block, unit=unit_own)
            unit = _flows_unit_at(probe, material, units)
        end
        return (block=(qname isa AbstractString && !isempty(qname)) ? String(qname) : String(name), dims=dims, tuple=tuple,
                family=family, unit=unit)
    end
    end_of_entry(entry, off) = entry === nothing ? nothing :
        end_of(entry.kind, entry.name, get(entry, :qname, nothing), get(entry, :unit, ""), entry.block, entry.dims, entry.base, off)

    # The shapes that show an end, by their place in the list: a shape shows its block's ends, and one
    # that names a sub-system by its path the ends of everything in it.
    function seen_by(e)
        out = Int[]
        e === nothing && return out
        function take(list)
            for (i, index) in list
                i in out && continue
                # As an app's result matches a series: each index named, along the dimension it names.
                shown = all(index) do (l, v)
                    d = findfirst(==(l), e.dims)
                    d !== nothing && v isa AbstractString && e.tuple[d] == v
                end
                shown && push!(out, i)
            end
        end
        haskey(shows, e.block) && take(shows[e.block])
        # The sub-systems the block is in, the nearest first.
        cut = findlast('.', e.block)
        while cut !== nothing && cut > 1
            within = e.block[1:prevind(e.block, cut)]
            haskey(shows, within) && take(shows[within])
            cut = findprev('.', e.block, prevind(e.block, cut))
        end
        return out
    end

    every = nuclide == ALL_NUCLIDES
    wanted_family = nuclide === nothing ? UNINDEXED_FAMILY : String(nuclide)
    wanted(e) = e !== nothing && (every || e.family == wanted_family)

    # --- booking each move to its arrows -------------------------------------------------------------
    arrows = Vector{Any}()
    arrow_at = Dict{Tuple{Union{Nothing,String},Union{Nothing,String}},Int}()
    function arrow_of(from, to)
        get!(arrow_at, (from, to)) do
            push!(arrows, (from=from, to=to, series=Float64[], lines=String[], others=String[]))
            length(arrows)
        end
    end
    moves = Vector{Any}()
    function book(src, tgt, slot, donor, by_donor, line, from, to)
        (wanted(src) || wanted(tgt)) || return
        fs, ts = seen_by(src), seen_by(tgt)
        into = Tuple{Int,Union{Nothing,String}}[]
        if !isempty(fs) && !isempty(ts)
            for a in fs, c in ts
                a != c && push!(into, (arrow_of(ids[a], ids[c]), nothing))
            end
        elseif !isempty(fs)
            for a in fs
                push!(into, (arrow_of(ids[a], nothing), to))
            end
        elseif !isempty(ts)
            for c in ts
                push!(into, (arrow_of(nothing, ids[c]), from))
            end
        end
        isempty(into) && return
        # `src?.unit ?? tgt?.unit`
        unit = src !== nothing && src.unit !== nothing ? src.unit : (tgt !== nothing ? tgt.unit : nothing)
        push!(moves, (slot=slot, donor=donor, by_donor=by_donor, into=into, line=line, unit=unit, carried=Ref(false)))
    end

    # --- the moves of the model ------------------------------------------------------------------------
    # Out of a set of waste packages, what moves leaves their exposed inventory.
    function entry_of(name)
        (name === nothing || isempty(name)) && return nothing
        w = get(b.waste_by_name, name, nothing)
        return w !== nothing ? w[:exposed] : get(state_by_name, name, nothing)
    end
    # The blocks whose release a transfer carries on: what no transfer carries has left the model.
    carried = Set{String}()
    for tr in project.blocks["transfers"]
        line = _flows_name(tr)
        alg = get(b.alg_by_name, line, nothing)
        alg === nothing && continue
        from_name, to_name = _flows_text(get(tr, "from", nothing)), _flows_text(get(tr, "to", nothing))
        (from_name !== nothing && !isempty(from_name)) && push!(carried, from_name)
        src, tgt = entry_of(from_name), entry_of(to_name)
        owner = String(tr["name"])
        find_src = _flows_locator(space, alg.dims, src, owner)
        find_tgt = _flows_locator(space, alg.dims, tgt, owner)
        by_donor = js_truthy(get(tr, "multiply_by_donor", nothing)) && src !== nothing
        for off in 0:alg.width-1
            pos = _flows_positions(space, alg.dims, off)
            d = find_src.ok ? _flows_at(find_src, pos) : -1
            r = find_tgt.ok ? _flows_at(find_tgt, pos) : -1
            from = end_of_entry(src, d)
            to = end_of_entry(tgt, r)
            book(from, to, alg.base + off, d, by_donor, line,
                 from !== nothing ? from.block : (from_name !== nothing ? from_name : _FLOWS_OUTSIDE),
                 to !== nothing ? to.block : (to_name !== nothing ? to_name : _FLOWS_OUTSIDE))
        end
    end
    # A source delivers into a compartment, or into a far-field path.
    for s in project.blocks["inflows"]
        line = _flows_name(s)
        alg = get(b.alg_by_name, line, nothing)
        tgt = entry_of(_flows_text(get(s, "to", nothing)))
        (alg === nothing || tgt === nothing) && continue
        find_tgt = _flows_locator(space, alg.dims, tgt, String(s["name"]))
        find_tgt.ok || continue
        for off in 0:alg.width-1
            r = _flows_at(find_tgt, _flows_positions(space, alg.dims, off))
            to = end_of_entry(tgt, r)
            book(nothing, to, alg.base + off, -1, false, line, line, to !== nothing ? to.block : _FLOWS_OUTSIDE)
        end
    end
    # A release no transfer carries on leaves the model: a set of waste packages', and a far-field path's.
    for W in b.waste_layout
        q = String(W[:q])
        q in carried && continue
        exposed = get(W, :exposed, nothing)
        release = get(W, :release_slot, nothing)
        (exposed === nothing || release === nothing) && continue
        for off in 0:W.width-1
            book(end_of_entry(exposed, exposed.base + off), nothing, release.base + off, -1, false, q, q, _FLOWS_OUTSIDE)
        end
    end
    for p in b.farf_layout
        rel = get(p, :alg_release, nothing)
        (p.name in carried || rel === nothing) && continue
        for off in 0:rel.width-1
            book(end_of("farfield", p.name, nothing, "", nothing, rel.dims, 0, off), nothing, rel.base + off, -1, false,
                 p.name, p.name, _FLOWS_OUTSIDE)
        end
    end

    if length(arrows) * T > FLOWS_MOST
        commas(n) = replace(string(n), r"(?<=\d)(?=(\d{3})+$)" => ",")
        throw(ErrorException("What moves between the shapes is $(commas(length(arrows))) arrows at $(commas(T)) output " *
                             "times, which is more than can be drawn: report the run at fewer times."))
    end
    for (j, a) in enumerate(arrows)
        arrows[j] = (from=a.from, to=a.to, series=zeros(T), lines=String[], others=String[])
    end

    # --- worked out at every output time -----------------------------------------------------------------
    if !isempty(moves)
        for k in 1:T
            row = results.y[k]
            X = evaluate_algebraic!(sys, results.t[k], row)
            for mv in moves
                v = mv.by_donor ? X[mv.slot+1] * (mv.donor >= 0 ? row[mv.donor+1] : 0.0) : X[mv.slot+1]
                said = isfinite(v) ? v : NaN
                said == 0.0 || (mv.carried[] = true)
                for (arrow, _) in mv.into
                    arrows[arrow].series[k] += said
                end
            end
        end
    end
    unit_list = String[]
    for mv in moves
        mv.carried[] || continue
        (mv.unit !== nothing && !(mv.unit in unit_list)) && push!(unit_list, mv.unit)
        for (arrow, other) in mv.into
            a = arrows[arrow]
            mv.line in a.lines || push!(a.lines, mv.line)
            (other !== nothing && !(other in a.others)) && push!(a.others, other)
        end
    end
    unit = length(unit_list) > 1 ? nothing : (isempty(unit_list) ? "" : unit_list[1])
    return (nuclide=nuclide, unit=unit, arrows=[a for a in arrows if _flows_moves(a.series)])
end

"""
An answer as the engines send it to the page: the header's length (four bytes, little-endian), the
header as JSON, zeros to the next multiple of eight bytes, and then every series of it, one after
another, as little-endian doubles (the C++ engine's `holdings_answer`, `scene_flows_answer`).
"""
function _flows_answer(header, series)
    text = Vector{UInt8}(json_text(header; indent=0))
    out = UInt8[]
    append!(out, reinterpret(UInt8, [htol(UInt32(length(text)))]))
    append!(out, text)
    while length(out) % 8 != 0
        push!(out, 0x00)
    end
    for s in series
        append!(out, reinterpret(UInt8, htol.(Float64.(s))))
    end
    return out
end

function holdings_answer(h, times::Integer)
    header = OrderedDict{String,Any}("family" => h.family,
                                     "families" => Any[OrderedDict{String,Any}("name" => n, "start" => s) for (n, s) in h.families],
                                     "unit" => h.unit, "held" => String[p.first for p in h.held],
                                     "carried" => String[p.first for p in h.carried], "times" => Int(times))
    return _flows_answer(header, [[p.second for p in h.held]; [p.second for p in h.carried]])
end

"""*Where it goes* as the engines send it to the page (`account_answer`): a header -- the family, the
families with what each held at the start, the unit, the places and the routes by name -- and then the
output times, each place's series and each route's total, every one as long as the times."""
function account_answer(a)
    header = OrderedDict{String,Any}("family" => a.family,
                                     "families" => Any[OrderedDict{String,Any}("name" => n, "start" => s) for (n, s) in a.families])
    a.family === nothing || (header["unit"] = a.unit)
    header["places"] = Any[OrderedDict{String,Any}("key" => p.key, "label" => p.label, "block" => p.block) for p in a.places]
    header["links"] = Any[OrderedDict{String,Any}("kind" => l.kind, "name" => l.name, "from" => l.from, "to" => l.to)
                          for l in a.links]
    header["times"] = length(a.t)
    return _flows_answer(header, [[a.t]; [p.series for p in a.places]; [l.cum for l in a.links]])
end

function scene_flows_answer(f, times::Integer)
    header = OrderedDict{String,Any}("nuclide" => f.nuclide, "unit" => f.unit,
                                     "arrows" => Any[OrderedDict{String,Any}("from" => a.from, "to" => a.to, "lines" => a.lines,
                                                                             "others" => a.others) for a in f.arrows],
                                     "times" => Int(times))
    return _flows_answer(header, [a.series for a in f.arrows])
end
