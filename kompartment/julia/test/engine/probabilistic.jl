# Probabilistic runs bit for bit against the Python package's
# (tools/prob_fixtures.py): the named streams, the columns of uniforms, a value
# drawn from every kind of distribution, the normal CDF and quantile, the
# correlation pairs and Iman-Conover's permutations; then whole runs -- the
# sampling plan, every value drawn, every realisation of every series kept, the
# statistics and the failures -- with one thread and with every thread Julia
# was started with, which must give the same numbers.
#
# From kompartment/julia (the fixtures go to a scratch directory, never the repository):
#
#     PYTHONPATH=../python python3 tools/prob_fixtures.py <scratch>/prob
#     KOMPARTMENT_PROB_FIXTURES=<scratch>/prob julia --threads=8 --project=. test/engine/probabilistic.jl
#
# Without the fixtures only the first testset runs: what needs nothing but the
# bundled examples (progress, a slice of the design, a model with nothing to draw).

using Test
using Dates: DateTime
if !@isdefined(K)
    using Kompartment
    const K = Kompartment
end
# Checked against the Python package's own results, to the bit: the engine in parity mode.
K.set_parity!(true)

const PROB_FIXTURES = get(ENV, "KOMPARTMENT_PROB_FIXTURES", "")

_unhex(s::AbstractString) = parse(Float64, s)
_unhex(v::AbstractVector) = Float64[parse(Float64, s) for s in v]
_same(a::Float64, b::Float64) = a === b || (isnan(a) && isnan(b))
_same(a::AbstractVector, b::AbstractVector) = length(a) == length(b) && all(i -> _same(Float64(a[i]), Float64(b[i])), eachindex(a))
_first_diff(a, b) = (i = findfirst(i -> !_same(Float64(a[i]), Float64(b[i])), eachindex(a)); i === nothing ? nothing : (i, a[i], b[i]))

"""
A value as tools/prob_fixtures.py writes it: hex text, null for none (NaN), {"\$b": x} for a
Boolean or a text -- NaN here, since neither, handed out by a list, is a number to set into a run.
"""
function _drawn(v)
    v === nothing && return NaN
    v isa AbstractDict && return NaN
    return parse(Float64, v)
end

"""A statistic as tools/prob_fixtures.py writes it: {"\$f": hex} for a float."""
_plain(v) = v isa AbstractDict ? (haskey(v, "\$f") ? parse(Float64, v["\$f"]) : Dict(k => _plain(x) for (k, x) in v)) :
            v isa AbstractVector ? Any[_plain(x) for x in v] : v

"""
A failure's message as the Python package words it. The one difference is
not this port's: Python's runner writes an initial inventory that is not a
number as JSON would (`null`), where the application and Julia's runner write
JavaScript's `String()` of it (`Infinity`, `NaN`).
"""
_python_words(msg::AbstractString) = replace(msg, r"(starts at|works out to) (Infinity|-Infinity|NaN)" => s"\1 null")

"""The keyword arguments of a case, in Julia's names."""
function _options(o)
    kw = Dict{Symbol,Any}(:seed => o["seed"])
    haskey(o, "latin") && (kw[:latin] = o["latin"])
    haskey(o, "keep") && (kw[:keep] = String[k for k in o["keep"]])
    haskey(o, "varied") && (kw[:varied] = String[k for k in o["varied"]])
    haskey(o, "range_") && (kw[:range] = (o["range_"][1] + 1):o["range_"][2])
    haskey(o, "tornado") && (kw[:tornado] = (low=Float64(o["tornado"]["low"]), high=Float64(o["tornado"]["high"])))
    return kw
end

"""
Within `rtol` of the series' largest finite value, NaN where the other is NaN:
for a model with a far-field path, whose deterministic run is not yet the
Python engine's to the last bit (about 1e-8 apart on farfield.json).
"""
function _close(a::AbstractVector, b::AbstractVector, rtol::Float64)
    length(a) == length(b) || return false
    scale = maximum(abs, filter(isfinite, b); init=0.0)
    return all(i -> _same(Float64(a[i]), b[i]) || abs(a[i] - b[i]) <= rtol * scale, eachindex(a))
end

function _check_run(prob, fx; rtol::Float64=0.0)
    @test prob.iterations == fx["iterations"]
    @test prob.range == (fx["from"]+1):fx["to"]
    @test prob.precision == fx["precision"]
    @test prob.names == fx["names"]
    plan = fx["plan"]
    @test length(prob.plan) == length(plan)
    for (e, p) in zip(prob.plan, plan)
        @test e["slot"] == p["slot"]
        @test e["name"] == p["name"]
        @test collect(e["index"]) == collect(p["index"])
        @test K.json_text(e["spec"]; indent=0) == K.json_text(p["spec"]; indent=0)
    end
    # The design: every value drawn, for every input.
    @test size(prob.samples) == (length(plan), length(prob.range))
    for (k, row) in enumerate(fx["samples"])
        ok = _same(prob.samples[k, :], _unhex(row))
        ok || @info "$(fx["name"]): input $(prob.names[k]) drawn differently" _first_diff(prob.samples[k, :], _unhex(row))
        @test ok
    end
    @test _same(prob.t, _unhex(fx["t"]))
    @test [o["label"] for o in prob.outputs] == [o["label"] for o in fx["outputs"]]
    @test [o["kind"] for o in prob.outputs] == [o["kind"] for o in fx["outputs"]]
    # What the fixtures keep of each descriptor; a sum of a sub-system's parts (`held_sums`) is read from
    # no one slot, and has no offset.
    @test [Any[get(o, k, nothing) for k in ("block", "source", "offset")] for o in prob.outputs] ==
          [Any[get(o, k, nothing) for k in ("block", "source", "offset")] for o in fx["outputs"]]
    # Every realisation of every series, realisation-major as Python holds them.
    for (w, flat) in enumerate(fx["values"])
        M = prob.values[w]
        got = vec(permutedims(M))
        ok = rtol == 0 ? _same(got, _unhex(flat)) : _close(got, _unhex(flat), rtol)
        ok || @info "$(fx["name"]): $(prob.outputs[w]["label"]) differs" _first_diff(got, _unhex(flat))
        @test ok
    end
    @test [(i["output"]["label"], i["output"]["offset"], i["k"]) for i in prob.inputs] ==
          [(i["label"], i["offset"], i["k"] + 1) for i in fx["inputs"]]
    @test Int.(prob.ran) == fx["ran"]
    st = _plain(fx["stats"])
    @test prob.stats["failed"] == st["failed"]
    @test _python_words.(prob.stats["trouble"]) == st["trouble"]
    @test prob.stats["seed"] == st["seed"]
    @test prob.stats["latin"] == st["latin"]
    @test prob.stats["sampled"] == st["sampled"]
    if haskey(st, "tornado")
        @test prob.stats["tornado"]["low"] == st["tornado"]["low"]
        @test prob.stats["tornado"]["high"] == st["tornado"]["high"]
        @test prob.stats["tornado"]["swung"] == st["tornado"]["swung"] .+ 1
    else
        @test prob.stats["correlated"] == st["correlated"]
        @test Float64(prob.stats["correlationAdjusted"]) === Float64(st["correlationAdjusted"])
        @test prob.stats["correlationProblems"] == st["correlationProblems"]
        @test [(g["name"], g["members"]) for g in prob.stats["groups"]] == [(g["name"], g["members"]) for g in st["groups"]]
    end
end

"""A time as the fixtures give it (from 0, "peak", "max" or none) in Julia's terms (from 1, :peak, :max, nothing)."""
_at(at) = at === nothing ? nothing : at isa Integer ? at + 1 : Symbol(at)
_where(w) = w === nothing ? nothing : w + 1

function _check_band(b, want)
    @test all(_same(y, _unhex(w)) for (y, w) in zip(b["q"], want["q"]))
    @test b["quantiles"] == Float64.(want["quantiles"])
    @test _same(b["mean"], _unhex(want["mean"]))
    @test _same(b["sd"].sd, _unhex(want["sd"]))
    @test b["sd"].n == want["n"]
    @test all(_same(b["med"][k], _unhex(v)) for (k, v) in want["med"])
    @test get(b, "flat", false) == want["flat"]
end

function _check_analysis(prob, an)
    @test vcat(K.labels(prob), [i["output"]["label"] for i in prob.inputs]) == vcat(an["labels"], an["inputs"])
    mask = Bool[m for m in an["mask"]]
    q = an["quantiles"]
    got = K.quantiles(prob, q["label"])
    @test all(_same(got[parse(Float64, k)], _unhex(v)) for (k, v) in q["q"])
    @test _same(K.realisations_mean(prob, q["label"]), _unhex(q["mean"]))
    ms = K.median_spread(prob, q["label"])
    @test all(_same(ms[k], _unhex(v)) for (k, v) in q["med"])
    if haskey(an, "tornado")
        for t in an["tornado"]
            got = K.tornado_table(prob, t["label"]; stat=t["stat"], at=t["at"] + 1)
            @test got["index"] == t["index"] + 1
            @test _same(got["central"], _unhex(t["central"]))
            @test length(got["rows"]) == length(t["rows"])
            for (r, w) in zip(got["rows"], t["rows"])
                @test (r["k"], r["name"], r["where"]) == (w[1] + 1, w[2], w[3])
                @test _same([r["low"], r["high"], r["lowInput"], r["highInput"], r["swing"]], _unhex(w[4:8]))
            end
        end
        return
    end
    for s in an["summary"]
        got = K.summary(prob, s["label"]; at=_at(s["at"]), mask=s["masked"] ? mask : nothing)
        @test got["at"] == _where(s["where"])
        if s["peaks"] === nothing
            @test got["peaks"] === nothing
        else
            @test (got["peaks"]["median"], got["peaks"]["low"], got["peaks"]["high"], got["peaks"]["n"]) ==
                  (_unhex(s["peaks"]["median"]), _unhex(s["peaks"]["low"]), _unhex(s["peaks"]["high"]), s["peaks"]["n"])
        end
        @test _same(got["column"], _unhex(s["column"]))
        sm = got["summary"]
        @test sm["n"] == s["n"]
        ok = _same([sm[k] for k in ("mean", "sd", "skewness", "kurtosis", "min", "max", "dkw")], _unhex(s["numbers"]))
        ok || @info "summary differs" s["label"] s["at"] s["masked"]
        @test ok
        @test _same(sm["meanBounds"], _unhex(s["bounds"]))
        @test _same([p.value for p in sm["percentiles"]], _unhex(s["percentiles"]))
    end
    for d in an["what_drove"]
        got = K.what_drove(prob, d["label"]; at=_at(d["at"]), translate=d["translate"], mask=d["masked"] ? mask : nothing)
        @test got["at"] == _where(d["where"])
        @test got["index"] == d["index"] + 1
        @test (got["kept"], got["using"]) == (d["kept"], d["using"])
        rows_ok = length(got["rows"]) == length(d["rows"]) &&
                  all((r["k"], r["name"], r["where"]) == (w[1] + 1, w[4], w[5]) &&
                      _same([r["pearson"], r["spearman"]], _unhex(w[2:3])) for (r, w) in zip(got["rows"], d["rows"]))
        rows_ok || @info "what drove it: rows differ" d["label"] d["at"] d["translate"] d["masked"]
        @test rows_ok
        @test all(c["k"] == w[1] + 1 && _same(c["y"], _unhex(w[2])) for (c, w) in zip(got["curves"], d["curves"]))
        m, w = got["measures"], d["measures"]
        if w === nothing
            @test m === nothing
        else
            ok = (m["ok"], m["used"], m["dropped"]) == (w["ok"], w["used"], w["dropped"]) &&
                 _same(m["r2"], _unhex(w["r2"])) && _same(m["src"], _unhex(w["src"])) && _same(m["b"], _unhex(w["b"])) &&
                 _same(m["pcc"], _unhex(w["pcc"])) && _same(m["s1"], _unhex(w["s1"]))
            ok || @info "what drove it: measures differ" d["label"] d["at"] d["translate"] d["masked"] m w
            @test ok
        end
    end
    for (b, want) in zip(K.bands(prob), an["bands"])
        _check_band(b, want)
    end
    for (b, want) in zip(K.bands(prob; percentiles=[0.1, 0.9], mask=mask), an["bands_masked"])
        _check_band(b, want)
    end
end

const PROB_EXAMPLES = joinpath(@__DIR__, "..", "..", "..", "examples")

@testset "a parameter given a distribution per scenario draws from the scenario that runs" begin
    # A run reads the scenario's value, so a realisation draws from the scenario's
    # distribution -- with a spread of the block's own or without one -- and dy/dp and a
    # calibration read the value the run reads.
    per = K.OrderedDict{String,Any}(
        "Present" => K.parse_json("""{"kind": "unif", "params": {"min": 0.01, "max": 0.03}}"""),
        "Warmer and wetter" => K.parse_json("""{"kind": "triang", "params": {"min": 0.04, "max": 0.06, "mode": 0.05}}"""),
        "Drier" => K.parse_json("""{"kind": "logu", "params": {"min": 0.001, "max": 0.009}}"""))
    values = Dict("Present" => 0.02, "Warmer and wetter" => 0.05, "Drier" => 0.005)
    for own in (true, false), (scenario, spec) in per
        raw = K.parse_json(read(joinpath(PROB_EXAMPLES, "scenarios.json"), String))
        runoff = only(filter(p -> p["name"] == "Runoff", raw["parameters"]))
        runoff["entries"] = Any[K.OrderedDict{String,Any}("index" => K.OrderedDict{String,Any}("Climate" => c),
                                                          "value" => values[c], "pdf" => per[c]) for c in keys(per)]
        own ? (runoff["pdf"] = K.parse_json("""{"kind": "unif", "params": {"min": 0.1, "max": 0.2}}""")) :
              delete!(runoff, "pdf")
        raw["scenario"] = scenario
        p = K.project(K.from_json(K.json_text(raw)))
        sys = K.build_system(p)
        plan = K.sampling_plan(p, sys)
        k = findfirst(e -> e["name"] == "Runoff", plan)
        @test k !== nothing
        k === nothing && continue
        @test K.json_text(plan[k]["spec"]; indent=0) == K.json_text(spec; indent=0)
        @test isempty(plan[k]["index"])
        d = K.design_for(p, sys; seed=4, iterations=20)
        lo, hi = Float64(spec["params"]["min"]), Float64(spec["params"]["max"])
        @test all(lo <= d.values[k, i] <= hi for i in 1:20)
        slot = only(filter(e -> e["name"] == "Runoff", K.parameter_slots(sys)))
        @test slot["value"] == values[scenario]
        variable = only(filter(e -> e["key"] == "Runoff", K.variables_of(K.from_json(K.json_text(raw)))))
        @test variable["value"] == values[scenario]
    end
end

@testset "what a distribution means to a run, where a file can say it in more than one way" begin
    spec(text) = K.pdf_spec(text)
    us = [0.001, 0.05, 0.25, 0.5, 0.6, 0.75, 0.95, 0.999]
    draws(text) = [K.value_at_probability(spec(text), u) for u in us]
    drawer(text) = [K.draw_value(K.ValueDrawer(spec(text)), u) for u in us]
    # 5% below 0.1 and 95% below 10: a median of 1, with the shares as probabilities and in percent.
    @test draws("logn(p1=5,x1=0.1,p2=95,x2=10)") == draws("logn(p1=0.05,x1=0.1,p2=0.95,x2=10)")
    @test K.value_at_probability(spec("logn(p1=5,x1=0.1,p2=95,x2=10)"), 0.5) ≈ 1 atol = 1e-8
    @test K.value_at_probability(spec("logn(p1=0.5,x1=0.1,p2=95,x2=10)"), 0.005) ≈ 0.1 rtol = 1e-7
    @test isnan(K.value_at_probability(spec("logn(p1=5,x1=0.1,p2=100,x2=10)"), 0.5))
    # The two ends of a truncation are a range, whichever of them is the larger. 400,000 draws of the program that
    # writes these files, asked for logn(gm=390,gsd=7,trmin=100,trmax=1): their 0.1, 5, 25, 50, 60, 75, 95 and 99.9%.
    theirs = [1.1271542962850436, 5.166639527828221, 19.349504141394426, 40.26310160977779, 50.06294284450273,
              66.60946037526587, 92.66606706611573, 99.84954631284923]
    @test all(isapprox.(draws("logn(gm=390,gsd=7,trmin=100,trmax=1)"), theirs; rtol=3e-3))
    for (back, right) in (("trmin=100,trmax=1", "trmin=1,trmax=100"), ("pmin=0.9,pmax=0.2", "pmin=0.2,pmax=0.9"),
                          ("trmin=100,trmax=1,pmin=0.05,pmax=0.01", "trmin=1,trmax=100,pmin=0.01,pmax=0.05"))
        @test draws("logn(gm=390,gsd=7,$back)") == draws("logn(gm=390,gsd=7,$right)") == drawer("logn(gm=390,gsd=7,$back)")
    end
    # One that leaves nothing of the curve is none.
    for cut in ("trmin=10,trmax=20", "trmin=2,trmax=2", "pmin=0.5,pmax=0.5", "trmin=1,trmax=2,pmin=0.6,pmax=0.9")
        @test draws("unif(min=1,max=4,$cut)") == draws("unif(min=1,max=4)") == drawer("unif(min=1,max=4,$cut)")
        @test K.probability_cuts(spec("unif(min=1,max=4,$cut)")).empty
    end
    # What a semicolon leaves empty in a list is no value of it.
    @test [spec("pg(values=$v)")["values"] for v in ("1;2;", "1;;3", " ; ", "")] == [[1, 2], [1, 3], [], []]
    # Written as text in the model, for a parameter, an index of one and a point of a table: straight from the file.
    raw = K.parse_json("""{"name": "Text", "simulation": {"start_time": 0, "end_time": 10, "output_points": 5, "spacing": "linear"},
        "index_lists": [{"name": "L", "indices": ["a", "b"]}],
        "parameters": [{"name": "k", "value": 0.1, "index_lists": [], "pdf": "unif(min=0.1,max=0.3)"},
            {"name": "q", "value": 1, "index_lists": ["L"], "pdf": "norm(mean=1,sd=0.1)",
             "entries": [{"index": {"L": "b"}, "pdf": "logn(gm=1,gsd=2)"}]},
            {"name": "odd", "value": 1, "index_lists": [], "pdf": "about 3"}],
        "lookups": [{"name": "G", "index_lists": [], "points": [[0, 1], [10, 2, "unif(min=1,max=3)"]]}],
        "compartments": [{"name": "A", "index_lists": [], "initial": "1"}],
        "transfers": [{"name": "T", "index_lists": [], "from": "A", "to": null, "rate": "k"}]}""")
    for m in (K.Project(raw), K.Model(deepcopy(raw)))
        r = K.run_probabilistic(m, 40; seed=3)
        @test [(e["name"], join(values(e["index"])), e["spec"]["kind"]) for e in r.plan] ==
              [("G@10", "", "unif"), ("k", "", "unif"), ("q", "a", "norm"), ("q", "b", "Logn4")]
        k = findfirst(==("k"), r.names)
        @test k !== nothing && all(v -> 0.1 <= v <= 0.3, r.samples[k, :]) && allunique(r.samples[k, :])
    end
    # And what is asked of one that is made: 5 and 95 are taken, ends the wrong way round are not.
    D = K.distributions
    @test isempty(D.pdf_problems(D.lognormal_quantiles(5, 0.1, 95, 10)))
    @test_throws "between 0 and 1, or between 0 and 100 in percent" D.lognormal_quantiles(5, 0.1, 120, 10)
    @test_throws "wrong way round, or leaves nothing -- trmax has to be above trmin" D.uniform(1, 4; trmin=3, trmax=2)
    @test_throws "wrong way round, or leaves nothing -- pmax has to be above pmin" D.uniform(1, 4; pmin=0.5, pmax=0.5)
end

@testset "a list of values goes by the size of them where a probability is asked of it, and else by their places" begin
    function design(pdfs...; correlations=(), options...)
        whole(pdf) = merge(K.JDict("kind" => "pg", "params" => K.JDict()), K.parse_json(pdf))
        p = K.Project(K.JDict("name" => "Lists", "compartments" => Any[K.JDict("name" => "Box", "initial" => "1")],
                              "simulation" => K.JDict("start_time" => 0, "end_time" => 1, "correlations" => Any[correlations...]),
                              "parameters" => Any[K.JDict("name" => n, "value" => 5, "pdf" => whole(pdf)) for (n, pdf) in pdfs]))
        d = K.design_for(p, K.build_system(p); options...)
        return [d.values[k, :] for k in axes(d.values, 1)], get(d.stats, "correlationProblems", nothing)
    end
    # A tornado swings between values by their size, whichever order they are written in, a gap being none of them;
    # the first run is the model's own.
    for order in ("", ", \"inorder\": true, \"pos\": 2", ", \"inorder\": false")
        for (low, high, ends) in ((0.05, 0.95, [10, 40]), (0.25, 0.75, [10, 30]), (0.26, 0.76, [20, 40]), (0, 1, [10, 40]))
            (got,), _ = design("K" => "{\"values\": [40, 10, null, 30, 20]$order}"; tornado=Dict("low" => low, "high" => high))
            @test got == [5; ends]
        end
    end
    # What moves together goes by size, the smallest with the smallest, whether a group or a correlation has it so.
    listed(values, group="") = "{\"values\": [$values], \"inorder\": false$group}"
    up, down, in_group = "1, 2, 3, 4", "40, 30, 20, 10", ", \"group\": \"G\""
    (a, b), said = design("a" => listed(up), "b" => listed(down); seed=3, iterations=4)
    @test sort(a) == [1, 2, 3, 4] && sort(b) == [10, 20, 30, 40] && isempty(said)      # one in each quarter
    (a, b), said = design("a" => listed(up, in_group), "b" => listed(down, in_group); seed=3, iterations=4)
    @test 10 .* a == b && isempty(said)
    pair(a, b, r) = K.JDict("a" => a, "b" => b, "r" => r)
    (a, b), said = design("a" => listed(up), "b" => listed(down); correlations=[pair("a", "b", 1)], seed=3, iterations=4)
    @test 10 .* a == b && isempty(said)
    # A list read in order takes its values by the realisation's number, so nothing can move with it, and that is said.
    fixed(more) = "$more: K is a list of values read in order, which already fixes its sample. The correlation was ignored."
    for (correlations, group, words) in (([pair("free", "K", 0.9)], "", fixed("K and free")),
                                         ((), in_group, fixed("K and the rest of the group G")))
        (k, free), said = design("K" => "{\"values\": [3, 1, 2]$group}", "free" => listed(down, group); correlations, seed=3, iterations=5)
        @test k == [3, 1, 2, 3, 1] && said == [words] && issubset(free, [10, 20, 30, 40])
    end
    # A group of nothing but such lists goes together as it is.
    both, said = design("K" => "{\"values\": [3, 1, 2]$in_group}", "L" => "{\"values\": [6, 4, 5]$in_group}"; iterations=3)
    @test both == [[3, 1, 2], [6, 4, 5]] && isempty(said)
end

@testset "a model with nothing to vary is told where to give it something" begin
    # With an event that draws its occurrences there is something for a sample, and nothing for a tornado or a design.
    quake = """{"name": "Quake", "timing": "poisson", "rate": "0.1", "sampled": true,
                "actions": [{"kind": "move", "from": "Box", "to": null, "fraction": "1"}]}"""
    function said(events; options...)
        p = K.Project(K.parse_json("""{"name": "Still", "compartments": [{"name": "Box", "initial": "1"}], "events": [$events],
            "simulation": {"start_time": 0, "end_time": 1}, "parameters": [{"name": "k", "value": 5}]}"""))
        return try K.design_for(p, K.build_system(p); options...); nothing catch e; e.msg end
    end
    swung, screened = (tornado=Dict("low" => 0.05, "high" => 0.95),), (gsa=Dict("method" => "morris"),)
    @test all(said(""; how...) == "No parameter in this model has a distribution, so every realisation would be the same " *
              "run. Give a parameter one first, in its settings or on the Inputs tab — or add a disruptive event that draws " *
              "its occurrences." for how in ((iterations=5,), swung, screened))
    @test said(quake; iterations=5) === nothing
    @test all(occursin("they need a probabilistic run", said(quake; how...)) for how in (swung, screened))
end

# The year a source opens is drawn, and the switch times name it: 100 a year for five years, and nothing leaves. The
# solver restarts where this realisation opens. Restarted at the model's own year it steps over the source, and every
# realisation holds nothing.
@testset "a realisation restarts at the times it drew" begin
    m = K.from_json("""{"name": "Drawn", "simulation": {"start_time": 0, "end_time": 1000, "output_points": 11,
        "spacing": "linear", "solver": "ndf", "rtol": 1e-6, "abstol": 1e-9, "time_unit": "year",
        "switch_times": ["t_on", "t_off"]},
        "parameters": [{"name": "t_on", "value": 400, "pdf": {"kind": "unif", "params": {"min": 100, "max": 900},
            "values": null, "trmin": null, "trmax": null, "inorder": true, "pos": 0}}],
        "expressions": [{"name": "t_off", "equation": "t_on + 5"}],
        "compartments": [{"name": "Lake", "initial": "0"}],
        "inflows": [{"name": "Leak", "to": "Lake", "rate": "if(time > t_on, if(time <= t_off, 100, 0), 0)"}]}""")
    for tornado in (nothing, Dict("low" => 0.1, "high" => 0.9))
        r = K.run_probabilistic(m, 6; seed=3, tornado=tornado)
        k = findfirst(o -> o["block"] == "Lake", r.outputs)
        held = r.values[k]
        ends = size(held, 1) == length(r.t) ? held[end, :] : held[:, end]
        @test length(ends) > 2 && all(v -> abs(v / 500 - 1) < 1e-4, ends)
    end
end

@testset "probabilistic runs: progress, slices, refusals" begin
    m = K.load(joinpath(PROB_EXAMPLES, "biosphere.json"))
    heard = Tuple{Int,Int}[]
    whole = K.run_probabilistic(m, 30; seed=3, keep=["Dose"], threads=Threads.nthreads(),
                                on_progress=(done, total) -> push!(heard, (done, total)))
    # Once per realisation, one at a time, rising, whichever thread finished it.
    @test heard == [(k, 30) for k in 1:30]
    @test whole.stats["threads"] == min(Threads.nthreads(), 29)
    @test size(whole.values[1]) == (30, length(whole.t))
    @test size(whole.samples) == (length(whole.plan), 30)
    @test whole.ran == ones(UInt8, 30)
    @test K.labels(whole) == ["Dose [I-129]", "Dose [Cl-36]", "Dose [Tc-99]", "Dose [Se-79]"]
    @test whole["Dose [I-129]"] === whole.values[1]
    @test K.sample(whole, "Kd[I-129]") == whole.samples[findfirst(==("Kd[I-129]"), whole.names), :]
    # A slice of the design is those rows of the whole, to the bit.
    part = K.run_probabilistic(m, 30; seed=3, keep=["Dose"], range=11:20, threads=2)
    @test part.range == 11:20
    @test all(isequal(part.values[w], whole.values[w][11:20, :]) for w in eachindex(part.values))
    @test isequal(part.samples, whole.samples[:, 11:20])
    # One of them asked for by number, as the engine is asked: brought into the realisations held.
    mktempdir() do dir
        out = joinpath(dir, "answer")
        for (index, row) in ((0, 1), (4, 5), (25, 10), (-3, 1))
            K._service_sample_answer("realisation", part, Dict{String,Any}("series" => Any[0], "index" => index, "out" => out))
            @test reinterpret(Float64, read(out)) == part.values[1][row, :]
        end
    end
    # The progress line, on a stream that is not a terminal: a line per tenth, and the last word.
    io = IOBuffer()
    K.run_probabilistic(m, 20; seed=3, keep=["Dose"], progress=io, threads=1)
    text = String(take!(io))
    @test startswith(text, "Probabilistic run [------------------------] 0/20 realisations")
    @test occursin("Probabilistic run: 20 realisations in ", text)
    # What a run may hold: a tab's limits by default, and the numbers asked for in
    # their place -- what the application draws from this machine's memory for a
    # sample the engine holds. 30 realisations of four series over the grid:
    bytes = 30 * 4 * length(whole.t) * 8
    small = K.run_probabilistic(m, 30; seed=3, keep=["Dose"], threads=2, most_bytes=bytes - 1,
                                asked_bytes=bytes)
    @test small.precision == "float32" && isequal(small.values[1], Float32.(whole.values[1]))
    @test_throws ErrorException K.run_probabilistic(m, 30; seed=3, keep=["Dose"], most_bytes=bytes ÷ 4,
                                                    asked_bytes=bytes)
    asked = K.run_probabilistic(m, 30; seed=3, keep=["Dose"], threads=2, large=true, most_bytes=bytes ÷ 4,
                                asked_bytes=bytes)
    @test asked.precision == "float32"
    @test K.run_probabilistic(m, 30; seed=3, keep=["Dose"], threads=2, most_bytes=bytes).precision == "double"
    # Refused, `large=true` offered where it would go ahead -- and not where it was given, nor
    # where the run is past what it may come to as well.
    refusal(; kw...) = try
        K.run_probabilistic(m, 30; seed=3, keep=["Dose"], threads=1, kw...)
        ""
    catch e
        e isa ErrorException ? e.msg : rethrow()
    end
    head = "30 realisations of 4 series over $(length(whole.t)) times is $(K.estimate(4, length(whole.t), 30, "float32").text) " *
           "even held as float32"
    @test refusal(most_bytes=bytes ÷ 4, asked_bytes=bytes) ==
          head * "; pass large=true to go ahead on a machine with the memory for it, or choose fewer endpoints, or fewer realisations."
    for kw in ((large=true, most_bytes=bytes ÷ 4, asked_bytes=bytes ÷ 4), (most_bytes=bytes ÷ 4, asked_bytes=bytes ÷ 4))
        @test refusal(; kw...) == head * ", more than a run may hold with large=true or without; choose fewer endpoints, or fewer realisations."
    end
    # A tornado's ends read as the application reads them: text as the number it says, null as
    # no end given, anything else as JavaScript's `Number()` makes it.
    proj = K.project(m)
    sys = K.build_system(proj)
    ends(t) = (s = K.design_for(proj, sys; tornado=t).stats["tornado"]; (s["low"], s["high"]))
    for (t, want) in ((true, (0.05, 0.95)), (Dict("low" => nothing, "high" => nothing), (0.05, 0.95)),
                      (Dict("low" => "0.2", "high" => " 0.8 "), (0.2, 0.8)), (Dict("low" => "x"), (NaN, 0.95)),
                      (Dict("low" => "", "high" => "0x1"), (0.0, 1.0)), (Dict("low" => true, "high" => Any[0.9]), (1.0, 0.9)),
                      ((low=0.1, high=nothing), (0.1, 0.95)), ((low="0.25", high=0.7), (0.25, 0.7)))
        @test isequal(ends(t), want)
    end
    # A tornado, or a design, asked for as the application asks: by any value JavaScript takes for
    # true -- an empty dictionary or list too, and not 0, NaN or "". A design that is not a
    # dictionary, or names no method, has an undefined one and is refused by that name.
    kind(; kw...) = try
        s = K.design_for(proj, sys; kw...).stats
        haskey(s, "tornado") ? "tornado" : haskey(s, "gsa") ? "gsa " * s["gsa"]["method"] : "sample"
    catch e
        e isa ArgumentError ? e.msg : rethrow()
    end
    undefined = "There is no method called undefined."
    for (t, want) in ((Dict{String,Any}(), "tornado"), (Any[], "tornado"), (0, "sample"), ("", "sample"), (NaN, "sample"),
                      ("x", "tornado"), ("0", "tornado"), (1, "tornado"), (false, "sample"), (nothing, "sample"),
                      ((;), "tornado"))
        @test kind(tornado=t) == want
    end
    for (g, want) in ((Dict{String,Any}(), undefined), (Any[], undefined), (0, "sample"), ("", "sample"), (NaN, "sample"),
                      (true, undefined), ("sobol", undefined), ((;), undefined),
                      (Dict("method" => nothing), "There is no method called null."),
                      (Dict("options" => Dict("samples" => 4)), undefined),
                      (Dict("method" => "ff", "options" => 5), "gsa ff"), (Dict("method" => "ff", "options" => Any[1, 2]), "gsa ff"))
        @test kind(gsa=g) == want
    end
    @test kind(tornado=Dict{String,Any}(), gsa=Dict("method" => "ff")) == "tornado"
    @test kind(tornado=0, gsa=Dict("method" => "ff")) == "gsa ff"
    # A list read out of order, at a probability far below zero: no value there, as in JavaScript.
    unordered = Dict{String,Any}("kind" => "pg", "values" => Any[1, 2], "inorder" => false)
    @test all(isnan, (K.value_at_probability(unordered, u, 0) for u in (-5e18, -1e300, -Inf)))
    @test K.value_at_probability(unordered, -0.0, 0) == 1.0 && K.value_at_probability(unordered, 0.75, 0) == 2.0
    # Nothing to draw: refused in the application's words.
    @test_throws ArgumentError K.run_probabilistic(K.load(joinpath(PROB_EXAMPLES, "decay-chain.json")), 5)
    @test_throws ArgumentError K.run_probabilistic(m, 5; gsa=Dict("method" => "nope"))
    # A tornado: one central run, then each input low and high.
    tor = K.run_tornado(m; keep=["Dose"], threads=Threads.nthreads())
    @test tor.iterations == 2 * length(tor.plan) + 1
    @test tor.stats["tornado"]["swung"] == collect(1:length(tor.plan))
    t = K.tornado_table(tor, "Dose [I-129]")
    @test length(t["rows"]) == length(tor.plan)
    @test issorted([r["swing"] for r in t["rows"]]; rev=true)
end

# Each realisation on its own times (`own_times`): its times and kept series are those of it
# replayed as a run -- the solver's steps and the output times -- to the bit, on one thread and
# on every thread, and its series at the output times are a run on them alone's; a model spaced
# otherwise is refused, and a realisation that fails has the output times with NaN at them. The
# file: every realisation on its own times (`/time` a times × realisations matrix, each
# realisation's times first in its column and zeros after them, `n_times` beside it), one by its
# number on its own times, their mean on the output times, a time origin taken off the times and
# not the zeros, and `/time_n_times` for more realisations than an attribute holds. The Python
# package and the C++ engine write the same bytes (python/tests/test_exports.py).
@testset "probabilistic runs on the realisations' own times" begin
    spaced(spacing) = (m = K.load(joinpath(PROB_EXAMPLES, "biosphere.json"));
                       K.set_simulation!(m; spacing=spacing, output_points=20); m)
    m = spaced("both")
    grid = K.run_probabilistic(m, 5; seed=3, threads=1)
    @test !K.on_own_times(grid) && K.times_of(grid, 2) == grid.t
    @test isequal(K.own_series(grid, 1, 2), grid.values[1][2, :])
    local own
    for threads in unique((1, Threads.nthreads()))
        own = K.run_probabilistic(m, 5; seed=3, own_times=true, threads=threads)
        @test K.on_own_times(own) && length(own.own_t) == 5 && own.t == grid.t
        @test all(isequal(own.values[w], grid.values[w]) for w in eachindex(own.values))
        for i in 1:5
            replay = K.run_realisation(m, i; seed=3, iterations=5)
            @test replay.results.t == K.times_of(own, i)
            @test length(K.times_of(own, i)) > length(own.t)
            cols = K.series_many(replay.results, own.outputs)
            @test all(isequal(cols[w], K.own_series(own, w, i)) for w in eachindex(own.outputs))
        end
    end
    # Spaced otherwise, refused before anything runs.
    for (spacing, said) in (("log", "a grid"), ("solver", "the solver's steps alone"))
        err = try
            K.run_probabilistic(spaced(spacing), 2; own_times=true)
            nothing
        catch e
            e
        end
        @test err isa ArgumentError && occursin("spaced 'both' (this model's are $said)", err.msg)
    end
    # A realisation that fails: the output times, and NaN at them.
    failing = spaced("both")
    for p in failing.raw["parameters"]
        p["name"] == "geoTransit" &&
            (p["pdf"] = Dict{String,Any}("kind" => "pg", "values" => Any[2e-4, 2e-4, 1e308, 2e-4], "inorder" => true, "pos" => 0))
    end
    for threads in unique((1, Threads.nthreads()))
        p = K.run_probabilistic(failing, 4; seed=1, keep=["Dose"], own_times=true, threads=threads)
        @test p.ran == UInt8[1, 1, 0, 1]
        @test K.times_of(p, 3) == p.t && all(isnan, K.own_series(p, 1, 3))
        @test length(K.times_of(p, 4)) > length(p.t) && !any(isnan, K.own_series(p, 1, 4))
    end
    # The file: every realisation on its own times.
    when = DateTime(2026, 12, 2, 10, 0, 0)
    counts = [length(K.times_of(own, i)) for i in 1:5]
    rows = maximum(counts)
    tree = K.probabilistic_tree(own, "all"; now=when)
    time = tree.children["time"]
    @test time.dims == Any[rows, 5] && time.attrs["probabilistic"] === true
    @test time.attrs["n_times"] == Float64.(counts) && !haskey(tree.children, "time_n_times")
    T = reshape(Float64.(time.data), 5, rows)  # time-major: realisation i at its time j is (i, j)
    @test all(T[i, 1:counts[i]] == K.times_of(own, i) && all(iszero, T[i, counts[i]+1:end]) for i in 1:5)
    changing = [w for (w, o) in enumerate(own.outputs) if get(o, "timeDependent", true) !== false]
    @test !isempty(changing)
    function dataset_named(group, label)
        for (_, node) in group.children
            if node isa K.H5Group
                d = dataset_named(node, label)
                d === nothing || return d
            elseif node.attrs !== nothing && get(node.attrs, "name", nothing) == label
                return node
            end
        end
        return nothing
    end
    for w in changing
        d = dataset_named(tree, own.outputs[w]["label"])
        @test d !== nothing && d.dims == Any[rows, 5]
        M = reshape(Float32.(d.data), 5, rows)
        @test all(isequal(M[i, 1:counts[i]], Float32.(K.own_series(own, w, i))) && all(iszero, M[i, counts[i]+1:end])
                  for i in 1:5)
    end
    # One by its number on its own times; the mean on the output times.
    @test Float64.(K.probabilistic_tree(own, 3; now=when).children["time"].data) == K.times_of(own, 3)
    @test Float64.(K.probabilistic_tree(own, "mean"; now=when).children["time"].data) == own.t
    # A time origin is taken off each realisation's times, and the zeros after them stay.
    mktempdir() do dir
        path = joinpath(dir, "own.h5")
        K.save(own, path; time_origin=10, now=when)
        expected = K.probabilistic_tree(own, "all"; now=when)
        data = Float64.(expected.children["time"].data)
        for i in 1:5, j in 1:counts[i]
            data[(j-1)*5+i] -= 10
        end
        expected.children["time"].data = data
        @test read(path) == K.write_hdf5(expected)
    end
    # More realisations than an attribute holds: their numbers of times in /time_n_times.
    chain = K.load(joinpath(PROB_EXAMPLES, "decay-chain.json"))
    K.set_simulation!(chain; spacing="both", output_points=12, end_time=1000, rtol=1e-3, abstol=1e-3)
    K.add_parameter!(chain, "k", 0.01; unit="1/year")
    K.set_distribution!(chain["k"], "logu"; min=1e-3, max=1e-1)
    K.add_compartment!(chain, "Out")
    K.add_transfer!(chain, "Waste", "Out", "k")
    n = K.MOST_N_TIMES_ATTRIBUTE + 1
    many = K.run_probabilistic(chain, n; seed=1, own_times=true, threads=Threads.nthreads())
    big = K.probabilistic_tree(many, "all"; now=when)
    @test !haskey(big.children["time"].attrs, "n_times") && big.children["time"].dims[2] == n
    listed = big.children["time_n_times"]
    @test listed.dt == K.H5I32 && Float64.(listed.data) == Float64[length(K.times_of(many, i)) for i in 1:n]
end

@testset "how far along the realisations being solved are is heard, and changes no number" begin
    # `on_part(done, total, part)`: while the realisations are solved, how many are in and how far along
    # the ones being solved are between them, in realisations -- each its share of the output times
    # passed -- so that the application's bar moves while a realisation of minutes is solved on an engine.
    @test [K.grid_share([0.0, 10.0, 20.0, 30.0], at) for at in (15, -1, 30, 0, NaN)] == [0.5, 0.0, 1.0, 0.25, 0.0]
    m = K.load(joinpath(PROB_EXAMPLES, "biosphere.json"))
    for threads in unique((1, Threads.nthreads()))
        heard = Tuple{Int,Int,Float64}[]
        told = K.run_probabilistic(m, 6; seed=3, keep=["Dose"], threads=threads, on_part=(d, t, p) -> push!(heard, (d, t, p)))
        plain = K.run_probabilistic(m, 6; seed=3, keep=["Dose"], threads=threads)
        @test all(isequal(told.values[w], plain.values[w]) for w in eachindex(plain.values))
        @test !isempty(heard) && all(h -> h[2] == 6 && 0 <= h[1] <= 6 && 0 <= h[3] <= threads, heard)
        @test any(h -> h[3] > 0, heard)
        @test issorted(first.(heard))
        @test heard[end][1] == 6 && heard[end][3] == 0.0
    end
end

@testset "a sub-system named among the series kept is kept as what it holds, added up" begin
    # As the application keeps one for a scene's shape that stands for it (`heldSums`): a series of the
    # sub-system's own for each unit and index of what holds an amount inside it, after the blocks kept --
    # a name given twice summed once, a path nothing is in nothing, an expression in it no part of it.
    text = """{"name": "sub-systems", "simulation": {"start_time": 0, "end_time": 10, "output_points": 5,
      "spacing": "linear", "solver": "ndf", "rtol": 1e-6, "abstol": 1e-9, "time_unit": "year"},
     "index_lists": [{"name": "N", "indices": [{"name": "a"}, {"name": "b"}]}],
     "systems": ["Vault", "Vault.Inner"],
     "parameters": [{"name": "k", "value": 0.05, "unit": "1/year", "pdf": {"kind": "logu", "params": {"min": 0.01, "max": 0.2}}}],
     "compartments": [{"name": "Waste", "system": "Vault", "initial": "1", "index_lists": ["N"]},
                      {"name": "Buffer", "system": "Vault", "initial": "0", "index_lists": ["N"]},
                      {"name": "Core", "system": "Vault.Inner", "initial": "2", "index_lists": ["N"]},
                      {"name": "Lone", "system": "Vault", "initial": "3"},
                      {"name": "Rock", "initial": "0", "index_lists": ["N"]}],
     "transfers": [{"name": "leach", "from": "Vault.Waste", "to": "Vault.Buffer", "rate": "k", "index_lists": ["N"]},
                   {"name": "core", "from": "Vault.Inner.Core", "to": "Vault.Buffer", "rate": "k * 0.5", "index_lists": ["N"]},
                   {"name": "escape", "from": "Vault.Buffer", "to": "Rock", "rate": "0.5", "index_lists": ["N"]},
                   {"name": "lone", "from": "Vault.Lone", "to": null, "rate": "k"}],
     "expressions": [{"name": "Twice", "system": "Vault", "equation": "k * 2"}], "inflows": []}"""
    sub(spacing="linear") = K.from_json(replace(text, "\"linear\"" => "\"$spacing\""))
    m = sub()
    keep = ["Vault", "Vault.Inner", "Rock", "Vault", "Nowhere"]
    r = K.run_probabilistic(m, 8; seed=3, keep=keep, threads=1)
    @test [o["label"] for o in r.outputs] == ["Rock [a]", "Rock [b]", "Vault [a]", "Vault [b]", "Vault", "Vault.Inner [a]",
                                              "Vault.Inner [b]"]
    @test all(o -> o["kind"] == K.SUMMED_KIND && o["source"] == "S" && !haskey(o, "offset"), r.outputs[3:end])
    # Each sum is its parts in the same realisation, added in their order: to the bit.
    parts = K.run_probabilistic(m, 8; seed=3, keep=["Vault.Waste", "Vault.Buffer", "Vault.Inner.Core", "Vault.Lone"], threads=1)
    at = Dict(o["label"] => k for (k, o) in enumerate(parts.outputs))
    for x in ("a", "b")
        want = zeros(size(parts.values[1]))
        for member in ("Vault.Waste", "Vault.Buffer", "Vault.Inner.Core")
            want = want .+ parts.values[at["$member [$x]"]]
        end
        @test isequal(K.realisations(r, "Vault [$x]"), want)
        @test isequal(K.realisations(r, "Vault.Inner [$x]"), parts.values[at["Vault.Inner.Core [$x]"]])
    end
    @test isequal(K.realisations(r, "Vault"), parts.values[at["Vault.Lone"]])
    @test length(unique(K.realisations(r, "Vault [a]")[:, end])) == 8
    # On every thread Julia was started with, the same.
    many = K.run_probabilistic(m, 8; seed=3, keep=keep, threads=Threads.nthreads())
    @test all(isequal(many.values[w], r.values[w]) for w in eachindex(r.values))
    # On its own times, a sum is its parts there too.
    own = K.run_probabilistic(sub("both"), 4; seed=3, keep=["Vault", "Vault.Waste", "Vault.Buffer", "Vault.Inner.Core"],
                              own_times=true, threads=1)
    for i in 1:4
        got = K.own_series(own, "Vault [b]", i)
        want = zeros(length(got))
        for member in ("Vault.Waste", "Vault.Buffer", "Vault.Inner.Core")
            want = want .+ K.own_series(own, "$member [b]", i)
        end
        @test isequal(got, want) && length(got) > length(own.t)
    end
    # Which names are sums: those of a list, never of a function or of one name alone, nor a block's.
    p = K.project(m)
    outs = K.outputs_of(K.build_system(p), p)
    @test [g[1]["label"] for g in K.held_sums(["Vault.Inner", "Rock", "Vault.Waste"], outs)] == ["Vault.Inner [a]", "Vault.Inner [b]"]
    @test isempty(K.held_sums((name, o) -> true, outs)) && isempty(K.held_sums("Vault", outs)) && isempty(K.held_sums(nothing, outs))
    # Counted in the size a run is refused at.
    err = try
        K.run_probabilistic(m, 8; seed=3, keep=["Vault", "Rock"], most_bytes=10)
        nothing
    catch e
        e
    end
    @test err isa ErrorException && occursin("8 realisations of 5 series over 5 times", err.msg)
end

@testset "probabilistic runs against the Python package" begin
    if isempty(PROB_FIXTURES) || !isdir(PROB_FIXTURES)
        @info "KOMPARTMENT_PROB_FIXTURES not set: probabilistic parity tests skipped"
        return
    end
    units = K.parse_json(read(joinpath(PROB_FIXTURES, "units.json"), String))

    @testset "named streams" begin
        for s in units["streams"]
            g = K.stream_for(s["seed"], s["name"])
            @test Int(g.a) == s["state"]
            @test [K.next_uniform!(g) for _ in 1:5] == _unhex(s["draws"])
        end
    end

    @testset "columns of uniforms" begin
        for c in units["uniforms"]
            u = K.uniforms(c["n"], K.stream_for(c["seed"], c["name"]); latin=c["latin"])
            @test _same(u, _unhex(c["u"]))
        end
    end

    @testset "a value from every kind of distribution" begin
        us = _unhex(units["us"])
        for d in units["draws"]
            spec = d["spec"]
            got = [K.value_at_probability(spec, u, (k - 1) % 11) for (k, u) in enumerate(us)]
            want = Float64[_drawn(v) for v in d["value"]]
            ok = _same(got, want)
            ok || @info "value_at_probability differs" spec _first_diff(got, want)
            @test ok
            sized = K.as_distribution(spec)
            @test _same([K.value_at_probability(sized, u, (k - 1) % 11) for (k, u) in enumerate(us)],
                        Float64[_drawn(v) for v in d["by_size"]])
            haskey(d, "error") && continue
            @test _same([K.pdf_quantile(spec, u) for u in us], _unhex(d["quantile"]))
            xs = _unhex(d["x"])
            @test _same([K.pdf_cdf(spec, x) for x in xs], _unhex(d["cdf"]))
            c = K.probability_cuts(spec)
            @test (c.lo, c.hi, c.cut, c.empty) == (_unhex(d["cuts"][1]), _unhex(d["cuts"][2]), d["cuts"][3], d["cuts"][4])
        end
    end

    @testset "a distribution as a file writes it" begin
        us = _unhex(units["us"])
        for w in units["written"]
            spec = K.pdf_spec(w["spec"])
            # As a run reads it, as it was written, and as a model that is opened keeps it.
            for (key, read_) in (("read", spec), ("as_written", K.written_spec(w["spec"])), ("opened", K.opened_spec(w["spec"])))
                text = K.json_text(read_; indent=0)
                text == w[key] || @info "$key otherwise" w["spec"] text w[key]
                @test text == w[key]
            end
            @test _same([K.value_at_probability(spec, u, (k - 1) % 11) for (k, u) in enumerate(us)], Float64[_drawn(v) for v in w["value"]])
            @test _same([K.value_at_probability(K.as_distribution(spec), u) for u in us], Float64[_drawn(v) for v in w["by_size"]])
        end
        for (text, func, want) in units["expressions"]
            got = K.json_text(K._eco_parse_pdf(text, func); indent=0)
            got == want || @info "read otherwise" text func got want
            @test got == want
        end
    end

    @testset "the normal CDF and quantile" begin
        n = units["normal"]
        zs = _unhex(n["z"])
        @test _same([K.normal_phi(z) for z in zs], _unhex(n["phi"]))
        @test _same([K.kf_erfc(z) for z in zs], _unhex(n["erfc"]))
        @test _same([K.kf_erf(z) for z in zs], _unhex(n["erf"]))
        ps = _unhex(n["p"])
        @test _same([something(K.normal_probit(p), NaN) for p in ps], [v === nothing ? NaN : _unhex(v) for v in n["probit"]])
        @test _same([K.normal_quantile(p) for p in ps], _unhex(n["quantile"]))
    end

    @testset "correlation pairs and their problems" begin
        p = units["pairs"]
        got = K.correlation_pairs(p["project"], p["names"])
        @test [(x.a, x.b, x.r) for x in got.pairs] == [(a + 1, b + 1, _unhex(r)) for (a, b, r) in p["pairs"]]
        @test got.problems == p["problems"]
    end

    @testset "what a run of a shape holds" begin
        for e in units["estimates"]
            series, times, iterations = e["shape"]
            for precision in ("double", "float32")
                got = K.estimate(series, times, iterations, precision)
                @test (got.bytes, got.text) == (e[precision]["bytes"], e[precision]["text"])
            end
            @test K.hold_precision(series, times, iterations) == e["hold"]
        end
    end

    @testset "Iman-Conover" begin
        for c in units["iman_conover"]
            columns = [_unhex(b) for b in c["before"]]
            pairs = [(a=a + 1, b=b + 1, r=Float64(r)) for (a, b, r) in c["pairs"]]
            res = K.iman_conover(columns, pairs, c["names"], 21)
            @test res.columns == c["moved"] .+ 1
            @test Float64(res.adjusted) === _unhex(c["adjusted"])
            for (col, want) in zip(columns, c["after"])
                @test _same(col, _unhex(want))
            end
        end
    end

    runs = joinpath(PROB_FIXTURES, "runs")
    for f in sort(filter(endswith(".json"), readdir(runs)))
        fx = K.parse_json(read(joinpath(runs, f), String))
        @testset "$(fx["name"])" begin
            raw = K.read_model_file(joinpath(PROB_FIXTURES, "models", fx["model"]))
            o = fx["options"]
            kw = _options(o)
            iterations = haskey(o, "tornado") ? nothing : o["iterations"]
            if haskey(fx, "error")
                # Refused as the Python package refuses it, in the same words.
                message = try
                    K.run_probabilistic(K.Project(raw), iterations; kw...)
                    nothing
                catch e
                    e isa ArgumentError ? e.msg : sprint(showerror, e)
                end
                @test message == split(fx["error"], ": "; limit=2)[2]
                continue
            end
            # Every thread Julia has, then one: the same numbers both ways.
            many = K.run_probabilistic(K.Model(raw), iterations; threads=Threads.nthreads(), kw...)
            farfield = !isempty(something(get(raw, "farfields", nothing), Any[]))
            _check_run(many, fx; rtol=farfield ? 1e-6 : 0.0)
            # The result file the user's script writes, byte for byte, where the package has the writer.
            if haskey(fx, "h5") && isdefined(K, :probabilistic_tree) && isdefined(K, :write_hdf5)
                @testset "result file" begin
                    for (want, file) in fx["h5"]["files"]
                        bytes = K.write_hdf5(K.probabilistic_tree(many, want; project=raw, now=fx["h5"]["now"]))
                        @test bytes == read(joinpath(PROB_FIXTURES, "h5", file))
                    end
                end
            end
            haskey(fx, "analysis") && @testset "analysis" _check_analysis(many, fx["analysis"])
            one = K.run_probabilistic(K.Project(raw), iterations; threads=1, kw...)
            @test one.stats["threads"] == 1
            @test all(isequal(a, b) for (a, b) in zip(one.values, many.values))
            @test isequal(one.samples, many.samples)
            @test one.ran == many.ran
            @test one.stats["trouble"] == many.stats["trouble"]
        end
    end
end
