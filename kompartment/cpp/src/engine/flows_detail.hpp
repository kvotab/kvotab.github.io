// What the readings of a held run share (engine/flows.cpp and engine/profiles.cpp): where a tuple lies along
// its dimensions, what a state is counted in, a count written as the page writes it, and an answer as the
// engines send one to the page. Defined in engine/flows.cpp.
#pragma once

#include <cstddef>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

#include "engine/builder.hpp"
#include "engine/indexspace.hpp"
#include "util/json.hpp"

namespace kompartment::flows_detail {

/// A block's qualified name, or its name where it has none.
std::string name_or_qname(const Json& block);
/// The position along each of `dims` of the tuple at `off` (`positions`).
std::vector<int> positions(const IndexSpace& space, const std::vector<std::string>& dims, int off);
/// What a state is counted in at an index whose material is `material` (`unitAt`).
std::string unit_at(const Entry& entry, const std::optional<std::string>& material,
                    const std::unordered_map<std::string, std::string>& material_units);
/// Text, or JSON's null for none.
Json optional_text(const std::optional<std::string>& v);
/// `n` with a comma between thousands, as `toLocaleString('en-US')` writes it.
std::string commas(std::size_t n);
/// An answer: the header's length (four bytes, little-endian), the header as JSON, zeros to the next
/// multiple of eight bytes, then every series, one after another, as little-endian doubles.
std::string with_series(const Json& header, const std::vector<const std::vector<double>*>& series);

}  // namespace kompartment::flows_detail
