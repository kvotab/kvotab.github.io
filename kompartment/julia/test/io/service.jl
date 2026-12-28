# The engine behind the application's local server (src/service.jl), and the
# archive a probabilistic run goes back to the page in (src/io/sample.jl): the
# layout the page reads, and the service's protocol, a line of JSON at a time.

using Test
using Kompartment
const K = Kompartment

const EXAMPLES = joinpath(@__DIR__, "..", "..", "..", "examples")

@testset "a probabilistic run as the archive holds it" begin
    prob = run_probabilistic(K.load(joinpath(EXAMPLES, "biosphere.json")), 9; seed=11, threads=1)
    entries = Dict(K.sample_entries(prob; stamp="then"))
    meta = K.parse_json(String(copy(entries["results/sample/meta.json"])))
    n, times = prob.iterations, length(prob.t)
    @test (meta["format"], meta["kind"], meta["iterations"], meta["times"]) == (1, "kompartment-sample", n, times)
    @test meta["kept"] == length(prob.values)
    series = reinterpret(Float64, entries["results/sample/series.f64"])
    @test length(series) == length(prob.values) * n * times
    # Realisation after realisation, each one's times together.
    @test series[1:times] == prob.values[1][1, :]
    @test series[times+1:2times] == prob.values[1][2, :]
    draws = reinterpret(Float64, entries["results/sample/draws.f64"])
    @test draws[1:n] == prob.samples[1, :]
    kept = length(prob.outputs)
    @test meta["flat"] == vcat(zeros(Int, kept), ones(Int, length(prob.inputs)))
    # The column of draws a varied parameter came from, counted from 0 as the page counts.
    @test meta["drawnFrom"][1:kept] == fill(-1, kept)
    @test meta["drawnFrom"][kept+1:end] == [Int(i["k"]) - 1 for i in prob.inputs]
    @test entries["results/sample/ran.u8"] == prob.ran
    archive = K._ds_unzip(K.sample_archive(prob))
    @test haskey(archive, "results/sample/meta.json")
    @test any(k -> endswith(k, ".json") && !startswith(k, "results/"), keys(archive))
end

@testset "the service: jobs in, and what became of each out" begin
    four = read(joinpath(EXAMPLES, "four-compartment.json"), String)
    bio = read(joinpath(EXAMPLES, "biosphere.json"), String)
    dir = mktempdir()
    job(id, kind, model; options...) = K.json_text(Dict("op" => "job", "id" => id, "kind" => kind, "model" => model,
                                                        "options" => Dict(string(k) => v for (k, v) in options),
                                                        "out" => joinpath(dir, "$id.zip")); indent=0)
    lines = [
        # Stopped before it was started: it says so, and is not run.
        K.json_text(Dict("op" => "cancel", "id" => "c1"); indent=0),
        job("r1", "run", four),
        job("p1", "probabilistic", bio; iterations=6, seed=4),
        job("c1", "run", four),
        job("x1", "draw", four),
    ]
    out = IOBuffer()
    K.serve_stdio(; input=IOBuffer(join(lines, "\n") * "\n"), output=out)
    events = [K.parse_json(l) for l in split(String(take!(out)), '\n') if !isempty(l)]
    @test events[1]["event"] == "ready" && events[1]["engine"] == "julia"
    # The readings it answers, which serve.py asks of it and of no engine that does not say so.
    @test events[1]["readings"] == Any["holdings", "scene-flows", "profile", "account"]
    ends = Dict(e["id"] => e["event"] for e in events if get(e, "event", "") in ("done", "error", "cancelled"))
    @test ends == Dict("r1" => "done", "p1" => "done", "c1" => "cancelled", "x1" => "error")
    @test haskey(K._ds_unzip(read(joinpath(dir, "r1.zip"))), "results/meta.json")
    @test haskey(K._ds_unzip(read(joinpath(dir, "p1.zip"))), "results/sample/series.f64")
    @test !isfile(joinpath(dir, "c1.zip"))
    problem = only(e for e in events if get(e, "id", "") == "x1" && e["event"] == "error")
    # The message without its type in front: the page shows the name beside it.
    @test problem["name"] == "ArgumentError" && startswith(problem["message"], "'draw' is not a kind of job")
    # A sample says how many of its realisations are in, and how far along the ones being solved are
    # between them, in realisations: the page's bar moves while one is solved.
    said = [e for e in events if get(e, "id", "") == "p1" && e["event"] == "progress"]
    @test any(e -> haskey(e, "part") && 0 <= e["part"] <= Threads.nthreads() && e["total"] == 6, said)
end

@testset "a solver that is not here is the page's to solve with, said before anything runs" begin
    model = K.parse_json(read(joinpath(EXAMPLES, "biosphere.json"), String))
    dir = mktempdir()
    options = Dict("run" => Dict(), "probabilistic" => Dict("iterations" => 4), "replay" => Dict("index" => 1, "iterations" => 4),
                   "calibrate" => Dict("targets" => [Dict("output" => "Dose", "when" => "peak", "value" => 1e-6)],
                                       "variables" => [Dict("key" => "geoTransit", "lower" => 100, "upper" => 1000)]))
    job(id, kind, solver) = begin
        model["simulation"]["solver"] = solver
        K.json_text(Dict("op" => "job", "id" => id, "kind" => kind, "model" => K.json_text(model; indent=0), "options" => options[kind],
                         "out" => joinpath(dir, "$id.zip")); indent=0)
    end
    asked = [("$kind $solver", kind, solver) for kind in ("run", "probabilistic", "replay", "calibrate") for solver in ("auto", "scipy_bdf")]
    out = IOBuffer()
    K.serve_stdio(; input=IOBuffer(join([job(a...) for a in asked], "\n") * "\n"), output=out)
    events = [K.parse_json(l) for l in split(String(take!(out)), '\n') if !isempty(l)]
    for (id, kind, solver) in asked
        its = [e for e in events if get(e, "id", "") == id]
        # `auto` is here where the tests' Julia has loaded DifferentialEquations.jl.
        haskey(K.SOLVERS, solver) && continue
        @test (id, last(its)["event"], get(last(its), "name", nothing)) == (id, "error", "NotOnThisEngine")
        @test startswith(last(its)["message"], "'$solver' is not one of the Julia engine's solvers. Run it with one of its own: ")
        @test !any(e -> e["event"] in ("stage", "progress"), its)
    end
    @test isempty(readdir(dir))
end

@testset "a kept run: sent without its states, asked about, let go of" begin
    four = read(joinpath(EXAMPLES, "four-compartment.json"), String)
    made = K.run(K.from_json(four))
    labels = [String(o["label"]) for o in K.outputs(made)]
    dir = mktempdir()
    inp = Pipe()
    Base.link_pipe!(inp; reader_supports_async=true, writer_supports_async=true)
    outp = Pipe()
    Base.link_pipe!(outp; reader_supports_async=true, writer_supports_async=true)
    server = @async K.serve_stdio(; input=inp.out, output=outp.in)
    ask(d) = (println(inp.in, K.json_text(d; indent=0)); flush(inp.in))
    # What is said under `id`, once it is done or refused.
    ended(id) = while true
        e = K.parse_json(readline(outp.out))
        get(e, "id", "") == id && get(e, "event", "") in ("done", "error") && return e
    end
    ask(Dict("op" => "job", "id" => "r1", "kind" => "run", "model" => four, "options" => Dict("keep" => true),
             "out" => joinpath(dir, "r1.zip")))
    @test ended("r1")["event"] == "done"
    light = K._ds_unzip(read(joinpath(dir, "r1.zip")))
    meta = K.parse_json(String(copy(light["results/meta.json"])))
    @test !haskey(light, "results/y.f64") && meta["onEngine"] === true && haskey(meta, "massBalance")
    # What the page reads of the run besides its series, so that it need not build the model.
    @test [o["label"] for o in meta["page"]["outputs"]] == labels
    @test meta["page"]["stateCount"] == length(made.y[1]) && haskey(meta["page"], "jacobian")
    # Every series, by label, as a run here works them out.
    ask(Dict("op" => "series", "id" => "q1", "run" => "r1", "labels" => labels, "out" => joinpath(dir, "q1.f64")))
    @test ended("q1")["event"] == "done"
    @test reinterpret(Float64, read(joinpath(dir, "q1.f64"))) == reduce(vcat, K.series_many(made, labels))
    ask(Dict("op" => "series", "id" => "q2", "run" => "r1", "labels" => ["Nowhere"], "out" => joinpath(dir, "q2")))
    @test occursin("no series called 'Nowhere'", ended("q2")["message"])
    # What the diagram and a scene's arrows read of the run, worked out where it is held: the answers
    # this package gives of the same run, as they are sent.
    ask(Dict("op" => "holdings", "id" => "qh", "run" => "r1", "family" => nothing, "out" => joinpath(dir, "qh.bin")))
    @test ended("qh")["event"] == "done"
    @test read(joinpath(dir, "qh.bin")) == K.holdings_answer(K.held_and_carried(made), length(made.t))
    shapes = Any[Dict("id" => c["name"], "series" => Any[Dict("block" => c["name"])]) for c in K.parse_json(four)["compartments"]]
    ask(Dict("op" => "scene-flows", "id" => "qf", "run" => "r1", "shapes" => shapes, "nuclide" => K.ALL_NUCLIDES,
             "out" => joinpath(dir, "qf.bin")))
    @test ended("qf")["event"] == "done"
    @test read(joinpath(dir, "qf.bin")) == K.scene_flows_answer(K.scene_flows(made; shapes, nuclide=K.ALL_NUCLIDES), length(made.t))
    # Where it goes, worked out where the run is held: this package's account of the same run, as it is sent.
    ask(Dict("op" => "account", "id" => "qa", "run" => "r1", "family" => nothing, "out" => joinpath(dir, "qa.bin")))
    @test ended("qa")["event"] == "done"
    @test read(joinpath(dir, "qa.bin")) == K.account_answer(K.flow_account(made))
    # A chain read by place: a name that is no chain of the run is refused, in the application's words.
    ask(Dict("op" => "profile", "id" => "qp", "run" => "r1", "chain" => "A", "nuclide" => nothing, "out" => joinpath(dir, "qp.bin")))
    qp = ended("qp")
    @test (qp["event"], qp["name"], qp["message"]) == ("error", "ProfileError", "'A' is no far-field path and no transport of this run.")
    # The whole run, states and all.
    ask(Dict("op" => "archive", "id" => "q3", "run" => "r1", "out" => joinpath(dir, "q3.zip")))
    @test ended("q3")["event"] == "done"
    @test haskey(K._ds_unzip(read(joinpath(dir, "q3.zip"))), "results/y.f64")
    # Checked where it is held: solved again more carefully here and set against
    # itself, the report as JSON -- as `check_run` makes it of the same run.
    ask(Dict("op" => "job", "id" => "c1", "kind" => "check-run", "model" => nothing, "options" => Dict("run" => "r1"),
             "out" => joinpath(dir, "c1.json")))
    @test ended("c1")["event"] == "done"
    report = K.parse_json(read(joinpath(dir, "c1.json"), String))
    mine = K.check_run(made, p -> K.run_project(p))
    @test (report["verdict"], report["states"], report["times"], report["sameTimes"]) ==
          (mine["verdict"], mine["states"], mine["times"], mine["sameTimes"])
    @test [m["label"] for m in report["moved"]] == [m["label"] for m in mine["moved"]]
    @test report["worst"] == mine["worst"] && report["careful"]["steps"] == mine["careful"]["steps"]
    @test report["careful"]["rtol"] == 1e-8 && report["run"]["rtol"] == 1e-6
    # An edit that moves no state, worked out here over the states held: the run held
    # again under the new job, its series the edit's, the one it replaced kept until
    # the server lets it go. One that moves the states, refused.
    edited = K.parse_json(four)
    out_expr = first(e for e in edited["expressions"] if e["name"] == "Outflow")
    ekey = haskey(out_expr, "equation") ? "equation" : "value"
    out_expr[ekey] = "(" * out_expr[ekey] * ")*2"
    ask(Dict("op" => "job", "id" => "e1", "kind" => "re-evaluate", "model" => K.json_text(edited; indent=0),
             "options" => Dict("keep" => true, "run" => "r1"), "out" => joinpath(dir, "e1.zip")))
    @test ended("e1")["event"] == "done"
    @test !haskey(K._ds_unzip(read(joinpath(dir, "e1.zip"))), "results/y.f64")
    ask(Dict("op" => "series", "id" => "q7", "run" => "e1", "labels" => ["Outflow [Fo-42]"], "out" => joinpath(dir, "q7.f64")))
    @test ended("q7")["event"] == "done"
    @test reinterpret(Float64, read(joinpath(dir, "q7.f64"))) == 2 .* K.series_many(made, ["Outflow [Fo-42]"])[1]
    # An expression and a parameter added: one slot more of each, the states still the
    # states -- worked out over them too.
    added = K.jcopy(edited)
    push!(added["expressions"], K.JDict("name" => "Half", "equation" => "0.5*Outflow", "unit" => "Bq/year"))
    push!(added["parameters"], K.JDict("name" => "spare", "value" => 5, "unit" => ""))
    ask(Dict("op" => "job", "id" => "e3", "kind" => "re-evaluate", "model" => K.json_text(added; indent=0),
             "options" => Dict("keep" => true, "run" => "r1"), "out" => joinpath(dir, "e3.zip")))
    @test ended("e3")["event"] == "done"
    ask(Dict("op" => "series", "id" => "q8", "run" => "e3", "labels" => ["Half [Fo-42]"], "out" => joinpath(dir, "q8.f64")))
    @test ended("q8")["event"] == "done"
    @test reinterpret(Float64, read(joinpath(dir, "q8.f64"))) == 0.5 .* (2 .* K.series_many(made, ["Outflow [Fo-42]"])[1])
    moved = K.jcopy(edited)
    push!(moved["compartments"], K.JDict("name" => "C5", "initial" => "0", "unit" => "Bq", "index_lists" => Any["Radionuclides"]))
    ask(Dict("op" => "job", "id" => "e2", "kind" => "re-evaluate", "model" => K.json_text(moved; indent=0),
             "options" => Dict("keep" => true, "run" => "r1"), "out" => joinpath(dir, "e2.zip")))
    e2 = ended("e2")
    @test (e2["event"], e2["name"], e2["message"]) == ("error", "NotReused", "the states moved")
    # So does a list put in another order, or a block given its dimensions the other
    # way round: the same states by name, place and width, each one for another
    # index. The run is held still, and the model as it was is worked out over it.
    land = read(joinpath(EXAMPLES, "landscape.json"), String)
    ask(Dict("op" => "job", "id" => "l1", "kind" => "run", "model" => land, "options" => Dict("keep" => true),
             "out" => joinpath(dir, "l1.zip")))
    @test ended("l1")["event"] == "done"
    turned = K.parse_json(land)
    reverse!(first(l for l in turned["index_lists"] if l["name"] == "Object")["indices"])
    swapped = K.parse_json(land)
    reverse!(swapped["compartments"][1]["index_lists"])
    for (id, m) in (("l2", turned), ("l3", swapped))
        ask(Dict("op" => "job", "id" => id, "kind" => "re-evaluate", "model" => K.json_text(m; indent=0),
                 "options" => Dict("keep" => true, "run" => "l1"), "out" => joinpath(dir, id * ".zip")))
        e = ended(id)
        @test (e["event"], get(e, "name", nothing), get(e, "message", nothing)) == ("error", "NotReused", "the states moved")
    end
    ask(Dict("op" => "job", "id" => "l4", "kind" => "re-evaluate", "model" => land,
             "options" => Dict("keep" => true, "run" => "l1"), "out" => joinpath(dir, "l4.zip")))
    @test ended("l4")["event"] == "done"
    # Let go of, and then said to be gone -- to a check too.
    ask(Dict("op" => "forget", "id" => "q4", "run" => "r1"))
    @test ended("q4")["event"] == "done"
    ask(Dict("op" => "series", "id" => "q5", "run" => "r1", "labels" => labels, "out" => joinpath(dir, "q5.f64")))
    @test occursin("no longer holds that run", ended("q5")["message"])
    ask(Dict("op" => "job", "id" => "c2", "kind" => "check-run", "model" => nothing, "options" => Dict("run" => "r1"),
             "out" => joinpath(dir, "c2.json")))
    @test occursin("no longer holds that run", ended("c2")["message"])
    close(inp.in)
    wait(server)
end

@testset "a kept run's outputs a block at a time, as the application writes them" begin
    # test/fixtures/byblock.json, written by the application's test/byblock-fixtures.mjs: each model's outputs a
    # block at a time, as the page reads them back -- the same lists, in the same order, sent from here.
    cases = K.parse_json(read(joinpath(@__DIR__, "..", "..", "..", "test", "fixtures", "byblock.json"), String))["cases"]
    dir = mktempdir()
    job(id, model; options...) = K.json_text(Dict("op" => "job", "id" => id, "kind" => "run", "model" => K.json_text(model; indent=0),
                                                  "options" => Dict(string(k) => v for (k, v) in options),
                                                  "out" => joinpath(dir, "$id.zip")); indent=0)
    lines = [job("c$i", c["model"]; keep=true, outputs="by block") for (i, c) in enumerate(cases)]
    # Not asked so -- a page from before this -- the list whole.
    push!(lines, job("w", cases[1]["model"]; keep=true))
    out = IOBuffer()
    K.serve_stdio(; input=IOBuffer(join(lines, "\n") * "\n"), output=out)
    events = [K.parse_json(l) for l in split(String(take!(out)), '\n') if !isempty(l)]
    ends = Dict(e["id"] => e["event"] for e in events if get(e, "event", "") in ("done", "error"))
    page(id) = K.parse_json(String(copy(K._ds_unzip(read(joinpath(dir, "$id.zip")))["results/meta.json"])))["page"]
    for (i, c) in enumerate(cases)
        @test get(ends, "c$i", nothing) == "done"
        got = page("c$i")
        @test !haskey(got, "outputs")
        @test got["byBlock"] == c["byBlock"]
    end
    whole = page("w")
    @test !haskey(whole, "byBlock") && length(whole["outputs"]) == cases[1]["byBlock"]["count"]
end

@testset "a kept sample: sent without its series, asked about, let go of" begin
    bio = read(joinpath(EXAMPLES, "biosphere.json"), String)
    prob = run_probabilistic(K.from_json(bio), 10; seed=4, threads=1)
    n, times = prob.iterations, length(prob.t)
    count = length(prob.outputs) + length(prob.inputs)
    kept, varied = length(prob.outputs), length(prob.inputs)
    dir = mktempdir()
    inp = Pipe()
    Base.link_pipe!(inp; reader_supports_async=true, writer_supports_async=true)
    outp = Pipe()
    Base.link_pipe!(outp; reader_supports_async=true, writer_supports_async=true)
    server = @async K.serve_stdio(; input=inp.out, output=outp.in)
    ask(d) = (println(inp.in, K.json_text(d; indent=0)); flush(inp.in))
    ended(id) = while true
        e = K.parse_json(readline(outp.out))
        get(e, "id", "") == id && get(e, "event", "") in ("done", "error") && return e
    end
    doubles(name) = reinterpret(Float64, read(joinpath(dir, name)))
    ask(Dict("op" => "job", "id" => "p1", "kind" => "probabilistic", "model" => bio,
             "options" => Dict("iterations" => 10, "seed" => 4, "keep" => true, "workers" => 1),
             "out" => joinpath(dir, "p1.zip")))
    @test ended("p1")["event"] == "done"
    light = K._ds_unzip(read(joinpath(dir, "p1.zip")))
    meta = K.parse_json(String(copy(light["results/sample/meta.json"])))
    @test meta["onEngine"] === true && !any(k -> occursin("series.", k), keys(light))
    @test haskey(light, "results/sample/draws.f64") && haskey(light, "results/sample/ran.u8")
    @test (meta["iterations"], meta["times"], length(meta["outputs"])) == (n, times, count)
    # Per series: a run per percentile, the mean, the deviation and its count,
    # and the median's two intervals -- Python's layout.
    laid_out(bs) = reduce(vcat, [vcat(b["q"]..., b["mean"], b["sd"].sd, Float64.(b["sd"].n), b["med"]["errLo"],
                                      b["med"]["errHi"], b["med"]["bodyLo"], b["med"]["bodyHi"]) for b in bs])
    same(a, b) = length(a) == length(b) && reinterpret(UInt64, collect(a)) == reinterpret(UInt64, collect(b))
    mask = [1, 1, 0, 1, 0, 1, 1, 1, 0, 1]
    ask(Dict("op" => "bands", "id" => "q1", "run" => "p1", "percentiles" => [0.05, 0.5, 0.95], "mask" => nothing,
             "out" => joinpath(dir, "q1")))
    @test ended("q1")["event"] == "done"
    @test same(doubles("q1"), laid_out(K.bands(prob; percentiles=[0.05, 0.5, 0.95])))
    ask(Dict("op" => "bands", "id" => "q2", "run" => "p1", "percentiles" => [0.25, 0.75], "mask" => mask,
             "out" => joinpath(dir, "q2")))
    @test ended("q2")["event"] == "done"
    @test same(doubles("q2"), laid_out(K.bands(prob; percentiles=[0.25, 0.5, 0.75], mask)))
    @test length(doubles("q2")) == 10 * (kept * times + varied)
    # Series numbered from 0 as the meta lists them: the kept ones, then each varied parameter.
    ask(Dict("op" => "realisations", "id" => "q3", "run" => "p1", "series" => [1, kept], "out" => joinpath(dir, "q3")))
    @test ended("q3")["event"] == "done"
    got = doubles("q3")
    @test same(got[1:n*times], vec(permutedims(Float64.(prob.values[2]))))
    @test same(got[n*times+1:end], vec(K._an_matrix(prob, kept + 1)))
    ask(Dict("op" => "column", "id" => "q4", "run" => "p1", "series" => [0, kept], "at" => 7, "out" => joinpath(dir, "q4")))
    @test ended("q4")["event"] == "done"
    @test same(doubles("q4"), vcat(Float64.(prob.values[1][:, 8]), K._an_matrix(prob, kept + 1)[:, 1]))
    ask(Dict("op" => "realisation", "id" => "q5", "run" => "p1", "series" => [2, kept + 1], "index" => 3,
             "out" => joinpath(dir, "q5")))
    @test ended("q5")["event"] == "done"
    @test same(doubles("q5"), vcat(Float64.(prob.values[3][4, :]), K._an_matrix(prob, kept + 2)[4, :]))
    # Asked wrongly, or what a run is asked: said so.
    ask(Dict("op" => "column", "id" => "q6", "run" => "p1", "series" => [count], "at" => 0, "out" => joinpath(dir, "q6")))
    @test occursin("no series $count", ended("q6")["message"])
    ask(Dict("op" => "bands", "id" => "q7", "run" => "p1", "percentiles" => [0.5], "mask" => [1, 0], "out" => joinpath(dir, "q7")))
    @test occursin("2 entries for 10 realisations", ended("q7")["message"])
    ask(Dict("op" => "series", "id" => "q8", "run" => "p1", "labels" => ["A"], "out" => joinpath(dir, "q8")))
    @test occursin("'series' is not something", ended("q8")["message"])
    # The whole sample, series and all.
    ask(Dict("op" => "archive", "id" => "q9", "run" => "p1", "out" => joinpath(dir, "q9.zip")))
    @test ended("q9")["event"] == "done"
    @test haskey(K._ds_unzip(read(joinpath(dir, "q9.zip"))), "results/sample/series.f64")
    # Let go of, and then said to be gone.
    ask(Dict("op" => "forget", "id" => "q10", "run" => "p1"))
    @test ended("q10")["event"] == "done"
    ask(Dict("op" => "column", "id" => "q11", "run" => "p1", "series" => [0], "at" => 0, "out" => joinpath(dir, "q11")))
    @test occursin("no longer holds that run", ended("q11")["message"])
    # The page's limits for a sample the engine holds: taken for a kept sample, and
    # not for one that goes back whole, which a tab must hold.
    size = 10 * kept * times * 8
    precision(name) = K.parse_json(String(copy(K._ds_unzip(read(joinpath(dir, name)))["results/sample/meta.json"])))["precision"]
    # One at a time: `ended` passes over what is said of any other job.
    limited(id, keep, most) = (ask(Dict("op" => "job", "id" => id, "kind" => "probabilistic", "model" => bio,
                                        "out" => joinpath(dir, "$id.zip"),
                                        "options" => Dict("iterations" => 10, "seed" => 4, "keep" => keep,
                                                          "workers" => 1, "most" => most, "asked" => size)));
                               ended(id))
    @test limited("k1", true, size - 1)["event"] == "done" && precision("k1.zip") == "float32"
    @test occursin("large=true", get(limited("k2", true, size ÷ 4), "message", ""))
    @test limited("w1", false, size - 1)["event"] == "done" && precision("w1.zip") == "double"
    close(inp.in)
    wait(server)
end

@testset "a results file opened: its run and its sample held as ones made here" begin
    bio = read(joinpath(EXAMPLES, "biosphere.json"), String)
    made = K.run(K.from_json(bio))
    prob = run_probabilistic(K.from_json(bio), 8; seed=4, threads=1)
    labels = [String(o["label"]) for o in K.outputs(made)][1:20]
    dir = mktempdir()
    # The run and the sample beside it in one file, as the page saves them.
    archive = K._ds_unzip(K.dataset_archive(made; stamp="then", log=["one", "two"]))
    entries = Pair{String,Vector{UInt8}}[k => archive[k] for k in keys(archive)]
    append!(entries, K.sample_entries(prob; stamp="then"))
    file = joinpath(dir, "both.zip")
    write(file, K._ds_zip(entries))
    given = Dict(entries)
    inp = Pipe()
    Base.link_pipe!(inp; reader_supports_async=true, writer_supports_async=true)
    outp = Pipe()
    Base.link_pipe!(outp; reader_supports_async=true, writer_supports_async=true)
    server = @async K.serve_stdio(; input=inp.out, output=outp.in)
    ask(d) = (println(inp.in, K.json_text(d; indent=0)); flush(inp.in))
    ended(id) = while true
        e = K.parse_json(readline(outp.out))
        get(e, "id", "") == id && get(e, "event", "") in ("done", "error") && return e
    end
    opening(id, model, part; keep=true) = ask(Dict("op" => "job", "id" => id, "kind" => "open", "model" => model,
                                                   "options" => Dict("part" => part, "keep" => keep, "path" => file),
                                                   "out" => joinpath(dir, "$id.zip")))
    # The run: held without its states, with the file's account of it, its series the run's.
    opening("o1", bio, "run")
    @test ended("o1")["event"] == "done"
    light = K._ds_unzip(read(joinpath(dir, "o1.zip")))
    meta = K.parse_json(String(copy(light["results/meta.json"])))
    @test !haskey(light, "results/y.f64") && meta["onEngine"] === true && haskey(meta, "page")
    @test (meta["stamp"], meta["log"]) == ("then", Any["one", "two"])
    ask(Dict("op" => "series", "id" => "q1", "run" => "o1", "labels" => labels, "out" => joinpath(dir, "q1.f64")))
    @test ended("q1")["event"] == "done"
    @test reinterpret(Float64, read(joinpath(dir, "q1.f64"))) == reduce(vcat, K.series_many(made, labels))
    ask(Dict("op" => "archive", "id" => "q2", "run" => "o1", "out" => joinpath(dir, "q2.zip")))
    @test ended("q2")["event"] == "done"
    @test K._ds_unzip(read(joinpath(dir, "q2.zip")))["results/y.f64"] == given["results/y.f64"]
    # The sample: held without its series, its meta the file's; asked about as the run that made it.
    opening("o2", bio, "sample")
    @test ended("o2")["event"] == "done"
    light = K._ds_unzip(read(joinpath(dir, "o2.zip")))
    smeta = K.parse_json(String(copy(light["results/sample/meta.json"])))
    fmeta = K.parse_json(String(copy(given["results/sample/meta.json"])))
    @test smeta["onEngine"] === true && !haskey(light, "results/sample/series.f64")
    @test K.json_text(delete!(copy(smeta), "onEngine")) == K.json_text(fmeta)
    same(a, b) = length(a) == length(b) && reinterpret(UInt64, collect(a)) == reinterpret(UInt64, collect(b))
    laid_out(bs) = reduce(vcat, [vcat(b["q"]..., b["mean"], b["sd"].sd, Float64.(b["sd"].n), b["med"]["errLo"],
                                      b["med"]["errHi"], b["med"]["bodyLo"], b["med"]["bodyHi"]) for b in bs])
    ask(Dict("op" => "bands", "id" => "q3", "run" => "o2", "percentiles" => [0.05, 0.5, 0.95], "mask" => nothing,
             "out" => joinpath(dir, "q3")))
    @test ended("q3")["event"] == "done"
    @test same(reinterpret(Float64, read(joinpath(dir, "q3"))), laid_out(K.bands(prob; percentiles=[0.05, 0.5, 0.95])))
    ask(Dict("op" => "archive", "id" => "q4", "run" => "o2", "out" => joinpath(dir, "q4.zip")))
    @test ended("q4")["event"] == "done"
    @test K._ds_unzip(read(joinpath(dir, "q4.zip")))["results/sample/series.f64"] == given["results/sample/series.f64"]
    # Refused: a run not of the model, and a file opened only to be held.
    opening("o3", read(joinpath(EXAMPLES, "four-compartment.json"), String), "run")
    @test occursin("does not describe this model", ended("o3")["message"])
    opening("o4", bio, "run"; keep=false)
    @test occursin("only to be held", ended("o4")["message"])
    close(inp.in)
    wait(server)
end

@testset "the analyses on the Julia engine" begin
    bio = read(joinpath(EXAMPLES, "biosphere.json"), String)
    decay = read(joinpath(EXAMPLES, "exponential-decay.json"), String)
    dir = mktempdir()
    job(id, kind, options; model=bio, out="$id.zip") =
        K.json_text(Dict("op" => "job", "id" => id, "kind" => kind, "model" => model, "options" => options,
                         "out" => joinpath(dir, out)); indent=0)
    lines = [
        job("t1", "probabilistic", Dict("seed" => 3, "tornado" => Dict("low" => 0.05, "high" => 0.95))),
        job("r1", "replay", Dict("index" => 5, "seed" => 11, "iterations" => 20)),
        job("g1", "probabilistic", Dict("seed" => 4, "blocks" => ["Dose"],
                                        "gsa" => Dict("method" => "morris",
                                                      "options" => Dict("trajectories" => 2, "points" => 3)))),
        job("c1", "calibrate", Dict("targets" => [Dict("output" => "y", "when" => "at", "time" => 2, "value" => 0.2)],
                                    "variables" => [Dict("key" => "k", "lower" => 0.1, "upper" => 3)],
                                    "method" => "lm", "maxEvals" => 40); model=decay, out="c1.json"),
        job("s1", "local-sensitivity", Dict("parameters" => ["leachRate[I-129]"]); out="s1.json"),
        job("e1", "calibrate", Dict("targets" => [], "variables" => []); model=decay, out="e1.json"),
        # Kept as a sample where `design_for` runs one, a tornado or a design asked for as the
        # application asks: a tornado of 0 is none, and of {} one (before a design of {}).
        job("k0", "probabilistic", Dict("seed" => 3, "iterations" => 5, "tornado" => 0, "keep" => true, "blocks" => ["Dose"])),
        job("k1", "probabilistic", Dict("seed" => 3, "iterations" => 5, "tornado" => Dict(), "gsa" => Dict(), "keep" => true,
                                        "blocks" => ["Dose"])),
    ]
    out = IOBuffer()
    K.serve_stdio(; input=IOBuffer(join(lines, "\n") * "\n"), output=out)
    events = [K.parse_json(l) for l in split(String(take!(out)), '\n') if !isempty(l)]
    ends = Dict(e["id"] => e for e in events if get(e, "event", "") in ("done", "error"))
    @test all(ends[id]["event"] == "done" for id in ("t1", "r1", "g1", "c1", "s1", "k0", "k1"))
    # A tornado's swung inputs counted from 0, as the page counts them.
    meta = K.parse_json(String(copy(K._ds_unzip(read(joinpath(dir, "t1.zip")))["results/sample/meta.json"])))
    @test meta["iterations"] == 31 && meta["stats"]["tornado"]["swung"] == collect(0:14)
    # A tornado goes back whole, kept or not; a sample asked to be kept stays on the engine.
    for (id, iterations, kept_here) in (("k0", 5, true), ("k1", 31, false))
        entries = K._ds_unzip(read(joinpath(dir, "$id.zip")))
        m = K.parse_json(String(copy(entries["results/sample/meta.json"])))
        @test m["iterations"] == iterations && haskey(m["stats"], "tornado") == !kept_here
        @test get(m, "onEngine", false) === kept_here && any(k -> occursin("series.", k), keys(entries)) == !kept_here
    end
    # A realisation replayed, counted from 0 as well.
    replayed = K.parse_json(String(copy(K._ds_unzip(read(joinpath(dir, "r1.zip")))["results/meta.json"])))["replayed"]
    @test (replayed["index"], replayed["iterations"], length(replayed["values"])) == (5, 20, 15)
    # And how far along it is, as a run says it: on an assessment it is minutes.
    said = [e for e in events if get(e, "id", "") == "r1" && e["event"] == "progress"]
    @test !isempty(said) && all(e -> 0 <= e["fraction"] <= 1 && e["at"] isa Real, said)
    # A sensitivity design's runs, each factor's inputs counted from 0: the points
    # are the design's, as the page draws it.
    meta = K.parse_json(String(copy(K._ds_unzip(read(joinpath(dir, "g1.zip")))["results/sample/meta.json"])))
    @test meta["iterations"] == 6 && meta["stats"]["gsa"]["method"] == "morris"
    @test [f["members"] for f in meta["stats"]["gsa"]["factors"]] == [[k] for k in 0:14]
    proj = K.project(K.from_json(bio))
    d = K.design_for(proj, K.build_system(proj); seed=4,
                     gsa=Dict("method" => "morris", "options" => Dict("trajectories" => 2, "points" => 3)))
    draws = K._ds_unzip(read(joinpath(dir, "g1.zip")))["results/sample/draws.f64"]
    @test reinterpret(Float64, draws) == vec(permutedims(d.values))
    # A calibration: each step's best said as it goes, and the answer as JSON.
    @test any(e -> get(e, "id", "") == "c1" && e["event"] == "progress" && haskey(e, "detail") &&
                   haskey(e["detail"], "best"), events)
    c1 = K.parse_json(read(joinpath(dir, "c1.json"), String))
    @test c1["matched"] && c1["method"] == "lm" && isapprox(c1["values"][1]["value"], log(5) / 2; rtol=1e-4)
    # dy/dp: every state the page shows, with its derivative.
    s1 = K.parse_json(read(joinpath(dir, "s1.json"), String))
    @test [c["label"] for c in s1["chosen"]] == ["leachRate[I-129]"] && s1["stats"]["states"] == 32
    @test length(s1["states"]) == 16 && s1["states"][1]["name"] == "Repository [I-129]"
    @test length(s1["states"][1]["y"]) == length(s1["t"]) && length(s1["states"][1]["sens"]) == 1
    # A calibration that cannot start says why.
    @test ends["e1"]["event"] == "error" && ends["e1"]["name"] == "OptimiseError" &&
          ends["e1"]["message"] == "No endpoint has been given a target value."
end

@testset "a run whose parts are solved in turn is said without a clock" begin
    # A part more than there are threads, of a model whose run has been timed: solved apart. Of
    # parts taken one after another there is no time that all have come to: `run_split` says `NaN`,
    # and that is null in the line the page reads.
    if Threads.nthreads() >= 2
        names = ["Q$('a' + i)-100" for i in 0:Threads.nthreads()]
        raw = K.JDict("name" => "parts", "nuclides" => Any[names...],
                      "half_lives" => K.JDict(n => 10.0 * k for (k, n) in enumerate(names)),
                      "simulation" => K.JDict("start_time" => 0, "end_time" => 100, "output_points" => 11,
                                              "spacing" => "linear", "solver" => "ndf", "time_unit" => "year"),
                      "parameters" => Any[K.JDict("name" => "k", "value" => 0.2, "index_lists" => Any[], "pdf" => K.JDict(
                          "kind" => "unif", "params" => K.JDict("min" => 0.1, "max" => 0.3)))],
                      "compartments" => Any[K.JDict("name" => "A", "initial" => "1"), K.JDict("name" => "B", "initial" => "0")],
                      "transfers" => Any[K.JDict("name" => "AB", "from" => "A", "to" => "B", "rate" => "k")])
        key = K.split_memory_key(K.layout_signature(K.build_system(K.Project(K.jcopy(raw)))))
        dir = mktempdir()
        job(id, kind, options) = K.json_text(Dict("op" => "job", "id" => id, "kind" => kind,
            "model" => kind == "check-run" ? nothing : raw, "options" => options, "out" => joinpath(dir, id)); indent=0)
        # What auto has learnt of the model decides each, one after another: a run, a check of it
        # and a realisation of it, then the run asked for in bins.
        said(line, held) = begin
            empty!(K._SPLIT_MEMORY)
            K._SPLIT_MEMORY[key] = Dict{String,Any}("solve_ms" => 60000.0, "gain" => 3.0)
            lines = String[]
            K._service_job(K.parse_json(line), e -> push!(lines, K.json_text(e; indent=0)), () -> false, held)
            lines
        end
        held = Dict{String,Any}()
        try
            for (id, kind, options) in (("r", "run", Dict("keep" => true)), ("c", "check-run", Dict("run" => "r")),
                                        ("p", "replay", Dict("index" => 2, "seed" => 5, "iterations" => 8)))
                lines = said(job(id, kind, options), held)
                @test K.parse_json(lines[end])["event"] == "done"
                steps = filter(l -> occursin("\"event\":\"progress\"", l), lines)
                @test !isempty(steps) && all(l -> occursin("\"at\":null", l), steps)
                @test !any(l -> occursin("NaN", l), lines)
                @test all(l -> 0 <= K.parse_json(l)["fraction"] <= 1, steps)
            end
            @test held["r"]["results"].stats["split"]["apart"] === true
            raw["simulation"]["split"] = "on"
            steps = filter(l -> occursin("\"event\":\"progress\"", l), said(job("b", "run", Dict()), held))
            @test !isempty(steps) && all(l -> K.parse_json(l)["at"] isa Real, steps)
        finally
            empty!(K._SPLIT_MEMORY)
        end
    end
end

@testset "a replay stopped while it solves says so and writes nothing" begin
    # Stopped as a run is: left to finish, a Stop could only end the engine, and every run and
    # sample it holds with it. Stopped as soon as it says it is solving, while it builds or solves.
    bio = read(joinpath(EXAMPLES, "biosphere.json"), String)
    dir = mktempdir()
    inp = Pipe()
    Base.link_pipe!(inp; reader_supports_async=true, writer_supports_async=true)
    outp = Pipe()
    Base.link_pipe!(outp; reader_supports_async=true, writer_supports_async=true)
    server = @async K.serve_stdio(; input=inp.out, output=outp.in)
    ask(d) = (println(inp.in, K.json_text(d; indent=0)); flush(inp.in))
    ask(Dict("op" => "job", "id" => "r2", "kind" => "replay", "model" => bio,
             "options" => Dict("index" => 3, "seed" => 5, "iterations" => 8), "out" => joinpath(dir, "r2.zip")))
    ended = nothing
    while ended === nothing
        e = K.parse_json(readline(outp.out))
        get(e, "id", "") == "r2" || continue
        if get(e, "event", "") == "stage" && e["stage"] == "solving"
            ask(Dict("op" => "cancel", "id" => "r2"))
        elseif get(e, "event", "") in ("done", "error", "cancelled")
            ended = e
        end
    end
    @test ended["event"] == "cancelled"
    @test !isfile(joinpath(dir, "r2.zip"))
    close(inp.in)
    wait(server)
end

@testset "a sample stopped while its realisations solve stops where they are" begin
    # Left to finish, a sample of realisations of minutes could be stopped only by ending the
    # engine, and every run and sample it holds with it. It says it was cancelled, writes
    # nothing, and goes on answering. The Lorenz example over 20,000 s, its rho drawn: seconds
    # a realisation.
    lorenz = K.parse_json(read(joinpath(EXAMPLES, "lorenz.json"), String))
    lorenz["simulation"]["end_time"] = 20000
    lorenz["simulation"]["output_points"] = 400
    lorenz["parameters"][2]["pdf"] = Dict("kind" => "unif", "params" => Dict("min" => 27, "max" => 29), "values" => nothing,
                                          "trmin" => nothing, "trmax" => nothing, "inorder" => true, "pos" => 0)
    dir = mktempdir()
    inp = Pipe()
    Base.link_pipe!(inp; reader_supports_async=true, writer_supports_async=true)
    outp = Pipe()
    Base.link_pipe!(outp; reader_supports_async=true, writer_supports_async=true)
    server = @async K.serve_stdio(; input=inp.out, output=outp.in)
    ask(d) = (println(inp.in, K.json_text(d; indent=0)); flush(inp.in))
    ask(Dict("op" => "job", "id" => "s2", "kind" => "probabilistic", "model" => K.json_text(lorenz; indent=0),
             "options" => Dict("iterations" => 4, "seed" => 2, "workers" => 2), "out" => joinpath(dir, "s2.zip")))
    ended = nothing
    asked = nothing
    while ended === nothing
        e = K.parse_json(readline(outp.out))
        get(e, "id", "") == "s2" || continue
        if asked === nothing && get(e, "event", "") == "progress" && get(e, "part", 0) > 0
            # Under way: some share of a realisation solved.
            asked = time()
            ask(Dict("op" => "cancel", "id" => "s2"))
        elseif get(e, "event", "") in ("done", "error", "cancelled")
            ended = e
        end
    end
    took = asked === nothing ? Inf : time() - asked
    @test asked !== nothing
    @test ended["event"] == "cancelled"
    @test took < 2.0
    @test !isfile(joinpath(dir, "s2.zip"))
    println("a sample stopped $(round(took; digits=2)) s after it was asked to")
    close(inp.in)
    wait(server)
end
