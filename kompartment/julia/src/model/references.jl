# What the blocks of a model read: every equation and every target, walked.
#
# A bare name in an equation means the block of the writer's own sub-system
# called that, or else the one of the top level (names.jl). So a name given to
# a block can take the place of another that is read by it: put a `Kd` into
# `A`, and an equation of `A` that reads the `Kd` of the top level reads the
# new one instead, in a model that goes on building with another number in it.
# What follows a name through an edit and what gives a block one (edit.jl)
# therefore ask here what is read, on the model's dictionary, as
# `forEachEquation`, `forEachTarget` and `readPast` do in the application's
# src/domain/edit.js (kompartment/python/kompartment/references.py).

"""The equations each block that remembers writes, and the triggers it names."""
const _ED_RECORDER_KINDS = ("min_max", "running_mean", "snapshot", "delay", "trigger")
const _ED_RECORDER_EQUATIONS = Dict(
    "min_max" => ("target",), "running_mean" => ("target",), "snapshot" => ("target", "initial"),
    "delay" => ("target", "delay"), "trigger" => ("first", "second"))
const _ED_RECORDER_TRIGGERS = Dict(
    "min_max" => ("reset_trigger", "start_trigger", "stop_trigger"),
    "running_mean" => ("reset_trigger", "start_trigger", "stop_trigger"),
    "snapshot" => ("trigger",), "delay" => (), "trigger" => ())
const _ED_RECORDER_COLLECTION = Dict(
    "min_max" => "min_maxes", "running_mean" => "running_means", "snapshot" => "snapshots", "delay" => "delays",
    "trigger" => "triggers")

"""
    _each_equation(fn, raw; among=nothing)

Calls `fn(text, system, block, locals)` on every equation in the model; text
returned replaces the equation. Per-index equations are visited as their
block's, and so are a transfer's availability operands and an event's
action shares. `locals` are the names an equation has of its own, a
function's parameters; `among(system, block)` says which blocks the walk is
over, all of them where it is not given.
"""
function _each_equation(fn, raw::AbstractDict; among=nothing)
    function visit(holder, key, system, blk, locals_=nothing)
        holder isa AbstractDict || return
        v = get(holder, key, nothing)
        if v isa AbstractString
            nxt = fn(v, system, blk, locals_)
            nxt === nothing || (holder[key] = nxt)
        end
        return
    end
    function both(blk, key, locals_=nothing)
        system = system_of(blk)
        visit(blk, key, system, blk, locals_)
        for e in _py_iter(get(blk, "entries", nothing))
            visit(e, key, system, blk, locals_)
        end
        return
    end
    of(collection) = Any[b for b in _py_iter(get(raw, collection, nothing))
                         if b isa AbstractDict && (among === nothing || among(system_of(b), b))]
    for t in of("transfers")
        both(t, "rate")
        a = get(t, "availability", nothing)
        if a isa AbstractDict
            for key in ("limit", "top", "bottom")
                visit(a, key, system_of(t), t)
            end
        end
    end
    for s in of("inflows")
        both(s, "rate")
    end
    for e in of("expressions")
        both(e, "equation")
    end
    for kind in _ED_RECORDER_KINDS
        for b in of(_ED_RECORDER_COLLECTION[kind])
            for key in (_ED_RECORDER_EQUATIONS[kind]..., _ED_RECORDER_TRIGGERS[kind]...)
                both(b, key)
            end
        end
    end
    for f in of("functions")
        both(f, "equation", Set{String}(js_text(p) for p in _py_iter(get(f, "parameters", nothing))))
    end
    for c in of("compartments")
        both(c, "initial")
        both(c, "dydt")
        # The per-nuclide map of an older file, whose values are equations too.
        by_nuclide = get(c, "initial", nothing)
        by_nuclide isa AbstractDict || continue
        for (nuclide, v) in collect(by_nuclide)
            nxt = fn(js_text(v), system_of(c), c, nothing)
            nxt === nothing || (by_nuclide[nuclide] = nxt)
        end
    end
    for f in of("farfields")
        for key in FARF_EQUATION_KEYS
            both(f, key)
        end
    end
    for w in of("waste_packages")
        for key in WASTE_EQUATION_KEYS
            both(w, key)
        end
    end
    for d in of("events")
        for key in DIS_EQUATION_KEYS
            both(d, key)
        end
        for a in _py_iter(get(d, "actions", nothing))
            visit(a, "fraction", system_of(d), d)
        end
    end
    return
end

"""
    _each_target(fn, raw; among=nothing)

Calls `fn(name, system, block)` on every block name a reduction reduces; what
it returns replaces the name. `among` as in `_each_equation`.
"""
function _each_target(fn, raw::AbstractDict; among=nothing)
    of(collection) = Any[b for b in _py_iter(get(raw, collection, nothing))
                         if b isa AbstractDict && (among === nothing || among(system_of(b), b))]
    for o in of("index_reductions")
        system = system_of(o)
        t = get(o, "target", nothing)
        (t isa AbstractString && !isempty(t)) && (o["target"] = fn(t, system, o))
        for e in _py_iter(get(o, "entries", nothing))
            et = jget(e, "target")
            (et isa AbstractString && !isempty(et)) && (e["target"] = fn(et, system, o))
        end
    end
    for g in of("block_reductions")
        system = system_of(g)
        ts = get(g, "targets", nothing)
        ts isa AbstractVector && (g["targets"] = Any[fn(t, system, g) for t in ts])
        for e in _py_iter(get(g, "entries", nothing))
            ets = jget(e, "targets")
            ets isa AbstractVector && (e["targets"] = Any[fn(t, system, g) for t in ets])
        end
    end
    return
end

"""
    top_level_reads(raw, among, known) -> Dict

The blocks of the top level that are read by their bare names, each with the
first block that does: by the equations and the targets of the blocks
`among(system, block)` picks out.
"""
function top_level_reads(raw::AbstractDict, among, known)
    read_ = Dict{String,String}()
    function note(q, blk)
        (q === nothing || !isempty(parent_of(q))) && return
        get!(() -> qualified_name(blk), read_, q)
        return
    end
    _each_equation(raw; among) do text, system, blk, locals_
        for q in references_in(text, system, known; skip=locals_)
            note(q, blk)
        end
        return nothing
    end
    _each_target(raw; among) do ref, system, blk
        note(resolve_reference(ref, system, known), blk)
        return ref
    end
    return read_
end

"""
    read_past(raw, system, known) -> function

Asks, of one sub-system, which of its blocks reads a block of the top level
by a name: the reader's own name, or `nothing` where none does. A block given
that name in the sub-system would be read in its place.
"""
function read_past(raw::AbstractDict, system, known)
    read_ = Ref{Union{Nothing,Dict{String,String}}}(nothing)
    return function (local_)
        (py_truthy(system) && known(local_)) || return nothing
        read_[] === nothing && (read_[] = top_level_reads(raw, (where_, _blk) -> where_ == system, known))
        return get(read_[], local_, nothing)
    end
end

"""Says that a name would have another block read than the one meant."""
takes_its_place(reader, name, system) =
    "'$reader' reads '$name' of the top level, and a block called that in '$system' would be read in its place."

"""How a block is written from a sub-system: by its path where its bare name is one the equation has of its own, a
function's parameter."""
function written_from(target, system, known, locals_=nothing)
    text = reference_from(target, system, known)
    return locals_ !== nothing && text in locals_ ? target : text
end
