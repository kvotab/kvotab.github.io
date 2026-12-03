// Lists of values kept in a data file beside the model (io/datalinks.hpp, io/hdf5read.hpp), on
// the files the application's and the Python package's tests read, with their answers and their
// words: ../test/fixtures/data-links.h5 (h5py's own dialect: symbol-table groups, a chunked,
// shuffled and deflated matrix, float32, big-endian integers, text, three dimensions),
// data-links-latest.h5 (HDF5 1.10's, which this reads in part and says so) and data-links-v108.h5
// (HDF5 1.8's version 2 filter pipelines). Then SHA-256 on known digests, the project's refusal of
// a model whose lists nobody read, and a probabilistic run of a model with its lists written out
// against the same model with them in a data file this engine's own writer wrote: the same to
// the bit.

#include <cmath>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <map>
#include <memory>
#include <string>
#include <vector>

#include "check.hpp"
#include "engine/builder.hpp"
#include "engine/probabilistic.hpp"
#include "engine/project.hpp"
#include "engine/runlog.hpp"
#include "engine/runner.hpp"
#include "engine/system.hpp"
#include "io/datalinks.hpp"
#include "io/hdf5.hpp"
#include "io/hdf5read.hpp"
#include "util/json.hpp"
#include "util/sha256.hpp"

using namespace kompartment;
namespace fs = std::filesystem;

namespace {

const std::string FIXTURES = std::string(KOMPARTMENT_REPO) + "/test/fixtures";
const std::string SHA = "deed7f03549ccb45e0fc1671ef7dc09a344c2c2265b5f59a08ce92f08ea10a32";

Json list_of(Json values) {
    return Json::object({{"kind", Json("pg")}, {"params", Json::object()}, {"values", std::move(values)}, {"trmin", Json()},
                         {"trmax", Json()}, {"inorder", Json(true)}, {"pos", Json(0)}});
}

Json model_with(const std::string& link_json, const std::string& sha = SHA) {
    Json m = Json::object();
    m.set("data_file", Json::object({{"path", Json("data-links.h5")}, {"sha256", Json(sha)}}));
    Json p = Json::object({{"name", Json("p0")}, {"value", Json(1)}, {"index_lists", Json::array()},
                           {"pdf", list_of(parse_json(link_json))}});
    m.set("parameters", Json::array({p}));
    return m;
}

std::vector<double> read(const std::string& link_json) {
    Json m = model_with(link_json);
    datalinks::resolve(m, FIXTURES);
    std::vector<double> out;
    for (const Json& v : m.get("parameters")[0].get("pdf").get("values").arr()) out.push_back(v.as_double());
    return out;
}

bool same(const std::vector<double>& a, const std::vector<double>& b) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); i++)
        if (!check::same_bits(a[i], b[i])) return false;
    return true;
}

std::string refusal(Json m) {
    try {
        datalinks::resolve(m, FIXTURES);
    } catch (const datalinks::DataLinkError& e) {
        return e.what();
    }
    return "(read)";
}

void test_sha256() {
    CHECK_EQ(sha256_hex(""), std::string("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"));
    CHECK_EQ(sha256_hex("abc"), std::string("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"));
    // 56 bytes: the length no longer fits in the block, so the padding takes a second one.
    CHECK_EQ(sha256_hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
             std::string("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"));
    CHECK_EQ(sha256_hex(std::string(1000000, 'a')), std::string("cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"));
    CHECK_EQ(sha256_hex(check::read_file(FIXTURES + "/data-links.h5")), SHA);
}

void test_the_fixture() {
    const double f32[] = {static_cast<double>(0.1f), static_cast<double>(0.2f), static_cast<double>(0.3f)};
    CHECK(same(read(R"({"h5": "/samples/a"})"), {1, 2, 3, 4, 5, 6, 7, 8}));
    CHECK(same(read(R"({"h5": "samples/m", "row": 2})"), {30.5, 31.5, 32.5, 33.5, 34.5}));
    CHECK(same(read(R"({"h5": "/samples/m", "row": 1, "start": 1, "count": 3})"), {21.5, 22.5, 23.5}));
    CHECK(same(read(R"({"h5": "/samples/f32"})"), {f32[0], f32[1], f32[2]}));
    CHECK(same(read(R"({"h5": "/samples/i32be"})"), {-2, 7, 40000}));
    CHECK(same(read(R"({"h5": "/samples/raw", "start": 1})"), {4, 6, 5.5}));
    CHECK(same(read(R"({"h5": "/samples/gap"})"), {1, std::nan(""), 3}));
    CHECK(same(read(R"({"h5": "/parameters/NF.Kd/values", "row": 1})"), {3e-3, 4e-3}));

    const std::string at = "p0: its list is ";
    const std::vector<std::pair<Json, std::string>> refusals = {
        {model_with(R"({"h5": "/samples/nothing"})"), at + "/samples/nothing in data-links.h5, which holds no such dataset."},
        {model_with(R"({"h5": "/samples/text"})"), at + "/samples/text in data-links.h5, which holds text, not numbers."},
        {model_with(R"({"h5": "/samples/cube"})"),
         at + "/samples/cube in data-links.h5, which could not be read: is 2\xc3\x97" "2\xc3\x97" "2, and this reads one or two dimensions."},
        {model_with(R"({"h5": "/samples/m"})"), at + "/samples/m in data-links.h5, which is 3\xc3\x97" "5, and the link names no row of it."},
        {model_with(R"({"h5": "/samples/m", "row": 3})"),
         at + "/samples/m in data-links.h5, which has 3 rows, and the link names row 3 (from 0)."},
        {model_with(R"({"h5": "/samples/a", "row": 1})"),
         at + "/samples/a in data-links.h5, which has one dimension, and the link names row 1 of it."},
        {model_with(R"({"h5": "/samples/a", "start": 6, "count": 3})"),
         at + "/samples/a in data-links.h5, which has 8 values, and the link asks for 3 from value 6 (from 0)."},
        {model_with(R"({"h5": "/samples/a", "count": 0})"),
         at + "/samples/a in data-links.h5, which has 8 values, and the link asks for 0 from value 0 (from 0)."},
        {model_with(R"({"h5": "/samples/a", "start": 9})"),
         at + "/samples/a in data-links.h5, which has 8 values, and the link asks for -1 from value 9 (from 0)."},
        {model_with(R"({"h5": "/samples/a", "start": -1})"),
         at + "/samples/a in data-links.h5, and its start is -1, which is not a whole number of at least 0."},
        {model_with(R"({"h5": "/samples/a", "row": 0.5})"),
         at + "/samples/a in data-links.h5, and its row is 0.5, which is not a whole number of at least 0."},
        {model_with(R"({"h5": "/samples/a"})", std::string(64, '0')),
         "data-links.h5 is not the data file this model was saved with: its SHA-256 is " + SHA + ", and the model names " +
             std::string(64, '0') + "."},
    };
    for (const auto& [m, want] : refusals) CHECK_MSG(refusal(m) == want, refusal(m) + "\n   wanted " + want);

    Json unnamed = model_with(R"({"h5": "/samples/a"})");
    unnamed.erase("data_file");
    CHECK_EQ(refusal(unnamed), std::string("p0: its list is kept in a data file (/samples/a), and the model names none (data_file)."));
    Json bad_sha = model_with(R"({"h5": "/samples/a"})");
    bad_sha.set("data_file", Json::object({{"path", Json("x.h5")}, {"sha256", Json("abc")}}));
    CHECK_EQ(refusal(bad_sha), std::string("The model's data_file gives \"abc\" as the file's SHA-256, which is 64 hexadecimal digits."));
    Json nowhere = model_with(R"({"h5": "/samples/a"})");
    nowhere.set("data_file", Json::object({{"path", Json("nowhere.h5")}}));
    CHECK_MSG(refusal(nowhere).rfind("The model keeps lists of values in nowhere.h5, which is not there: ", 0) == 0, refusal(nowhere));

    // Where the lists are, in the order every engine walks them.
    Json where_model = parse_json(R"({
        "parameters": [{"name": "Kd", "system": "NF", "pdf": {"kind": "pg", "values": [1]},
                        "entries": [{"index": {"R": "Cs", "S": "DSI"}, "pdf": {"kind": "pg", "values": [2]}}]}],
        "lookups": [{"name": "Q", "points": [[0, 1, {"kind": "pg", "values": [3]}], [10, 2], {"x": 20, "y": 3, "pdf": {"kind": "pg", "values": [4]}}],
                     "entries": [{"index": {"R": "I"}, "points": [[5, 1, {"kind": "pg", "values": [5]}]]}]}],
        "expressions": [{"name": "e", "equation": "1", "pdf": {"kind": "pg", "values": [6]}}]})");
    std::string where;
    for (const datalinks::List& l : datalinks::lists(where_model)) where += (where.empty() ? "" : " | ") + l.where;
    CHECK_EQ(where, std::string("e | NF.Kd | NF.Kd [Cs, DSI] | Q @ 0 | Q @ 20 | Q [I] @ 5"));
}

void test_the_newer_dialects() {
    hdf5read::File latest(check::read_file(FIXTURES + "/data-links-latest.h5"));
    const hdf5read::Found plain = latest.find("/plain");
    CHECK(plain.kind == hdf5read::Found::Kind::Dataset && same(plain.dataset.values, {1.5, 2.5, 3.5}));
    const hdf5read::Found chunked = latest.find("/chunked");
    CHECK(chunked.kind == hdf5read::Found::Kind::Problem &&
          chunked.problem == std::string("is stored with ") + hdf5read::VERSION_4_CHUNKS + ", which this reader does not open.");
    const hdf5read::Found dense = latest.find("/dense/d3");
    CHECK(dense.kind == hdf5read::Found::Kind::Problem && dense.problem == hdf5read::DENSE_LINKS);
    // As the link says it.
    Json m = model_with(R"({"h5": "/dense/d3", "row": 0})");
    m.set("data_file", Json::object({{"path", Json("data-links-latest.h5")}}));
    CHECK_EQ(refusal(m), std::string("p0: its list is /dense/d3 in data-links-latest.h5, which could not be read: ") + hdf5read::DENSE_LINKS);

    hdf5read::File v108(check::read_file(FIXTURES + "/data-links-v108.h5"));
    const hdf5read::Found c = v108.find("chunked");
    CHECK(c.kind == hdf5read::Found::Kind::Dataset && c.dataset.dims == std::vector<std::uint64_t>({2, 5}) &&
          same(c.dataset.values, {1, 2, 3, 4, 5, 6, 7, 8, 9, 10}));
    const hdf5read::Found f = v108.find("fletcher");
    CHECK(f.kind == hdf5read::Found::Kind::Dataset && same(f.dataset.values, {0.25, 0.5, 0.75}));
    CHECK(v108.find("nothing").kind == hdf5read::Found::Kind::Missing);
    CHECK(v108.find("/").kind == hdf5read::Found::Kind::Missing);   // the root is a group

    bool refused = false;
    try {
        hdf5read::File no("not an HDF5 file at all");
    } catch (const hdf5read::HDF5ReadError& e) {
        refused = std::string(e.what()) == "This is not an HDF5 file \xe2\x80\x94 the signature is missing.";
    }
    CHECK(refused);
}

void test_the_unread_are_refused() {
    Json linked = parse_json(R"({
        "name": "unread", "data_file": {"path": "run7.h5"},
        "parameters": [{"name": "k", "value": 0.05, "index_lists": [],
                        "pdf": {"kind": "pg", "params": {}, "values": {"h5": "/parameters/k/values", "row": 0}, "inorder": true, "pos": 0}}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}],
        "transfers": [{"name": "out", "from": "A", "to": null, "rate": "k"}]})");
    std::string said;
    try {
        Project p(linked);
    } catch (const ValidationError& e) {
        said = e.what();
    }
    CHECK_MSG(said.rfind("1 list of values is kept in run7.h5 (k, first), which has not been read", 0) == 0, said);
}

// As the application's test 'a model written with its lists in a data file runs as the one with
// its lists written out' and the Python package's RunsAgree.
Json sampled_model(int R) {
    long long seed = 9;
    auto next = [&] {
        seed = (seed * 16807) % 2147483647;
        return static_cast<double>(seed) / 2147483647;
    };
    auto draws = [&](double centre) {
        Json out = Json::array();
        for (int i = 0; i < R; i++) out.push(Json(centre * std::exp(next() - 0.5)));
        return out;
    };
    Json m = parse_json(R"({
        "name": "lists",
        "simulation": {"start_time": 0, "end_time": 60, "output_points": 7, "spacing": "linear", "solver": "ndf",
                       "rtol": 1e-9, "abstol": 1e-13, "time_unit": "year"},
        "index_lists": [{"name": "Paths", "indices": [{"name": "p1", "enabled": true}, {"name": "p2", "enabled": true}]}],
        "parameters": [{"name": "k", "unit": "1/year", "value": 0.05, "index_lists": []},
                       {"name": "share", "value": 0.5, "index_lists": ["Paths"],
                        "entries": [{"index": {"Paths": "p1"}, "value": 0.5}, {"index": {"Paths": "p2"}, "value": 0.25}]}],
        "lookups": [{"name": "g", "interpolation": "linear", "index_lists": [], "points": [[0, 1], [30, 1.5], [60, 2]]}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": ["Paths"]}, {"name": "B", "initial": "0", "index_lists": ["Paths"]}],
        "transfers": [{"name": "out", "from": "A", "to": "B", "rate": "k * g * share", "index_lists": ["Paths"]}]})");
    m["simulation"].set("iterations", Json(R));
    // In the order the other tests draw them: k, share's two entries, then the table's two points.
    m["parameters"][0].set("pdf", list_of(draws(0.05)));
    m["parameters"][1]["entries"][0].set("pdf", list_of(draws(0.5)));
    m["parameters"][1]["entries"][1].set("pdf", list_of(draws(0.25)));
    m["lookups"][0]["points"][0].push(list_of(draws(1)));
    m["lookups"][0]["points"][2].push(list_of(draws(2)));
    return m;
}

void test_a_run_is_the_same() {
    const int R = 12;
    const Json written = sampled_model(R);
    Json linked = written.copy();
    // A block's lists as the rows of one dataset, as the Python package lays a block out.
    auto root = h5_group();
    auto rows = [&](const std::vector<std::string>& path, std::vector<Json> specs) {
        std::vector<double> flat;
        for (Json& s : specs)
            for (const Json& v : s.get("values").arr()) flat.push_back(v.as_double());
        h5_put(*root, path, h5_dataset(flat, H5Type::F64, {}, std::vector<Json>{Json(static_cast<long long>(specs.size())), Json(R)}));
        std::string at;
        for (const std::string& p : path) at += "/" + p;
        for (std::size_t k = 0; k < specs.size(); k++) specs[k].set("values", Json::object({{"h5", Json(at)}, {"row", Json(static_cast<long long>(k))}}));
    };
    rows({"parameters", "k", "values"}, {linked["parameters"][0].get("pdf")});
    rows({"parameters", "share", "values"}, {linked["parameters"][1]["entries"][0].get("pdf"), linked["parameters"][1]["entries"][1].get("pdf")});
    rows({"lookups", "g", "values"}, {linked["lookups"][0]["points"][0][2], linked["lookups"][0]["points"][2][2]});
    const std::string bytes = write_hdf5(*root);
    const fs::path dir = fs::temp_directory_path() / ("kompartment-datalinks-" + std::to_string(std::rand()));
    fs::create_directories(dir);
    {
        std::ofstream out(dir / "lists.h5", std::ios::binary);
        out.write(bytes.data(), static_cast<std::streamsize>(bytes.size()));
    }
    linked.set("data_file", Json::object({{"path", Json("lists.h5")}, {"sha256", Json(sha256_hex(bytes))}}));
    CHECK_EQ(datalinks::resolve(linked, dir), 5);
    fs::remove_all(dir);

    ProbabilisticOptions o;
    o.iterations = R;
    o.seed = 3;
    o.threads = 1;
    const ProbabilisticResults a = run_probabilistic(std::make_shared<const Project>(written), o);
    const ProbabilisticResults b = run_probabilistic(std::make_shared<const Project>(linked), o);
    CHECK(!a.values.empty() && a.values.size() == b.values.size());
    bool equal = a.values.size() == b.values.size();
    for (std::size_t k = 0; equal && k < a.values.size(); k++) equal = same(a.values[k], b.values[k]);
    CHECK_MSG(equal, "the series of the two runs are not the same to the bit");
    CHECK_EQ(a.samples.inputs, std::size_t{5});
    CHECK(same(a.samples.data, b.samples.data));
}

// As the application's test 'a table read whole per realisation runs as the same table with a
// list on every point, and is no input', the Python package's TablesReadWholePerRealisation and
// the Julia package's.
Json curves_model(const Json& table, int R = 12) {
    Json m = parse_json(R"({
        "name": "curves",
        "simulation": {"start_time": 0, "end_time": 60, "output_points": 7, "spacing": "linear", "solver": "ndf",
                       "rtol": 1e-9, "abstol": 1e-13, "time_unit": "year"},
        "parameters": [{"name": "k", "unit": "1/year", "value": 0.05, "index_lists": [],
                        "pdf": {"kind": "unif", "params": {"min": 0.03, "max": 0.07}, "values": null, "trmin": null,
                                "trmax": null, "inorder": true, "pos": 0}}],
        "lookups": [{"name": "g", "interpolation": "linear", "index_lists": []}],
        "compartments": [{"name": "A", "initial": "1", "index_lists": []}, {"name": "B", "initial": "0", "index_lists": []}],
        "transfers": [{"name": "out", "from": "A", "to": "B", "rate": "k * g", "index_lists": []}]})");
    m["simulation"].set("iterations", Json(R));
    for (const auto& [k, v] : table.obj()) m["lookups"][0].set(k, v.copy());
    return m;
}

bool same_runs(const ProbabilisticResults& a, const ProbabilisticResults& b) {
    std::map<std::string, std::size_t> at;
    for (std::size_t k = 0; k < a.outputs.size(); k++) at[a.outputs[k].get("label").as_string()] = k;
    if (b.outputs.empty()) return false;
    for (std::size_t k = 0; k < b.outputs.size(); k++) {
        auto it = at.find(b.outputs[k].get("label").as_string());
        if (it == at.end() || !same(b.values[k], a.values[it->second])) return false;
    }
    return true;
}

void test_tables_read_per_realisation() {
    const int C = 5, R = 12;
    long long seed = 4;
    auto next = [&] {
        seed = (seed * 16807) % 2147483647;
        return static_cast<double>(seed) / 2147483647;
    };
    std::vector<double> at0, at60;
    for (int i = 0; i < C; i++) at0.push_back(0.5 + next());
    for (int i = 0; i < C; i++) at60.push_back(1.5 + next());
    Json rows = Json::array();
    for (int r = 0; r < C; r++) rows.push(Json::array({Json(at0[r]), Json(1.5), Json(at60[r])}));
    auto pts = [] { return parse_json("[[0, 1], [30, 1.5], [60, 2]]"); };
    auto listed = [](const std::vector<double>& v) {
        Json l = list_of(Json::array(v));
        l.set("pos", Json(2));
        return l;
    };
    Json on_points = pts();
    on_points[0].push(listed(at0));
    on_points[2].push(listed(at60));
    const Json per_point = curves_model(Json::object({{"points", on_points}}), R);
    const Json curves = curves_model(Json::object({{"points", pts()}, {"realisations", Json::object({{"values", rows}, {"pos", Json(2)}})}}), R);
    ProbabilisticOptions o;
    o.iterations = R;
    o.seed = 3;
    o.threads = 1;
    const ProbabilisticResults a = run_probabilistic(std::make_shared<const Project>(per_point), o);
    const ProbabilisticResults b = run_probabilistic(std::make_shared<const Project>(curves), o);
    CHECK_MSG(same_runs(a, b), "the curves do not run as a list on every point");
    // The table is no input: k is drawn as before, the points have no series.
    CHECK_EQ(a.inputs.size(), std::size_t{3});
    CHECK_EQ(b.inputs.size(), std::size_t{1});
    CHECK_EQ(b.plan.size(), std::size_t{1});
    CHECK_EQ(json_text(b.stats.get("tables"), 0), std::string(R"([{"name":"g","rows":5,"pos":2}])"));
    CHECK(!a.stats.has("tables"));
    bool logged = false;
    for (const std::string& line : probabilistic_log_lines(b))
        logged = logged || line == "  table g: a curve per realisation, from curve 3 of 5, back to the first after the last";
    CHECK_MSG(logged, "the run log does not name the table");
    {
        auto project = std::make_shared<const Project>(curves);
        System sys(project);
        bool series = false;
        for (const Json& out : outputs_of(sys, *project)) series = series || out.get("label").as_string().rfind("g [", 0) == 0;
        CHECK_MSG(!series, "a point of the table has a series");
    }

    // A model whose only uncertainty is its curves runs; a tornado holds them, and has nothing to swing.
    Json only = curves.copy();
    only["parameters"][0].erase("pdf");
    ProbabilisticOptions four = o;
    four.iterations = 4;
    four.seed = 1;
    CHECK(!run_probabilistic(std::make_shared<const Project>(only), four).values.empty());
    ProbabilisticOptions swing;
    swing.threads = 1;
    swing.tornado = parse_json(R"({"low": 0.05, "high": 0.95})");
    std::string said;
    try {
        run_probabilistic(std::make_shared<const Project>(only), swing);
    } catch (const std::exception& e) {
        said = e.what();
    }
    CHECK_MSG(said.find("its tables read whole per realisation vary in a probabilistic run") != std::string::npos, said);
    const ProbabilisticResults ta = run_probabilistic(std::make_shared<const Project>(curves), swing);
    const ProbabilisticResults tb = run_probabilistic(std::make_shared<const Project>(curves_model(Json::object({{"points", pts()}}), R)), swing);
    CHECK_MSG(ta.outputs.size() == tb.outputs.size() && same_runs(ta, tb), "the tornado moved the table");
    // A partial run varies a table by its name, and holds one it does not name at its own curve.
    ProbabilisticOptions only_k = o;
    only_k.varied = std::vector<std::string>{"k"};
    const ProbabilisticResults held = run_probabilistic(std::make_shared<const Project>(curves), only_k);
    CHECK_MSG(same_runs(held, run_probabilistic(std::make_shared<const Project>(curves_model(Json::object({{"points", pts()}}), R)), only_k)),
              "a partial run moved the table");
    CHECK(!held.stats.has("tables"));
    ProbabilisticOptions with_g = o;
    with_g.varied = std::vector<std::string>{"k", "g"};
    CHECK_MSG(same_runs(b, run_probabilistic(std::make_shared<const Project>(curves), with_g)), "naming the table did not vary it");

    // What a builder refuses, naming the table.
    auto refused = [&](const Json& table) -> std::string {
        try {
            System sys(std::make_shared<const Project>(curves_model(table)));
        } catch (const BuildError& e) {
            return e.what();
        } catch (const std::exception& e) {
            return std::string("not a BuildError: ") + e.what();
        }
        return "";
    };
    auto with = [&](const char* values, const char* pos = nullptr) {
        Json real = Json::object({{"values", parse_json(values)}});
        if (pos) real.set("pos", parse_json(pos));
        return Json::object({{"points", pts()}, {"realisations", real}});
    };
    CHECK_EQ(refused(with("[[1, 2]]")), std::string("g: realisation 1 has 2 values, and the table 3 points."));
    CHECK_EQ(refused(with(R"([[1, "x", 2]])")), std::string("g: realisation 1 has \"x\" at its point 2, which is not a number."));
    CHECK_EQ(refused(with("[]")), std::string("g: its realisations hold no curve."));
    Json spread = with("[[1, 2, 3]]");
    spread["points"][0].push(list_of(parse_json("[1, 2]")));
    CHECK_EQ(refused(spread), std::string("g: a table read whole per realisation has no spread on its own points, and its point at 0 has one."));
    CHECK_EQ(refused(with("[[1, 2, 3]]", "-1")), std::string("g: its realisations start at -1, which is not a whole number of at least 0."));
    // Beside the points they vary, or not at all.
    Json apart = curves_model(with("[[1, 2, 3]]"));
    apart.set("index_lists", parse_json(R"([{"name": "X", "indices": [{"name": "a", "enabled": true}]}])"));
    apart["lookups"][0].set("index_lists", parse_json(R"(["X"])"));
    apart["lookups"][0].set("entries", parse_json(R"([{"index": {"X": "a"}, "points": [[0, 5], [30, 6], [60, 7]]}])"));
    for (std::size_t i = 0; i < apart["compartments"].size(); i++) apart["compartments"][i].set("index_lists", parse_json(R"(["X"])"));
    apart["transfers"][0].set("index_lists", parse_json(R"(["X"])"));
    std::string why;
    try {
        System sys(std::make_shared<const Project>(apart));
    } catch (const BuildError& e) {
        why = e.what();
    }
    CHECK_EQ(why, std::string("g: its realisations are not beside the points they vary, at X=a."));

    // In a data file: a matrix, a curve per row or per column, some of them.
    auto root = h5_group();
    std::vector<double> by_row, by_column;
    for (int r = 0; r < C; r++)
        for (int j = 0; j < 3; j++) by_row.push_back(rows[r][j].as_double());
    for (int j = 0; j < 3; j++)
        for (int r = 0; r < C; r++) by_column.push_back(rows[r][j].as_double());
    h5_put(*root, {"byRow"}, h5_dataset(by_row, H5Type::F64, {}, std::vector<Json>{Json(C), Json(3)}));
    h5_put(*root, {"byColumn"}, h5_dataset(by_column, H5Type::F64, {}, std::vector<Json>{Json(3), Json(C)}));
    const std::string bytes = write_hdf5(*root);
    const fs::path dir = fs::temp_directory_path() / ("kompartment-curves-" + std::to_string(std::rand()));
    fs::create_directories(dir);
    {
        std::ofstream out(dir / "curves.h5", std::ios::binary);
        out.write(bytes.data(), static_cast<std::streamsize>(bytes.size()));
    }
    auto linked = [&](const char* link) {
        Json m = curves.copy();
        m.set("data_file", Json::object({{"path", Json("curves.h5")}}));
        m["lookups"][0]["realisations"].set("values", parse_json(link));
        return m;
    };
    auto curves_of = [](const Json& m) { return json_text(m.get("lookups")[0].get("realisations").get("values"), 0); };
    {
        std::vector<datalinks::List> found = datalinks::lists(linked(R"({"h5": "/byRow", "realisation": "row"})"));
        CHECK(found.size() == 1 && found[0].where == "g" && found[0].table);
    }
    for (const char* link : {R"({"h5": "/byRow", "realisation": "row"})", R"({"h5": "/byColumn", "realisation": "column"})"}) {
        Json m = linked(link);
        CHECK_EQ(datalinks::resolve(m, dir), 1);
        CHECK_EQ(curves_of(m), json_text(rows, 0));
    }
    Json part = linked(R"({"h5": "/byColumn", "realisation": "column", "start": 1, "count": 2})");
    datalinks::resolve(part, dir);
    CHECK_EQ(curves_of(part), json_text(Json::array({rows[1], rows[2]}), 0));
    // Linked, the model runs as with the curves written out.
    Json run_linked = linked(R"({"h5": "/byRow", "realisation": "row"})");
    datalinks::resolve(run_linked, dir);
    CHECK_MSG(same_runs(b, run_probabilistic(std::make_shared<const Project>(run_linked), o)), "the linked curves run otherwise");
    auto wrong = [&](const char* link, bool named = true) -> std::string {
        Json m = linked(link);
        if (!named) m.erase("data_file");
        try {
            datalinks::resolve(m, dir);
        } catch (const datalinks::DataLinkError& e) {
            return e.what();
        }
        return "";
    };
    CHECK_EQ(wrong(R"({"h5": "/byRow"})"), std::string("g: its realisations are /byRow in curves.h5, and the link says neither "
                                                       "\"realisation\": \"row\" nor \"column\": which of its 5\xc3\x97" "3 the realisations are."));
    CHECK_EQ(wrong(R"({"h5": "/byRow", "realisation": "row", "count": 9})"),
             std::string("g: its realisations are /byRow in curves.h5, which holds 5 realisations, and the link asks for 9 from "
                         "realisation 0 (from 0)."));
    CHECK_EQ(wrong(R"({"h5": "/nothing", "realisation": "row"})"),
             std::string("g: its realisations are /nothing in curves.h5, which holds no such dataset."));
    CHECK_EQ(wrong(R"({"h5": "/byRow", "realisation": "row"})", false),
             std::string("g: its realisations are kept in a data file (/byRow), and the model names none (data_file)."));
    fs::remove_all(dir);
}

}  // namespace

int main() {
    test_sha256();
    test_the_fixture();
    test_the_newer_dialects();
    test_the_unread_are_refused();
    test_a_run_is_the_same();
    test_tables_read_per_realisation();
    return check::summary("test_datalinks");
}
