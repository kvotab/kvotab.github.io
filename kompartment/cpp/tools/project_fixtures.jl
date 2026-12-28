# Writes tests/fixtures/project.json: what the Julia engine's Project makes of
# models, for the C++ engine's tests to compare with (tests/test_project.cpp).
#
#     julia --project=../julia tools/project_fixtures.jl
#
# Every bundled example, and models made from them to reach the checks: the
# project as text (its settings, lists, decay pairs, every block as
# normalised, what is switched off, the output times to the bit) by a hash of
# that text, or the message a model is refused with. With
# KOMPARTMENT_FIXTURE_DUMPS set to a directory, each project's text is written
# there too (`<name>.julia.json`), to be compared with the C++ engine's
# (`<name>.cpp.json`, which its test writes with the same variable set).

using Kompartment
const K = Kompartment

bits(x::Float64) = string(reinterpret(UInt64, x); base=16, pad=16)

function fnv(text::String)
    h = 0xcbf29ce484222325
    for b in codeunits(text)
        h = (h ⊻ b) * 0x100000001b3
    end
    return string(h; base=16, pad=16)
end

function dump(p::K.Project)
    blocks = K.JDict()
    for c in K.BLOCK_COLLECTIONS
        blocks[c] = Any[b for b in p.blocks[c]]
    end
    off = K.JDict()
    for c in K.BLOCK_COLLECTIONS
        haskey(p.switched_off, c) && (off[c] = Any[b["qname"] for b in p.switched_off[c]])
    end
    dm = K.decay_model(p)
    return K.JDict(
        "name" => p.name, "description" => p.description, "simulation" => p.simulation,
        "output_mode" => p.output_mode, "decay_unit" => p.decay_unit,
        "index_lists" => Any[l for l in p.index_lists], "chains" => p.chains,
        "material_list" => p.material_list_name, "nuclide_list" => p.nuclide_list_name,
        "scenario" => p.scenario, "scenario_read" => p.index_space.scenario, "scenarios" => Any[p.scenarios...],
        "blocks" => blocks, "switched_off" => off, "disabled" => Any[sort!(collect(p.disabled))...],
        "implicitly_disabled" => K.JDict(k => p.implicitly_disabled[k] for k in sort!(collect(keys(p.implicitly_disabled)))),
        "systems" => Any[p.systems...], "transports" => Any[p.transports...],
        "derived_lists" => Any[sort!(collect(p.derived_lists))...],
        "decay" => K.JDict("names" => Any[dm.names...], "lambdas" => Any[bits(x) for x in dm.lambdas],
                           "parents" => Any[Any[Any[q.index, bits(q.lambda), bits(q.ratio)] for q in ps] for ps in dm.parents]),
        "grid" => Any[bits(t) for t in K.time_grid(p)],
    )
end

const DUMPS = get(ENV, "KOMPARTMENT_FIXTURE_DUMPS", "")
cases = Any[]
function record(name, model)
    row = K.JDict("name" => name, "model" => model)
    try
        p = K.Project(model)
        text = K.json_text(dump(p); indent=0)
        row["hash"] = fnv(text)
        isempty(DUMPS) || write(joinpath(DUMPS, "$name.julia.json"), K.json_text(dump(p); indent=1))
    catch e
        (e isa K.ValidationError) || (println(stderr, name); rethrow())
        row["error"] = e.message
    end
    push!(cases, row)
end

examples = joinpath(@__DIR__, "..", "..", "examples")
models = K.JDict()
for f in sort(readdir(examples))
    endswith(f, ".json") || continue
    models[f[1:end-5]] = K.parse_json(read(joinpath(examples, f), String))
end
for (name, m) in models
    row = K.JDict("name" => name, "example" => name)
    p = K.Project(m)
    row["hash"] = fnv(K.json_text(dump(p); indent=0))
    isempty(DUMPS) || write(joinpath(DUMPS, "$name.julia.json"), K.json_text(dump(p); indent=1))
    push!(cases, row)
end

base() = K.jcopy(models["biosphere"])
two() = K.parse_json("""{"name":"two","nuclides":["Cs-137","Sr-90"],"simulation":{"end_time":100},
  "parameters":[{"name":"k1","value":0.2},{"name":"k2","value":0.05}],
  "compartments":[{"name":"A","initial":"1"},{"name":"B","initial":"0"},{"name":"C","initial":"0"}],
  "transfers":[{"name":"AB","from":"A","to":"B","rate":"k1"},{"name":"BC","from":"B","to":"C","rate":"k2"}]}""")
function with(f, name, make=two)
    m = make()
    f(m)
    record(name, m)
end

with(m -> nothing, "two")
with(m -> (m["simulation"]["spacing"] = "linear"; m["simulation"]["output_points"] = 11), "linear")
with(m -> (m["simulation"]["spacing"] = "series";
           m["simulation"]["output_times"] = Any[K.JDict("kind" => "log", "points" => 5, "from" => 1, "to" => 100),
                                                 K.JDict("kind" => "linear", "points" => 4),
                                                 K.JDict("times" => Any[3, "7.5", 1e9, 50])]), "series")
with(m -> (m["simulation"]["spacing"] = "both"), "both")
with(m -> (m["simulation"]["spacing"] = "solver"), "solver")
with(m -> (m["simulation"]["start_time"] = "10"; m["simulation"]["end_time"] = "1e3"), "numbers as text")
with(m -> (m["simulation"]["start_time"] = nothing; m["simulation"]["spacing"] = "linear"), "a start that is nothing")
with(m -> merge!(m["simulation"], K.JDict("seed" => 1e300, "iterations" => 1e300, "spacing" => "series",
                                          "output_times" => Any[K.JDict("times" => Any[1, 2])])), "whole numbers past counting")
with(m -> (m["compartments"][1]["system"] = false), "a sub-system that is false")
with(m -> (m["simulation"] = K.JDict("startTime" => 1, "endTime" => 50, "outputPoints" => 7, "solver" => "ode15s_bdf")), "old keys")
with(m -> (m["simulation"]["max_order"] = 3; m["simulation"]["min_order"] = "2"; m["simulation"]["max_step"] = ""), "orders")
with(m -> (m["simulation"]["time_unit"] = "day"), "days")
with(m -> (m["decay_unit"] = "mol"), "mol")
# A far-field path's settings, read as the application reads them, with `Number()`: blank is 0,
# a setting not there NaN, hex a number, `1_000` none, a list what its text reads as.
let ff = models["farfield"]
    for (tag, key, v) in (("blank n_f", "n_f", ""), ("n_f in hex", "n_f", "0x10"), ("n_f 1_000", "n_f", "1_000"),
                          ("n_f a list", "n_f", Any[20]), ("no n_m", "n_m", missing), ("n_m null", "n_m", nothing),
                          ("o_b as text", "o_b", " 4 "), ("o_b true", "o_b", true), ("a first layer of a space", "pen_dep_0", "\u00a0"),
                          ("a first layer too thick", "pen_dep_0", "1"), ("de_m negative", "de_m", "-1e-5"),
                          ("de_m in hex", "de_m", "-0x1"))
        m = K.jcopy(ff)
        f = m["farfields"][1]
        v === missing ? delete!(f, key) : (f[key] = v)
        record("far field, $tag", m)
    end
end
# "stable" read as JavaScript's /i reads it: the long s and the dotted capital I are no letters of it.
for (tag, v) in (("a long s", "\u017ftable"), ("a dotted capital I", "\u0130nf"), ("capitals", "STABLE"))
    with(m -> (m["half_lives"] = K.JDict("Cs-137" => v, "Sr-90" => 30)), "stable, $tag")
end
# A percentile left out is the 0th, as `null >= 0` holds in JavaScript.
let m = K.jcopy(models["post-processing"])
    m["index_reductions"][1]["operation"] = "percentile"
    delete!(m["index_reductions"][1], "percentile")
    record("a percentile left out", m)
    m = K.jcopy(models["post-processing"])
    m["index_reductions"][1]["operation"] = "percentile"
    m["index_reductions"][1]["percentile"] = "abc"
    record("a percentile that is no number", m)
end
# Text with white space at an end, trimmed as JavaScript trims it: a byte-order mark and the line
# separator are white space there, U+0085 and U+001C are not.
for (tag, c) in (("a byte-order mark", "\ufeff"), ("a line separator", "\u2028"), ("U+0085", "\u0085"), ("U+001C", "\x1c"))
    with(m -> (m["decay_unit"] = "mol" * c), "decay unit, $tag")
    with(m -> (m["compartments"][1]["unit"] = c * "kg"), "a unit, $tag")
    with(m -> (m["half_lives"] = K.JDict("Cs-137" => c * "stable", "Sr-90" => 30)), "stable, $tag")
    with(m -> (for x in m["compartments"]; x["system"] = "Near"; end; for t in m["transfers"]; t["system"] = "Near"; end;
               m["disabled_systems"] = Any["Near" * c]), "a disabled system, $tag")
end
with(m -> (m["half_lives"] = K.JDict("Cs-137" => "stable", "Sr-90" => 30)), "own half-lives")
with(m -> (m["chains"] = Any[Any["Cs-137", "Sr-90"], Any["Sr-90", "Cs-137", 0.5]]), "own chains")
with(m -> (m["chains"] = Any[]), "no chains")
with(m -> (m["nuclides"] = Any["U-238", "U-234", "Th-230", "Ra-226", "Pb-210", "Po-210"]), "a chain")
with(m -> (m["compartments"][1]["initial"] = K.JDict("Cs-137" => 5, "Sr-90" => "2")), "initial by nuclide")
with(m -> (m["parameters"][1]["values_by_nuclide"] = K.JDict("Cs-137" => 0.5)), "values by nuclide")
with(m -> (m["parameters"][1]["default"] = 7; delete!(m["parameters"][1], "value")), "default value")
with(m -> (m["compartments"][2]["enabled"] = false), "a disabled compartment")
with(m -> (m["compartments"][3]["enabled"] = false), "a disabled target")
with(m -> (m["compartments"][1]["system"] = "Near"; m["transfers"][1]["system"] = "Near"; m["transfers"][1]["from"] = "A";
           m["transfers"][1]["to"] = "B"), "a sub-system")
with(m -> (for c in m["compartments"]; c["system"] = "Near.Rock"; end; for t in m["transfers"]; t["system"] = "Near.Rock"; end;
           m["disabled_systems"] = Any["Near"]), "a disabled sub-system")
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Zones", "indices" => Any["a", "b", K.JDict("name" => "c", "enabled" => false)])];
           m["compartments"][1]["index_lists"] = Any["Radionuclides", "Zones"];
           m["compartments"][1]["entries"] = Any[K.JDict("index" => Any["Cs-137", "a"], "initial" => "3"),
                                                 K.JDict("index" => K.JDict("Zones" => "b"), "initial" => "4", "abstol" => 1e-9)];
           m["transfers"][1]["sum_extra_indices"] = "true"), "an own list")
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Climate", "for_scenarios" => true, "indices" => Any["warm", "cold"])];
           m["scenario"] = "cold"; m["parameters"][1]["index_lists"] = Any["Climate"];
           m["parameters"][1]["entries"] = Any[K.JDict("index" => "cold", "value" => 0.1)]), "scenarios")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => Any[Any[0, 10, 20], Any[1, 2, 3]], "interpolation" => "Use Input Below",
                                      "cyclic" => 1, "index_lists" => Any[])]), "a lookup")
with(m -> (m["expressions"] = Any[K.JDict("name" => "E", "equation" => "A + B"), K.JDict("name" => "S", "equation" => 2, "index_lists" => Any[])];
           m["index_reductions"] = Any[K.JDict("name" => "Tot", "target" => "E", "operation" => "SUM", "index_lists" => Any[])];
           m["block_reductions"] = Any[K.JDict("name" => "Agg", "targets" => "A + B", "operation" => "Maximum")]), "reductions")
with(m -> (m["functions"] = Any[K.JDict("name" => "f", "parameters" => Any["x", " y "], "equation" => "x*y")];
           m["min_maxes"] = Any[K.JDict("name" => "M", "target" => "A", "operation" => "MIN")];
           m["running_means"] = Any[K.JDict("name" => "R", "target" => "A")];
           m["snapshots"] = Any[K.JDict("name" => "Sn", "target" => "A", "trigger" => "T")];
           m["delays"] = Any[K.JDict("name" => "D", "target" => "A", "delay" => "5")];
           m["triggers"] = Any[K.JDict("name" => "T", "first" => "A", "second" => "0.5", "direction" => "LEFT")]), "blocks that remember")
with(m -> (m["triggers"] = Any[K.JDict("name" => "T", "first" => "A", "second" => "0.5", "direction" => "LEFT",
                                       "entries" => Any[K.JDict("index" => "Cs-137", "direction" => " right "), K.JDict("index" => "Sr-90", "direction" => "")])]), "a direction of an index")
with(m -> (m["inflows"] = Any[K.JDict("name" => "In", "to" => "A", "rate" => "1")];
           m["transfers"][1]["multiply_by_donor"] = false; m["compartments"][1]["unit"] = "kg/m3"), "units that follow")
# A flux whose unit the file leaves out is in an inventory per time of the compartment it leaves, or in the unit of the
# path or the packages it leaves.
record("units that follow, out of paths and packages", K.parse_json("""{"simulation": {"time_unit": "day"}, "nuclides": ["Cs-137"], "decay_unit": "mol",
    "compartments": [{"name": "A", "initial": "1", "unit": "mol/m3"}, {"name": "B", "initial": "1"}],
    "farfields": [{"name": "Rock"}, {"name": "Clay", "unit": " kg/day "}], "waste_packages": [{"name": "Drums", "packages": 10, "inventory": "1", "failure": "never"}],
    "transfers": [$(join(("""{"name": "From$of", "from": "$of", "to": "B", "rate": "$of", "multiply_by_donor": false}""" for of in ("Rock", "Clay", "Drums", "A")), ", ")),
                  {"name": "Loss", "from": "A", "to": null, "rate": "0.1"}],
    "inflows": [{"name": "In", "to": "A", "rate": "1"}, {"name": "On", "to": "Rock", "rate": "1"}]}"""))
# A name a file has a number for is called by its text: an index, in its list, a mapping's pairs and the entries, and the
# scenario that runs. In the file the number is one name and its text another.
function numbered(n)
    index(x) = """{"name": $(n(x))}"""
    return K.parse_json("""{"index_lists": [{"name": "Layer", "indices": [$(index(1)), $(index(2)), $(index(2.5))]},
            {"name": "Zone", "indices": [$(index(10))], "mapping": {"to": "Layer", "pairs": [{"from": $(n(10)), "to": $(n(1))}, {"from": $(n(10)), "to": $(n(2))}]}},
            {"name": "Upper", "sub_set_of": "Layer", "indices": [$(index(1))]}, {"name": "Year", "for_scenarios": true, "indices": [$(index(2025)), $(index(2075))]}],
        "scenario": $(n(2075)), "compartments": [{"name": "A", "initial": "1", "index_lists": ["Layer"], "entries": [{"index": {"Layer": $(n(2))}, "initial": "5"}]}],
        "parameters": [{"name": "k", "value": 3, "index_lists": ["Zone"], "entries": [{"index": {"Zone": $(n(10))}, "value": 4}]},
                       {"name": "rain", "value": 1, "index_lists": ["Year"], "entries": [{"index": {"Year": $(n(2075))}, "value": 2}]}],
        "expressions": [{"name": "E", "equation": "A * k", "index_lists": ["Layer"]}], "simulation": {"start_time": 0, "end_time": 1}}""")
end
for (tag, n, other) in (("numbers", string, "10"), ("text", x -> "\"$x\"", 10))
    make() = numbered(n)
    record("names that are $tag", make())
    with(m -> (m["parameters"][1]["entries"][1]["index"]["Zone"] = other), "refused: an entry's name, the list's are $tag", make)
    with(m -> (m["index_lists"][2]["mapping"]["pairs"][1]["from"] = other), "refused: a pair's name, the list's are $tag", make)
    with(m -> (m["index_lists"][3]["indices"][1]["name"] = m["index_lists"][3]["indices"][1]["name"] isa AbstractString ? 1 : "1"),
         "refused: a sub-set's name, the list's are $tag", make)
    with(m -> (m["scenario"] = m["scenario"] isa AbstractString ? 2075 : "2075"), "the scenario's name, the list's are $tag", make)
end
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Bare", "indices" => Any[2])]), "refused: an index that is a number")
# A flux along the scenarios moves what the one that runs has it move: the list the scenarios are on, or a grouping of
# them, whichever of the two is marked.
function along_scenarios(marked)
    mark(name) = name == marked ? "\"for_scenarios\": true," : ""
    return K.parse_json("""{"nuclides": ["Cs-137"], "simulation": {"end_time": 10},
        "index_lists": [{"name": "Years", $(mark("Years")) "indices": [{"name": "a"}, {"name": "b"}, {"name": "c"}]},
            {"name": "Kind", $(mark("Kind")) "indices": [{"name": "wet"}, {"name": "dry"}],
             "mapping": {"to": "Years", "pairs": [{"from": "wet", "to": "a"}, {"from": "wet", "to": "b"}, {"from": "dry", "to": "c"}]}}],
        "compartments": [{"name": "A", "initial": "1"}, {"name": "B", "initial": "0"}],
        "transfers": [{"name": "AB", "from": "A", "to": "B", "rate": "1", "index_lists": ["Radionuclides", "Years"]},
                      {"name": "BA", "from": "B", "to": "A", "rate": "1", "index_lists": ["Radionuclides", "Kind"]}]}""")
end
record("a flux along the scenarios", along_scenarios("Years"))
record("a flux along the scenarios, their grouping marked", along_scenarios("Kind"))
record("refused: a flux along what are no scenarios", along_scenarios(""))
with(m -> (m["nuclides"] = Any[]; delete!(m, "nuclides")), "no nuclides")
with(m -> (m["events"] = Any[K.JDict("name" => "Ev", "timing" => "poisson", "rate" => "1e-3", "from" => 10, "until" => "50",
                                     "actions" => Any[K.JDict("kind" => "move", "from" => "A", "to" => "", "fraction" => 0.5)])]), "an event")

# --- what is refused ---------------------------------------------------------------------------------
with(m -> (m["simulation"]["end_time"] = "soon"), "refused: end time")
with(m -> (m["simulation"]["end_time"] = 0), "refused: ends before it starts")
with(m -> (m["simulation"]["end_time"] = nothing), "refused: no end")
with(m -> (m["simulation"]["max_order"] = 7), "refused: order")
with(m -> (m["simulation"]["min_order"] = 4; m["simulation"]["max_order"] = 2), "refused: orders crossed")
with(m -> (m["simulation"]["matrix"] = "banded"), "refused: matrix")
with(m -> (m["simulation"]["time_unit"] = "week"), "refused: time unit")
with(m -> (m["simulation"]["spacing"] = "random"), "refused: spacing")
with(m -> (m["simulation"]["output_points"] = 1), "refused: points")
with(m -> (m["simulation"]["output_points"] = 2e6), "refused: too many points")
with(m -> (m["simulation"]["rtol"] = 0), "refused: rtol")
with(m -> (m["simulation"]["start_time"] = -1), "refused: log from below zero")
with(m -> (m["decay_unit"] = "g"), "refused: decay unit")
with(m -> (m["half_lives"] = K.JDict("Cs-137" => -1)), "refused: half-life")
with(m -> (m["chains"] = Any[Any["Cs-137"]]), "refused: decay pair")
with(m -> (m["chains"] = Any[Any["Cs-137", "Sr-90", 2]]), "refused: branching")
with(m -> (m["nuclides"] = Any["Xx-1"]), "refused: unknown nuclide")
with(m -> (m["compartments"][1]["name"] = "1A"), "refused: name")
with(m -> (m["compartments"][1]["name"] = "sin"), "refused: reserved")
with(m -> (m["compartments"][2]["name"] = "A"), "refused: duplicate")
with(m -> (m["compartments"][1]["system"] = "a b"), "refused: path")
with(m -> (m["compartments"][1]["abstol"] = -1), "refused: abstol")
with(m -> (m["compartments"][1]["index_lists"] = Any["Nope"]), "refused: unknown list")
with(m -> (m["compartments"][1]["index_lists"] = Any["Radionuclides", "Radionuclides"]), "refused: a list twice")
with(m -> (m["compartments"][1]["index_lists"] = Any["Radionuclides", "Contaminants"]), "refused: one dimension twice")
with(m -> (m["compartments"][1]["index_lists"] = Any["Compartments"]), "refused: a block list on a compartment")
with(m -> (m["compartments"][1]["entries"] = Any[K.JDict("index" => "Xe-1", "initial" => "1")]), "refused: entry index")
with(m -> (m["compartments"][1]["entries"] = Any[K.JDict("index" => Any["a", "b"], "initial" => "1")]), "refused: entry components")
with(m -> (m["compartments"][1]["entries"] = Any[K.JDict("index" => 3, "initial" => "1")]), "refused: entry not an index")
with(m -> (m["transfers"][1]["from"] = "Z"), "refused: source")
with(m -> (m["transfers"][1]["to"] = "Z"), "refused: target")
with(m -> (m["transfers"][1]["to"] = "A"), "refused: both ends")
with(m -> (m["transfers"][1]["from"] = nothing; m["transfers"][1]["to"] = nothing), "refused: no ends")
with(m -> (m["transfers"][1]["entries"] = Any[K.JDict("index" => "Cs-137", "rate" => "1", "multiply_by_donor" => false)]), "refused: by donor per entry")
with(m -> (m["compartments"][1]["index_lists"] = Any[]), "refused: summed dimensions")
with(m -> (m["inflows"] = Any[K.JDict("name" => "In", "to" => "Z")]), "refused: inflow target")
with(m -> (m["inflows"] = Any[K.JDict("name" => "In", "to" => nothing)]), "refused: inflow without a target")
# What a flux may run between: two of every block that holds an inventory, one of them in a sub-system, and the
# world outside, each at either end, with a donor to multiply by and without.
let base = m -> (m["compartments"] = Any[K.JDict("name" => n, "initial" => "1") for n in ("A", "B")];
                 m["farfields"] = Any[K.JDict("name" => "Rock"), K.JDict("name" => "Clay", "system" => "Far")];
                 m["waste_packages"] = Any[K.JDict("name" => n, "packages" => 10, "inventory" => "1", "failure" => "never")
                                           for n in ("Drums", "Tins")];
                 m["inflows"] = Any[]; m["transfers"] = Any[])
    names = ("A", "B", "Rock", "Far.Clay", "Drums", "Tins")
    for from in (nothing, names...), to in (nothing, names...), by_donor in (false, true)
        with(m -> (base(m); push!(m["transfers"], K.JDict("name" => "T", "from" => from, "to" => to, "rate" => "1",
                                                          "multiply_by_donor" => by_donor))),
             "ends: $(something(from, "outside")) to $(something(to, "outside"))$(by_donor ? ", by its donor" : "")")
    end
    for to in names
        with(m -> (base(m); push!(m["inflows"], K.JDict("name" => "In", "to" => to, "rate" => "1"))), "ends: a source into $to")
    end
end
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Z z", "indices" => Any["a"])]), "refused: list name")
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Z", "indices" => Any["a", "a"])]), "refused: index twice")
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Z", "indices" => Any["a<b"])]), "refused: index name")
with(m -> (m["index_lists"] = Any[K.JDict("name" => "Z", "sub_set_of" => "Y", "indices" => Any["a"])]), "refused: sub-set of nothing")
with(m -> (m["index_lists"] = Any[K.JDict("name" => "G", "mapping" => K.JDict("to" => "Radionuclides", "pairs" => Any[K.JDict("from" => "x", "to" => "Cs-137")]),
                                          "indices" => Any["g"])]), "refused: mapping from")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => Any[Any[0, "x"]])]), "refused: lookup point")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => Any[Any[0, 1], Any[5]])]), "refused: lookup point, no y")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => Any[Any[0, 1], Any[nothing, 2]])]), "refused: lookup point, x null")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => Any[Any[0, 1], Any[5, " "]])]), "refused: lookup point, y empty")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => Any[Any[0, 1]], "interpolation" => "cubic")]), "refused: interpolation")
with(m -> (m["lookups"] = Any[K.JDict("name" => "L", "points" => 5)]), "refused: points not a list")
with(m -> (m["index_reductions"] = Any[K.JDict("name" => "T", "operation" => "median", "target" => "A")]), "refused: reduction")
with(m -> (m["index_reductions"] = Any[K.JDict("name" => "T", "operation" => "percentile", "percentile" => 120, "target" => "A")]), "refused: percentile")
with(m -> (m["index_reductions"] = Any[K.JDict("name" => "T")]), "refused: nothing to reduce")
with(m -> (m["block_reductions"] = Any[K.JDict("name" => "T")]), "refused: no targets")
with(m -> (m["block_reductions"] = Any[K.JDict("name" => "T", "targets" => 5)]), "refused: targets")
with(m -> (m["functions"] = Any[K.JDict("name" => "f", "parameters" => Any["x", "x"])]), "refused: parameter twice")
with(m -> (m["min_maxes"] = Any[K.JDict("name" => "M", "operation" => "mean")]), "refused: extreme")
with(m -> (m["triggers"] = Any[K.JDict("name" => "T", "direction" => "up")]), "refused: direction")
with(m -> (m["triggers"] = Any[K.JDict("name" => "T", "entries" => Any[K.JDict("index" => "Cs-137", "direction" => "up")])]), "refused: direction of an index")
with(m -> (m["events"] = Any[K.JDict("name" => "Ev")]), "refused: event without a time")
with(m -> (m["events"] = Any[K.JDict("name" => "Ev", "at" => "5", "actions" => Any[K.JDict("kind" => "move", "from" => "Q")])]), "refused: event moves nothing")
with(m -> (m["events"] = Any[K.JDict("name" => "Ev", "at" => "5", "actions" => Any[K.JDict("kind" => "move", "from" => "A", "fraction" => 2)])]), "refused: share")
with(m -> (m["waste_packages"] = Any[K.JDict("name" => "W", "failure" => "uniform", "fail_from" => 10, "fail_to" => 5)]), "refused: failures")
with(m -> (m["waste_packages"] = Any[K.JDict("name" => "W", "failure" => "sometimes")]), "refused: way of failing")
with(m -> (m["waste_packages"] = Any[K.JDict("name" => "W", "irf" => "1.5")]), "refused: irf")
with(m -> (m["farfields"] = Any[K.JDict("name" => "F", "n_f" => 0)]), "refused: path cells")
with(m -> (m["farfields"] = Any[K.JDict("name" => "F", "kd_m" => "-1")]), "refused: rock")
with(m -> (m["farfields"] = Any[K.JDict("name" => "F", "pen_dep" => "1", "pen_dep_0" => "0.5", "n_m" => 12, "n_f" => 5, "o_b" => 4, "n_b" => "",
                                        "grid" => "matched", "surface" => "f", "method" => "discretized")]), "refused: path depths")
with(m -> (m["disabled_systems"] = Any["Nowhere"]), "refused: disabled sub-system")
with(m -> (m["systems"] = Any["A"]), "refused: block and sub-system")

# --- a file with something of everything in it, and something else in one place -----------------------
#
# The model the Python package's tests spoil by chance (python/tests/test_engine_parity.py),
# gone through place by place: each is given two of the odd things a file may hold there, or
# nothing at all, and what is said of the model is kept -- as it is read, or, where it is
# read, as its system is built -- and a hash of what it is read into. The paths, the packages
# and the events are looked at before what everything else is, so all but their own places
# are spoilt in the model without them. What is no list where one belongs is left out: that
# is not the form of a model, which is said as a file is opened, before any of this.
include(joinpath(@__DIR__, "..", "..", "julia", "test", "engine", "chance.jl"))
const WHOLE = K.parse_json("""{"name":"Whole","nuclides":["Cs-137","Ra-226","Rn-222"],"half_lives":{"Ra-226":1600,"Rn-222":0.01},"chains":[["Ra-226","Rn-222",1]],"decay_unit":"Bq","scenario":"cold",
  "systems":["Empty","Sub"],"disabled_systems":[],"transports":[],
  "simulation":{"start_time":0,"end_time":10,"output_points":5,"spacing":"linear","rtol":0.001,"abstol":1e-06,"time_unit":"year","solver":"ndf",
    "output_times":[{"kind":"linear","points":4,"from":0,"to":5},{"times":[1,2]}]},
  "index_lists":[{"name":"Site","indices":["x","y",{"name":"z","enabled":true}]},
    {"name":"Part","sub_set_of":"Site","indices":[{"name":"x","enabled":true}]},
    {"name":"Region",
     "mapping":{"to":"Site","pairs":[{"from":"n","to":"x"},{"from":"s","to":"y"},{"from":"n","to":"z"}]},"indices":[{"name":"n","enabled":true},{"name":"s","enabled":true}]},
    {"name":"Climate","for_scenarios":true,"indices":[{"name":"warm","enabled":true},{"name":"cold","enabled":true}]}],
  "parameters":[{"name":"k","value":1,"index_lists":["Site"],"entries":[{"index":{"Site":"x"},"value":2}]},
    {"name":"p","value":2,"index_lists":[]},
    {"name":"v","value":2,"values_by_nuclide":{"Cs-137":3}}],
  "compartments":[{"name":"A","initial":"1","entries":[{"index":"Cs-137","initial":"2","abstol":0.0001}]},
    {"name":"B","initial":{"Cs-137":"1"},"system":"Sub"},
    {"name":"S","initial":"1","index_lists":["Site"],"dydt":"0","entries":[{"index":["x"],"initial":"3"}]}],
  "expressions":[{"name":"E","equation":"p * 2","index_lists":[]}],
  "transfers":[{"name":"T","from":"A","to":"Sub.B","rate":"1"},
    {"name":"Out","from":"Sub.B","rate":"2"},
    {"name":"Rel","from":"Path","to":"A","multiply_by_donor":false,"rate":"Path"}],
  "inflows":[{"name":"In","to":"A","rate":"1"}],
  "lookups":[{"name":"L","points":[[0,1],[1,2]],"interpolation":"linear","index_lists":[],"argument":"a"}],
  "index_reductions":[{"name":"R","target":"S","operation":"percentile","percentile":50,"index_lists":[]}],
  "block_reductions":[{"name":"Sum","targets":["p","E"],"operation":"sum","index_lists":[]}],
  "functions":[{"name":"f","parameters":["a","b"],"equation":"a + b"}],
  "min_maxes":[{"name":"M","target":"p","operation":"max","index_lists":[]}],
  "running_means":[{"name":"Mean","target":"p","index_lists":[]}],
  "snapshots":[{"name":"Snap","target":"p","trigger":"Tr","index_lists":[]}],
  "delays":[{"name":"D","target":"p","delay":"1","index_lists":[]}],
  "triggers":[{"name":"Tr","first":"time","second":"5","direction":"rising","index_lists":[],"entries":[]}],
  "farfields":[{"name":"Path","n_f":3,"n_m":3,"entries":[{"index":"Cs-137","kd_f":"1"}]}],
  "waste_packages":[{"name":"W","failure":"uniform","fail_from":"1","fail_to":"2","packages":3,
     "inventory":"5","entries":[{"index":{"Radionuclides":"Cs-137"},"irf":"0.1"}]}],
  "events":[{"name":"Ev","timing":"at","at":"3","actions":[{"kind":"move","from":"A","to":"Sub.B","fraction":"0.5"},
     {"kind":"fail","block":"W"}]}]}""")
const ODD = K.parse_json("""[null,false,true,0,1,7,-2.5,1e21,1e-7,""," ","x","a b","null","1bad","A.B",".x","x..y","time","\u00e9","q\\n<r>",
  [],["x"],[null],[1,"a"],{},{"a":1},{"name":null},{"name":5},{"name":"Zed"}]""")
const APART = ("farfields", "waste_packages", "events")

"""Every place in a value, as the keys and the numbers (from 0) that lead to it."""
function places(v, path=Any[])
    inside = v isa AbstractDict ? collect(v) : v isa AbstractVector ? collect(enumerate(v)) : []
    at(k) = Any[path; v isa AbstractVector ? k - 1 : k]
    return vcat(isempty(path) ? [] : [path], (places(x, at(k)) for (k, x) in inside)...)
end
inner(v, path) = foldl((x, k) -> k isa Integer ? x[k+1] : x[k], path; init=v)

without = K.jcopy(WHOLE)
foreach(key -> delete!(without, key), APART)
pop!(without["transfers"])
rand_ = Chance(0x00000007)
spoilt = Any[]
for path in [[p for p in places(without)]; [p for p in places(WHOLE) if p[1] in APART]], _ in 1:2
    apart = path[1] in APART
    model = K.jcopy(apart ? WHOLE : without)
    at, last = inner(model, path[1:end-1]), path[end]
    row = K.JDict("apart" => apart, "at" => path)
    listed = inner(model, path) isa AbstractVector
    if few(rand_, length(ODD) + 1) == 0
        last isa Integer ? deleteat!(at, last + 1) : delete!(at, last)
    else
        row["to"] = pick(rand_, ODD)
        listed && !(row["to"] isa Union{Nothing,AbstractVector}) && continue
        at[last isa Integer ? last + 1 : last] = K.jcopy(row["to"])
    end
    try
        p = K.Project(model)
        row["hash"] = fnv(K.json_text(dump(p); indent=0))
        K.build(p)
    catch e
        (e isa K.ValidationError || e isa K.BuildError) || (println(stderr, path, " ", get(row, "to", "left out")); rethrow())
        row["error"] = e.message
    end
    push!(spoilt, row)
end

path = joinpath(@__DIR__, "..", "tests", "fixtures", "project.json")
write(path, K.json_text(K.JDict("cases" => cases, "whole" => WHOLE, "spoilt" => spoilt); indent=0))
println(path, ": ", length(cases), " models, ", count(c -> haskey(c, "error"), cases), " refused; ",
        length(spoilt), " spoilt, ", count(c -> haskey(c, "error"), spoilt), " refused")
