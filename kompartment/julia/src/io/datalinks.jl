# Lists of values kept in a data file beside the model: the Python package's
# kompartment/io/datalinks.py (where the whole of it is described), the C++ engine's
# io/datalinks.cpp and the application's src/domain/datalinks.js, in the same words.
#
# A model may keep its lists of values (`pg`) in an HDF5 file rather than in its JSON. It names the
# file once,
#
#     "data_file": {"path": "run7.h5", "sha256": "9f2c..."}
#
# and each list kept there names its dataset where its values would be:
#
#     "values": {"h5": "/parameters/NearField.Kd/values", "row": 3}
#
# `row` for a two-dimensional dataset, `start` and `count` a part of the row. The path is relative to
# the model file's folder, or absolute; the SHA-256, of the whole file, is checked first when given.
# `project(m)` reads the links of a loaded model into a copy for the engine (`resolve_data_links!`),
# and `Project` refuses a model that still holds one: unread, a list is no list, and the parameter
# would sit at its deterministic value in every realisation without a word.

"""A list linked to a data file that cannot be read: no file named, the file missing or another, a
dataset that is not there or not a list of numbers."""
struct DataLinkError <: Exception
    message::String
end
Base.showerror(io::IO, e::DataLinkError) = print(io, e.message)

_dl_is_list(spec) = spec isa AbstractDict && get(spec, "kind", nothing) == "pg"

"""A lookup table's curves, one per realisation: `realisations` beside the points they vary, `{values: rows | link,
pos}` (`isTable`)."""
_dl_is_table(spec) = spec isa AbstractDict && haskey(spec, "values")

"""Whether a list's `values` is a link rather than the values."""
is_data_link(values) = values isa AbstractDict && get(values, "h5", nothing) isa AbstractString

function _dl_qualified(block)
    name = get(block, "name", nothing) === nothing ? "" : js_text(block["name"])
    system = get(block, "system", nothing)
    return js_truthy(system) ? js_text(system) * "." * name : name
end

function _dl_index_label(index)
    index isa AbstractDict && return join((js_text(v) for v in values(index)), ", ")
    index isa AbstractVector && return join((js_text(v) for v in index), ", ")
    return index === nothing ? "" : js_text(index)
end

function _dl_points!(out, points, label, collection, block)
    points isa AbstractVector || return out
    for p in points
        if p isa AbstractVector && length(p) > 2 && _dl_is_list(p[3])
            push!(out, (collection=collection, block=block, where="$label @ $(js_text(p[1]))", spec=p[3], table=false))
        elseif p isa AbstractDict && _dl_is_list(get(p, "pdf", nothing))
            push!(out, (collection=collection, block=block, where="$label @ $(js_text(get(p, "x", nothing)))",
                        spec=p["pdf"], table=false))
        end
    end
    return out
end

"""
    data_link_lists(project) -> Vector

Every list of values in the model, `(collection, block, where, spec, table)`, in the order of the
model's collections, as every engine walks them: a block's `pdf` and its entries', and the points of a
lookup table. `where` names the list for a person (`Kd_cement [Cs-135, DSI]`, `Release [I-129] @
1000`); `spec` is the model's own dictionary. A table's curves read whole per realisation, its
`realisations` beside the points they vary, are one too, after the points, with `table` true: a matrix
rather than a list, but kept in a data file the same way.
"""
function data_link_lists(project::AbstractDict)
    out = NamedTuple{(:collection, :block, :where, :spec, :table),Tuple{String,String,String,Any,Bool}}[]
    for collection in COLLECTIONS
        blocks = get(project, collection, nothing)
        blocks isa AbstractVector || continue
        for block in blocks
            block isa AbstractDict || continue
            name = _dl_qualified(block)
            _dl_is_list(get(block, "pdf", nothing)) &&
                push!(out, (collection=collection, block=name, where=name, spec=block["pdf"], table=false))
            _dl_points!(out, get(block, "points", nothing), name, collection, name)
            _dl_is_table(get(block, "realisations", nothing)) &&
                push!(out, (collection=collection, block=name, where=name, spec=block["realisations"], table=true))
            entries = get(block, "entries", nothing)
            entries isa AbstractVector || continue
            for entry in entries
                entry isa AbstractDict || continue
                label = "$name [$(_dl_index_label(get(entry, "index", nothing)))]"
                _dl_is_list(get(entry, "pdf", nothing)) &&
                    push!(out, (collection=collection, block=name, where=label, spec=entry["pdf"], table=false))
                _dl_points!(out, get(entry, "points", nothing), label, collection, name)
                _dl_is_table(get(entry, "realisations", nothing)) &&
                    push!(out, (collection=collection, block=name, where=label, spec=entry["realisations"], table=true))
            end
        end
    end
    return out
end

_dl_links(project) = [l for l in data_link_lists(project) if is_data_link(get(l.spec, "values", nothing))]

_dl_file_name(path) = String(last(split(replace(String(path), '\\' => '/'), '/')))

"""A sentence saying the model holds lists nobody has read from its data file, or `nothing`."""
function unresolved_data_links(project::AbstractDict)
    found = _dl_links(project)
    isempty(found) && return nothing
    df = get(project, "data_file", nothing)
    named = df isa AbstractDict ? get(df, "path", nothing) : nothing
    n = length(found)
    file = named isa AbstractString && !isempty(named) ? _dl_file_name(named) : "a data file"
    return "$n list$(n == 1 ? "" : "s") of values $(n == 1 ? "is" : "are") kept in $file ($(found[1].where), first), " *
           "which $(n == 1 ? "has" : "have") not been read: load the model file with Kompartment.load(path), " *
           "whose data file is read beside it."
end

function _dl_data_file(project)
    raw = get(project, "data_file", nothing)
    raw === nothing && return nothing
    path = raw isa AbstractDict ? get(raw, "path", nothing) : nothing
    (path isa AbstractString && !isempty(strip(path))) ||
        throw(DataLinkError("The model's data_file names no file: it should be " *
                            "{\"path\": \"<file>.h5\", \"sha256\": \"<its SHA-256>\"}."))
    sha = get(raw, "sha256", nothing)
    if sha !== nothing
        (sha isa AbstractString && length(sha) == 64 && all(c -> c in "0123456789abcdefABCDEF", sha)) ||
            throw(DataLinkError("The model's data_file gives $(json_text(sha; indent=0)) as the file's SHA-256, " *
                                "which is 64 hexadecimal digits."))
        sha = lowercase(sha)
    end
    return (path=String(path), sha256=sha)
end

_dl_norm(path) = "/" * join((p for p in split(replace(String(path), '\\' => '/'), '/') if !isempty(p) && p != "."), "/")

function _dl_whole(link, key, said)
    v = get(link, key, nothing)
    v === nothing && return nothing
    (v isa Real && !(v isa Bool) && isfinite(v) && v >= 0 && v == floor(v) && v < 9007199254740992) && return Int(v)
    throw(DataLinkError("$said, and its $key is $(json_text(v; indent=0)), which is not a whole number of at least 0."))
end

"""
    carried_data_file(m) -> Union{Nothing,Tuple{String,Vector{UInt8}}}

The data file the archive a model was loaded from carries beside it, as the application saves one: the
entry of the name the model gives its data file, or the one HDF5 file outside `results/`.
"""
function carried_data_file(m)
    (m.path === nothing || isempty(_dl_links(m.raw)) || !isfile(m.path)) && return nothing
    head = open(io -> read(io, 4), m.path)
    head == UInt8[0x50, 0x4b, 0x03, 0x04] || return nothing
    df = try
        _dl_data_file(m.raw)
    catch
        nothing
    end
    want = df === nothing ? nothing : _dl_file_name(df.path)
    z = read_zip(read(m.path))
    names = zip_names(z)
    h5 = [n for n in names if !startswith(n, "results/") && any(e -> endswith(lowercase(n), e), (".h5", ".hdf5", ".he5"))]
    exact = [n for n in h5 if n == want || _dl_file_name(n) == want]
    entry = !isempty(exact) ? exact[1] : (length(h5) == 1 ? h5[1] : nothing)
    return entry === nothing ? nothing : (entry, Vector{UInt8}(zip_read(z, entry)))
end

"""The folder a model's data file is named from: the model file's own, or the working directory."""
data_dir(m) = m.path === nothing ? pwd() : dirname(abspath(m.path))

"""
    resolve_data_links!(project, base) -> Int

Reads every linked list of `project` from its data file, in place, and returns how many there were.
`base` is the folder of the model file, which a relative path is read from. Throws
`DataLinkError` naming the list that cannot be read.
"""
function resolve_data_links!(project::AbstractDict, base::AbstractString; carried=nothing)
    found = _dl_links(project)
    isempty(found) && return 0
    df = _dl_data_file(project)
    df === nothing && throw(DataLinkError("$(found[1].where): $(found[1].table ? "its realisations are" : "its list is") " *
                                          "kept in a data file ($(found[1].spec["values"]["h5"])), and the model names " *
                                          "none (data_file)."))
    name = _dl_file_name(df.path)
    bytes = if carried !== nothing && _dl_file_name(carried[1]) == name
        # The data file the archive the model came from carries: the model's, wherever the archive is.
        Vector{UInt8}(carried[2])
    else
        rel = replace(df.path, '\\' => '/')
        path = isabspath(rel) ? rel : normpath(joinpath(base, rel))
        isfile(path) || throw(DataLinkError("The model keeps lists of values in $name, which is not there: $path"))
        try
            read(path)
        catch e
            throw(DataLinkError("The model keeps lists of values in $name, which could not be read: $(sprint(showerror, e))"))
        end
    end
    if df.sha256 !== nothing
        got = bytes2hex(SHA.sha256(bytes))
        got == df.sha256 || throw(DataLinkError("$name is not the data file this model was saved with: its SHA-256 is " *
                                                "$got, and the model names $(df.sha256)."))
    end
    file = try
        H5ReadFile(bytes)
    catch e
        throw(DataLinkError("$name could not be read as HDF5: " * (e isa HDF5ReadError ? e.message : sprint(showerror, e))))
    end
    # A block's lists are the rows of one dataset: each is read once.
    read_ = Dict{String,Any}()
    for l in found
        link = l.spec["values"]
        at = _dl_norm(link["h5"])
        said = "$(l.where): $(l.table ? "its realisations are" : "its list is") $at in $name"
        got = get!(() -> h5r_find(file, at), read_, at)
        got.kind == :missing && throw(DataLinkError("$said, which holds no such dataset."))
        got.kind == :problem && throw(DataLinkError("$said, which could not be read: $(got.problem)"))
        got.text && throw(DataLinkError("$said, which holds text, not numbers."))
        if l.table
            l.spec["values"] = _dl_rows(got, link, said)
            continue
        end
        row = _dl_whole(link, "row", said)
        if length(got.dims) == 2
            row === nothing && throw(DataLinkError("$said, which is $(got.dims[1])×$(got.dims[2]), and the link names no row of it."))
            row >= got.dims[1] && throw(DataLinkError("$said, which has $(got.dims[1]) rows, and the link names row $row (from 0)."))
            width, first_ = got.dims[2], row * got.dims[2]
        else
            (row !== nothing && row != 0) && throw(DataLinkError("$said, which has one dimension, and the link names row $row of it."))
            width, first_ = length(got.values), 0
        end
        start = something(_dl_whole(link, "start", said), 0)
        asked = _dl_whole(link, "count", said)
        count = asked === nothing ? width - start : asked
        (start > width || count < 1 || start + count > width) &&
            throw(DataLinkError("$said, which has $width values$(length(got.dims) == 2 ? " a row" : ""), and the link asks for " *
                                "$count from value $start (from 0)."))
        # As a list the JSON reader would have made of the numbers written out.
        l.spec["values"] = Vector{Any}(got.values[first_+start+1:first_+start+count])
    end
    return length(found)
end

"""
A table's curves a link takes of a matrix that has been read (`rowsOfLink`): one list per realisation. The link says
which of its dimensions the realisations are -- `"realisation": "row"`, a curve per row, or `"column"` -- since a
square one cannot say it itself; `start` and `count` take a run of them.
"""
function _dl_rows(got, link, said)
    dims = got.dims
    length(dims) == 2 ||
        throw(DataLinkError("$said, which has $(length(dims) == 1 ? "one dimension" : "$(length(dims)) dimensions"): " *
                            "a table's realisations are a matrix, a curve per row or per column."))
    along = get(link, "realisation", nothing)
    (along == "row" || along == "column") ||
        throw(DataLinkError("$said, and the link says neither \"realisation\": \"row\" nor \"column\": which of its " *
                            "$(dims[1])×$(dims[2]) the realisations are."))
    total, width = along == "row" ? (dims[1], dims[2]) : (dims[2], dims[1])
    start = something(_dl_whole(link, "start", said), 0)
    asked = _dl_whole(link, "count", said)
    count = asked === nothing ? total - start : asked
    (start > total || count < 1 || start + count > total) &&
        throw(DataLinkError("$said, which holds $total realisations, and the link asks for $count from realisation " *
                            "$start (from 0)."))
    v = got.values
    # As the lists the JSON reader would have made of the numbers written out.
    return Any[along == "row" ? Vector{Any}(v[(start+r)*width+1:(start+r+1)*width]) :
               Any[v[j*dims[2]+start+r+1] for j in 0:width-1] for r in 0:count-1]
end

"""The model's data file named from a model saved at `json_path` rather than from `base`, in place: the
same file by a path from the new folder. An absolute path is left alone."""
function moved_data_file!(project::AbstractDict, base::AbstractString, json_path::AbstractString)
    raw = get(project, "data_file", nothing)
    (raw isa AbstractDict && get(raw, "path", nothing) isa AbstractString) || return project
    rel = replace(String(raw["path"]), '\\' => '/')
    isabspath(rel) && return project
    target = normpath(joinpath(base, rel))
    folder = dirname(abspath(json_path))
    moved = copy(raw)
    moved["path"] = replace(relpath(target, folder), '\\' => '/')
    project["data_file"] = moved
    return project
end
