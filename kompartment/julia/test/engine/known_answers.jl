# Runs checked against closed forms and against the application's rules,
# needing nothing but this package and the bundled examples.

using Test
using LinearAlgebra
using Kompartment
const K = Kompartment

const EXAMPLES = joinpath(@__DIR__, "..", "..", "..", "examples")

@testset "known answers" begin
    @testset "exponential decay against exp(-kt)" begin
        res = run(K.load(joinpath(EXAMPLES, "exponential-decay.json")))
        y = res["y"]
        exact = res["Exact"]
        @test maximum(abs.(y .- exact)) < 1e-6
        @test exact[end] ≈ exp(-10.0) rtol = 1e-14
    end

    @testset "a decay chain against the matrix exponential" begin
        m = K.load(joinpath(EXAMPLES, "decay-chain.json"))
        res = run(m)
        p = K.project(m)
        dm = K.decay_model(p)
        n = length(dm.names)
        # dA/dt = M A, activities: each daughter grows by its own lambda times the parent's share.
        M = zeros(n, n)
        for i in 1:n
            M[i, i] = -dm.lambdas[i]
            for par in dm.parents[i]
                M[i, par.index+1] += par.lambda * par.ratio
            end
        end
        A0 = zeros(n)
        A0[1] = 1e12
        for (k, t) in enumerate(res.t)
            k % 40 == 0 || continue
            exact = exp(M * t) * A0
            for (i, name) in enumerate(dm.names)
                got = res["Waste [$name]"][k]
                @test isapprox(got, exact[i]; rtol=1e-5, atol=1e-6 * maximum(abs, exact))
            end
        end
    end

    @testset "an event at an output time lands on it, one row there" begin
        # `max(20 - time, 0)` reaches zero at 20, where there is a row. The
        # search stops anywhere from a crossing to its tolerance past it, and
        # one exactly at an output time is put on it -- not on the row or a few
        # ulps after it as the last bits fall, with the event's own row beside
        # it (`an event at an output time lands on it on every solver` in the
        # application's test/run.js). Each solver, with its tolerance an ulp
        # or a few apart to give it other step sequences.
        for solver in ("ndf", "ros23", "dp45"), k in (0, 1, -1, 2, -3, 5)
            rtol = reinterpret(Float64, reinterpret(Int64, 1e-8) + k)
            m = K.from_json("""{"name": "Lake", "simulation": {"start_time": 0, "end_time": 40, "output_points": 9,
                "spacing": "linear", "solver": "$solver", "rtol": $(repr(rtol)), "abstol": 1e-12, "time_unit": "year"},
                "compartments": [{"name": "Lake", "initial": "1000"}, {"name": "Soil", "initial": "0"}],
                "transfers": [{"name": "Outflow", "from": "Lake", "to": null, "rate": "0.1"}],
                "expressions": [{"name": "V", "equation": "max(20 - time, 0)"}],
                "triggers": [{"name": "Gone", "first": "0", "second": "V", "direction": "rising"}],
                "events": [{"name": "Dried", "timing": "trigger", "trigger": "Gone",
                            "actions": [{"kind": "move", "from": "Lake", "to": "Soil", "fraction": "0.5"}]}]}""")
            res = run(m)
            @test length(res.t) == 9
            @test filter(t -> abs(t - 20) < 1e-6, res.t) == [20.0]
            # The row at the crossing is the state before it, and half of that
            # lake is in the soil from then on.
            lake, soil = res["Lake"], res["Soil"]
            @test soil[5] == 0
            @test abs(soil[6] / (lake[5] / 2) - 1) < 1e-12
        end
    end

    @testset "a time asked for is in the merged output itself" begin
        # Spaced `both`, a time asked for is a row itself, not the step nearest
        # to it (`output times can be a list of series, or the solver's own
        # steps` in the application's test/run.js). A rate that is a table read
        # at the clock steps up at 61,900 years, and the solver closes on that
        # time with ever shorter steps, the last of them within the merging
        # tolerance of it. The row kept was that step: the state of the time
        # with the rate of before it, so the run had no row at the time asked
        # for and none with the top of the release, which is at that time.
        T = 61900.0
        asked = [0.0, 1000.0, 61899.99381, T, 61950.0, 100000.0]
        thaw(spacing) = run(K.from_json("""{"name": "Thaw", "simulation": {"start_time": 0, "end_time": 100000,
            "output_points": 250, "spacing": "$spacing", "solver": "ndf", "rtol": 1e-3, "abstol": 1e-3, "time_unit": "year",
            "switch_times": [61900],
            "output_times": [{"kind": "times", "times": [0, 1000, 61899.99381, 61900, 61950, 100000]}]},
            "compartments": [{"name": "A", "initial": "1e12"}, {"name": "B", "initial": "0"}],
            "transfers": [{"name": "out", "from": "A", "to": "B", "rate": "k"}],
            "expressions": [{"name": "release", "equation": "k * A"}],
            "lookups": [{"name": "k", "interpolation": "below", "points": [[0, 0], [61900, 1000], [100000, 1000]]}]}"""))
        just_before(t) = filter(v -> v < T && T - v <= T * 1e-9, t)
        # What makes this a test: without such a step it would show nothing.
        @test !isempty(just_before(thaw("solver").t))
        res = thaw("both")
        @test all(in(res.t), asked)
        @test isempty(just_before(res.t))
        @test all(diff(res.t) .> 0)
        at = findfirst(==(T), res.t)
        release = res["release"]
        @test at !== nothing && abs(release[at] / 1e15 - 1) < 1e-6
        @test at !== nothing && release[at-1] == 0 && all(release[at+1:end] .< release[at])
    end

    @testset "every bundled example runs" begin
        for f in sort(filter(endswith(".json"), readdir(EXAMPLES)))
            m = K.load(joinpath(EXAMPLES, f))
            local res
            try
                res = run(m)
            catch e
                e isa K.BuildError && occursin("not supported", e.message) && continue
                rethrow()
            end
            @test length(res.t) >= 2
            @test all(o -> haskey(o, "label"), K.outputs(res))
            cols = K.series_many(res, K.outputs(res))
            @test all(c -> length(c) == length(res.t), cols)
        end
    end

    @testset "a run is reproducible and a clone runs alike" begin
        m = K.load(joinpath(EXAMPLES, "recorders.json"))
        p = K.project(m)
        sys = K.build_system(p)
        a = K.run_project(p; system=sys)
        b = K.run_project(p; system=K.clone_system(sys))
        c = K.run_project(p; system=sys)
        for (x, y, z) in zip(K.series_many(a, K.outputs(a)), K.series_many(b, K.outputs(b)), K.series_many(c, K.outputs(c)))
            @test all(x .=== y)
            @test all(x .=== z)
        end
    end

    @testset "the decay pairs a model names are the ones its run uses" begin
        in_a_run(m) = (d = K.decay_model(K.project(m)); Set((d.names[p.index+1], n) for (n, ps) in zip(d.names, d.parents) for p in ps))
        shown(m) = Set((p[1], p[2]) for p in K.decay_chains(m))
        m = K.Model(K.parse_json("""{"name": "Off", "nuclides": ["U-238", "U-234", "Th-230", "Cs-137", "Ba-137m"]}"""))
        K.set_index_enabled!(m, "Radionuclides", "U-234", false)
        @test shown(m) == Set([("U-238", "Th-230"), ("Cs-137", "Ba-137m")]) == in_a_run(m)
        K.set_decay_ratio!(m, "Cs-137", "Ba-137m", 0.9)
        @test shown(m) == Set([("U-238", "Th-230"), ("Cs-137", "Ba-137m")]) == in_a_run(m)
        m = K.Model(K.parse_json("""{"name": "Sink", "nuclides": ["U-236", "Ra-228", "Cs-137", "Ba-137m"],
            "simulation": {"decay_ceiling": 1e10}}"""))
        @test shown(m) == Set([("Cs-137", "Ba-137m")]) == in_a_run(m)
        K.set_decay_ratio!(m, "Cs-137", "Ba-137m", 0.9)
        @test shown(m) == Set([("Cs-137", "Ba-137m")]) == in_a_run(m)
    end

    @testset "an empty chain list means no decay chains, as the application reads it" begin
        raw = K.parse_json("""{"name": "No chains", "nuclides": ["Sr-90", "Y-90"], "chains": [],
            "simulation": {"end_time": 100, "output_points": 5}, "compartments": [{"name": "Soil", "initial": "1"}]}""")
        m = K.Model(raw)
        @test K.project(m).chains == Any[]
        @test haskey(K.project_to_json(K.project(m)), "chains")
        @test isempty(K.decay_chains(m)) && K.has_own_chains(m)
        @test run(m)["Soil [Y-90]"][end] == 0.0
        K.add_decay_pair!(m, "Sr-90", "Y-90")
        @test K.decay_chains(m) == Tuple[("Sr-90", "Y-90", 1)]
        delete!(raw, "chains")
        @test run(K.Model(raw))["Soil [Y-90]"][end] > 0.0
    end

    @testset "an event a trigger sets off acts at the crossing" begin
        # A lake drains at 0.1 a year and empties into the soil the moment its
        # volume, 20 less the time, comes down to nothing (the application's
        # test of the same name).
        lake(dry) = K.Model(K.parse_json("""{"name": "drying",
            "simulation": {"start_time": 0, "end_time": 40, "output_points": 9, "spacing": "linear", "solver": "ndf",
                           "rtol": 1e-9, "abstol": 1e-12, "time_unit": "year"},
            "nuclides": ["Cs-137", "I-129"],
            "index_lists": [{"name": "RN", "for_contaminants": true, "indices": [{"name": "Cs-137"}, {"name": "I-129"}]}],
            "compartments": [{"name": "Lake", "index_lists": ["RN"], "initial": "1000", "handle_decay": false,
                              "entries": [{"index": {"RN": "I-129"}, "initial": "2000"}]},
                             {"name": "Soil", "index_lists": ["RN"], "initial": "0", "handle_decay": false}],
            "transfers": [{"name": "Outflow", "from": "Lake", "to": null, "rate": "0.1", "index_lists": ["RN"]}],
            "expressions": [{"name": "V", "equation": "max(20 - time, 0)", "index_lists": []}],
            "triggers": [{"name": "Gone", "first": "0", "second": "V", "direction": "rising", "index_lists": []},
                         {"name": "Low", "first": "Lake", "second": "500", "direction": "falling", "index_lists": ["RN"]}],
            "events": [$dry]}"""))
        whole = """{"name": "Dry", "timing": "trigger", "trigger": "Gone",
                    "actions": [{"kind": "move", "from": "Lake", "to": "Soil", "fraction": "1.0"}]}"""
        for solver in ("ndf", "ros23", "dp45")
            m = lake(whole)
            K.simulation(m)["solver"] = solver
            res = run(m)
            # The crossing is at 20, an output time, and is put on it: the
            # row there is the crossing's, and none stands beside it.
            k = findfirst(==(20.0), res.t)
            @test k !== nothing && res.t[k+1] == 25.0 && !any(t -> 20 < t < 20 + 1e-9, res.t)
            # The row at the crossing is the state before; the next, after.
            @test isapprox(res["Lake [Cs-137]"][k], 1000 * exp(-2); rtol=1e-6)
            @test res["Soil [Cs-137]"][k] == 0.0 && res["Lake [Cs-137]"][k+1] == 0.0
            @test res["Soil [I-129]"][end] == res["Lake [I-129]"][k]
            @test res["Dry"][k] == 0.0 && res["Dry"][end] == 1.0
            @test res.stats["jumps"] == 1
        end
        # An indexed trigger named whole sets it off at each index's crossing; named at one, at that one.
        tenth(trigger) = """{"name": "Dry", "timing": "trigger", "trigger": "$trigger",
                             "actions": [{"kind": "move", "from": "Lake", "to": "Soil", "fraction": "0.1"}]}"""
        twice = run(lake(tenth("Low")))
        @test twice["Dry"][end] == 2.0 && twice.stats["jumps"] == 2
        @test isapprox(twice["Lake [Cs-137]"][end], 1000 * exp(-4) * 0.81; rtol=1e-6)
        once = run(lake(tenth("Low[I-129]")))
        @test once["Dry"][end] == 1.0 && isapprox(once["Lake [Cs-137]"][end], 1000 * exp(-4) * 0.9; rtol=1e-6)
        # What it names has to be a trigger.
        @test_throws K.BuildError run(lake(replace(whole, "\"Gone\"" => "\"Soil\"")))
    end

    @testset "output points are asked of the two shorthands alone" begin
        # A list of series, the solver's own points and the two together carry their own times: a count
        # left in the field from a shorthand is refused only where a grid is spread over it, and where
        # those spacings fall back to the shorthand grid, one that could not be a count is the default.
        raw(spacing, count; times="[]") = K.parse_json("""{"name": "Left over",
            "simulation": {"start_time": 0, "end_time": 1000, "output_points": $(something(count, "null")),
                           "spacing": "$spacing", "output_times": $times, "solver": "ndf", "time_unit": "year"},
            "compartments": [{"name": "A", "initial": "1"}],
            "transfers": [{"name": "Out", "from": "A", "to": null, "rate": "0.01"}]}""")
        grid(spacing, count; times="[]") = K.time_grid(K.Project(raw(spacing, count; times)))
        listed = """[{"kind": "linear", "points": 5, "from": 0, "to": 10}]"""
        for spacing in ("log", "linear"), count in (0, 1.4, -5, 1e9, nothing)
            @test_throws K.ValidationError K.Project(raw(spacing, count))
        end
        for count in (0, 1.4, -5, 1e9, nothing)
            @test length(grid("solver", count)) == 250
            @test length(grid("both", count)) == 250
            @test grid("series", count; times=listed) == grid("series", 40; times=listed)
            @test length(run(K.Model(raw("solver", count))).t) > 2
        end
        @test length(grid("solver", 40)) == 40 && length(grid("both", 2.4)) == 2
        @test grid("log", 40) == grid("solver", 40)
    end
end
