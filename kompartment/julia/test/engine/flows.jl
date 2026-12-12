# What a scene's arrows and the diagram's holdings read of a run (src/engine/flows.jl), against the
# application's own (test/fixtures/flows.json in the application, written by test/flows-fixtures.mjs):
# the same run's states, as the application solved them, given to this package's build of the same
# model, and every name, unit and number of what each question comes to compared -- the numbers to the
# bit. And the answers as the engine sends them to the page: a header and then the series.

using Test
using Kompartment
const K = Kompartment

const FIXTURE = joinpath(@__DIR__, "..", "..", "..", "test", "fixtures", "flows.json")

numbers(a) = Float64[v === nothing ? NaN : Float64(v) for v in a]
same(a::AbstractVector, b::AbstractVector) =
    length(a) == length(b) && all(i -> (isnan(a[i]) && isnan(b[i])) || a[i] === b[i], eachindex(a))
text(v) = v isa AbstractString ? String(v) : nothing

"""An answer read back as the page reads it: the header, and the series after it."""
function read_answer(bytes::Vector{UInt8})
    n = Int(ltoh(reinterpret(UInt32, bytes[1:4])[1]))
    header = K.parse_json(String(bytes[5:4+n]))
    at = 4 + n
    while at % 8 != 0
        at += 1
    end
    return header, Float64[ltoh(x) for x in reinterpret(Float64, bytes[at+1:end])]
end

@testset "what a scene's arrows and the diagram read of a run, as the application reads it" begin
    fx = K.parse_json(read(FIXTURE, String))
    compared = 0
    for c in fx["cases"]
        project = K.Project(c["model"])
        sys = K.build_system(project)
        r = K.Results(project, sys, numbers(c["t"]), [numbers(row) for row in c["y"]], Dict{String,Any}(), Dict{String,Float64}())
        for q in c["holdings"]
            want = q["expected"]
            h = K.held_and_carried(r; family=text(q["family"]))
            @test h.family == text(want["family"])
            @test [n for (n, _) in h.families] == [f["name"] for f in want["families"]]
            @test same([s for (_, s) in h.families], Float64[f["start"] for f in want["families"]])
            @test h.unit == text(want["unit"])
            for (got, expected) in ((h.held, want["held"]), (h.carried, want["carried"]))
                @test [p.first for p in got] == [e["name"] for e in expected]
                for (p, e) in zip(got, expected)
                    ok = same(p.second, numbers(e["series"]))
                    ok || println("$(c["name"]): $(p.first) differs")
                    @test ok
                    compared += 1
                end
            end
            header, data = read_answer(K.holdings_answer(h, length(r.t)))
            @test header["times"] == length(r.t) && header["held"] == [p.first for p in h.held] && header["unit"] == want["unit"]
            @test same(data, reduce(vcat, [[p.second for p in h.held]; [p.second for p in h.carried]]; init=Float64[]))
        end
        for q in c["flows"]
            want = q["expected"]
            f = K.scene_flows(r; shapes=q["shapes"], nuclide=text(q["nuclide"]))
            @test f.nuclide == text(want["nuclide"])
            @test f.unit == text(want["unit"])
            @test length(f.arrows) == length(want["arrows"])
            for (a, e) in zip(f.arrows, want["arrows"])
                @test (a.from, a.to) == (text(e["from"]), text(e["to"]))
                @test a.lines == String[x for x in e["lines"]] && a.others == String[x for x in e["others"]]
                @test same(a.series, numbers(e["series"]))
                compared += 1
            end
            header, data = read_answer(K.scene_flows_answer(f, length(r.t)))
            @test length(header["arrows"]) == length(f.arrows) && length(data) == length(f.arrows) * length(r.t)
        end
    end
    @test compared == 89
    # Too many numbers to draw: refused before any is worked out, in the application's words.
    c = fx["cases"][3]
    project = K.Project(c["model"])
    r = K.Results(project, K.build_system(project), zeros(4_000_000), Vector{Float64}[], Dict{String,Any}(), Dict{String,Float64}())
    said = try
        K.scene_flows(r; shapes=c["flows"][1]["shapes"], nuclide=K.ALL_NUCLIDES)
        ""
    catch e
        sprint(showerror, e)
    end
    @test occursin("What moves between the shapes is ", said) && occursin("4,000,000 output times", said)
end

@testset "where the inventory goes, as the application works the account out" begin
    fx = K.parse_json(read(FIXTURE, String))
    compared = 0
    for c in fx["cases"]
        project = K.Project(c["model"])
        r = K.Results(project, K.build_system(project), numbers(c["t"]), [numbers(row) for row in c["y"]], Dict{String,Any}(),
                      Dict{String,Float64}())
        for q in c["accounts"]
            want = q["expected"]
            a = K.flow_account(r; family=text(q["family"]))
            @test a.family == text(want["family"])
            @test [n for (n, _) in a.families] == [f["name"] for f in want["families"]]
            @test same([s for (_, s) in a.families], Float64[f["start"] for f in want["families"]])
            haskey(want, "unit") && @test a.unit == text(want["unit"])
            @test same(a.t, numbers(want["t"]))
            @test [(p.key, p.label, p.block) for p in a.places] == [(p["key"], p["label"], p["block"]) for p in want["places"]]
            for (p, e) in zip(a.places, want["places"])
                ok = same(p.series, numbers(e["series"]))
                ok || println("$(c["name"]): $(p.key) differs")
                @test ok
                compared += 1
            end
            @test [(l.kind, l.name, l.from, l.to) for l in a.links] == [(l["kind"], l["name"], l["from"], l["to"]) for l in want["links"]]
            for (l, e) in zip(a.links, want["links"])
                ok = same(l.cum, numbers(e["cum"]))
                ok || println("$(c["name"]): $(l.kind) $(l.name) to $(l.to) differs")
                @test ok
                compared += 1
            end
            header, data = read_answer(K.account_answer(a))
            T = length(a.t)
            @test header["family"] == want["family"] && header["times"] == T && length(header["places"]) == length(a.places) &&
                  length(header["links"]) == length(a.links)
            @test same(data, reduce(vcat, [[a.t]; [p.series for p in a.places]; [l.cum for l in a.links]]))
        end
    end
    @test compared == 101
end
