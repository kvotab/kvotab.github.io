# The rules of Kompartment's index lists (src/domain/indexlists.js).
#
# Every block is indexed by an ordered list of index lists -- its dimensions
# -- and holds one value per combination of their indices. A list is a root,
# a sub-set of another list (`sub_set_of`), or a mapping onto another
# (`mapping: {to, pairs}`). Two lists are built in: the material catalogue
# (`for_contaminants`, `Contaminants`) and the radionuclides (`for_nuclides`,
# `Radionuclides`), a sub-set of it. Three are derived from the model and
# never written to the file: `Elements`, `Compartments` and `Transfers`.

const MATERIAL_LIST = "Contaminants"
const NUCLIDE_LIST = "Radionuclides"
const ELEMENT_LIST = "Elements"
const COMPARTMENT_LIST = "Compartments"
const TRANSFER_LIST = "Transfers"

"""What the built-in lists used to be called, for files written then."""
const WAS = Dict(NUCLIDE_LIST => "Nuclide", ELEMENT_LIST => "Element", MATERIAL_LIST => "Materials")

"""The kinds of block that may be indexed by `Compartments` or `Transfers`."""
const AUTO_DIM_KINDS = Set(["expression", "parameter", "lookup", "block_reduction", "index_reduction"])

"""The words that stand for a transfer's own two ends inside its equations."""
const SOURCE_INDEX = "_source_"
const TARGET_INDEX = "_target_"

"""An index's name, whether it is written as a text or an object; `nothing` for what is neither."""
index_name(index) = index isa AbstractString ? String(index) : jget(index, "name")

find_list(lists, name) = (lists === nothing ? nothing :
                          findfirst_value(l -> l isa AbstractDict && get(l, "name", nothing) == name, lists))

"""The first element of `xs` for which `pred` holds, or `nothing`."""
function findfirst_value(pred, xs)
    for x in xs
        pred(x) && return x
    end
    return nothing
end

"""How a list reaches its root: `(root, mapped, above)`; `above` is the chain
of lists above it, nearest first, each `(name, mapped)`."""
function lineage(lists, name)
    at = name
    mapped = false
    above = Tuple{Any,Bool}[]
    seen = Set{Any}()
    while js_truthy(at) && !(at in seen)
        push!(seen, at)
        lst = find_list(lists, at)
        m = jget(lst, "mapping")
        mto = js_truthy(m) ? (m isa AbstractDict ? get(m, "to", nothing) : m) : nothing
        nxt = js_truthy(mto) ? mto : jget(lst, "sub_set_of")
        js_truthy(nxt) || break
        js_truthy(mto) && (mapped = true)
        push!(above, (nxt, js_truthy(mto)))
        at = nxt
    end
    return (root=js_truthy(at) ? at : name, mapped=mapped, above=above)
end

root_of(lists, name) = lineage(lists, name).root

"""
The list whose indices are a model's scenarios, by name: the one that says so, or, where that is itself a sub-set
or a grouping of another, the one it comes from (`scenarioRoot`). `nothing` where none says so.
"""
function scenario_root(lists)
    flagged = Any[jget(l, "name") for l in something(lists, ()) if js_truthy(jget(l, "for_scenarios"))]
    isempty(flagged) && return nothing
    return root_of(lists, flagged[something(findfirst(n -> root_of(lists, n) == n, flagged), 1)])
end

"""
The one of a model's scenarios that is called `name`, by the text of it: a file may have a number for an index's name --
the year a scenario is of -- and what is asked of a run by its name is text (`scenarioCalled`). `nothing` where none is
called so.
"""
function scenario_called(names, name)
    at = name === nothing ? nothing : findfirst(n -> js_text(n) == js_text(name), names)
    return at === nothing ? nothing : names[at]
end

"""The list a run takes its scenarios from (`scenarioList`), `nothing` where the model has none."""
function scenario_list(lists)
    root = scenario_root(lists)
    return root === nothing ? nothing : find_list(lists, root)
end

"""
Which of a model's lists are its scenarios, as a function of a list's name: that one and every list that comes
from it, by sub-set or by grouping, which are one dimension to a run (`scenarioLists`).
"""
function scenario_lists(lists)
    root = scenario_root(lists)
    return name -> root !== nothing && root_of(lists, name) == root
end

"""Whether a block of `kind` may be indexed by `lst`."""
function list_applies(lst, kind)
    lst === nothing && return false
    js_truthy(jget(lst, "auto")) || return true
    return kind in AUTO_DIM_KINDS
end

function list_applies_why(lst, kind)
    list_applies(lst, kind) && return ""
    lst === nothing && return "That index list is not in this model."
    one = jget(lst, "auto") == "compartments" ? "compartment" : "transfer"
    own = kind == one ? "A $one is one of them already: that is what lets a value indexed by " *
                        "'$(lst["name"])' be read inside a $one with no index at all. " : ""
    return "'$(lst["name"])' has one index per $one, and a $(replace(kind, '_' => ' ')) cannot be indexed by " *
           "them. $(own)Only an expression, a parameter, a lookup table, an aggregate or an index operation can."
end

"""The first pair of dimensions that are one dimension twice, or `nothing`."""
function clashing_dimensions(lists, dims)
    seen = [(name=d, lineage(lists, d)...) for d in something(dims, String[])]
    auto_of(n) = (l = find_list(lists, n); l === nothing ? nothing : get(l, "auto", nothing))
    for i in 1:length(seen), j in i+1:length(seen)
        a, b = seen[i], seen[j]
        a.name == b.name && continue
        if a.root == b.root
            b_above_a = findfirst_value(x -> x[1] == b.name, a.above)
            a_above_b = findfirst_value(x -> x[1] == a.name, b.above)
            link = b_above_a !== nothing ? b_above_a : a_above_b
            how = link === nothing ? "siblings" : (link[2] ? "grouping" : "sub_set")
            below = b_above_a !== nothing ? a.name : (a_above_b !== nothing ? b.name : nothing)
            above = below == a.name ? b.name : (below == b.name ? a.name : nothing)
            return (a=a.name, b=b.name, root=a.root, how=how, below=below, above=above)
        end
        ra, rb = auto_of(a.root), auto_of(b.root)
        if js_truthy(ra) && js_truthy(rb) && ra != rb
            return (a=a.name, b=b.name, root=nothing, how="blocks", below=nothing, above=nothing)
        end
    end
    return nothing
end

function clashing_dimensions_why(clash)
    clash === nothing && return ""
    a, b, root, how = clash.a, clash.b, clash.root, clash.how
    how == "blocks" && return "'$a' has one index per compartment and '$b' one per transfer, and a block cannot " *
                              "be indexed by both: a value per compartment per transfer is not a quantity the " *
                              "model has. Pick one."
    how == "siblings" && return "'$a' and '$b' are both taken from '$root', so a block indexed by both would be " *
                                "indexed by the same dimension twice. Pick one."
    below, above = clash.below, clash.above
    how == "grouping" && return "'$below' is a grouping of '$above', so a block indexed by both would be indexed " *
                                "by the same dimension twice, at two different granularities. Pick one."
    return "'$below' is a sub-set of '$above', so a block indexed by both would be indexed by the same dimension " *
           "twice -- once over all of it and once over part of it. Pick one: the longer list, or the shorter."
end

"""The dimensions a flux varies along: the scenarios are not one."""
function _plain(lists, dims)
    takes_turns = scenario_lists(lists)
    return Any[d for d in something(dims, ()) if !takes_turns(d)]
end

"""
    shared_dims(lists, source, target) -> Union{Nothing,NamedTuple}

What a transfer between two blocks is indexed by: the indices both ends have.
`source`/`target` are the two ends' dimensions, `nothing` for the model
boundary.
"""
function shared_dims(lists, source, target)
    source === nothing && target === nothing && return nothing
    if source === nothing || target === nothing
        return (dims=_plain(lists, source === nothing ? target : source), shared=Any[])
    end
    a, b = _plain(lists, source), _plain(lists, target)
    length(a) == length(b) || return nothing
    isempty(a) && return (dims=Any[], shared=Any[])
    rest = copy(b)
    matched = Any[]
    for s in a
        k = findfirst(t -> root_of(lists, t) == root_of(lists, s), rest)
        push!(matched, k === nothing ? nothing : popat!(rest, k))
    end
    dims = Any[]
    shared = Any[]
    for (s, t) in zip(a, matched)
        t === nothing && return nothing
        if s == t
            push!(dims, s)
            continue
        end
        ls, lt = find_list(lists, s), find_list(lists, t)
        narrower = jget(ls, "sub_set_of") == t ? s : (jget(lt, "sub_set_of") == s ? t : nothing)
        narrower === nothing && return nothing
        push!(dims, narrower)
        push!(shared, (from=s, to=t, dims=narrower))
    end
    return (dims=dims, shared=shared)
end

"""
    ListKin(lists)

How a model's lists stand to each other, for a caller that asks it of many
blocks: each question is worked out once (`listKin`).

A sub-set's indices are those of the list it is taken from, so an index is
the same thing whichever of a *family* of lists it is looked at in: a list
and every sub-set of it. A grouping of a list is not of its family -- its
indices stand for several of the list's.
"""
struct ListKin
    lists::Any
    by_name::Dict{Any,Any}
    indices::Dict{Any,Set{Any}}
    roots::Dict{Any,Any}
    asked::Dict{Tuple{Any,Any},Bool}
    takes_turns::Any
end

function ListKin(lists)
    by_name = Dict{Any,Any}(l["name"] => l for l in something(lists, ()) if l isa AbstractDict && haskey(l, "name"))
    return ListKin(lists, by_name, Dict{Any,Set{Any}}(), Dict{Any,Any}(), Dict{Tuple{Any,Any},Bool}(),
                   scenario_lists(lists))
end

_kin_holds(kin::ListKin, name) = get!(kin.indices, name) do
    Set{Any}(index_name(i) for i in something(jget(get(kin.by_name, name, nothing), "indices"), ()))
end

function _kin_taken_from(kin::ListKin, name)
    whole = jget(get(kin.by_name, name, nothing), "sub_set_of")
    return js_truthy(whole) ? whole : nothing
end

"""The list that a list and all its sub-sets are of."""
_kin_family(kin::ListKin, name) = something(_kin_taken_from(kin, name), name)

"""The list it all comes from, through groupings too: two of one root are one dimension."""
_kin_root(kin::ListKin, name) = get!(() -> root_of(kin.lists, name), kin.roots, name)

"""Whether a list has an index of that name."""
_kin_has(kin::ListKin, name, index) = index in _kin_holds(kin, name)

"""Whether a list is one that takes turns: one of its indices is live at a time."""
_kin_scenarios(kin::ListKin, name) = kin.takes_turns(name)

"""Whether a list was made as a part of another, whatever it holds by now."""
_kin_part_of(kin::ListKin, name, whole) = _kin_taken_from(kin, name) == whole

"""
Whether a list is another, or a part of it.

By the indices, and not only by what a list is said to be a sub-set of: the
radionuclides are themselves a sub-set, of the materials, and so is a model's
own selection of radionuclides, which is no less a part of them for that.
"""
function _kin_within(kin::ListKin, name, whole)
    taken_from = _kin_taken_from(kin, name)
    (name == whole || taken_from == whole) && return true
    (taken_from === nothing || _kin_family(kin, name) != _kin_family(kin, whole)) && return false
    return get!(kin.asked, (name, whole)) do
        own = _kin_holds(kin, name)
        !isempty(own) && issubset(own, _kin_holds(kin, whole))
    end
end

"""
Every dimension any of several blocks has, each of them once: where one has a
list and another a part of it, the part, whose indices both have (`unitedDims`).
What a connection whose ends do not correspond is indexed by, and an aggregate
of blocks of different shapes: what it takes to reach all of them.
"""
function united_dims(each, kin::ListKin)
    out = Any[]
    for dims in each, d in dims
        any(o -> _kin_within(kin, o, d), out) && continue
        at = findfirst(o -> _kin_within(kin, d, o), out)
        at === nothing ? push!(out, d) : (out[at] = d)
    end
    return out
end

"""The scenario list and every sub-set or mapping of it, by name."""
scenario_dims(lists) = filter!(scenario_lists(lists), Any[l["name"] for l in something(lists, ())])

"""The flux's dimensions one of its ends cannot follow."""
function summed_dims(lists, flux_dims, end_dims)
    roots = Set(root_of(lists, d) for d in _plain(lists, end_dims))
    return [d for d in _plain(lists, flux_dims) if !(root_of(lists, d) in roots)]
end

"""Whether the nuclides decay along a dimension."""
function is_decay_dim(lists, name, material)
    (js_truthy(name) && js_truthy(material)) || return false
    lst = find_list(lists, name)
    (lst === nothing || js_truthy(get(lst, "mapping", nothing))) && return false
    return root_of(lists, name) == root_of(lists, material)
end

# --- reading a file -------------------------------------------------------------

_copy_with(d::AbstractDict, pairs::Pair...) = (out = JDict(d); for (k, v) in pairs; out[k] = v; end; out)

"""Renames the built-in lists in a file written under their old names."""
function rename_built_in_lists(raw)
    raw isa AbstractDict || return raw
    lists = get(raw, "index_lists", nothing) isa AbstractVector ? raw["index_lists"] : Any[]
    taken = Set(get(l, "name", nothing) for l in lists if l isa AbstractDict)
    function flagged(l)
        l isa AbstractDict || return false
        for k in ("for_contaminants", "for_materials", "forMaterials")
            get(l, k, nothing) !== nothing && return js_truthy(l[k])
        end
        return false
    end
    material = findfirst_value(flagged, lists)
    mapping = Dict{String,String}()
    rename(to) = (was = get(WAS, to, nothing); (was === nothing || to in taken) || (mapping[was] = to))
    if material !== nothing ? get(material, "name", nothing) == WAS[NUCLIDE_LIST] : js_truthy(get(raw, "nuclides", nothing))
        rename(NUCLIDE_LIST)
    end
    element = findfirst_value(lists) do l
        l isa AbstractDict && get(l, "name", nothing) == WAS[ELEMENT_LIST] &&
            (js_truthy(get(l, "for_elements", nothing)) ||
             (get(l, "mapping", nothing) isa AbstractDict && js_truthy(get(l["mapping"], "to", nothing)) &&
              material !== nothing && l["mapping"]["to"] == get(material, "name", nothing)))
    end
    element !== nothing && rename(ELEMENT_LIST)
    material !== nothing && get(material, "name", nothing) == WAS[MATERIAL_LIST] && rename(MATERIAL_LIST)
    isempty(mapping) && return raw
    to(name) = name isa AbstractString ? get(mapping, name, name) : name
    out = JDict(raw)
    if !isempty(lists)
        new_lists = Any[]
        for l in lists
            if !(l isa AbstractDict)
                push!(new_lists, l)
                continue
            end
            n = JDict(l)
            haskey(l, "name") && (n["name"] = to(l["name"]))
            js_truthy(get(l, "sub_set_of", nothing)) && (n["sub_set_of"] = to(l["sub_set_of"]))
            if get(l, "mapping", nothing) isa AbstractDict && js_truthy(get(l["mapping"], "to", nothing))
                n["mapping"] = _copy_with(l["mapping"], "to" => to(l["mapping"]["to"]))
            end
            push!(new_lists, n)
        end
        out["index_lists"] = new_lists
    end
    for (key, value) in raw
        (key == "index_lists" || !(value isa AbstractVector)) && continue
        changed = false
        blocks = Any[]
        for b in value
            if !(b isa AbstractDict)
                push!(blocks, b)
                continue
            end
            dims = get(b, "index_lists", nothing) isa AbstractVector ? b["index_lists"] : nothing
            needs_dims = dims !== nothing && !isempty(dims) && any(d -> haskey(mapping, d), dims)
            entries = get(b, "entries", nothing) isa AbstractVector ? b["entries"] : nothing
            needs_entries = entries !== nothing && !isempty(entries) &&
                            any(e -> e isa AbstractDict && get(e, "index", nothing) isa AbstractDict &&
                                         any(d -> haskey(mapping, d), keys(e["index"])), entries)
            if !needs_dims && !needs_entries
                push!(blocks, b)
                continue
            end
            changed = true
            nb = JDict(b)
            needs_dims && (nb["index_lists"] = Any[to(d) for d in dims])
            if needs_entries
                nb["entries"] = Any[(e isa AbstractDict && get(e, "index", nothing) isa AbstractDict) ?
                                    _copy_with(e, "index" => JDict(to(d) => i for (d, i) in e["index"])) : e
                                    for e in entries]
            end
            push!(blocks, nb)
        end
        changed && (out[key] = blocks)
    end
    return out
end

function _free_name(taken, want)
    used = Set(taken)
    name = want
    n = 2
    while name in used
        name = "$want$n"
        n += 1
    end
    return name
end

"""Tells the two material roles apart in a file that has them as one list."""
function split_material_roles(raw)
    raw isa AbstractDict || return raw
    lists = get(raw, "index_lists", nothing) isa AbstractVector ? raw["index_lists"] : Any[]
    (isempty(lists) || any(l -> l isa AbstractDict && js_truthy(get(l, "for_nuclides", nothing)), lists)) && return raw
    flagged = findfirst_value(l -> l isa AbstractDict && js_truthy(get(l, "for_contaminants", nothing)), lists)
    flagged === nothing && return raw
    function as_nuclides(l)
        n = _copy_with(l, "for_nuclides" => true)
        delete!(n, "for_contaminants")
        return n
    end
    parent = js_truthy(get(flagged, "sub_set_of", nothing)) ? find_list(lists, flagged["sub_set_of"]) : nothing
    local root, nxt
    if parent !== nothing
        root = get(parent, "name", nothing)
        nxt = Any[l === flagged ? as_nuclides(l) : (l === parent ? _copy_with(l, "for_contaminants" => true) : l)
                  for l in lists]
    else
        sub = findfirst_value(l -> l isa AbstractDict && get(l, "sub_set_of", nothing) == get(flagged, "name", nothing) &&
                                   get(l, "name", nothing) in (NUCLIDE_LIST, WAS[NUCLIDE_LIST]), lists)
        if sub !== nothing
            root = get(flagged, "name", nothing)
            nxt = Any[l === sub ? _copy_with(l, "for_nuclides" => true) : l for l in lists]
        else
            get(flagged, "name", nothing) == MATERIAL_LIST && return raw
            root = _free_name([get(l, "name", nothing) for l in lists if l isa AbstractDict], MATERIAL_LIST)
            catalogue = JDict(
                "name" => root,
                "for_contaminants" => true,
                "comment" => "Every material the model knows. The radionuclides among them are in $(js_text_of(flagged, "name")).",
                "indices" => Any[i isa AbstractString ? JDict("name" => i, "enabled" => true) :
                                 i isa AbstractDict ? JDict(i) : JDict()
                                 for i in something(get(flagged, "indices", nothing), Any[])],
            )
            nxt = Any[]
            for l in lists
                if l !== flagged
                    push!(nxt, l)
                    continue
                end
                push!(nxt, catalogue)
                push!(nxt, _copy_with(as_nuclides(l), "sub_set_of" => root))
            end
        end
    end
    nuclides = nothing
    for l in nxt
        if l isa AbstractDict && js_truthy(get(l, "for_nuclides", nothing))
            nuclides = get(l, "name", nothing)
            break
        end
    end
    if !js_truthy(nuclides) || nuclides == root
        return _copy_with(raw, "index_lists" => nxt)
    end
    fixed = Any[]
    for l in nxt
        if !(l isa AbstractDict) || js_truthy(get(l, "for_nuclides", nothing))
            push!(fixed, l)
        elseif get(l, "sub_set_of", nothing) == nuclides
            push!(fixed, _copy_with(l, "sub_set_of" => root))
        elseif get(l, "mapping", nothing) isa AbstractDict && get(l["mapping"], "to", nothing) == nuclides
            push!(fixed, _copy_with(l, "mapping" => _copy_with(l["mapping"], "to" => root)))
        else
            push!(fixed, l)
        end
    end
    return _copy_with(raw, "index_lists" => fixed)
end

"""The `nuclides: [...]` shorthand as the two lists it stands for."""
function desugar_nuclides(raw)
    nuclides = something(get(raw, "nuclides", nothing), Any[])
    existing = something(get(raw, "index_lists", nothing), Any[])
    (nuclides isa AbstractVector && !isempty(nuclides)) || return existing
    if any(l -> l isa AbstractDict && (get(l, "name", nothing) in (NUCLIDE_LIST, WAS[NUCLIDE_LIST]) ||
                                       js_truthy(get(l, "for_contaminants", nothing)) ||
                                       js_truthy(get(l, "for_nuclides", nothing))), existing)
        return existing
    end
    root = _free_name([get(l, "name", nothing) for l in existing if l isa AbstractDict], MATERIAL_LIST)
    indices = Any[JDict("name" => n, "enabled" => true) for n in nuclides]
    return Any[
        JDict("name" => root, "for_contaminants" => true, "indices" => Any[JDict(i) for i in indices]),
        JDict("name" => NUCLIDE_LIST, "for_nuclides" => true, "sub_set_of" => root, "indices" => indices),
        existing...,
    ]
end

"""The lists with the derived element list added, when the model has none."""
function derive_elements(lists)
    material = findfirst_value(l -> js_truthy(jget(l, "for_contaminants")), lists)
    material === nothing && return collect(Any, lists)
    if any(l -> js_truthy(jget(l, "for_elements")) || jget(l, "name") in (ELEMENT_LIST, WAS[ELEMENT_LIST]), lists)
        return collect(Any, lists)
    end
    names = Any[]
    dormant = Any[]
    pairs = Any[]
    for raw in _py_iter(get(material, "indices", nothing))
        nuclide = index_name(raw)
        el = element_of(nuclide)
        el = el === nothing ? nuclide : el
        js_truthy(el) || continue
        if raw isa AbstractDict && get(raw, "enabled", nothing) === false
            el in dormant || push!(dormant, el)
            continue
        end
        el in names || push!(names, el)
        push!(pairs, JDict("from" => el, "to" => nuclide))
    end
    off = [e for e in dormant if !(e in names)]
    isempty(names) && isempty(off) && return collect(Any, lists)
    return Any[lists...,
        JDict("name" => ELEMENT_LIST, "for_elements" => true, "derived" => true,
              "comment" => "One index per element of $(js_text_of(material, "name")), kept in step with it.",
              "mapping" => JDict("to" => get(material, "name", nothing), "pairs" => pairs),
              "indices" => Any[[JDict("name" => n, "enabled" => true) for n in names];
                               [JDict("name" => n, "enabled" => false) for n in off]])]
end

"""The lists with `Compartments` and `Transfers` added."""
function derive_block_lists(lists, model)
    out = collect(Any, lists)
    for (name, collection, what) in ((COMPARTMENT_LIST, "compartments", "compartment"),
                                     (TRANSFER_LIST, "transfers", "transfer"))
        any(l -> jget(l, "name") == name, out) && continue
        names = String[]
        for b in something(get(model, collection, nothing), Any[])
            (b isa AbstractDict && !js_truthy(get(b, "hidden", nothing))) || continue
            sys = get(b, "system", nothing)
            n = js_truthy(sys) ? "$(js_text(sys)).$(js_text_of(b, "name"))" : get(b, "name", nothing)
            (n isa AbstractString && !isempty(n)) && push!(names, n)
        end
        isempty(names) && continue
        push!(out, JDict("name" => name, "derived" => true, "auto" => collection,
                         "note" => "One index per $what in the model — the $(what)s are the indices, so there is " *
                                   "nothing to edit here. Add a $what and this list gains an index; rename one and the " *
                                   "index follows.",
                         "indices" => Any[JDict("name" => n, "enabled" => true) for n in names]))
    end
    return out
end
