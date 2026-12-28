// Whether a file has the form of a model, before anything is made of it.
//
// The application's check (src/domain/modelshape.js): its refusals in its
// words, from its own table, which is compiled in (tools/embed_data.py).
//
// What a model says is judged elsewhere, block by block and in the words of
// models. All of that takes for granted that a list is a list and a block a
// block, and a file written by hand or by a program need not be so: `"entries":
// {}` would be no error at all, only a block that runs without the entries
// somebody wrote. So the form is looked at first, and what is wrong with it is
// said by where it is in the file.
//
// Only the containers are looked at. Whether something is a list, an object or a
// plain value is what the rest depends on; whether a plain value is a number or
// a text is not, since every reader of one makes it what it needs and says so
// where it cannot. A key the format has not got may hold anything.

#pragma once

#include <cstddef>
#include <limits>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#include "util/json.hpp"

namespace kompartment {

namespace modelshape_data {
/// The table as python/tools/gen_data.mjs writes it from the application's, to the byte.
extern const char* const TABLE;
}  // namespace modelshape_data

/// A file that has not the form of a model: a list where an object belongs, a block that is
/// a number. The message says where and what; `problems` is every place, a sentence each (the
/// first hundred).
struct ModelShapeError : std::runtime_error {
    std::vector<std::string> problems;
    ModelShapeError(const std::string& message, std::vector<std::string> problems_)
        : std::runtime_error(message), problems(std::move(problems_)) {}
};

/// What is wrong with the form of a model file, a sentence each, up to `most` of them.
std::vector<std::string> shape_problems(const Json& raw, std::size_t most = std::numeric_limits<std::size_t>::max());

/// Refuses a file that has not the form of a model, with its first four places and how many
/// more there are. `what` is what the file is called in the message.
void check_shape(const Json& raw, const std::string& what = "This");

}  // namespace kompartment
