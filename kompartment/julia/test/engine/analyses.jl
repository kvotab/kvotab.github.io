# The analyses that solve a model again, against the Python package's
# (tools/analysis_fixtures.py): the global sensitivity designs, calibration by
# each of its methods, and dy/dp -- bit for bit, in parity mode.
#
# From kompartment/julia (the fixtures go to a scratch directory, never the repository):
#
#     PYTHONPATH=../python python3 tools/analysis_fixtures.py <scratch>/analyses
#     KOMPARTMENT_ANALYSIS_FIXTURES=<scratch>/analyses julia --project=. test/engine/analyses.jl
#
# Without the fixtures, what needs nothing but the bundled examples: the
# designs' settings, refusals and layouts, a design's runs and how they are
# saved, a calibration that finds a known answer, and dy/dp against the
# solution of exponential decay.

using Test
if !@isdefined(K)
    using Kompartment
    const K = Kompartment
end
K.set_parity!(true)

const ANALYSIS_FIXTURES = get(ENV, "KOMPARTMENT_ANALYSIS_FIXTURES", "")
const ANALYSIS_EXAMPLES = joinpath(@__DIR__, "..", "..", "..", "examples")

_ex(name) = K.load(joinpath(ANALYSIS_EXAMPLES, name))

"""Exponential decay with a uniform distribution on each of its two parameters."""
function _decay_with_spreads()
    raw = K.parse_json(read(joinpath(ANALYSIS_EXAMPLES, "exponential-decay.json"), String))
    pdf(lo, hi) = K.JDict("kind" => "unif", "params" => K.JDict("min" => lo, "max" => hi), "values" => nothing,
                          "trmin" => nothing, "trmax" => nothing, "inorder" => true, "pos" => 0)
    raw["parameters"][1]["pdf"] = pdf(0.5, 1.5)
    raw["parameters"][2]["pdf"] = pdf(0.5, 2.0)
    return K.Model(raw)
end

@testset "sensitivity designs" begin
    # Settings: the defaults, what can be read of what is given, and Shapley's that follow K.
    o = K.gsa_options("sobol", 3, Dict("samples" => "40", "second" => 1, "estimator" => "nope", "blocks" => 2.4))
    @test o == K.OrderedDict("samples" => 40, "second" => true, "blocks" => 2, "estimator" => "jansen1999",
                             "resamples" => 100)
    @test (K.gsa_options("shapley", 3)["perms"], K.gsa_options("shapley", 3)["nOuter"]) == (0, 10)
    @test (K.gsa_options("shapley", 6)["perms"], K.gsa_options("shapley", 6)["nOuter"]) == (100, 1)
    @test isempty(K.gsa_options("nope", 3))
    # Refusals, in the application's words.
    @test K.gsa_refusal("nope", 3) == "There is no method called nope."
    @test K.gsa_refusal("sobol", 0) == "Nothing is sampled, so there is nothing to vary."
    @test K.gsa_refusal("morris", 3, Dict("design" => "trajectories", "trajectories" => 5, "candidates" => 3)) ==
          "Fewer candidates than trajectories to keep; 0 keeps every one drawn."
    @test K.gsa_refusal("sobol", 3, Dict("samples" => 4, "blocks" => 5)) == "More blocks than samples."
    @test K.gsa_refusal("rbdfast", 3, Dict("samples" => 20, "harmonics" => 6)) == "Too many harmonics for so few samples."
    @test K.gsa_refusal("ff", 3, Dict("low" => 0.9, "high" => 0.1)) ==
          "The two levels must be probabilities, the low one below the high."
    @test K.gsa_refusal("shapley", 9, Dict("perms" => 0)) ==
          "All 9! orders of 9 inputs is too many; give a number of random orders."
    @test K.gsa_refusal("shapley", 9) === nothing      # a hundred random orders, past four inputs
    @test K.gsa_refusal("dgsm", 3) === nothing
    # Past what a double counts one by one: a setting at 9e15 or past it, or the runs it makes,
    # refused before anything is laid out, as the application refuses it (eFAST's search for
    # its points went on for ever, and a builder took the setting for no whole number).
    too_many = "These settings ask for more than can be counted exactly, let alone run; give smaller numbers."
    for (method, options) in (("efast", Dict("harmonics" => 5e7)), ("efast", Dict("harmonics" => 1.5e9)),
                              ("efast", Dict("samples" => 1e16)), ("morris", Dict("trajectories" => 1e16)),
                              ("morris", Dict("trajectories" => 1e8, "points" => 1e8)),
                              ("morris", Dict("design" => "trajectories", "levels" => 1e16)),
                              ("morris", Dict("design" => "trajectories", "candidates" => -1e16)),
                              ("sobol", Dict("resamples" => 9e15)), ("sobol", Dict("samples" => 5e7, "blocks" => 5e7)),
                              ("radial", Dict("samples" => 2.25e15)), ("rbdfast", Dict("samples" => 1e16)),
                              ("dgsm", Dict("samples" => 2e15, "crossed" => true)), ("shapley", Dict("perms" => 1e16)),
                              ("shapley", Dict("nVar" => 1e21)))
        @test K.gsa_refusal(method, 3, options) == too_many
        @test_throws ArgumentError(too_many) K.build_design(method, ["a", "b", "c"], options)
    end
    # Just below, a count is a count; what was refused before is refused as before.
    @test K.gsa_refusal("radial", 3, Dict("samples" => 2249999999999999)) === nothing
    @test K.gsa_runs("radial", 3, Dict("samples" => 2249999999999999)) === 8999999999999996
    @test K.gsa_refusal("efast", 3, Dict("harmonics" => 0)) == "This needs at least a few samples and one harmonic."
    @test startswith(K.gsa_refusal("morris", 3, Dict("trajectories" => 1e16, "points" => 1)), "Morris needs")
    # eFAST's points: counted where a double counts them, the start given back as it is past that.
    @test (K.efast_samples(1000, 47434164), K.efast_samples(8999999999999990, 4)) === (8999999657515586, 8999999999999990)
    @test (K.efast_samples(1000, 47434165), K.efast_samples(1e16, 4), K.efast_samples(1000, 1500000000)) === (9.000000036988901e15, 1e16, 9e18)
    @test_throws ArgumentError K.efast_samples(1000, 0)
    @test K.gsa_runs("efast", 3, Dict("harmonics" => 5e7)) === 3e16
    # Every method's layout: as many runs as it says, every probability inside (0, 1).
    keys_ = ["a", "b", "c"]
    for (method, options) in (("morris", Dict()), ("morris", Dict("design" => "trajectories", "candidates" => 12)),
                              ("radial", Dict("samples" => 5)), ("sobol", Dict("samples" => 4, "second" => true)),
                              ("efast", Dict("samples" => 70)), ("rbdfast", Dict("samples" => 40)), ("ff", Dict()),
                              ("dgsm", Dict("samples" => 5, "crossed" => true)), ("shapley", Dict("nVar" => 10)))
        d = K.build_design(method, keys_, options; seed=7)
        @test size(d["u"]) == (3, K.gsa_runs(method, 3, options)) == (3, d["runs"])
        @test all(u -> 0 <= u <= 1, d["u"])
        @test d["seed"] == 7 && d["options"] == K.gsa_options(method, 3, options)
        # The same seed, the same design; another, another.
        @test K.build_design(method, keys_, options; seed=7)["u"] == d["u"]
        method == "ff" || @test K.build_design(method, keys_, options; seed=8)["u"] != d["u"]
    end
    # Saltelli's: A, B, then A with each column from B.
    d = K.build_design("sobol", keys_, Dict("samples" => 4); seed=7)
    A, B = d["u"][:, 1:4], d["u"][:, 5:8]
    for j in 1:3
        AB = d["u"][:, 4j+5:4j+8]
        @test AB[j, :] == B[j, :] && AB[setdiff(1:3, j), :] == A[setdiff(1:3, j), :]
    end
    # The factorial: each input low or high, the second half the first's mirror.
    f = K.build_design("ff", keys_, Dict("low" => 0.1, "high" => 0.8); seed=7)["u"]
    @test size(f) == (3, 8) && all(u -> u in (0.1, 0.8), f)
    @test all(f[:, 1:4] .+ f[:, 5:8] .== 0.9)
    # A walk's points sit at the middles of the levels.
    w = K.build_design("morris", keys_, Dict("levels" => 8); seed=7)["u"]
    @test all(u -> isinteger(u * 8 - 0.5), w)
    @test_throws ArgumentError K.build_design("sobol", keys_, Dict("samples" => 1))

    # A design run on a model: a factor per input, its points read through the distributions.
    m = _decay_with_spreads()
    prob = K.run_gsa(m, "ff"; keep=["y"], threads=1)
    @test prob.iterations == 4 && size(prob.gsa_design["u"]) == (2, 4)
    g = prob.stats["gsa"]
    @test g["method"] == "ff" && g["factors"] == [K.OrderedDict("key" => "k", "group" => nothing, "members" => [1]),
                                                   K.OrderedDict("key" => "y0", "group" => nothing, "members" => [2])]
    @test (g["correlated"], g["correlationsUsed"], g["correlationShrunk"]) == (0, false, 0.0)
    @test sort(unique(prob.samples[1, :])) == [0.5 + 0.05 * 1.0, 0.5 + 0.95 * 1.0]
    @test sort(unique(prob.samples[2, :])) == [0.5 + 0.05 * 1.5, 0.5 + 0.95 * 1.5]
    # Each run is the model at its point: y(2) = y0 exp(-2k), to the run's tolerance.
    at2 = findfirst(==(2.0), prob.t)
    for i in 1:4
        k, y0 = prob.samples[1, i], prob.samples[2, i]
        @test isapprox(prob["y"][i, at2], y0 * exp(-2k); rtol=1e-5)
    end
    # The page counts a factor's inputs from 0.
    meta = K.parse_json(String(copy(K._ds_unzip(K.sample_archive(prob))["results/sample/meta.json"])))
    @test [f["members"] for f in meta["stats"]["gsa"]["factors"]] == [[0], [1]]
    # A step along a list of values is a whole number of them, the fewest that a step along a curve does not pass:
    # one of four, and three of two thousand. A step that is a tenth of the way between two finds the whole of it a
    # tenth of the times, ten times too steep.
    @test K.over_list(0.001, 4) == 0.25 && K.over_list(0.001, 1000) == 0.001 && K.over_list(0.0015, 2000) == 0.0015
    @test K.over_list(0.0011, 2000) == 0.0015
    stepped = K.build_design("dgsm", keys_, Dict("samples" => 6); seed=7, listed=[nothing, 4, 0])["u"]
    for point in 1:4:24, k in 1:3
        moved = stepped[:, point+k] .- stepped[:, point]
        @test isapprox(abs(moved[k]), k == 2 ? 0.25 : 0.001; atol=1e-12) && all(iszero, moved[setdiff(1:3, k)])
        @test 0 < stepped[k, point+k] < 1
    end

    # Only what is varied is a factor; the rest is held at its own value.
    held = K.run_gsa(m, "ff"; keep=["y"], varied=["k"], threads=1)
    @test length(held.stats["gsa"]["factors"]) == 1 && all(==(1.0), held.samples[2, :])
    @test_throws ArgumentError K.run_gsa(m, "ff"; varied=["nothere"])
    # A realisation of a design, replayed as a run.
    one = K.run_realisation(m, 3; gsa=Dict("method" => "ff"))
    @test one.number == 3 && one.iterations == 4 && [v.value for v in one.values] == prob.samples[:, 3]
end

@testset "the median's interval, and an input's rank where realisations have no output" begin
    # The interval is rounded outwards to values there are: of 1 to 25, n/2 - 1.96 sqrt(n)/2 on either side of the 13th
    # is the 8.1th and the 17.9th, so the 8th and the 18th. Rounded inwards it holds the median less often than it says.
    m = K._an_median_spread(reshape(collect(25.0:-1:1), 25, 1), 1.959964, nothing)
    @test (m["errLo"][1], m["errHi"][1]) == (8, 18)
    # An input is ranked among the realisations the output has a number in: one that rises with it all the way has a
    # rank correlation of 1, though the realisation in the middle failed. Ranked among all five, at places 4, 1, 2 and
    # 5 beside the output's 3, 1, 2 and 4, it has 0.99.
    input, output = [5.0, 1.0, 3.0, 2.0, 9.0], [50.0, 10.0, NaN, 20.0, 500.0]
    @test only(K.sn_ranked([input], output, 5))["spearman"] ≈ 1 atol = 1e-12
    @test K.sn_over_time(input, hcat(output, [50.0, 10.0, 30.0, 20.0, 90.0]), 5, nothing) ≈ [1, 1] atol = 1e-12
    @test K.sn_pearson(K.sn_rank(input, 5), K.sn_rank(output, 5), 5) ≈ 7 / sqrt(50) atol = 1e-12
end

@testset "calibration" begin
    m = _ex("exponential-decay.json")
    want = log(5) / 2          # y(2) = exp(-2k) = 0.2
    targets = [Dict("output" => "y", "when" => "at", "time" => 2, "value" => 0.2)]
    steps = Any[]
    r = K.calibrate(m; targets, variables=[Dict("key" => "k", "lower" => 0.1, "upper" => 3)], max_evals=80,
                    on_progress=p -> push!(steps, p))
    @test r["ok"] && r["matched"] && r["method"] == "nelder"
    @test isapprox(r["values"][1]["value"], want; rtol=1e-4) && r["values"][1]["was"] == 1.0
    @test r["values"][1]["pinned"] === nothing && r["values"][1]["lower"] == 0.1
    @test [p.evals for p in steps] == collect(1:r["evals"])
    @test issorted([p.best for p in steps]; rev=true)
    @test r["targets"][1]["output"] == "y" && isapprox(r["targets"][1]["got"], 0.2; rtol=1e-6)
    # The model is put back as it was.
    @test K.run(m)["y"] == K.run(_ex("exponential-decay.json"))["y"]
    # Levenberg-Marquardt in the logarithm, and differential evolution from a seed: the same answer.
    lm = K.calibrate(m; targets, variables=[Dict("key" => "k", "lower" => 0.1, "upper" => 3, "space" => "log")],
                     method="lm")
    @test lm["matched"] && lm["reason"] == "converged" && isapprox(lm["values"][1]["value"], want; rtol=1e-4)
    de = K.calibrate(m; targets, variables=[Dict("key" => "k", "lower" => 0.1, "upper" => 3)], method="de",
                     max_evals=300, seed=5)
    @test isapprox(de["values"][1]["value"], want; rtol=1e-3)
    # A search stopped before it starts has nothing to say.
    stopped = K.calibrate(m; targets, variables=[Dict("key" => "k", "lower" => 0.1, "upper" => 3)],
                          signal=Ref(true))
    @test (stopped["ok"], stopped["reason"], stopped["evals"], stopped["values"]) == (false, "stopped", 0, [])
    # Refused, in the application's words.
    @test_throws K.OptimiseError K.calibrate(m; targets=[], variables=[Dict("key" => "k")])
    err(; kw...) = try
        K.calibrate(m; targets, kw...)
        nothing
    catch e
        sprint(showerror, e)
    end
    @test err(variables=[Dict("key" => "kk", "lower" => 0, "upper" => 1)]) == "'kk' is not a parameter of this model."
    @test err(variables=[Dict("key" => "k", "lower" => 2, "upper" => 1)]) == "'k' has no range: 2 to 1."
    @test err(variables=[Dict("key" => "k", "lower" => 0, "upper" => 1, "space" => "log")]) ==
          "'k' is searched in the logarithm, so both bounds have to be above zero."
    # A range that does not end passed the range check and started a search that never ended.
    @test err(variables=[Dict("key" => "k", "lower" => "-Infinity", "upper" => "Infinity")]) ==
          "'k' needs finite bounds: -Infinity to Infinity."
    @test [v["key"] for v in K.variables_of(m)] == ["k", "y0"]
    # What was measured between two output times is set against the model at that time, whatever
    # times the model saves -- the solver's own steps too, which a search does not run on.
    measured = [Dict("output" => "Lake", "when" => "at", "time" => t, "value" => exp(-0.03t), "scale" => "log")
                for t in (10.34, 59.57)]
    for spacing in ("linear", "log", "solver", "both")
        lake = K.from_json("""{"name": "Lake", "simulation": {"start_time": 0, "end_time": 100, "output_points": 11,
            "spacing": "$spacing", "solver": "ndf", "rtol": 1e-8, "abstol": 1e-12}, "parameters": [{"name": "k", "value": 0.05}],
            "compartments": [{"name": "Lake", "initial": "1"}],
            "transfers": [{"name": "Out", "from": "Lake", "to": null, "rate": "k"}]}""")
        got = K.calibrate(lake; targets=measured, max_evals=120,
                          variables=[Dict("key" => "k", "lower" => 1e-3, "upper" => 1, "space" => "log")])
        @test got["ok"] && got["matched"] && isapprox(got["values"][1]["value"], 0.03; rtol=1e-4)
    end
    # The grid's own times stay to the last bit, and a time that is one of them adds nothing.
    grid = [0.0, 0.1 + 0.2, 1.0, 10.0]
    @test all(K.with_times(grid, none) === grid for none in (Float64[], [0, 10, 1], [0.3], [1 + 1e-10, -1, 11, NaN]))
    @test K.with_times(grid, [5, 0.5, 5, 5 + 1e-10, 9]) == [0.0, 0.1 + 0.2, 0.5, 1.0, 5.0, 9.0, 10.0]
end

@testset "how well a calibration knows its values" begin
    # Student's t against SciPy's stats.t.ppf (the application's test's values).
    for (p, dof, want) in ((0.975, 1, 12.706204736432095), (0.975, 2, 4.302652729696142), (0.975, 3, 3.182446305284263),
                           (0.975, 10, 2.2281388519649385), (0.995, 4, 4.604094871415897), (0.025, 100, -1.983971518449634))
        @test isapprox(K.student_quantile(p, dof), want; rtol=1e-10)
    end
    @test isnan(K.student_quantile(0.9, 0)) && K.student_quantile(0.5, 3) == 0.0
    @test isapprox(K.ln_gamma(0.5), log(sqrt(pi)); rtol=1e-14) && isapprox(K.ln_gamma(7.0), log(720.0); rtol=1e-14)

    # A decays at k from A0, read on a log scale at five times: the residuals are
    # ln A0 - k t - ln y, straight in (k, ln A0), so the precision is ordinary least
    # squares' exactly -- s^2 (X^T X)^-1 with X = [-t, 1] (the application's test).
    model() = K.Model(K.parse_json("""{"name": "precision",
        "simulation": {"start_time": 0, "end_time": 10, "output_points": 11, "spacing": "linear", "solver": "ndf",
                       "rtol": 1e-11, "abstol": 1e-14, "time_unit": "year"},
        "parameters": [{"name": "k", "value": "0.2", "unit": "1/year"}, {"name": "A0", "value": "3", "unit": "Bq"},
                       {"name": "unused", "value": "1", "unit": ""}],
        "compartments": [{"name": "A", "initial": "A0", "unit": "Bq", "dydt": "-k*A"}]}"""))
    times = [1, 3, 5, 7, 9]
    scatter = [1.05, 0.97, 1.02, 0.96, 1.03]
    targets = [Dict("output" => "A", "when" => "at", "time" => t, "scale" => "log", "weight" => 1,
                    "value" => 5 * exp(-0.3 * t) * f) for (t, f) in zip(times, scatter)]
    variables = [Dict("key" => "k", "lower" => 1e-3, "upper" => 2, "space" => "linear"),
                 Dict("key" => "A0", "lower" => 0.1, "upper" => 100, "space" => "log")]
    r = K.calibrate(model(); targets, variables, method="lm", max_evals=400)
    pr = r["precision"]
    @test (pr["targets"], pr["free"], pr["dof"], pr["reason"], pr["runs"], pr["level"]) == (5, 2, 3, nothing, 4, 0.95)
    n = length(times)
    ly = [log(t["value"]) for t in targets]
    st, stt, sy, sty = sum(times), sum(times .^ 2), sum(ly), sum(times .* ly)
    det = n * stt - st^2
    slope = (n * sty - st * sy) / det
    icept = (sy - slope * st) / n
    s2 = sum((ly .- icept .- slope .* times) .^ 2) / (n - 2)
    @test isapprox(r["values"][1]["value"], -slope; rtol=1e-6)
    @test isapprox(pr["spread"], sqrt(s2); rtol=1e-5)
    @test isapprox(pr["values"][1]["se"], sqrt(s2 * n / det); rtol=1e-4)
    @test pr["values"][1]["low"] == r["values"][1]["value"] - pr["t"] * pr["values"][1]["se"]
    @test isapprox(pr["values"][2]["factor"], exp(K.student_quantile(0.975, 3) * sqrt(s2 * stt / det)); rtol=1e-4)
    @test pr["correlations"]["keys"] == ["k", "A0"]
    @test isapprox(pr["correlations"]["matrix"][1][2], st / sqrt(n * stt); rtol=1e-4)
    # At the values found, worked out again: the same.
    again = K.calibration_precision(model(); targets, variables, values=r["values"])
    @test isapprox(again["values"][1]["se"], pr["values"][1]["se"]; rtol=1e-9)
    @test_throws K.OptimiseError K.calibration_precision(model(); targets, variables, values=r["values"][1:1])
    # Two endpoints for two values: the correlations, no ranges. A value on its bound is
    # held, one nothing reads has no effect; not asked for, or stopped, there is none.
    two = K.calibrate(model(); targets=targets[1:2], variables, method="lm", max_evals=400)["precision"]
    @test two["reason"] == "no spare targets" && two["correlations"] !== nothing && all(v["se"] === nothing for v in two["values"])
    held = K.calibrate(model(); targets, method="lm", max_evals=400,
                       variables=[Dict("key" => "k", "lower" => 0.5, "upper" => 2), variables[2],
                                  Dict("key" => "unused", "lower" => 0.5, "upper" => 2)])["precision"]
    @test [v["held"] for v in held["values"]] == ["lower", nothing, "no effect"] && (held["free"], held["dof"]) == (1, 4)
    @test K.calibrate(model(); targets, variables, method="lm", precision=false)["precision"] === nothing
    @test K.calibrate(model(); targets, variables, signal=Ref(true))["precision"] === nothing
end

@testset "a search answered only from memory stops" begin
    # A remembered point costs nothing from the budget, so a search whose every new point
    # was one it had tried went round for ever. It stops, and says it stalled.
    nan = K.nelder_mead(x -> NaN, [NaN, NaN]; lower=[0.0, 0.0], upper=[1.0, 1.0], max_evals=50)
    @test (nan.reason, nan.evals) == ("stalled", 1)
    wide = K.nelder_mead(x -> Inf, [0.0, 0.0]; lower=[-Inf, -Inf], upper=[Inf, Inf], max_evals=50)
    @test (wide.reason, wide.evals) == ("stalled", 5)
    de = K.differential_evolution(x -> NaN; lower=[0.0, 0.0], upper=[0.0, 0.0], seed=2, max_evals=40)
    @test (de.reason, de.evals) == ("stalled", 1)
    fine = K.nelder_mead(x -> (x[1] - 0.3)^2 + (x[2] - 0.6)^2, [0.5, 0.5]; lower=[0.0, 0.0], upper=[1.0, 1.0],
                         max_evals=300)
    @test fine.reason == "converged"
end

@testset "dy/dp" begin
    m = _ex("exponential-decay.json")
    # y = y0 exp(-k t): dy/dk = -t y0 exp(-k t), dy/dy0 = exp(-k t).
    for differenced in (false, true)
        r = K.run_sensitivity(m, ["k", "y0"]; differenced)
        @test r.tangent == !differenced
        @test [c["label"] for c in r.chosen] == ["k", "y0"] && [c["value"] for c in r.chosen] == [1.0, 1.0]
        @test r.series[1]["label"] == "y" && !r.series[1]["hidden"] && r.stats["states"] == 3
        @test maximum(abs.(r.y[1] .- exp.(-r.t))) < 1e-5
        @test maximum(abs.(r.sens[1][1] .+ r.t .* exp.(-r.t))) < 1e-5
        @test maximum(abs.(r.sens[2][1] .- exp.(-r.t))) < 1e-5
        @test K.elasticity(r.y[1], r.sens[1][1], 1.0)[end] ≈ -10 rtol = 1e-4
    end
    # The slots, as the page names them.
    @test K.slot_label(K.parameter_slots(K.build_system(K.project(_ex("biosphere.json"))))[1]) == "leachRate[I-129]"
    # Refused, each for its own reason, in the application's words.
    refusal(name, params; kw...) = try
        K.run_sensitivity(_ex(name), params; kw...)
        nothing
    catch e
        e isa K.SensitivityError ? e.message : rethrow()
    end
    @test startswith(refusal("bouncing-ball.json", ["g"]), "'T_bounce' remembers the path of the run")
    @test startswith(refusal("waste-packages.json", ["matrix_rate"]), "'Glaciation' makes the state jump at t=100000")
    @test startswith(refusal("post-processing.json", ["DC[I-129]"]),
                     "This model has no analytic Jacobian, and the sensitivity equations are driven by it.")
    @test refusal("decay-chain.json", String[]) == "Name at least one parameter to take the sensitivity to."
    @test startswith(refusal("exponential-decay.json", ["k", "y0"]; most=1), "2 parameters at once")
    @test_throws ArgumentError K.run_sensitivity(m, "k")
end

const _FLOOR_SIM = """{"start_time": 0, "end_time": 10, "output_points": 11, "spacing": "linear", "solver": "ndf",
                       "rtol": 1e-9, "abstol": ABSTOL, "time_unit": "year"}"""

@testset "dy/dp of a compartment the floor holds" begin
    # A loses a fixed k a year and feeds B in proportion to itself: A' = -k - lam A, B' = lam A, so
    # A = (1 + k/lam) e^(-lam t) - k/lam until it empties at t* = ln(1 + lam/k)/lam, and the floor holds it at
    # zero from then on, for every k near this one. Its dA/dk is zero there, and B, fed nothing, keeps what it
    # had: B = 1 - k t*, so dB/dk = -t* + 1/(k + lam) and dB/dlam = -k dt*/dlam. The sensitivity was integrated
    # as if the floor were not there: dA/dk went on falling past t*, and B took lam times it.
    k, lam = 0.2, 0.1
    emptied() = K.parse_json("""{"name": "emptied", "simulation": $(replace(_FLOOR_SIM, "ABSTOL" => "1e-10")),
        "parameters": [{"name": "k", "value": $k, "index_lists": []}, {"name": "lam", "value": $lam, "index_lists": []}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}, {"name": "B", "initial": "0", "index_lists": []}],
        "transfers": [{"name": "Out", "from": "A", "to": null, "rate": "k", "multiply_by_donor": false, "index_lists": []},
                      {"name": "AB", "from": "A", "to": "B", "rate": "lam", "index_lists": []}]}""")
    t_star = log(1 + lam / k) / lam
    dt_dlam = -t_star / lam + 1 / (lam * (k + lam))
    for differenced in (false, true), jacobian in ("analytic", "numeric")
        m = emptied()
        m["simulation"]["jacobian"] = jacobian
        r = K.run_sensitivity(K.Model(m), ["k", "lam"]; differenced)
        held = r.t .> t_star
        @test maximum(abs.(r.sens[1][1][.!held] .- (exp.(-lam .* r.t[.!held]) .- 1) ./ lam)) < 1e-6
        @test maximum(abs.(r.y[1][held])) < 1e-12
        @test maximum(abs.(r.sens[1][1][held])) < 1e-9 && maximum(abs.(r.sens[2][1][held])) < 1e-9
        @test maximum(abs.(r.sens[1][2][held] ./ (-t_star + 1 / (k + lam)) .- 1)) < 1e-6
        @test maximum(abs.(r.sens[2][2][held] ./ (-k * dt_dlam) .- 1)) < 1e-5
    end
    # Held and released again: A' = c t - k empties A, holds it while c t < k, and lets it go at t2 = k/c, from
    # when A = c (t - t2)^2/2 and dA/dk = -(t - t2). Integrated through the hold as if the floor were not there,
    # dA/dk was -t.
    released = K.parse_json("""{"name": "released", "simulation": $(replace(_FLOOR_SIM, "ABSTOL" => "1e-12")),
        "parameters": [{"name": "k", "value": 0.5, "index_lists": []}, {"name": "c", "value": 0.1, "index_lists": []}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}],
        "inflows": [{"name": "In", "to": "A", "rate": "c * time()", "index_lists": []}],
        "transfers": [{"name": "Out", "from": "A", "to": null, "rate": "k", "multiply_by_donor": false, "index_lists": []}]}""")
    r = K.run_sensitivity(K.Model(released), ["k", "c"])
    t1 = 5 - sqrt(5)
    before, held, after = r.t .< t1, (r.t .>= t1) .& (r.t .<= 5), r.t .> 5
    @test maximum(abs.(r.sens[1][1][before] .+ r.t[before])) < 1e-6
    @test maximum(abs.(r.sens[1][1][held])) < 1e-9 && maximum(abs.(r.sens[2][1][held])) < 1e-9
    @test maximum(abs.(r.sens[1][1][after] ./ .-(r.t[after] .- 5) .- 1)) < 1e-5
    @test maximum(abs.(r.sens[2][1][after] ./ ((r.t[after] .- 5) .^ 2 ./ 2 .+ 5 .* (r.t[after] .- 5)) .- 1)) < 1e-4
end

@testset "a parameter that places a switch time beside a transport is refused" begin
    # The builder writes the transports out into a project of its own, whose blocks are copies: the parameter was
    # moved there and the switch times asked of the project handed in, so the corner it places was never seen.
    model(transport) = K.parse_json("""{"name": "corner", "simulation": {"start_time": 0, "end_time": 100,
        "output_points": 5, "spacing": "linear", "solver": "ndf", "rtol": 1e-8, "abstol": 1e-12, "time_unit": "year",
        "switch_times": ["t_on"]},
        "parameters": [{"name": "k", "value": 0.01, "index_lists": []}, {"name": "t_on", "value": 40, "index_lists": []}],
        $(transport ? "\"transports\": [\"Col\"]," : "")
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}, {"name": "B", "initial": "0", "index_lists": []}
                         $(transport ? """, {"name": "Top", "system": "Col", "transport": "begin", "initial": "0", "index_lists": []},
                         {"name": "Bottom", "system": "Col", "transport": "end", "initial": "0", "index_lists": []}""" : "")],
        $(transport ? """"expressions": [{"name": "N", "system": "Col", "transport": "number", "equation": "3", "index_lists": []},
                         {"name": "Counter", "system": "Col", "transport": "counter", "index_lists": []}],""" : "")
        "transfers": [{"name": "a2b", "from": "A", "to": "B", "rate": "k", "index_lists": []}
                      $(transport ? """, {"name": "Down", "system": "Col", "from": "Col.Top", "to": "Col.Bottom", "rate": "k", "index_lists": []}""" : "")],
        "inflows": [{"name": "In", "to": "$(transport ? "Col.Top" : "A")", "rate": "if(time() >= t_on, 1, 0)", "index_lists": []}]}""")
    for transport in (false, true)
        e = try
            K.run_sensitivity(K.Model(model(transport)), ["t_on"])
            nothing
        catch err
            err
        end
        @test e isa K.SensitivityError && startswith(e.message, "'t_on' places a corner of the run")
        @test length(K.run_sensitivity(K.Model(model(transport)), ["k"]).t) ==
              length(K.run_project(K.project(K.Model(model(transport)))).t)
    end
end

"""The far-field example on two cells of each kind, its matrix layers laid out `grid`; with `surface` ("f" or
"aperture"), the path's own settings as parameters too -- its travel time, Peclet number, depth and wetted surface."""
function farfield_model(grid="matched", surface=nothing)
    m = K.parse_json(read(joinpath(ANALYSIS_EXAMPLES, "farfield.json"), String))
    ff = m["farfields"][1]
    ff["n_f"] = 2
    ff["n_m"] = 2
    ff["grid"] = grid
    if surface !== nothing
        p(name, value, unit) = push!(m["parameters"], K.JDict("name" => name, "value" => value, "unit" => unit,
                                                               "index_lists" => Any[]))
        p("TW", 50, "year")
        p("Pe", 2, "")
        p("Depth", 12.5, "m")
        ff["tw"], ff["pe"], ff["pen_dep"] = "TW", "Pe", "Depth"
        if surface == "f"
            p("F", 1e5, "year/m")
            ff["f"] = "F"
        else
            p("Gap", 1e-3, "m")
            ff["surface"], ff["aperture"] = "aperture", "Gap"
        end
    end
    return K.Model(m)
end

@testset "dy/dp past a far-field path" begin
    # A path's cells are states and its rates follow its settings: along a parameter,
    # df/dp is the rates' own derivative -- the transport matrix's and the release
    # weights' -- over matched layers held for the run, as a difference holds them, or
    # reference layers that follow the settings. Against a central difference of the
    # derivative, what is left is the difference's own error.
    small() = farfield_model()
    for (grid, surface) in (("matched", nothing), ("reference", nothing), ("reference", "f"), ("matched", "aperture"))
        sys = K.build_system(K.project(farfield_model(grid, surface)))
        t = K.param_tangent(sys)
        @test t.available
        y = [0.5 + 0.1 * (i - 1) for i in 1:sys.nstate]
        f(slot, p) = (sys.P[slot+1] = p; K.evaluate_invariant!(sys); out = zeros(sys.nstate);
                      K.rhs!(sys, out, 1000.0, y); out)
        for e in K.parameter_slots(sys)
            label = K.slot_label(e)
            (startswith(label, "leach_rate") || startswith(label, "well_")) && continue
            w = zeros(sys.nparam)
            w[e["slot"]+1] = 1.0
            got = K.param_pvp(t.plan, 1000.0, y, w)
            p0 = sys.P[e["slot"]+1]
            h = abs(p0) * 1e-4
            fd = (f(e["slot"], p0 + h) .- f(e["slot"], p0 - h)) ./ (2h)
            f(e["slot"], p0)
            @test maximum(abs.(got .- fd)) <= 1e-6 * maximum(abs.(fd))
        end
    end
    # Along a diffusivity the run goes through.
    r = K.run_sensitivity(small(), ["De_matrix[U-234]"])
    @test r.tangent && r.stats["nsteps"] > 100 && all(isfinite, r.sens[1][1])
    # U-234's leach rate: a parameter no setting of the path reads.
    r = K.run_sensitivity(small(), ["leach_rate[U-234]"])
    @test r.tangent && r.stats["nsteps"] > 100 && all(isfinite, r.sens[1][1])
    # The travel time, with a budget of steps the run keeps to: generated, it goes
    # through well inside it; differenced it does not -- a difference is right to
    # about eight figures of f·p, against dy/dp held to rtol of the state over the
    # parameter -- and the run says so, the solver's own words its hint.
    budgeted() = (m = farfield_model("matched", "f"); m.raw["simulation"]["max_steps"] = 5000; m)
    r = K.run_sensitivity(budgeted(), ["TW"])
    @test r.tangent && r.stats["nsteps"] < 5000 && all(isfinite, r.sens[1][1])
    e = try
        K.run_sensitivity(budgeted(), ["TW"]; differenced=true)
        nothing
    catch err
        err
    end
    @test e isa K.SolverError && e.kind == "steps"
    @test startswith(e.message, "The sensitivity equations could not be integrated past t=")
    @test occursin("df/dp along TW is worked out by a difference, as asked, which is right to about eight figures",
                   e.message)
    @test endswith(e.message, "and no less than the absolute tolerance over it, 2.0e-18 for TW. Looser tolerances " *
                              "are the first thing to try.")
    @test occursin(r"^Exceeded 5000 steps at t=[^ ]+\. Nothing this solver can do with the step size will finish " *
                   r"this run\.$", e.hint)
end

# --- against the Python package -----------------------------------------------------------------

_fx(v) = v isa AbstractDict ? (haskey(v, "\$f") ? parse(Float64, v["\$f"]) :
                               Dict{String,Any}(String(k) => _fx(x) for (k, x) in v)) :
         v isa AbstractVector ? Any[_fx(x) for x in v] : v
_mine(v) = v isa AbstractDict ? Dict{String,Any}(String(k) => _mine(x) for (k, x) in v) :
           v isa NamedTuple ? Dict{String,Any}(String(k) => _mine(x) for (k, x) in pairs(v)) :
           v isa AbstractVector ? Any[_mine(x) for x in v] : v
"""Equal as JSON is: numbers by value (a NaN equal to a NaN), whatever their type."""
_alike(a, b) = (a isa Real && !(a isa Bool) && b isa Real && !(b isa Bool)) ? isequal(Float64(a), Float64(b)) :
               (a isa AbstractDict && b isa AbstractDict) ?
               (Set(keys(a)) == Set(keys(b)) && all(_alike(a[k], b[k]) for k in keys(a))) :
               (a isa AbstractVector && b isa AbstractVector) ?
               (length(a) == length(b) && all(_alike(x, y) for (x, y) in zip(a, b))) : isequal(a, b)
_hexes(v) = Float64[parse(Float64, s) for s in v]

@testset "the analyses against the Python package" begin
    if isempty(ANALYSIS_FIXTURES)
        @info "No analysis fixtures: run tools/analysis_fixtures.py OUTDIR and pass OUTDIR in " *
              "KOMPARTMENT_ANALYSIS_FIXTURES to check the designs, calibrations and dy/dp bit for bit"
        @test true
    else
        @testset "design $(splitext(f)[1])" for f in sort(readdir(joinpath(ANALYSIS_FIXTURES, "designs")))
            fx = K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "designs", f), String))
            proj = K.project(K.Model(fx["model"]))
            varied = fx["varied"] === nothing ? nothing : String[v for v in fx["varied"]]
            d = K.design_for(proj, K.build_system(proj); seed=fx["seed"], gsa=fx["gsa"], varied)
            @test d.names == fx["names"] && d.iterations == fx["iterations"]
            @test isequal(d.gsa_design["u"], permutedims(reduce(hcat, [_hexes(r) for r in fx["u"]])))
            @test isequal(d.values, permutedims(reduce(hcat, [_hexes(r) for r in fx["values"]])))
            @test _alike(_mine(K._sample_stats(d.stats)["gsa"]), _fx(fx["stats"]))
        end
        @testset "samples, tornados and designs drawn at random" begin
            for case in K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "drawn.json"), String)), want in case["designs"]
                proj = K.Project(deepcopy(case["model"]))
                options = Dict(Symbol(k) => v for (k, v) in want["options"])
                d = try K.design_for(proj, K.build_system(proj); options...) catch e e end
                if haskey(want, "error")
                    @test d isa ArgumentError && d.msg == want["error"]
                    continue
                end
                same = d isa K.SampleDesign && d.names == want["names"] && d.iterations == want["iterations"] &&
                       isequal(d.values, permutedims(reduce(hcat, [_hexes(r) for r in want["values"]]))) &&
                       _alike(_mine(K._sample_stats(d.stats)), _fx(want["stats"]))
                same || @info "a design differs" want["options"] case["model"]
                @test same
            end
        end
        @testset "correlations where some realisations have no number" begin
            for c in K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "ranks.json"), String))
                cols, M = _hexes.(c["cols"]), permutedims(reduce(hcat, _hexes.(c["values"])))
                n = size(M, 1)
                mask = c["mask"] === nothing ? nothing : Bool[m for m in c["mask"]]
                column(j) = Float64[mask === nothing || mask[i] ? M[i, j] : NaN for i in 1:n]
                @test all(isequal(collect(K._sn_at_time(cols, column(j), n)), [_hexes(p), _hexes(r)]) for (j, (p, r)) in enumerate(c["at"]))
                @test all(isequal(K.sn_over_time(x, M, n, mask), _hexes(want)) for (x, want) in zip(cols, c["over"]))
                rows = [(r["k"] - 1, r["pearson"], r["spearman"]) for r in K.sn_ranked(cols, column(size(M, 2)), n)]
                @test isequal(rows, [(k, parse(Float64, p), parse(Float64, r)) for (k, p, r) in c["ranked"]])
            end
        end
        @testset "calibration $(splitext(f)[1])" for f in sort(readdir(joinpath(ANALYSIS_FIXTURES, "calibrations")))
            fx = K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "calibrations", f), String))
            steps = Any[]
            got = try
                K.calibrate(_ex(fx["file"]); targets=get(fx, "targets", nothing),
                            variables=get(fx, "variables", nothing), method=get(fx, "method", nothing),
                            max_evals=get(fx, "maxEvals", nothing), seed=get(fx, "seed", nothing),
                            on_progress=p -> push!(steps, p))
            catch e
                e isa K.OptimiseError || rethrow()
                e
            end
            if haskey(fx, "error")
                @test got isa K.OptimiseError && got.message == fx["error"][2]
            else
                delete!(got, "ms")
                @test _alike(_mine(got), _fx(fx["result"]))
                @test _alike(_mine(steps), _fx(fx["steps"]))
            end
        end
        checks = joinpath(ANALYSIS_FIXTURES, "checkruns")
        @testset "check the run $(splitext(f)[1])" for f in (isdir(checks) ? sort(readdir(checks)) : String[])
            fx = K.parse_json(read(joinpath(checks, f), String))
            if haskey(fx, "labels")
                raw = fx["model"]
                held = K.run_project(K.Project(K.jcopy(raw)))
                @test K.state_labels(held.system) == fx["labels"]
                report = K.check_run(held, p -> K.run_project(p); model=K.jcopy(raw))
                delete!(report["careful"], "ms")
                @test _alike(_mine(report), _fx(fx["report"]))
            else
                proj = K.Project(fx["model"])
                sys = K.build_system(proj)
                for c in fx["cases"]
                    run_of(r) = (project=proj, system=sys, t=Float64[x for x in _fx(r["t"])],
                                 y=[Float64[x for x in row] for row in _fx(r["y"])], stats=Dict{String,Any}())
                    @test _alike(_mine(K.compare_runs(run_of(c["held"]), run_of(c["careful"]))), _fx(c["report"]))
                end
            end
        end
        @testset "dy/dp $(splitext(f)[1])" for f in sort(readdir(joinpath(ANALYSIS_FIXTURES, "sensitivity")))
            fx = K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "sensitivity", f), String))
            got = try
                K.run_sensitivity(K.Model(fx["model"]), String[p for p in fx["parameters"]];
                                  differenced=fx["differenced"])
            catch e
                e
            end
            if haskey(fx, "error")
                @test got isa Exception && sprint(showerror, got) == fx["error"][2]
                # A solve that gives up: the solver's own words, as its hint.
                fx["error"][3] === nothing || @test got.hint == fx["error"][3]
            else
                @test got.t == _hexes(fx["t"])
                @test all(isequal(got.y[i], _hexes(fx["y"][i])) for i in eachindex(fx["y"]))
                @test all(isequal(got.sens[k][i], _hexes(fx["sens"][k][i]))
                          for k in eachindex(fx["sens"]) for i in eachindex(fx["sens"][k]))
                @test got.stats["nsteps"] == fx["nsteps"] && got.stats["restarts"] == fx["restarts"]
                @test _alike(_mine(got.chosen), _fx(fx["chosen"]))
                @test [(s["offset"], s["label"], s["hidden"]) for s in got.series] ==
                      [(s["offset"], s["label"], s["hidden"]) for s in fx["series"]]
            end
        end
        @testset "df/dp generated: $name" for (name, want) in
                K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "tangents.json"), String))
            t = K.param_tangent(K.build_system(K.project(_ex(name))))
            @test t.available == want["available"] && t.reason == want["reason"]
        end
        # A far-field path's rates' derivative itself, along every parameter.
        @testset "df/dp past a far-field path: $name" for (name, fx) in
                K.parse_json(read(joinpath(ANALYSIS_FIXTURES, "pvp.json"), String))
            sys = K.build_system(K.project(K.Model(fx["model"])))
            t = K.param_tangent(sys)
            @test t.available
            differ = String[]
            for p in fx["points"]
                w = zeros(sys.nparam)
                w[p["slot"]+1] = 1.0
                got = K.param_pvp(t.plan, parse(Float64, p["t"]), _hexes(p["y"]), w)
                isequal(got, _hexes(p["out"])) || push!(differ, "slot $(p["slot"]) at t=$(p["t"])")
            end
            @test isempty(differ)
        end
    end
end
