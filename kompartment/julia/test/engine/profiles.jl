# What a Profile part reads of a run (src/engine/profiles.jl), against the application's own
# (test/fixtures/profiles.json in the application, written by test/profiles-fixtures.mjs): the same run's
# states, as the application solved them, given to this package's build of the same model, and every field
# and number of what each chain comes to compared -- the numbers to the bit -- or the words it is refused
# in. And the answer as the engine sends it to the page: a header, then the depths, then the values.

using Test
using Kompartment
const K = Kompartment

const FIXTURE = joinpath(@__DIR__, "..", "..", "..", "test", "fixtures", "profiles.json")

numbers(a) = Float64[v === nothing ? NaN : Float64(v) for v in a]
same(a::AbstractVector, b::AbstractVector) =
    length(a) == length(b) && all(i -> (isnan(a[i]) && isnan(b[i])) || a[i] === b[i], eachindex(a))
text(v) = v isa AbstractString ? String(v) : nothing

"""An answer read back as the page reads it: the header, and the numbers after it."""
function read_answer(bytes::Vector{UInt8})
    n = Int(ltoh(reinterpret(UInt32, bytes[1:4])[1]))
    header = K.parse_json(String(bytes[5:4+n]))
    at = 4 + n
    while at % 8 != 0
        at += 1
    end
    return header, Float64[ltoh(x) for x in reinterpret(Float64, bytes[at+1:end])]
end

run_of(c) = (project = K.Project(c["model"]);
             K.Results(project, K.build_system(project), numbers(c["t"]), [numbers(row) for row in c["y"]],
                       Dict{String,Any}(), Dict{String,Float64}()))

@testset "a chain read by place, as the application reads it" begin
    fx = K.parse_json(read(FIXTURE, String))
    compared = refused = 0
    for c in fx["cases"]
        r = run_of(c)
        for q in c["profiles"]
            chain, nuclide = text(q["chain"]), text(q["nuclide"])
            if haskey(q, "error")
                said = try
                    K.chain_profile(r; chain=chain, nuclide=nuclide)
                    ""
                catch e
                    e isa K.ProfileError ? e.message : "not a ProfileError: $(sprint(showerror, e))"
                end
                said == q["error"] || println("$(c["name"]), $(chain): $(said)")
                @test said == q["error"]
                refused += 1
                continue
            end
            want = q["expected"]
            p = K.chain_profile(r; chain=chain, nuclide=nuclide)
            @test (p.chain, p.kind, p.nuclide, p.unit) == (want["chain"], want["kind"], text(want["nuclide"]), text(want["unit"]))
            @test p.nuclides == String[x for x in want["nuclides"]]
            @test (p.along, p.release, p.layers, p.times) == (want["along"], want["release"], want["layers"], want["times"])
            @test p.names == (haskey(want, "names") ? String[x for x in want["names"]] : nothing)
            @test (p.depth === nothing) == (want["depth"] === nothing)
            want["depth"] === nothing || @test same(p.depth, numbers(want["depth"]))
            ok = same(p.values, numbers(want["values"]))
            ok || println("$(c["name"]), $(chain) of $(nuclide): the values differ")
            @test ok
            compared += 1
            header, data = read_answer(K.profile_answer(p))
            @test header["chain"] == p.chain && header["along"] == p.along && header["times"] == p.times
            depth = header["depth"] === nothing ? 0 : header["depth"]
            @test depth == (p.depth === nothing ? 0 : length(p.depth))
            @test same(data[depth+1:end], p.values)
            depth == 0 || @test same(data[1:depth], p.depth)
        end
    end
    @test (compared, refused) == (40, 14)
    # Too many numbers to draw: refused before any is read, in the application's words.
    c = fx["cases"][1]
    project = K.Project(c["model"])
    many = floor(Int, K.PROFILE_MOST / (25 * 21)) + 1
    r = K.Results(project, K.build_system(project), zeros(many), Vector{Float64}[], Dict{String,Any}(), Dict{String,Float64}())
    said = try
        K.chain_profile(r; chain="Rock")
        ""
    catch e
        e isa K.ProfileError ? e.message : sprint(showerror, e)
    end
    @test said == "'Rock' is 525 places at 60,953 output times, which is more than can be drawn: report the run at fewer times."
end
