# A run that meets a value that is not a number says where it starts, in the
# application's words (engine/nonfinite.jl; src/sim/nonfinite.js and the
# Python engine's tests/test_nonfinite.py hold the same sentences); the
# warnings at the start of a run say the same before one; and the seeds of the
# blocks that remember are worked out until they settle.

module NonFiniteTests

using Test
using Kompartment
const K = Kompartment

const SIMULATION = """{"start_time": 0, "end_time": 10, "output_points": 3, "spacing": "linear", "solver": "SOLVER",
    "rtol": 1e-6, "abstol": 1e-9, "time_unit": "year"}"""

# Packages that may crack: none have, and the concentration in them is 0/0.
cracked(solver="ndf"; n_cracked=0, initial="0") = K.from_json("""{
    "name": "cracked packages", "nuclides": ["Cs-137", "Sr-90"],
    "simulation": $(replace(SIMULATION, "SOLVER" => solver)),
    "index_lists": [{"name": "Radionuclides", "for_contaminants": true,
                     "indices": [{"name": "Cs-137"}, {"name": "Sr-90"}]}],
    "parameters": [{"name": "N_cracked", "value": $n_cracked}, {"name": "V", "value": 2},
                   {"name": "limit", "value": 100}],
    "compartments": [{"name": "Waste", "initial": "$initial", "index_lists": ["Radionuclides"]},
                     {"name": "Wall", "initial": "0", "index_lists": ["Radionuclides"]}],
    "expressions": [{"name": "C_waste", "equation": "min(Waste/(V*N_cracked), limit)", "index_lists": ["Radionuclides"]},
                    {"name": "C_out", "equation": "Wall/(V*N_cracked)", "index_lists": ["Radionuclides"]}],
    "transfers": [{"name": "Diffusion", "from": "Waste", "to": "Wall", "rate": "N_cracked*C_waste",
                   "multiply_by_donor": false, "index_lists": ["Radionuclides"]}],
    "inflows": []}""")

const CRACKED_SAYS = "The simulation produced a value that is not a number at t=0. It starts in C_waste " *
                     "[Radionuclides=Cs-137] (and 1 more of its indices): Waste/(V*N_cracked) comes to 0/0, with " *
                     "Waste = 0, V = 2 and N_cracked = 0. It reaches 2 compartments, 4 states in all: Waste and Wall, " *
                     "through the transfer Diffusion."

const STOPS = "Comes to NaN at the start at Radionuclides=Cs-137 (and 1 more of its indices): Waste/(V*N_cracked) " *
              "comes to 0/0, with Waste = 0, V = 2 and N_cracked = 0. The run reads it, through the transfer " *
              "Diffusion, so it will stop at its first step."
const GOES_ON = "Comes to NaN at the start at Radionuclides=Cs-137 (and 1 more of its indices): Wall/(V*N_cracked) " *
                "comes to 0/0, with Wall = 0, V = 2 and N_cracked = 0. Only results read it, so a run goes on, with " *
                "these values at its first point."

# Settings without an end: plug flow in a rock with no bottom, which an equation says, and
# packages that never stop failing. With what is given put over them.
function endless(; packages=Dict(), event=Dict(), inflow=Dict())
    m = K.from_json("""{
        "name": "without an end", "nuclides": ["I-129"],
        "simulation": $(replace(SIMULATION, "SOLVER" => "ndf", "\"end_time\": 10" => "\"end_time\": 20")),
        "index_lists": [{"name": "Radionuclides", "for_contaminants": true, "indices": [{"name": "I-129"}]}],
        "compartments": [{"name": "Sea", "initial": "0", "index_lists": ["Radionuclides"]}],
        "expressions": [{"name": "Endless", "equation": "1/0", "index_lists": []}],
        "farfields": [{"name": "Rock", "index_lists": ["Radionuclides"], "method": "semi-analytical", "surface": "f", "tw": "10",
                       "f": "1e4", "pe": "1/0", "pen_dep": "Endless", "kd_f": "0", "kd_m": "1e-3", "de_m": "1e-6",
                       "eps_m": "0.0018", "rho_m": "2700"}],
        "waste_packages": [{"name": "Cans", "index_lists": ["Radionuclides"], "inventory": "1", "irf": "0.1",
                            "degradation_rate": "0.01", "failure": "exponential", "fail_start": "-1/0", "fail_rate": "0.01"}],
        "events": [{"name": "Quake", "timing": "poisson", "rate": "0.01", "from": "5", "until": "1/0",
                    "actions": [{"kind": "move", "from": "Sea", "to": null, "fraction": "0.5"}]}],
        "inflows": [{"name": "In", "to": "Rock", "rate": "1", "index_lists": ["Radionuclides"]}],
        "transfers": [{"name": "Release", "from": "Rock", "to": "Sea", "rate": "Rock", "multiply_by_donor": false,
                       "index_lists": ["Radionuclides"]},
                      {"name": "Leak", "from": "Cans", "to": "Sea", "rate": "Cans", "multiply_by_donor": false,
                       "index_lists": ["Radionuclides"]}],
        "parameters": []}""")
    for (block, over) in (("Cans", packages), ("Quake", event), ("In", inflow)), (key, value) in over
        m[block][key] = value
    end
    return m
end

# A snapshot of a division by zero, which the run goes on from once its trigger has fired.
after_a_trigger(solver) = K.from_json("""{
    "name": "after a trigger", "simulation": $(replace(SIMULATION, "SOLVER" => solver)), "parameters": [], "inflows": [],
    "compartments": [{"name": "A", "initial": "1"}, {"name": "B", "initial": "0"}], "expressions": [],
    "triggers": [{"name": "T", "first": "time()", "second": "3", "direction": "rising"}],
    "snapshots": [{"name": "Then", "target": "1/(A - A)", "initial": "1", "event": "T"}],
    "transfers": [{"name": "Out", "from": "A", "to": "B", "rate": "0.01*Then"}]}""")

function failure(m)
    try
        run(m)
    catch e
        e isa K.SolverError && return e
        rethrow()
    end
    error("the run went")
end

@testset "a value that is not a number says where it starts" begin
    for solver in ("ndf", "ros23", "dp45")
        e = failure(cracked(solver))
        @test e.message == CRACKED_SAYS
        @test e.block_name == "C_waste"
        @test e.solver_message !== nothing && e.solver_message != e.message
        @test e.hint === nothing
    end

    # A compartment a hair below zero under a square root: the state the solver
    # held gives numbers, and the step it could not take does not.
    below_zero(solver) = K.from_json("""{
        "name": "below zero",
        "simulation": $(replace(replace(SIMULATION, "SOLVER" => solver), "\"output_points\": 3" => "\"output_points\": 20",
                                "\"time_unit\"" => "\"non_negative\": false, \"time_unit\"")),
        "compartments": [{"name": "A", "initial": "1", "non_negative": false}, {"name": "B", "initial": "0"}],
        "expressions": [{"name": "R", "equation": "sqrt(A)"}],
        "transfers": [{"name": "Drain", "from": "A", "to": "B", "rate": "0.5 + 0*R", "multiply_by_donor": false},
                      {"name": "Leak", "from": "B", "to": null, "rate": "0.01*R", "multiply_by_donor": false}],
        "parameters": [], "inflows": []}""")
    said = r"^The simulation produced a value that is not a number at t=([\d.e+-]+)\. The state it held there gives numbers; a step of [\d.e+-]+ past it does not\. It starts in R: sqrt\(A\) comes to sqrt\(-[\d.e+-]+\), with A = -[\d.e+-]+\. It reaches 2 compartments, 2 states in all: A and B, through the transfers Drain and Leak\.$"
    for solver in ("ndf", "ros23", "dp45")
        e = failure(below_zero(solver))
        m = match(said, e.message)
        @test m !== nothing
        m === nothing || @test isapprox(parse(Float64, m.captures[1]), 2.0; atol=1e-9)
        @test e.block_name == "R"
    end
end

@testset "a run that fails where it goes on after a trigger says where the value starts" begin
    said = r"^The simulation produced a value that is not a number at t=([\d.]+)\. It starts in Then: 1/\(A - A\) comes to 1/0, with A = 0\.97\d*\. It reaches 2 compartments, 2 states in all: A and B, through the transfer Out\.$"
    for solver in ("ndf", "ros23", "dp45")
        e = failure(after_a_trigger(solver))
        m = match(said, e.message)
        @test m !== nothing || e.message
        m === nothing || @test isapprox(parse(Float64, m.captures[1]), 3.0; atol=1e-9)
        @test e.block_name == "Then"
    end
end

@testset "a rate that is infinite at the start is said by every solver" begin
    # The first step is worked out from the size of the derivative, and divided by.
    for solver in ("ndf", "ros23", "dp45")
        m = after_a_trigger(solver)
        m["Out"]["rate"] = "1/(B - B)"
        @test occursin("It starts in Out: 1/(B - B) comes to 1/0, with B = 0.", failure(m).message)
    end
end

@testset "a setting that is infinite where it may be is not warned about, and nothing starts in it" begin
    @test isempty(K.values_at_start(endless()).warnings)
    @test run(endless()).t[end] == 20
    # What is wrong beside them is all that is said.
    wrong = endless(; inflow=Dict("rate" => "0/0"))
    said = K.values_at_start(wrong).warnings
    @test [(w["block"], w["stops"]) for w in said] == [("In", true)]
    e = failure(wrong)
    @test occursin(" It starts in In [Radionuclides=I-129]: 0/0 comes to 0/0. ", e.message)
    @test !occursin(r"starts? one of (its|their) own", e.message)
    @test e.block_name == "In"
end

@testset "a setting that is no number and that a run starts in spite of is said to be so" begin
    # Read before the packages begin to fail, and not at all: a rate, and when they begin.
    goes = "Comes to NaN at the start: 0/0 comes to 0/0. The run reads it, starts all the same, and may stop on it " *
           "later: what depends on it is not to be relied on."
    rate = endless(; packages=Dict("fail_start" => "5", "fail_rate" => "0/0"))
    @test [(w["block"], w["stops"], w["message"]) for w in K.values_at_start(rate).warnings] == [("Cans", false, goes)]
    e = failure(rate)
    @test e.block_name == "Cans" && isapprox(e.t, 5; atol=1e-9)
    begins = endless(; packages=Dict("fail_start" => "0/0"))
    @test [(w["block"], w["stops"], w["message"]) for w in K.values_at_start(begins).warnings] == [("Cans", false, goes)]
    @test run(begins).t[end] == 20
end

@testset "the time of a jump has to be there before the run" begin
    for (m, block, words) in (
        (endless(; packages=Dict("failure" => "at", "fail_at" => "0/0")), "Cans",
         "The time every package fails has to come to a number before the run; 'Cans' says '0/0'."),
        (endless(; event=Dict("timing" => "at", "at" => "1/0")), "Quake",
         "The time an event happens has to come to a number before the run; 'Quake' says '1/0'."))
        said = K.values_at_start(m).warnings
        @test [(w["block"], w["stops"]) for w in said] == [(block, true)]
        @test endswith(said[1]["message"], " The run reads it so it will stop at its first step.")
        refused = try
            run(m)
            "nothing"
        catch e
            e isa K.BuildError ? e.message : rethrow()
        end
        @test endswith(refused, words)
    end
end

@testset "the warnings at the start" begin
    w = K.values_at_start(cracked()).warnings
    @test length(w) == 2
    @test w[1]["block"] == "C_waste" && w[1]["stops"] === true && w[1]["message"] == STOPS
    @test w[2]["block"] == "C_out" && w[2]["stops"] === false && w[2]["message"] == GOES_ON
    @test isempty(K.values_at_start(cracked(; n_cracked=1)).warnings)
    bad = K.values_at_start(cracked(; initial="0/N_cracked")).warnings
    @test length(bad) == 1 && bad[1]["block"] == "Waste" && bad[1]["stops"] === true &&
          bad[1]["message"] == "Its initial value comes to NaN at Radionuclides=Cs-137 (and 1 more of its indices), " *
                               "so a run cannot start."
    # One that a condition keeps out of its flow at the start is read by the run all the same, through a block between;
    # what no flow reads is only a result's.
    late = cracked()
    push!(late.raw["expressions"], K.parse_json("""{"name": "Late", "equation": "if(time > 5, C_waste, 0)",
                                                    "index_lists": ["Radionuclides"]}"""))
    late["Diffusion"]["rate"] = "N_cracked*Late"
    said = K.values_at_start(late).warnings
    @test [(w["block"], w["stops"]) for w in said] == [("C_waste", false), ("C_out", false)]
    @test [split(w["message"], "N_cracked = 0. ")[2] for w in said] == [
        "The run reads it, starts all the same, and may stop on it later: what depends on it is not to be relied on.",
        "Only results read it, so a run goes on, with these values at its first point."]
end

@testset "an equation is written back as the parser read it, and as the application writes it" begin
    written_back = [
        "a/(b*c)" => "a/(b*c)", "a-b-c" => "a - b - c", "a-(b-c)" => "a - (b - c)", "-a^2" => "-a^2",
        "(-a)^2" => "(-a)^2", "2^-3" => "2^-3", "2^-3^2" => "2^-3^2", "a^b^c" => "a^b^c", "a^(b^c)" => "a^(b^c)",
        "-(a*b)" => "-(a*b)", "-a*b" => "-a*b", "a*-b" => "a*-b", "min(a, b*c, -d)" => "min(a, b*c, -d)",
        "x>1 && y<2" => "x > 1 && y < 2", "(a || b) && c" => "(a || b) && c",
        "a ? b : c ? d : e" => "a ? b : (c ? d : e)", "(a ? b : c) + 1" => "(a ? b : c) + 1",
        "if(c, a+1, b)" => "if(c, a + 1, b)", "a*(b+c)/d" => "a*(b + c)/d", "1e-5*a" => "0.00001*a",
        "0.01[m]*a" => "0.01[m]*a", "Cs[Cs-137]*2" => "Cs[Cs-137]*2", "M[_Ra-226][Pb-210]" => "M[_Ra-226][Pb-210]",
        "M[][x]" => "M[][x]", "a == b" => "a == b", "a ~= b" => "a ~= b", "not(z)" => "not(z)",
        "exp(-(a+b)/c)" => "exp(-(a + b)/c)", "sqrt(a - b)^0.5" => "sqrt(a - b)^0.5",
    ]
    for (eq, written) in written_back
        text = K.equation_text(K.parse_equation(eq))
        @test text == written
        @test repr(K.parse_equation(text)) == repr(K.parse_equation(eq))
    end
end

@testset "a peak read through a delay starts at its target" begin
    # The seeds were worked out in one pass, before any block that remembers had
    # a history: the delayed volume read 0, the dose divided by it, and the peak
    # kept what that made for the whole run.
    m = K.from_json("""{
        "name": "peak through a delay", "simulation": $(replace(SIMULATION, "SOLVER" => "ndf")),
        "lookups": [{"name": "V", "points": [[0, 2], [10, 2]]}],
        "delays": [{"name": "V_delay", "target": "V", "delay": "0.001"}],
        "compartments": [{"name": "A", "initial": "1"}],
        "transfers": [{"name": "Out", "from": "A", "to": null, "rate": "0.1"}],
        "expressions": [{"name": "Dose", "equation": "A/V_delay"}],
        "min_maxes": [{"name": "Peak", "operation": "max", "target": "Dose"}],
        "parameters": [], "inflows": []}""")
    res = run(m)
    peak, dose = res["Peak"], res["Dose"]
    @test all(isfinite, peak)
    @test isapprox(peak[1], 0.5; atol=1e-12)
    @test isapprox(peak[1], dose[1]; atol=1e-12)
    @test isempty(K.values_at_start(m).warnings)
end

end # module
