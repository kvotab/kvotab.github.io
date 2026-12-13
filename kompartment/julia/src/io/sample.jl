# A probabilistic run as the application's archive holds one: `results/sample/`
# beside the model, as src/io/dataset.js writes it (`sampleEntries`) and reads it
# back (`readSample`, `sampleResult`). The local server's Julia engine hands a
# probabilistic run to the page this way, and the page holds it as the sample it
# is -- bands, histograms and *What drove it* worked out there from these numbers.

const _DS_SAMPLE_DIR = "results/sample/"
const _DS_SAMPLE_META = "results/sample/meta.json"
const _DS_SAMPLE_T = "results/sample/t.f64"
const _DS_SAMPLE_DRAWS = "results/sample/draws.f64"
const _DS_SAMPLE_RAN = "results/sample/ran.u8"

"""The sample's own format, bumped only as `DATASET_FORMAT` is."""
const SAMPLE_FORMAT = 1

_sample_bytes(v::AbstractVector{T}) where {T<:Union{Float32,Float64}} = collect(reinterpret(UInt8, htol.(collect(v))))

"""
The run's statistics as the page reads them: a tornado's swung inputs, and the
inputs of each of a sensitivity design's factors, counted from 0, as it counts them.
"""
function _sample_stats(stats::AbstractDict)
    out = stats
    tornado = get(stats, "tornado", nothing)
    if tornado isa AbstractDict && haskey(tornado, "swung")
        out = copy(out)
        out["tornado"] = merge(copy(tornado), Dict("swung" => Any[Int(k) - 1 for k in tornado["swung"]]))
    end
    gsa = get(stats, "gsa", nothing)
    if gsa isa AbstractDict && get(gsa, "factors", nothing) isa AbstractVector
        out = copy(out)
        factors = Any[f isa AbstractDict && haskey(f, "members") ?
                      merge(copy(f), Dict("members" => Any[Int(k) - 1 for k in f["members"]])) : f
                      for f in gsa["factors"]]
        out["gsa"] = merge(copy(gsa), Dict("factors" => factors))
    end
    return out
end

"""
    sample_entries(prob; stamp=nothing, series=true) -> Vector{Pair{String,Vector{UInt8}}}

A probabilistic run as the entries of `results/sample/` (the application's
`sampleEntries`): the kept series realisation after realisation, in the
precision the run held them in, then each varied input's draws, which realisations
integrated, and what it all is. The varied parameters are listed after the kept
series as the page lists them (`flat`, with the column of draws each came from,
counted from 0); they are not written as series, and come back from their draws.

`series=false` leaves the kept series out, for a sample the local server's
engine holds and answers for (`onEngine` in the meta): the page asks for what
it shows as it shows it, and holds the draws, the times and which realisations
ran.
"""
function sample_entries(r::ProbabilisticResults{T}; stamp=nothing, series::Bool=true) where {T}
    n = r.iterations
    times = length(r.t)
    each = n * times
    held = Vector{T}(undef, series ? length(r.values) * each : 0)
    # A series is held a realisation to a row; the file has each realisation's
    # times one after another.
    for (j, m) in enumerate(r.values)
        size(m) == (n, times) ||
            throw(ArgumentError("series $j is $(size(m, 1)) × $(size(m, 2)), not $n × $times: a part of a run cannot be written as a sample"))
        series || continue
        at = (j - 1) * each
        for i in 1:n, k in 1:times
            held[at+(i-1)*times+k] = m[i, k]
        end
    end
    draws = vec(permutedims(r.samples))
    outputs = Any[r.outputs...]
    flat = Int[0 for _ in r.outputs]
    drawn_from = Int[-1 for _ in r.outputs]
    for inp in r.inputs
        push!(outputs, inp["output"])
        push!(flat, 1)
        push!(drawn_from, Int(inp["k"]) - 1)
    end
    meta = OrderedDict{String,Any}(
        "format" => SAMPLE_FORMAT,
        "kind" => "kompartment-sample",
        "stamp" => stamp,
        "iterations" => n,
        "times" => times,
        "precision" => T === Float32 ? "float32" : "double",
        "kept" => length(r.values),
        "outputs" => outputs,
        "flat" => flat,
        "drawnFrom" => drawn_from,
        "plan" => r.plan,
        "stats" => _sample_stats(r.stats),
    )
    series || (meta["onEngine"] = true)
    entries = Pair{String,Vector{UInt8}}[
        _DS_SAMPLE_META => Vector{UInt8}(codeunits(json_text(meta; indent=1))),
        _DS_SAMPLE_T => _sample_bytes(r.t),
    ]
    series && push!(entries, "$(_DS_SAMPLE_DIR)series.$(T === Float32 ? "f32" : "f64")" => _sample_bytes(held))
    push!(entries, _DS_SAMPLE_DRAWS => _sample_bytes(draws), _DS_SAMPLE_RAN => collect(UInt8, r.ran))
    return entries
end

"""
    sample_archive(prob; project=nothing, inner=nothing, stamp=now, compress=true, modified=nothing, series=true) -> Vector{UInt8}

The model and a probabilistic run of it as one archive: the model at the root
(by default the one the run was made from), the sample under `results/sample/`
-- without its series (`series=false`) when the engine holds the sample.
"""
function sample_archive(r::ProbabilisticResults; project=nothing, inner=nothing, stamp=_ds_now(),
                        compress::Bool=true, modified=nothing, series::Bool=true)
    raw = project === nothing ? r.project.raw : project isa AbstractDict ? project : getproperty(project, :raw)
    name = inner === nothing ? "$(slug(get(raw, "name", nothing))).json" : String(inner)
    entries = Pair{String,Vector{UInt8}}[name => Vector{UInt8}(codeunits(json_text(raw; indent=2)))]
    append!(entries, sample_entries(r; stamp, series))
    return _ds_zip(entries; modified, compress)
end

# --- a probabilistic run, read back ------------------------------------------------------------

"""`Math.round(Number(v))` of a count the meta gives: 0, which no count may be, for what is no number."""
_sample_count(v) = v isa Real && !(v isa Bool) && isfinite(v) ? floor(Int, v + 0.5) : 0

"""A whole number as the page's `toLocaleString` writes it in English: grouped in threes."""
_sample_grouped(n::Integer) = (n < 0 ? "-" : "") * replace(string(abs(n)), r"(?<=\d)(?=(\d{3})+$)" => ",")

"""JavaScript's truth of a value of the meta: `flat`'s 1 and 0."""
_sample_truthy(v) = v === true || (v isa Real && !(v isa Bool) && !(v == 0 || isnan(v))) ||
                    (v isa AbstractString && !isempty(v)) || v isa AbstractDict || v isa AbstractVector

"""
    read_sample(entries) -> NamedTuple or nothing

The probabilistic run out of an archive's entries (the application's
`readSample`): `meta` -- its counts whole numbers, its precision and how many
series it keeps said -- `t`, `series` (every kept series end to end, a
realisation's times together, in the precision it was held in; `nothing` where
an engine holds them, `onEngine`), `draws` (each input's, end to end) and
`ran`; `nothing` where the archive carries none. Throws `DatasetError` for a
sample from a newer version, one that does not say what it holds, one without
an entry it needs, and one whose arrays are not the lengths it says.
"""
function read_sample(entries::AbstractDict)
    haskey(entries, _DS_SAMPLE_META) || return nothing
    text = String(copy(entries[_DS_SAMPLE_META]))
    startswith(text, "﻿") && (text = text[nextind(text, 1):end])
    parsed = parse_json(text)
    info = parsed isa AbstractDict ? parsed : JDict()
    fmt = get(info, "format", nothing)
    if fmt isa Real && fmt > SAMPLE_FORMAT
        throw(DatasetError("the probabilistic run was written by a newer version of this editor (format " *
                           "$(js_number(fmt)); this one reads $SAMPLE_FORMAT)"))
    end
    n = _sample_count(get(info, "iterations", nothing))
    times = _sample_count(get(info, "times", nothing))
    outputs = get(info, "outputs", nothing)
    flat = get(info, "flat", nothing)
    plan = get(info, "plan", nothing)
    outputs isa AbstractVector || (outputs = Any[])
    flat isa AbstractVector || (flat = Any[])
    plan isa AbstractVector || (plan = Any[])
    (n >= 1 && times >= 1 && length(flat) == length(outputs)) ||
        throw(DatasetError("the probabilistic run does not say what it holds"))
    precision = get(info, "precision", nothing) == "float32" ? "float32" : "double"
    T = precision == "float32" ? Float32 : Float64
    named = "$(_DS_SAMPLE_DIR)series.$(precision == "float32" ? "f32" : "f64")"
    # An engine holding the sample sends it without its series.
    on_engine = get(info, "onEngine", nothing) === true
    for name in (_DS_SAMPLE_T, (on_engine ? () : (named,))..., _DS_SAMPLE_DRAWS, _DS_SAMPLE_RAN)
        haskey(entries, name) ||
            throw(DatasetError("the probabilistic run has no $(name[length(_DS_SAMPLE_DIR)+1:end])"))
    end
    t = _ds_read(Float64, entries[_DS_SAMPLE_T])
    series = on_engine ? nothing : _ds_read(T, entries[named])
    draws = _ds_read(Float64, entries[_DS_SAMPLE_DRAWS])
    ran = Vector{UInt8}(copy(entries[_DS_SAMPLE_RAN]))
    kept = count(f -> !_sample_truthy(f), flat)
    sizes = [(length(t), times, "times"),
             (series === nothing ? () : ((length(series), kept * n * times, "numbers in its series"),))...,
             (length(draws), length(plan) * n, "draws"), (length(ran), n, "realisations")]
    for (got, want, what) in sizes
        got == want || throw(DatasetError("the probabilistic run has $(_sample_grouped(got)) $what where it says " *
                                          "$(_sample_grouped(want)); the archive is damaged"))
    end
    meta = copy(info)
    meta["iterations"] = n
    meta["times"] = times
    meta["precision"] = precision
    meta["kept"] = kept
    return (meta=meta, t=t, series=series, draws=draws, ran=ran)
end

"""A sample's statistics as a run of it holds them: inputs counted from 1 again (`_sample_stats`'s inverse)."""
function _sample_stats_back(stats::AbstractDict)
    out = OrderedDict{String,Any}(stats)
    tornado = get(stats, "tornado", nothing)
    if tornado isa AbstractDict && get(tornado, "swung", nothing) isa AbstractVector
        out["tornado"] = merge(copy(tornado), Dict("swung" => Any[Int(k) + 1 for k in tornado["swung"]]))
    end
    gsa = get(stats, "gsa", nothing)
    if gsa isa AbstractDict && get(gsa, "factors", nothing) isa AbstractVector
        factors = Any[f isa AbstractDict && get(f, "members", nothing) isa AbstractVector ?
                      merge(copy(f), Dict("members" => Any[Int(k) + 1 for k in f["members"]])) : f
                      for f in gsa["factors"]]
        out["gsa"] = merge(copy(gsa), Dict("factors" => factors))
    end
    return out
end

"""
    sample_results(sample, project) -> ProbabilisticResults

A sample `read_sample` read, as the run of `project` (a `Project`) that it was
(the application's `sampleResult`): each kept series a realisations × times
matrix in the precision it was held in, and each varied parameter one of the
inputs it was drawn as, as the run held it. Throws `DatasetError` for a sample
read without its series.
"""
function sample_results(sample, project::Project)
    meta = sample.meta
    sample.series === nothing &&
        throw(DatasetError("This probabilistic run was written without its series, by an engine that holds them."))
    n, times = meta["iterations"], meta["times"]
    T = meta["precision"] == "float32" ? Float32 : Float64
    each = n * times
    drawn = something(get(meta, "drawnFrom", nothing), Any[])
    outputs, values, inputs = JDict[], Matrix{T}[], JDict[]
    j = 0
    for (k, o) in enumerate(meta["outputs"])
        if !_sample_truthy(meta["flat"][k])
            push!(outputs, o isa AbstractDict ? JDict(o) : JDict())
            m = Matrix{T}(undef, n, times)
            at = j * each
            for i in 1:n, c in 1:times
                m[i, c] = sample.series[at+(i-1)*times+c]
            end
            push!(values, m)
            j += 1
        else
            d = k <= length(drawn) && drawn[k] isa Real ? Int(drawn[k]) : -1
            push!(inputs, JDict("output" => o, "k" => d + 1))
        end
    end
    plan = JDict[p isa AbstractDict ? JDict(p) : JDict() for p in something(get(meta, "plan", nothing), Any[])]
    samples = Matrix{Float64}(undef, length(plan), n)
    for k in eachindex(plan), i in 1:n
        samples[k, i] = sample.draws[(k-1)*n+i]
    end
    stats = get(meta, "stats", nothing)
    return ProbabilisticResults{T}(Vector{Float64}(sample.t), outputs, values, samples, plan,
                                   String[sample_slot_name(p) for p in plan], inputs, sample.ran, n, 1:n,
                                   meta["precision"], _sample_stats_back(stats isa AbstractDict ? stats : JDict()),
                                   project, nothing, nothing, nothing)
end