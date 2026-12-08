# A model and its run in one archive, and the run read back: every series the
# same, the recorders' histories put back, and the archives that cannot be
# read refused in words.

module DatasetTests

using Test
using Kompartment
const K = Kompartment
# Checked against the Python package's own results, to the bit: the engine in parity mode.
K.set_parity!(true)

const EXAMPLES = joinpath(@__DIR__, "..", "..", "..", "examples")

@testset "a run saved with its model" begin
    for f in ("biosphere.json", "recorders.json", "waste-packages.json")
        m = K.load(joinpath(EXAMPLES, f))
        res = run(m)
        for compress in (true, false)
            bytes = K.dataset_archive(res; compress, stamp="2026-01-01T00:00:00.000Z")
            again = K.load_results(bytes)
            @test again.t == res.t
            @test all(again[l] == res[l] || all(isnan, res[l]) for l in labels(res))
            @test again.stats["opened"] === true
        end
    end
    # Through save, and the model given back as it was.
    m = K.load(joinpath(EXAMPLES, "recorders.json"))
    res = run(m)
    mktempdir() do dir
        path = joinpath(dir, "run.zip")
        save(res, path)
        got = K.read_archive(path)
        @test got.problem === nothing && got.dataset !== nothing
        @test K.json_text(got.project; indent=2) == K.json_text(res.project.raw; indent=2)
        @test_throws ArgumentError save(res, path; blocks=["Lake"])
    end
    # Refused: another model's layout, an archive with no run, something that is no archive.
    other = K.load(joinpath(EXAMPLES, "biosphere.json"))
    @test_throws K.DatasetError K.load_results(K.dataset_archive(res); project=other)
    plain = K._ds_zip(["model.json" => Vector{UInt8}(codeunits(to_json(m)))])
    @test_throws K.DatasetError K.load_results(plain)
    @test_throws K.DatasetError K.load_results(Vector{UInt8}(codeunits("not a zip")))
end

@testset "the states' signature" begin
    # What a run worked out again over the states of another is checked by: the
    # layout's signature with the dimensions of each block and the order of the
    # indices along each list, which the layout's leaves out. The application's, to
    # the character; never written to a file.
    raw = K.parse_json(read(joinpath(EXAMPLES, "landscape.json"), String))
    signatures(r) = (s = K.build_system(K.Project(r); jacobian=false);
                     (K.state_signature(s), K.layout_signature(s; counts=false)))
    sig, layout = signatures(raw)
    @test sig == layout * "|d=Radionuclides*Object,Radionuclides*Object,Radionuclides" *
                          "|o=Radionuclides:I-129,Tc-99,Ra-226,Pb-210;Object:Lake,Mire,Forest"
    turned = K.jcopy(raw)
    reverse!(first(l for l in turned["index_lists"] if l["name"] == "Object")["indices"])
    swapped = K.jcopy(raw)
    reverse!(swapped["compartments"][1]["index_lists"])
    for m in (turned, swapped)
        s, l = signatures(m)
        @test l == layout && s != sig
    end
    # An index switched off is no index of the list.
    off = K.jcopy(raw)
    first(i for i in first(l for l in off["index_lists"] if l["name"] == "Object")["indices"]
          if i["name"] == "Mire")["enabled"] = false
    @test endswith(first(signatures(off)), "|o=Radionuclides:I-129,Tc-99,Ra-226,Pb-210;Object:Lake,Forest")
end

end # module
