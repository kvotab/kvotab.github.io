# What the engine reads for a name: in an equation, in the body of a function
# wherever it is called from, in an initial condition; and in which order a
# block that reads itself at another index is worked out.
#
# A name is looked up at many places -- to put the blocks in order, to find
# which never change, to convert a number with a unit, to find the slot -- and
# one that looks elsewhere than the others gives a number that is wrong without
# a word: nought, or what the evaluation before left. So most of it is asked of
# models made by chance, the application's own (test/scopes.js) from the same
# seeds, in which the same few names are used in every sub-system by blocks of
# every kind. Each value, each derivative and each entry of the Jacobian is held
# to one worked out here from the equation itself, by this file's own reading of
# the rules (`value` and `work`).

module ScopeTests

using Test
using Kompartment
const K = Kompartment

const MODELS = parse(Int, get(ENV, "KOMPARTMENT_SCOPES_FUZZ", "200"))

# --- models by chance ---------------------------------------------------------------------------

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

# --- what each value is -------------------------------------------------------------------------

"""Every index of some lists, by the list each is from."""
tuples(dims) = foldl((out, d) -> [merge(t, Dict(FROM[d] => i)) for t in out for i in LISTS[d]], dims; init=[Dict{String,String}()])
at_key(b, tup) = String[tup[FROM[d]] for d in b.dims]

"""Where a tree is read: at which index, and what each parameter stands for, with where that was written."""
struct Where
    tup::Dict{String,String}
    args::Dict{String,Tuple{Tree,Where}}
end
Where(tup) = Where(tup, Dict{String,Tuple{Tree,Where}}())

pinned(tup, idx) = merge(tup, Dict{String,String}(FROM[d] => i for (d, i) in idx))
bound(f, args, env) = Where(env.tup, Dict{String,Tuple{Tree,Where}}(p => (a, env) for (p, a) in zip(f.params, args)))
function tree_of(b, tup)
    k = findfirst(e -> all(((d, i),) -> tup[FROM[d]] == i, e[1]), b.at)
    return k === nothing ? b.tree : b.at[k][2]
end
function along(points, x)
    (x0, a), (x1, b) = points
    return x <= x0 ? a : x >= x1 ? b : a + (b - a) * (x - x0) / (x1 - x0)
end

"""A block's value at `tup`, worked out when it is asked for. `y(q, tup)`: a compartment's."""
function value(w, q, tup, t, y, memo)
    b = w.blocks[q]
    return get!(memo, (q, at_key(b, tup))) do
        b.kind === :parameter ? b.value : b.kind === :compartment ? y(q, tup) : b.kind === :clock ? along(b.points, t) :
        work(w, tree_of(b, tup), Where(tup), t, y, memo)
    end
end

"""What a tree comes to, out of the trees the equations were written from."""
function work(w, e::Tree, env::Where, t, y, memo)::Float64
    go(k) = work(w, e.args[k], env, t, y, memo)
    e.k === :num && return e.v
    e.k === :time && return t
    e.k === :param && return work(w, env.args[e.name]..., t, y, memo)
    e.k === :ref && return value(w, e.q, pinned(env.tup, e.idx), t, y, memo)
    e.k === :table && return along(w.blocks[e.q].points, min(max(go(1), 0), 10))
    e.k === :if && return go(1) < go(2) ? go(3) : go(4)
    e.k === :fn && return work(w, w.blocks[e.q].tree, bound(w.blocks[e.q], e.args, env), t, y, memo)
    return e.o == "+" ? go(1) + go(2) : e.o == "-" ? go(1) - go(2) : go(1) * go(2)
end

"""What a tree reads, whatever the numbers are: (block, at which index, whether no index was written)."""
function reads!(out, w, e::Tree, env::Where)
    if e.k === :time
        push!(out, ("time", String[], false))
    elseif e.k === :param
        reads!(out, w, env.args[e.name]...)
    elseif e.k === :ref
        push!(out, (e.q, at_key(w.blocks[e.q], pinned(env.tup, e.idx)), isempty(e.idx)))
    elseif e.k === :fn
        reads!(out, w, w.blocks[e.q].tree, bound(w.blocks[e.q], e.args, env))
    else
        foreach(part -> reads!(out, w, part, env), e.args)
    end
    return out
end
reads(w, tree, tup) = reads!(Tuple{String,Vector{String},Bool}[], w, tree, Where(tup))

"""Whether something that is read comes back to where it began."""
function goes_round(edges)
    at = Dict{Any,Symbol}()
    function walk(q)
        haskey(at, q) && return at[q] === :open
        at[q] = :open
        any(walk, get(edges, q, ())) && return true
        at[q] = :done
        return false
    end
    return any(walk, collect(keys(edges)))
end

"""Which words a model has to be refused with, or `nothing` where it has to run."""
function to_be_refused(w)
    round_ = r"refers to itself|Circular reference"
    deps = Dict{String,Set{String}}()
    for b in w.all
        b.kind === :expression || continue
        others = Set{String}()
        own = Dict(at_key(b, tup) => Set{Any}() for tup in tuples(b.dims))
        for tup in tuples(b.dims), (q, key, bare) in reads(w, tree_of(b, tup), tup)
            q == b.q ? (bare && return round_; push!(own[at_key(b, tup)], key)) : push!(others, q)
        end
        goes_round(own) && return round_
        deps[b.q] = others
    end
    goes_round(deps) && return round_
    moves(q) = q == "time" || w.blocks[q].kind in (:compartment, :clock) || any(moves, get(deps, q, ()))
    # `time` in an initial condition itself is the time the run starts at.
    held = any(b -> b.kind === :compartment && any(tup -> any(r -> r[1] != "time" && moves(r[1]), reads(w, b.first, tup)), tuples(b.dims)),
               w.all)
    return held ? r"Initial condition" : nothing
end

near(a, b) = abs(a - b) <= 1e-9 * max(1, abs(a), abs(b))

"""One model by chance, held to the reading of this file: what is wrong with it, if anything, and what became of it."""
function held_to(seed)
    rand = Chance(UInt32(seed))
    w = world(rand)
    words = to_be_refused(w)
    sys = try
        K.build_system(K.project(K.Model(w.model)))
    catch e
        e isa K.BuildError || rethrow()
        return (words === nothing || !occursin(words, e.message) ? ["refused: $(e.message)"] : String[]), :refused
    end
    words === nothing || return ["not refused with $words"], :ran
    wrong = String[]
    function slot(entries, b, tup)
        off = 0
        for d in b.dims
            off = off * length(LISTS[d]) + findfirst(==(tup[FROM[d]]), LISTS[d]) - 1
        end
        return first(x for x in entries if x.name == b.q).base + off + 1
    end
    every(kind) = [(b, tup) for b in w.all if b.kind === kind for tup in tuples(b.dims)]
    states, algebraic = sys.builder.states, sys.builder.algebraic
    y0 = K.initial_state(sys)
    for (b, tup) in every(:compartment)
        want = work(w, b.first, Where(tup), 0.0, (q, tup) -> NaN, Dict())
        near(y0[slot(states, b, tup)], want) || push!(wrong, "$(b.q)$(at_key(b, tup)) begins at $(y0[slot(states, b, tup)]), not $want")
    end
    jac = sys.jacobian
    jac.available || return push!(wrong, "no Jacobian: $(jac.reason)"), :ran
    for t in (0.0, 7.3, 2.1)
        y = Float64[floor(rand() * 90 + 0.5) / 10 + 0.05 for _ in 1:sys.nstate]
        at(yy) = (q, tup) -> yy[slot(states, w.blocks[q], tup)]
        slope(b, tup, yy) = work(w, b.tree, Where(tup), t, at(yy), Dict())
        # The derivative first: what it leaves behind is not to be read by the values asked for after it.
        dy = copy(K.dydt(sys, t, y))
        for (b, tup) in every(:compartment)
            want = slope(b, tup, y)
            near(dy[slot(states, b, tup)], want) || push!(wrong, "$(b.q)$(at_key(b, tup)) changes by $(dy[slot(states, b, tup)]) at $t, not $want")
        end
        X = K.evaluate_algebraic!(sys, t, y)
        for (b, tup) in every(:expression)
            got, want = X[slot(algebraic, b, tup)], value(w, b.q, tup, t, at(y), Dict())
            near(got, want) || push!(wrong, "$(b.q)$(at_key(b, tup)) is $got at $t, not $want")
        end
        vals = zeros(jac.nnz)
        K.analytic_evaluate!(vals, jac.analytic, t, y)
        J = zeros(sys.nstate, sys.nstate)
        for j in 1:sys.nstate, k in jac.pattern.colptr[j]:jac.pattern.colptr[j+1]-1
            J[jac.pattern.rowval[k], j] = vals[k]
        end
        for j in 1:sys.nstate, (b, tup) in every(:compartment)
            h = 1e-6
            moved(by) = Float64[i == j ? v + by : v for (i, v) in enumerate(y)]
            here = slope(b, tup, y)
            up, down = (slope(b, tup, moved(h)) - here) / h, (here - slope(b, tup, moved(-h))) / h
            scale = max(1, abs(here), abs(up), abs(down))
            # On the corner of a table or of a condition there is no one slope.
            abs(up - down) > 1e-3 * scale && continue
            got = J[slot(states, b, tup), j]
            abs(got - (up + down) / 2) <= 1e-3 * scale ||
                push!(wrong, "$(b.q)$(at_key(b, tup)) by state $j is $got in the Jacobian at $t, not $((up + down) / 2)")
        end
    end
    return wrong, any(a -> haskey(a, :turn), algebraic) ? :in_another_order : :ran
end

@testset "whichever blocks share a name, every value, derivative and slope is what the equations say" begin
    became = Dict(:ran => 0, :refused => 0, :in_another_order => 0)
    for seed in 1:MODELS
        wrong, what = held_to(seed)
        became[what] += 1
        isempty(wrong) || @info "model $seed" first(wrong, 3)
        @test isempty(wrong)
    end
    # The models by chance are what they should be.
    @test became[:ran] > MODELS ÷ 4 && became[:refused] > MODELS ÷ 4 && became[:in_another_order] > MODELS ÷ 120
end

# --- by hand ------------------------------------------------------------------------------------

par(name, value; more...) = (name=name, value=value, index_lists=[], more...)
expr(name, equation; more...) = (name=name, equation=equation, index_lists=[], more...)
fun(name, parameters, equation; more...) = (name=name, parameters=parameters, equation=equation, more...)
in_json(v) = v isa NamedTuple ? K.JDict(string(key) => in_json(x) for (key, x) in pairs(v)) :
             v isa AbstractDict ? K.JDict(string(key) => in_json(x) for (key, x) in v) :
             v isa Union{AbstractVector,Tuple} ? Any[in_json(x) for x in v] : v
"""The system of a model written as named tuples, with one compartment that nothing flows from."""
built(; more...) = K.build_system(K.project(K.Model(merge(
    in_json((name="x", simulation=(start_time=0, end_time=10, output_points=3, spacing="linear", time_unit="year"),
             compartments=[(name="C", initial="1", index_lists=[])])), in_json(NamedTuple(more))))))
"""What a block comes to at 0, 5 and 10, asked for in that order and then at 0 again."""
function values_of(name; more...)
    sys = built(; more...)
    a = first(x for x in sys.builder.algebraic if x.name == name)
    y = K.initial_state(sys)
    read_(t) = round.(K.evaluate_algebraic!(sys, Float64(t), y)[a.base+1:a.base+a.width]; sigdigits=12)
    at = [read_(t) for t in (0, 5, 10)]
    @test read_(0) == at[1]
    return a.width == 1 ? only.(at) : at
end
start_of(; more...) = K.initial_state(built(; more...))
"""The words a model is refused with, after the name of the block they are about, or `nothing`."""
function refused(; more...)
    try
        built(; more...)
        return nothing
    catch e
        e isa K.BuildError || rethrow()
        return replace(sprint(showerror, e), r"^[\w.]+: " => "")
    end
end

@testset "the body of a function reads its own sub-system, wherever it is called from" begin
    twice = fun("Twice", ["x"], "x * Rain"; system="Bio")
    for (rain, want) in (("1 + time", [2, 12, 22]), ("7", [14, 14, 14]), ("1 + C", [4, 4, 4]))
        @test values_of("A"; systems=["Bio"], functions=[twice], expressions=[expr("A", "Bio.Twice(2)"), expr("Rain", rain; system="Bio")]) == want
    end
    # One at the top level, called where the names it reads are other blocks, and by the very block that has the name.
    mix, top = fun("Mix", ["x"], "x * Water"), expr("Water", "1 + time")
    @test values_of("Bio.A"; systems=["Bio"], functions=[mix],
                    expressions=[expr("Water", "100"; system="Bio"), expr("A", "Mix(2)"; system="Bio"), top]) == [2, 12, 22]
    @test values_of("Bio.Water"; systems=["Bio"], functions=[mix], expressions=[expr("Water", "Mix(2)"; system="Bio"), top]) == [2, 12, 22]
    # An argument means what it means at the call.
    @test values_of("A"; systems=["Bio"], functions=[fun("F", ["x"], "x * Water"; system="Bio")],
                    expressions=[expr("A", "Bio.F(Water)"), expr("Water", "3"; system="Bio"), top]) == [3, 18, 33]
end

curve(top; more...) = (name="Curve", argument="x", points=[[0, 0], [10, top]], index_lists=[], more...)

@testset "a table that is called in a body is the one the body could see" begin
    @test values_of("A"; systems=["Bio"], functions=[fun("F", ["x"], "Curve(x)"; system="Bio")], lookups=[curve(100; system="Bio")],
                    expressions=[expr("A", "Bio.F(time)")]) == [0, 50, 100]
    # The top level's, called where there is another.
    @test values_of("NF.A"; systems=["NF"], functions=[fun("F", ["x"], "Curve(x)")], lookups=[curve(1), curve(100; system="NF")],
                    expressions=[expr("A", "F(time)"; system="NF")]) == [0, 0.5, 1]
    # One in an argument, on its way into a body of another sub-system, is the caller's.
    @test values_of("A"; systems=["NF", "Bio"], functions=[fun("F", ["x"], "2 * x"; system="Bio")], lookups=[curve(1), curve(100; system="Bio")],
                    expressions=[expr("A", "Bio.F(Curve(time))")]) == [0, 1, 2]
end

@testset "a number with a unit is converted in a body and as an argument as it is outside a function" begin
    depth, wide = par("Depth", 2; unit="m"), par("Wide", 5; unit="cm")
    at(equation, functions...) = values_of("A"; parameters=[depth, wide], functions=collect(functions), expressions=[expr("A", equation)])[1]
    @test at("Depth + 1000[mm]") == 3
    @test at("F(Depth)", fun("F", ["x"], "x + 1000[mm]")) == 3
    @test at("F(1000[mm])", fun("F", ["x"], "x + Depth")) == 3
    # One number that goes to two places is converted at each by what it stands against there, and so is one in a body
    # that is called twice.
    @test at("F(1000[mm])", fun("F", ["x"], "(x + Depth) * (x + Wide)")) == 315
    @test at("F(Depth) * F(Wide)", fun("F", ["x"], "x + 1000[mm]")) == 315
    # What it is written against is the block of the body's own sub-system.
    @test values_of("A"; systems=["Bio"], parameters=[depth, par("Depth", 5; unit="cm", system="Bio")],
                    functions=[fun("F", ["x"], "x * (Depth + 1000[mm])"; system="Bio")], expressions=[expr("A", "Bio.F(1)")])[1] == 105
end

@testset "a block that reads itself at another index has it worked out first, whichever stands first in the list" begin
    at(index, equation) = (index=index, equation=equation)
    for order in (["top", "mid", "low"], ["low", "mid", "top"], ["mid", "low", "top"], ["low", "top", "mid"])
        got = values_of("Head"; index_lists=[(name="D", indices=order)], expressions=[
            (name="Head", equation="1 + time", index_lists=["D"], entries=[at((D="mid",), "Head[top] * 2"), at((D="low",), "Head[mid] * 2")])])
        @test [[row[findfirst(==(i), order)] for i in ("top", "mid", "low")] for row in got] == [[1, 2, 4], [6, 12, 24], [11, 22, 44]]
    end
    # Over two lists, where only one of them is read across.
    @test values_of("H"; index_lists=[(name="D", indices=["a", "b"]), (name="E", indices=["u", "v"])],
                    parameters=[(name="p", value=1, index_lists=["E"], entries=[(index=(E="v",), value=10)])],
                    expressions=[(name="H", equation="H[b] + 1", index_lists=["D", "E"], entries=[at((D="b",), "p * (1 + time)")])]) ==
          [[2, 11, 1, 10], [7, 61, 6, 60], [12, 111, 11, 110]]
    # What the state does reaches it in the same evaluation, and the Jacobian has it.
    sys = built(index_lists=[(name="D", indices=["a", "b"])], compartments=[(name="C", initial="1", index_lists=[], dydt="H[a]")],
                expressions=[(name="H", equation="H[b] * 3", index_lists=["D"], entries=[at((D="b",), "C * C")])])
    for c in (2.0, 5.0)
        @test K.dydt(sys, 0.0, [c]) == [3c^2]
        vals = zeros(1)
        K.analytic_evaluate!(vals, sys.jacobian.analytic, 0.0, [c])
        @test vals == [6c]
    end
    # A chain as long as its list.
    long = ["i$i" for i in 1:3000]
    chain = values_of("H"; index_lists=[(name="D", indices=long)], expressions=[(name="H", equation="1 + time", index_lists=["D"],
                      entries=[at((D=long[i],), "H[$(long[i+1])] + 1") for i in 1:2999])])
    @test (chain[1][1], chain[2][1], chain[3][3000]) == (3000, 3005, 11)
end

@testset "values that are read out of one another round a ring are refused, and it is said which" begin
    over(entries, equation="1", dims=["D"]) = (index_lists=[(name="D", indices=["a", "b", "c"]), (name="E", indices=["u", "v"])],
        expressions=[(name="Head", equation=equation, index_lists=dims, entries=[(index=index, equation=e) for (index, e) in entries])])
    itself = "An equation cannot read its own value: there is nothing to read until it has been worked out. "
    round_ = ". Expressions and transfer rates may not depend on themselves, directly or indirectly."
    # One equation for all, that reads one of them; with an equation of its own for that index it runs.
    @test refused(; over([], "Head[a] * 2 + 1")...) == "'Head' refers to itself at a. $(itself)Give that index an equation of its own."
    @test values_of("Head"; over([((D="a",), "1")], "Head[a] * 2 + 1")...)[1] == [1, 3, 3]
    @test refused(; over([((D="a",), "Head[c]"), ((D="b",), "Head[a]"), ((D="c",), "Head[b]")])...) ==
          "Circular reference: Head[a] -> Head[c] -> Head[b] -> Head[a]$round_"
    @test refused(; over([((D="a", E="u"), "Head[a][v]"), ((D="a", E="v"), "Head[a][u]")], "1", ["D", "E"])...) ==
          "Circular reference: Head[a][u] -> Head[a][v] -> Head[a][u]$round_"
    @test refused(; over([((D="b", E="v"), "Head[b][v] + 1")], "1", ["D", "E"])...) ==
          "'Head' refers to itself at b, v. $(itself)Give that index an equation of its own."
    # Which of them comes first is another at another time, so no order will do.
    @test refused(; over([((D="a",), "if(time > 5, Head[b], 3)"), ((D="b",), "if(time > 5, 4, Head[a])")])...) ==
          "Circular reference: Head[a] -> Head[b] -> Head[a]$round_"
    @test refused(; over([], "Head + 1")...) ==
          "'Head' refers to itself. $(itself)To read this block at another index, name that index -- 'Head[<index>]'."
end

@testset "a name is the block of its own sub-system whatever kind that is, and no other of the name is asked" begin
    # Water reads NF.A, and NF.A reads the Water of NF: nothing goes round.
    top = [expr("Water", "NF.A * 2"), expr("A", "Water + 1"; system="NF")]
    of(; more...) = values_of("Water"; systems=["NF"], expressions=top, more...)
    @test of(compartments=[(name="C", initial="1", index_lists=[]), (name="Water", system="NF", initial="4", index_lists=[])]) == [10, 10, 10]
    @test of(parameters=[par("Water", 4; system="NF")]) == [10, 10, 10]
    @test of(lookups=[(name="Water", system="NF", points=[[0, 4], [10, 9]], index_lists=[])]) == [10, 15, 20]
    # Whether the matrix is one for the whole run, which a solver then factorises once. What a function follows, it
    # follows from where it was written.
    constant(; more...) = built(; systems=["Bio", "NF"], more...).jacobian.constant
    vault = (name="V", system="NF", initial="3", index_lists=[])
    rate(rain) = constant(compartments=[vault], functions=[fun("Twice", ["x"], "x * Rain"; system="Bio")],
                          expressions=[expr("Rain", rain; system="Bio")],
                          transfers=[(name="Out", system="NF", from="NF.V", rate="Bio.Twice(2)", index_lists=[])])
    @test !rate("1 + time")
    @test rate("7")
    # A release is a path's own, a fixed weighing of what the path holds, only where the name is the path's.
    path = K.read_model_file(joinpath(@__DIR__, "..", "..", "..", "examples", "farfield.json"))["farfields"][1]
    rock = merge(path, K.JDict("name" => "Rock", "kd_m" => "0.01", "de_m" => "1e-6", "index_lists" => Any[]))
    into = (name="In", from="S", to="Rock", rate="0.1", index_lists=[])
    release(out; more...) = constant(farfields=[rock], compartments=[(name="S", initial="1", index_lists=[]), vault],
                                     transfers=[into, merge((name="Out", rate="Rock", multiply_by_donor=false, index_lists=[]), out)]; more...)
    @test release((from="Rock", to="S"))
    other = [expr("Rock", "V * V"; system="NF")]
    @test !release((system="NF", from="NF.V"); expressions=other)
    @test release((system="NF", from="Rock", to="S", rate="Let()"); functions=[fun("Let", [], "Rock")], expressions=other)
end

@testset "an initial condition reads the block that every other equation there would read, or is refused" begin
    from(initial; compartments=[], more...) =
        (systems=["NF", "Bio"], compartments=[(name="C", system="NF", initial=initial, index_lists=[]); compartments], more...)
    top = [par("Water", 5)]
    @test start_of(; from("Water"; parameters=top)...) == [5]
    changes(what) = "Initial condition cannot read '$what': its value changes over the run"
    own = expr("Water", "time"; system="NF")
    @test startswith(refused(; from("Water"; parameters=top, expressions=[own])...), changes("Water") * ". Only a parameter")
    @test startswith(refused(; from("Water"; parameters=top, compartments=[(name="Water", system="NF", initial="1", index_lists=[])])...),
                     "Initial condition cannot read 'Water': it is a compartment")
    @test startswith(refused(; from("Water"; parameters=top, lookups=[(name="Water", system="NF", points=[[0, 1], [10, 2]], index_lists=[])])...),
                     changes("Water") * ", being read from a table at the clock")
    @test startswith(refused(; from("Wtaer"; parameters=top)...), "Initial condition may only use parameters, numbers and expressions")
    @test endswith(refused(; from("Wtaer"; parameters=top)...), "'Wtaer' is not one of those in 'NF' or at the top level.")
    # A table that is called, at the value of a block, and at each index its own curve.
    @test start_of(; from("Curve(2) * 3"; lookups=[curve(10)])...) == [6]
    @test start_of(; from("Curve(A)"; lookups=[curve(10)], parameters=[par("A", 3)])...) == [3]
    @test start_of(index_lists=[(name="D", indices=["a", "b"])], compartments=[(name="C", initial="Curve(2)", index_lists=["D"])],
                   lookups=[merge(curve(10), (index_lists=["D"], entries=[(index=(D="b",), points=[[0, 0], [10, 100]])]))]) == [2, 20]
    # Through a function: what stands still in the function's sub-system may be read, what moves may not.
    bio(initial, rain) = from(initial; functions=[fun("F", ["x"], "x * Rain"; system="Bio")],
                              expressions=[expr("Rain", rain; system="Bio"), expr("A", "Bio.F(2)")])
    @test start_of(; bio("Bio.F(2)", "6")...) == start_of(; bio("A", "6")...) == [12]
    @test startswith(refused(; bio("A", "6 + time")...), changes("A"))
    @test startswith(refused(; bio("Bio.F(2)", "6 + time")...), changes("Rain"))
end

@testset "a function shares its names with the other blocks, and what is wrong with a call is said" begin
    f = fun("F", ["x"], "x * 2"; system="Bio")
    @test values_of("A"; systems=["Bio"], functions=[f], expressions=[expr("A", "Bio.F(3)")]) == [6, 6, 6]
    @test startswith(refused(systems=["Bio"], functions=[f], expressions=[expr("A", "F(3)")]), "Unknown function 'F' in \"F(3)\"")
    # Two of one name, each with its own number of arguments.
    two = (systems=["Bio"], functions=[f, fun("F", ["x", "y"], "x * y")], expressions=[expr("A", "F(3, 4)"), expr("B", "F(3)"; system="Bio")])
    @test (values_of("A"; two...)[1], values_of("Bio.B"; two...)[1]) == (12, 6)
    # Hidden by a block of another kind; and read, or called, as what it is not.
    @test refused(systems=["Bio"], functions=[fun("F", ["x"], "x")], parameters=[par("F", 3; system="Bio")],
                  expressions=[expr("A", "F(2)"; system="Bio")]) ==
          "'F' has a value and is not a function, so it is not called as in \"F(2)\". To multiply it by what is in the brackets, write F * (…)."
    @test refused(systems=["Bio"], functions=[fun("F", ["x", "y"], "x * y"; system="Bio")], parameters=[par("F", 3)],
                  expressions=[expr("A", "F * 2"; system="Bio")]) ==
          "'F' is a function, so it has no value of its own: call it, as F(x, y)."
    # One that is switched off is there.
    @test refused(functions=[fun("F", ["x"], "x"; enabled=false)], expressions=[expr("A", "F(2)")]) ==
          "'F' is disabled, so it has no value for this equation to read. Enable 'F', or disable this block as well."
end

end # module
