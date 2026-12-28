// Runs a project and collects its results (src/sim/runner.js): the solver is
// driven over the output grid -- restarted at every switch time, every jump and
// every discrete event -- and only the states are kept. Every other series (an
// expression, a rate, a table read at the clock, what a recorder holds) is
// worked out from (t, y) when it is asked for, as the application does.

#pragma once

#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

#include "engine/farfield.hpp"
#include "engine/farfield_semi.hpp"
#include "engine/project.hpp"
#include "engine/system.hpp"
#include "solvers/solvers.hpp"

namespace kompartment {

inline constexpr int MAX_SOLVER_POINTS = 4000;
inline constexpr int MAX_EVENTS = 10000;
inline constexpr const char* POINT_LIST = "Time point";

/// What a run leaves on the system that reading its results depends on.
struct RunState {
    std::vector<Recorder> mem;
    std::vector<double> dis;
    std::vector<std::vector<double>> sampled;
    double min_change = 0, origin = 0;
    std::vector<LaplaceRunState> laplace;   // the semi-analytical paths' histories
};
RunState run_state(const System& sys);
void restore_run_state(System& sys, const RunState& state);

/// The series a run of a system can report, and where each label first comes among them:
/// every descriptor (`outputs`, from `index_outputs`), or no more of each than its series is
/// read by (`where`, a run's own index) -- on the largest assessment the descriptors are
/// 1.3 GB of a run an engine holds, beside 1.1 GB of states, and this is a tenth of one.
struct OutputIndex {
    std::vector<Json> outputs;
    std::unordered_map<std::string, std::size_t> by_label;
    /// What an output's series is read from: its source ('P', 'y', 'X' or 'D'), its slot, and
    /// the number of the states it sums (`offsets`) or of its rule (`derived`), or -1.
    struct Where {
        char source = '?';
        int offset = 0;
        int more = -1;
    };
    std::vector<Where> where;
    std::vector<std::vector<int>> offsets;
    std::vector<Json> derived;
    std::size_t count = 0;
};
/// `outputs` indexed by label (a label listed twice is found as the first).
std::shared_ptr<const OutputIndex> index_outputs(std::vector<Json> outputs);
/// What output `k` of an index is, as a descriptor: the one kept, or one with no more than its
/// series is read by (`source`, `offset` or `offsets`, `derived`) and its label.
Json output_of(const OutputIndex& index, std::size_t k, const std::string& label = std::string());

/// What a run produced: the states at every output time, and every other series worked
/// out from them on demand.
class Results {
public:
    std::shared_ptr<const Project> project;
    std::shared_ptr<System> system;
    std::vector<double> t;
    std::vector<Vec> y;
    Json stats;    // the solver's counts
    Json timing;   // build_ms, solve_ms, total_ms
    RunState kept;

    /// Every series the run can report, as descriptors (label, block, kind, index, unit,
    /// source, offset...), in the application's order: made whole the first time it is asked
    /// for, and kept. What a run an engine holds needs of them goes through `each_output`,
    /// `output_count`, `has` and `find_output`, which keep a tenth as much.
    const std::vector<Json>& outputs();
    /// Each descriptor in turn, made as it is handed over and not kept: the run's own index
    /// (`described`) made in the same pass where it is not made yet.
    void each_output(const std::function<void(const Json&)>& take);
    /// How many series the run can report.
    std::size_t output_count();
    /// The series this run reports, described once for its build and handed to every run of
    /// it (a probabilistic run's realisations: Julia's `outputs_cache` and `label_index`),
    /// so that each does not describe them again.
    void share_outputs(std::shared_ptr<const OutputIndex> index) { described_ = std::move(index); }
    std::vector<std::string> labels();
    bool has(const std::string& label);
    /// The descriptor of the series labelled so, as far as its series is read by it.
    Json find_output(const std::string& label);
    std::vector<double> series(const std::string& label);
    std::vector<double> series(const Json& output);
    /// Several series at once: one pass over the run.
    std::vector<std::vector<double>> series_many(const std::vector<Json>& outputs);
    /// The algebraic slots `need` at every output time: a row per time.
    std::vector<std::vector<double>> algebraic_rows(const std::vector<int>& need);
    /// The states held at zero by the non-negative constraint, and for how many steps:
    /// `{label, steps, fraction}`, the most held first.
    std::vector<Json> held_at_zero();
    /// The mass-balance audit, when `simulation.mass_balance` is on; null otherwise.
    Json mass_balance();
    /// One line on how the run went: solver, steps, time taken.
    std::string summary();
    /// The run as the application's CSV export: a time column, then one column per series.
    std::string to_csv(const std::vector<Json>* outputs = nullptr, double time_origin = 0.0);

private:
    const OutputIndex& described();
    std::shared_ptr<const OutputIndex> described_;
    std::shared_ptr<const std::vector<Json>> listed_;   // `outputs`, made whole where it was asked for
};

/// `on_progress(fraction, t)` is called as the run goes; returning false stops the run. `t` is
/// the time it has reached: NaN for a run whose parts are solved one after another
/// (engine/split), which have no one time between them.
using ProgressFunction = std::function<bool(double fraction, double t)>;

/// A system of equations standing over the model's own, integrated by a run's machinery in
/// its place -- restarted at every switch time, through the discrete events, with the
/// blocks that remember primed and fed, each compartment's own floor and the clock's
/// interpolation (the Julia package's `equations` in `run_project`; the local sensitivity's,
/// engine/localsens). `dydt(out, t, Y)` writes every element, `Y` the model's states first and
/// `y0` as long as it; `abstol` one per element; `jacobian` the solver's; `solver` the one
/// it is kept to whatever happens; `on_segment(from, interval)` told where each stretch
/// between restarts starts and the clock's interpolation interval. Nothing after the states
/// is floored at zero, but `held_with`, given, holds some with the states the floor holds.
struct Equations {
    RhsFunction dydt;
    Vec y0;
    Vec abstol;
    const JacobianSpec* jacobian = nullptr;
    std::string solver = "ndf";
    std::function<void(double from, double interval)> on_segment;
    /// Some entries weighed against others as well (`weight_floor` of the NDF).
    const WeightFloor* weight_floor = nullptr;
    /// The matrix Newton iterates with, made a block at a time (`iteration_matrix` of the NDF).
    IterationMatrixFactory iteration_matrix;
    /// Some entries held with the model's states the floor holds (`held_with` of the NDF).
    const Vec* held_with = nullptr;
};

struct RunOptions {
    ProgressFunction on_progress;
    bool on_grid = false;
    /// Times to report beside the grid's own, for a caller that hands in its system and reads
    /// the results at them (a calibration's targets): the solver answers at any time out of its
    /// own interpolant, so one more changes none of its steps.
    std::vector<double> also_at;
    std::optional<std::string> solver;   // run with this one, whatever the policy says
    RowPool* rows = nullptr;
    /// Far-field layers to hold instead of laying them out, as a split run's parts are given
    /// the whole model's (`whole_layers`); none: every path lays out its own.
    const FarfLayerMap* layers = nullptr;
    /// Equations integrated in place of the model's own (see `Equations`), the caller's for
    /// the length of the run; none: the model's.
    const Equations* equations = nullptr;
    /// A run that builds its own system: how many bins a split packs the model's parts into,
    /// one per thread -- none: the machine's cores (engine/split, `run_whole_or_split`).
    std::optional<int> threads;
    /// False for a run that is itself one of several side by side, which is not split.
    bool nest = true;
};

/// Runs a project, on the system given or one built here. A run that builds its own system
/// is solved in its independent parts on several threads when `simulation.split` says so and
/// the plan agrees (`run_whole_or_split`, engine/split), and `stats["split"]` says what was
/// done; `solver`, `rows` and `layers` are then not asked for.
Results run_project(std::shared_ptr<const Project> project, std::shared_ptr<System> system = nullptr, const RunOptions& options = {});

/// The dimension of `dims` that is the model's material list, or a sub-set of it (never a
/// mapping onto it); none when there is none (`_material_dim`).
std::optional<std::string> material_dim(const System& sys, const std::vector<std::string>& dims);

/// A solver's steps per method (`steps_by`) and its switches between them, added to `into`
/// (`add_method_steps!`).
void add_method_steps(Json& into, const Json& from);

/// Every series a run of this system can report.
std::vector<Json> outputs_of(System& sys, const Project& project);
/// The same descriptors, each handed to `take` as it is made and not kept: on the largest
/// assessment the list `outputs_of` makes is 1.3 GB.
void each_output(System& sys, const Project& project, const std::function<void(Json&)>& take);

/// Every material's unit, by its name (`material_units`).
std::unordered_map<std::string, std::string> material_units(const System& sys);

/// Whether what a block comes to is an inventory, block by block: the answers `holds_inventory`
/// keeps for one who asks of many.
using HeldInventories = std::unordered_map<const JObject*, bool>;

/// Whether what an entry comes to is an inventory, which is in the unit of the material it is of
/// where its block states none (`holds_inventory`).
///
/// A compartment's is, and so is what hands the values of one on: an operation over an index or
/// over several of them, all but a product; a recorder that watches one; an expression that is its
/// name and no more. A parameter, a table, a rate and every other equation may be anything, and are
/// what they say they are.
bool holds_inventory(const System& sys, const Entry& entry, const char* source, HeldInventories& held);

/// The series one layout entry stands for (`describe_entry`), added to `out`: one per index
/// tuple, or one -- its kind, block, nuclide, index, label, unit, source and offset. `held` is
/// what `holds_inventory` keeps, for one who describes many.
void describe_entry(std::vector<Json>& out, const System& sys, const Entry& entry, const std::string& kind, const char* source,
                    const std::unordered_map<std::string, std::string>& units, HeldInventories* held = nullptr);

/// The absolute tolerance per state (empty when nothing asked for more than the model's
/// own), and the states that cannot go negative.
std::vector<double> absolute_tolerance(const Project& project, const System& sys);
std::vector<std::uint8_t> non_negative_states(const Project& project, const System& sys);

}  // namespace kompartment
