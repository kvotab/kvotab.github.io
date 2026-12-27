# Running a model many times over its distributions: the Python package's
# `kompartment/engine/probabilistic.py` (the application's
# `src/sim/probabilistic.js`), with the realisations shared out between
# Julia's threads rather than between processes.
#
# A probabilistic run draws a value for every distributed parameter (and every
# lookup point that carries a spread) per realisation, integrates the model
# again, and keeps the series asked for -- every realisation of them, because
# a band is read off all of them.
#
# **Built once, integrated many times.** The model is built and compiled once;
# each thread runs its share of the realisations on a copy of the built system
# of its own (`clone_system`, which shares the compiled code), rewriting the
# parameters the compiled code reads and working the invariant algebra out
# again for each. **The design is drawn whole** before any realisation runs:
# Latin hypercube is a statement about a whole column, and each input draws
# from a stream named after it, so any number of threads gives the same
# answer, to the last bit, as one; each realisation's numbers are those it has
# in a serial run, and in the Python package's.
#
# Besides a sample, a *tornado* (every input swung alone to a low and a high
# probability) and a global sensitivity design (`gsa=`, the points of one of
# the methods in ../stats/gsa_design.jl) run the same way. What a design is
# read for -- its indices -- is the page's, or the Python package's: here, its
# runs.
#
# Python's names, and these:
#
#     m.run_probabilistic(iterations, seed=, latin=, varied=, keep=, workers=,
#                         on_progress=, progress=, large=, range_=, tornado=, gsa=,
#                         most_bytes=, asked_bytes=)
#     run_probabilistic(m, iterations; seed, latin, varied, keep, threads,
#                       on_progress, progress, large, range, tornado, gsa,
#                       most_bytes, asked_bytes)
#
# `workers` (processes) is `threads` here; `range_` (a 0-based, end-exclusive
# pair) is `range`, a range of realisation numbers counted from 1; `compiled`
# has no counterpart (every model here is compiled).

const PROB_MOST_BYTES = 1073741824
const PROB_MOST_BYTES_ASKED = 4 * 1073741824
const _PB_MIN_VALUE = 5e-324

"""Anything but an input: not a parameter, not a lookup table."""
can_be_endpoint(kind) = !(kind == "parameter" || kind == "lookup")

"""`String(v)`, for a name or a group a model file gives."""
_pb_py_str(v) = v isa AbstractString ? String(v) : js_text(v)

"""Python's `max(a, b)` and `min(a, b)`: the first unless the second is strictly beyond it."""
_pb_pymax(a::Float64, b::Float64) = b > a ? b : a
_pb_pymin(a::Float64, b::Float64) = b < a ? b : a

"""The correlation group a plan entry's distribution belongs to, or `nothing`."""
function sample_group(entry::AbstractDict)
    spec = get(entry, "spec", nothing)
    g = spec isa AbstractDict ? get(spec, "group", nothing) : nothing
    t = g === nothing ? "" : js_trim(_pb_py_str(g))
    return isempty(t) ? nothing : String(t)
end

"""A sampled input's name, as the application spells it: `Kd[I-129]`, `Q@500`, `k`."""
function sample_slot_name(entry::AbstractDict)
    index = get(entry, "index", nothing)
    idx = index isa AbstractDict ? collect(values(index)) : Any[]
    if isempty(idx)
        name = get(entry, "name", nothing)
        return (name === nothing || name == "") ? "" : _pb_py_str(name)
    end
    return "$(entry["name"])[$(join((_pb_py_str(v) for v in idx), "]["))]"
end

"""
    estimate(series, times, iterations, precision="double") -> (bytes, text)

The bytes a run of this shape holds (`double` while running, `float32` in a file).
"""
function estimate(series::Integer, times::Integer, iterations::Integer, precision::AbstractString="double")
    b = Int(series) * Int(times) * Int(iterations) * (precision == "float32" ? 4 : 8)
    text = b >= 1073741824 ? @sprintf("%.1f GB", b / 1073741824) :
           b >= 1048576 ? "$(round(Int, b / 1048576)) MB" : "$(max(1, round(Int, b / 1024))) kB"
    return (bytes=b, text=text)
end

"""
`"float32"` when a run of this shape would hold more than `most` bytes as
doubles (a gigabyte, what a tab may hold), else `"double"`.
"""
hold_precision(series::Integer, times::Integer, iterations::Integer, most::Integer=PROB_MOST_BYTES) =
    estimate(series, times, iterations).bytes > most ? "float32" : "double"

"""A Poisson process's occurrence times between two times, drawn from `stream`."""
function sample_occurrences(rate::Float64, frm::Float64, until::Float64, stream::Mulberry32; most::Int=10000)
    out = Float64[]
    (rate > 0 && until > frm) || return out
    t = frm
    while true
        u = next_uniform!(stream)
        t += (-js_log(u > 0 ? u : _PB_MIN_VALUE)) / rate
        t >= until && break
        push!(out, t)
        length(out) >= most && break
    end
    return out
end

"""
    sampling_plan(project, sys=build_system(project)) -> Vector{JDict}

The distributions a model would sample, `[{"slot", "name", "index", "spec"}]`
(see `distributed_slots`), narrowed to the inputs `simulation.varied` names
when it names any that are there.
"""
function sampling_plan(project::Project, sys::System=build_system(project; jacobian=false))
    every = distributed_slots(sys)
    chosen = get(project.simulation, "varied", nothing)
    (chosen isa AbstractVector && !isempty(chosen)) || return every
    want = Set{Any}(chosen)
    kept = JDict[e for e in every if sample_slot_name(e) in want || e["name"] in want]
    return isempty(kept) ? every : kept
end

"""What every realisation of a run sets (`designFor`), the values of every one drawn at the start."""
struct SampleDesign
    plan::Vector{JDict}
    names::Vector{String}
    best::Vector{Float64}           # the model's own value of each input
    varies::Vector{Bool}
    iterations::Int
    values::Matrix{Float64}         # inputs × iterations: what realisation i draws for input k
    seed::Any
    stats::OrderedDict{String,Any}
    gsa_design::Any                 # a sensitivity design's own (`build_design`), or nothing
    tables::Vector{Any}             # the tables read whole per realisation (`realisation_tables`)
end
SampleDesign(plan, names, best, varies, iterations, values, seed, stats) =
    SampleDesign(plan, names, best, varies, iterations, values, seed, stats, nothing, Any[])
SampleDesign(plan, names, best, varies, iterations, values, seed, stats, gsa_design) =
    SampleDesign(plan, names, best, varies, iterations, values, seed, stats, gsa_design, Any[])
_pb_with_tables(d::SampleDesign, tables) =
    SampleDesign(d.plan, d.names, d.best, d.varies, d.iterations, d.values, d.seed, d.stats, d.gsa_design, tables)

is_tornado(d::SampleDesign) = haskey(d.stats, "tornado")
is_gsa(d::SampleDesign) = haskey(d.stats, "gsa")
"""Whether the points are designed -- a tornado's or a sensitivity design's -- rather than a sample."""
is_designed(d::SampleDesign) = is_tornado(d) || is_gsa(d)

"""
A tornado's two probabilities, from `true`, a dictionary or a named tuple, read as the
application reads them (`Number(tornado.low ?? 0.05)`): an end that is not there, or null,
is the default; any other is a number as JavaScript's `Number()` makes one -- text read
as a number where it is one, NaN where it is not.
"""
function _pb_tornado_ends(tornado)
    tornado === true && return (0.05, 0.95)
    get_(k) = tornado isa AbstractDict ? get(tornado, String(k), get(tornado, k, nothing)) :
              hasproperty(tornado, k) ? getproperty(tornado, k) : nothing
    end_(k, default) = (v = get_(k); v === nothing ? default : _pd_to_number(v))
    return (end_(:low, 0.05), end_(:high, 0.95))
end

"""
Whether a tornado, or a sensitivity design, is asked for: as the application asks, by any
value JavaScript takes for true -- an empty dictionary or named tuple too, and not 0, NaN
or the empty string.
"""
_pb_truthy_opt(x) = js_truthy(x)

"""
    design_for(project, sys; seed=1, iterations=100, latin=true, varied=nothing, tornado=nothing,
               gsa=nothing) -> SampleDesign

Every realisation's values, drawn whole: one column of uniforms per sampled
input on a stream named after it (or after its correlation group), Latin
hypercube or random, the correlations the model asks for put in by
Iman-Conover, each uniform read through its input's distribution. `varied`
holds every other input at its own value; `tornado` (`(low=0.05, high=0.95)`)
swings each varied input alone instead, and `gsa` (`Dict("method" => "sobol",
"options" => Dict("samples" => 500))`, or a named tuple) runs the points of a
sensitivity design.
"""
function design_for(project::Project, sys::System; seed=1, iterations=nothing, latin::Bool=true, varied=nothing,
                    tornado=nothing, gsa=nothing)
    tornado = _pb_truthy_opt(tornado) ? tornado : nothing
    gsa = _pb_truthy_opt(gsa) ? gsa : nothing
    plan = sampling_plan(project, sys)
    # The tables read whole per realisation (builder.jl): not in the plan. A curve per realisation is handed out by
    # its number, as a list read in order is (`_pb_apply!`), and a design that is not a sample holds them.
    tables = Vector{Any}(sys.builder.realisation_tables)
    dice = any(D -> D[:timing] == "poisson" && get(D.block, "sampled", nothing) !== false,
               sys.builder.disruption_layout)
    if isempty(plan) && !isempty(tables) && (tornado !== nothing || gsa !== nothing)
        what = tornado !== nothing ? "tornado swings" : "sensitivity design varies"
        throw(ArgumentError("No parameter in this model has a distribution, and a $what parameters: its tables " *
                            "read whole per realisation vary in a probabilistic run, and a design that is not a " *
                            "sample holds them at the model's own curves."))
    end
    if isempty(plan) && !((dice || !isempty(tables)) && tornado === nothing && gsa === nothing)
        what = tornado !== nothing ? "tornado swings" : "sensitivity design varies"
        tail = dice ? ", and a $what parameters; the disruptive events are what varies here, and they need " *
                      "a probabilistic run." :
               ", so every realisation would be the same run. Give a parameter one first, in its settings or on the " *
               "Inputs tab — or add a disruptive event that draws its occurrences."
        throw(ArgumentError("No parameter in this model has a distribution" * tail))
    end
    names = String[sample_slot_name(e) for e in plan]
    best = Float64[sys.P[e["slot"]+1] for e in plan]
    wanted = varied === nothing ? nothing : Set{String}(_pb_py_str(v) for v in varied)
    varies = Bool[wanted === nothing || names[k] in wanted for k in eachindex(plan)]
    # A table read whole varies by its name, `g` or `g [Cs-135]`, as an input does: one a partial run does not name
    # is held at its own curve.
    tables = Any[merge(t, (held=wanted !== nothing && !(t.where in wanted),)) for t in tables]
    if tornado !== nothing
        low, high = _pb_tornado_ends(tornado)
        swung = Int[k for k in eachindex(plan) if varies[k]]
        n = 2 * length(swung) + 1
        values = Matrix{Float64}(undef, length(plan), n)
        for i in 0:n-1, k in eachindex(plan)
            if i == 0 || swung[(i-1)÷2+1] != k
                values[k, i+1] = best[k]
            else
                # By size, where it is a list of values: twice an input, so put in order as it is asked for.
                values[k, i+1] = value_at_probability(as_distribution(plan[k]["spec"]), (i - 1) % 2 == 0 ? low : high, i)
            end
        end
        stats = OrderedDict{String,Any}("seed" => seed, "latin" => false, "sampled" => length(plan),
                                        "tornado" => OrderedDict{String,Any}("low" => low, "high" => high,
                                                                             "swung" => swung))
        return SampleDesign(plan, names, best, varies, n, values, seed, stats, nothing, tables)
    end
    gsa === nothing || return _pb_with_tables(_pb_gsa_design(project, plan, names, best, varies, seed, gsa), tables)
    count = iterations === nothing ? 100.0 : Float64(iterations)
    n = max(1, Int(floor(count + 0.5)))
    draws = Vector{Float64}[uniforms(n, stream_for(seed, something(sample_group(e), names[k])); latin=latin)
                            for (k, e) in enumerate(plan)]
    cp = correlation_pairs(project, names)
    problems = copy(cp.problems)
    grouped = Set{Int}(k for (k, e) in enumerate(plan) if sample_group(e) !== nothing)
    # A list of values read in order takes them by the realisation's number, whatever uniform it is given, so
    # nothing can be made to move with it.
    in_order = Set{Int}(k for (k, e) in enumerate(plan) if read_in_order(e["spec"]))
    fixes = " which already fixes its sample. The correlation was ignored."
    for pr in cp.pairs
        for (of, how) in ((grouped, "in a correlation group"), (in_order, "a list of values read in order"))
            (pr.a in of || pr.b in of) || continue
            push!(problems, "$(names[pr.a]) and $(names[pr.b]): $(names[pr.a in of ? pr.a : pr.b]) is $how," * fixes)
            break
        end
    end
    # Such lists in a group of nothing else go together as it is, each at the same place in its own. In one with
    # others in it they do not.
    together = OrderedDict{String,Vector{Int}}()
    for (k, e) in enumerate(plan)
        k in grouped && varies[k] && push!(get!(together, sample_group(e), Int[]), k)
    end
    for (g, ks) in together
        all(in(in_order), ks) && continue
        for k in ks
            k in in_order && push!(problems, "$(names[k]) and the rest of the group $g: $(names[k]) is a list of " *
                                             "values read in order," * fixes)
        end
    end
    alone(k) = !(k in grouped) && !(k in in_order)
    usable = [pr for pr in cp.pairs if varies[pr.a] && varies[pr.b] && alone(pr.a) && alone(pr.b)]
    corr = iman_conover(draws, usable, names, seed)
    # What moves with another input is read by rank, a list of values too.
    moved = setdiff(union(grouped, (pr.a for pr in usable), (pr.b for pr in usable)), in_order)
    values = Matrix{Float64}(undef, length(plan), n)
    for k in eachindex(plan)
        if varies[k]
            spec = plan[k]["spec"]
            _pb_draw!(values, k, ValueDrawer(k in moved ? as_distribution(spec) : spec), draws[k])
        else
            values[k, :] .= best[k]
        end
    end
    groups = OrderedDict{String,Vector{String}}()
    for (k, e) in enumerate(plan)
        g = sample_group(e)
        g === nothing || push!(get!(groups, g, String[]), names[k])
    end
    stats = OrderedDict{String,Any}("seed" => seed, "latin" => latin, "sampled" => length(plan),
                                    "correlated" => length(corr.columns), "correlationAdjusted" => corr.adjusted,
                                    "correlationProblems" => problems,
                                    "groups" => [OrderedDict{String,Any}("name" => g, "members" => m) for (g, m) in groups])
    # Which tables are read whole per realisation, and how many curves each has: fewer than the run's realisations,
    # and the first come round again.
    any(t -> !t.held, tables) && (stats["tables"] = [OrderedDict{String,Any}("name" => t.where, "rows" => length(t.rows),
                                                                             "pos" => t.pos) for t in tables if !t.held])
    return SampleDesign(plan, names, best, varies, n, values, seed, stats, nothing, tables)
end

"""
A sensitivity design's method and settings, from a dictionary or a named tuple, read as the
application reads `gsa.method` and `gsa.options ?? {}`: a design that names no method has an
undefined one (`_PD_MISSING`), which `build_design` refuses by that name.
"""
function _pb_gsa_spec(gsa)
    get_(k) = gsa isa AbstractDict ? get(gsa, String(k), get(gsa, k, _PD_MISSING)) :
              hasproperty(gsa, k) ? getproperty(gsa, k) : _PD_MISSING
    method = get_(:method)
    options = get_(:options)
    options isa NamedTuple && (options = Dict{String,Any}(String(k) => v for (k, v) in pairs(options)))
    return (method isa Symbol ? String(method) : method, _pd_truthy(options) ? options : nothing)
end

"""
A sensitivity design's points (`gsaDesignFor`): one factor per varied input, or
per correlation group (its members move together), a design of the method over
the factors, and each point's probabilities read through the inputs'
distributions. Shapley honours the correlations between factors through a
Gaussian copula, weakened towards none until they are consistent; the other
methods sample the factors independently, which the statistics say. A list of
values hands them out by realisation number or by their places in it, and a
design point has neither: here it is read by probability, as the distribution
it stands for (`as_distribution`).
"""
function _pb_gsa_design(project::Project, plan::Vector{JDict}, names::Vector{String}, best::Vector{Float64},
                        varies::Vector{Bool}, seed, gsa)
    method, options = _pb_gsa_spec(gsa)
    keys_ = String[]
    groups = Union{Nothing,String}[]
    members = Vector{Int}[]
    by_key = Dict{String,Int}()
    factor_of = zeros(Int, length(plan))     # 0: held
    for (k, e) in enumerate(plan)
        varies[k] || continue
        g = sample_group(e)
        key = g === nothing ? names[k] : g
        j = get!(by_key, key) do
            push!(keys_, key)
            push!(groups, g)
            push!(members, Int[])
            length(keys_)
        end
        push!(members[j], k)
        factor_of[k] = j
    end
    isempty(keys_) && throw(ArgumentError("Every sampled input is held, so a sensitivity design has nothing to vary."))
    cp = correlation_pairs(project, names)
    between = [pr for pr in cp.pairs
               if factor_of[pr.a] > 0 && factor_of[pr.b] > 0 && factor_of[pr.a] != factor_of[pr.b]]
    corr = nothing
    shrunk = 0.0
    if method == "shapley" && !isempty(between)
        K = length(keys_)
        R = zeros(K * K)
        for j in 0:K-1
            R[j*K+j+1] = 1.0
        end
        for pr in between
            a, b = factor_of[pr.a] - 1, factor_of[pr.b] - 1
            r = 2 * csin((_GD_PI * pr.r) / 6)
            R[a*K+b+1] = r
            R[b*K+a+1] = r
        end
        # Correlations given pair by pair need not be consistent with each
        # other. Shrunk towards independence until they are, and said.
        lam = 0.0
        while lam < 1
            S = Float64[(i - 1) % (K + 1) == 0 ? 1.0 : (1 - lam) * v for (i, v) in enumerate(R)]
            if gsa_cholesky(S, K) !== nothing
                corr = S
                shrunk = lam
                break
            end
            lam += 0.05
        end
    end
    drawn = Any[factor_of[k] > 0 ? as_distribution(e["spec"]) : e["spec"] for (k, e) in enumerate(plan)]
    # Of lists that go together the shortest, which has the longest way from one value to the next.
    listed = map(members) do ks
        lists = (_pd_prop(drawn[k], "values") for k in ks if _pd_prop(drawn[k], "kind") == "pg")
        lengths = Int[length(v) for v in lists if v isa AbstractVector && !isempty(v)]
        isempty(lengths) ? nothing : minimum(lengths)
    end
    design = build_design(method, keys_, options; seed, corr, listed)
    u = design["u"]::Matrix{Float64}
    n = Int(design["runs"])
    values = Matrix{Float64}(undef, length(plan), n)
    for (k, e) in enumerate(plan)
        f = factor_of[k]
        if f == 0
            values[k, :] .= best[k]
            continue
        end
        drawer = ValueDrawer(drawn[k])
        @inbounds for i in 1:n
            values[k, i] = draw_value(drawer, u[f, i], i - 1)
        end
    end
    stats = OrderedDict{String,Any}("seed" => seed, "latin" => false, "sampled" => length(plan),
        "gsa" => OrderedDict{String,Any}("method" => method, "options" => design["options"],
            # each factor's inputs by their place in the plan, counted from 1 (from 0 in a file)
            "factors" => [OrderedDict{String,Any}("key" => keys_[j], "group" => groups[j], "members" => members[j])
                          for j in eachindex(keys_)],
            "correlated" => length(between), "correlationsUsed" => corr !== nothing,
            "correlationShrunk" => shrunk, "correlationProblems" => cp.problems))
    return SampleDesign(plan, names, best, varies, n, values, seed, stats, design)
end

"""Input `k`'s value in every realisation, from its uniforms (`value_at_probability`, the reading
of its distribution worked out once)."""
function _pb_draw!(values::Matrix{Float64}, k::Int, drawer::ValueDrawer, u::Vector{Float64})
    @inbounds for i in eachindex(u)
        values[k, i] = draw_value(drawer, u[i], i - 1)
    end
    return values
end

"""
The value each input takes in realisations `frm` to `to - 1` (from 0), which is
what is set into the run and what it records (the application's `valueSet`):
the value drawn where it is a number; the model's own for an input that is
held; and, for a varied input whose draw is not a number (a gap in a list, a
word or a Boolean in one), the last value drawn before it that was, as one run
going through the realisations in order from the first holds it -- the model's
own where none was. Read off the design alone, so that a realisation is the
same run on whichever thread and in whichever range it runs, and replayed on
its own.
"""
function _pb_effective(design::SampleDesign, frm::Int, to::Int)
    nplan = length(design.plan)
    eff = Matrix{Float64}(undef, nplan, to - frm)
    for k in 1:nplan
        prev = design.best[k]
        if design.varies[k]
            # What the realisations before `frm` left it at.
            for j in frm:-1:1
                v = design.values[k, j]
                if isfinite(v)
                    prev = v
                    break
                end
            end
        end
        for c in 1:to-frm
            v = design.values[k, frm+c]
            if isfinite(v)
                prev = v
            elseif !design.varies[k]
                prev = design.best[k]
            end
            eff[k, c] = prev
        end
    end
    return eff
end

"""Sets one realisation's values into `sys`, ready to run: the parameters, the invariant algebra, the events' dice."""
function _pb_apply!(sys::System, design::SampleDesign, eff::Matrix{Float64}, column::Int, i::Int)
    P = sys.P
    for (k, e) in enumerate(design.plan)
        P[e["slot"]+1] = eff[k, column]
    end
    # A table read whole per realisation (builder.jl): realisation `i` takes curve `pos + i` of its rows, round again
    # past the last as a list read in order is. A tornado's points and a sensitivity design's are not realisations,
    # and hold it at the model's own curve, as a partial run holds one it does not vary.
    for t in design.tables
        row = is_designed(design) || t.held ? t.own : t.rows[mod(t.pos + i, length(t.rows))+1]
        for (j, slot) in enumerate(t.slots)
            P[slot+1] = row[j]
        end
    end
    evaluate_invariant!(sys)
    draw_disruptions!(sys, design.seed, i; sample=!is_designed(design))
    return sys
end

"""
A realisation's inputs as a build has them set (`_pb_apply!`), by the names they
go by in every build -- each input of the design by `sample_slot_name`, each
table read whole per realisation by where it is -- for another build to set
(`_pb_set_inputs!`): a part of the model, built with the other materials
switched off, has its slots elsewhere, and some not at all.
"""
function _pb_inputs_of(sys::System, design::SampleDesign)
    values = Pair{String,Float64}[sample_slot_name(e) => sys.P[e["slot"]+1] for e in design.plan]
    tables = Pair{String,Vector{Float64}}[String(t.where) => Float64[sys.P[slot+1] for slot in t.slots] for t in design.tables]
    return (values=values, tables=tables)
end

"""
The inputs set in `sys` by name -- each it has; one it has not is of a part it
is not -- the invariant algebra worked out again, and realisation `i`'s events
drawn from `seed` (`sample=false`: a designed run's, which draw none), as
`_pb_apply!` sets a whole build: so a part of the model is set as the whole was.
"""
function _pb_set_inputs!(sys::System, inputs, seed, i::Integer; sample::Bool=true)
    # Every input the build could sample, whatever the run varies: the inputs are the design's.
    slots = Dict{String,Int}(sample_slot_name(e) => Int(e["slot"]) for e in distributed_slots(sys))
    P = sys.P
    for (name, value) in inputs.values
        slot = get(slots, name, nothing)
        slot === nothing || (P[slot+1] = value)
    end
    tables = Dict{String,Vector{Int}}(String(t.where) => t.slots for t in sys.builder.realisation_tables)
    for (where, row) in inputs.tables
        s = get(tables, where, nothing)
        s === nothing && continue
        for j in 1:min(length(s), length(row))
            P[s[j]+1] = row[j]
        end
    end
    evaluate_invariant!(sys)
    draw_disruptions!(sys, seed, i; sample)
    return sys
end

"""This realisation's occurrences (`i` counted from 0) of every random event that draws them."""
function draw_disruptions!(sys::System, seed, i::Integer; sample::Bool=true)
    for D in sys.builder.disruption_layout
        index = D[:index]
        if D[:timing] != "poisson" || get(D.block, "sampled", nothing) === false || !sample
            set_disruption!(sys, index, false)
            continue
        end
        setting = D[:setting]
        slot_of(key) = haskey(setting, key) ? setting[key].base : nothing
        rate_slot, from_slot, until_slot = slot_of("rate"), slot_of("from"), slot_of("until")
        fixed(slot) = slot === nothing || sys.slot_class[slot+1] == 0
        if !fixed(rate_slot) || !fixed(from_slot) || !fixed(until_slot)
            set_disruption!(sys, index, false)
            continue
        end
        rate = rate_slot === nothing ? NaN : slot_value(sys, rate_slot)
        frm = from_slot === nothing ? sys.start_time : slot_value(sys, from_slot)
        until = until_slot === nothing ? sys.end_time : slot_value(sys, until_slot)
        stream = stream_for(seed, "$(D[:q])#occurrences#$i")
        times = sample_occurrences(rate, _pb_pymax(frm, sys.start_time), _pb_pymin(until, sys.end_time), stream)
        set_disruption!(sys, index, true, times)
    end
end

# --- what a run keeps ----------------------------------------------------------------------

"""
    ProbabilisticResults

What a probabilistic run kept: every realisation of each kept series, the
value each input took in each, and the statistics read off them.

- `t`: the output times every realisation was reported on;
- `outputs`: the kept series' descriptors (`"label"`, `"block"`, `"kind"`, ...);
- `values`: one matrix per kept series, realisations × times (row `i` is
  realisation `i`; a failed realisation's row is NaN), `Float64`, or
  `Float32` when a run of this shape would hold more than a gigabyte;
- `samples`: inputs × realisations, the value each sampled input took: the
  value drawn, or where that was no number, the one held over from a
  realisation before (`_pb_effective`);
- `plan`, `names`: the sampled inputs (`"slot"` from 0, `"name"`, `"index"`,
  `"spec"`) and their names as the application spells them (`Kd[I-129]`);
- `inputs`: the varied parameters as series, `"output"` a descriptor and `"k"`
  its row of `samples`;
- `ran`: 1 per realisation that ran, 0 where it failed;
- `iterations`, `range` (the realisation numbers held, from 1: all of them
  unless a `range` was asked for);
- `precision` (`"double"` or `"float32"`), `stats` (`"failed"`, `"trouble"`,
  `"ms"`, `"seed"`, `"latin"`, `"sampled"`, `"correlated"`,
  `"correlationAdjusted"`, `"correlationProblems"`, `"groups"`, `"threads"`;
  a tornado's `"tornado" => {"low", "high", "swung"}`; a sensitivity design's
  `"gsa" => {"method", "options", "factors", "correlated", ...}`, a factor's
  `"members"` its inputs by their place in `plan`; inputs counted from 1);
- `gsa_design`: a sensitivity design's own (`build_design`: `"u"`, each
  factor's probability at each run, and the method's layout), or nothing;
- `own_t`, `own_values`: with `own_times`, each realisation's own times -- the
  solver's steps and the output times, as its run reports them -- and its kept
  series at them (a matrix of kept series × times per realisation; a failed
  realisation has the output times, and NaN at them); `nothing` without it.
"""
mutable struct ProbabilisticResults{T<:AbstractFloat}
    t::Vector{Float64}
    outputs::Vector{JDict}
    values::Vector{Matrix{T}}
    samples::Matrix{Float64}
    plan::Vector{JDict}
    names::Vector{String}
    inputs::Vector{JDict}
    ran::Vector{UInt8}
    iterations::Int
    range::UnitRange{Int}
    precision::String
    stats::OrderedDict{String,Any}
    project::Project
    gsa_design::Any
    own_t::Union{Nothing,Vector{Vector{Float64}}}
    own_values::Union{Nothing,Vector{Matrix{T}}}
end

Base.show(io::IO, r::ProbabilisticResults) =
    print(io, "<ProbabilisticResults: ", r.iterations, " runs, ", length(r.outputs), " series kept, ", length(r.plan),
          " inputs, ", get(r.stats, "failed", 0), " failed>")

"""The kept series' labels."""
labels(r::ProbabilisticResults) = String[o["label"] for o in r.outputs]

function _pb_index(r::ProbabilisticResults, label)
    label isa Integer && return Int(label)
    for (k, o) in enumerate(r.outputs)
        o["label"] == label && return k
    end
    throw(KeyError("No kept series labelled '$label'"))
end

"""Every realisation of one kept series (by label or position): a matrix of realisations × times."""
realisations(r::ProbabilisticResults, label) = r.values[_pb_index(r, label)]
Base.getindex(r::ProbabilisticResults, label) = realisations(r, label)

"""Whether each realisation was kept on its own times too (`own_times`)."""
on_own_times(r::ProbabilisticResults) = r.own_t !== nothing

"""Realisation `i`'s own times (from 1 among those held): the output times without `own_times`."""
times_of(r::ProbabilisticResults, i::Integer) = r.own_t === nothing ? r.t : r.own_t[i]

"""
One kept series (by label or position) in realisation `i` (from 1 among those
held) at its own times (`times_of`): its row of `realisations` without
`own_times`.
"""
function own_series(r::ProbabilisticResults, label, i::Integer)
    w = _pb_index(r, label)
    r.own_values === nothing && return r.values[w][i, :]
    return r.own_values[i][w, :]
end

"""The values one sampled input took, by its name (`Kd[Cs-137]`)."""
function sample(r::ProbabilisticResults, name::AbstractString)
    k = findfirst(==(name), r.names)
    k === nothing && throw(KeyError("No sampled input named '$name'"))
    return r.samples[k, :]
end

# --- the run ---------------------------------------------------------------------------------

"""The caller's `keep`: nothing (every endpoint), a function `(name, descriptor) -> Bool`, or names."""
function _pb_keep_fn(keep)
    keep === nothing && return nothing
    keep isa Function && return keep
    names = keep isa AbstractString ? Set{String}([keep]) : Set{String}(_pb_py_str(k) for k in keep)
    return (name, o) -> name in names || get(o, "label", nothing) in names
end

"""What a descriptor is kept by: its block, else its label."""
function _pb_keep_name(o::AbstractDict)
    b = get(o, "block", nothing)
    (b === nothing || b == "") || return b
    l = get(o, "label", nothing)
    return (l === nothing || l == "") ? "" : l
end

"""
What holds an amount, among a run's outputs: what a sub-system's total is the sum
of -- its compartments, its waste packages' inventories (the series of kind
`waste_package` is a set's release, a rate), and each far-field path's whole
inventory (not its cells as well, which are in it). The application's `HELD_KINDS`.
"""
const HELD_KINDS = ("compartment", "waste_inventory", "farfield_inventory")

"""The kind of a series a sample keeps for a sub-system (`held_sums`): its block is the path."""
const SUMMED_KIND = "system"

"""How many of a sum's parts are read at once (`series_many`)."""
const _PB_SUM_BATCH = 256

"""How often `on_part` hears how far the realisations being solved have got, at most: seconds between two calls."""
const _PB_PART_EVERY = 0.1

"""
    grid_share(grid, at) -> Float64

How far along a realisation is that its solver has taken to `at`: the share of
the output times it has passed, as the application's bar reads a run
(`gridShare`). Not its share of the span, which on an assessment's grid -- a few
times a year at first, every thousand years at the end -- stands still for most
of the time it takes.
"""
function grid_share(grid::AbstractVector{Float64}, at::Real)
    isfinite(at) || return 0.0
    return (searchsortedlast(grid, Float64(at))) / max(1, length(grid))
end

"""
    held_sums(keep, outs) -> Vector{Tuple{JDict,Vector{Int}}}

What a sample keeps of a sub-system named in `keep` -- a list of names in which a
name that is no block's but a sub-system's path stands for all the sub-system
holds: what holds an amount inside it (`HELD_KINDS`), added up in each
realisation, one sum for each unit and index of its parts, as one series of the
sub-system's own (`SUMMED_KIND`, its block the path), and its parts (positions in
`outs`, from 1). The application's `heldSums`: the same groups, the same
descriptors, the parts in the same order. None for a `keep` that is no list of
names, and for a name that is a block's, which is kept as it is.
"""
function held_sums(keep, outs::AbstractVector)
    groups = Tuple{JDict,Vector{Int}}[]
    (keep === nothing || keep isa Function || keep isa AbstractString) && return groups
    named = Set{Any}(get(o, "block", nothing) for o in outs)
    seen = Set{String}()
    for path in keep
        (path isa AbstractString && !isempty(path)) || continue
        p = String(path)
        p in seen && continue
        push!(seen, p)
        p in named && continue
        head = p * "."
        by_key = Dict{Any,Int}()
        for (k, o) in enumerate(outs)
            b = get(o, "block", nothing)
            (get(o, "kind", nothing) in HELD_KINDS && b isa AbstractString && startswith(b, head)) || continue
            # `JSON.stringify([o.unit ?? '', o.dims ?? [], o.index ?? null])`.
            unit, dims, index = get(o, "unit", nothing), get(o, "dims", nothing), get(o, "index", nothing)
            key = (unit === nothing ? "" : unit, dims === nothing ? Any[] : Any[d for d in dims],
                   index === nothing ? nothing : Any[v for v in index])
            g = get(by_key, key, 0)
            if g == 0
                push!(groups, (_pb_summed_output(p, o), Int[]))
                g = by_key[key] = length(groups)
            end
            push!(groups[g][2], k)
        end
    end
    return groups
end

"""The series a sum of a sub-system's parts is kept as: the path for its block, and the
index and unit its parts share (the application's `summedOutput`)."""
function _pb_summed_output(path::String, part::AbstractDict)
    index = get(part, "index", nothing)
    idx = index isa AbstractVector ? Any[v for v in index] : nothing
    dims = get(part, "dims", nothing)
    unit = get(part, "unit", nothing)
    o = JDict()
    o["kind"] = SUMMED_KIND
    o["block"] = path
    o["nuclide"] = get(part, "nuclide", nothing)
    o["index"] = idx
    o["dims"] = dims === nothing ? Any[] : Any[d for d in dims]
    # `${path} [${index.join(', ')}]`, a gap where an index is none.
    o["label"] = idx === nothing || isempty(idx) ? path :
                 string(path, " [", join((v === nothing ? "" : js_string(v) for v in idx), ", "), "]")
    o["unit"] = unit === nothing ? "" : unit
    o["source"] = "S"
    return o
end

"""
A realisation's sums (`held_sums`) into the matrices after the `nk` kept series, at
column `col`: each sum's parts read a batch at a time and added in their order, in
double, from nought -- the application's sum, to the bit -- onto the sample's grid
as a kept series is read. With `own` (the realisation's matrix on its own times,
`own_times`), every row of the run as well.
"""
function _pb_take_sums!(values::Vector{Matrix{T}}, res::Results, outs::AbstractVector, sums, nk::Int, col::Int,
                        grid::Vector{Float64}, own=nothing) where {T}
    isempty(sums) && return nothing
    times = length(grid)
    t = res.t
    n = own === nothing ? min(times, length(t)) : length(t)
    rows = own !== nothing ? _pb_grid_rows(t, grid) :
           length(t) == times ? nothing : Int[min(searchsortedfirst(t, g), length(t)) for g in grid]
    acc = zeros(Float64, own === nothing && rows !== nothing ? times : n)
    for (g, (_, members)) in enumerate(sums)
        fill!(acc, 0.0)
        for m in 1:_PB_SUM_BATCH:length(members)
            for c in series_many(res, outs[members[m:min(end, m + _PB_SUM_BATCH - 1)]])
                if own === nothing && rows !== nothing
                    @inbounds for j in eachindex(acc)
                        acc[j] += c[rows[j]]
                    end
                else
                    @inbounds for j in eachindex(acc)
                        acc[j] += c[j]
                    end
                end
            end
        end
        M = values[nk + g]
        if own === nothing
            @inbounds for j in 1:times
                M[j, col] = acc[j]
            end
        else
            @inbounds for j in 1:times
                M[j, col] = acc[rows[j]]
            end
            @inbounds for j in 1:n
                own[nk + g, j] = acc[j]
            end
        end
    end
    return nothing
end

"""Where each kept series is read from: a state or a sum of states, an algebraic slot or a sum
of them, a parameter (indices from 1), or a derived series (by position in `kept`)."""
struct _PBTake
    y_one::Vector{Tuple{Int,Int}}
    y_sum::Vector{Tuple{Int,Vector{Int}}}
    x_one::Vector{Tuple{Int,Int}}
    x_sum::Vector{Tuple{Int,Vector{Int}}}
    p_one::Vector{Tuple{Int,Int}}
    derived::Vector{Int}
    staged::Vector{Int}          # the states' and the algebraic slots' series, by position
end

function _PBTake(kept::Vector{JDict})
    take = _PBTake(Tuple{Int,Int}[], Tuple{Int,Vector{Int}}[], Tuple{Int,Int}[], Tuple{Int,Vector{Int}}[],
                   Tuple{Int,Int}[], Int[], Int[])
    for (w, o) in enumerate(kept)
        source = o["source"]
        if source == "P"
            push!(take.p_one, (w, o["offset"] + 1))
        elseif source == "D"
            push!(take.derived, w)
        else
            if haskey(o, "offsets")
                push!(source == "y" ? take.y_sum : take.x_sum, (w, Int[off + 1 for off in o["offsets"]]))
            else
                push!(source == "y" ? take.y_one : take.x_one, (w, o["offset"] + 1))
            end
            push!(take.staged, w)
        end
    end
    return take
end

"""The room `_pb_take!` works a realisation out in: a kept series per row, a time per column."""
_pb_take_buffer(kept::Vector{JDict}, grid::Vector{Float64}) = Matrix{Float64}(undef, length(kept), length(grid))

"""
One realisation's kept series, onto the sample's grid, into column `col` of each
matrix: each output time's state read once for every series that reads it, and
the algebraic slots worked out once per time -- the numbers `series_many` gives.
They are gathered a time at a time in `buf` (`_pb_take_buffer`) and written out a
series at a time: the matrices are large and alike, so the same time of every
series would fall in the same few cache lines' sets and push each other out.
"""
function _pb_take!(values::Vector{Matrix{T}}, res::Results, kept::Vector{JDict}, take::_PBTake, col::Int,
                   grid::Vector{Float64}, buf::Matrix{Float64}) where {T}
    # `values` hold a realisation per column while the run goes (times by realisations), so a
    # realisation's series is one contiguous write; `_pb_run` turns them round at the end.
    times = length(grid)
    # Reported at times besides the grid's: the series worked out whole, every row, and read at
    # the grid's.
    length(res.t) == times || return _pb_take_rows!(values, res, kept, col, grid)
    sys = res.system
    P = sys.P
    for (w, s) in take.p_one
        M = values[w]
        v = P[s]
        @inbounds for j in 1:times
            M[j, col] = v
        end
    end
    if !isempty(take.y_one) || !isempty(take.y_sum)
        @inbounds for j in 1:times
            y = res.y[j]
            for (w, s) in take.y_one
                buf[w, j] = y[s]
            end
            for (w, ss) in take.y_sum
                acc = 0.0
                for s in ss
                    acc += y[s]
                end
                buf[w, j] = acc
            end
        end
    end
    if !isempty(take.x_one) || !isempty(take.x_sum)
        # As `algebraic_rows`: the passes at each time, with the run's histories.
        keep = run_state(sys)
        restore_run_state!(sys, res.run_state)
        X = sys.X
        try
            @inbounds for j in 1:times
                t, y = res.t[j], res.y[j]
                at_instant!(sys, t, y)
                sys.step(t, y, X, P, sys.data)
                for (w, s) in take.x_one
                    buf[w, j] = X[s]
                end
                for (w, ss) in take.x_sum
                    acc = 0.0
                    for s in ss
                        acc += X[s]
                    end
                    buf[w, j] = acc
                end
            end
        finally
            restore_run_state!(sys, keep)
            sys.clock_at = NaN
        end
    end
    for w in take.staged
        M = values[w]
        @inbounds for j in 1:times
            M[j, col] = buf[w, j]
        end
    end
    if !isempty(take.derived)
        for (w, c) in zip(take.derived, series_many(res, kept[take.derived]))
            M = values[w]
            @inbounds for j in 1:times
                M[j, col] = c[j]
            end
        end
    end
    return nothing
end

"""`_pb_take!` for a run reported at times besides the grid's: every series over every row,
read at the first row at or after each grid time."""
function _pb_take_rows!(values::Vector{Matrix{T}}, res::Results, kept::Vector{JDict}, col::Int,
                        grid::Vector{Float64}) where {T}
    times = length(grid)
    t = res.t
    rows = Int[min(searchsortedfirst(t, g), length(t)) for g in grid]
    for (w, c) in enumerate(series_many(res, kept))
        M = values[w]
        @inbounds for j in 1:times
            M[j, col] = c[rows[j]]
        end
    end
    return nothing
end

"""
The row of a run on its own times (spacing `both`) that each output time was
reported at: the nearest to it, which is the time itself unless an output time
before it is within the run's merging tolerance of it (1e-9 of it,
`merge_steps`) and is the row of both.
"""
function _pb_grid_rows(t::AbstractVector{Float64}, grid::Vector{Float64})
    rows = ones(Int, length(grid))
    isempty(t) && return rows
    n = length(t)
    for (j, g) in enumerate(grid)
        r = searchsortedfirst(t, g)
        if r > n || (r > 1 && g - t[r-1] < t[r] - g)
            r -= 1
        end
        rows[j] = r
    end
    return rows
end

"""
One realisation on its own times (`own_times`): every kept series over every row
of its run -- the solver's steps and the output times -- into `own_values[col]`
(kept series × times), the times into `own_t[col]`, and the rows at the output
times into column `col` of each matrix, as a run on the grid would have them.
"""
function _pb_take_own!(values::Vector{Matrix{T}}, own_values::Vector{Matrix{T}}, own_t::Vector{Vector{Float64}},
                       res::Results, kept::Vector{JDict}, col::Int, grid::Vector{Float64}) where {T}
    t = res.t
    n = length(t)
    rows = _pb_grid_rows(t, grid)
    # Room for the sums too, which `_pb_take_sums!` writes after the kept series.
    mine = Matrix{T}(undef, length(values), n)
    for (w, c) in enumerate(series_many(res, kept))
        M = values[w]
        @inbounds for j in eachindex(grid)
            M[j, col] = c[rows[j]]
        end
        @inbounds for j in 1:n
            mine[w, j] = c[j]
        end
    end
    own_values[col] = mine
    own_t[col] = Float64[Float64(x) for x in t]
    return nothing
end

"""
    run_probabilistic(m, iterations=100; seed=1, latin=true, varied=nothing, keep=nothing,
                      threads=Threads.nthreads(), on_progress=nothing, progress=false,
                      large=false, range=nothing, tornado=nothing) -> ProbabilisticResults

Runs `iterations` realisations of a model (a `Model` or a `Project`) over its
distributions and keeps the series asked for.

`keep` says which: `nothing` for every endpoint (anything but an input), a list
of block names or labels, or a function `(name, descriptor) -> Bool`. A
sub-system's path in the list keeps what it holds added up in each realisation
(`held_sums`), as the application keeps a scene's shape that stands for it. Every
varied parameter is kept as its draws, in `samples`. `seed` and `latin`
(Latin hypercube, else random) are the sampling's; the model's own settings
are `simulation(m)["seed"]` and `simulation(m)["sampling"] == "latin"`.
`varied` holds every input it does not name at its own value. `tornado =
(low=0.05, high=0.95)` swings each input alone instead (see `run_tornado`), and
`gsa = (method="sobol", options=(samples=500,))` runs a sensitivity design's
points (see `run_gsa`).

The model is built once. `threads` threads share the realisations (at most
`Threads.nthreads()`; start Julia with `--threads`), each on a copy of the
built system of its own; the design is drawn whole first, so the answer does
not depend on how many. A failure in the first realisation fails the run (the
others stop); any other that fails is recorded -- its row NaN, `ran` 0,
`stats["failed"]` counted and the first five in `stats["trouble"]` -- and the
run goes on.

`on_progress(done, total)` is called after every realisation, from whichever
thread finished it, one call at a time and `done` rising. `on_part(done, total,
part)` is called as well while the realisations are solved, at most ten times a
second, one call at a time: how far along the ones being solved are between
them, in realisations -- each its share of the output times passed
(`grid_share`) -- so that a display moves while a realisation of minutes is
solved, as the application's bar does. Neither changes a number. `stopped()`,
where given, is asked by every realisation being solved at each of its progress
reports: true, it stops where it is rather than being solved to its end, the
others with it, and the run throws a `SolverError` of kind `aborted` once they
have. `progress=true`
draws a progress line on standard error (or on an `IO` passed as
`progress`). A run that would hold more than a gigabyte of doubles keeps
float32; past 1 GB even so it is refused unless `large=true` (4 GB). Those are
what a tab may hold; `most_bytes` and `asked_bytes` put other numbers in their
place -- the application's, drawn from this machine's memory, for a sample the
engine holds for its page. `range` runs only those realisations (numbers from
1) of the whole design.

`own_times=true` keeps each realisation on its own times as well, as its run
reports them with the output times spaced `both` -- the solver's steps and the
output times (any other spacing is refused) -- so that a peak between two output
times is seen where it is: `times_of(r, i)` and `own_series(r, label, i)` read
them, and `save` writes every realisation on them. The series at the output
times are kept too, read off the same rows, for the statistics and the bands.
The size a run is refused at speaks only for the output times: the steps come
on top, at most `2 * MAX_SOLVER_POINTS` of them per realisation, and every
state at each of them while a realisation runs.
"""
function run_probabilistic(m::Model, iterations=100; kw...)
    return run_probabilistic(project(m), iterations; kw...)
end

function run_probabilistic(project::Project, iterations=100; seed=1, latin::Bool=true, varied=nothing,
                           keep=nothing, threads::Integer=Threads.nthreads(), on_progress=nothing, progress=false,
                           large::Bool=false, range=nothing, tornado=nothing, gsa=nothing,
                           most_bytes::Integer=PROB_MOST_BYTES, asked_bytes::Integer=PROB_MOST_BYTES_ASKED,
                           own_times::Bool=false, on_part=nothing, stopped=nothing)
    started = time()
    line = nothing
    if progress !== false && progress !== nothing
        what = _pb_truthy_opt(tornado) || _pb_truthy_opt(gsa) ? "runs" : "realisations"
        line = ProgressLine(iterations isa Real ? Int(floor(Float64(iterations) + 0.5)) : 0; what=what,
                            io=progress === true ? stderr : progress)
    end
    tell = on_progress === nothing ? line :
           line === nothing ? on_progress : (done, total) -> (line(done, total); on_progress(done, total))
    local res
    try
        sys = build_system(project)
        design = design_for(project, sys; seed, iterations, latin, varied, tornado, gsa)
        line === nothing || set_total!(line, design.iterations)
        res = _pb_run(project, sys, design, keep, range, tell, large, started, threads, most_bytes, asked_bytes,
                      own_times; on_part=on_part, stopped=stopped)
    catch
        line === nothing || close_line!(line; stopped=true)
        rethrow()
    end
    line === nothing || close_line!(line; failed=Int(get(res.stats, "failed", 0)))
    return res
end

"""
    run_tornado(m; low=0.05, high=0.95, kw...) -> ProbabilisticResults

Every varied input swung alone to a low and a high probability, the rest held
at their own values: two runs per input and one central run (run 1).
"""
run_tornado(m; low=0.05, high=0.95, kw...) = run_probabilistic(m, nothing; tornado=(low=low, high=high), kw...)

"""
    run_gsa(m, method, options=nothing; kw...) -> ProbabilisticResults

The runs of a global sensitivity design: `method` one of `GSA_METHODS`'
(`"morris"`, `"sobol"`, `"efast"`, `"rbdfast"`, `"ff"`, `"dgsm"`, `"radial"`,
`"shapley"`), `options` its settings (`gsa_options`), the design drawn from
`seed` as the application draws it. The indices are read off the runs by the
page, or by the Python package's `gsa_table`.
"""
run_gsa(m, method, options=nothing; kw...) =
    run_probabilistic(m, nothing; gsa=Dict{String,Any}("method" => String(method), "options" => options), kw...)

"""The realisations a run holds, `frm` to `to - 1` counted from 0: all of them, or those `range` numbers (from 1)."""
function _pb_slice(range, iterations::Int)
    range === nothing && return (0, iterations)
    frm = max(0, min(iterations - 1, Int(round(first(range))) - 1))
    to = max(frm + 1, min(iterations, Int(round(last(range)))))
    return (frm, to)
end

function _pb_run(project::Project, sys::System, design::SampleDesign, keep, range, on_progress, large::Bool,
                 started::Float64, threads::Integer, most::Integer=PROB_MOST_BYTES,
                 asked::Integer=PROB_MOST_BYTES_ASKED, own_times::Bool=false; on_part=nothing, stopped=nothing)
    plan, iterations = design.plan, design.iterations
    if own_times && project.output_mode != "both"
        throw(ArgumentError("own_times keeps each realisation on its own times, the solver's steps and the output " *
                            "times, which a run reports with the output times spaced 'both' (this model's are " *
                            (project.output_mode == "solver" ? "the solver's steps alone" : "a grid") * ")"))
    end
    frm, to = _pb_slice(range, iterations)
    span = to - frm
    eff = _pb_effective(design, frm, to)
    # What each realisation ran with, recorded: a draw that is no number as the value held over.
    samples = copy(eff)

    # Which series there are is the built system's to say, so every realisation -- the first
    # with the rest -- runs on the threads.
    outs = outputs_of(sys, project)
    label_index = Dict{Any,JDict}()
    for o in outs
        haskey(label_index, o["label"]) || (label_index[o["label"]] = o)
    end
    keep_fn = _pb_keep_fn(keep)
    wanted = Int[k for (k, o) in enumerate(outs) if can_be_endpoint(get(o, "kind", nothing)) &&
                                                     (keep_fn === nothing || keep_fn(_pb_keep_name(o), o))]
    # And sums of others, after them: a sub-system named in `keep`, what it holds added up.
    sums = held_sums(keep, outs)
    nheld = length(wanted) + length(sums)
    column = Dict{Int,Int}()
    if !is_designed(design)
        for (k, e) in enumerate(plan)
            design.varies[k] && (column[e["slot"]] = k)
        end
    end
    inputs = JDict[JDict("output" => o, "k" => column[o["offset"]]) for o in outs
                   if o["source"] == "P" && haskey(column, o["offset"])]
    grid = time_grid(project)
    times = length(grid)
    precision = hold_precision(nheld, times, iterations, most)
    size_ = estimate(nheld, times, iterations, precision)
    if size_.bytes > (large ? asked : most)
        what = is_designed(design) ? "runs" : "realisations"
        fewer = is_tornado(design) ? "fewer inputs" : is_gsa(design) ? "a smaller design" : "fewer realisations"
        extra = precision == "float32" ? " even held as float32" : ""
        # `large` is offered where it would go ahead: not where it was given, nor past `asked`.
        how = !large && size_.bytes <= asked ?
              "; pass large=true to go ahead on a machine with the memory for it, or choose fewer endpoints, " *
              "or $fewer." :
              ", more than a run may hold with large=true or without; choose fewer endpoints, or $fewer."
        throw(ErrorException("$iterations $what of $nheld series over $times times is " *
                             "$(size_.text)$extra$how"))
    end
    kept = outs[wanted]
    T = precision == "float32" ? Float32 : Float64
    values = [Matrix{T}(undef, times, span) for _ in 1:nheld]
    take = _PBTake(kept)
    ran = ones(UInt8, span)
    # On their own times: an entry per realisation, each written by the thread that runs it.
    own = own_times ? (t=Vector{Vector{Float64}}(undef, span), values=Vector{Matrix{T}}(undef, span)) : nothing
    ntasks, failures = _pb_parallel!(values, ran, project, sys, design, eff, frm, to, kept, take, outs, label_index,
                                     grid, on_progress, threads, own; sums=sums, on_part=on_part, stopped=stopped)
    # A realisation per row, as the results hold them: each turned round in turn, so no more
    # than one series is held twice.
    for w in eachindex(values)
        values[w] = permutedims(values[w])
    end
    stats = OrderedDict{String,Any}("failed" => length(failures),
                                    "trouble" => String["realisation $(i + 1): $msg" for (i, msg) in failures[1:min(5, end)]],
                                    "ms" => 1000 * (time() - started))
    merge!(stats, design.stats)
    stats["threads"] = max(1, ntasks)
    held = isempty(sums) ? kept : vcat(kept, JDict[g[1] for g in sums])
    return ProbabilisticResults{T}(grid, held, values, samples, plan, design.names, inputs, ran, iterations,
                                   frm+1:to, precision, stats, project, design.gsa_design,
                                   own === nothing ? nothing : own.t, own === nothing ? nothing : own.values)
end

"""
A copy of a built system for another thread (`clone_system`), its analytic
Jacobian's far-field plans pointed at the copy's own paths. `clone_jacobian`
shares the plans, and a far-field plan holds the path it refreshes: shared, the
copies would refresh the first system's paths with their own slots, from
several threads at once.
"""
function _pb_clone(sys::System)
    c = clone_system(sys)
    j = c.jacobian
    (j isa JacobianInfo && j.analytic !== nothing) || return c
    an = j.analytic
    farf(p) = p isa SpecialPlan && (p.kind === :farfield || p.kind === :laplace)
    any(farf, an.plans) || return c
    own(p) = c.data.FARF[p.entry[:farf_index]+1]
    an.plans = Any[farf(p) && p.path === sys.data.FARF[p.entry[:farf_index]+1] ?
                   SpecialPlan(p.kind, p.entry, own(p), p.dst, p.terms) : p for p in an.plans]
    return c
end

"""
Realisations `frm + 1` to `to - 1` (from 0) shared out between threads, each on
a system of its own, taking the next realisation not yet taken as it finishes
one; with `own` (`(t=..., values=...)`, an entry per realisation, `own_times`)
each is run on its own times and kept on them as well. Returns how many threads
ran and the failures, by realisation.
"""
function _pb_parallel!(values::Vector{Matrix{T}}, ran::Vector{UInt8}, project::Project, sys::System,
                       design::SampleDesign, eff::Matrix{Float64}, frm::Int, to::Int, kept::Vector{JDict},
                       take::_PBTake, outs::Vector{JDict}, label_index, grid::Vector{Float64}, on_progress,
                       threads::Integer, own=nothing; sums=Tuple{JDict,Vector{Int}}[], on_part=nothing,
                       stopped=nothing) where {T}
    failures = Tuple{Int,String}[]
    span = to - frm
    span <= 0 && return (0, failures)
    ntasks = clamp(min(Int(threads), Threads.nthreads()), 1, span)
    next = Threads.Atomic{Int}(frm)
    stop = Threads.Atomic{Bool}(false)
    # Stopped (`stopped`), which is not a failure: said once every thread has let go.
    halted = Threads.Atomic{Bool}(false)
    first_failure = Ref{Any}(nothing)
    progress_lock = ReentrantLock()
    done = Ref(0)
    systems = System[sys]
    for _ in 2:ntasks
        push!(systems, _pb_clone(sys))
    end
    # How far along the realisation each task is solving has got (`on_part`), each
    # task writing its own; and when that was last said.
    shares = zeros(Float64, ntasks)
    last_part = Ref(0.0)
    function work(s::System, slot::Int)
        buf = _pb_take_buffer(kept, grid)
        pool = RowPool()
        hear = on_part === nothing && stopped === nothing ? nothing : (_fraction, at) -> begin
            # Stopped where it is, at its next report: a realisation of minutes is not
            # solved to its end for a run nobody wants any more.
            if stopped !== nothing && stopped()
                halted[] = true
                return false
            end
            on_part === nothing && return nothing
            shares[slot] = grid_share(grid, at)
            now_ = time()
            if now_ - last_part[] >= _PB_PART_EVERY
                lock(progress_lock) do
                    if now_ - last_part[] >= _PB_PART_EVERY
                        last_part[] = now_
                        on_part(done[], span, sum(shares))
                    end
                end
            end
            return nothing
        end
        while !stop[]
            i = Threads.atomic_add!(next, 1)
            i >= to && break
            row = i - frm + 1
            _pb_apply!(s, design, eff, row, i)
            message = nothing
            try
                # On its own times, the run reports the solver's steps besides the output times.
                r = run_project(project; system=s, on_grid=own === nothing, rows=pool, on_progress=hear)
                r.outputs_cache = outs
                r.label_index = label_index
                if own === nothing
                    _pb_take!(values, r, kept, take, row, grid, buf)
                    _pb_take_sums!(values, r, outs, sums, length(kept), row, grid)
                else
                    _pb_take_own!(values, own.values, own.t, r, kept, row, grid)
                    _pb_take_sums!(values, r, outs, sums, length(kept), row, grid, own.values[row])
                end
            catch e
                e isa InterruptException && rethrow()
                if halted[] || (stopped !== nothing && stopped())
                    # Stopped, not failed: the others stop too.
                    halted[] = true
                    stop[] = true
                    break
                end
                if i == frm
                    # A failure in the first realisation fails the run, and the others stop.
                    first_failure[] = e
                    stop[] = true
                    break
                end
                message = sprint(showerror, e)
            end
            if message !== nothing
                ran[row] = 0x00
                for M in values
                    M[:, row] .= T(NaN)
                end
                if own !== nothing
                    # The output times, and NaN at them.
                    own.t[row] = copy(grid)
                    own.values[row] = fill(T(NaN), length(values), length(grid))
                end
            end
            shares[slot] = 0.0
            lock(progress_lock) do
                message === nothing || push!(failures, (i, message))
                done[] += 1
                on_progress === nothing || on_progress(done[], span)
                on_part === nothing || on_part(done[], span, sum(shares))
            end
        end
        return nothing
    end
    tasks = [Threads.@spawn begin
                 try
                     work($s, $k)
                 catch e
                     stop[] = true
                     e
                 end
             end for (k, s) in enumerate(systems)]
    local errors
    try
        errors = [fetch(t) for t in tasks]
    catch
        # Interrupted while waiting: the threads finish the realisation each is on, and stop.
        stop[] = true
        foreach(t -> try wait(t) catch end, tasks)
        rethrow()
    end
    halted[] && throw(SolverError("aborted", "Simulation aborted", 0.0))
    for e in errors
        e === nothing || throw(e)
    end
    first_failure[] === nothing || throw(first_failure[])
    sort!(failures; by=first)
    return (ntasks, failures)
end

"""
    run_realisation(m, number; seed=1, iterations=100, latin=true, varied=nothing, tornado=nothing, gsa=nothing,
                    on_progress=nothing)

One realisation of a probabilistic run (`number` from 1), as an ordinary run:
`(results, number, iterations, values)`, `values` each input's
`(name, value, held)`. The inputs are set as the whole run sets them
(`_pb_effective`), on a system built for it: an input whose draw is not a number
holds the last value drawn for it before this realisation that was one -- the
model's own value where none was. `on_progress(fraction, t)` is the run's own
(`run_project`): how far along it is, and returning `false` stops it. It is
solved in the model's parts at once where a run of the model would be
(`run_whole_or_split`, `stats["split"]`), each part set by name as the whole
build was (`_pb_set_inputs!`).
"""
function run_realisation(m, number::Integer; seed=1, iterations=nothing, latin::Bool=true, varied=nothing,
                         tornado=nothing, gsa=nothing, on_progress=nothing)
    proj = m isa Project ? m : project(m)
    built = time()
    sys = build_system(proj)
    design = design_for(proj, sys; seed, iterations, latin, varied, tornado, gsa)
    i = min(design.iterations - 1, max(0, Int(number) - 1))
    eff = _pb_effective(design, i, i + 1)
    _pb_apply!(sys, design, eff, 1, i)
    # Solved in the model's parts at once where a run of the model would be, each part's
    # build set by name as the whole one is: on an assessment, a minute where whole it is several.
    inputs = _pb_inputs_of(sys, design)
    sample = !is_designed(design)
    results = run_whole_or_split(proj; on_progress, system=sys, build_ms=1000 * (time() - built),
                                 prepare=(part, _project) -> _pb_set_inputs!(part, inputs, design.seed, i; sample))
    tor = is_tornado(design)
    # Held: not varied, at the model's value in a tornado's point, or held over from
    # a realisation before, the draw being no number.
    values = [(name=design.names[k], value=eff[k, 1],
               held=!design.varies[k] || !isfinite(design.values[k, i+1]) || (tor && eff[k, 1] == design.best[k]))
              for k in eachindex(design.plan)]
    return (results=results, number=i + 1, iterations=design.iterations, values=values)
end

"""
    save(prob::ProbabilisticResults, path; want="all", time_origin=0.0, kwargs...) -> path

Writes a probabilistic run as the HDF5 result file the application's *Save →
Realisations* writes: every realisation (`want="all"`, float32), their mean
(`"mean"`) or one realisation by number (from 1). `time_origin` is subtracted
from the file's `/time` and nothing else. The other keyword arguments are
`probabilistic_tree`'s; the model named in the file is the run's own unless
`project=` says otherwise.
"""
function save(prob::ProbabilisticResults, path::AbstractString; want="all", time_origin::Real=0.0, kwargs...)
    tree = probabilistic_tree(prob, want; kwargs...)
    if time_origin != 0
        stamp = tree.children["time"]
        data = Float64.(stamp.data)
        counts = _pb_time_counts(tree)
        if counts === nothing
            data .-= Float64(time_origin)
        else
            # Realisations on times of their own: their times, and not the zeros after them.
            n = length(counts)
            for i in 1:n, j in 1:Int(counts[i])
                data[(j-1)*n+i] -= Float64(time_origin)
            end
        end
        stamp.data = data
    end
    write(path, write_hdf5(tree))
    return path
end

"""How many times each realisation of a file's tree has, when they have times of their own: the
attribute `n_times` of `/time`, or the dataset `/time_n_times`; `nothing` for one time axis."""
function _pb_time_counts(tree)
    stamp = tree.children["time"]
    (stamp.dims !== nothing && length(stamp.dims) == 2) || return nothing
    attrs = stamp.attrs
    if attrs !== nothing && haskey(attrs, "n_times")
        return Float64[Float64(c) for c in attrs["n_times"]]
    end
    listed = get(tree.children, "time_n_times", nothing)
    listed === nothing && return nothing
    return Float64[Float64(c) for c in listed.data]
end

# --- a line that says how far a long run has got -----------------------------------------------

"""
A progress line (the Python package's `ProgressLine`):

    Probabilistic run [#########---------------] 380/1000 realisations  38%  0:41, about 1:07 left

redrawn in place on a terminal, at most ten times a second, and written as a
line per tenth of the way elsewhere. The time left is the pace since the first
run finished, which also built the model.
"""
mutable struct ProgressLine
    total::Int
    what::String
    title::String
    io::IO
    in_place::Bool
    started::Float64
    done::Int
    first_at::Float64
    first_done::Int
    drawn::Float64
    width::Int
    tenth::Int
    closed::Bool
end

const _PL_BAR = 24
const _PL_REDRAW = 0.1

function ProgressLine(total::Integer; what="realisations", title="Probabilistic run", io::IO=stderr)
    line = ProgressLine(max(0, Int(total)), String(what), String(title), io, io isa Base.TTY, time(), 0, NaN, 0, 0.0,
                        0, 0, false)
    _pl_draw!(line)
    return line
end

"""`m:ss`, or `h:mm:ss` from an hour."""
function progress_clock(seconds::Real)
    s = max(0, round(Int, seconds))
    h, s = divrem(s, 3600)
    m, s = divrem(s, 60)
    return h > 0 ? @sprintf("%d:%02d:%02d", h, m, s) : @sprintf("%d:%02d", m, s)
end

function _pl_left(line::ProgressLine)
    (isnan(line.first_at) || line.done <= line.first_done || line.done >= line.total) && return nothing
    pace = (time() - line.first_at) / (line.done - line.first_done)
    return pace * (line.total - line.done)
end

function _pl_text(line::ProgressLine)
    n, total = line.done, line.total
    share = total > 0 ? n / total : 1.0
    fill = round(Int, _PL_BAR * share)
    text = "$(line.title) [$("#"^fill)$("-"^(_PL_BAR - fill))] $n/$total $(line.what) " *
           @sprintf("%3.0f%%", 100 * share) * "  $(progress_clock(time() - line.started))"
    left = _pl_left(line)
    return left === nothing ? text : "$text, about $(progress_clock(left)) left"
end

function _pl_write(line::ProgressLine, text::AbstractString)
    try
        print(line.io, text)
        flush(line.io)
    catch
    end
end

function _pl_draw!(line::ProgressLine)
    text = _pl_text(line)
    if line.in_place
        _pl_write(line, "\r" * text * " "^max(0, line.width - length(text)))
        line.width = length(text)
        line.drawn = time()
    elseif line.done == 0
        _pl_write(line, text * "\n")
    end
end

function set_total!(line::ProgressLine, total::Integer)
    line.total = max(0, Int(total))
    (line.in_place && !line.closed) && _pl_draw!(line)
    return line
end

function (line::ProgressLine)(done::Integer, total=nothing)
    line.closed && return
    total === nothing || (line.total = max(0, Int(total)))
    done = Int(done)
    done <= line.done && return
    now = time()
    if isnan(line.first_at)
        line.first_at = now
        line.first_done = done
    end
    line.done = done
    if line.in_place
        (now - line.drawn >= _PL_REDRAW || done >= line.total) && _pl_draw!(line)
        return
    end
    tenth = line.total > 0 ? (10 * done) ÷ line.total : 10
    if line.tenth < tenth < 10
        line.tenth = tenth
        _pl_write(line, _pl_text(line) * "\n")
    end
    return
end

function close_line!(line::ProgressLine; failed::Integer=0, stopped::Bool=false)
    line.closed && return
    line.closed = true
    took = progress_clock(time() - line.started)
    text = stopped ? "$(line.title) stopped after $(line.done) of $(line.total) $(line.what), $took" :
           "$(line.title): $(line.total) $(line.what) in $took" * (failed > 0 ? ", $failed failed" : "")
    if line.in_place
        _pl_write(line, "\r" * text * " "^max(0, line.width - length(text)) * "\n")
    else
        _pl_write(line, text * "\n")
    end
end
