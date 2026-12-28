# Whether a file has the form of a model, before anything is made of it
# (src/domain/modelshape.js): the application's refusals in its words, from
# its own table (data/modelshape.json, written from it by
# python/tools/gen_data.mjs).
#
# What a model says is judged elsewhere, block by block and in the words of
# models. All of that takes for granted that a list is a list and a block a
# block, and a file written by hand or by a program need not be so:
# `"transfers": 5` would be a MethodError from whatever first walked the list,
# and `"entries": {}` no error at all, only a block that runs without the
# entries somebody wrote. So the form is looked at first, and what is wrong
# with it is said by where it is in the file.
#
# Only the containers are looked at. Whether something is a list, an object or
# a plain value is what the rest depends on; whether a plain value is a number
# or a text is not, since every reader of one makes it what it needs and says
# so where it cannot. A key the format has not got may hold anything.

"""
    ModelShapeError(message, problems)

A file, or a dictionary, that has not the form of a model: a list where an
object belongs, a block that is a number. The message says where and what, as
the application says it; `problems` lists every place, a sentence each (the
first hundred).
"""
struct ModelShapeError <: Exception
    message::String
    problems::Vector{String}
end
Base.showerror(io::IO, e::ModelShapeError) = print(io, e.message)

"""
What a value may be. `kind` is `:plain`, `:text` or `:any`; `:either`, one of
several (`options`); `:list`, where every item is `of` -- `item` is what one is
called, and `gaps` that one may be missing; `:map`, an object with keys of the
model's own, where every value is `of`; or `:keys`, an object with the format's
`keys`, under their older spellings as well. `wanted` is how a sentence says
what belongs there, and `called` what it is on its own.
"""
struct ModelShape
    kind::Symbol
    options::Vector{ModelShape}
    of::Union{Nothing,ModelShape}
    keys::Dict{String,ModelShape}
    item::String
    gaps::Bool
    wanted::String
    called::String
end

function ModelShape(table, renamed::AbstractDict)
    options = ModelShape[]
    of = nothing
    keys = Dict{String,ModelShape}()
    item = ""
    gaps = false
    if table isa AbstractString
        kind = Symbol(table)
        wanted = kind === :plain ? "a plain value" : kind === :text ? "a text" : "an object in braces"
        return ModelShape(kind, options, of, keys, item, gaps, wanted, wanted)
    end
    if haskey(table, "either")
        kind = :either
        append!(options, (ModelShape(t, renamed) for t in table["either"]))
        wanted = join(unique(s.wanted for s in options), " or ")
    elseif haskey(table, "list")
        kind = :list
        of = ModelShape(table["list"], renamed)
        item = String(get(table, "item", ""))
        gaps = of.kind === :plain || get(table, "gaps", false) === true
        wanted = "a list"
    elseif haskey(table, "map")
        kind = :map
        of = ModelShape(table["map"], renamed)
        wanted = "an object in braces"
    else
        kind = :keys
        for (k, t) in table["keys"]
            keys[k] = ModelShape(t, renamed)
        end
        for (old, new) in renamed
            haskey(keys, new) && get!(keys, old, keys[new])
        end
        wanted = "an object in braces"
    end
    return ModelShape(kind, options, of, keys, item, gaps, wanted, String(get(table, "what", wanted)))
end

const MODEL_SHAPE = let
    table = parse_json(read(joinpath(@__DIR__, "..", "..", "data", "modelshape.json"), String))
    ModelShape(table, table["renamed"])
end

const _SHAPE_LIST = Union{AbstractVector,Tuple}
const _SHAPE_PLAIN = Union{Nothing,Number,AbstractString,Symbol}

"""Whether `v` is the kind of thing that belongs at `s`, its inside aside."""
function _shape_fits(s::ModelShape, v)
    s.kind === :any && return true
    s.kind === :either && return any(o -> _shape_fits(o, v), s.options)
    # A matrix, a set, a date: a dictionary made in Julia may hold what a file cannot, and
    # what reads it there knows whether it will do.
    v isa Union{_SHAPE_LIST,_SHAPE_PLAIN,AbstractDict} || return true
    s.kind === :list && return v isa _SHAPE_LIST
    s.kind === :plain && return v isa _SHAPE_PLAIN
    s.kind === :text && return v === nothing || v isa AbstractString || v isa Symbol
    return v isa AbstractDict
end

"""
One step into a file: into the key `key`, or in a list -- where `key` is
`nothing` -- to the item at `at`, with the name that has, if any, and what the
list's items are called.
"""
struct _ShapeStep
    key::Union{Nothing,String}
    at::Int
    name::Any
    item::String
end

"""What is wrong in a file as far as it has been looked through: the way to where
the look is now, and a sentence for each place, up to `most` of them."""
struct _ShapeLook
    path::Vector{_ShapeStep}
    problems::Vector{String}
    most::Int
end

function _shape_look!(l::_ShapeLook, v, s::ModelShape)
    length(l.problems) >= l.most && return
    if s.kind === :either
        i = findfirst(o -> _shape_fits(o, v), s.options)
        i === nothing ? _shape_say!(l, v, s.called) : _shape_look!(l, v, s.options[i])
    elseif !_shape_fits(s, v)
        _shape_say!(l, v, s.called)
    elseif s.kind === :list && v isa _SHAPE_LIST
        of = s.of::ModelShape
        for (i, x) in enumerate(v)
            # A plain value in a list may be left empty; a block may not.
            s.gaps && x isa _SHAPE_PLAIN && continue
            push!(l.path, _ShapeStep(nothing, i, x isa AbstractDict ? get(x, "name", nothing) : nothing, s.item))
            x === nothing ? _shape_say!(l, x, isempty(s.item) ? of.wanted : s.item) : _shape_look!(l, x, of)
            pop!(l.path)
        end
    elseif v isa AbstractDict && (s.kind === :keys ? !isempty(s.keys) : s.kind === :map && (s.of::ModelShape).kind !== :any)
        for (k, x) in (any(_shape_whole, keys(v)) ? _shape_js_ordered(v) : v)
            # Left empty is as good as left out, wherever a key is optional; all are.
            of = x === nothing ? nothing : s.kind === :map ? s.of : get(s.keys, string(k), nothing)
            (of === nothing || (of.kind === :plain && x isa _SHAPE_PLAIN)) && continue
            push!(l.path, _ShapeStep(string(k), 0, nothing, ""))
            _shape_look!(l, x, of)
            pop!(l.path)
        end
    end
    return
end

_shape_whole(k) = k isa AbstractString && _h5_is_array_index(k)

"""An object's keys and values in the order JavaScript lists them: the keys that are
whole numbers first, rising, and then the rest as they stand."""
_shape_js_ordered(d::AbstractDict) =
    sort!(Pair{Any,Any}[k => x for (k, x) in d]; by=p -> _shape_whole(p.first) ? parse(Int, p.first) : typemax(Int), alg=MergeSort)

_shape_say!(l::_ShapeLook, v, wanted::AbstractString) =
    length(l.problems) < l.most && push!(l.problems, "$(_shape_place(l.path)) is $(_shape_found(v)), and should be $wanted")

"""What a value is, for a sentence."""
_shape_found(v) = v === nothing ? "empty (null)" : v isa _SHAPE_LIST ? "a list" : v isa AbstractDict ? "an object in braces" :
                  v isa AbstractString || v isa Symbol ? (isempty(string(v)) ? "an empty text" : "a text") :
                  v isa Bool ? string(v) : "a number"

"""The name of what a step is at. What a list of plain values holds has none, whatever it says: it is told of by
its number."""
_shape_name(step::_ShapeStep) =
    !isempty(step.item) && (step.name isa AbstractString || step.name isa Symbol) ? js_trim(string(step.name)) : ""

"""A place in the file, in words: the innermost thing with a name, and what is under it."""
function _shape_place(path::Vector{_ShapeStep})
    isempty(path) && return "the file"
    # From the last step that has a name of its own.
    from = something(findlast(step -> !isempty(_shape_name(step)), path), 0)
    parts = String[]
    for step in @view path[from+1:end]
        if step.key !== nothing
            push!(parts, "“$(step.key)”")
        elseif isempty(parts)
            push!(parts, "number $(step.at)")
        else
            parts[end] = "number $(step.at) in $(parts[end])"
        end
    end
    from == 0 || pushfirst!(parts, replace(path[from].item, r"^an? " => "the ") * " " * _shape_name(path[from]))
    return join(Iterators.reverse(parts), " of ")
end

"""
    shape_problems(raw; most=typemax(Int)) -> Vector{String}

What is wrong with the form of a model file, a sentence each, up to `most` of
them.
"""
function shape_problems(raw; most::Integer=typemax(Int))
    look = _ShapeLook(_ShapeStep[], String[], most)
    _shape_look!(look, raw, MODEL_SHAPE)
    return look.problems
end

"""
    check_shape(raw, what="This") -> raw

`raw` as it is, or a [`ModelShapeError`](@ref) with where and how it has not the
form of a model: its first four places, and how many more there are. `what` is
what the file is called in the message.
"""
function check_shape(raw, what::AbstractString="This")
    problems = shape_problems(raw; most=100)
    isempty(problems) && return raw
    rest = length(problems) - 4
    more = rest > 0 ? "; and $(length(problems) >= 100 ? "many" : rest) more" : ""
    throw(ModelShapeError("$what does not have the form of a model: $(join(first(problems, 4), "; "))$more.", problems))
end
