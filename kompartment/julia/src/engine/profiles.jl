# A chain read by place: what each compartment of a transport, or each cell of a far-field path, holds of
# one nuclide at every output time of a run -- the application's `chainProfile` (src/sim/profiles.js),
# number for number, as the Python package's engine/profiles.py reads it. An engine that holds a run for
# its page answers this itself, so that a run of an assessment's size is not sent over for a picture.
#
#     p = chain_profile(results; chain="Rock", nuclide="U-234")    # a far-field path, cell by cell
#     p = chain_profile(results; chain="Col.Top", nuclide="*")     # a transport, by its Begin
#
# A run lists a chain by its ends; the compartments between a transport's Begin and End, and a path's
# cells, are among its states, and this reads them out of it, added up over everything else the chain is
# indexed by -- a path indexed by the landscape objects as well is that many paths side by side, with no
# one depth. One nuclide at a time, or all of them added up. Nothing is solved again.

"""The most numbers one reading hands over (`PROFILE_MOST`): a quarter of a gigabyte of them."""
const PROFILE_MOST = 32e6

"""A chain that cannot be read by place, with why: said on the part that asked (`ProfileError`)."""
struct ProfileError <: Exception
    message::String
end
Base.showerror(io::IO, e::ProfileError) = print(io, e.message)

_profile_commas(n) = replace(string(n), r"(?<=\d)(?=(\d{3})+$)" => ",")

"""
Which transport a name stands for (`transportOf`): the sub-system itself, or its Begin or its End -- a
part names the chain by a block, so that a rename or a move carries it along. `nothing` for a name that is
none of them.
"""
function _profile_transport_of(project::Project, chain::String)
    paths = transport_paths(project)
    chain in paths && return chain
    blocks = get(project.blocks, "compartments", JDict[])
    i = findfirst(c -> _flows_name(c) == chain, blocks)
    if i === nothing
        # A Begin or an End that is switched off is not among the project's blocks, and its transport is
        # off with it: the chain is then the sub-system the name stands in, which the reader says is off.
        dot = findlast('.', chain)
        parent = dot === nothing ? "" : chain[1:prevind(chain, dot)]
        (chain in project.disabled && parent in paths) || return nothing
        roles = Any[transport_role(c) for c in blocks if system_of(c) == parent]
        return ("begin" in roles && "end" in roles) ? nothing : parent
    end
    role = transport_role(blocks[i])
    (role == "begin" || role == "end") || return nothing
    path = system_of(blocks[i])
    return path in paths ? path : nothing
end

"""Which nuclides a reading is of (`chosen`): the one asked for where the chain has it, else its first; all
of them for `ALL_NUCLIDES`. `picked` their positions from 0, `nothing` for a chain not by nuclide."""
function _profile_chosen(names::Vector{String}, asked)
    isempty(names) && return (nuclide=nothing, picked=nothing)
    asked == ALL_NUCLIDES && length(names) > 1 && return (nuclide=ALL_NUCLIDES, picked=collect(0:length(names)-1))
    at = max(0, something(findfirst(==(asked), names), 0) - 1)
    return (nuclide=names[at+1], picked=[at])
end

"""Refuses a reading too large to hand over (`sized`)."""
function _profile_sized(chain::String, times::Int, cells::Int)
    times * cells > PROFILE_MOST && throw(ProfileError("'$(chain)' is $(_profile_commas(cells)) places at " *
                                                       "$(_profile_commas(times)) output times, which is more than " *
                                                       "can be drawn: report the run at fewer times."))
    return nothing
end

"""Adds the states up into the reading (`gather`): `sources[c]` the states (from 0) place `c` holds, added
in order onto nothing, at every output time -- `values[k * cells + c]`, from 0."""
function _profile_gather(y, times::Int, sources::Vector{Vector{Int}})
    cells = length(sources)
    values = Vector{Float64}(undef, times * cells)
    for k in 1:times
        row = y[k]
        at = (k - 1) * cells
        for c in 1:cells
            s = 0.0
            for j in sources[c]
                s += row[j+1]
            end
            values[at+c] = s
        end
    end
    return values
end

"""
The rock combination `o` (from 1) of a path is laid out over, as a run that starts from `X` has it
(`geometryAt`): each matrix layer's thickness, and the flow-wetted surface per volume of water. Laid out
here, as `_lay_out!` lays the matched layers out, and kept by nothing: the path's own are as they were.
"""
function _profile_geometry(F::FarfPath, X::Vector{Float64}, o::Int)
    nnuc = F.nnuc
    first_slot = (o - 1) * nnuc + 1
    s = _read_setting!(F, X, first_slot)
    aw = _wetted_surface(F.surface, s)
    pen_dep, first, tw, pe = s.pen_dep, s.pen_dep_0, s.tw, s.pe
    d = zeros(F.nm)
    if F.matched
        for m in 0:nnuc-1
            n = _read_setting!(F, X, first_slot + m)
            rock = rock_setting_problem(n)
            rock === nothing || throw(FarfError(rock))
        end
        scales = function ()
            L = Inf
            for m in 0:nnuc-1
                n = _read_setting!(F, X, first_slot + m)
                v = penetration_scale(n.de_m, n.eps_m + n.rho_m * n.kd_m, F.lam[m+1], 1 + n.kd_f * aw, aw, tw, pe)
                v < L && (L = v)
            end
            return L
        end
        matched_grid!(d, zeros(F.nm), pen_dep, F.nm, first, scales)
    else
        layer_depths!(d, pen_dep, F.nm, aw, first)
    end
    return (d=d, aw=aw)
end

"""A far-field path, cell by cell (`pathProfile`)."""
function _profile_path(results::Results, entry::Entry, asked)
    sys = results.system
    b = sys.builder
    space = b.space
    y = results.y
    T = length(results.t)
    f = entry[:farf]
    f.laplace && throw(ProfileError("'$(entry.name)' is worked out semi-analytically and has no cells to show: " *
                                    "a path worked out on cells has."))
    g = f.structure
    names = f.list_name === nothing ? String[] : String[string(x) for x in index_names(space, f.list_name)]
    ch = _profile_chosen(names, asked)
    along = g.n_f + g.n_b
    layers = g.n_m
    _profile_sized(entry.name, T, along * (layers + 1))
    ms = ch.picked === nothing ? [0] : ch.picked
    sources = Vector{Vector{Int}}(undef, along * (layers + 1))
    for k in 0:along-1, j in 0:layers
        cell = cell_index(k, j, layers)
        from = Int[]
        for o in 0:f.other_width-1
            base = entry.base + o * f.ncells * f.nnuc + cell * f.nnuc
            for m in ms
                push!(from, base + m)
            end
        end
        sources[k*(layers+1)+j+1] = from
    end
    # The rock the cells are of, where the path is one path: the water's own depth in front of the first
    # layer, then each layer's, as the run starts with them.
    depth = nothing
    if f.other_width == 1 && T > 0
        try
            X = evaluate_algebraic!(sys, results.t[1], y[1])
            F = sys.data.FARF[entry[:farf_index]+1]
            if F isa FarfPath
                geo = _profile_geometry(F, X, 1)
                if length(geo.d) == layers && geo.aw > 0 && isfinite(geo.aw)
                    depth = Vector{Float64}(undef, layers + 1)
                    depth[1] = 1 / geo.aw
                    depth[2:end] .= geo.d
                end
            end
        catch
            # A path whose layers cannot be laid out again is drawn by their numbers.
            depth = nothing
        end
    end
    u = get(entry.block, "unit", nothing)
    unit = replace(u === nothing ? "" : string(u), r"/[^/]*\z" => "")
    isempty(unit) && (unit = "Bq")
    return (chain=entry.name, kind="farfield", nuclide=ch.nuclide, nuclides=names, unit=unit, along=along,
            # The cells past the release point stand for rock downstream of it.
            release=g.downstream ? g.n_f : along, layers=layers, depth=depth, names=nothing, times=T,
            values=_profile_gather(y, T, sources))
end

"""A transport, compartment by compartment (`transportProfile`)."""
function _profile_transport(results::Results, path::String, asked)
    sys = results.system
    b = sys.builder
    space = b.space
    T = length(results.t)
    elements = get(b.project.transport_elements, path, String[])
    isempty(elements) && throw(ProfileError("'$(path)' is switched off, or is no chain in this run: it has no " *
                                            "compartments to show."))
    by_name = Dict{String,Entry}()
    for s in b.states
        s.kind == "compartment" && (by_name[s.name] = s)
    end
    states = Union{Nothing,Entry}[get(by_name, q, nothing) for q in elements]
    any(s -> s === nothing, states) && throw(ProfileError("'$(path)' is not in this run as the chain it is now: " *
                                                          "run the model again."))
    first = states[1]
    m = _flows_nuclide_dim(b, first.dims)
    names = m > 0 ? String[string(x) for x in index_names(space, first.dims[m])] : String[]
    ch = _profile_chosen(names, asked)
    _profile_sized(path, T, length(states))
    wanted = ch.picked === nothing ? nothing : Set{Int}(ch.picked)
    sources = Vector{Vector{Int}}(undef, length(states))
    for (i, s) in enumerate(states)
        from = Int[]
        for off in 0:s.width-1
            wanted !== nothing && !(_flows_positions(space, s.dims, off)[m] in wanted) && continue
            push!(from, s.base + off)
        end
        sources[i] = from
    end
    # What the run's own series of Begin are in, at the nuclides read (`chainUnit`): none where the
    # nuclides added up are in more than one.
    units = material_units(sys)
    materials = ch.picked === nothing ? Any[nothing] : Any[names[i+1] for i in ch.picked]
    seen = String[]
    for material in materials
        u = _flows_unit_at(first, material, units)
        u in seen || push!(seen, u)
    end
    return (chain=path, kind="transport", nuclide=ch.nuclide, nuclides=names,
            unit=length(seen) > 1 ? nothing : (isempty(seen) ? "" : seen[1]),
            along=length(states), release=length(states), layers=0, depth=nothing,
            names=String[q[nextind(q, something(findlast('.', q), 0)):end] for q in elements], times=T,
            values=_profile_gather(results.y, T, sources))
end

"""
    chain_profile(results; chain, nuclide=nothing)

A chain of a run, read by place (`chainProfile`): a far-field path by its qualified name, or a transport
by its sub-system or by its Begin or its End; `nuclide` the chain's first where it has none of that name,
and `ALL_NUCLIDES` for all of them added up. `(chain, kind, nuclide, nuclides, unit, along, release,
layers, depth, names, times, values)`: `kind` "farfield" or "transport"; `along` the places along the
chain, of which the first `release` are this side of the point its release is measured at; `layers` the
matrix layers behind each, none for a transport; `depth` the thickness in metres of what each row holds --
the water in the fracture, then each layer -- or `nothing` where the layers are of no one depth; `names` a
transport's compartments, `nothing` for a path; `values` what each cell holds, `values[(k * along + place)
* (layers + 1) + row + 1]`. Throws `ProfileError` for a name that is no chain of the run, and for a chain
with nothing to read by place, in the application's words.
"""
function chain_profile(results::Results; chain=nothing, nuclide=nothing)
    name = chain === nothing ? "" : string(chain)
    b = results.system.builder
    i = findfirst(s -> s.kind == "farfield" && s.name == name, b.states)
    i === nothing || return _profile_path(results, b.states[i], nuclide)
    path = _profile_transport_of(results.project, name)
    path === nothing || return _profile_transport(results, path, nuclide)
    throw(ProfileError(isempty(name) ? "No chain is named." : "'$(name)' is no far-field path and no transport of this run."))
end

"""A reading as the engines send it to the page (`profile_answer`): the header's length, the header as JSON,
zeros to the next multiple of eight bytes, then the depths where there are any (`depth` in the header is
how many) and every value, as little-endian doubles."""
function profile_answer(p)
    header = OrderedDict{String,Any}("chain" => p.chain, "kind" => p.kind, "nuclide" => p.nuclide,
                                     "nuclides" => p.nuclides, "unit" => p.unit, "along" => p.along,
                                     "release" => p.release, "layers" => p.layers,
                                     "depth" => p.depth === nothing ? nothing : length(p.depth))
    p.names === nothing || (header["names"] = p.names)
    header["times"] = p.times
    return _flows_answer(header, p.depth === nothing ? [p.values] : [p.depth, p.values])
end
