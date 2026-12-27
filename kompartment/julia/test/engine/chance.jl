# Models made by chance, in which the same few names are used in every sub-system by blocks of every kind: the
# application's own (test/scopes.js) from the same seeds. For scopes.jl, which works out what each has to come to, and
# for the C++ engine's fixtures (cpp/tools/builder_fixtures.jl), which take some of them.
#
# Where it is read `K` is this package.

"""A small generator with a seed, so that a model that fails can be made again: `mulberry32`."""
mutable struct Chance
    s::UInt32
end
function (c::Chance)()
    c.s += 0x6d2b79f5
    t = (c.s ⊻ (c.s >> 15)) * (c.s | 0x00000001)
    t ⊻= t + (t ⊻ (t >> 7)) * (t | 0x0000003d)
    return (t ⊻ (t >> 14)) / 4294967296
end
few(rand, n) = floor(Int, rand() * n)
pick(rand, a) = a[few(rand, length(a))+1]

const LISTS = Dict("D" => ["a", "b", "c"], "DS" => ["a", "b"], "E" => ["u", "v"])
"""The list each has its indices from: a value over D is read at the index of a loop over DS."""
const FROM = Dict("D" => "D", "DS" => "D", "E" => "E")
const SYSTEMS = ["", "Bio", "NF", "Bio.Deep"]

"""One piece of an equation: `k` says what, and the rest what that takes of it."""
Base.@kwdef struct Tree
    k::Symbol                         # :num, :time, :param, :ref, :fn, :table, :if or :op
    v::Int = 0                        # a number
    name::String = ""                 # as a parameter, a block or what is called is written
    q::String = ""                    # and which block that is
    idx::Vector{Tuple{String,String}} = Tuple{String,String}[]
    args::Vector{Tree} = Tree[]       # of a call; the two sides; of a condition, those and what it chooses between
    o::String = ""
end

"""One block of a model by chance, with the trees its equations are written from."""
Base.@kwdef mutable struct Block
    q::String
    system::String
    name::String
    kind::Symbol                      # :parameter, :expression, :function, :called (a table read at an argument), :clock, :compartment
    dims::Vector{String} = String[]
    params::Vector{String} = String[]
    value::Int = 0
    points::Vector{NTuple{2,Int}} = NTuple{2,Int}[]
    first::Tree = Tree(k=:num)        # a compartment's initial condition
    tree::Tree = Tree(k=:num)
    at::Vector{Pair{Vector{Tuple{String,String}},Tree}} = Pair{Vector{Tuple{String,String}},Tree}[]     # the entries
end

"""What a name means where it is written: this file's own reading of the rule."""
function means(ref, system, known)
    occursin('.', ref) && return known(ref) ? ref : nothing
    system != "" && known("$system.$ref") && return "$system.$ref"
    return known(ref) ? ref : nothing
end

"""An equation's text."""
function written(e::Tree)
    e.k === :num && return string(e.v)
    e.k === :time && return "time"
    e.k === :param && return e.name
    e.k === :ref && return e.name * join(("[$i]" for (_, i) in e.idx))
    args = map(written, e.args)
    e.k === :fn && return "$(e.name)($(join(args, ", ")))"
    e.k === :table && return "$(e.name)(min(max($(args[1]), 0), 10))"
    e.k === :if && return "if($(args[1]) < $(args[2]), $(args[3]), $(args[4]))"
    return "($(args[1]) $(e.o) $(args[2]))"
end

"""Six to fourteen blocks that share five names over four sub-systems, with equations made of one another."""
function world(rand)
    blocks = Dict{String,Block}()
    all_ = Block[]
    n = 6 + few(rand, 9)
    add(b) = (blocks[b.q] = b; push!(all_, b))
    for _ in 1:2n
        length(all_) < n || break
        system, name = pick(rand, SYSTEMS), pick(rand, ["A", "B", "W", "K", "F"])
        q = system == "" ? name : "$system.$name"
        haskey(blocks, q) && continue
        kind = pick(rand, [:parameter, :expression, :expression, :expression, :expression, :function, :function, :called, :clock, :compartment])
        # The lists a function may be called over: it reads what is over them, and has none of its own.
        dims = kind === :function ? pick(rand, [[], [], ["D"], ["DS"], ["D", "E"]]) :
               kind in (:called, :clock) ? [] : pick(rand, [[], ["D"], ["D"], ["DS"], ["D", "E"]])
        add(Block(; q, system, name, kind, dims, params=kind === :function ? ["x", "y"][1:1+few(rand, 2)] : String[]))
    end
    add(Block(q="C", system="", name="C", kind=:compartment))
    known(q) = haskey(blocks, q)
    function spelled(b, system)
        ways = [w for w in (b.q, b.name) if means(w, system, known) == b.q]
        return isempty(ways) ? nothing : pick(rand, ways)
    end
    has(dims, want) = want in dims || (want == "D" && "DS" in dims)

    # `env`: whose equation it is, the lists it is over, its parameters, and for a body how many blocks stand before it.
    function grow(env, depth)
        r = rand()
        if depth <= 0 || r < 0.12
            !isempty(env.params) && rand() < 0.6 && return Tree(k=:param, name=pick(rand, env.params))
            return rand() < 0.25 ? Tree(k=:time) : Tree(k=:num, v=1 + few(rand, 9))
        end
        if r < 0.55
            for _ in 1:8
                b = pick(rand, [x for x in all_ if x.kind in (:parameter, :expression, :clock, :compartment)])
                name = spelled(b, env.system)
                (name === nothing || b.name in env.params) && continue
                idx = [(d, pick(rand, LISTS[d])) for d in b.dims if !has(env.dims, d) || rand() < 0.35]
                b.q == env.q && isempty(idx) && continue
                return Tree(; k=:ref, q=b.q, name, idx)
            end
            return Tree(k=:num, v=2)
        end
        if r < 0.75
            # A body calls those before it, so that none calls itself.
            may(x, i) = x.kind === :called || (x.kind === :function && all(d -> has(env.dims, d), x.dims) && i < env.before)
            callable = [x for (i, x) in enumerate(all_) if may(x, i)]
            b = isempty(callable) ? nothing : pick(rand, callable)
            name = b === nothing ? nothing : spelled(b, env.system)
            name === nothing && return Tree(k=:num, v=3)
            b.kind === :function && return Tree(; k=:fn, q=b.q, name, args=[grow(env, depth - 1) for _ in b.params])
            return Tree(; k=:table, q=b.q, name, args=[grow(env, depth - 1)])
        end
        r < 0.85 && return Tree(k=:if, args=[grow(env, d) for d in (0, 0, depth - 1, depth - 1)])
        return Tree(; k=:op, o=pick(rand, ["+", "-", "*", "+"]), args=[grow(env, depth - 1) for _ in 1:2])
    end

    model = K.JDict("name" => "By chance", "systems" => Any[SYSTEMS[2:end]...],
                    "simulation" => K.JDict("start_time" => 0, "end_time" => 10, "output_points" => 3, "spacing" => "linear",
                                            "time_unit" => "year"),
                    "index_lists" => Any[K.JDict("name" => "D", "indices" => Any[LISTS["D"]...]),
                                         K.JDict("name" => "DS", "sub_set_of" => "D", "indices" => Any[LISTS["DS"]...]),
                                         K.JDict("name" => "E", "indices" => Any[LISTS["E"]...])])
    foreach(key -> model[key] = Any[], ("compartments", "parameters", "expressions", "lookups", "functions"))
    for (i, b) in enumerate(all_)
        block(; more...) = merge(K.JDict("name" => b.name), b.system == "" ? K.JDict() : K.JDict("system" => b.system),
                                 K.JDict(string(key) => v for (key, v) in more))
        dims = Any[b.dims...]
        env = (system=b.system, dims=b.dims, q=b.q, params=b.params, before=b.kind === :function ? i : typemax(Int))
        if b.kind === :parameter
            b.value = 1 + few(rand, 9)
            push!(model["parameters"], block(value=b.value, index_lists=dims))
        elseif b.kind === :function
            b.tree = grow(env, 3)
            push!(model["functions"], block(parameters=Any[b.params...], equation=written(b.tree)))
        elseif b.kind in (:called, :clock)
            b.points = [(0, 1 + few(rand, 9)), (10, 1 + few(rand, 9))]
            table = block(points=Any[Any[p...] for p in b.points], index_lists=Any[])
            b.kind === :called && (table["argument"] = "x")
            push!(model["lookups"], table)
        elseif b.kind === :compartment
            b.first = rand() < 0.35 ? grow(env, 2) : Tree(k=:num, v=1 + few(rand, 9))
            b.tree = grow(merge(env, (q="",)), 2)
            push!(model["compartments"], block(initial=written(b.first), dydt=written(b.tree), index_lists=dims))
        else
            b.tree = grow(env, 3)
            own = length(b.dims) == 2 && rand() < 0.5 ? b.dims[1:1] : b.dims
            for _ in 1:(!isempty(b.dims) && rand() < 0.6 ? 1 + few(rand, 3) : 0)
                index = [(d, pick(rand, LISTS[d])) for d in own]
                any(e -> e[1] == index, b.at) || push!(b.at, index => grow(env, 2))
            end
            e = block(equation=written(b.tree), index_lists=dims)
            isempty(b.at) || (e["entries"] = Any[K.JDict("index" => K.JDict(d => i for (d, i) in index), "equation" => written(tree))
                                                 for (index, tree) in b.at])
            push!(model["expressions"], e)
        end
    end
    return (blocks=blocks, all=all_, model=model)
end
