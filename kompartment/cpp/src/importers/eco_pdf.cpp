#include "importers/eco_pdf.hpp"

#include <cmath>
#include <limits>
#include <map>
#include <vector>

#include "importers/eco_maps.hpp"
#include "util/jsnum.hpp"

namespace kompartment::eco {

namespace {

struct Kind {
    const char* id;
    const char* name;
    std::vector<const char*> params;
};

// The kinds a distribution can be, in the order the application lists them: each with the
// name its expression is written with and its parameters.
const std::vector<Kind>& kinds() {
    static const std::vector<Kind> k = {
        {"unif", "unif", {"min", "max"}},
        {"triang", "triang", {"min", "max", "mode"}},
        {"dtriang", "dtriang", {"min", "max", "mode"}},
        {"norm", "norm", {"mean", "sd"}},
        {"logu", "logu", {"min", "max"}},
        {"logt", "logt", {"min", "max", "mode"}},
        {"logdt", "logdt", {"min", "max", "mode"}},
        {"Logn4", "logn", {"gm", "gsd"}},
        {"logn", "logn", {"mean", "sd"}},
        {"logn5", "logn", {"p1", "x1", "p2", "x2"}},
        {"pg", "pg", {}},
    };
    return k;
}

const Kind* meta(std::string_view id) {
    for (const Kind& k : kinds())
        if (id == k.id) return &k;
    return nullptr;
}

// The bytes [a, b) of `s` trimmed, as a view.
std::string_view trim_view(std::string_view s, std::size_t a, std::size_t b) {
    if (b < a) return std::string_view();
    auto [x, y] = js_trim_range(s, a, b);
    return s.substr(x, y - x);
}

// A number, or none for nothing, an empty string or what is not a finite number.
std::optional<double> pdf_num(const std::optional<std::string_view>& v) {
    if (!v || v->empty()) return std::nullopt;
    const double n = pdf_number(*v);
    if (!std::isfinite(n)) return std::nullopt;
    return n;
}

Json num_json(const std::optional<double>& v) { return v ? Json(*v) : Json(); }

}  // namespace

double pdf_number(std::string_view s) {
    auto [a, b] = js_trim_range(s, 0, s.size());
    if (b <= a) return 0.0;
    const std::string_view t = s.substr(a, b - a);
    if (t.size() >= 3 && t[0] == '0') {
        const char p = t[1];
        const int base = (p == 'x' || p == 'X') ? 16 : (p == 'o' || p == 'O') ? 8 : (p == 'b' || p == 'B') ? 2 : 0;
        if (base != 0) {
            bool ok = true;
            for (std::size_t k = 2; k < t.size(); k++) {
                const unsigned char c = static_cast<unsigned char>(t[k]);
                const int v = is_ascii_digit(c) ? c - '0' : (c >= 'a' && c <= 'f') ? c - 'a' + 10 : (c >= 'A' && c <= 'F') ? c - 'A' + 10 : 99;
                if (v >= base) {
                    ok = false;
                    break;
                }
            }
            if (ok) return radix_to_double(t.substr(2), base);
        }
    }
    if (!is_js_decimal(t)) return std::numeric_limits<double>::quiet_NaN();
    return parse_decimal(t);
}

std::optional<Json> parse_pdf(std::string_view expr, std::string_view function_name) {
    const std::string text = js_trim(expr);
    if (text.empty()) return std::nullopt;
    // `name<spaces>(body)<spaces>` to the end: the text is trimmed, so it ends with the closing
    // bracket.
    const std::size_t n = text.size();
    auto byte = [&](std::size_t i) { return static_cast<unsigned char>(text[i]); };
    if (!(is_alpha(byte(0)) || byte(0) == '_')) return std::nullopt;
    std::size_t k = 1;
    while (k < n && is_ident_char(byte(k))) k++;
    const std::string name = text.substr(0, k);
    while (k < n) {
        const std::size_t sp = js_space_bytes(text, k, n);
        if (sp == 0) break;
        k += sp;
    }
    if (!(k < n && text[k] == '(')) return std::nullopt;
    if (!(n >= k + 2 && text[n - 1] == ')')) return std::nullopt;

    // Commas separate arguments; a list's own values are separated by `;`.
    std::map<std::string, std::string_view> args;
    std::vector<std::string> bare;
    const std::string_view tv(text);
    std::size_t p = k + 1;        // the body is bytes [k + 1, n - 1)
    const std::size_t stop = n - 1;
    while (true) {
        const std::size_t q = tv.find(',', p);
        const bool last = q == std::string_view::npos || q >= stop;
        const std::size_t e = last ? stop : q;   // this piece is [p, e)
        const std::size_t at = tv.substr(0, e).find('=', p);
        if (at == std::string_view::npos) {
            const std::string_view word = trim_view(tv, p, e);
            if (!word.empty()) bare.emplace_back(word);
        } else {
            args[std::string(trim_view(tv, p, at))] = trim_view(tv, at + 1, e);
        }
        if (last) break;
        p = q + 1;
    }
    auto get = [&](const char* key) -> std::optional<std::string_view> {
        auto it = args.find(key);
        if (it == args.end()) return std::nullopt;
        return it->second;
    };
    auto has = [&](const char* key) {
        if (args.count(key)) return true;
        for (const auto& w : bare)
            if (w == key) return true;
        return false;
    };

    std::string kind;
    if (meta(function_name)) {
        kind = std::string(function_name);
    } else if (name == "logn") {
        kind = (has("gm") || has("gsd")) ? "Logn4" : (has("p1") || has("x1")) ? "logn5" : "logn";
    } else {
        for (const Kind& m : kinds())
            if (name == m.name) {
                kind = m.id;
                break;
            }
    }
    if (kind.empty()) return std::nullopt;

    const std::optional<double> pos = pdf_num(get("pos"));
    Json params = Json::object();
    Json spec = Json::object();
    spec.set("kind", Json(kind));
    spec.set("params", params);
    spec.set("values", Json());
    spec.set("trmin", num_json(pdf_num(get("trmin"))));
    spec.set("trmax", num_json(pdf_num(get("trmax"))));
    spec.set("pmin", num_json(pdf_num(get("pmin"))));
    spec.set("pmax", num_json(pdf_num(get("pmax"))));
    {
        std::optional<std::string_view> g = get("group");
        Json group;
        if (g) {
            auto [a, b] = js_trim_range(*g, 0, g->size());
            if (b > a) group = Json(std::string(g->substr(a, b - a)));
        }
        spec.set("group", group);
    }
    {
        std::optional<std::string_view> inorder = get("inorder");
        spec.set("inorder", Json(!(inorder && *inorder == "false")));
    }
    spec.set("pos", pos ? Json(*pos) : Json(0));
    for (const char* name_ : meta(kind)->params) params.set(name_, num_json(pdf_num(get(name_))));
    if (kind == "pg") {
        std::vector<double> values;
        std::optional<std::string_view> raw = get("values");
        if (raw && !raw->empty()) {
            std::size_t a = 0;
            const std::size_t b = raw->size();
            while (true) {
                const std::size_t q = raw->find(';', a);
                const std::size_t end = q == std::string_view::npos ? b : q;
                // What is no number is left out, and so is what a `;` at the end leaves, or two
                // together: read as a number it would be nought.
                const std::string_view piece = trim_view(*raw, a, end);
                const double v = piece.empty() ? NAN : pdf_number(piece);
                if (std::isfinite(v)) values.push_back(v);
                if (q == std::string_view::npos) break;
                a = q + 1;
            }
        }
        spec.set("values", Json::array(values));
    }
    return spec;
}

Json from_percent(const Json& spec) {
    if (!(spec.get("kind") == "logn5")) return spec;
    Json out = spec.copy();
    Json params = out.get("params");
    for (const char* key : {"p1", "p2"}) {
        const Json& v = params.get(key);
        if (v.is_number()) params.set(key, Json(pdf_number(js_to_precision(v.as_double() / 100, 15))));
    }
    return out;
}

namespace {

struct Classic {
    const char* kind;
    const char* expr;
    std::vector<const char*> params;
};

// The distributions Ecolego wrote with their numbers in order, by every name its reader knows
// them by: the kind this tool reads, the family Ecolego 6 spells it with, and its parameters in
// Ecolego's order -- a number each, but for a list's values, whether it is taken in order and
// where it starts. Ecolego's other families are not here; this tool has no kind for them.
// `CLASSIC_PDF` in src/io/eco.js.
const Classic* classic_class(std::string_view name) {
    static const std::vector<std::pair<std::vector<const char*>, Classic>> table = {
        {{"unif", "uniform"}, {"unif", "unif", {"min", "max"}}},
        {{"triang", "triangular"}, {"triang", "triang", {"min", "max", "mode"}}},
        {{"norm", "normal"}, {"norm", "norm", {"mean", "sd"}}},
        {{"logu", "loguniform", "logunif"}, {"logu", "logu", {"min", "max"}}},
        {{"logt", "logtriangular", "logtriang"}, {"logt", "logt", {"min", "max", "mode"}}},
        {{"Logn4", "lognormal4", "lognorm4"}, {"Logn4", "logn", {"gm", "gsd"}}},
        {{"logn", "lognormal", "lognorm"}, {"logn", "logn", {"mean", "sd"}}},
        {{"logn5"}, {"logn5", "logn", {"p1", "x1", "p2", "x2"}}},
        {{"pg"}, {"pg", "pg", {"values", "inorder", "pos"}}},
    };
    for (const auto& [names, cls] : table)
        for (const char* n : names)
            if (name == n) return &cls;
    return nullptr;
}

// A string `Number()` reads as a number, the infinities included.
bool is_number_text(std::string_view t) { return !t.empty() && !std::isnan(pdf_number(t)); }

// A list's values: Ecolego splits them at spaces as well as at `;`.
std::vector<std::string> classic_values(std::string_view t) {
    std::vector<std::string> out;
    std::size_t a = 0;
    while (true) {
        const std::size_t q = t.find_first_of(" ;", a);
        const std::size_t e = q == std::string_view::npos ? t.size() : q;
        std::string v = js_trim(t.substr(a, e - a));
        if (!v.empty()) out.push_back(std::move(v));
        if (q == std::string_view::npos) break;
        a = q + 1;
    }
    return out;
}

// A whole number as Ecolego's `Integer.parseInt` reads one here: a sign, then digits.
bool is_integer_text(std::string_view t) {
    std::size_t k = (!t.empty() && (t[0] == '+' || t[0] == '-')) ? 1 : 0;
    if (k >= t.size()) return false;
    for (; k < t.size(); k++)
        if (!is_ascii_digit(static_cast<unsigned char>(t[k]))) return false;
    return true;
}

}  // namespace

ClassicPdf classic_pdf(std::string_view text_in) {
    ClassicPdf out;
    const std::string text = js_trim(text_in);
    const std::size_t n = text.size();
    if (n == 0) return out;
    auto byte = [&](std::size_t i) { return static_cast<unsigned char>(text[i]); };
    if (!(is_alpha(byte(0)) || byte(0) == '_')) return out;
    std::size_t k = 1;
    while (k < n && is_ident_char(byte(k))) k++;
    const Classic* cls = classic_class(std::string_view(text).substr(0, k));
    if (!cls) return out;
    while (k < n) {
        const std::size_t sp = js_space_bytes(text, k, n);
        if (sp == 0) break;
        k += sp;
    }
    if (!(k < n && text[k] == '(')) return out;
    if (!(n >= k + 2 && text[n - 1] == ')')) return out;

    std::vector<std::string> pieces;
    const std::string_view body = std::string_view(text).substr(k + 1, n - 1 - (k + 1));
    for (std::size_t a = 0;;) {
        const std::size_t q = body.find(',', a);
        const std::size_t e = q == std::string_view::npos ? body.size() : q;
        pieces.push_back(js_trim(body.substr(a, e - a)));
        if (q == std::string_view::npos) break;
        a = q + 1;
    }
    const bool is_list = std::string_view(cls->kind) == "pg";
    for (std::size_t i = 0; i < pieces.size(); i++) {
        const std::string& p = pieces[i];
        if (p.empty()) continue;
        if (is_list && i == 0) {
            for (const std::string& v : classic_values(p))
                if (!is_number_text(v)) return out;
        } else if (is_list && i == 1) {
            if (!(ascii_ieq(p, "true") || ascii_ieq(p, "false"))) return out;
        } else if (is_list && i == 2) {
            if (!is_integer_text(p)) return out;
        } else if (!is_number_text(p)) {
            return out;
        }
    }
    const std::size_t np = cls->params.size();
    if (pieces.size() > np + 2) {
        out.form = ClassicPdf::Form::refused;
        return out;
    }
    std::string named;
    auto add = [&](const std::string& part) {
        if (!named.empty()) named += ',';
        named += part;
    };
    for (std::size_t i = 0; i < np; i++) {
        const std::string p = i < pieces.size() ? pieces[i] : std::string();
        const std::string key = cls->params[i];
        if (p.empty()) {
            add(key);
        } else if (is_list && i == 0) {
            std::string joined;
            for (const std::string& v : classic_values(p)) {
                if (!joined.empty()) joined += ';';
                joined += v;
            }
            add("values=" + joined);
        } else if (is_list && i == 1) {
            add(std::string("inorder=") + (ascii_ieq(p, "true") ? "true" : "false"));
        } else {
            add(key + "=" + p);
        }
    }
    if (np < pieces.size() && !pieces[np].empty()) add("trmin=" + pieces[np]);
    if (np + 1 < pieces.size() && !pieces[np + 1].empty()) add("trmax=" + pieces[np + 1]);
    out.form = ClassicPdf::Form::read;
    out.expr = std::string(cls->expr) + "(" + named + ")";
    out.kind = cls->kind;
    return out;
}

}  // namespace kompartment::eco
