# Lists of values kept in a data file beside the model (io/datalinks.jl, io/hdf5read.jl), on the
# files the application's, the Python package's and the C++ engine's tests read, with their answers
# and their words: test/fixtures/data-links.h5 (h5py's own dialect), data-links-latest.h5 (HDF5
# 1.10's, read in part and said) and data-links-v108.h5 (HDF5 1.8's version 2 filter pipelines).
# Then the refusal of a model whose lists nobody read, a model loaded from a file reading them
# beside it, and a probabilistic run with the lists written out against the same model with them
# in a data file this package's own writer wrote: the same to the bit.

module DataLinksTests

using Test
using Kompartment
const K = Kompartment
import SHA

const FIXTURES = joinpath(@__DIR__, "..", "..", "..", "test", "fixtures")
const SHA_ = "deed7f03549ccb45e0fc1671ef7dc09a344c2c2265b5f59a08ce92f08ea10a32"

list_of(values) = K.JDict("kind" => "pg", "params" => K.JDict(), "values" => values, "trmin" => nothing,
                          "trmax" => nothing, "inorder" => true, "pos" => 0)

function model_with(link; sha=SHA_, path="data-links.h5")
    return K.JDict("data_file" => K.JDict("path" => path, "sha256" => sha),
                   "parameters" => Any[K.JDict("name" => "p0", "value" => 1, "index_lists" => Any[],
                                               "pdf" => list_of(K.parse_json(link)))])
end

function read_(link)
    m = model_with(link)
    K.resolve_data_links!(m, FIXTURES)
    return Float64.(m["parameters"][1]["pdf"]["values"])
end

same(a, b) = length(a) == length(b) && all(isequal(x, y) for (x, y) in zip(a, b))

function refusal(m)
    try
        K.resolve_data_links!(m, FIXTURES)
    catch e
        e isa K.DataLinkError && return e.message
        rethrow()
    end
    return "(read)"
end

@testset "a list of values kept in a data file is read where its values would be" begin
    @test bytes2hex(SHA.sha256(read(joinpath(FIXTURES, "data-links.h5")))) == SHA_
    @test same(read_("""{"h5": "/samples/a"}"""), [1, 2, 3, 4, 5, 6, 7, 8])
    @test same(read_("""{"h5": "samples/m", "row": 2}"""), [30.5, 31.5, 32.5, 33.5, 34.5])
    @test same(read_("""{"h5": "/samples/m", "row": 1, "start": 1, "count": 3}"""), [21.5, 22.5, 23.5])
    @test same(read_("""{"h5": "/samples/f32"}"""), Float64.(Float32[0.1, 0.2, 0.3]))
    @test same(read_("""{"h5": "/samples/i32be"}"""), [-2, 7, 40000])
    @test same(read_("""{"h5": "/samples/raw", "start": 1}"""), [4, 6, 5.5])
    @test same(read_("""{"h5": "/samples/gap"}"""), [1, NaN, 3])
    @test same(read_("""{"h5": "/parameters/NF.Kd/values", "row": 1}"""), [3e-3, 4e-3])
    # What comes back is a list as the JSON reader makes one.
    m = model_with("""{"h5": "/samples/a"}""")
    K.resolve_data_links!(m, FIXTURES)
    @test m["parameters"][1]["pdf"]["values"] isa Vector{Any}

    at = "p0: its list is "
    for (link, want) in [
        ("""{"h5": "/samples/nothing"}""", at * "/samples/nothing in data-links.h5, which holds no such dataset."),
        ("""{"h5": "/samples/text"}""", at * "/samples/text in data-links.h5, which holds text, not numbers."),
        ("""{"h5": "/samples/cube"}""", at * "/samples/cube in data-links.h5, which could not be read: is 2×2×2, and this reads one or two dimensions."),
        ("""{"h5": "/samples/m"}""", at * "/samples/m in data-links.h5, which is 3×5, and the link names no row of it."),
        ("""{"h5": "/samples/m", "row": 3}""", at * "/samples/m in data-links.h5, which has 3 rows, and the link names row 3 (from 0)."),
        ("""{"h5": "/samples/a", "row": 1}""", at * "/samples/a in data-links.h5, which has one dimension, and the link names row 1 of it."),
        ("""{"h5": "/samples/a", "start": 6, "count": 3}""", at * "/samples/a in data-links.h5, which has 8 values, and the link asks for 3 from value 6 (from 0)."),
        ("""{"h5": "/samples/a", "count": 0}""", at * "/samples/a in data-links.h5, which has 8 values, and the link asks for 0 from value 0 (from 0)."),
        ("""{"h5": "/samples/a", "start": 9}""", at * "/samples/a in data-links.h5, which has 8 values, and the link asks for -1 from value 9 (from 0)."),
        ("""{"h5": "/samples/a", "start": -1}""", at * "/samples/a in data-links.h5, and its start is -1, which is not a whole number of at least 0."),
        ("""{"h5": "/samples/a", "row": 0.5}""", at * "/samples/a in data-links.h5, and its row is 0.5, which is not a whole number of at least 0."),
    ]
        @test refusal(model_with(link)) == want
    end
    @test refusal(model_with("""{"h5": "/samples/a"}"""; sha="0"^64)) ==
          "data-links.h5 is not the data file this model was saved with: its SHA-256 is $SHA_, and the model names $("0"^64)."
    unnamed = model_with("""{"h5": "/samples/a"}""")
    delete!(unnamed, "data_file")
    @test refusal(unnamed) == "p0: its list is kept in a data file (/samples/a), and the model names none (data_file)."
    @test refusal(model_with("""{"h5": "/samples/a"}"""; sha="abc", path="x.h5")) ==
          "The model's data_file gives \"abc\" as the file's SHA-256, which is 64 hexadecimal digits."
    @test startswith(refusal(model_with("""{"h5": "/samples/a"}"""; sha=nothing, path="nowhere.h5")),
                     "The model keeps lists of values in nowhere.h5, which is not there: ")

    # Where the lists are, in the order every engine walks them.
    where = K.parse_json("""{
        "parameters": [{"name": "Kd", "system": "NF", "pdf": {"kind": "pg", "values": [1]},
                        "entries": [{"index": {"R": "Cs", "S": "DSI"}, "pdf": {"kind": "pg", "values": [2]}}]}],
        "lookups": [{"name": "Q", "points": [[0, 1, {"kind": "pg", "values": [3]}], [10, 2], {"x": 20, "y": 3, "pdf": {"kind": "pg", "values": [4]}}],
                     "entries": [{"index": {"R": "I"}, "points": [[5, 1, {"kind": "pg", "values": [5]}]]}]}],
        "expressions": [{"name": "e", "equation": "1", "pdf": {"kind": "pg", "values": [6]}}]}""")
    @test join((l.where for l in K.data_link_lists(where)), " | ") == "e | NF.Kd | NF.Kd [Cs, DSI] | Q @ 0 | Q @ 20 | Q [I] @ 5"
end

@testset "HDF5 1.10's and 1.8's dialects" begin
    latest = K.H5ReadFile(read(joinpath(FIXTURES, "data-links-latest.h5")))
    plain = K.h5r_find(latest, "/plain")
    @test plain.kind == :dataset && same(plain.values, [1.5, 2.5, 3.5])
    @test K.h5r_find(latest, "/chunked").problem == "is stored with $(K.H5R_VERSION_4_CHUNKS), which this reader does not open."
    @test K.h5r_find(latest, "/dense/d3").problem == K.H5R_DENSE_LINKS
    @test refusal(model_with("""{"h5": "/dense/d3", "row": 0}"""; sha=nothing, path="data-links-latest.h5")) ==
          "p0: its list is /dense/d3 in data-links-latest.h5, which could not be read: $(K.H5R_DENSE_LINKS)"
    v108 = K.H5ReadFile(read(joinpath(FIXTURES, "data-links-v108.h5")))
    c = K.h5r_find(v108, "chunked")
    @test c.kind == :dataset && c.dims == [2, 5] && same(c.values, 1:10)
    @test same(K.h5r_find(v108, "fletcher").values, [0.25, 0.5, 0.75])
    @test K.h5r_find(v108, "nothing").kind == :missing
    @test K.h5r_find(v108, "/").kind == :missing
    @test_throws K.HDF5ReadError K.H5ReadFile(Vector{UInt8}("not an HDF5 file at all"))
end

@testset "a model whose lists are in a data file nobody read is refused" begin
    linked = K.parse_json("""{
        "name": "unread", "data_file": {"path": "run7.h5"},
        "parameters": [{"name": "k", "value": 0.05, "index_lists": [],
                        "pdf": {"kind": "pg", "params": {}, "values": {"h5": "/parameters/k/values", "row": 0}, "inorder": true, "pos": 0}}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}],
        "transfers": [{"name": "out", "from": "A", "to": null, "rate": "k"}]}""")
    err = try
        K.Project(linked)
        nothing
    catch e
        e
    end
    @test err isa K.ValidationError
    @test startswith(err.message, "1 list of values is kept in run7.h5 (k, first), which has not been read")
end

# As the application's test 'a model written with its lists in a data file runs as the one with its
# lists written out', the Python package's RunsAgree and the C++ engine's test_a_run_is_the_same.
function sampled_model(R)
    seed = 9
    next() = (seed = (seed * 16807) % 2147483647; seed / 2147483647)
    draws(centre) = Any[centre * exp(next() - 0.5) for _ in 1:R]
    m = K.parse_json("""{
        "name": "lists",
        "simulation": {"start_time": 0, "end_time": 60, "output_points": 7, "spacing": "linear", "solver": "ndf",
                       "rtol": 1e-9, "abstol": 1e-13, "time_unit": "year"},
        "index_lists": [{"name": "Paths", "indices": [{"name": "p1", "enabled": true}, {"name": "p2", "enabled": true}]}],
        "parameters": [{"name": "k", "unit": "1/year", "value": 0.05, "index_lists": []},
                       {"name": "share", "value": 0.5, "index_lists": ["Paths"],
                        "entries": [{"index": {"Paths": "p1"}, "value": 0.5}, {"index": {"Paths": "p2"}, "value": 0.25}]}],
        "lookups": [{"name": "g", "interpolation": "linear", "index_lists": [], "points": [[0, 1], [30, 1.5], [60, 2]]}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": ["Paths"]}, {"name": "B", "initial": "0", "index_lists": ["Paths"]}],
        "transfers": [{"name": "out", "from": "A", "to": "B", "rate": "k * g * share", "index_lists": ["Paths"]}]}""")
    m["simulation"]["iterations"] = R
    m["parameters"][1]["pdf"] = list_of(draws(0.05))
    m["parameters"][2]["entries"][1]["pdf"] = list_of(draws(0.5))
    m["parameters"][2]["entries"][2]["pdf"] = list_of(draws(0.25))
    push!(m["lookups"][1]["points"][1], list_of(draws(1)))
    push!(m["lookups"][1]["points"][3], list_of(draws(2)))
    return m
end

@testset "a model with its lists in a data file runs as the one with them written out" begin
    R = 12
    written = sampled_model(R)
    linked = K.jcopy(written)
    root = K.h5group()
    function rows(path, specs)
        flat = Float64[Float64(v) for s in specs for v in s["values"]]
        K.h5put(root, path, K.h5dataset(flat, K.H5F64, nothing, Any[length(specs), R]))
        for (k, s) in enumerate(specs)
            s["values"] = K.JDict("h5" => "/" * join(path, "/"), "row" => k - 1)
        end
    end
    rows(["parameters", "k", "values"], [linked["parameters"][1]["pdf"]])
    rows(["parameters", "share", "values"], [e["pdf"] for e in linked["parameters"][2]["entries"]])
    rows(["lookups", "g", "values"], [linked["lookups"][1]["points"][1][3], linked["lookups"][1]["points"][3][3]])
    bytes = K.write_hdf5(root)
    mktempdir() do dir
        write(joinpath(dir, "lists.h5"), bytes)
        linked["data_file"] = K.JDict("path" => "lists.h5", "sha256" => bytes2hex(SHA.sha256(bytes)))
        write(joinpath(dir, "lists.json"), K.json_text(linked))
        # Loaded from its file, the model reads its lists beside it; the model itself keeps the links.
        m = K.load(joinpath(dir, "lists.json"))
        @test K.is_data_link(m.raw["parameters"][1]["pdf"]["values"])
        a = K.run_probabilistic(K.Model(written), R; seed=3)
        b = K.run_probabilistic(m, R; seed=3)
        @test length(a.values) == length(b.values) > 0
        @test all(isequal(x, y) for (x, y) in zip(a.values, b.values))
        @test size(a.samples, 1) == 5
        @test isequal(a.samples, b.samples)
        # Saved elsewhere, it names the same file from there.
        mkpath(joinpath(dir, "b", "c"))
        K.save(m, joinpath(dir, "b", "c", "copy.json"))
        @test K.parse_json(read(joinpath(dir, "b", "c", "copy.json"), String))["data_file"]["path"] == "../../lists.h5"
        @test m.raw["data_file"]["path"] == "lists.h5"
        again = K.load(joinpath(dir, "b", "c", "copy.json"))
        @test isequal(K.run_probabilistic(again, R; seed=3).values, b.values)
        # An archive carrying the model and its data file, as the application saves one, opens as it is.
        mkpath(joinpath(dir, "far"))
        bundle = joinpath(dir, "far", "bundle.zip")
        K.write_model_file(bundle, linked)
        entries = K.read_zip(read(bundle))
        name = first(K.zip_names(entries))
        model_bytes = Vector{UInt8}(K.zip_read(entries, name))
        write(bundle, K._ds_zip([name => model_bytes, "lists.h5" => bytes]))
        packed = K.load(bundle)
        @test isequal(K.run_probabilistic(packed, R; seed=3).values, b.values)
    end
end

# As the Python package's LinkedByHand: lists linked by hand -- set_distribution! and set_point_distribution! with a
# link for `values` -- to the rows of a file of one's own that the model names by its path alone.
@testset "a list linked by hand runs as the list written out" begin
    R = 12
    written = sampled_model(R)
    root = K.h5group()
    put(path, specs) = K.h5put(root, path, K.h5dataset(Float64[Float64(v) for s in specs for v in s["values"]],
                                                       K.H5F64, nothing, Any[length(specs), R]))
    put(["parameters", "k", "values"], [written["parameters"][1]["pdf"]])
    put(["parameters", "share", "values"], [e["pdf"] for e in written["parameters"][2]["entries"]])
    put(["lookups", "g", "values"], [written["lookups"][1]["points"][1][3], written["lookups"][1]["points"][3][3]])
    bytes = K.write_hdf5(root)
    link(path, row) = Dict("h5" => path, "row" => row)
    mktempdir() do dir
        write(joinpath(dir, "lists.h5"), bytes)
        m = K.Model(K.jcopy(written))
        m.raw["data_file"] = K.JDict("path" => "lists.h5")
        K.set_distribution!(m["k"], "pg"; values=link("/parameters/k/values", 0))
        K.set_distribution!(m["share"], "pg"; at="p1", values=link("/parameters/share/values", 0))
        K.set_distribution!(m["share"], "pg"; at="p2", values=link("/parameters/share/values", 1.0))
        K.set_point_distribution!(m["g"], 1, "pg"; values=link("/lookups/g/values", 0))
        m["g"].points[3][3] = K.distributions.value_list(link("/lookups/g/values", 1))
        # Its keys in the writers' order, whatever order the Dict holds them in, and whole numbers as Ints.
        @test collect(m.raw["parameters"][1]["pdf"]["values"]) == ["h5" => "/parameters/k/values", "row" => 0]
        @test m.raw["parameters"][2]["entries"][2]["pdf"]["values"]["row"] === 1
        @test K.distributions.describe(m.raw["parameters"][1]["pdf"]) ==
              "list of values in the data file (/parameters/k/values, row 0)"
        # Saved and opened again, as a model linked by hand is used.
        K.save(m, joinpath(dir, "byhand.json"))
        again = K.load(joinpath(dir, "byhand.json"))
        @test K.is_data_link(again.raw["lookups"][1]["points"][3][3]["values"])
        a = K.run_probabilistic(K.Model(written), R; seed=3)
        b = K.run_probabilistic(again, R; seed=3)
        @test length(a.values) == length(b.values) > 0
        @test all(isequal(x, y) for (x, y) in zip(a.values, b.values))
        @test isequal(a.samples, b.samples)
        # A link no engine could read is refused as it is given, in the Python package's words.
        said(values) = try
            K.set_distribution!(m["k"], "pg"; values=values)
            nothing
        catch e
            e isa K.DistributionError ? e.message : rethrow()
        end
        @test said(Dict("h5" => "/x", "rows" => 1)) ==
              "A list in the data file is linked by h5, row, start and count; 'rows' is none of them."
        @test said(Dict("h5" => "/x", "row" => -1)) == "A list's row in the data file is a whole number of at least 0, not -1."
        @test said(Dict("h5" => "/x", "count" => 0)) == "A list's count in the data file is a whole number of at least 1, not 0."
        @test collect(m.raw["parameters"][1]["pdf"]["values"]) == ["h5" => "/parameters/k/values", "row" => 0]
    end
end

# As the application's test 'a table read whole per realisation runs as the same table with a list on every
# point, and is no input', and the Python package's TablesReadWholePerRealisation.
function curves_model(table; R=12)
    m = K.parse_json("""{
        "name": "curves",
        "simulation": {"start_time": 0, "end_time": 60, "output_points": 7, "spacing": "linear", "solver": "ndf",
                       "rtol": 1e-9, "abstol": 1e-13, "time_unit": "year"},
        "parameters": [{"name": "k", "unit": "1/year", "value": 0.05, "index_lists": [],
                        "pdf": {"kind": "unif", "params": {"min": 0.03, "max": 0.07}, "values": null, "trmin": null,
                                "trmax": null, "inorder": true, "pos": 0}}],
        "lookups": [{"name": "g", "interpolation": "linear", "index_lists": []}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}, {"name": "B", "initial": "0", "index_lists": []}],
        "transfers": [{"name": "out", "from": "A", "to": "B", "rate": "k * g", "index_lists": []}]}""")
    m["simulation"]["iterations"] = R
    merge!(m["lookups"][1], K.jcopy(table))
    return m
end

@testset "a table read whole per realisation runs as a list on every point, and is no input" begin
    C, R = 5, 12
    seed = 4
    next() = (seed = (seed * 16807) % 2147483647; seed / 2147483647)
    at0 = [0.5 + next() for _ in 1:C]
    at60 = [1.5 + next() for _ in 1:C]
    rows = Any[Any[at0[r], 1.5, at60[r]] for r in 1:C]
    pts() = Any[Any[0, 1], Any[30, 1.5], Any[60, 2]]
    listed(values) = merge(list_of(Any[values...]), K.JDict("pos" => 2))
    per_point = curves_model(K.JDict("points" => Any[Any[0, 1, listed(at0)], Any[30, 1.5], Any[60, 2, listed(at60)]]); R)
    curves = curves_model(K.JDict("points" => pts(), "realisations" => K.JDict("values" => rows, "pos" => 2)); R)
    a = K.run_probabilistic(K.Model(per_point), R; seed=3)
    b = K.run_probabilistic(K.Model(curves), R; seed=3)
    A = Dict(zip(K.labels(a), a.values))
    @test !isempty(b.values) && all(haskey(A, l) for l in K.labels(b))
    @test all(isequal(v, A[l]) for (l, v) in zip(K.labels(b), b.values))
    # The table is no input: k is drawn as before, the points have no series.
    @test (length(a.inputs), length(b.inputs), length(b.plan)) == (3, 1, 1)
    @test K.json_text(b.stats["tables"]; indent=0) == "[{\"name\":\"g\",\"rows\":5,\"pos\":2}]"
    @test !haskey(a.stats, "tables")
    @test "  table g: a curve per realisation, from curve 3 of 5, back to the first after the last" in
          K.probabilistic_log_lines(b)
    project = K.Project(K.jcopy(curves))
    @test !any(o -> startswith(o["label"], "g ["), K.outputs_of(K.build_system(project), project))

    # A model whose only uncertainty is its curves runs; a tornado holds them, and has nothing to swing.
    only = K.jcopy(curves)
    delete!(only["parameters"][1], "pdf")
    @test !isempty(K.run_probabilistic(K.Model(only), 4; seed=1).values)
    said = try
        K.run_probabilistic(K.Model(only); tornado=(low=0.05, high=0.95))
        nothing
    catch e
        sprint(showerror, e)
    end
    @test said !== nothing && occursin("its tables read whole per realisation vary in a probabilistic run", said)
    ta = K.run_probabilistic(K.Model(curves); tornado=(low=0.05, high=0.95))
    tb = K.run_probabilistic(K.Model(curves_model(K.JDict("points" => pts()); R)); tornado=(low=0.05, high=0.95))
    @test K.labels(ta) == K.labels(tb) && isequal(ta.values, tb.values)
    # A partial run varies a table by its name, and holds one it does not name at its own curve.
    plain = K.Model(curves_model(K.JDict("points" => pts()); R))
    held = K.run_probabilistic(K.Model(curves), R; seed=3, varied=["k"])
    @test isequal(held.values, K.run_probabilistic(plain, R; seed=3, varied=["k"]).values)
    @test !haskey(held.stats, "tables")
    @test isequal(K.run_probabilistic(K.Model(curves), R; seed=3, varied=["k", "g"]).values, b.values)

    # What a builder refuses, naming the table.
    function refused(table)
        try
            K.build_system(K.Project(curves_model(table)))
        catch e
            return e isa K.BuildError ? e.message : "not a BuildError: $(sprint(showerror, e))"
        end
        return nothing
    end
    cases = [
        (K.JDict("points" => pts(), "realisations" => K.JDict("values" => Any[Any[1, 2]])),
         "g: realisation 1 has 2 values, and the table 3 points."),
        (K.JDict("points" => pts(), "realisations" => K.JDict("values" => Any[Any[1, "x", 2]])),
         "g: realisation 1 has \"x\" at its point 2, which is not a number."),
        (K.JDict("points" => pts(), "realisations" => K.JDict("values" => Any[])), "g: its realisations hold no curve."),
        (K.JDict("points" => Any[Any[0, 1, list_of(Any[1, 2])], Any[30, 1.5], Any[60, 2]],
                 "realisations" => K.JDict("values" => Any[Any[1, 2, 3]])),
         "g: a table read whole per realisation has no spread on its own points, and its point at 0 has one."),
        (K.JDict("points" => pts(), "realisations" => K.JDict("values" => Any[Any[1, 2, 3]], "pos" => -1)),
         "g: its realisations start at -1, which is not a whole number of at least 0."),
    ]
    for (table, want) in cases
        @test refused(table) == want
    end
    # Beside the points they vary, or not at all.
    apart = curves_model(K.JDict("points" => pts(), "realisations" => K.JDict("values" => Any[Any[1, 2, 3]])))
    apart["index_lists"] = Any[K.JDict("name" => "X", "indices" => Any[K.JDict("name" => "a", "enabled" => true)])]
    apart["lookups"][1]["index_lists"] = Any["X"]
    apart["lookups"][1]["entries"] = Any[K.JDict("index" => K.JDict("X" => "a"),
                                                 "points" => Any[Any[0, 5], Any[30, 6], Any[60, 7]])]
    for c in apart["compartments"]
        c["index_lists"] = Any["X"]
    end
    apart["transfers"][1]["index_lists"] = Any["X"]
    why = try
        K.build_system(K.Project(apart))
        nothing
    catch e
        e.message
    end
    @test why == "g: its realisations are not beside the points they vary, at X=a."

    # In a data file: a matrix, a curve per row or per column, some of them.
    root = K.h5group()
    K.h5put(root, ["byRow"], K.h5dataset(Float64[v for r in rows for v in r], K.H5F64, nothing, Any[C, 3]))
    K.h5put(root, ["byColumn"], K.h5dataset(Float64[r[j] for j in 1:3 for r in rows], K.H5F64, nothing, Any[3, C]))
    bytes = K.write_hdf5(root)
    mktempdir() do dir
        write(joinpath(dir, "curves.h5"), bytes)
        function linked(link)
            m = K.jcopy(curves)
            m["data_file"] = K.JDict("path" => "curves.h5")
            m["lookups"][1]["realisations"]["values"] = K.parse_json(link)
            return m
        end
        @test [l.where for l in K.data_link_lists(linked("""{"h5": "/byRow", "realisation": "row"}"""))] == ["g"]
        for link in ("""{"h5": "/byRow", "realisation": "row"}""", """{"h5": "/byColumn", "realisation": "column"}""")
            m = linked(link)
            @test K.resolve_data_links!(m, dir) == 1
            @test isequal(m["lookups"][1]["realisations"]["values"], rows)
        end
        part = linked("""{"h5": "/byColumn", "realisation": "column", "start": 1, "count": 2}""")
        K.resolve_data_links!(part, dir)
        @test isequal(part["lookups"][1]["realisations"]["values"], rows[2:3])
        # Linked, the model runs as with the curves written out.
        m = linked("""{"h5": "/byRow", "realisation": "row"}""")
        write(joinpath(dir, "curves.json"), K.json_text(m))
        @test isequal(K.run_probabilistic(K.load(joinpath(dir, "curves.json")), R; seed=3).values, b.values)
        function wrong(link)
            try
                K.resolve_data_links!(linked(link), dir)
            catch e
                return e.message
            end
            return nothing
        end
        @test wrong("""{"h5": "/byRow"}""") == "g: its realisations are /byRow in curves.h5, and the link says neither " *
              "\"realisation\": \"row\" nor \"column\": which of its 5×3 the realisations are."
        @test wrong("""{"h5": "/byRow", "realisation": "row", "count": 9}""") == "g: its realisations are /byRow in " *
              "curves.h5, which holds 5 realisations, and the link asks for 9 from realisation 0 (from 0)."
        @test wrong("""{"h5": "/nothing", "realisation": "row"}""") ==
              "g: its realisations are /nothing in curves.h5, which holds no such dataset."
        unnamed = linked("""{"h5": "/byRow", "realisation": "row"}""")
        delete!(unnamed, "data_file")
        @test (try K.resolve_data_links!(unnamed, dir); nothing catch e; e.message end) ==
              "g: its realisations are kept in a data file (/byRow), and the model names none (data_file)."
    end
end

end # module
