// SHA-256 (FIPS 180-4), for the check that a model's data file is the one it was saved with
// (io/datalinks.hpp): the digest of some bytes as 64 lowercase hexadecimal digits, as Python's
// hashlib, the browser's crypto.subtle and Julia's SHA write it.

#pragma once

#include <string>
#include <string_view>

namespace kompartment {

std::string sha256_hex(std::string_view bytes);

}  // namespace kompartment
