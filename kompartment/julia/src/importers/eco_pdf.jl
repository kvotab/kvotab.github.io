# A parameter's probability distribution as Ecolego writes it, read into the
# dictionary a model file stores: `parse_pdf` of the Python package's
# `kompartment/stats/pdf.py` (`parsePdf` in the application's
# src/domain/pdf.js), as far as the importer needs it.

# The kinds a distribution can be, in the order the application lists them:
# each with the name its expression is written with and its parameters.
const _ECO_PDF_KINDS = (
    ("unif", "unif", ("min", "max")),
    ("triang", "triang", ("min", "max", "mode")),
    ("dtriang", "dtriang", ("min", "max", "mode")),
    ("norm", "norm", ("mean", "sd")),
    ("logu", "logu", ("min", "max")),
    ("logt", "logt", ("min", "max", "mode")),
    ("logdt", "logdt", ("min", "max", "mode")),
    ("Logn4", "logn", ("gm", "gsd")),
    ("logn", "logn", ("mean", "sd")),
    ("logn5", "logn", ("p1", "x1", "p2", "x2")),
    ("pg", "pg", ()),
)

function _eco_pdf_meta(kind)
    kind isa AbstractString || return nothing
    for k in _ECO_PDF_KINDS
        k[1] == kind && return k
    end
    return nothing
end

# `Number(s)` for a string, as pdf.py reads one: a decimal literal (with
# `Infinity`), or `0x`, `0o`, `0b` digits of that base only; anything else
# NaN. On the bytes `a..b` of `str`, so that a list of a million values is
# read without a copy of each.
function _eco_pdf_number_range(str::String, a::Int, b::Int)
    cu = codeunits(str)
    a, b = _eco_js_trim_range(cu, a, b)
    b < a && return 0.0
    if b - a >= 2 && cu[a] == UInt8('0')
        p = cu[a+1]
        base = (p == UInt8('x') || p == UInt8('X')) ? 16 : (p == UInt8('o') || p == UInt8('O')) ? 8 :
               (p == UInt8('b') || p == UInt8('B')) ? 2 : 0
        if base != 0
            ok = true
            for k in a+2:b
                c = cu[k]
                v = (0x30 <= c <= 0x39) ? Int(c - 0x30) : (0x61 <= c <= 0x66) ? Int(c - 0x61 + 10) :
                    (0x41 <= c <= 0x46) ? Int(c - 0x41 + 10) : 99
                if v >= base
                    ok = false
                    break
                end
            end
            ok && return Float64(parse(BigInt, String(view(cu, a+2:b)); base=base))
        end
    end
    _eco_is_js_decimal(view(cu, a:b)) || return NaN
    return _eco_parse_decimal(SubString(str, a, b))
end
_eco_pdf_string_to_number(s::SubString{String}) =
    _eco_pdf_number_range(s.string, s.offset + 1, s.offset + s.ncodeunits)
_eco_pdf_string_to_number(s::String) = _eco_pdf_number_range(s, 1, ncodeunits(s))

# A number, or `nothing` for nothing, an empty string or what is not a finite number.
function _eco_pdf_num(v)
    (v === nothing || v == "") && return nothing
    n = _eco_pdf_string_to_number(v)
    return isfinite(n) ? n : nothing
end

# A name rather than a number (a correlation group's); `nothing` for nothing.
function _eco_pdf_token(v)
    v === nothing && return nothing
    t = _eco_js_trim_sub(v)
    return isempty(t) ? nothing : String(t)
end

# The numbers of a list of values, a list of sampled ones having them by the million: read where
# they stand. What is no number is left out, and so is what a `;` at the end leaves, or two
# together: read as a number it would be nought.
function _eco_pdf_list(raw::SubString{String})
    values = Float64[]
    str = raw.string
    cu = codeunits(str)
    a = raw.offset + 1
    stop = raw.offset + raw.ncodeunits
    sizehint!(values, count(==(UInt8(';')), view(cu, a:stop)) + 1)
    while true
        q = _eco_memchr_upto(str, UInt8(';'), a, stop)
        from, to = _eco_js_trim_range(cu, a, q == 0 ? stop : q - 1)
        if from <= to
            v = _eco_pdf_number_range(str, from, to)
            isfinite(v) && push!(values, v)
        end
        q == 0 && break
        a = q + 1
    end
    return values
end

# The first `byte` in the bytes `from..stop` of `str`, or 0.
function _eco_memchr_upto(str::String, byte::UInt8, from::Int, stop::Int)
    stop < from && return 0
    p = GC.@preserve str ccall(:memchr, Ptr{UInt8}, (Ptr{UInt8}, Cint, Csize_t),
                                pointer(str, from), byte, stop - from + 1)
    return p == C_NULL ? 0 : Int(p - pointer(str)) + 1
end

# `str[a..b]` as a view; empty when `b < a`.
_eco_sub(str::String, a::Int, b::Int) = b < a ? SubString(str, 1, 0) : SubString(str, a, thisind(str, b))

"""
    _eco_parse_pdf(expr, function_name=""; read, read_list) -> Union{JDict,Nothing}

Reads Ecolego's expression into a distribution; `nothing` if it is not one.
`expr` is the `<pdf-value>` text, `logt(min=1,max=9,mode=3)`;
`function_name` the `function=` attribute, which names the kind (and tells
the three log-normals apart). A list's values are separated by `;`:
`pg(values=1;2;3,inorder=true,pos=0)`. `read` reads a number, or `nothing`
where none is given, and `read_list` the text of a list of them.
"""
function _eco_parse_pdf(expr, function_name=""; read=_eco_pdf_num, read_list=_eco_pdf_list)
    text = _eco_js_trim(expr === nothing ? "" : string(expr))
    isempty(text) && return nothing
    # `name<spaces>(body)<spaces>` to the end: the text is trimmed, so it ends
    # with the closing bracket.
    cu = codeunits(text)
    n = length(cu)
    (_eco_is_alpha(cu[1]) || cu[1] == UInt8('_')) || return nothing
    k = 2
    while k <= n && _eco_is_ident_char(cu[k])
        k += 1
    end
    name = String(view(cu, 1:k-1))
    while k <= n
        sp = _eco_js_space_bytes(cu, k, n)
        sp == 0 && break
        k += sp
    end
    (k <= n && cu[k] == UInt8('(')) || return nothing
    (n >= k + 1 && cu[n] == UInt8(')')) || return nothing

    # Commas separate arguments; a list's own values are separated by `;`.
    args = Dict{String,SubString{String}}()
    bare = String[]
    p = k + 1                      # the body is bytes k+1 .. n-1
    stop = n - 1
    while true
        q = _eco_memchr_upto(text, UInt8(','), p, stop)
        e = q == 0 ? stop : q - 1  # this piece is p..e
        at = _eco_memchr_upto(text, UInt8('='), p, e)
        if at == 0
            word = _eco_js_trim_sub(_eco_sub(text, p, e))
            isempty(word) || push!(bare, String(word))
        else
            args[String(_eco_js_trim_sub(_eco_sub(text, p, at - 1)))] = _eco_js_trim_sub(_eco_sub(text, at + 1, e))
        end
        q == 0 && break
        p = q + 1
    end

    kind = _eco_pdf_meta(function_name) !== nothing ? String(function_name) : nothing
    if kind === nothing
        has(k) = haskey(args, k) || k in bare
        if name == "logn"
            kind = (has("gm") || has("gsd")) ? "Logn4" : (has("p1") || has("x1")) ? "logn5" : "logn"
        else
            for m in _ECO_PDF_KINDS
                if m[2] == name
                    kind = m[1]
                    break
                end
            end
        end
    end
    kind === nothing && return nothing

    pos = _eco_pdf_num(get(args, "pos", nothing))
    params = JDict()
    spec = JDict(
        "kind" => kind,
        "params" => params,
        "values" => nothing,
        "trmin" => read(get(args, "trmin", nothing)),
        "trmax" => read(get(args, "trmax", nothing)),
        "pmin" => read(get(args, "pmin", nothing)),
        "pmax" => read(get(args, "pmax", nothing)),
        "group" => _eco_pdf_token(get(args, "group", nothing)),
        "inorder" => get(args, "inorder", nothing) != "false",
        "pos" => pos !== nothing ? pos : 0,
    )
    for p in _eco_pdf_meta(kind)[3]
        params[p] = read(get(args, p, nothing))
    end
    kind == "pg" && (spec["values"] = read_list(get(args, "values", SubString(""))))
    return spec
end

# The numbers of a kind that Ecolego writes in percent and a model here keeps as
# probabilities: the shares below the two points of a `logn5` (`fromPercent` in
# src/domain/pdf.js). To the digits that are there: 0.9 percent is 0.009, and
# not 0.009000000000000001.
function _eco_from_percent!(spec::JDict)
    if spec["kind"] == "logn5"
        params = spec["params"]
        for key in ("p1", "p2")
            v = params[key]
            v === nothing || (params[key] = parse(Float64, @sprintf("%.15g", v / 100)))
        end
    end
    return spec
end

# The distributions Ecolego wrote with their numbers in order, by every name
# its reader knows them by: the kind this tool reads, the family Ecolego 6
# spells it with, and its parameters in Ecolego's order -- a number each, but
# for a list's values, whether it is taken in order and where it starts.
# Ecolego's other families are not here; this tool has no kind for them.
# `CLASSIC_PDF` in src/io/eco.js.
const _ECO_CLASSIC_PDF = let d = Dict{String,Tuple{String,String,Vector{String}}}()
    for (kind, expr, names, params) in (
            ("unif", "unif", ("unif", "uniform"), ["min", "max"]),
            ("triang", "triang", ("triang", "triangular"), ["min", "max", "mode"]),
            ("norm", "norm", ("norm", "normal"), ["mean", "sd"]),
            ("logu", "logu", ("logu", "loguniform", "logunif"), ["min", "max"]),
            ("logt", "logt", ("logt", "logtriangular", "logtriang"), ["min", "max", "mode"]),
            ("Logn4", "logn", ("Logn4", "lognormal4", "lognorm4"), ["gm", "gsd"]),
            ("logn", "logn", ("logn", "lognormal", "lognorm"), ["mean", "sd"]),
            ("logn5", "logn", ("logn5",), ["p1", "x1", "p2", "x2"]),
            ("pg", "pg", ("pg",), ["values", "inorder", "pos"]))
        for name in names
            d[name] = (kind, expr, params)
        end
    end
    d
end

# A string `Number()` reads as a number, the infinities included.
_eco_is_number_text(t::AbstractString) = !isempty(t) && !isnan(_eco_pdf_string_to_number(String(t)))

# A list's values: Ecolego splits them at spaces as well as at `;`.
_eco_classic_values(t::AbstractString) =
    String[String(v) for v in (_eco_js_trim_sub(SubString(x)) for x in split(String(t), (' ', ';'))) if !isempty(v)]

# A whole number as Ecolego's `Integer.parseInt` reads one here: a sign, then digits.
function _eco_is_integer_text(t::AbstractString)
    cu = codeunits(t)
    k = (!isempty(cu) && (cu[1] == UInt8('+') || cu[1] == UInt8('-'))) ? 2 : 1
    k <= length(cu) || return false
    for i in k:length(cu)
        0x30 <= cu[i] <= 0x39 || return false
    end
    return true
end

"""
    _eco_classic_pdf(text) -> Union{Tuple{String,String},Bool,Nothing}

A distribution as Ecolego 4 and 5 wrote it, its numbers in order and none
named -- `Logn4(1.2,2.4,0.39,9.2)` -- written out as Ecolego 6 writes the same
one: `logn(gm=1.2,gsd=2.4,trmin=0.39,trmax=9.2)`, of the class `Logn4`.
`classicPDF` in src/io/eco.js, which says why and how. The text as Ecolego 6
writes it and the class it names; `false` for one with more numbers than the
class and its truncation take, which Ecolego refuses too; `nothing` for a text
not written this way.
"""
function _eco_classic_pdf(text)
    t = _eco_js_trim(text === nothing ? "" : string(text))
    isempty(t) && return nothing
    cu = codeunits(t)
    n = length(cu)
    (_eco_is_alpha(cu[1]) || cu[1] == UInt8('_')) || return nothing
    k = 2
    while k <= n && _eco_is_ident_char(cu[k])
        k += 1
    end
    cls = get(_ECO_CLASSIC_PDF, String(view(cu, 1:k-1)), nothing)
    cls === nothing && return nothing
    while k <= n
        sp = _eco_js_space_bytes(cu, k, n)
        sp == 0 && break
        k += sp
    end
    (k <= n && cu[k] == UInt8('(')) || return nothing
    (n >= k + 1 && cu[n] == UInt8(')')) || return nothing
    kind, expr, params = cls
    pieces = String[String(_eco_js_trim_sub(p)) for p in split(_eco_sub(t, k + 1, n - 1), ',')]
    is_list = kind == "pg"
    for (i, p) in enumerate(pieces)
        isempty(p) && continue
        if is_list && i == 1
            all(_eco_is_number_text, _eco_classic_values(p)) || return nothing
        elseif is_list && i == 2
            (_eco_ascii_ieq(p, "true") || _eco_ascii_ieq(p, "false")) || return nothing
        elseif is_list && i == 3
            _eco_is_integer_text(p) || return nothing
        else
            _eco_is_number_text(p) || return nothing
        end
    end
    np = length(params)
    length(pieces) > np + 2 && return false
    named = String[]
    for (i, key) in enumerate(params)
        p = i <= length(pieces) ? pieces[i] : ""
        if isempty(p)
            push!(named, key)
        elseif is_list && i == 1
            push!(named, "values=" * join(_eco_classic_values(p), ';'))
        elseif is_list && i == 2
            push!(named, "inorder=" * (_eco_ascii_ieq(p, "true") ? "true" : "false"))
        else
            push!(named, key * "=" * p)
        end
    end
    np + 1 <= length(pieces) && !isempty(pieces[np+1]) && push!(named, "trmin=" * pieces[np+1])
    np + 2 <= length(pieces) && !isempty(pieces[np+2]) && push!(named, "trmax=" * pieces[np+2])
    return (expr * "(" * join(named, ',') * ")", kind)
end
