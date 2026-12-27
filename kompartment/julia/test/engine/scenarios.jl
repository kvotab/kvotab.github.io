# A model's scenarios run one after the other and side by side on threads:
# the same runs either way, each the run of the model with its scenario chosen.

module ScenarioTests

using Test
using Kompartment
const K = Kompartment

@testset "scenarios" begin
    m = K.load(joinpath(@__DIR__, "..", "..", "..", "examples", "scenarios.json"))
    one = run_scenarios(m)
    @test collect(keys(one)) == ["Present", "Warmer and wetter", "Drier"]
    many = run_scenarios(m; threads=Threads.nthreads())
    @test all(one[k].t == many[k].t && one[k].y == many[k].y for k in keys(one))
    # Each is the model's own run with that scenario.
    raw = K.jcopy(m.raw)
    raw["scenario"] = "Drier"
    alone = run(K.Model(raw))
    @test alone.y == one["Drier"].y
    # Some, by name, with a setting replaced.
    two = run_scenarios(m, ["Drier", "Present"]; end_time=10)
    @test collect(keys(two)) == ["Drier", "Present"]
    @test two["Drier"].t[end] == 10
    @test_throws ArgumentError run_scenarios(K.load(joinpath(@__DIR__, "..", "..", "..", "examples", "decay-chain.json")))
    @test startswith(String(write_scenarios_hdf5(one)), "\x89HDF")
end

@testset "a scenario is called by the text of its name, where a file has a number for one" begin
    # The years the scenarios are of, as a script writes them: each is a run of its own.
    raw = K.parse_json("""{"simulation": {"start_time": 0, "end_time": 10, "output_points": 3, "spacing": "linear"},
        "index_lists": [{"name": "Year", "for_scenarios": true, "indices": [{"name": 2030}, {"name": 2050}, {"name": 2100, "enabled": false}]}],
        "parameters": [{"name": "rain", "index_lists": ["Year"], "value": 1,
                        "entries": [{"index": {"Year": 2030}, "value": 3}, {"index": {"Year": 2050}, "value": 5}]}],
        "compartments": [{"name": "A", "initial": "rain", "index_lists": []}]}""")
    begins(m) = run(m)["A"][1]
    @test [(name, r["A"][1]) for (name, r) in run_scenarios(K.Model(raw))] == [("2030", 3), ("2050", 5)]
    @test [(name, r["A"][1]) for (name, r) in run_scenarios(K.Model(raw), ["2050"])] == [("2050", 5)]
    @test [begins(K.Model(merge(raw, K.JDict("scenario" => asked)))) for asked in (nothing, "2030", 2050, "2050", "2100", "1990")] == [3, 3, 5, 5, 3, 3]
    m = K.Model(raw)
    m.scenario = "2050"
    @test m.scenario == 2050 && begins(m) == 5
    @test_throws "'2100' is not a scenario in this model (2030, 2050)" m.scenario = "2100"
end

@testset "a flux kept to a part of the scenarios runs in that part" begin
    # 100 of a thing, and a loss of 0.2 a year for ten years written for `b` of a sub-set of the scenarios, or for the
    # group `y` of them: exp(-2) of it left in the scenarios that is, and the whole of it in the others.
    lists = """{"name": "Case", "for_scenarios": true, "indices": ["a", "b", "c"]},
        {"name": "Wet", "sub_set_of": "Case", "indices": ["a", "b"]},
        {"name": "Class", "indices": ["x", "y"], "mapping": {"to": "Case", "pairs": [{"from": "x", "to": "a"},
            {"from": "y", "to": "b"}, {"from": "y", "to": "c"}]}}"""
    for (over, at, lost) in (("Wet", "b", ["b"]), ("Class", "y", ["b", "c"]))
        m = K.from_json("""{"name": "Part", "index_lists": [$lists], "compartments": [{"name": "A", "index_lists": ["Case"], "initial": "100"}],
            "simulation": {"start_time": 0, "end_time": 10, "output_points": 3, "spacing": "linear", "rtol": 1e-8, "abstol": 1e-10},
            "transfers": [{"name": "Loss", "from": "A", "to": null, "rate": "0", "index_lists": ["$over"],
                           "entries": [{"index": {"$over": "$at"}, "rate": "0.2"}]}]}""")
        for (scenario, r) in run_scenarios(m)
            @test isapprox(r["A"][end], scenario in lost ? 100 * exp(-2) : 100; rtol=1e-6)
        end
    end
end

@testset "a constant with a value per scenario, and the list a file of results calls them by" begin
    # Also where it is a sub-set of the scenarios that says so, and the constant has values over that.
    m = K.from_json("""{"name": "Turns", "index_lists": [{"name": "Case", "indices": ["a", "b", "c"]},
            {"name": "Wet", "sub_set_of": "Case", "for_scenarios": true, "indices": ["a", "b"]}],
        "parameters": [{"name": "t_on", "value": 1, "index_lists": ["Case"],
                        "entries": [{"index": {"Case": "b"}, "value": 5}, {"index": {"Case": "c"}, "value": 7}]},
                       {"name": "u_on", "value": 2, "index_lists": ["Wet"], "entries": [{"index": {"Wet": "b"}, "value": 6}]}],
        "compartments": [{"name": "A", "initial": "1"}], "expressions": [{"name": "E", "equation": "t_on + u_on"}],
        "simulation": {"start_time": 0, "end_time": 10, "output_points": 3, "spacing": "linear", "switch_times": ["t_on", "u_on"]}}""")
    runs = run_scenarios(m)
    for (scenario, times) in ("a" => [1, 2], "b" => [5, 6], "c" => [2, 7])
        m.scenario = scenario
        @test K.switch_times(K.project(m)) == times && all(==(sum(times)), runs[scenario]["E"])
    end
    @test K.scenarios_tree(runs).children["A"].attrs["IndexLists"] == ["Case"]
end

end # module
