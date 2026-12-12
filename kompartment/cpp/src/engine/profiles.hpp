// A chain read by place: what each compartment of a transport, or each cell of a far-field path, holds of
// one nuclide at every output time of a run -- the application's `chainProfile` (src/sim/profiles.js),
// number for number, as the Julia package's engine/profiles.jl reads it. An engine that holds a run for its
// page answers this itself, so that a run of an assessment's size is not sent over for a picture.
//
//     Profile p = chain_profile(results, "Rock", "U-234");     // a far-field path, cell by cell
//     Profile q = chain_profile(results, "Col.Top", "*");      // a transport, by its Begin
//
// A run lists a chain by its ends; the compartments between a transport's Begin and End, and a path's
// cells, are among its states, and this reads them out of it, added up over everything else the chain is
// indexed by -- a path indexed by the landscape objects as well is that many paths side by side, with no
// one depth. One nuclide at a time, or all of them added up. Nothing is solved again.
#pragma once

#include <optional>
#include <stdexcept>
#include <string>
#include <vector>

#include "engine/runner.hpp"

namespace kompartment {

/// The most numbers one reading hands over (`PROFILE_MOST`): a quarter of a gigabyte of them.
inline constexpr double PROFILE_MOST = 32e6;

/// A chain that cannot be read by place, with why: said on the part that asked (`ProfileError`).
struct ProfileError : std::runtime_error {
    using std::runtime_error::runtime_error;
};

/// A chain by place (`chainProfile`): `kind` "farfield" or "transport"; `along` the places along the
/// chain, of which the first `release` are this side of the point its release is measured at; `layers`
/// the matrix layers behind each, none for a transport; `depth` the thickness in metres of what each row
/// holds -- the water in the fracture, then each layer -- none where the layers are of no one depth;
/// `names` a transport's compartments; `values` what each cell holds,
/// `values[(k * along + place) * (layers + 1) + row]`. `unit` none where the nuclides added up are in
/// more than one.
struct Profile {
    std::string chain, kind;
    std::optional<std::string> nuclide;
    std::vector<std::string> nuclides;
    std::optional<std::string> unit;
    int along = 0, release = 0, layers = 0;
    std::optional<std::vector<double>> depth;
    std::optional<std::vector<std::string>> names;
    std::size_t times = 0;
    std::vector<double> values;
};

/// A chain of a run, read by place: a far-field path by its qualified name, or a transport by its
/// sub-system or by its Begin or its End; `nuclide` the chain's first where it has none of that name, and
/// `ALL_NUCLIDES` for all of them added up. Throws `ProfileError` for a name that is no chain of the run,
/// and for a chain with nothing to read by place, in the application's words.
Profile chain_profile(Results& results, const std::optional<std::string>& chain, const std::optional<std::string>& nuclide);

/// The answer as the engines send it to the page: the header's length, the header as JSON, zeros to the
/// next multiple of eight bytes, then the depths where there are any (`depth` in the header is how many)
/// and every value, as little-endian doubles.
std::string profile_answer(const Profile& p);

}  // namespace kompartment
