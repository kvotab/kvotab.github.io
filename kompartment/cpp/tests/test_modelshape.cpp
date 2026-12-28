// A file that has not the form of a model is refused, in the application's words.
//
// test/fixtures/modelshape.json is written by the application's test/modelshape-fixtures.mjs: a
// wrong value in every place the format has, and files where what is said takes more than the
// table. The service's refusals are in test_service.cpp.

#include <exception>
#include <filesystem>
#include <string>
#include <vector>

#include "check.hpp"
#include "engine/errorinfo.hpp"
#include "model/modelshape.hpp"
#include "util/json.hpp"

using namespace kompartment;

namespace {

struct Said {
    std::string message;   // empty of a file with the form of a model
    std::vector<std::string> problems;
};

Said said(const Json& raw) {
    try {
        check_shape(raw, "x.json");
    } catch (const ModelShapeError& e) {
        return {e.what(), e.problems};
    }
    return {};
}

}  // namespace

int main() {
    const std::string repo = KOMPARTMENT_REPO;

    // The table compiled in is the one the other engines read from a file.
    CHECK_MSG(check::read_file(repo + "/julia/data/modelshape.json") == modelshape_data::TABLE,
              "src/model/modelshape_data.cpp is not what tools/embed_data.py writes now: write it again");

    const Json fixture = parse_json(check::read_file(repo + "/test/fixtures/modelshape.json"));
    const JArray& cases = fixture.get("cases").arr();
    CHECK(cases.size() > 1000);
    for (const Json& c : cases) {
        const std::string& text = c.get("text").as_string();
        const Said got = said(parse_json(text));
        const std::string want = c.get("said").is_null() ? "" : c.get("said").as_string();
        CHECK_MSG(got.message == want, text + "\n  " + got.message + "\n  and not\n  " + want);
        if (c.has("problems")) CHECK_MSG(Json::array(got.problems) == c.get("problems"), text + ": every problem, in order");
    }

    // The first hundred are looked for, or as many as are asked.
    Json many = Json::object({{"compartments", Json::array()}});
    for (int i = 0; i < 200; i++) many["compartments"].push(Json(5));
    CHECK(said(many).problems.size() == 100);
    CHECK(shape_problems(many).size() == 200);
    CHECK(shape_problems(many, 1) == std::vector<std::string>{"number 1 in “compartments” is a number, and should be a compartment"});

    // Every example has the form.
    int examples = 0;
    for (const auto& entry : std::filesystem::directory_iterator(repo + "/examples")) {
        if (entry.path().extension() != ".json") continue;
        examples++;
        const std::vector<std::string> wrong = shape_problems(parse_json(check::read_file(entry.path().string())));
        CHECK_MSG(wrong.empty(), entry.path().filename().string() + ": " + (wrong.empty() ? "" : wrong[0]));
    }
    CHECK(examples > 20);

    // The page shows it by the name the Julia engine gives it, and its words.
    try {
        check_shape(Json(5));
        CHECK_MSG(false, "a number is let through");
    } catch (...) {
        const ErrorInfo e = error_info(std::current_exception());
        CHECK_MSG(e.name == "ModelShapeError" && e.message == "This does not have the form of a model: the file is a number, and should be a model.",
                  e.name + ": " + e.message);
    }

    return check::summary("modelshape");
}
