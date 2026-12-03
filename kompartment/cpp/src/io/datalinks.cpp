#include "io/datalinks.hpp"

#include <cctype>
#include <cmath>
#include <fstream>
#include <map>
#include <sstream>

#include "io/hdf5read.hpp"
#include "util/jsnum.hpp"
#include "util/sha256.hpp"

namespace kompartment::datalinks {

namespace {

// The model's collections, in the order every engine walks them (the application's COLLECTIONS).
const std::vector<std::string>& collections() {
    static const std::vector<std::string> names = {
        "compartments",  "expressions", "parameters", "lookups",        "index_reductions", "block_reductions",
        "min_maxes",     "running_means", "snapshots", "delays",        "triggers",         "farfields",
        "waste_packages", "events",     "functions",  "transfers",      "inflows",
    };
    return names;
}

bool is_list(const Json& spec) { return spec.is_object() && spec.get("kind") == "pg"; }

// A lookup table's curves, one per realisation: `realisations` beside the points they vary (`isTable`).
bool is_table(const Json& spec) { return spec.is_object() && spec.has("values"); }

std::string qualified(const Json& block) {
    const Json& system = block.get("system");
    const std::string name = block.get("name").is_null() ? std::string() : js_text(block.get("name"));
    return js_truthy(system) ? js_text(system) + "." + name : name;
}

std::string index_label(const Json& index) {
    std::string out;
    if (index.is_object()) {
        for (const auto& [k, v] : index.obj()) out += (out.empty() ? "" : ", ") + js_text(v);
    } else if (index.is_array()) {
        for (std::size_t i = 0; i < index.size(); i++) out += (i ? ", " : "") + js_text(index[i]);
    } else if (!index.is_null()) {
        out = js_text(index);
    }
    return out;
}

void point_specs(const Json& points, const std::string& label, const std::string& collection, const std::string& block,
                 std::vector<List>& out) {
    if (!points.is_array()) return;
    for (const Json& p : points.arr()) {
        if (p.is_array() && p.size() > 2 && is_list(p[2])) {
            out.push_back({collection, block, label + " @ " + js_text(p[0]), p[2], false});
        } else if (p.is_object() && is_list(p.get("pdf"))) {
            out.push_back({collection, block, label + " @ " + js_text(p.get("x")), p.get("pdf"), false});
        }
    }
}

std::string json_spelling(const Json& v) { return json_text(v, 0); }

struct DataFileRef {
    std::string path;
    std::optional<std::string> sha256;
};

std::optional<DataFileRef> data_file(const Json& project) {
    const Json& raw = project.get("data_file");
    if (raw.is_null()) return std::nullopt;
    const Json& path = raw.get("path");
    bool blank = true;
    if (path.is_string())
        for (char c : path.as_string()) blank = blank && std::isspace(static_cast<unsigned char>(c));
    if (!raw.is_object() || !path.is_string() || blank) {
        throw DataLinkError("The model's data_file names no file: it should be "
                            "{\"path\": \"<file>.h5\", \"sha256\": \"<its SHA-256>\"}.");
    }
    DataFileRef ref{path.as_string(), std::nullopt};
    const Json& sha = raw.get("sha256");
    if (!sha.is_null()) {
        bool ok = sha.is_string() && sha.as_string().size() == 64;
        if (ok)
            for (char c : sha.as_string()) ok = ok && std::isxdigit(static_cast<unsigned char>(c));
        if (!ok) {
            throw DataLinkError("The model's data_file gives " + json_spelling(sha) +
                                " as the file's SHA-256, which is 64 hexadecimal digits.");
        }
        std::string lower = sha.as_string();
        for (char& c : lower) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
        ref.sha256 = lower;
    }
    return ref;
}

std::string forward(std::string s) {
    for (char& c : s)
        if (c == '\\') c = '/';
    return s;
}

std::string file_name(const std::string& path) {
    const std::string p = forward(path);
    const std::size_t slash = p.rfind('/');
    return slash == std::string::npos ? p : p.substr(slash + 1);
}

std::string norm(const std::string& path) {
    std::string out;
    std::size_t at = 0;
    const std::string p = forward(path);
    while (at <= p.size()) {
        const std::size_t slash = p.find('/', at);
        const std::string part = p.substr(at, slash == std::string::npos ? std::string::npos : slash - at);
        if (!part.empty() && part != ".") out += "/" + part;
        if (slash == std::string::npos) break;
        at = slash + 1;
    }
    return out.empty() ? "/" : out;
}

std::optional<std::uint64_t> whole(const Json& link, const char* key, const std::string& said) {
    const Json& v = link.get(key);
    if (v.is_null()) return std::nullopt;
    if (v.is_int() && v.as_int() >= 0) return static_cast<std::uint64_t>(v.as_int());
    if (v.is_float()) {
        const double d = v.as_double();
        if (std::isfinite(d) && d >= 0 && d == std::floor(d) && d < 9007199254740992.0) return static_cast<std::uint64_t>(d);
    }
    throw DataLinkError(said + ", and its " + key + " is " + json_spelling(v) + ", which is not a whole number of at least 0.");
}

std::string number(std::uint64_t n) { return std::to_string(n); }

// A table's curves a link takes of a matrix that has been read (`rowsOfLink`): one list per
// realisation. The link says which of its dimensions the realisations are -- `"realisation":
// "row"`, a curve per row, or `"column"` -- since a square one cannot say it itself; `start` and
// `count` take a run of them.
Json rows_of(const hdf5read::Dataset& d, const Json& link, const std::string& said) {
    if (d.dims.size() != 2) {
        throw DataLinkError(said + ", which has " + (d.dims.size() == 1 ? std::string("one dimension") : number(d.dims.size()) + " dimensions") +
                            ": a table's realisations are a matrix, a curve per row or per column.");
    }
    const Json& along = link.get("realisation");
    const bool by_row = along == "row";
    if (!by_row && !(along == "column")) {
        throw DataLinkError(said + ", and the link says neither \"realisation\": \"row\" nor \"column\": which of its " + number(d.dims[0]) +
                            "\xc3\x97" + number(d.dims[1]) + " the realisations are.");
    }
    const long long total = static_cast<long long>(by_row ? d.dims[0] : d.dims[1]);
    const std::uint64_t width = by_row ? d.dims[1] : d.dims[0];
    const long long start = static_cast<long long>(whole(link, "start", said).value_or(0));
    const std::optional<std::uint64_t> asked = whole(link, "count", said);
    const long long count = asked ? static_cast<long long>(*asked) : total - start;
    if (start > total || count < 1 || start + count > total) {
        std::ostringstream msg;
        msg << said << ", which holds " << total << " realisations, and the link asks for " << count << " from realisation " << start
            << " (from 0).";
        throw DataLinkError(msg.str());
    }
    Json rows = Json::array();
    for (long long r = 0; r < count; r++) {
        const std::uint64_t at = static_cast<std::uint64_t>(start + r);
        std::vector<double> curve(width);
        for (std::uint64_t j = 0; j < width; j++) curve[j] = by_row ? d.values[at * width + j] : d.values[j * d.dims[1] + at];
        rows.push(Json::array(curve));
    }
    return rows;
}

}  // namespace

std::vector<List> lists(const Json& project) {
    std::vector<List> out;
    for (const std::string& collection : collections()) {
        const Json& blocks = project.get(collection);
        if (!blocks.is_array()) continue;
        for (const Json& block : blocks.arr()) {
            if (!block.is_object()) continue;
            const std::string name = qualified(block);
            if (is_list(block.get("pdf"))) out.push_back({collection, name, name, block.get("pdf"), false});
            point_specs(block.get("points"), name, collection, name, out);
            if (is_table(block.get("realisations"))) out.push_back({collection, name, name, block.get("realisations"), true});
            const Json& entries = block.get("entries");
            if (!entries.is_array()) continue;
            for (const Json& entry : entries.arr()) {
                if (!entry.is_object()) continue;
                const std::string label = name + " [" + index_label(entry.get("index")) + "]";
                if (is_list(entry.get("pdf"))) out.push_back({collection, name, label, entry.get("pdf"), false});
                point_specs(entry.get("points"), label, collection, name, out);
                if (is_table(entry.get("realisations"))) out.push_back({collection, name, label, entry.get("realisations"), true});
            }
        }
    }
    return out;
}

bool is_link(const Json& values) { return values.is_object() && values.get("h5").is_string(); }

std::optional<std::string> unresolved(const Json& project) {
    std::vector<List> found;
    for (List& l : lists(project))
        if (is_link(l.spec.get("values"))) found.push_back(std::move(l));
    if (found.empty()) return std::nullopt;
    const Json& df = project.get("data_file");
    const Json& named = df.is_object() ? df.get("path") : Json::null_value;
    const std::size_t n = found.size();
    return std::to_string(n) + " list" + (n == 1 ? "" : "s") + " of values " + (n == 1 ? "is" : "are") + " kept in " +
           (named.is_string() && !named.as_string().empty() ? file_name(named.as_string()) : std::string("a data file")) + " (" +
           found[0].where + ", first), which " + (n == 1 ? "has" : "have") +
           " not been read: run the model file itself (kompartment-cpp model.json), whose data file is read beside it.";
}

int resolve(Json& project, const std::filesystem::path& base) {
    std::vector<List> found;
    for (List& l : lists(project))
        if (is_link(l.spec.get("values"))) found.push_back(std::move(l));
    if (found.empty()) return 0;
    const std::optional<DataFileRef> df = data_file(project);
    if (!df) {
        throw DataLinkError(found[0].where + (found[0].table ? ": its realisations are" : ": its list is") + " kept in a data file (" +
                            found[0].spec.get("values").get("h5").as_string() + "), and the model names none (data_file).");
    }
    const std::string name = file_name(df->path);
    std::filesystem::path path(forward(df->path));
    if (!path.is_absolute()) path = (base / path).lexically_normal();
    std::ifstream in(path, std::ios::binary);
    if (!in) {
        throw DataLinkError("The model keeps lists of values in " + name + ", which is not there: " + path.string());
    }
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string bytes = ss.str();
    if (df->sha256) {
        const std::string got = sha256_hex(bytes);
        if (got != *df->sha256) {
            throw DataLinkError(name + " is not the data file this model was saved with: its SHA-256 is " + got +
                                ", and the model names " + *df->sha256 + ".");
        }
    }
    std::optional<hdf5read::File> file;
    try {
        file.emplace(std::move(bytes));
    } catch (const std::exception& e) {
        throw DataLinkError(name + " could not be read as HDF5: " + e.what());
    }
    // A block's lists are the rows of one dataset: each is read once.
    std::map<std::string, hdf5read::Found> read;
    for (List& l : found) {
        const Json link = l.spec.get("values");
        const std::string at = norm(link.get("h5").as_string());
        const std::string said = l.where + (l.table ? ": its realisations are " : ": its list is ") + at + " in " + name;
        auto it = read.find(at);
        if (it == read.end()) it = read.emplace(at, file->find(at)).first;
        const hdf5read::Found& got = it->second;
        if (got.kind == hdf5read::Found::Kind::Missing) throw DataLinkError(said + ", which holds no such dataset.");
        if (got.kind == hdf5read::Found::Kind::Problem) throw DataLinkError(said + ", which could not be read: " + got.problem);
        const hdf5read::Dataset& d = got.dataset;
        if (d.text) throw DataLinkError(said + ", which holds text, not numbers.");
        if (l.table) {
            l.spec.set("values", rows_of(d, link, said));
            continue;
        }
        const std::optional<std::uint64_t> row = whole(link, "row", said);
        std::uint64_t width = 0, first = 0;
        if (d.dims.size() == 2) {
            if (!row) {
                throw DataLinkError(said + ", which is " + number(d.dims[0]) + "\xc3\x97" + number(d.dims[1]) +
                                    ", and the link names no row of it.");
            }
            if (*row >= d.dims[0]) {
                throw DataLinkError(said + ", which has " + number(d.dims[0]) + " rows, and the link names row " + number(*row) +
                                    " (from 0).");
            }
            width = d.dims[1];
            first = *row * width;
        } else {
            if (row && *row != 0) throw DataLinkError(said + ", which has one dimension, and the link names row " + number(*row) + " of it.");
            width = d.values.size();
        }
        // Counted as signed numbers, as the other engines count them: a start past the end leaves
        // a count below nothing, which the message says as it is.
        const long long start = static_cast<long long>(whole(link, "start", said).value_or(0));
        const std::optional<std::uint64_t> asked = whole(link, "count", said);
        const long long w = static_cast<long long>(width);
        const long long count = asked ? static_cast<long long>(*asked) : w - start;
        if (start > w || count < 1 || start + count > w) {
            std::ostringstream msg;
            msg << said << ", which has " << width << " values" << (d.dims.size() == 2 ? " a row" : "") << ", and the link asks for "
                << count << " from value " << start << " (from 0).";
            throw DataLinkError(msg.str());
        }
        const auto from = d.values.begin() + static_cast<std::ptrdiff_t>(first + static_cast<std::uint64_t>(start));
        l.spec.set("values", Json::array(std::vector<double>(from, from + static_cast<std::ptrdiff_t>(count))));
    }
    return static_cast<int>(found.size());
}

}  // namespace kompartment::datalinks
