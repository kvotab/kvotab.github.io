#include "io/hdf5read.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <functional>
#include <set>
#include <unordered_map>
#include <utility>

#include "importers/inflate.hpp"

namespace kompartment::hdf5read {

const char* const VERSION_4_CHUNKS = "a version 4 chunked layout (HDF5 1.10's, which h5py writes with libver='latest')";
const char* const DENSE_LINKS =
    "keeps its links in a fractal heap (h5py's libver='latest' does past eight), which this reader does not open.";

namespace {

const unsigned char SIGNATURE[8] = {0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a};

enum : unsigned {
    MSG_NIL = 0x00,
    MSG_DATASPACE = 0x01,
    MSG_LINK_INFO = 0x02,
    MSG_DATATYPE = 0x03,
    MSG_LINK = 0x06,
    MSG_LAYOUT = 0x08,
    MSG_FILTER = 0x0b,
    MSG_CONTINUATION = 0x10,
    MSG_SYMBOL_TABLE = 0x11,
};
enum : unsigned { FILTER_DEFLATE = 1, FILTER_SHUFFLE = 2, FILTER_FLETCHER32 = 3 };

// The all-ones address, which is how this format says "not here".
constexpr std::uint64_t NONE = ~std::uint64_t(0);
// The most a dataset's chunks are put together into, as the page's reader allows.
constexpr std::uint64_t MOST_CHUNKED = std::uint64_t(1) << 30;
// The most one chunk may inflate to (the page's `MAX_INFLATED`).
constexpr std::size_t MAX_INFLATED = 256u * 1024u * 1024u;

std::string text(std::uint64_t n) { return std::to_string(n); }

// A cursor over some bytes -- the file, or a dataset's chunks put together -- with the sizes of
// an offset and a length the superblock gave. Every read is checked against the end.
struct Reader {
    std::string_view b;
    unsigned offset_size = 8;
    unsigned length_size = 8;

    void need(std::uint64_t p, std::uint64_t n) const {
        if (p > b.size() || n > b.size() - p)
            throw HDF5ReadError("it points past the end of the file (byte " + text(p) + " of " + text(b.size()) + ")");
    }
    unsigned u8(std::uint64_t p) const {
        need(p, 1);
        return static_cast<unsigned char>(b[static_cast<std::size_t>(p)]);
    }
    std::uint32_t u16(std::uint64_t p) const {
        need(p, 2);
        return u8(p) | (static_cast<std::uint32_t>(u8(p + 1)) << 8);
    }
    std::uint32_t u32(std::uint64_t p) const {
        need(p, 4);
        return u16(p) | (static_cast<std::uint32_t>(u16(p + 2)) << 16);
    }
    std::uint64_t u64(std::uint64_t p) const {
        need(p, 8);
        return u32(p) | (static_cast<std::uint64_t>(u32(p + 4)) << 32);
    }
    // An offset or a length of `size` bytes: NONE for all ones, and refused past 2^53, as the
    // page's reader -- whose numbers are doubles -- refuses it.
    std::uint64_t sized(std::uint64_t p, unsigned size) const {
        if (size == 2) {
            const std::uint32_t v = u16(p);
            return v == 0xffff ? NONE : v;
        }
        if (size == 4) {
            const std::uint32_t v = u32(p);
            return v == 0xffffffffu ? NONE : v;
        }
        if (size == 8) {
            const std::uint32_t lo = u32(p), hi = u32(p + 4);
            if (lo == 0xffffffffu && hi == 0xffffffffu) return NONE;
            if (hi > 0x1fffff) throw HDF5ReadError("This file addresses more than 8 EB.");
            return (static_cast<std::uint64_t>(hi) << 32) | lo;
        }
        double v = 0;
        for (int i = static_cast<int>(size) - 1; i >= 0; i--) v = v * 256 + u8(p + static_cast<std::uint64_t>(i));
        if (v > 9007199254740992.0) throw HDF5ReadError("This file addresses more than 8 EB.");
        return static_cast<std::uint64_t>(v);
    }
    std::uint64_t offset(std::uint64_t p) const { return sized(p, offset_size); }
    std::uint64_t length(std::uint64_t p) const { return sized(p, length_size); }
    bool is(std::uint64_t p, const char* sig) const {
        return p != NONE && p <= b.size() && b.size() - p >= 4 && std::memcmp(b.data() + p, sig, 4) == 0;
    }
    // A NUL-terminated name, cut at the end of the file.
    std::string name(std::uint64_t p) const {
        if (p >= b.size()) return {};
        const std::size_t end = b.find('\0', static_cast<std::size_t>(p));
        return std::string(b.substr(static_cast<std::size_t>(p), end == std::string_view::npos ? std::string_view::npos : end - p));
    }
};

struct Message {
    unsigned type;
    std::uint64_t at;
    std::uint64_t size;
};

// --- object headers -----------------------------------------------------------------------------

std::vector<Message> messages_v1(const Reader& r, std::uint64_t address, std::set<std::uint64_t>& seen) {
    const unsigned version = r.u8(address);
    if (version != 1) throw HDF5ReadError("Object header version " + std::to_string(version) + " is not one this reads.");
    std::vector<Message> out;
    // Driven by each chunk's bounds, and a continuation does not end the chunk it sits in.
    std::vector<std::pair<std::uint64_t, std::uint64_t>> queue{{address + 16, address + 16 + r.u32(address + 8)}};
    for (std::size_t q = 0; q < queue.size(); q++) {
        const std::uint64_t end = queue[q].second;
        std::uint64_t p = queue[q].first;
        while (p + 8 <= end) {
            const unsigned type = r.u16(p);
            const std::uint64_t size = r.u16(p + 2);
            const std::uint64_t at = p + 8;
            p = at + size;
            if (p > end) break;
            if (type == MSG_NIL) continue;
            if (type == MSG_CONTINUATION) {
                const std::uint64_t to = r.offset(at);
                const std::uint64_t len = r.length(at + r.offset_size);
                if (to != NONE && len != NONE && len && !seen.count(to)) {
                    seen.insert(to);
                    queue.emplace_back(to, to + len);
                }
                continue;
            }
            out.push_back({type, at, size});
        }
    }
    return out;
}

void chunk_v2(const Reader& r, std::uint64_t p, std::uint64_t end, bool tracked, std::set<std::uint64_t>& seen,
              std::vector<Message>& out);

void continued_v2(const Reader& r, std::uint64_t address, std::uint64_t size, bool tracked, std::set<std::uint64_t>& seen,
                  std::vector<Message>& out) {
    if (address == NONE || seen.count(address)) return;
    seen.insert(address);
    if (!r.is(address, "OCHK")) return;
    const std::uint64_t whole = size == NONE ? 0 : size;
    if (whole < 4) return;
    chunk_v2(r, address + 4, address + whole - 4, tracked, seen, out);
}

void chunk_v2(const Reader& r, std::uint64_t p, std::uint64_t end, bool tracked, std::set<std::uint64_t>& seen,
              std::vector<Message>& out) {
    while (p + 4 <= end) {
        const unsigned type = r.u8(p);
        const std::uint64_t len = r.u16(p + 1);
        std::uint64_t at = p + 4;
        if (tracked) at += 2;
        p = at + len;
        if (type == MSG_CONTINUATION) {
            continued_v2(r, r.offset(at), r.length(at + r.offset_size), tracked, seen, out);
            continue;
        }
        out.push_back({type, at, len});
    }
}

std::vector<Message> messages_v2(const Reader& r, std::uint64_t address, std::set<std::uint64_t>& seen) {
    const unsigned version = r.u8(address + 4);
    if (version != 2) throw HDF5ReadError("Object header version " + std::to_string(version) + " is not one this reads.");
    const unsigned flags = r.u8(address + 5);
    std::uint64_t p = address + 6;
    if (flags & 0x20) p += 16;   // access, modification, change, birth times
    if (flags & 0x10) p += 4;    // maximum compact and minimum dense
    static const unsigned SIZE_BYTES[4] = {1, 2, 4, 8};
    const unsigned size_bytes = SIZE_BYTES[flags & 3];
    const std::uint64_t chunk = r.sized(p, size_bytes);
    p += size_bytes;
    std::vector<Message> out;
    // The checksum at the end is not read: a file whose checksum is wrong is one this cannot
    // help with either way.
    if (chunk == NONE || chunk < 4) return out;
    chunk_v2(r, p, p + chunk - 4, (flags & 4) != 0, seen, out);
    return out;
}

std::vector<Message> messages_of(const Reader& r, std::uint64_t address) {
    std::set<std::uint64_t> seen{address};
    return r.is(address, "OHDR") ? messages_v2(r, address, seen) : messages_v1(r, address, seen);
}

// --- links: both ways a group holds its children ------------------------------------------------

struct Child {
    std::string name;
    std::uint64_t address;
};

void read_snod(const Reader& r, std::uint64_t address, std::uint64_t heap_data, std::vector<Child>& out) {
    if (!r.is(address, "SNOD")) return;
    const std::uint32_t used = r.u16(address + 6);
    const std::uint64_t entry = static_cast<std::uint64_t>(r.offset_size) * 2 + 4 + 4 + 16;
    for (std::uint32_t i = 0; i < used; i++) {
        const std::uint64_t at = address + 8 + i * entry;
        const std::uint64_t name_at = r.offset(at);
        const std::uint64_t header = r.offset(at + r.offset_size);
        const std::uint32_t kind = r.u32(at + r.offset_size * 2);
        if (kind == 2) continue;   // a symbolic link: a path, not an object
        out.push_back({heap_data == NONE || name_at == NONE ? std::string() : r.name(heap_data + name_at), header});
    }
}

void walk_tree(const Reader& r, std::uint64_t address, std::uint64_t heap_data, std::vector<Child>& out,
               std::set<std::uint64_t>& seen) {
    if (address == NONE || seen.count(address) || !r.is(address, "TREE")) return;
    seen.insert(address);
    const unsigned type = r.u8(address + 4);
    const unsigned level = r.u8(address + 5);
    const std::uint32_t used = r.u16(address + 6);
    std::uint64_t p = address + 8 + static_cast<std::uint64_t>(r.offset_size) * 2;
    for (std::uint32_t i = 0; i < used; i++) {
        p += r.length_size;   // the key before this child: an offset into the heap, not read
        const std::uint64_t child = r.offset(p);
        p += r.offset_size;
        if (type != 0) continue;   // a chunk tree, not a group's
        if (level > 0) walk_tree(r, child, heap_data, out, seen);
        else read_snod(r, child, heap_data, out);
    }
}

void symbol_table(const Reader& r, std::uint64_t tree, std::uint64_t heap, std::vector<Child>& out) {
    if (heap == NONE || !r.is(heap, "HEAP")) return;
    const std::uint64_t data = r.offset(heap + 8 + static_cast<std::uint64_t>(r.length_size) * 2);
    std::set<std::uint64_t> seen;
    walk_tree(r, tree, data, out, seen);
}

// A LINK message's `{name, address}`; none for a soft or external link, or another version.
bool link_message(const Reader& r, std::uint64_t at, Child& out) {
    if (r.u8(at) != 1) return false;
    const unsigned flags = r.u8(at + 1);
    std::uint64_t p = at + 2;
    if (flags & 0x08) p += 1;   // link type, when not hard
    if (flags & 0x04) p += 8;   // creation order
    if (flags & 0x10) p += 1;   // character set
    static const unsigned LEN_BYTES[4] = {1, 2, 4, 8};
    const unsigned len_bytes = LEN_BYTES[flags & 3];
    const std::uint64_t len = r.sized(p, len_bytes);
    p += len_bytes;
    if (len == NONE) return false;
    r.need(p, len);
    out.name.assign(r.b.data() + p, static_cast<std::size_t>(len));
    p += len;
    if ((flags & 0x08) && r.u8(at + 2) != 0) return false;
    out.address = r.offset(p);
    return out.address != NONE;
}

// --- datatype, dataspace, layout ----------------------------------------------------------------

struct Type {
    enum class Cls { Int, Float, String, VlenStr, Unsupported } cls = Cls::Unsupported;
    std::uint32_t size = 0;
    bool is_signed = false;
    bool little = true;
    std::string what;
};

Type datatype(const Reader& r, std::uint64_t at) {
    const unsigned cls = r.u8(at) & 0x0f;
    const std::uint32_t flags = r.u8(at + 1) | (r.u8(at + 2) << 8) | (r.u8(at + 3) << 16);
    const std::uint32_t size = r.u32(at + 4);
    Type t;
    t.size = size;
    if (cls == 0) {
        t.cls = Type::Cls::Int;
        t.is_signed = (flags & 0x08) != 0;
        t.little = !(flags & 1);
        if (size != 1 && size != 2 && size != 4 && size != 8) {
            t.cls = Type::Cls::Unsupported;
            t.what = "an integer of " + std::to_string(size) + " bytes";
        }
        return t;
    }
    if (cls == 1) {
        t.cls = Type::Cls::Float;
        t.little = !(flags & 1);
        if (size != 4 && size != 8) {
            t.cls = Type::Cls::Unsupported;
            t.what = "a float of " + std::to_string(size) + " bytes";
        }
        return t;
    }
    if (cls == 3) {
        t.cls = Type::Cls::String;
        return t;
    }
    if (cls == 9) {
        if ((flags & 0x0f) != 1) {
            t.what = "a variable-length sequence";
            return t;
        }
        t.cls = Type::Cls::VlenStr;
        return t;
    }
    if (cls == 8) {
        // An enumeration is a base type with names hung off it: what comes back is the number.
        Type base = datatype(r, at + 8);
        if (base.cls != Type::Cls::Unsupported && !base.size) base.size = size;
        return base;
    }
    static const std::map<unsigned, const char*> NAMES = {{2, "a time"},         {4, "a bitfield"},
                                                         {5, "an opaque type"}, {6, "a compound type"},
                                                         {7, "a reference"},    {10, "an array"}};
    const auto it = NAMES.find(cls);
    t.what = it != NAMES.end() ? it->second : "datatype class " + std::to_string(cls);
    return t;
}

struct Space {
    std::vector<std::uint64_t> dims;
    std::uint64_t count = 0;
};

Space dataspace(const Reader& r, std::uint64_t at) {
    const unsigned version = r.u8(at);
    const unsigned rank = r.u8(at + 1);
    Space s;
    // Version 2 says the kind in byte 3: 0 scalar, 1 simple, 2 the null dataspace that holds nothing.
    if (version == 2 && r.u8(at + 3) == 2) return s;
    std::uint64_t p = at + (version == 1 ? 8 : 4);
    std::uint64_t count = 1;
    for (unsigned i = 0; i < rank; i++) {
        const std::uint64_t d = r.length(p);
        if (d == NONE) throw HDF5ReadError("a dimension of the dataset is not given");
        s.dims.push_back(d);
        count = d && count > NONE / d ? NONE : count * d;
        p += r.length_size;
    }
    s.count = count;
    return s;
}

struct Layout {
    enum class Kind { Compact, Contiguous, Chunked, Unsupported } kind = Kind::Unsupported;
    std::uint64_t address = NONE;
    std::vector<std::uint64_t> chunk;
    unsigned ndims = 0;
    std::uint64_t elem = 0;
    std::string what;
};

Layout layout(const Reader& r, std::uint64_t at) {
    const unsigned version = r.u8(at);
    Layout l;
    if (version == 1 || version == 2) {
        const unsigned rank = r.u8(at + 1);
        const unsigned cls = r.u8(at + 2);
        if (cls == 0) {
            l.kind = Layout::Kind::Compact;
            l.address = at + 8 + rank * 4 + 4;
            return l;
        }
        if (cls == 1) {
            l.kind = Layout::Kind::Contiguous;
            l.address = r.offset(at + 8);
            return l;
        }
        // Version 1 puts the address first and the sizes after, the element size among them.
        l.kind = Layout::Kind::Chunked;
        l.address = r.offset(at + 8);
        l.ndims = rank;
        for (unsigned i = 0; i < rank; i++) {
            const std::uint64_t d = r.u32(at + 8 + r.offset_size + i * 4);
            if (i + 1 < rank) l.chunk.push_back(d);
            else l.elem = d;
        }
        return l;
    }
    if (version == 3 || version == 4) {
        const unsigned cls = r.u8(at + 1);
        if (cls == 0) {
            l.kind = Layout::Kind::Compact;
            l.address = at + 4;
            return l;
        }
        if (cls == 1) {
            l.kind = Layout::Kind::Contiguous;
            l.address = r.offset(at + 2);
            return l;
        }
        if (cls == 2 && version == 4) {
            // Version 4 keeps its chunks in one of five indexes and lays the message out otherwise.
            l.what = VERSION_4_CHUNKS;
            return l;
        }
        if (cls == 2) {
            // `ndims` counts one more than the rank: the last size is the element's.
            const unsigned ndims = r.u8(at + 2);
            l.kind = Layout::Kind::Chunked;
            l.address = r.offset(at + 3);
            l.ndims = ndims;
            for (unsigned i = 0; i < ndims; i++) {
                const std::uint64_t d = r.u32(at + 3 + r.offset_size + i * 4);
                if (i + 1 < ndims) l.chunk.push_back(d);
                else l.elem = d;
            }
            return l;
        }
        l.what = "a virtual layout";
        return l;
    }
    l.what = "layout version " + std::to_string(version);
    return l;
}

// --- chunks -------------------------------------------------------------------------------------

struct Filter {
    unsigned id;
    std::vector<std::uint32_t> client;
};

std::vector<Filter> filter_pipeline(const Reader& r, std::uint64_t at) {
    const unsigned version = r.u8(at);
    const unsigned count = r.u8(at + 1);
    std::uint64_t p = at + (version == 1 ? 8 : 2);
    std::vector<Filter> out;
    for (unsigned i = 0; i < count && p < r.b.size(); i++) {
        const unsigned id = r.u16(p);
        // Version 2 writes the name length only for a filter it does not know by number, and the
        // fields after it are two bytes sooner then.
        const bool named = version == 1 || id >= 256;
        const std::uint64_t name_len = named ? r.u16(p + 2) : 0;
        const std::uint32_t values = r.u16(p + (named ? 6 : 4));
        p += (named ? 8 : 6) + (version == 1 ? (name_len + 7) / 8 * 8 : name_len);
        Filter f{id, {}};
        for (std::uint32_t k = 0; k < values; k++) f.client.push_back(r.u32(p + k * 4));
        p += version == 1 ? (values + 1) / 2 * 8 : values * 4;
        out.push_back(std::move(f));
    }
    return out;
}

std::string unfilter(std::string bytes, const std::vector<Filter>& filters, std::uint32_t mask) {
    for (int i = static_cast<int>(filters.size()) - 1; i >= 0; i--) {
        // A chunk may skip a filter: the mask is the chunk's, the pipeline the dataset's.
        if (i < 32 && (mask & (std::uint32_t(1) << i))) continue;
        const Filter& f = filters[static_cast<std::size_t>(i)];
        if (f.id == FILTER_DEFLATE) {
            // A zlib stream: two header bytes, the deflate data, an Adler-32 not checked.
            if (bytes.size() < 2) throw HDF5ReadError("the chunk is too short to be deflated");
            eco::InflateResult got = eco::raw_inflate(std::string_view(bytes).substr(2), MAX_INFLATED + 1, bytes.size() * 4);
            if (got.damage) throw HDF5ReadError(*got.damage);
            if (got.out.size() > MAX_INFLATED) throw HDF5ReadError("the chunk expands to more than 256 MB");
            bytes = std::move(got.out);
        } else if (f.id == FILTER_SHUFFLE) {
            bytes = unshuffle(bytes, f.client.empty() || !f.client[0] ? 1 : f.client[0]);
        } else if (f.id == FILTER_FLETCHER32) {
            // A checksum of the four bytes at the end, and nothing else.
            bytes.resize(bytes.size() >= 4 ? bytes.size() - 4 : 0);
        } else {
            throw HDF5ReadError("filter " + std::to_string(f.id) + " is one this reader does not undo");
        }
    }
    return bytes;
}

void place(std::string& out, const std::string& bytes, const std::vector<std::uint64_t>& dims,
           const std::vector<std::uint64_t>& chunk, const std::vector<std::uint64_t>& offset, std::uint64_t elem) {
    if (dims.size() <= 1) {
        const std::uint64_t start = (offset.empty() ? 0 : offset[0]) * elem;
        if (start >= out.size()) return;
        const std::uint64_t room = std::min<std::uint64_t>(bytes.size(), out.size() - start);
        if (room) std::memcpy(out.data() + start, bytes.data(), static_cast<std::size_t>(room));
        return;
    }
    // Two dimensions: rows of the chunk into rows of the dataset; a chunk narrower than the
    // dataset leaves the rest of each row alone.
    const std::uint64_t rows = dims[0], cols = dims[1];
    const std::uint64_t cr = chunk.size() > 0 ? chunk[0] : 0, cc = chunk.size() > 1 ? chunk[1] : 0;
    const std::uint64_t r0 = offset.size() > 0 ? offset[0] : 0, c0 = offset.size() > 1 ? offset[1] : 0;
    if (c0 >= cols) return;
    const std::uint64_t width = std::min(cc, cols - c0) * elem;
    for (std::uint64_t i = 0; i < cr && r0 + i < rows; i++) {
        const std::uint64_t from = i * cc * elem;
        const std::uint64_t to = ((r0 + i) * cols + c0) * elem;
        if (from + width <= bytes.size() && to + width <= out.size() && width)
            std::memcpy(out.data() + to, bytes.data() + from, static_cast<std::size_t>(width));
    }
}

void walk_chunk_tree(const Reader& r, std::uint64_t address, std::uint64_t key_size, std::set<std::uint64_t>& seen,
                     const std::function<void(std::uint64_t, std::uint64_t)>& on_chunk) {
    if (address == NONE || seen.count(address) || !r.is(address, "TREE")) return;
    seen.insert(address);
    if (r.u8(address + 4) != 1) return;
    const unsigned level = r.u8(address + 5);
    const std::uint32_t used = r.u16(address + 6);
    std::uint64_t p = address + 8 + static_cast<std::uint64_t>(r.offset_size) * 2;
    for (std::uint32_t i = 0; i < used; i++) {
        const std::uint64_t key = p;
        p += key_size;
        const std::uint64_t child = r.offset(p);
        p += r.offset_size;
        if (level > 0) walk_chunk_tree(r, child, key_size, seen, on_chunk);
        else if (child != NONE) on_chunk(key, child);
    }
}

// Every chunk of a dataset, put where its key says, unfiltered: one run of bytes.
std::string read_chunks(const Reader& r, const Layout& where, const std::vector<Filter>& filters,
                        const std::vector<std::uint64_t>& dims, std::uint64_t elem) {
    std::uint64_t total = elem;
    for (std::uint64_t d : dims) total = d && total > NONE / d ? NONE : total * d;
    if (!total) return {};
    if (total > MOST_CHUNKED) {
        throw HDF5ReadError(std::to_string(static_cast<long long>(std::llround(static_cast<double>(total) / 1e6))) +
                            " MB is more than this reads at once");
    }
    std::string out(static_cast<std::size_t>(total), '\0');
    std::set<std::uint64_t> seen;
    const std::uint64_t key_size = 4 + 4 + 8 * static_cast<std::uint64_t>(where.ndims);
    walk_chunk_tree(r, where.address, key_size, seen, [&](std::uint64_t key, std::uint64_t address) {
        const std::uint32_t size = r.u32(key);
        const std::uint32_t mask = r.u32(key + 4);
        std::vector<std::uint64_t> offset;
        for (unsigned i = 0; i + 1 < where.ndims; i++) offset.push_back(r.sized(key + 8 + i * 8, 8));
        std::string bytes;
        try {
            r.need(address, size);
            bytes = unfilter(std::string(r.b.substr(static_cast<std::size_t>(address), size)), filters, mask);
        } catch (const std::exception& e) {
            throw HDF5ReadError(std::string("a chunk could not be read \xe2\x80\x94 ") + e.what());
        }
        place(out, bytes, dims, where.chunk, offset, elem);
    });
    return out;
}

double float_at(const Reader& r, std::uint64_t p, std::uint32_t size, bool little) {
    unsigned char raw[8];
    r.need(p, size);
    std::memcpy(raw, r.b.data() + p, size);
    if (!little) std::reverse(raw, raw + size);
    if (size == 4) {
        float f;
        std::memcpy(&f, raw, 4);
        return static_cast<double>(f);
    }
    double d;
    std::memcpy(&d, raw, 8);
    return d;
}

double int_at(const Reader& r, std::uint64_t p, std::uint32_t size, bool is_signed, bool little) {
    r.need(p, size);
    std::uint64_t u = 0;
    for (std::uint32_t i = 0; i < size; i++) {
        const unsigned byte = static_cast<unsigned char>(r.b[static_cast<std::size_t>(p + (little ? i : size - 1 - i))]);
        u |= static_cast<std::uint64_t>(byte) << (8 * i);
    }
    if (is_signed && size < 8 && (u >> (8 * size - 1)) & 1) u |= ~std::uint64_t(0) << (8 * size);
    return is_signed ? static_cast<double>(static_cast<std::int64_t>(u)) : static_cast<double>(u);
}

}  // namespace

std::string unshuffle(std::string_view bytes, std::uint64_t size) {
    if (size <= 1) return std::string(bytes);
    const std::uint64_t n = bytes.size() / size;
    // Not one whole element: all of it is the tail, as it lies.
    if (n == 0) return std::string(bytes);
    std::string out(bytes.size(), '\0');
    std::uint64_t at = 0;
    for (std::uint64_t b = 0; b < size; b++)
        for (std::uint64_t i = 0; i < n; i++) out[static_cast<std::size_t>(i * size + b)] = bytes[static_cast<std::size_t>(at++)];
    for (std::uint64_t i = n * size; i < bytes.size(); i++) out[static_cast<std::size_t>(i)] = bytes[static_cast<std::size_t>(i)];
    return out;
}

struct File::Impl {
    std::string bytes;
    Reader r;
    std::uint64_t root = NONE;
};

File::File(std::string bytes) : impl_(std::make_unique<Impl>()) {
    impl_->bytes = std::move(bytes);
    const std::string_view b = impl_->bytes;
    // Byte 0, or a power-of-two offset from 512 on.
    std::uint64_t base = NONE;
    for (std::uint64_t at = 0; at < b.size(); at = at == 0 ? 512 : at * 2) {
        if (b.size() - at >= 8 && std::memcmp(b.data() + at, SIGNATURE, 8) == 0) {
            base = at;
            break;
        }
        if (at > 0x100000) break;
    }
    if (base == NONE) throw HDF5ReadError("This is not an HDF5 file \xe2\x80\x94 the signature is missing.");
    Reader probe{b, 8, 8};
    const unsigned version = probe.u8(base + 8);
    if (version > 3) throw HDF5ReadError("Superblock version " + std::to_string(version) + " is newer than this reader.");
    const unsigned offset_size = probe.u8(base + (version <= 1 ? 13 : 9));
    const unsigned length_size = probe.u8(base + (version <= 1 ? 14 : 10));
    for (const auto& [what, size] : {std::pair<const char*, unsigned>{"addresses", offset_size}, {"lengths", length_size}}) {
        if (size != 2 && size != 4 && size != 8) {
            throw HDF5ReadError(std::string("This file gives its ") + what + " in " + std::to_string(size) +
                                " bytes, and this reader reads 2, 4 or 8.");
        }
    }
    impl_->r = Reader{b, offset_size, length_size};
    const Reader& r = impl_->r;
    if (version <= 1) {
        // Base address, free-space, end-of-file, driver, then the root's symbol table entry,
        // whose second field is the object header's address.
        std::uint64_t p = base + 24 + (version == 1 ? 4 : 0);
        p += static_cast<std::uint64_t>(offset_size) * 4;
        impl_->root = r.offset(p + offset_size);
    } else {
        impl_->root = r.offset(base + 12 + static_cast<std::uint64_t>(offset_size) * 3);
    }
}

File::~File() = default;

Found File::find(std::string_view path) const {
    const Reader& r = impl_->r;
    std::vector<std::string> parts;
    std::size_t at = 0;
    while (at <= path.size()) {
        const std::size_t slash = path.find('/', at);
        const std::string_view part = path.substr(at, slash == std::string_view::npos ? std::string_view::npos : slash - at);
        if (!part.empty() && part != ".") parts.emplace_back(part);
        if (slash == std::string_view::npos) break;
        at = slash + 1;
    }
    Found found;
    auto problem = [&](std::string why) {
        found.kind = Found::Kind::Problem;
        found.problem = std::move(why);
        return found;
    };
    std::uint64_t address = impl_->root;
    try {
        for (std::size_t depth = 0;; depth++) {
            if (address == NONE) return found;
            const std::vector<Message> messages = messages_of(r, address);
            std::vector<Child> children;
            bool dense = false;
            for (const Message& m : messages) {
                if (m.type == MSG_LINK) {
                    Child c;
                    if (link_message(r, m.at, c)) children.push_back(std::move(c));
                } else if (m.type == MSG_SYMBOL_TABLE) {
                    symbol_table(r, r.offset(m.at), r.offset(m.at + r.offset_size), children);
                } else if (m.type == MSG_LINK_INFO) {
                    // Version 0, flags, the largest creation index where flag 1 says there is one,
                    // then the fractal heap's address: all ones while the links are compact.
                    const std::uint64_t heap = r.offset(m.at + 2 + ((r.u8(m.at + 1) & 1) ? 8 : 0));
                    if (heap != NONE) dense = true;
                }
            }
            if (depth == parts.size()) {
                if (dense) return problem(DENSE_LINKS);
                // A group is not a dataset; a dataset is the object with a layout.
                if (!children.empty()) return found;
                const Message* layout_msg = nullptr;
                const Message* type_msg = nullptr;
                const Message* space_msg = nullptr;
                const Message* pipe_msg = nullptr;
                for (const Message& m : messages) {
                    if (m.type == MSG_LAYOUT && !layout_msg) layout_msg = &m;
                    else if (m.type == MSG_DATATYPE && !type_msg) type_msg = &m;
                    else if (m.type == MSG_DATASPACE && !space_msg) space_msg = &m;
                    else if (m.type == MSG_FILTER && !pipe_msg) pipe_msg = &m;
                }
                if (!layout_msg || !type_msg || !space_msg) return found;
                const Type type = datatype(r, type_msg->at);
                if (type.cls == Type::Cls::Unsupported) return problem("holds " + type.what + ", which this reader does not open.");
                const Layout where = layout(r, layout_msg->at);
                if (where.kind == Layout::Kind::Unsupported)
                    return problem("is stored with " + where.what + ", which this reader does not open.");
                const Space space = dataspace(r, space_msg->at);
                if (space.dims.size() > 2) {
                    std::string shape;
                    for (std::size_t i = 0; i < space.dims.size(); i++) shape += (i ? "\xc3\x97" : "") + text(space.dims[i]);
                    return problem("is " + shape + ", and this reads one or two dimensions.");
                }
                found.dataset.dims = space.dims;
                if (type.cls == Type::Cls::String || type.cls == Type::Cls::VlenStr) {
                    found.kind = Found::Kind::Dataset;
                    found.dataset.text = true;
                    return found;
                }
                const std::uint64_t n = space.count;
                std::string chunks;
                Reader over = r;
                std::uint64_t from = where.address;
                if (where.kind == Layout::Kind::Chunked) {
                    // The chunks, put together and unfiltered, read as one run of bytes.
                    const std::vector<Filter> filters = pipe_msg ? filter_pipeline(r, pipe_msg->at) : std::vector<Filter>{};
                    chunks = read_chunks(r, where, filters, space.dims, where.elem ? where.elem : type.size);
                    over = Reader{chunks, 8, 8};
                    from = 0;
                }
                found.kind = Found::Kind::Dataset;
                if (!n || from == NONE) return found;
                const std::uint64_t width = type.size ? type.size : 1;
                if (n > over.b.size() || from > over.b.size() || n * width > over.b.size() - from)
                    return problem("its " + text(n) + " values run past the end of the file");
                std::vector<double>& out = found.dataset.values;
                out.resize(static_cast<std::size_t>(n));
                for (std::uint64_t i = 0; i < n; i++) {
                    const std::uint64_t q = from + i * width;
                    out[static_cast<std::size_t>(i)] = type.cls == Type::Cls::Float
                                                           ? float_at(over, q, type.size, type.little)
                                                           : int_at(over, q, type.size, type.is_signed, type.little);
                }
                return found;
            }
            if (dense) return problem(DENSE_LINKS);
            const auto it = std::find_if(children.begin(), children.end(), [&](const Child& c) { return c.name == parts[depth]; });
            if (it == children.end()) return found;
            address = it->address;
        }
    } catch (const std::exception& e) {
        return problem(e.what());
    }
}

}  // namespace kompartment::hdf5read
