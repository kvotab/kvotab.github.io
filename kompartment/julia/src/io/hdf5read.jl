# Reading HDF5 by path: the C++ engine's io/hdf5read.cpp, and with it the application's
# src/io/hdf5read.js and the Python package's io/hdf5read.py, for the datasets a model's lists of
# values are kept in (io/datalinks.jl).
#
# The same dialects as those read -- superblocks 0 to 3; version 1 object headers, whose groups are
# symbol tables, as h5py and libhdf5 write them; version 2 headers with compact links, as
# Kompartment's own writers do; contiguous, compact and chunked layouts, each chunk deflated,
# shuffled or checksummed -- and the same refusals in the same words: more than two dimensions, a
# datatype or a layout they do not open (HDF5 1.10's version 4 chunked layout among them), a group
# that keeps its links in a fractal heap. It goes down the path asked for rather than walking the
# whole file. Numbers of any width and byte order are read as doubles. Every read is checked
# against the end of the file.

"""A file that is not HDF5, or a part of one this reader cannot follow: the reader's words."""
struct HDF5ReadError <: Exception
    message::String
end
Base.showerror(io::IO, e::HDF5ReadError) = print(io, e.message)

"""What a chunked layout of HDF5 1.10 is called where it is refused."""
const H5R_VERSION_4_CHUNKS = "a version 4 chunked layout (HDF5 1.10's, which h5py writes with libver='latest')"
"""What a group that keeps its links in a fractal heap is said to do."""
const H5R_DENSE_LINKS = "keeps its links in a fractal heap (h5py's libver='latest' does past eight), which this reader does not open."

const _H5R_SIGNATURE = UInt8[0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a]
const _H5R_NONE = -1                       # the all-ones address: "not here"
const _H5R_MOST_CHUNKED = 1 << 30          # the most a dataset's chunks are put together into
const _H5R_MAX_INFLATED = 256 * 1024 * 1024
const _H5R_MSG = (nil=0x00, dataspace=0x01, link_info=0x02, datatype=0x03, link=0x06, layout=0x08,
                  filter=0x0b, continuation=0x10, symbol_table=0x11)

# A cursor over some bytes -- the file, or a dataset's chunks put together -- with the sizes of an
# offset and a length the superblock gave. Positions are from 0, as the format counts them.
struct _H5R
    b::Vector{UInt8}
    offset_size::Int
    length_size::Int
end

function _h5r_need(r::_H5R, p::Integer, n::Integer)
    (p < 0 || n < 0 || p > length(r.b) || n > length(r.b) - p) &&
        throw(HDF5ReadError("it points past the end of the file (byte $(p + n) of $(length(r.b)))"))
    return nothing
end
_h5r_u8(r::_H5R, p::Integer) = (_h5r_need(r, p, 1); Int(r.b[p+1]))
_h5r_u16(r::_H5R, p::Integer) = (_h5r_need(r, p, 2); Int(r.b[p+1]) | (Int(r.b[p+2]) << 8))
_h5r_u32(r::_H5R, p::Integer) = (_h5r_need(r, p, 4); _h5r_u16(r, p) | (_h5r_u16(r, p + 2) << 16))

# An offset or a length of `size` bytes: _H5R_NONE for all ones, and refused past 2^53 as the
# application's reader, whose numbers are doubles, refuses it.
function _h5r_sized(r::_H5R, p::Integer, size::Integer)
    if size == 2
        v = _h5r_u16(r, p)
        return v == 0xffff ? _H5R_NONE : v
    elseif size == 4
        v = _h5r_u32(r, p)
        return v == 0xffffffff ? _H5R_NONE : v
    elseif size == 8
        lo, hi = _h5r_u32(r, p), _h5r_u32(r, p + 4)
        (lo == 0xffffffff && hi == 0xffffffff) && return _H5R_NONE
        hi > 0x1fffff && throw(HDF5ReadError("This file addresses more than 8 EB."))
        return (hi << 32) | lo
    end
    v = 0.0
    for i in size-1:-1:0
        v = v * 256 + _h5r_u8(r, p + i)
    end
    v > 9007199254740992.0 && throw(HDF5ReadError("This file addresses more than 8 EB."))
    return Int(v)
end
_h5r_offset(r::_H5R, p::Integer) = _h5r_sized(r, p, r.offset_size)
_h5r_length(r::_H5R, p::Integer) = _h5r_sized(r, p, r.length_size)
_h5r_is(r::_H5R, p::Integer, sig::String) =
    p != _H5R_NONE && 0 <= p && length(r.b) - p >= 4 && view(r.b, p+1:p+4) == codeunits(sig)
function _h5r_name(r::_H5R, p::Integer)
    p >= length(r.b) && return ""
    e = findnext(==(0x00), r.b, p + 1)
    return String(r.b[p+1:(e === nothing ? length(r.b) : e - 1)])
end

# --- object headers -------------------------------------------------------------------------------

function _h5r_messages_v1(r::_H5R, address::Int, seen::Set{Int})
    version = _h5r_u8(r, address)
    version == 1 || throw(HDF5ReadError("Object header version $version is not one this reads."))
    out = Tuple{Int,Int,Int}[]
    # Driven by each chunk's bounds, and a continuation does not end the chunk it sits in.
    queue = [(address + 16, address + 16 + _h5r_u32(r, address + 8))]
    q = 1
    while q <= length(queue)
        p, stop = queue[q]
        q += 1
        while p + 8 <= stop
            type = _h5r_u16(r, p)
            size = _h5r_u16(r, p + 2)
            at = p + 8
            p = at + size
            p > stop && break
            type == _H5R_MSG.nil && continue
            if type == _H5R_MSG.continuation
                to = _h5r_offset(r, at)
                len = _h5r_length(r, at + r.offset_size)
                if to != _H5R_NONE && len != _H5R_NONE && len > 0 && !(to in seen)
                    push!(seen, to)
                    push!(queue, (to, to + len))
                end
                continue
            end
            push!(out, (type, at, size))
        end
    end
    return out
end

function _h5r_chunk_v2!(out, r::_H5R, p::Int, stop::Int, tracked::Bool, seen::Set{Int})
    while p + 4 <= stop
        type = _h5r_u8(r, p)
        len = _h5r_u16(r, p + 1)
        at = p + 4 + (tracked ? 2 : 0)
        p = at + len
        if type == _H5R_MSG.continuation
            to = _h5r_offset(r, at)
            size = _h5r_length(r, at + r.offset_size)
            if to != _H5R_NONE && !(to in seen) && _h5r_is(r, to, "OCHK") && size != _H5R_NONE && size >= 4
                push!(seen, to)
                _h5r_chunk_v2!(out, r, to + 4, to + size - 4, tracked, seen)
            elseif to != _H5R_NONE
                push!(seen, to)
            end
            continue
        end
        push!(out, (type, at, len))
    end
    return out
end

function _h5r_messages_v2(r::_H5R, address::Int, seen::Set{Int})
    version = _h5r_u8(r, address + 4)
    version == 2 || throw(HDF5ReadError("Object header version $version is not one this reads."))
    flags = _h5r_u8(r, address + 5)
    p = address + 6
    flags & 0x20 != 0 && (p += 16)     # access, modification, change, birth times
    flags & 0x10 != 0 && (p += 4)      # maximum compact and minimum dense
    size_bytes = (1, 2, 4, 8)[(flags & 3)+1]
    chunk = _h5r_sized(r, p, size_bytes)
    p += size_bytes
    out = Tuple{Int,Int,Int}[]
    (chunk == _H5R_NONE || chunk < 4) && return out
    # The checksum at the end is not read.
    return _h5r_chunk_v2!(out, r, p, p + chunk - 4, flags & 4 != 0, seen)
end

function _h5r_messages(r::_H5R, address::Int)
    seen = Set{Int}([address])
    return _h5r_is(r, address, "OHDR") ? _h5r_messages_v2(r, address, seen) : _h5r_messages_v1(r, address, seen)
end

# --- links: both ways a group holds its children --------------------------------------------------

function _h5r_snod!(out, r::_H5R, address::Int, heap_data::Int)
    _h5r_is(r, address, "SNOD") || return out
    used = _h5r_u16(r, address + 6)
    entry = r.offset_size * 2 + 4 + 4 + 16
    for i in 0:used-1
        at = address + 8 + i * entry
        name_at = _h5r_offset(r, at)
        header = _h5r_offset(r, at + r.offset_size)
        _h5r_u32(r, at + r.offset_size * 2) == 2 && continue    # a symbolic link: a path, not an object
        push!(out, (heap_data == _H5R_NONE || name_at == _H5R_NONE ? "" : _h5r_name(r, heap_data + name_at), header))
    end
    return out
end

function _h5r_walk_tree!(out, r::_H5R, address::Int, heap_data::Int, seen::Set{Int})
    (address == _H5R_NONE || address in seen || !_h5r_is(r, address, "TREE")) && return out
    push!(seen, address)
    type = _h5r_u8(r, address + 4)
    level = _h5r_u8(r, address + 5)
    used = _h5r_u16(r, address + 6)
    p = address + 8 + r.offset_size * 2
    for _ in 1:used
        p += r.length_size        # the key before this child: an offset into the heap, not read
        child = _h5r_offset(r, p)
        p += r.offset_size
        type == 0 || continue     # a chunk tree, not a group's
        level > 0 ? _h5r_walk_tree!(out, r, child, heap_data, seen) : _h5r_snod!(out, r, child, heap_data)
    end
    return out
end

function _h5r_symbol_table!(out, r::_H5R, tree::Int, heap::Int)
    (heap == _H5R_NONE || !_h5r_is(r, heap, "HEAP")) && return out
    data = _h5r_offset(r, heap + 8 + r.length_size * 2)
    return _h5r_walk_tree!(out, r, tree, data, Set{Int}())
end

# A LINK message's (name, address); nothing for a soft or external link, or another version.
function _h5r_link(r::_H5R, at::Int)
    _h5r_u8(r, at) == 1 || return nothing
    flags = _h5r_u8(r, at + 1)
    p = at + 2
    flags & 0x08 != 0 && (p += 1)    # link type, when not hard
    flags & 0x04 != 0 && (p += 8)    # creation order
    flags & 0x10 != 0 && (p += 1)    # character set
    len_bytes = (1, 2, 4, 8)[(flags & 3)+1]
    len = _h5r_sized(r, p, len_bytes)
    p += len_bytes
    len == _H5R_NONE && return nothing
    _h5r_need(r, p, len)
    name = String(r.b[p+1:p+len])
    p += len
    (flags & 0x08 != 0 && _h5r_u8(r, at + 2) != 0) && return nothing
    address = _h5r_offset(r, p)
    return address == _H5R_NONE ? nothing : (name, address)
end

# --- datatype, dataspace, layout ------------------------------------------------------------------

function _h5r_datatype(r::_H5R, at::Int)
    cls = _h5r_u8(r, at) & 0x0f
    flags = _h5r_u8(r, at + 1) | (_h5r_u8(r, at + 2) << 8) | (_h5r_u8(r, at + 3) << 16)
    size = _h5r_u32(r, at + 4)
    if cls == 0
        size in (1, 2, 4, 8) || return (cls=:unsupported, size=size, signed=false, little=true, what="an integer of $size bytes")
        return (cls=:int, size=size, signed=flags & 0x08 != 0, little=flags & 1 == 0, what="")
    elseif cls == 1
        size in (4, 8) || return (cls=:unsupported, size=size, signed=false, little=true, what="a float of $size bytes")
        return (cls=:float, size=size, signed=false, little=flags & 1 == 0, what="")
    elseif cls == 3
        return (cls=:string, size=size, signed=false, little=true, what="")
    elseif cls == 9
        flags & 0x0f == 1 || return (cls=:unsupported, size=size, signed=false, little=true, what="a variable-length sequence")
        return (cls=:vlenstr, size=size, signed=false, little=true, what="")
    elseif cls == 8
        # An enumeration is a base type with names hung off it: what comes back is the number.
        base = _h5r_datatype(r, at + 8)
        return base.cls != :unsupported && base.size == 0 ? merge(base, (size=size,)) : base
    end
    names = Dict(2 => "a time", 4 => "a bitfield", 5 => "an opaque type", 6 => "a compound type", 7 => "a reference", 10 => "an array")
    return (cls=:unsupported, size=size, signed=false, little=true, what=get(names, cls, "datatype class $cls"))
end

function _h5r_dataspace(r::_H5R, at::Int)
    version = _h5r_u8(r, at)
    rank = _h5r_u8(r, at + 1)
    # Version 2 says the kind in byte 3: 0 scalar, 1 simple, 2 the null dataspace that holds nothing.
    (version == 2 && _h5r_u8(r, at + 3) == 2) && return (dims=Int[], count=0)
    p = at + (version == 1 ? 8 : 4)
    dims = Int[]
    count = 1
    for _ in 1:rank
        d = _h5r_length(r, p)
        d == _H5R_NONE && throw(HDF5ReadError("a dimension of the dataset is not given"))
        push!(dims, d)
        count = d != 0 && count > typemax(Int) ÷ d ? typemax(Int) : count * d
        p += r.length_size
    end
    return (dims=dims, count=count)
end

function _h5r_layout(r::_H5R, at::Int)
    none = (kind=:unsupported, address=_H5R_NONE, chunk=Int[], ndims=0, elem=0, what="")
    version = _h5r_u8(r, at)
    if version == 1 || version == 2
        rank = _h5r_u8(r, at + 1)
        cls = _h5r_u8(r, at + 2)
        cls == 0 && return merge(none, (kind=:compact, address=at + 8 + rank * 4 + 4))
        cls == 1 && return merge(none, (kind=:contiguous, address=_h5r_offset(r, at + 8)))
        # Version 1 puts the address first and the sizes after, the element size among them.
        sizes = [_h5r_u32(r, at + 8 + r.offset_size + i * 4) for i in 0:rank-1]
        return merge(none, (kind=:chunked, address=_h5r_offset(r, at + 8), ndims=rank,
                            chunk=sizes[1:end-1], elem=isempty(sizes) ? 0 : sizes[end]))
    elseif version == 3 || version == 4
        cls = _h5r_u8(r, at + 1)
        cls == 0 && return merge(none, (kind=:compact, address=at + 4))
        cls == 1 && return merge(none, (kind=:contiguous, address=_h5r_offset(r, at + 2)))
        # Version 4 keeps its chunks in one of five indexes and lays the message out otherwise.
        (cls == 2 && version == 4) && return merge(none, (what=H5R_VERSION_4_CHUNKS,))
        if cls == 2
            # `ndims` counts one more than the rank: the last size is the element's.
            ndims = _h5r_u8(r, at + 2)
            sizes = [_h5r_u32(r, at + 3 + r.offset_size + i * 4) for i in 0:ndims-1]
            return merge(none, (kind=:chunked, address=_h5r_offset(r, at + 3), ndims=ndims,
                                chunk=sizes[1:end-1], elem=isempty(sizes) ? 0 : sizes[end]))
        end
        return merge(none, (what="a virtual layout",))
    end
    return merge(none, (what="layout version $version",))
end

# --- chunks ---------------------------------------------------------------------------------------

function _h5r_filters(r::_H5R, at::Int)
    version = _h5r_u8(r, at)
    count = _h5r_u8(r, at + 1)
    p = at + (version == 1 ? 8 : 2)
    out = Tuple{Int,Vector{Int}}[]
    i = 0
    while i < count && p < length(r.b)
        id = _h5r_u16(r, p)
        # Version 2 writes the name length only for a filter it does not know by number, and the
        # fields after it are two bytes sooner then.
        named = version == 1 || id >= 256
        name_len = named ? _h5r_u16(r, p + 2) : 0
        values = _h5r_u16(r, p + (named ? 6 : 4))
        p += (named ? 8 : 6) + (version == 1 ? cld(name_len, 8) * 8 : name_len)
        client = [_h5r_u32(r, p + k * 4) for k in 0:values-1]
        p += version == 1 ? cld(values, 2) * 8 : values * 4
        push!(out, (id, client))
        i += 1
    end
    return out
end

"""Shuffle undone: every element's first byte, then every second... put back."""
function h5r_unshuffle(bytes::AbstractVector{UInt8}, size::Integer)
    size <= 1 && return Vector{UInt8}(bytes)
    n = length(bytes) ÷ size
    n == 0 && return Vector{UInt8}(bytes)      # not one whole element: the tail, as it lies
    out = Vector{UInt8}(undef, length(bytes))
    at = 1
    for b in 0:size-1, i in 0:n-1
        out[i*size+b+1] = bytes[at]
        at += 1
    end
    for i in n*size+1:length(bytes)
        out[i] = bytes[i]
    end
    return out
end

function _h5r_unfilter(bytes::Vector{UInt8}, filters, mask::Integer)
    for i in length(filters):-1:1
        # A chunk may skip a filter: the mask is the chunk's, the pipeline the dataset's.
        (i <= 32 && mask & (1 << (i - 1)) != 0) && continue
        id, client = filters[i]
        if id == 1
            # A zlib stream: two header bytes, the deflate data, an Adler-32 not checked.
            length(bytes) < 2 && throw(HDF5ReadError("the chunk is too short to be deflated"))
            out, _, damage = _zip_raw_inflate(view(bytes, 3:length(bytes)), _H5R_MAX_INFLATED + 1, 4 * length(bytes))
            damage === nothing || throw(HDF5ReadError(damage))
            length(out) > _H5R_MAX_INFLATED && throw(HDF5ReadError("the chunk expands to more than 256 MB"))
            bytes = out
        elseif id == 2
            bytes = h5r_unshuffle(bytes, isempty(client) || client[1] == 0 ? 1 : client[1])
        elseif id == 3
            # A checksum of the four bytes at the end, and nothing else.
            bytes = bytes[1:max(0, length(bytes) - 4)]
        else
            throw(HDF5ReadError("filter $id is one this reader does not undo"))
        end
    end
    return bytes
end

function _h5r_place!(out::Vector{UInt8}, bytes::Vector{UInt8}, dims, chunk, offset, elem::Int)
    if length(dims) <= 1
        start = (isempty(offset) ? 0 : offset[1]) * elem
        start >= length(out) && return out
        room = min(length(bytes), length(out) - start)
        room > 0 && copyto!(out, start + 1, bytes, 1, room)
        return out
    end
    # Two dimensions: rows of the chunk into rows of the dataset; a chunk narrower than the dataset
    # leaves the rest of each row alone.
    rows, cols = dims[1], dims[2]
    cr = length(chunk) > 0 ? chunk[1] : 0
    cc = length(chunk) > 1 ? chunk[2] : 0
    r0 = length(offset) > 0 ? offset[1] : 0
    c0 = length(offset) > 1 ? offset[2] : 0
    c0 >= cols && return out
    width = min(cc, cols - c0) * elem
    i = 0
    while i < cr && r0 + i < rows
        from = i * cc * elem
        to = ((r0 + i) * cols + c0) * elem
        if width > 0 && from + width <= length(bytes) && to + width <= length(out)
            copyto!(out, to + 1, bytes, from + 1, width)
        end
        i += 1
    end
    return out
end

function _h5r_walk_chunks(on_chunk, r::_H5R, address::Int, key_size::Int, seen::Set{Int})
    (address == _H5R_NONE || address in seen || !_h5r_is(r, address, "TREE")) && return nothing
    push!(seen, address)
    _h5r_u8(r, address + 4) == 1 || return nothing
    level = _h5r_u8(r, address + 5)
    used = _h5r_u16(r, address + 6)
    p = address + 8 + r.offset_size * 2
    for _ in 1:used
        key = p
        p += key_size
        child = _h5r_offset(r, p)
        p += r.offset_size
        if level > 0
            _h5r_walk_chunks(on_chunk, r, child, key_size, seen)
        elseif child != _H5R_NONE
            on_chunk(key, child)
        end
    end
    return nothing
end

function _h5r_read_chunks(r::_H5R, where, filters, dims::Vector{Int}, elem::Int)
    total = elem
    for d in dims
        total = d != 0 && total > typemax(Int) ÷ d ? typemax(Int) : total * d
    end
    total == 0 && return UInt8[]
    total > _H5R_MOST_CHUNKED && throw(HDF5ReadError("$(round(Int, total / 1e6)) MB is more than this reads at once"))
    out = zeros(UInt8, total)
    key_size = 4 + 4 + 8 * where.ndims
    _h5r_walk_chunks(r, where.address, key_size, Set{Int}()) do key, address
        size = _h5r_u32(r, key)
        mask = _h5r_u32(r, key + 4)
        offset = [_h5r_sized(r, key + 8 + i * 8, 8) for i in 0:where.ndims-2]
        bytes = try
            _h5r_need(r, address, size)
            _h5r_unfilter(r.b[address+1:address+size], filters, mask)
        catch e
            throw(HDF5ReadError("a chunk could not be read — " * (e isa HDF5ReadError ? e.message : sprint(showerror, e))))
        end
        _h5r_place!(out, bytes, dims, where.chunk, offset, elem)
    end
    return out
end

function _h5r_number(r::_H5R, p::Int, type)
    _h5r_need(r, p, type.size)
    raw = view(r.b, p+1:p+type.size)
    if type.cls == :float
        if type.size == 4
            u = reinterpret(UInt32, raw[1:4])[1]
            return Float64(reinterpret(Float32, type.little ? ltoh(u) : ntoh(u)))
        end
        u = reinterpret(UInt64, raw[1:8])[1]
        return reinterpret(Float64, type.little ? ltoh(u) : ntoh(u))
    end
    u = UInt64(0)
    for i in 0:type.size-1
        u |= UInt64(raw[type.little ? i + 1 : type.size - i]) << (8 * i)
    end
    if type.signed
        type.size < 8 && (u >> (8 * type.size - 1)) & 1 == 1 && (u |= typemax(UInt64) << (8 * type.size))
        return Float64(reinterpret(Int64, u))
    end
    return Float64(u)
end

# --- the file -------------------------------------------------------------------------------------

"""A data file read for its datasets, by path: `h5r_find(file, "/a/b")`."""
struct H5ReadFile
    r::_H5R
    root::Int
end

function H5ReadFile(bytes::Vector{UInt8})
    base = _H5R_NONE
    at = 0
    while at < length(bytes)
        if length(bytes) - at >= 8 && view(bytes, at+1:at+8) == _H5R_SIGNATURE
            base = at
            break
        end
        at > 0x100000 && break
        at = at == 0 ? 512 : at * 2
    end
    base == _H5R_NONE && throw(HDF5ReadError("This is not an HDF5 file — the signature is missing."))
    probe = _H5R(bytes, 8, 8)
    version = _h5r_u8(probe, base + 8)
    version > 3 && throw(HDF5ReadError("Superblock version $version is newer than this reader."))
    offset_size = _h5r_u8(probe, base + (version <= 1 ? 13 : 9))
    length_size = _h5r_u8(probe, base + (version <= 1 ? 14 : 10))
    for (what, size) in (("addresses", offset_size), ("lengths", length_size))
        size in (2, 4, 8) || throw(HDF5ReadError("This file gives its $what in $size bytes, and this reader reads 2, 4 or 8."))
    end
    r = _H5R(bytes, offset_size, length_size)
    root = if version <= 1
        # Base address, free-space, end-of-file, driver, then the root's symbol table entry, whose
        # second field is the object header's address.
        _h5r_offset(r, base + 24 + (version == 1 ? 4 : 0) + offset_size * 4 + offset_size)
    else
        _h5r_offset(r, base + 12 + offset_size * 3)
    end
    return H5ReadFile(r, root)
end

"""
    h5r_find(file, path) -> (kind, values, dims, text, problem)

What `path` names: `kind` `:dataset` (its numbers as doubles, its dimensions, whether it is
text), `:problem` (why it could not be read, in the application's reader's words) or `:missing`.
"""
function h5r_find(f::H5ReadFile, path::AbstractString)
    r = f.r
    parts = [String(p) for p in split(path, '/') if !isempty(p) && p != "."]
    problem(why) = (kind=:problem, values=Float64[], dims=Int[], text=false, problem=String(why))
    missing_ = (kind=:missing, values=Float64[], dims=Int[], text=false, problem="")
    address = f.root
    try
        depth = 0
        while true
            address == _H5R_NONE && return missing_
            messages = _h5r_messages(r, address)
            children = Tuple{String,Int}[]
            dense = false
            for (type, at, _) in messages
                if type == _H5R_MSG.link
                    c = _h5r_link(r, at)
                    c === nothing || push!(children, c)
                elseif type == _H5R_MSG.symbol_table
                    _h5r_symbol_table!(children, r, _h5r_offset(r, at), _h5r_offset(r, at + r.offset_size))
                elseif type == _H5R_MSG.link_info
                    # Version 0, flags, the largest creation index where flag 1 says there is one,
                    # then the fractal heap's address: all ones while the links are compact.
                    _h5r_offset(r, at + 2 + (_h5r_u8(r, at + 1) & 1 != 0 ? 8 : 0)) != _H5R_NONE && (dense = true)
                end
            end
            if depth == length(parts)
                dense && return problem(H5R_DENSE_LINKS)
                isempty(children) || return missing_    # a group is not a dataset
                find_msg(t) = (k = findfirst(m -> m[1] == t, messages); k === nothing ? nothing : messages[k])
                layout_msg, type_msg, space_msg = find_msg(_H5R_MSG.layout), find_msg(_H5R_MSG.datatype), find_msg(_H5R_MSG.dataspace)
                (layout_msg === nothing || type_msg === nothing || space_msg === nothing) && return missing_
                type = _h5r_datatype(r, type_msg[2])
                type.cls == :unsupported && return problem("holds $(type.what), which this reader does not open.")
                where = _h5r_layout(r, layout_msg[2])
                where.kind == :unsupported && return problem("is stored with $(where.what), which this reader does not open.")
                space = _h5r_dataspace(r, space_msg[2])
                length(space.dims) > 2 && return problem("is $(join(space.dims, "×")), and this reads one or two dimensions.")
                (type.cls == :string || type.cls == :vlenstr) &&
                    return (kind=:dataset, values=Float64[], dims=space.dims, text=true, problem="")
                over, from = r, where.address
                if where.kind == :chunked
                    pipe = find_msg(_H5R_MSG.filter)
                    filters = pipe === nothing ? Tuple{Int,Vector{Int}}[] : _h5r_filters(r, pipe[2])
                    over = _H5R(_h5r_read_chunks(r, where, filters, space.dims, where.elem != 0 ? where.elem : type.size), 8, 8)
                    from = 0
                end
                n = space.count
                (n == 0 || from == _H5R_NONE) && return (kind=:dataset, values=Float64[], dims=space.dims, text=false, problem="")
                width = max(type.size, 1)
                (n > length(over.b) || from > length(over.b) || n * width > length(over.b) - from) &&
                    return problem("its $n values run past the end of the file")
                values = Vector{Float64}(undef, n)
                for i in 0:n-1
                    values[i+1] = _h5r_number(over, from + i * width, type)
                end
                return (kind=:dataset, values=values, dims=space.dims, text=false, problem="")
            end
            dense && return problem(H5R_DENSE_LINKS)
            depth += 1
            k = findfirst(c -> c[1] == parts[depth], children)
            k === nothing && return missing_
            address = children[k][2]
        end
    catch e
        e isa HDF5ReadError && return problem(e.message)
        e isa BoundsError && return problem("it points past the end of the file")
        rethrow()
    end
end
