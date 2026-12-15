// This machine's memory and what this process holds of it, where the system can tell.
#pragma once

#include <optional>

namespace kompartment {

/// This machine's memory in bytes, or none where it cannot be told (serve.py's
/// `machine_memory`).
std::optional<double> machine_memory();

/// What this process holds of the machine's memory now, in bytes, or none where it cannot be
/// told: its physical footprint on macOS, as Activity Monitor shows it; its resident set on
/// Linux; its working set on Windows.
std::optional<double> process_memory();

}  // namespace kompartment
