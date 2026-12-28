#include "model/modelshape.hpp"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <unordered_map>
#include <utility>

#include "util/jsnum.hpp"

namespace kompartment {

namespace {

/// What a value may be. `Either` is one of several (`of`); in a `List` every item is `of[0]`,
/// `item` is what one is called, and `gaps` says that one may be missing; a `Map` is an object
/// with keys of the model's own, where every value is `of[0]`; and `Keys` is an object with the
/// format's `keys`, under their older spellings as well.
struct Shape {
    enum class Kind { Plain, Text, Any, Either, List, Map, Keys };
    using Ref = std::shared_ptr<const Shape>;

    Kind kind = Kind::Any;
    std::vector<Ref> of;
    std::unordered_map<std::string, Ref> keys;
    std::string item;
    bool gaps = false;
    std::string wanted = "an object in braces";   // how a sentence says what belongs there
    std::string called;                           // and what it is on its own
};

Shape::Ref read_shape(const Json& table, const JObject& renamed) {
    using Kind = Shape::Kind;
    auto s = std::make_shared<Shape>();
    if (table.is_string()) {
        s->kind = table == "plain" ? Kind::Plain : table == "text" ? Kind::Text : Kind::Any;
        if (s->kind == Kind::Plain) s->wanted = "a plain value";
        if (s->kind == Kind::Text) s->wanted = "a text";
    } else if (table.has("either")) {
        s->kind = Kind::Either;
        std::vector<std::string> said;
        s->wanted.clear();
        for (const Json& t : table.get("either").arr()) {
            s->of.push_back(read_shape(t, renamed));
            const std::string& one = s->of.back()->wanted;
            if (std::find(said.begin(), said.end(), one) != said.end()) continue;
            s->wanted += (said.empty() ? "" : " or ") + one;
            said.push_back(one);
        }
    } else if (table.has("list")) {
        s->kind = Kind::List;
        s->of.push_back(read_shape(table.get("list"), renamed));
        if (table.get("item").is_string()) s->item = table.get("item").as_string();
        s->gaps = s->of[0]->kind == Kind::Plain || table.get("gaps") == Json(true);
        s->wanted = "a list";
    } else if (table.has("map")) {
        s->kind = Kind::Map;
        s->of.push_back(read_shape(table.get("map"), renamed));
    } else {
        s->kind = Kind::Keys;
        for (const auto& [key, t] : table.get("keys").obj()) s->keys.emplace(key, read_shape(t, renamed));
        for (const auto& [old, now] : renamed) {
            const auto found = s->keys.find(now.as_string());
            if (found == s->keys.end()) continue;
            const Shape::Ref same = found->second;
            s->keys.emplace(old, same);
        }
    }
    s->called = table.get("what").is_string() ? table.get("what").as_string() : s->wanted;
    return s;
}

const Shape& model_shape() {
    static const Shape::Ref shape = [] {
        const Json table = parse_json(modelshape_data::TABLE);
        return read_shape(table, table.get("renamed").obj());
    }();
    return *shape;
}

bool is_plain(const Json& v) { return !v.is_array() && !v.is_object(); }

/// Whether `v` is the kind of thing that belongs at `s`, its inside aside.
bool fits(const Json& v, const Shape& s) {
    switch (s.kind) {
        case Shape::Kind::Plain: return is_plain(v);
        case Shape::Kind::Text: return v.is_null() || v.is_string();
        case Shape::Kind::Any: return true;
        case Shape::Kind::Either: return std::any_of(s.of.begin(), s.of.end(), [&](const Shape::Ref& one) { return fits(v, *one); });
        case Shape::Kind::List: return v.is_array();
        case Shape::Kind::Map:
        case Shape::Kind::Keys: return v.is_object();
    }
    return true;
}

/// A key JavaScript takes for an array index: `0` or digits without a leading zero, below 2^32 - 1.
bool is_array_index(const std::string& k) {
    if (k.empty() || k.size() > 10 || (k.size() > 1 && k[0] == '0')) return false;
    if (!std::all_of(k.begin(), k.end(), [](char c) { return c >= '0' && c <= '9'; })) return false;
    return std::stoull(k) < 4294967295ULL;
}

/// An object's keys and values in the order JavaScript lists them: the keys that are whole numbers
/// first, rising, and then the rest as they stand.
std::vector<const JObject::Item*> js_ordered(const JObject& o) {
    std::vector<const JObject::Item*> out;
    out.reserve(o.size());
    bool whole = false;
    for (const auto& item : o) {
        out.push_back(&item);
        whole = whole || is_array_index(item.first);
    }
    const auto at = [](const JObject::Item* item) { return is_array_index(item->first) ? std::stoull(item->first) : UINT64_MAX; };
    if (whole) std::stable_sort(out.begin(), out.end(), [&](const auto* a, const auto* b) { return at(a) < at(b); });
    return out;
}

/// What a value is, for a sentence.
std::string found(const Json& v) {
    if (v.is_null()) return "empty (null)";
    if (v.is_array()) return "a list";
    if (v.is_object()) return "an object in braces";
    if (v.is_string()) return v.as_string().empty() ? "an empty text" : "a text";
    if (v.is_bool()) return v.as_bool() ? "true" : "false";
    return "a number";
}

/// One look through a file, for at most `most` places where a value is not what belongs there.
class Look {
public:
    explicit Look(std::size_t most) : most_(most) {}

    std::vector<std::string> problems;

    void at(const Json& v, const Shape& s) {
        if (problems.size() >= most_) return;
        if (s.kind == Shape::Kind::Either) {
            const auto one = std::find_if(s.of.begin(), s.of.end(), [&](const Shape::Ref& o) { return fits(v, *o); });
            if (one == s.of.end()) say(v, s.called);
            else at(v, **one);
        } else if (!fits(v, s)) {
            say(v, s.called);
        } else if (s.kind == Shape::Kind::List) {
            const Shape& of = *s.of[0];
            const JArray& items = v.arr();
            for (std::size_t i = 0; i < items.size(); i++) {
                const Json& x = items[i];
                // A plain value in a list may be left empty; a block may not.
                if (s.gaps && is_plain(x)) continue;
                path_.push_back({nullptr, i, &x.get("name"), &s.item});
                if (x.is_null()) say(x, s.item.empty() ? of.wanted : s.item);
                else at(x, of);
                path_.pop_back();
            }
        } else if (s.kind == Shape::Kind::Keys ? !s.keys.empty() : s.kind == Shape::Kind::Map && s.of[0]->kind != Shape::Kind::Any) {
            for (const JObject::Item* item : js_ordered(v.obj())) {
                const auto& [key, x] = *item;
                // Left empty is as good as left out, wherever a key is optional; all are.
                if (x.is_null()) continue;
                const Shape* of = nullptr;
                if (s.kind == Shape::Kind::Map) {
                    of = s.of[0].get();
                } else if (const auto it = s.keys.find(key); it != s.keys.end()) {
                    of = it->second.get();
                }
                if (!of || (of->kind == Shape::Kind::Plain && is_plain(x))) continue;
                path_.push_back({&key, 0, nullptr, nullptr});
                at(x, *of);
                path_.pop_back();
            }
        }
    }

private:
    /// One step into the file: into a key, or to an item of a list, with the name that has, if
    /// any, and what the list's items are called.
    struct Step {
        const std::string* key;
        std::size_t at;
        const Json* name;
        const std::string* item;

        /// What a list of plain values holds is told of by its number, whatever name it has.
        std::string own_name() const {
            return item && !item->empty() && name && name->is_string() ? std::string(js_trim(name->as_string())) : std::string();
        }
    };

    void say(const Json& v, const std::string& wanted) {
        if (problems.size() < most_) problems.push_back(place() + " is " + found(v) + ", and should be " + wanted);
    }

    /// Where the look is, in words: the innermost thing with a name, and what is under it.
    std::string place() const {
        if (path_.empty()) return "the file";
        // From the last step that has a name of its own.
        std::size_t from = path_.size();
        while (from > 0 && path_[from - 1].own_name().empty()) from--;
        std::vector<std::string> parts;
        if (from > 0) {
            const Step& step = path_[from - 1];
            std::string item = *step.item;
            if (item.rfind("a ", 0) == 0) item = "the " + item.substr(2);
            else if (item.rfind("an ", 0) == 0) item = "the " + item.substr(3);
            parts.push_back(item + " " + step.own_name());
        }
        const std::size_t outer = parts.size();
        for (std::size_t i = from; i < path_.size(); i++) {
            const Step& step = path_[i];
            const std::string number = "number " + std::to_string(step.at + 1);
            if (step.key) parts.push_back("“" + *step.key + "”");
            else if (parts.size() > outer) parts.back() = number + " in " + parts.back();
            else parts.push_back(number);
        }
        std::string out;
        for (auto it = parts.rbegin(); it != parts.rend(); ++it) out += (out.empty() ? "" : " of ") + *it;
        return out;
    }

    std::vector<Step> path_;
    std::size_t most_;
};

}  // namespace

std::vector<std::string> shape_problems(const Json& raw, std::size_t most) {
    Look look(most);
    look.at(raw, model_shape());
    return std::move(look.problems);
}

void check_shape(const Json& raw, const std::string& what) {
    constexpr std::size_t MOST = 100, SHOWN = 4;
    std::vector<std::string> problems = shape_problems(raw, MOST);
    if (problems.empty()) return;
    std::string message = what + " does not have the form of a model: ";
    for (std::size_t i = 0; i < std::min(problems.size(), SHOWN); i++) message += (i ? "; " : "") + problems[i];
    if (problems.size() > SHOWN) message += "; and " + (problems.size() >= MOST ? std::string("many") : std::to_string(problems.size() - SHOWN)) + " more";
    throw ModelShapeError(message + ".", std::move(problems));
}

}  // namespace kompartment
