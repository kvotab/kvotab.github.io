// A probabilistic run (see probabilistic.hpp): a port of the second part of the Julia
// package's engine/probabilistic.jl -- what a run keeps, the realisations shared out between
// threads, one realisation replayed -- operation for operation.

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <exception>
#include <limits>
#include <map>
#include <mutex>
#include <new>
#include <set>
#include <thread>
#include <unordered_map>

#include "engine/errorinfo.hpp"
#include "engine/jacobian.hpp"
#include "engine/probabilistic.hpp"
#include "engine/project.hpp"
#include "engine/runner.hpp"
#include "engine/split.hpp"
#include "engine/system.hpp"
#include "util/errors.hpp"
#include "util/jsnum.hpp"
#include "util/memory.hpp"

namespace kompartment {

namespace {

constexpr double NaN = std::numeric_limits<double>::quiet_NaN();

/// Julia's `time()`, for how long a run took.
double now_s() {
    using namespace std::chrono;
    return duration<double>(system_clock::now().time_since_epoch()).count();
}

/// `a + b` and `a - b` as Julia's `Int` adds them: wrapping, never undefined.
long long wrap_add(long long a, long long b) {
    return static_cast<long long>(static_cast<unsigned long long>(a) + static_cast<unsigned long long>(b));
}

/// What a descriptor is kept by: its block, else its label (`_pb_keep_name`).
std::string keep_name(const Json& o) {
    const Json& b = o.get("block");
    if (!(b.is_null() || b == "")) return b.is_string() ? b.as_string() : julia_string(b);
    const Json& l = o.get("label");
    if (l.is_null() || l == "") return "";
    return l.is_string() ? l.as_string() : julia_string(l);
}

/// What holds an amount, among a run's outputs (`HELD_KINDS`): what a sub-system's total is the
/// sum of -- its compartments, its waste packages' inventories (the series of kind
/// `waste_package` is a set's release, a rate), and each far-field path's whole inventory (not
/// its cells as well, which are in it).
bool held_kind(const Json& kind) {
    return kind == "compartment" || kind == "waste_inventory" || kind == "farfield_inventory";
}

/// How many of a sum's parts are read at once (`_PB_SUM_BATCH`).
constexpr std::size_t SUM_BATCH = 256;

/// How often `on_part` hears how far the realisations being solved have got, at most: seconds
/// between two calls (`_PB_PART_EVERY`).
constexpr double PART_EVERY = 0.1;

/// A series a sample keeps for a sub-system (`held_sums`): its descriptor, and its parts --
/// positions in the run's outputs, from 0 -- in the order they are added.
struct HeldSum {
    Json output;
    std::vector<std::size_t> members;
};

/// The series a sum of a sub-system's parts is kept as: the path for its block, and the index
/// and unit its parts share (`_pb_summed_output`, the application's `summedOutput`).
Json summed_output(const std::string& path, const Json& part) {
    const Json& index = part.get("index");
    const Json& dims = part.get("dims");
    const Json& unit = part.get("unit");
    // `${path} [${index.join(', ')}]`, a gap where an index is none.
    std::string label = path;
    if (index.is_array() && !index.empty()) {
        label += " [";
        for (std::size_t k = 0; k < index.size(); k++) {
            if (k) label += ", ";
            const Json& v = index[k];
            if (!v.is_null()) label += v.is_string() ? v.as_string() : js_text(v);
        }
        label += "]";
    }
    return Json::object({{"kind", Json("system")},
                         {"block", Json(path)},
                         {"nuclide", part.get("nuclide").copy()},
                         {"index", index.is_array() ? index.copy() : Json()},
                         {"dims", dims.is_array() ? dims.copy() : Json::array()},
                         {"label", Json(label)},
                         {"unit", unit.is_null() ? Json("") : unit.copy()},
                         {"source", Json("S")}});
}

/// What a sample keeps of a sub-system named in `keep` (`held_sums`, the application's
/// `heldSums`): a name that is no block's but a sub-system's path stands for what holds an
/// amount inside it (`held_kind`), added up in each realisation, one sum for each unit and index
/// of its parts. None where `keep_by` decides, or nothing is named; a name that is a block's is
/// kept as it is.
std::vector<HeldSum> held_sums(const ProbabilisticOptions& o, const std::vector<Json>& outputs) {
    std::vector<HeldSum> groups;
    if (o.keep_by || !o.keep) return groups;
    std::set<std::string> named;
    for (const Json& out : outputs)
        if (out.get("block").is_string()) named.insert(out.get("block").as_string());
    std::set<std::string> seen;
    for (const std::string& path : *o.keep) {
        if (path.empty() || !seen.insert(path).second || named.count(path)) continue;
        const std::string head = path + ".";
        std::map<std::string, std::size_t> by_key;
        for (std::size_t k = 0; k < outputs.size(); k++) {
            const Json& out = outputs[k];
            const Json& block = out.get("block");
            if (!held_kind(out.get("kind")) || !block.is_string() || block.as_string().compare(0, head.size(), head) != 0) continue;
            // `JSON.stringify([o.unit ?? '', o.dims ?? [], o.index ?? null])`.
            const Json& unit = out.get("unit");
            const Json& dims = out.get("dims");
            const std::string key = json_text(
                Json::array({unit.is_null() ? Json("") : unit.copy(), dims.is_null() ? Json::array() : dims.copy(), out.get("index").copy()}), 0);
            auto it = by_key.find(key);
            std::size_t g = 0;
            if (it == by_key.end()) {
                g = groups.size();
                by_key.emplace(key, g);
                groups.push_back({summed_output(path, out), {}});
            } else {
                g = it->second;
            }
            groups[g].members.push_back(k);
        }
    }
    return groups;
}

/// Where each kept series is read from (`_PBTake`): a state or a sum of states, an algebraic
/// slot or a sum of them, a parameter (indices from 0 here), or a derived series (by
/// position in `kept`).
struct Take {
    std::vector<std::pair<std::size_t, std::size_t>> y_one, x_one, p_one;
    std::vector<std::pair<std::size_t, std::vector<std::size_t>>> y_sum, x_sum;
    std::vector<std::size_t> derived;
    std::vector<std::size_t> staged;   // the states' and the algebraic slots' series, by position
};

Take make_take(const std::vector<Json>& kept) {
    Take take;
    for (std::size_t w = 0; w < kept.size(); w++) {
        const Json& o = kept[w];
        const Json& source = o.get("source");
        if (source == "P") {
            take.p_one.emplace_back(w, static_cast<std::size_t>(o.get("offset").as_int()));
        } else if (source == "D") {
            take.derived.push_back(w);
        } else {
            if (o.has("offsets")) {
                std::vector<std::size_t> offs;
                for (const Json& off : o.get("offsets").arr()) offs.push_back(static_cast<std::size_t>(off.as_int()));
                (source == "y" ? take.y_sum : take.x_sum).emplace_back(w, std::move(offs));
            } else {
                (source == "y" ? take.y_one : take.x_one).emplace_back(w, static_cast<std::size_t>(o.get("offset").as_int()));
            }
            take.staged.push_back(w);
        }
    }
    return take;
}

/// The matrices a run fills: one per kept series, a realisation's times together.
template <typename T>
using Held = std::vector<std::vector<T>>;

/// `_pb_take_rows!`: for a run reported at times besides the grid's, every series over every
/// row, read at the first row at or after each grid time.
template <typename T>
void take_rows(Held<T>& values, Results& res, const std::vector<Json>& kept, std::size_t col, const std::vector<double>& grid) {
    const std::size_t times = grid.size();
    const std::vector<double>& t = res.t;
    std::vector<std::size_t> rows(times);
    for (std::size_t j = 0; j < times; j++) {
        // `searchsortedfirst`, then no further than the last row.
        std::size_t r = static_cast<std::size_t>(std::lower_bound(t.begin(), t.end(), grid[j]) - t.begin());
        rows[j] = std::min(r, t.empty() ? 0 : t.size() - 1);
    }
    std::vector<std::vector<double>> cols = res.series_many(kept);
    for (std::size_t w = 0; w < cols.size(); w++) {
        T* M = values[w].data() + col * times;
        const std::vector<double>& c = cols[w];
        for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(c.at(rows[j]));
    }
}

/// One realisation's kept series, onto the sample's grid, into row `col` of each matrix
/// (`_pb_take!`): each output time's state read once for every series that reads it, and the
/// algebraic slots worked out once per time -- the numbers `series_many` gives. They are
/// gathered a time at a time in `buf` (kept x times) and written out a series at a time.
template <typename T>
void take(Held<T>& values, Results& res, const std::vector<Json>& kept, const Take& tk, std::size_t col, const std::vector<double>& grid,
          std::vector<double>& buf) {
    const std::size_t times = grid.size();
    if (res.t.size() != times) return take_rows(values, res, kept, col, grid);
    System& sys = *res.system;
    const std::size_t nk = kept.size();
    for (const auto& [w, s] : tk.p_one) {
        T* M = values[w].data() + col * times;
        const double v = sys.P[s];
        for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(v);
    }
    if (!tk.y_one.empty() || !tk.y_sum.empty()) {
        for (std::size_t j = 0; j < times; j++) {
            const Vec& y = res.y[j];
            for (const auto& [w, s] : tk.y_one) buf[w + j * nk] = y[s];
            for (const auto& [w, ss] : tk.y_sum) {
                double acc = 0.0;
                for (std::size_t s : ss) acc += y[s];
                buf[w + j * nk] = acc;
            }
        }
    }
    if (!tk.x_one.empty() || !tk.x_sum.empty()) {
        // As `algebraic_rows`: the passes at each time, with the run's histories.
        RunState keep = run_state(sys);
        restore_run_state(sys, res.kept);
        try {
            for (std::size_t j = 0; j < times; j++) {
                const std::vector<double>& X = sys.evaluate_algebraic(res.t[j], res.y[j].data());
                for (const auto& [w, s] : tk.x_one) buf[w + j * nk] = X[s];
                for (const auto& [w, ss] : tk.x_sum) {
                    double acc = 0.0;
                    for (std::size_t s : ss) acc += X[s];
                    buf[w + j * nk] = acc;
                }
            }
        } catch (...) {
            restore_run_state(sys, keep);
            sys.clock_at = NaN;
            throw;
        }
        restore_run_state(sys, keep);
        sys.clock_at = NaN;
    }
    for (std::size_t w : tk.staged) {
        T* M = values[w].data() + col * times;
        for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(buf[w + j * nk]);
    }
    if (!tk.derived.empty()) {
        std::vector<Json> which;
        for (std::size_t w : tk.derived) which.push_back(kept[w]);
        std::vector<std::vector<double>> cols = res.series_many(which);
        for (std::size_t k = 0; k < tk.derived.size(); k++) {
            T* M = values[tk.derived[k]].data() + col * times;
            for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(cols[k][j]);
        }
    }
}

/// The row of a run on its own times (spacing `both`) that each output time was reported at:
/// the nearest to it, which is the time itself unless an output time before it is within the
/// run's merging tolerance of it (1e-9 of it, `merge_steps`) and is the row of both.
std::vector<std::size_t> grid_rows(const std::vector<double>& t, const std::vector<double>& grid) {
    std::vector<std::size_t> rows(grid.size(), 0);
    if (t.empty()) return rows;
    for (std::size_t j = 0; j < grid.size(); j++) {
        std::size_t r = static_cast<std::size_t>(std::lower_bound(t.begin(), t.end(), grid[j]) - t.begin());
        if (r == t.size() || (r > 0 && grid[j] - t[r - 1] < t[r] - grid[j])) r--;
        rows[j] = r;
    }
    return rows;
}

/// One realisation on its own times (`own_times`): every kept series over every row of its run
/// -- the solver's steps and the output times -- into `own` (a series' times together), the
/// times into `own_t`, and the rows at the output times into row `col` of each matrix, as a run
/// on the grid would have them.
template <typename T>
void take_own(Held<T>& values, std::vector<T>& own, std::vector<double>& own_t, Results& res, const std::vector<Json>& kept, std::size_t col,
              const std::vector<double>& grid) {
    const std::size_t times = grid.size();
    const std::size_t n = res.t.size();
    const std::vector<std::size_t> rows = grid_rows(res.t, grid);
    std::vector<std::vector<double>> cols = res.series_many(kept);
    // Room for the sums too, which `take_sums` writes after the kept series.
    std::vector<T> mine(values.size() * n);
    for (std::size_t w = 0; w < cols.size(); w++) {
        const std::vector<double>& c = cols[w];
        T* M = values[w].data() + col * times;
        for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(c.at(rows[j]));
        T* O = mine.data() + w * n;
        for (std::size_t j = 0; j < n; j++) O[j] = static_cast<T>(c.at(j));
    }
    own = std::move(mine);
    own_t = res.t;
}

/// A realisation's sums (`held_sums`) into the matrices after the `nk` kept series, at row
/// `col` (`_pb_take_sums!`): each sum's parts read a batch at a time and added in their order,
/// in double, from nought -- the application's sum, to the bit -- onto the sample's grid as a
/// kept series is read. With `own` (the realisation on its own times, `own_times`), every row
/// of the run as well.
template <typename T>
void take_sums(Held<T>& values, Results& res, const std::vector<Json>& outputs, const std::vector<HeldSum>& sums, std::size_t nk,
               std::size_t col, const std::vector<double>& grid, std::vector<T>* own) {
    if (sums.empty()) return;
    const std::size_t times = grid.size();
    const std::vector<double>& t = res.t;
    std::vector<std::size_t> rows;
    bool by_rows = false;
    if (own) {
        rows = grid_rows(t, grid);
    } else if (t.size() != times) {
        // `searchsortedfirst`, then no further than the last row, as `take_rows` reads them.
        by_rows = true;
        rows.resize(times);
        for (std::size_t j = 0; j < times; j++) {
            std::size_t r = static_cast<std::size_t>(std::lower_bound(t.begin(), t.end(), grid[j]) - t.begin());
            rows[j] = std::min(r, t.empty() ? 0 : t.size() - 1);
        }
    }
    const std::size_t n = own ? t.size() : times;
    std::vector<double> acc(n);
    for (std::size_t g = 0; g < sums.size(); g++) {
        std::fill(acc.begin(), acc.end(), 0.0);
        const std::vector<std::size_t>& members = sums[g].members;
        for (std::size_t m = 0; m < members.size(); m += SUM_BATCH) {
            std::vector<Json> batch;
            for (std::size_t k = m; k < members.size() && k < m + SUM_BATCH; k++) batch.push_back(outputs[members[k]]);
            for (const std::vector<double>& c : res.series_many(batch)) {
                if (by_rows)
                    for (std::size_t j = 0; j < n; j++) acc[j] += c.at(rows[j]);
                else
                    for (std::size_t j = 0; j < n; j++) acc[j] += c.at(j);
            }
        }
        T* M = values[nk + g].data() + col * times;
        if (own) {
            for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(acc[rows[j]]);
            T* O = own->data() + (nk + g) * n;
            for (std::size_t j = 0; j < n; j++) O[j] = static_cast<T>(acc[j]);
        } else {
            for (std::size_t j = 0; j < times; j++) M[j] = static_cast<T>(acc[j]);
        }
    }
}

/// Where the realisations on their own times go (`own_times`), one entry per realisation of
/// the run's range: none for a run on the grid alone.
template <typename T>
struct OwnHeld {
    std::vector<std::vector<T>> values;
    std::vector<std::vector<double>> t;
};

/// A copy of a built system for another thread (`_pb_clone`): its analytic Jacobian made
/// anew for the copy, so that its plans -- which read the far-field paths through their
/// system -- refresh the copy's own paths, never the first system's from several threads.
std::shared_ptr<System> clone_for_thread(const System& sys) {
    auto c = std::make_shared<System>(sys.clone());
    // A plan holds its system by address, and the copy has just been moved.
    c->jacobian = clone_jacobian(sys.jacobian, *c);
    return c;
}

/// How many threads a run may have: the machine's cores (Julia's `Threads.nthreads()`).
int most_threads() { return static_cast<int>(std::max(1u, std::thread::hardware_concurrency())); }

/// What the process may hold while a sample's parts are kept built (`KeptParts`): what was
/// asked, or six tenths of this machine's memory, or nothing kept where that cannot be told.
double keep_parts_most(const std::optional<double>& asked) {
    if (asked) return *asked;
    const std::optional<double> memory = machine_memory();
    return memory ? KEEP_PARTS_SHARE * *memory : 0.0;
}

struct Failure {
    long long i;
    std::string message;
};

/// How a sample's realisations were shared out (`run_parallel`): how many were solved at once --
/// side by side, each whole, or in the model's parts --, over how many threads each was split
/// where they were solved in its parts (0: none was, or one was solved whole instead), and what
/// failed, by realisation.
struct SharedOut {
    int threads = 0;
    int parts = 0;
    std::vector<Failure> failures;
};

/// Realisations `frm` to `to - 1` (from 0) shared out between threads, no more of them at once
/// than `at_once` (0: no bound but the threads), each on a system of its own, taking the next
/// realisation not yet taken as it finishes one (`_pb_parallel!`). With `own` (one entry per
/// realisation of the range, `own_times`) each is run on its own times and kept on them as well.
///
/// Or, where a run of the model on the threads would be split and is expected to be quick
/// enough for it (`realisations_in_parts`), two at a time (`PROB_IN_PARTS_AT_ONCE`; one where
/// `at_once` is 1, or half the threads would be one), each on a system of its own and solved in
/// the model's parts on its share of every thread however few `at_once` allows, as a replayed
/// realisation is (`run_whole_or_split`): each part's
/// build set by name as the whole build was
/// (`set_inputs`), and so the realisation within the solver's tolerance of it solved whole.
/// Should one be solved whole after all -- its split did not add up -- the rest are shared out
/// side by side, each whole, as they would have been.
template <typename T>
SharedOut run_parallel(Held<T>& values, std::vector<std::uint8_t>& ran, const std::shared_ptr<const Project>& project,
                       const std::shared_ptr<System>& sys, const SampleDesign& design, const ValueTable& eff, long long frm, long long to,
                       const std::vector<Json>& kept, const Take& tk, const std::vector<HeldSum>& sums,
                       const std::shared_ptr<const OutputIndex>& outs, const std::vector<double>& grid, const RealisationProgress& on_progress,
                       const RealisationPart& on_part, const std::function<bool()>& stopped, int threads, int at_once,
                       double build_ms, double keep_most, OwnHeld<T>* own = nullptr) {
    SharedOut out;
    std::vector<Failure>& failures = out.failures;
    const long long span = to - frm;
    if (span <= 0) return out;
    const int most = std::clamp(threads, 1, most_threads());
    // How many realisations at once at most (`at_once`): what the machine's memory has room for.
    // Side by side, each whole, they are no more threads than that; in their parts, each is split
    // over its share of every thread all the same.
    const int held = at_once > 0 ? std::min(at_once, most) : most;
    // Whether the realisations are, still, solved in the model's parts, two at a time.
    std::atomic<bool> in_parts{false};
    if (most >= 2) {
        RunOptions solo;
        solo.threads = most;
        solo.on_grid = own == nullptr;
        in_parts.store(realisations_in_parts(run_plan(*project, *sys, solo, build_ms, true), most));
    }
    // Over how many threads a realisation solved in its parts was split, the most of them.
    std::atomic<int> split_over{0};
    // The threads each realisation solved in its parts is split over: its share of them.
    int share = most;
    // As many as the threads, or the realisations, side by side, or as the memory has room for.
    const int side = static_cast<int>(std::clamp(static_cast<long long>(held), 1LL, span));
    std::atomic<long long> next{frm};
    std::atomic<bool> stop{false};
    // Stopped (`stopped`), which is not a failure: said once every thread has let go.
    std::atomic<bool> halted{false};
    std::exception_ptr first_failure;
    std::mutex progress_lock;
    long long done = 0;
    const std::size_t times = grid.size();
    // How far along the realisation each task is solving has got (`on_part`), each task writing
    // its own; and when that was last said.
    std::unique_ptr<std::atomic<double>[]> shares(new std::atomic<double>[static_cast<std::size_t>(side)]);
    for (int k = 0; k < side; k++) shares[static_cast<std::size_t>(k)].store(0.0);
    std::atomic<double> last_part{-std::numeric_limits<double>::infinity()};
    auto shared_out = [&]() {
        double sum = 0.0;
        for (int k = 0; k < side; k++) sum += shares[static_cast<std::size_t>(k)].load();
        return sum;
    };
    // A task: in the model's parts (`parted`) until one is solved whole after all, or each whole.
    auto work = [&](const std::shared_ptr<System>& s, int slot, bool parted) {
        std::vector<double> buf(kept.size() * times, 0.0);
        RowPool pool;
        // This task's parts, built once and kept for the realisations after, where the
        // memory has room for them (`KeptParts`); let go when the task is done.
        std::optional<KeptParts> parts_kept;
        if (parted && keep_most > 0) parts_kept.emplace(keep_most);
        while (!stop.load()) {
            // One solved whole after all: the rest side by side.
            if (parted && !in_parts.load()) break;
            const long long i = next.fetch_add(1);
            if (i >= to) break;
            const long long row = i - frm;
            apply_realisation(*s, design, eff, row, i);
            std::optional<std::string> message;
            try {
                RunOptions options;
                // On its own times, the run reports the solver's steps besides the output times.
                options.on_grid = own == nullptr;
                options.rows = &pool;
                if (on_part || stopped)
                    options.on_progress = [&, slot](double fraction, double at) {
                        // Stopped where it is, at its next report: a realisation of minutes is not
                        // solved to its end for a run nobody wants any more.
                        if (stopped && stopped()) {
                            halted.store(true);
                            return false;
                        }
                        if (!on_part) return true;
                        // With no clock, its parts solved one after another: how much of them is solved.
                        shares[static_cast<std::size_t>(slot)].store(std::isfinite(at) ? grid_share(grid, at) : fraction);
                        const double t = now_s();
                        if (t - last_part.load() < PART_EVERY) return true;
                        std::lock_guard<std::mutex> hold(progress_lock);
                        if (t - last_part.load() >= PART_EVERY) {
                            last_part.store(t);
                            on_part(done, span, shared_out());
                        }
                        return true;
                    };
                Results r;
                if (parted) {
                    // In the model's parts on its share of the threads, as a replayed realisation
                    // is (`run_realisation`): each part's build set by name as this one is.
                    const NamedInputs inputs = inputs_of(*s, design);
                    PreparedRun prepared;
                    prepared.system = s;
                    prepared.build_ms = build_ms;
                    prepared.prepare = [&inputs, &design, i](System& part, const Project&) {
                        set_inputs(part, inputs, design.seed, i, !design.is_designed());
                    };
                    prepared.keep = parts_kept ? &*parts_kept : nullptr;
                    options.threads = share;
                    r = run_whole_or_split(project, options, &prepared);
                    const Json& split = r.stats.get("split");
                    if (split.get("used") == Json(true)) {
                        const int over = static_cast<int>(split.get("workers").as_int());
                        int seen = split_over.load();
                        while (seen < over && !split_over.compare_exchange_weak(seen, over)) {
                        }
                    } else {
                        in_parts.store(false);
                    }
                } else {
                    r = run_project(project, s, options);
                }
                r.share_outputs(outs);
                if (own) {
                    take_own(values, own->values[static_cast<std::size_t>(row)], own->t[static_cast<std::size_t>(row)], r, kept,
                             static_cast<std::size_t>(row), grid);
                    take_sums(values, r, outs->outputs, sums, kept.size(), static_cast<std::size_t>(row), grid,
                              &own->values[static_cast<std::size_t>(row)]);
                } else {
                    take(values, r, kept, tk, static_cast<std::size_t>(row), grid, buf);
                    take_sums(values, r, outs->outputs, sums, kept.size(), static_cast<std::size_t>(row), grid,
                              static_cast<std::vector<T>*>(nullptr));
                }
            } catch (...) {
                if (halted.load() || (stopped && stopped())) {
                    // Stopped, not failed: the others stop too.
                    halted.store(true);
                    stop.store(true);
                    break;
                }
                if (i == frm) {
                    // A failure in the first realisation fails the run, and the others stop.
                    first_failure = std::current_exception();
                    stop.store(true);
                    break;
                }
                message = error_info(std::current_exception()).shown;
            }
            if (message) {
                ran[static_cast<std::size_t>(row)] = 0;
                for (auto& M : values) std::fill(M.begin() + row * static_cast<long long>(times), M.begin() + (row + 1) * static_cast<long long>(times),
                                                 static_cast<T>(NaN));
                if (own) {
                    // The output times, and NaN at them.
                    own->t[static_cast<std::size_t>(row)] = grid;
                    own->values[static_cast<std::size_t>(row)].assign(values.size() * times, static_cast<T>(NaN));
                }
            }
            shares[static_cast<std::size_t>(slot)].store(0.0);
            std::lock_guard<std::mutex> hold(progress_lock);
            if (message) failures.push_back({i, std::move(*message)});
            done++;
            if (on_progress) on_progress(done, span);
            if (on_part) on_part(done, span, shared_out());
        }
    };
    std::vector<std::exception_ptr> errors(static_cast<std::size_t>(side));
    std::vector<std::shared_ptr<System>> systems{sys};
    auto task = [&](int k, bool parted) {
        try {
            work(systems[static_cast<std::size_t>(k)], k, parted);
        } catch (...) {
            stop.store(true);
            errors[static_cast<std::size_t>(k)] = std::current_exception();
        }
    };
    // `n` tasks, this thread one of them, each on a system of its own.
    auto share_out = [&](int n, bool parted) {
        while (static_cast<int>(systems.size()) < n) systems.push_back(clone_for_thread(*sys));
        std::vector<std::thread> helpers;
        try {
            for (int k = 1; k < n; k++) helpers.emplace_back(task, k, parted);
        } catch (...) {
            // A thread the system would not give: those started finish what they are on, and stop.
            stop.store(true);
            for (auto& h : helpers) h.join();
            throw;
        }
        task(0, parted);
        for (auto& h : helpers) h.join();
    };
    // Two at a time in their parts -- or one, where the memory has room for no more -- each split
    // over its share of the threads, until they are done, or one is solved whole after all. Each
    // over every thread, two were twice as many threads as cores, and slower: one at a time where
    // a share would be one thread, which is no split.
    out.threads = 1;
    if (in_parts.load()) {
        int together = static_cast<int>(std::clamp(static_cast<long long>(std::min(PROB_IN_PARTS_AT_ONCE, held)), 1LL, span));
        if (most / together < 2) together = 1;
        share = most / together;
        share_out(together, true);
        out.threads = together;
    }
    // Side by side, each whole: all of them, or those left.
    const long long left = to - std::min(next.load(), to);
    if (!in_parts.load() && !stop.load() && left > 0) {
        const int ntasks = static_cast<int>(std::clamp(static_cast<long long>(held), 1LL, left));
        share_out(ntasks, false);
        out.threads = ntasks;
    }
    out.parts = in_parts.load() ? split_over.load() : 0;
    if (halted.load()) throw SolverError("aborted", "Simulation aborted", 0.0);
    for (const auto& e : errors)
        if (e) std::rethrow_exception(e);
    if (first_failure) std::rethrow_exception(first_failure);
    std::stable_sort(failures.begin(), failures.end(), [](const Failure& a, const Failure& b) { return a.i < b.i; });
    return out;
}

/// `Matrix{T}(undef, times, span)` for every kept series, refused as Julia refuses one.
template <typename T>
Held<T> make_held(std::size_t count, long long times, long long span) {
    if (count == 0) return {};
    long long n = jl_array_count(times, span);
    try {
        Held<T> held;
        held.reserve(count);
        for (std::size_t k = 0; k < count; k++) held.emplace_back(static_cast<std::size_t>(n));
        return held;
    } catch (const std::bad_alloc&) {
        throw JuliaError("OutOfMemoryError", "OutOfMemoryError()");
    } catch (const std::length_error&) {
        throw JuliaError("OutOfMemoryError", "OutOfMemoryError()");
    }
}

/// The realisations' series, held as `T`, and how they were shared out and what failed; with
/// `own_times` each realisation on its own times as well, into `own_values` and `own_t`.
template <typename T>
SharedOut fill_values(Held<T>& values, std::vector<std::uint8_t>& ran, const std::shared_ptr<const Project>& project,
                      const std::shared_ptr<System>& sys, const SampleDesign& design, const ValueTable& eff, long long frm, long long to,
                      const std::vector<Json>& kept, const std::vector<HeldSum>& sums, const std::shared_ptr<const OutputIndex>& outs,
                      const std::vector<double>& grid, const ProbabilisticOptions& o, double build_ms, std::vector<std::vector<T>>& own_values,
                      std::vector<std::vector<double>>& own_t) {
    values = make_held<T>(kept.size() + sums.size(), static_cast<long long>(grid.size()), to - frm);
    Take tk = make_take(kept);
    // 0: every core; any other number as Julia's `threads` (clamped to at least one).
    int threads = o.threads == 0 ? most_threads() : o.threads;
    if (!o.own_times)
        return run_parallel(values, ran, project, sys, design, eff, frm, to, kept, tk, sums, outs, grid, o.on_progress, o.on_part, o.stopped,
                            threads, o.at_once, build_ms, keep_parts_most(o.keep_parts));
    // An entry per realisation, each written by the thread that runs it.
    OwnHeld<T> own;
    own.values.resize(static_cast<std::size_t>(std::max(0LL, to - frm)));
    own.t.resize(own.values.size());
    SharedOut out = run_parallel(values, ran, project, sys, design, eff, frm, to, kept, tk, sums, outs, grid, o.on_progress, o.on_part,
                                 o.stopped, threads, o.at_once, build_ms, keep_parts_most(o.keep_parts), &own);
    own_values = std::move(own.values);
    own_t = std::move(own.t);
    return out;
}

ProbabilisticResults run_design(const std::shared_ptr<const Project>& project, const std::shared_ptr<System>& sys, const SampleDesign& design,
                                const ProbabilisticOptions& o, double started, double build_ms) {
    const std::vector<PlanEntry>& plan = design.plan;
    const long long iterations = design.iterations;
    if (o.own_times && project->output_mode != "both")
        throw ArgumentError("own_times keeps each realisation on its own times, the solver's steps and the output times, which a run "
                            "reports with the output times spaced 'both' (this model's are " +
                            std::string(project->output_mode == "solver" ? "the solver's steps alone" : "a grid") + ")");
    auto [frm, to] = realisation_slice(o.range, iterations);
    ValueTable eff = effective_values(design, frm, to);
    ProbabilisticResults r;
    // What each realisation ran with, recorded: a draw that is no number as the value held over.
    r.samples = eff;

    // Which series there are is the built system's to say, so every realisation -- the first
    // with the rest -- runs on the threads.
    std::shared_ptr<const OutputIndex> outs = index_outputs(outputs_of(*sys, *project));
    std::set<std::string> names;
    if (o.keep) names.insert(o.keep->begin(), o.keep->end());
    std::vector<std::size_t> wanted;
    for (std::size_t k = 0; k < outs->outputs.size(); k++) {
        const Json& out = outs->outputs[k];
        if (!can_be_endpoint(out.get("kind"))) continue;
        if (o.keep_by) {
            if (!o.keep_by(keep_name(out), out)) continue;
        } else if (o.keep) {
            const Json& label = out.get("label");
            if (!(names.count(keep_name(out)) || (label.is_string() && names.count(label.as_string())))) continue;
        }
        wanted.push_back(k);
    }
    // And sums of others, after them: a sub-system named in `keep`, what it holds added up.
    const std::vector<HeldSum> sums = held_sums(o, outs->outputs);
    std::unordered_map<long long, long long> column;   // a varied input's slot -> its row, from 1
    if (!design.is_designed())
        for (std::size_t k = 0; k < plan.size(); k++)
            if (design.varies[k]) column[plan[k].slot] = static_cast<long long>(k) + 1;
    for (const Json& out : outs->outputs) {
        if (!(out.get("source") == "P")) continue;
        auto it = column.find(out.get("offset").as_int());
        if (it == column.end()) continue;
        r.inputs.push_back(Json::object({{"output", out}, {"k", Json(it->second)}}));
    }
    std::vector<double> grid = project->time_grid();
    const long long times = static_cast<long long>(grid.size());
    const long long series = static_cast<long long>(wanted.size() + sums.size());
    std::string precision = hold_precision(series, times, iterations, o.most_bytes);
    ShapeEstimate size = estimate(series, times, iterations, precision);
    if (size.bytes > (o.large ? o.asked_bytes : o.most_bytes)) {
        std::string what = design.is_designed() ? "runs" : "realisations";
        std::string fewer = design.is_tornado() ? "fewer inputs" : design.is_gsa() ? "a smaller design" : "fewer realisations";
        std::string extra = precision == "float32" ? " even held as float32" : "";
        // `large` is offered where it would go ahead: not where it was given, nor past `asked_bytes`.
        std::string how = !o.large && size.bytes <= o.asked_bytes
                              ? "; pass large=true to go ahead on a machine with the memory for it, or choose fewer endpoints, or " + fewer + "."
                              : ", more than a run may hold with large=true or without; choose fewer endpoints, or " + fewer + ".";
        throw JuliaError("ErrorException", std::to_string(iterations) + " " + what + " of " + std::to_string(series) + " series over " +
                                               std::to_string(times) + " times is " + size.text + extra + how);
    }
    // Read off each run as they are; the run holds them and the sums after them.
    std::vector<Json> kept;
    for (std::size_t k : wanted) kept.push_back(outs->outputs[k]);
    r.outputs = kept;
    for (const HeldSum& g : sums) r.outputs.push_back(g.output);
    r.ran.assign(static_cast<std::size_t>(to - frm), 1);
    SharedOut ranit = precision == "float32"
                          ? fill_values(r.values32, r.ran, project, sys, design, eff, frm, to, kept, sums, outs, grid, o, build_ms, r.own_values32, r.own_t)
                          : fill_values(r.values, r.ran, project, sys, design, eff, frm, to, kept, sums, outs, grid, o, build_ms, r.own_values, r.own_t);
    r.on_own_times = o.own_times;
    const std::vector<Failure>& failures = ranit.failures;
    Json trouble = Json::array();
    for (std::size_t k = 0; k < failures.size() && k < 5; k++)
        trouble.push(Json("realisation " + std::to_string(failures[k].i + 1) + ": " + failures[k].message));
    r.stats = Json::object({{"failed", Json(static_cast<long long>(failures.size()))}, {"trouble", trouble}, {"ms", Json(1000 * (now_s() - started))}});
    for (const auto& [k, v] : design.stats.obj()) r.stats.set(k, v);
    r.stats.set("threads", Json(static_cast<long long>(std::max(1, ranit.threads))));
    // Solved in the model's parts, each over so many threads, as the application's own sample
    // says it (`parts`).
    if (ranit.parts > 1) r.stats.set("parts", Json(static_cast<long long>(ranit.parts)));
    r.t = std::move(grid);
    r.precision = precision;
    r.plan = plan;
    r.names = design.names;
    r.iterations = iterations;
    r.first = frm + 1;
    r.last = to;
    r.project = project;
    r.gsa_design = design.gsa_design;
    return r;
}

}  // namespace

double grid_share(const std::vector<double>& grid, double at) {
    if (!std::isfinite(at)) return 0.0;
    // How many output times are at or before `at` (Julia's `searchsortedlast`).
    const std::size_t n = static_cast<std::size_t>(std::upper_bound(grid.begin(), grid.end(), at) - grid.begin());
    return static_cast<double>(n) / static_cast<double>(std::max<std::size_t>(1, grid.size()));
}

std::vector<double> ProbabilisticResults::realisations(std::size_t w) const {
    if (!single()) return values.at(w);
    const std::vector<float>& v = values32.at(w);
    return std::vector<double>(v.begin(), v.end());
}

std::vector<double> ProbabilisticResults::own_series(std::size_t w, long long i) const {
    (void)outputs.at(w);   // a series the run kept, else std::out_of_range
    if (!on_own_times) {
        std::vector<double> out(t.size());
        for (std::size_t j = 0; j < t.size(); j++) out[j] = value(w, i, j);
        return out;
    }
    const std::size_t n = own_t.at(static_cast<std::size_t>(i)).size();
    std::vector<double> out(n);
    if (single()) {
        const float* v = own_values32.at(static_cast<std::size_t>(i)).data() + w * n;
        for (std::size_t j = 0; j < n; j++) out[j] = static_cast<double>(v[j]);
    } else {
        const double* v = own_values.at(static_cast<std::size_t>(i)).data() + w * n;
        for (std::size_t j = 0; j < n; j++) out[j] = v[j];
    }
    return out;
}

std::vector<std::string> ProbabilisticResults::labels() const {
    std::vector<std::string> out;
    for (const Json& o : outputs) out.push_back(o.get("label").is_string() ? o.get("label").as_string() : julia_string(o.get("label")));
    return out;
}

std::size_t ProbabilisticResults::index_of(const std::string& label) const {
    for (std::size_t k = 0; k < outputs.size(); k++)
        if (outputs[k].get("label") == label) return k;
    throw JuliaError("KeyError", "KeyError: key " + julia_quote("No kept series labelled '" + label + "'") + " not found");
}

std::vector<double> ProbabilisticResults::sample(const std::string& name) const {
    for (std::size_t k = 0; k < names.size(); k++) {
        if (names[k] != name) continue;
        std::vector<double> out;
        for (long long i = 0; i < samples.realisations; i++) out.push_back(samples(k, i));
        return out;
    }
    throw JuliaError("KeyError", "KeyError: key " + julia_quote("No sampled input named '" + name + "'") + " not found");
}

std::pair<long long, long long> realisation_slice(const std::optional<std::pair<double, double>>& range, long long iterations) {
    if (!range) return {0, iterations};
    // Julia's `round`: the nearest, a tie to the even one; `Int` of it refused past 64 bits.
    long long first = jl_to_int(std::nearbyint(range->first));
    long long last = jl_to_int(std::nearbyint(range->second));
    long long frm = std::max(0LL, std::min(iterations - 1, wrap_add(first, -1)));
    long long to = std::max(frm + 1, std::min(iterations, last));
    return {frm, to};
}

std::vector<std::vector<double>> take_realisation(Results& res, const std::vector<Json>& kept, const std::vector<double>& grid) {
    Held<double> values(kept.size(), std::vector<double>(grid.size(), 0.0));
    std::vector<double> buf(kept.size() * grid.size(), 0.0);
    take(values, res, kept, make_take(kept), 0, grid, buf);
    return values;
}

bool realisations_in_parts(const SplitPlan& plan, int threads) {
    return plan.use && plan.predicted && *plan.predicted >= threads / 2.0;
}

std::string in_parts_text(long long at) {
    if (at <= 1) return "one after another";
    return (at == 2 ? std::string("two") : std::to_string(at)) + " at a time";
}

ProbabilisticResults run_probabilistic(std::shared_ptr<const Project> project, const ProbabilisticOptions& options) {
    const double started = now_s();
    auto sys = std::make_shared<System>(project);
    // What a split weighs a part's build against.
    const double build_ms = 1000 * (now_s() - started);
    SampleDesign design = design_for(*project, *sys, options);
    return run_design(project, sys, design, options, started, build_ms);
}

Replay run_realisation(std::shared_ptr<const Project> project, long long number, const DesignOptions& options,
                       const RunOptions& run) {
    const double built = now_s();
    auto sys = std::make_shared<System>(project);
    SampleDesign design = design_for(*project, *sys, options);
    const long long i = std::min(design.iterations - 1, std::max(0LL, wrap_add(number, -1)));
    ValueTable eff = effective_values(design, i, i + 1);
    apply_realisation(*sys, design, eff, 0, i);
    // Solved in the model's parts at once where a run of the model would be, each part's build
    // set by name as the whole one is: on an assessment, a minute where whole it is several.
    PreparedRun prepared;
    prepared.system = sys;
    prepared.build_ms = 1000 * (now_s() - built);
    const NamedInputs inputs = inputs_of(*sys, design);
    const Json seed = design.seed;
    const bool sample = !design.is_designed();
    prepared.prepare = [inputs, seed, i, sample](System& part, const Project&) { set_inputs(part, inputs, seed, i, sample); };
    Replay out;
    out.results = run_whole_or_split(project, run, &prepared);
    const bool tornado = design.is_tornado();
    for (std::size_t k = 0; k < design.plan.size(); k++) {
        // Held: not varied, at the model's value in a tornado's point, or held over from a
        // realisation before, the draw being no number.
        const double value = eff(k, 0);
        const bool held = !design.varies[k] || !std::isfinite(design.values(k, i)) || (tornado && value == design.best[k]);
        out.values.push_back({design.names[k], value, held});
    }
    out.number = i + 1;
    out.iterations = design.iterations;
    return out;
}

}  // namespace kompartment
