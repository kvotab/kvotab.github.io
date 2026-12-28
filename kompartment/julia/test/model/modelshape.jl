# A file that has not the form of a model is refused, in the application's
# words, wherever a model is taken in.

module ModelShapeTests

using Test
using Kompartment
const K = Kompartment

const APP = joinpath(@__DIR__, "..", "..", "..")

"""What is said of a file called x.json and every problem with it, `nothing` of one with the form of a model."""
function said(raw)
    same = try
        K.check_shape(raw, "x.json")
    catch e
        e isa ModelShapeError || rethrow()
        @test sprint(showerror, e) == e.message
        return (message=e.message, problems=e.problems)
    end
    @test same === raw
    return nothing
end

@testset "each file the application has an answer for is answered so" begin
    # test/fixtures/modelshape.json, written by the application's test/modelshape-fixtures.mjs: a wrong value in every
    # place the format has, and files where what is said takes more than the table.
    cases = K.parse_json(read(joinpath(APP, "test", "fixtures", "modelshape.json"), String))["cases"]
    @test length(cases) > 1000
    for c in cases
        got = said(K.parse_json(c["text"]))
        @test (got === nothing ? nothing : got.message) == c["said"]
        haskey(c, "problems") && @test got.problems == c["problems"]
    end
end

@testset "the first hundred are looked for, or as many as are asked" begin
    raw = Dict("compartments" => fill(5, 200))
    @test length(said(raw).problems) == 100
    @test length(K.shape_problems(raw)) == 200
    @test K.shape_problems(raw; most=1) == ["number 1 in “compartments” is a number, and should be a compartment"]
end

@testset "what a file cannot hold is left to what reads it" begin
    # A tuple or a vector of any type is a list, any dictionary an object, a symbol a text; a matrix, a set
    # may be what the place takes, and nothing here can say that it is not.
    @test said(Dict("nuclides" => ("I-129", :Cs137), "systems" => Set(["A"]), "half_lives" => Dict("I-129" => 5),
                    "compartments" => (Dict("name" => :A, "initial" => 1 // 2),), "layout" => missing,
                    "lookups" => [Dict("name" => "L", "points" => [0.0 1.0; 5.0 2.0])], "transports" => String[],
                    "block_reductions" => [Dict("name" => "S", "targets" => :A)])) === nothing
    @test said(Dict("nuclides" => ("I-129", ()))).problems == ["number 2 in “nuclides” is a list, and should be a plain value"]
    @test said(Dict("systems" => Dict(:A => 1))).problems == ["“systems” is an object in braces, and should be a list"]
    @test said(Dict("compartments" => [Dict("name" => :A, "entries" => Symbol(""))])).problems ==
          ["“entries” of the compartment A is an empty text, and should be a list"]
end

@testset "every example has the form as it is and as the package writes it" begin
    for f in filter(endswith(".json"), readdir(joinpath(APP, "examples"); join=true))
        @test isempty(K.shape_problems(K.parse_json(read(f, String))))
        @test isempty(K.shape_problems(K.parse_json(to_json(K.load(f)))))
    end
end

@testset "every way in, and what the file is called there" begin
    raw = K.parse_json(read(joinpath(APP, "examples", "four-compartment.json"), String))
    # An object for the list of a transfer's entries, which a run would pass over without a word.
    raw["transfers"][1]["entries"] = K.JDict()
    text = K.json_text(raw)
    name = raw["transfers"][1]["name"]
    function refused(f, what="This")
        e = try
            f()
            nothing
        catch e
            e
        end
        @test e isa ModelShapeError && length(e.problems) == 1 &&
              e.message == "$what does not have the form of a model: “entries” of the transfer $name is an object in " *
                           "braces, and should be a list."
    end
    mktempdir() do dir
        # As the page calls them: by the file's own name, and in an archive by the entry's.
        write(joinpath(dir, "bad.json"), text)
        K.write_model_file(joinpath(dir, "bad.json.gz"), raw)
        write(joinpath(dir, "bad.zip"), K.write_zip(["results/meta.json" => Vector{UInt8}("5"), "inside.json" => Vector{UInt8}(text)]))
        for (file, what) in (("bad.json", "bad.json"), ("bad.json.gz", "bad.json.gz"), ("bad.zip", "inside.json"))
            refused(() -> K.read_model_file(joinpath(dir, file)), what)
            refused(() -> K.load(joinpath(dir, file)), what)
        end
        refused(() -> K.read_archive(joinpath(dir, "bad.zip")), "inside.json")
        refused(() -> load_results(joinpath(dir, "bad.zip")), "inside.json")
        write(joinpath(dir, "list.json"), "[]")
        @test_throws "list.json does not have the form of a model: the file is a list, and should be a model." K.load(joinpath(dir, "list.json"))
        # A run's file with another model in place of its own.
        save(run(K.load(joinpath(APP, "examples", "four-compartment.json"))), joinpath(dir, "run.zip"))
        refused(() -> load_results(joinpath(dir, "run.zip"); project=raw))
    end
    refused(() -> from_json(text))
    refused(() -> Model(raw))
    refused(() -> run_sensitivity(raw, ["k"]))
    refused(() -> calibrate(raw; targets=[], variables=[]))
    @test_throws "This does not have the form of a model: the file is a list, and should be a model." from_json("[]")
    # And a job, whose error the page shows by its class and its words.
    out = IOBuffer()
    jobs = [K.json_text(Dict("op" => "job", "id" => kind, "kind" => kind, "model" => model, "out" => tempname()); indent=0)
            for (kind, model) in (("run", text), ("probabilistic", raw), ("calibrate", text), ("open", raw))]
    K.serve_stdio(; input=IOBuffer(join(jobs, "\n") * "\n"), output=out)
    events = [K.parse_json(l) for l in split(String(take!(out)), '\n') if !isempty(l)]
    ended = filter(e -> haskey(e, "id"), events)
    @test sort([e["id"] for e in ended]) == ["calibrate", "open", "probabilistic", "run"]
    @test all(e -> e["event"] == "error" && e["name"] == "ModelShapeError" &&
                   startswith(e["message"], "This does not have the form of a model: “entries” of the transfer $name is"), ended)
end

end
