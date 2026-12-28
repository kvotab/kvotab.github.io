# The editing API against the Python package's: the same edits make the same
# file, byte for byte, refuse what it refuses with the same words, and return
# what it returns.
#
# tools/edit_fixtures.py writes the fixtures -- made-up models and every
# bundled example, each with a list of edits applied through the Python
# package, and after each the model's to_json() text, the refusal or what the
# call returned:
#
#     python3 tools/edit_fixtures.py DIR
#     KOMPARTMENT_EDIT_FIXTURES=DIR julia --project test/model/edit.jl
#
# The checks that need no fixtures run without them.

module EditTests

using Test
using Dates
using Kompartment
const K = Kompartment

const DIR = get(ENV, "KOMPARTMENT_EDIT_FIXTURES", "")

# --- fixture-free checks ---------------------------------------------------------------------------------

"""What is said of an edit that is refused, `nothing` of one that is made."""
function said(f)
    try
        f()
    catch e
        e isa K.EditError || rethrow()
        return e.message
    end
    return nothing
end

opened(text) = K.Model(K.parse_json(text))

"""A model whose form is not looked at first: what an edit and `check` make of one that no file may hold, and that
a program may have put together all the same."""
unchecked(raw) = K.Model(K._normalise_raw(raw), nothing, nothing)

"""Lists that are parts of one another, a grouping, one that stands on its own and the scenarios."""
const LISTS = """
    {"name": "Object", "indices": ["a", "b", "c"]}, {"name": "Wet", "sub_set_of": "Object", "indices": ["a", "b"]},
    {"name": "Shore", "sub_set_of": "Object", "indices": ["a"]}, {"name": "Site", "indices": ["x", "y"]},
    {"name": "Climate", "for_scenarios": true, "indices": ["warm", "cold"]},
    {"name": "Region", "indices": ["n", "s"], "mapping": {"to": "Object", "pairs": [
        {"from": "n", "to": "a"}, {"from": "n", "to": "b"}, {"from": "s", "to": "c"}]}}"""

function two_boxes()
    m = K.new_model("Two boxes")
    K.add_nuclides!(m, ["Cs-137", "Sr-90"])
    K.add_compartment!(m, "Soil"; initial="1e10")
    K.add_compartment!(m, "Well")
    K.add_parameter!(m, "k", 0.05; unit="1/year")
    K.add_transfer!(m, "Soil", "Well"; rate="k")
    return m
end

@testset "editing a model" begin
    @testset "building" begin
        m = two_boxes()
        @test m.nuclides == ["Cs-137", "Sr-90"] && m.materials == ["Cs-137", "Sr-90"]
        @test m["Soil"] isa K.Compartment && m["Soil"].index_lists == ["Radionuclides"]
        @test m["k"].index_lists == []
        t = m["Soil_Well"]
        @test t isa K.Transfer
        @test (t.source, t.target, t.rate, t.multiply_by_donor, t.unit) == ("Soil", "Well", "k", true, "1/year")
        @test K.state_count(m) == 4
        @test K.check(m) == String[]
        @test K.get_block(m, "Nothing") === nothing
        @test_throws K.EditError m["Nothing"]
        @test "Soil" in m && !("Nothing" in m)
        @test K.block_names(m; kind="compartment") == ["Soil", "Well"]
        @test [b.name for b in K.compartments(m)] == ["Soil", "Well"]
        # Default names follow the application.
        m2 = K.new_model()
        @test K.add_compartment!(m2).name == "C"
        @test K.add_compartment!(m2).name == "C1"
        @test K.add_transfer!(m2, "C", "C1").name == "C_C1"
        @test K.add_transfer!(m2, "C", "C1").name == "C_C11"
        @test K.add_transfer!(m2, "C", nothing).name == "T"
        # Names are checked, and a failed add leaves nothing behind.
        before = K.to_json(m)
        for bad in ("1abc", "a-b", "exp", "Soil", "")
            @test_throws K.EditError K.add_parameter!(m, bad, 1)
        end
        err = try
            K.add_parameter!(m, "q", "not a number")
        catch e
            e
        end
        @test err isa K.EditError && err.message == "q: 'not a number' is not a number, and a parameter's value is one"
        # A name ends where its last letter does.
        @test said(() -> K.add_parameter!(m, "q\n", 1)) == "'q\n' is not a valid name: use letters, digits and underscore, " *
                                                           "and do not start with a digit."
        @test K.to_json(m) == before
    end

    @testset "the lists a transfer has from its ends" begin
        m = K.new_model("Objects")
        K.add_index_list!(m, "Object", ["Lake", "Mire", "Forest"])
        K.add_index_list!(m, "Wetland", ["Lake", "Mire"]; subset_of="Object")
        for name in ("A", "B")
            K.add_compartment!(m, name; initial="1", index_lists=["Object"])
        end
        t = K.add_transfer!(m, "A", "B", "1"; name="T")
        foreach(at -> K.set_value!(t, "0.5"; at=at), ("Mire", "Forest"))
        values() = [(e["index"], e["rate"]) for e in t.entries]
        # Kept to a part of what they share: the values of the indices it has go along.
        K.set_dimensions!(m, "T", ["Wetland"])
        K.settle!(m)
        @test t.index_lists == ["Wetland"] && values() == [(Dict("Wetland" => "Mire"), "0.5")]
        for dims in ([], ["Object", "Radionuclides"])
            @test_throws K.EditError K.set_dimensions!(m, "T", dims)
        end
        t.index_lists = ["Object"]
        @test values() == [(Dict("Object" => "Mire"), "0.5")]
        K.set_dimensions!(m, "B", ["Wetland"])
        @test t.index_lists == ["Wetland"] && K.check(m) == String[]
        # A list an inflow is added up over stays when the model is opened, and is run.
        rain = K.Model(K.parse_json("""{"name": "Rain", "index_lists": [{"name": "Site", "indices": ["North", "South"]}],
            "compartments": [{"name": "Lake", "initial": "0", "index_lists": []}],
            "inflows": [{"name": "Rain", "to": "Lake", "rate": "1", "index_lists": ["Site"], "sum_extra_indices": true,
                         "entries": [{"index": {"Site": "South"}, "rate": "5"}]}],
            "simulation": {"start_time": 0, "end_time": 4, "output_points": 3, "spacing": "linear", "solver": "dp45"}}"""))
        @test rain["Rain"].index_lists == ["Site"] && length(rain["Rain"].entries) == 1
        @test run(rain)["Lake"][end] ≈ 24
    end

    @testset "values per index" begin
        m = two_boxes()
        soil = m["Soil"]
        K.set_value!(soil, "5e9"; at="Cs-137")
        K.set_entry!(soil, "Sr-90"; initial="2", abstol=1e-3)
        @test K.value_at(soil, "Cs-137") == "5e9"
        @test K.value_at(soil, Dict("Radionuclides" => "Sr-90")) == "2"
        @test K.value_at(soil; at="Sr-90", key="abstol") == 1e-3
        @test K.value_at(soil, (Radionuclides="Sr-90",)) == "2"
        @test soil.value == "1e10"
        K.clear_value!(soil, "Cs-137")
        @test K.value_at(soil, "Cs-137") == "1e10"
        @test_throws K.EditError K.set_value!(soil, "1"; at="U-238")
        @test length(K.combinations(soil)) == 2
        soil.initial = 3
        @test soil.initial == "3"
        @test_throws K.EditError (m["Soil_Well"].dash = "wavy")
        # Distributions, from the module that makes them.
        dist = K.distributions
        m["k"].distribution = dist.log_triangular(0.01, 0.1, 0.05)
        @test m["k"].distribution["kind"] == "logt"
        @test_throws K.DistributionError dist.uniform(2, 1)
        K.set_dimensions!(m, "k", ["Radionuclides"])
        K.set_distribution!(m["k"], "norm"; at="Cs-137", mean=0.05, sd=0.01)
        @test K.distribution_at(m["k"], "Cs-137")["params"] == K.JDict("mean" => 0.05, "sd" => 0.01)
        @test occursin("log-triangular", dist.describe(m["k"].distribution))
    end

    @testset "edits that reach across the model" begin
        m = two_boxes()
        K.add_expression!(m, "Conc", "Soil * 2 + Soil_Well"; index_lists=[])
        @test K.rename_block!(m, "Soil", "Topsoil") == "Topsoil"
        @test m["Conc"].equation == "Topsoil * 2 + Soil_Well"
        @test m["Soil_Well"].source == "Topsoil"
        K.add_system!(m, "Near")
        @test K.move_block!(m, "Topsoil", "Near") == "Near.Topsoil"
        @test m["Near.Soil_Well"].system == "Near"
        @test m["Conc"].equation == "Near.Topsoil * 2 + Near.Soil_Well"
        err = try
            K.delete_block!(m, "Near.Topsoil")
        catch e
            e
        end
        @test err isa K.EditError && err.detail == ["Conc"]
        @test K.delete_blocks!(m, ["Near.Topsoil", "Conc"]) == ["Near.Topsoil", "Conc", "Near.Soil_Well"]
        @test K.rename_system!(m, "Near", "Nearfield") == "Nearfield"
        @test m.systems == ["Nearfield"]
        @test K.delete_system!(m, "Nearfield") == ""
        @test m.systems == String[]
    end

    @testset "what a line may run between" begin
        waste, path = ("Drums", "Tins"), ("Rock", "Clay")
        model() = opened("""{"name": "Between", "compartments": [{"name": "A", "initial": "1"}, {"name": "B", "initial": "0"}],
            "farfields": [{"name": "Rock"}, {"name": "Clay"}],
            "waste_packages": [{"name": "Drums", "packages": 10, "inventory": "1", "failure": "never"},
                               {"name": "Tins", "packages": 10, "inventory": "1", "failure": "never"}],
            "transfers": [{"name": "T", "from": "A", "to": "B", "rate": "1"}]}""")
        names = ("A", "B", path..., waste...)
        for from in (nothing, names...), to in (nothing, names...)
            from == to && continue
            why = to in waste ? "'$to' is a set of waste packages: nothing flows into them, their release comes out" :
                  to in path && (from in path || from in waste) ?
                  "A release from $from cannot be delivered straight into $to: give it a compartment in between" : nothing
            @test said(() -> K.add_transfer!(model(), from, to)) == why
            from === nothing && @test said(() -> K.add_inflow!(model(), to)) == why
            # An end moved there, the other one put in its place before it.
            if from !== nothing
                m = model()
                K.set_connection_end!(m, "T", "to", nothing)
                K.set_connection_end!(m, "T", "from", from)
                @test said(() -> K.set_connection_end!(m, "T", "to", to)) == why
            end
            # A release sent there, the one there is moved.
            (from in path || from in waste) && to !== nothing || continue
            @test said(() -> K.set_release!(model(), from, to)) == why
            m = model()
            K.set_release!(m, from, to == "A" ? "B" : "A")
            @test said(() -> K.set_release!(m, from, to)) == why
            @test length(m.raw["transfers"]) == 2
        end
    end

    @testset "a bare name goes on meaning the block it meant" begin
        # The block of the writer's own sub-system called that, or else the top level's: here B has a Kd, and A reads
        # the top level's.
        site() = opened("""{"name": "Site", "index_lists": [], "systems": ["A", "B"],
            "parameters": [{"name": "Kd", "value": 1}, {"name": "q", "system": "A", "value": 2},
                           {"name": "Kd", "system": "B", "value": 3}, {"name": "start", "value": 0}],
            "compartments": [{"name": "Box", "system": "A"}, {"name": "Out"}],
            "transfers": [{"name": "Leak", "system": "A", "from": "A.Box", "to": "Out", "rate": "q * Kd"}],
            "expressions": [{"name": "E", "system": "A", "equation": "Kd * 2"}, {"name": "X", "equation": "Kd + A.q"}],
            "functions": [{"name": "f", "system": "A", "parameters": ["p"], "equation": "p * Kd"}],
            "events": [{"name": "Empty", "system": "A", "at": "start",
                        "actions": [{"kind": "move", "from": "A.Box", "to": "Out", "fraction": "q"}]}]}""")
        m = site()
        in_its_place(b, name) = "'$b' reads '$name' of the top level, and a block called that in 'A' would be read in its " *
                                "place. Choose another name."
        @test said(() -> K.add_parameter!(m, "Kd"; system="A")) == in_its_place("A.Leak", "Kd")
        @test said(() -> K.rename_block!(m, "A.q", "Kd")) == in_its_place("A.Leak", "Kd")
        @test said(() -> K.add_parameter!(m, "start"; system="A")) == in_its_place("A.Empty", "start")
        # Read from inside B, the top level's Kd has no spelling.
        @test said(() -> K.move_block!(m, "X", "B")) ==
              "'X' reads 'Kd', which from inside 'B' would have to be written 'Kd' -- and there that name means a different " *
              "block. Rename or move one of the two first."
        @test K.meant_by(m, "Kd", "A") == "Kd" && K.meant_by(m, " Kd ", "B") == "B.Kd" && K.meant_by(m, "gone", "A") == "gone"
        @test K.read_from(m, ["Kd", "B.Kd", "A.q"], "B") == ["B.Kd", "A.q"] && K.reference_to(m, "Kd", "A") == "Kd"
        @test said(() -> K.reference_to(m, "Kd", "B")) == "'Kd' of the top level cannot be read from inside 'B': there that " *
                                                          "name means 'B.Kd'. Rename or move one of the two first."
        @test K.to_json(m) == K.to_json(site())
        # So it is of whatever an edit would do, whether it touches what reads or not.
        arrives(n) = n == "A.Kd" || n in ("Kd", "A.q", "B.Kd", "start", "A.Box", "Out", "A.Leak", "A.E", "X", "A.f", "A.Empty")
        @test said(() -> K._ed_refuse_misread(m, K._ed_known(m), arrives, q -> nothing, (s, blk) -> s)) ==
              in_its_place("A.Leak", "Kd") * " (and 2 more)"
        # A name chosen here is numbered past one that is read.
        @test K.unique_name(m, "Kd", "A") == "Kd1" && K.unique_name(m, "q", "B") == "q"
        @test K.move_blocks!(m, ["B.Kd"], "A") == K.JDict("B.Kd" => "A.Kd1")
        # What moves together is named in either order, and a compartment takes its transfer; an event acts on whole
        # names, and its times are equations.
        for together in (["A.Box", "A.q"], ["A.q", "A.Box"])
            moved = site()
            K.move_blocks!(moved, together, "")
            @test (moved["Leak"].source, moved["Leak"].rate, moved["X"].equation) == ("Box", "q * Kd", "Kd + q")
            event = moved["A.Empty"].raw
            @test event["at"] == "start" && (event["actions"][1]["from"], event["actions"][1]["fraction"]) == ("Box", "q")
        end
        # So does a far-field path, and a set of waste packages: a transfer lives in the sub-system of what it starts
        # from, and an inflow in that of what it goes to. What flows into the block stays with what that comes from.
        flux(name, ends...) = K.JDict("name" => name, "rate" => "1", ends...)
        for (kind, held, receives) in (("compartments", K.JDict("initial" => "1"), true), ("farfields", K.JDict("tw" => "10"), true),
                                       ("waste_packages", K.JDict("packages" => 10, "inventory" => "1", "failure" => "never"), false))
            raw = K.parse_json("""{"name": "Moved", "systems": ["Geo"], "farfields": [], "waste_packages": [], "inflows": [], "transfers": [],
                "compartments": [{"name": "Before", "initial": "1"}, {"name": "Sea", "initial": "0"}]}""")
            push!(raw[kind], merge(K.JDict("name" => "Rock"), held))
            receives && push!(raw["transfers"], flux("In", "from" => "Before", "to" => "Rock"))
            push!(raw["transfers"], flux("Release", "from" => "Rock", "to" => "Sea"))
            receives && push!(raw["inflows"], flux("Leak", "to" => "Rock"))
            m = K.Model(raw)
            along = receives ? ["Rock", "Release", "Leak"] : ["Rock", "Release"]
            @test collect(K.move_blocks!(m, ["Rock"], "Geo")) == [name => "Geo.$name" for name in along]
            @test (m["Geo.Release"].source, m["Geo.Release"].target) == ("Geo.Rock", "Sea")
            receives && @test (m["In"].source, m["In"].target) == ("Before", "Geo.Rock")
            @test K.move_block!(m, "Geo.Rock") == "Rock" && m["Release"].source == "Rock"
        end
        let let_out = site()
            K.delete_system!(let_out, "A")
            @test (let_out["X"].equation, let_out["f"].equation) == ("Kd + q", "p * Kd")
            @test let_out["Empty"].raw["actions"][1]["from"] == "Box"
        end
        # A function reads its own parameter before a block of that name, which of the top level has no path to be
        # written by.
        own() = opened("""{"name": "Own", "systems": ["A", "B"], "parameters": [{"name": "K", "system": "A", "value": 1}],
            "functions": [{"name": "f", "parameters": ["K", "u"], "equation": "A.K * K"}]}""")
        no_path = "'f' reads 'K', which from inside 'the top level' would have to be written 'K' -- and there that name is a " *
                  "parameter of its own. Rename one of the two first."
        for (edit, words, left) in ((m -> K.delete_system!(m, "A"), no_path, "A.K * K"),
                                    (m -> K.move_block!(m, "A.K", "B"), nothing, "B.K * K"),
                                    (m -> K.rename_block!(m, "A.K", "u"), nothing, "A.u * K"))
            f = own()
            @test said(() -> edit(f)) == words && f["f"].equation == left
        end
    end

    @testset "a flux kept to a part of what its ends share stays in it" begin
        m = opened("""{"name": "Part", "index_lists": [$LISTS],
            "compartments": [{"name": "Lake", "initial": "1", "index_lists": ["Wet"]}],
            "transfers": [{"name": "Loss", "from": "Lake", "to": null, "rate": "0.1", "index_lists": ["Shore"]}]}""")
        others = (("plain",), ("sub_set", "Site"), ("mapping", "Object"))
        # The part, and what it is a part of -- also of the scenarios, which are no axis of a flux.
        for scenarios in ("Climate", "Object", "Shore"), list in ("Wet", "Shore"), role in others
            K.set_scenario_list!(m, scenarios)
            @test said(() -> K.set_list_role!(m, list, role...)) ==
                  "'Loss' is kept to 'Shore' as a part of 'Wet', and would come to act on all of it. Change its index lists first."
        end
        K.set_scenario_list!(m, "Climate")
        @test m["Loss"].index_lists == ["Shore"] && m["Lake"].index_lists == ["Wet"]
        @test said(() -> K.set_list_role!(m, "Object", "sub_set", "Site")) ==
              "'Wet' is defined from 'Object', so 'Object' cannot itself be defined from another list."
        K.add_transfer!(m, "Lake", nothing, "0.2"; name="Drain", index_lists=["Shore"])
        @test said(() -> K.set_list_role!(m, "Shore", "plain")) ==
              "'Loss' and 1 more are kept to 'Shore' as a part of 'Wet', and would come to act on all of it. Change their index " *
              "lists first."
        K.delete_block!(m, "Drain")
        K.set_dimensions!(m, "Loss", ["Wet"])
        @test said(() -> K.set_list_role!(m, "Shore", "plain")) === nothing
        # An index of a sub-set is one of what it is a sub-set of, and one taken out of a grouping takes its pairs.
        @test said(() -> K.add_index!(m, "Wet", "z")) == "'z' is not in 'Object', which 'Wet' is a sub-set of. Add it there first."
        K.add_index!(m, "Object", "z")
        K.add_index!(m, "Wet", "z")
        K.remove_index!(m, "Region", "n")
        @test K.index_list(m, "Wet").indices == ["a", "b", "z"]
        @test K.json_text(K.index_list(m, "Region").mapping; indent=0) == """{"to":"Object","pairs":[{"from":"s","to":"c"}]}"""
    end

    @testset "a function is indexed by nothing" begin
        # It is worked out at the index of what calls it, so what reads it has no list from it.
        m = opened("""{"name": "Called", "nuclides": ["Cs-137"], "compartments": [{"name": "A", "initial": "1"}],
            "functions": [{"name": "f", "parameters": ["x"], "equation": "x"}]}""")
        K.add_block_reduction!(m, "Sum", ["f"])
        K.add_block_reduction!(m, "Total", ["A"])
        @test isempty(m["Sum"].index_lists) && m["Total"].index_lists == ["Radionuclides"]
    end

    @testset "chains that are no list of pairs are told of" begin
        chains(text) = K.check(unchecked(K.parse_json("""{"name": "C", "nuclides": ["Cs-137"], "chains": $text}""")))
        @test chains("[]") == chains("null") == String[]
        @test chains("{\"Cs-137\": 1}") == chains("5") == ["'chains' is not a list of decay pairs"]
    end

    @testset "a run and an edit take the scenarios from one list" begin
        # Whichever says that it is them, by itself or beside another: a sub-set and a grouping too, and then it is
        # what that comes from.
        names = ["Object", "Wet", "Shore", "Site", "Climate", "Region"]
        k = """{"name": "k", "value": 1, "index_lists": ["Object"], "entries": [{"index": {"Object": "b"}, "value": 7}]}"""
        for a in names, b in names
            raw = K.parse_json("""{"name": "Turns", "index_lists": [$LISTS], "parameters": [$k]}""")
            foreach(l -> l["name"] in (a, b) ? (l["for_scenarios"] = true) : delete!(l, "for_scenarios"), raw["index_lists"])
            m, run_ = K.Model(raw), K.Project(raw).index_space
            @test K.scenarios(m) == K.scenarios(run_)
            @test K.scenario_dims(raw["index_lists"]) == [n for n in names if K.is_scenario_dim(run_, n)]
            # What a run knows of the parameter before it starts is its value in the scenario it is run in.
            for (scenario, value) in (a == b == "Wet" ? (("a", 1), ("b", 7), ("c", 1)) : ())
                m.scenario = scenario
                project = K.Project(K.to_dict(m))
                @test K.constant_value(project, project.blocks["parameters"][1], "parameter") == value
            end
        end
    end

    @testset "what names a block outside the blocks follows a rename" begin
        m = two_boxes()
        K.add_index_list!(m, "Object", ["Lake", "Clay, dry"])
        K.add_expression!(m, "Dose", "Soil * 2"; index_lists=["Radionuclides", "Object"])
        K.add_parameter!(m, "opens", 5; index_lists=[])
        K.add_parameter!(m, "Kd", 1; index_lists=["Radionuclides", "Object"])
        m.raw["simulation"]["endpoints"] = Any["Dose"]
        m.raw["simulation"]["switch_times"] = Any["opens", 100]
        m.raw["simulation"]["varied"] = Any["Kd[Cs-137][Clay, dry]", "opens"]
        m.raw["simulation"]["correlations"] = Any[K.JDict("a" => "Kd[Cs-137][Lake]", "b" => "opens", "r" => 0.5)]
        m.raw["simulation"]["partial"] = Any["opens", "Kd[Cs-137][Clay, dry]"]
        m.raw["simulation"]["sweep"] = K.JDict("axes" => Any[K.JDict("of" => "every Kd"), K.JDict("of" => "Kd[Cs-137][Lake]")])
        m.raw["derived"] = Any[K.JDict("name" => "Peak", "kind" => "max", "of" => "Dose [Cs-137, Clay, dry]"),
                               K.JDict("name" => "Dose peak", "kind" => "max", "of" => "Peak"),
                               K.JDict("name" => "Peak of Dose Cs-137 Clay dry", "kind" => "max", "of" => "Dose [Cs-137, Clay, dry]"),
                               K.JDict("name" => "Dose Cs-137 Lake at 1.235e5", "kind" => "at_time", "of" => "Dose [Cs-137, Lake]",
                                       "at" => 123456)]
        m.raw["app"] = K.JDict("pages" => Any[K.JDict("components" => Any[K.JDict("type" => "chart", "series" => Any[
            K.JDict("block" => "Dose peak"), K.JDict("block" => "Peak of Dose Cs-137 Clay dry"), K.JDict("block" => "Dose")]),
            K.JDict("type" => "scene", "nuclide" => "Cs-137")])])
        K.add_system!(m, "Near")
        K.rename_index!(m, "Radionuclides", "Cs-137", "Cs137")
        K.rename_index!(m, "Object", "Clay, dry", "Dry clay")
        K.rename_block!(m, "opens", "t_on")
        K.move_blocks!(m, ["Dose", "Kd"], "Near")
        @test m.raw["simulation"]["endpoints"] == Any["Near.Dose"]
        @test m.raw["simulation"]["switch_times"] == Any["t_on", 100]
        @test m.raw["simulation"]["varied"] == Any["Near.Kd[Cs137][Dry clay]", "t_on"]
        @test m.raw["simulation"]["correlations"][1]["a"] == "Near.Kd[Cs137][Lake]"
        @test m.raw["simulation"]["partial"] == Any["t_on", "Near.Kd[Cs137][Dry clay]"]
        # An input that a sweep moves with every value it has stands behind a word of its own.
        @test [a["of"] for a in m.raw["simulation"]["sweep"]["axes"]] == ["every Near.Kd", "Near.Kd[Cs137][Lake]"]
        # A part of an app that starts on one nuclide names it alone.
        @test m.raw["app"]["pages"][1]["components"][2]["nuclide"] == "Cs137"
        @test [d["of"] for d in m.raw["derived"]] ==
              ["Near.Dose [Cs137, Dry clay]", "Peak", "Near.Dose [Cs137, Dry clay]", "Near.Dose [Cs137, Lake]"]
        # One nobody named is named again after the block; one somebody named keeps its name, in an app too.
        @test [d["name"] for d in m.raw["derived"]] ==
              ["Peak", "Dose peak", "Peak of Near.Dose Cs137 Dry clay", "Near.Dose Cs137 Lake at 1.235e5"]
        @test [s["block"] for s in m.raw["app"]["pages"][1]["components"][1]["series"]] ==
              ["Dose peak", "Peak of Near.Dose Cs137 Dry clay", "Near.Dose"]
    end

    @testset "an index is one thing in a list and its sub-sets" begin
        m = two_boxes()
        K.add_index_list!(m, "Object", ["Lake", "Mire"])
        K.add_index_list!(m, "Wet", ["Lake"]; subset_of="Object")
        K.add_parameter!(m, "depth", 1; index_lists=["Wet"])
        K.set_value!(m["depth"], 5; at="Lake")
        K.rename_index!(m, "Object", "Lake", "Pond")
        @test K.overrides(m["depth"]) == [(K.JDict("Wet" => "Pond"), 5)]
        K.rename_index!(m, "Wet", "Pond", "Tarn")
        @test K.index_list(m, "Object").indices == ["Tarn", "Mire"]
        @test K.overrides(m["depth"]) == [(K.JDict("Wet" => "Tarn"), 5)]
        K.remove_index!(m, "Object", "Tarn")
        @test isempty(K.overrides(m["depth"])) && isempty(K.index_list(m, "Wet").indices)
    end

    @testset "index lists, decay, the simulation and the view" begin
        m = two_boxes()
        l = K.add_index_list!(m, "Object", ["Lake", "Mire"])
        K.add_parameter!(m, "Kd", 0; index_lists=["Radionuclides", "Object"])
        K.set_value!(m["Kd"], 0.03; at=("Cs-137", "Lake"))
        K.rename_index!(l, "Lake", "Pond")
        @test K.overrides(m["Kd"]) == [(K.JDict("Radionuclides" => "Cs-137", "Object" => "Pond"), 0.03)]
        # An index given as a Dict, which keeps no order, is written in the block's order of dimensions.
        e = K.set_entry!(m["Kd"], Dict("Object" => "Mire", "Radionuclides" => "Sr-90"); value=0.5)
        @test collect(keys(e["index"])) == ["Radionuclides", "Object"]
        @test K.value_at(m["Kd"], (Object="Mire", Radionuclides="Sr-90")) == 0.5
        # Put in another order: the values are keyed by name and stay with their indices.
        @test K.move_index!(l, "Mire", "Pond") && l.indices == ["Mire", "Pond"]
        @test !K.move_index!(m, "Object", "Mire", "Pond") && !K.move_index!(l, "Pond")
        @test K.value_at(m["Kd"], (Object="Mire", Radionuclides="Sr-90")) == 0.5
        @test [r["Object"] for r in K.index_combinations(m, ["Object"])] == ["Mire", "Pond"]
        @test_throws K.EditError K.move_index!(l, "Lake")
        @test_throws K.EditError K.move_index!(l, "Pond", "Lake")
        @test K.move_index!(m, "Radionuclides", "Sr-90", "Cs-137")
        @test m.nuclides == ["Sr-90", "Cs-137"] && m.materials == ["Sr-90", "Cs-137"]
        @test_throws K.EditError K.delete_index_list!(m, "Object")
        K.add_nuclides!(m, ["U-238", "U-234"])
        @test K.half_life(m, "U-238") > 4e9
        @test_throws K.EditError K.add_decay_pair!(m, "U-234", "U-238")
        m.decay_unit = "mol"
        @test m["Soil"].unit == "mol" && m.decay_unit == "mol"
        sim = m.simulation
        sim.end_time = 1e6
        K.update!(sim; rtol=1e-6, solver="radau5")
        @test (sim.end_time, sim.rtol, sim.solver) == (1e6, 1e-6, "radau5")
        @test_throws K.EditError (sim.solver = "euler")
        @test_throws K.EditError (sim["max_order"] = 7)
        @test K.simulation(m) isa AbstractDict && K.simulation(m)["solver"] == "radau5"
        m.view.show_parameters = true
        @test m.view.show_parameters == true
        @test_throws K.EditError (m.view.connection_label = "bold")
        m.name = "  Renamed "
        @test m.name == "Renamed" && m.raw["name"] == "Renamed"
        c = copy(m)
        K.rename_block!(c, "Soil", "Ground")
        @test "Soil" in m && !("Soil" in c)
    end

    @testset "a new list of series starts from the shorthand's count, or the default" begin
        # A count no grid could be spread over -- a 0 typed into the field before the spacing changed --
        # starts the list at the default rather than at the run's two ends. Halves round up.
        for (count, want) in ((0, 250), (1, 250), (1.4, 250), (2.5, 3), (40, 40), (300.5, 301), (100000, 100000),
                              (100001, 250), (1e9, 250), (nothing, 250), ("40", 40), ("abc", 250), ("", 250)),
            spacing in ("series", "both")
            m = two_boxes()
            K.simulation(m)["output_points"] = count
            m.simulation.spacing = spacing
            @test m.simulation.output_series[1].points == want
        end
        # A logarithmic one starts after the start where that is 0, a millionth of the way to the end: none reaches 0.
        for (spacing, start, stop, from) in (("log", 0, 1e5, 1e5 * 1e-6), ("log", 0, 0.5, 1e-6), ("log", "0", "x", 1e-6),
                                             ("log", 10, 1e5, nothing), ("linear", 0, 1e5, nothing), ("odd", nothing, 20, 20 * 1e-6))
            m = two_boxes()
            merge!(K.simulation(m), K.JDict("spacing" => spacing, "start_time" => start, "end_time" => stop))
            m.simulation.spacing = "series"
            s = K.simulation(m)["output_times"][1]
            @test s["from"] == from && s["to"] === nothing && s["kind"] == (spacing == "linear" ? "linear" : "log")
        end
    end

    @testset "a sub-system renamed or moved takes the layout of those nested in it along" begin
        # Each nested sub-system has a layout entry of its own, keyed by its path -- its node on the
        # diagram, its place on the transfer grid -- and it goes where the path goes.
        m = K.Model(K.parse_json("""{"name": "Nested", "systems": ["A", "A.B", "A.B.C", "Y"],
            "compartments": [{"name": "X", "system": "A.B", "initial": "1"}],
            "layout": {"A.B": {"x": 3, "y": 4, "matrix": 0}, "A.B.C": {"x": 5, "y": 6}}}"""))
        entry(name) = K.json_text(get(K.layout(m), name, nothing); indent=0)
        @test K.rename_system!(m, "A", "Q") == "Q"
        @test entry("Q.B") == """{"x":3,"y":4,"matrix":0}""" && entry("Q.B.C") == """{"x":5,"y":6}"""
        @test K.move_system!(m, "Q", "Y") == "Y.Q"
        @test entry("Y.Q.B") == """{"x":3,"y":4,"matrix":0}""" && entry("Y.Q.B.C") == """{"x":5,"y":6}"""
    end

    @testset "a group sorts the blocks of a sub-system and changes no id" begin
        # The edits are Python's to the byte (the replay below); this is the API reached directly.
        m = K.Model(K.parse_json("""{"name": "Grouped", "systems": ["B"],
            "compartments": [{"name": "P", "system": "B", "initial": "1"}, {"name": "W", "system": "B", "initial": "0"}],
            "transfers": [{"name": "PW", "from": "B.P", "to": "B.W", "rate": "1", "system": "B"}],
            "layout": {"B.P": {"x": 10, "y": 20}}}"""))
        g = K.add_group!(m, "Wells", "B"; members=["B.P"])
        @test g == "group:B.Wells" && m.groups == ["group:B.Wells"]
        @test K.group_of(m, "B.P") == g && K.group_of(m, "B.PW") == g && K.group_of(m, "B.W") === nothing
        @test K.set_group!(m, ["B.W"], g) == ["B.W"]
        @test K.group_members(m, g)["blocks"] == ["B.P", "B.W", "B.PW"]
        K.shift_group!(m, g, 5, 0)
        @test K.layout(m)["B.P"]["x"] == 15
        @test K.rename_group!(m, g, "Bores") == "group:B.Bores"
        @test_throws K.EditError K.set_group!(m, ["B.P"], "group:B.Nope")
        @test K.dissolve_group!(m, "group:B.Bores") === nothing && isempty(m.groups)
        @test K.block_names(m) == ["B.P", "B.W", "B.PW"]
    end
end

# --- the Python package's edits, replayed -----------------------------------------------------------------

"""A value from the fixture as the Julia API is given it."""
function dec(v, m)
    if v isa AbstractDict
        if length(v) == 1
            k = first(keys(v))
            x = v[k]
            k == "\$float" && return x == "inf" ? Inf : x == "-inf" ? -Inf : NaN
            k == "\$tuple" && return Tuple(dec(y, m) for y in x)
            k == "\$block" && return K.block(m, x)
            if k == "\$dist"
                fn, args, kw = x
                return getfield(K.distributions, Symbol(fn))(dec(args, m)...; (Symbol(a) => dec(b, m) for (a, b) in kw)...)
            end
        end
        return K.JDict(String(k) => dec(x, m) for (k, x) in v)
    end
    v isa AbstractVector && return Any[dec(x, m) for x in v]
    return v
end

"""What a call returned, as the fixture writes Python's."""
enc(x::K.Block) = K.JDict("\$block" => K.qualified_name(x.raw))
enc(x::K.IndexListView) = K.JDict("\$list" => x.name)
enc(x::K.Shape) = K.JDict("\$shape" => x.id)
enc(x::K.OutputSeries) = K.JDict("\$series" => enc(x.raw))
enc(x::K.SimulationView) = K.JDict("\$simulation" => enc(x.raw))
enc(x::K.ViewSettings) = K.JDict("\$view" => enc(K.to_dict(x)))
enc(x::K.Model) = K.JDict("\$model" => x.name)
enc(x::DateTime) = K.JDict("\$time" => K.model_stamp(x))
enc(x::AbstractDict) = K.JDict(string(k) => enc(v) for (k, v) in x)
enc(x::Union{AbstractVector,Tuple}) = Any[enc(v) for v in x]
enc(x) = x

const MODEL_FN = Dict{String,Any}("get" => K.get_block, "names" => K.block_names, "copy" => copy,
                                  "add_source" => K.add_source!, "remove_nuclide" => K.remove_nuclide!)
const BLOCK_FN = Dict{String,Any}(
    "index" => K.entry_index, "rename" => K.rename_block!, "move_to" => K.move_block!, "delete" => K.delete_block!,
    "references" => K.references_to, "get" => (b, k, d=nothing) -> get(b, k, d), "keys" => keys,
    "set_point_distribution" => (b, i, kind; kw...) -> K.set_point_distribution!(b, i + 1, kind; kw...))
const LIST_FN = Dict{String,Any}("set_enabled" => K.set_index_enabled!, "rename" => K.rename_index_list!,
                                 "delete" => K.delete_index_list!, "users" => K.index_list_users)
const SIM_FN = Dict{String,Any}(
    "set" => (s, k, v) -> (s[k] = v; nothing), "get" => (s, k, d=nothing) -> get(s, k, d),
    "remove_output_series" => (s, i) -> K.remove_output_series!(s, i + 1))
const VIEW_FN = Dict{String,Any}("set" => K.update!)
const SHAPE_FN = Dict{String,Any}("move_to" => K.move_shape!, "delete" => K.remove_shape!)
"""What Python returns nothing from and Julia returns the thing changed from."""
const NO_RESULT = Set([("s", "update"), ("v", "set"), ("sh", "update")])

function api(name::String, table)
    haskey(table, name) && return table[name]
    s = Symbol(name * "!")
    isdefined(K, s) && return getfield(K, s)
    return getfield(K, Symbol(name))
end

"""The Julia property for a Python attribute."""
prop(attr) = attr == "end" ? :stop : Symbol(attr)

"""Applies one recorded operation; returns `(result, compare_result)`."""
function apply(m, op)
    tag = op[1]
    if tag in ("m", "b", "l", "s", "v", "sh", "d")
        if tag == "m"
            target, table, method, args, kw = m, MODEL_FN, op[2], op[3], op[4]
        elseif tag == "b"
            target, table, method, args, kw = K.block(m, op[2]), BLOCK_FN, op[3], op[4], op[5]
        elseif tag == "l"
            target, table, method, args, kw = K.index_list(m, op[2]), LIST_FN, op[3], op[4], op[5]
        elseif tag == "s"
            target, table, method, args, kw = m.simulation, SIM_FN, op[2], op[3], op[4]
        elseif tag == "v"
            target, table, method, args, kw = m.view, VIEW_FN, op[2], op[3], op[4]
        elseif tag == "sh"
            target = only(s for s in K.shapes(m) if s.id == op[2])
            table, method, args, kw = SHAPE_FN, op[3], op[4], op[5]
        else
            target, table, method, args, kw = nothing, nothing, op[2], op[3], op[4]
        end
        a = dec(args, m)
        k = [Symbol(x) => dec(y, m) for (x, y) in kw]
        if tag == "d"
            return getfield(K.distributions, Symbol(method))(a...; k...), true
        end
        f = api(method, table)
        return f(target, a...; k...), !((tag, method) in NO_RESULT)
    end
    if tag == "m="
        setproperty!(m, Symbol(op[2]), dec(op[3], m))
    elseif tag == "m?"
        return getproperty(m, Symbol(op[2])), true
    elseif tag == "b="
        setproperty!(K.block(m, op[2]), Symbol(op[3]), dec(op[4], m))
    elseif tag == "b?"
        return getproperty(K.block(m, op[2]), Symbol(op[3])), true
    elseif tag == "b[]="
        K.block(m, op[2])[op[3]] = dec(op[4], m)
    elseif tag == "l="
        setproperty!(K.index_list(m, op[2]), Symbol(op[3]), dec(op[4], m))
    elseif tag == "l?"
        return getproperty(K.index_list(m, op[2]), Symbol(op[3])), true
    elseif tag == "s="
        setproperty!(m.simulation, Symbol(op[2]), dec(op[3], m))
    elseif tag == "s?"
        return getproperty(m.simulation, Symbol(op[2])), true
    elseif tag == "o="
        setproperty!(m.simulation.output_series[op[2]+1], prop(op[3]), dec(op[4], m))
    elseif tag == "o?"
        return getproperty(m.simulation.output_series[op[2]+1], prop(op[3])), true
    elseif tag == "v="
        setproperty!(m.view, Symbol(op[2]), dec(op[3], m))
    elseif tag == "v?"
        return getproperty(m.view, Symbol(op[2])), true
    elseif tag == "r="
        m.raw[op[2]] = dec(op[3], m)
    elseif tag == "sh?"
        return getproperty(only(s for s in K.shapes(m) if s.id == op[2]), Symbol(op[3])), true
    else
        error("unknown operation $(repr(op))")
    end
    return nothing, false
end

"""Python's message for a refusal of the point a Julia position counts from 1."""
expected_message(op, msg) =
    (op[1] == "b" && op[3] == "set_point_distribution") ?
    replace(msg, r"has no point (-?\d+)$" => s -> "has no point $(parse(Int, match(r"-?\d+$", s).match) + 1)") : msg

"""
Whether Julia's refusal says what Python's does. Deleting several parts of a
transport at once is refused naming one of them: Python names whichever its
set yields first, which changes with the process's string hashes
(PYTHONHASHSEED), and Julia the first in the order they were given.
"""
function same_refusal(mine, theirs)
    mine == theirs && return true
    guard = r"^'[^']*' is the transport (begin|end|number) of '[^']*', and a transport is a chain from its Begin to its End\. "
    return occursin(guard, mine) && occursin(guard, theirs)
end

"""Where two texts first part, for the log."""
function first_difference(got, want)
    gl, wl = split(got, '\n'), split(want, '\n')
    k = findfirst(i -> i > length(gl) || i > length(wl) || gl[i] != wl[i], 1:max(length(gl), length(wl)))
    k === nothing && return nothing
    return "line $k: julia $(k <= length(gl) ? repr(gl[k]) : "<none>") / python $(k <= length(wl) ? repr(wl[k]) : "<none>")"
end

function replay(path)
    case = K.parse_json(read(path, String))
    name = case["name"]
    problems = String[]
    start = case["start"]
    if haskey(start, "new")
        m = K.new_model(start["new"]...)
        m.raw["created"] = start["created"]
    else
        m = unchecked(start["model"])
    end
    text = K.to_json(m)
    if text != case["initial"]
        push!(problems, "$name: opened differently, $(first_difference(text, case["initial"]))")
        return problems, 0
    end
    want_text = case["initial"]
    done = 0
    for (k, step) in enumerate(case["steps"])
        op = step["op"]
        where_ = "$name step $k $(K.json_text(op; indent=0))"
        err = step["error"]
        got = nothing
        thrown = nothing
        compare = false
        try
            got, compare = apply(m, op)
        catch e
            thrown = e
        end
        if err === nothing
            if thrown !== nothing
                push!(problems, "$where_: Julia refused what Python did not: $(sprint(showerror, thrown))")
            elseif compare && step["result"] !== nothing
                mine = K.json_text(enc(got); indent=0)
                mine == step["result"] || push!(problems, "$where_: returned $mine, Python $(step["result"])")
            end
        else
            cls, msg = err["class"], expected_message(op, err["message"])
            if thrown === nothing
                push!(problems, "$where_: Python refused ($cls: $msg), Julia did not")
            elseif cls == "EditError" || cls == "DistributionError"
                ok = (cls == "EditError" ? thrown isa K.EditError : thrown isa K.DistributionError) &&
                     same_refusal(thrown.message, msg)
                ok || push!(problems, "$where_: refused with $(sprint(showerror, thrown)); Python $cls: $msg")
            end
        end
        step["json"] === nothing || (want_text = step["json"])
        text = K.to_json(m)
        if text != want_text
            push!(problems, "$where_: the model differs, $(first_difference(text, want_text))")
            return problems, done
        end
        done += 1
    end
    return problems, done
end

if isempty(DIR) || !isdir(DIR)
    @info "KOMPARTMENT_EDIT_FIXTURES is not set: the edits are not replayed against Python's (tools/edit_fixtures.py writes them)"
else
    @testset "edits replayed against the Python package" begin
        files = sort(filter(f -> endswith(f, ".json"), readdir(DIR; join=true)))
        @test !isempty(files)
        total = 0
        failed = String[]
        for f in files
            problems, done = replay(f)
            total += done
            append!(failed, problems)
            @test isempty(problems)
        end
        for p in first(failed, 40)
            println(p)
        end
        println("Edits replayed: $(length(files)) cases, $total operations, $(length(failed)) problems")
    end
end

end # module
