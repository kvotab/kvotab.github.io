// Lists of values kept in a data file beside the model: the Python package's
// kompartment/io/datalinks.py (where the whole of it is described) and the application's
// src/domain/datalinks.js and src/io/datalinks.js, in the same words.
//
// A model may keep its lists of values (`pg`) in an HDF5 file rather than in its JSON. It names
// the file once,
//
//     "data_file": {"path": "run7.h5", "sha256": "9f2c..."}
//
// and each list kept there names its dataset where its values would be:
//
//     "values": {"h5": "/parameters/NearField.Kd/values", "row": 3}
//
// `row` for a two-dimensional dataset, `start` and `count` a part of the row. The path is relative
// to the model file's folder, or absolute; the SHA-256, of the whole file, is checked first when
// given. `resolve` reads every link into the list it stands for, which is what the engine's
// command line does with a model file before anything else; `Project` refuses a model that still
// holds one, since unread a list is no list, and the parameter would sit at its deterministic
// value in every realisation without a word.

#pragma once

#include <filesystem>
#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

#include "util/json.hpp"

namespace kompartment::datalinks {

/// A list linked to a data file that cannot be read: no file named, the file missing or another,
/// a dataset that is not there or not a list of numbers.
struct DataLinkError : std::runtime_error {
    using std::runtime_error::runtime_error;
};

/// One list of values: its collection, its block's qualified name, the list named for a person
/// (`Kd_cement [Cs-135, DSI]`, `Release [I-129] @ 1000`), and the spec itself (shared with the
/// model: setting its values sets the model's). `table` for a table's curves read whole per
/// realisation, whose spec is its `realisations` beside the points they vary, `{values: rows |
/// link, pos}`: a matrix rather than a list, but kept in a data file the same way.
struct List {
    std::string collection;
    std::string block;
    std::string where;
    Json spec;
    bool table = false;
};

/// Every list of values in the model, in the order of the model's collections, as every engine
/// walks them: a block's `pdf` and its entries', the points of a lookup table, and then its
/// curves read whole per realisation.
std::vector<List> lists(const Json& project);

/// Whether a list's `values` is a link rather than the values.
bool is_link(const Json& values);

/// A sentence saying the model holds lists nobody has read from its data file; none when it
/// holds none.
std::optional<std::string> unresolved(const Json& project);

/// Reads every linked list of `project` from its data file, in place, and returns how many there
/// were. `base` is the folder of the model file, which a relative path is read from. Throws
/// DataLinkError naming the list that cannot be read.
int resolve(Json& project, const std::filesystem::path& base);

}  // namespace kompartment::datalinks
