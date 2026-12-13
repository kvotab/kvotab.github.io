// A model and the run it produced, in one archive, as Kompartment writes one:
// the application's *Save with results* (src/io/dataset.js), so that an
// archive written here opens in the application as a live run.
//
// What is kept is the state vector, not the series: every other series is
// worked out from (t, y) on demand, so a reopened run answers every question
// a fresh one does. The archive is a ZIP with the run beside the model:
//
//     <name>.json          the model
//     results/meta.json    the run report, the layout signature, the lengths
//     results/t.f64        the output times
//     results/y.f64        the state vector at each of them, time-major
//     results/held.i32     per state, how many steps the zero-floor moved it
//     results/mem.f64      the histories of the blocks that remember

#pragma once

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "engine/runner.hpp"
#include "io/zipread.hpp"

namespace kompartment {

inline constexpr int DATASET_FORMAT = 1;

/// What the numbers of a run mean, as one string (the application's `layoutSignature`):
/// every entry of the state vector and every recorder slot, by the name and offset the
/// builder gave it.
/// A saved run's signature carries the counts of algebraic slots and parameters beside the
/// states (`counts`, the default); the re-evaluate path asks without them, since an edit worked
/// out over the states may add an expression or a parameter, and the states are still the states.
std::string layout_signature(const System& sys, bool counts = true);

/// What a run's states are, for working an edit out over them (the application's
/// `stateSignature`): the layout's signature without its counts, and the order of the values
/// inside each block -- the lists each block is indexed by, in its order, and the enabled
/// indices of each of those lists in theirs. Names, offsets and widths alone do not say it: a
/// list whose indices were put in another order, or a block whose dimensions were, lays out the
/// same blocks at the same offsets and widths with the values of each in another order. Never
/// written to a file.
std::string state_signature(const System& sys);

/// The file name a model's name gives, as the application makes it.
std::string slug(const Json& name);

struct ArchiveOptions {
    bool states = true;       // false: a run the engine holds and answers for
    Json extra;               // set over the meta, key by key
    Json log;                 // the run log as lines; null for none
    bool compress = true;
    std::optional<Json> stamp;  // when, as the meta says it; now (`toISOString`) when none is given
};

/// A model and its run as the archive *Save with results* writes.
std::string dataset_archive(Results& res, const ArchiveOptions& options = {});

/// The same archive, byte for byte, written to `path` as it is made: the run's states read
/// from where the run holds them, a time at a time, and never laid end to end in memory.
void write_dataset_archive(Results& res, const ArchiveOptions& options, const std::string& path);

/// The run in a results file, put back onto a build of `project` as the application opens one
/// (`readDataset`, then `restoreResults`): its states read from where they lie in the file
/// straight into the run's rows, the histories of the blocks that remember put back, its
/// statistics and timings the file's. Refused (`DatasetError`, in the application's words) where
/// the file holds no run, is from a newer version or damaged, or does not describe the build's
/// state vector -- which is checked before a state is read. The file's meta goes to `meta`.
Results open_run(ZipReader& file, std::shared_ptr<const Project> project, Json* meta = nullptr);

}  // namespace kompartment
