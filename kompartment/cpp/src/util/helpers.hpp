// Threads with nothing of their own left to do, lent to the work still going on in other threads
// of the same run: a split run's workers once its queue of parts is empty (engine/split), lent to
// the parts still running, whose block LUs share out their factorisations and solves
// (solvers/sparselu).
//
// A thread whose work can be shared hands it over (`share`) and works at it itself; the helpers
// that come while it lasts take part in it. It never waits for a helper to come: a helper asleep
// joins once it wakes, or not at all, and the work comes to the same either way.

#pragma once

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <optional>
#include <thread>
#include <vector>

namespace kompartment {

class Helpers {
public:
    /// For `owners` threads that may each share their work, numbered from zero.
    explicit Helpers(int owners);
    Helpers(const Helpers&) = delete;
    Helpers& operator=(const Helpers&) = delete;

    /// The calling thread helps: it takes part in whatever is shared, and sleeps while nothing
    /// is, until `stop`.
    void help();
    /// Ends `help` on every thread in it, and on any thread that calls it after.
    void stop();
    /// Whether helpers keep looking for work rather than sleep while there is none: tests, so
    /// that helpers come at once and take part in work too short for one woken to reach.
    void stay_awake(bool awake) noexcept { awake_.store(awake, std::memory_order_relaxed); }
    /// How many threads are helping, and how many times one has taken part in work shared.
    int helping() const noexcept { return helping_.load(std::memory_order_relaxed); }
    long long joined() const noexcept { return joined_.load(std::memory_order_relaxed); }

    /// Runs `body(false)` on this thread, owner `owner`, and `body(true)` on every helper that
    /// comes while it runs, once each; returns once every thread that ran it has returned.
    /// `body` returns once nothing is left of the work for it to do, and does not throw.
    void share(int owner, const std::function<void(bool)>& body);

private:
    /// One owner's work: a round of its own, odd while the work is open to helpers, and how many
    /// helpers are in it.
    struct alignas(64) Slot {
        std::atomic<std::uint64_t> round{0};
        std::atomic<int> inside{0};
        std::atomic<const std::function<void(bool)>*> body{nullptr};
    };
    bool join(Slot& slot, std::uint64_t& last);

    const int owners_;
    std::unique_ptr<Slot[]> slots_;
    std::atomic<std::uint64_t> posted_{0};
    std::atomic<bool> stopped_{false};
    std::atomic<bool> awake_{false};
    std::atomic<int> helping_{0};
    std::atomic<long long> joined_{0};
    std::atomic<int> sleeping_{0};
    std::mutex sleep_;
    std::condition_variable woken_;
};

/// The helpers this thread may share its work with, and its number among their owners: none
/// (null) but on a split run's worker running a part.
Helpers* helpers_here() noexcept;
int helpers_owner() noexcept;

/// Sets them for this thread while it lives, and puts back what was there.
class HelpersHere {
public:
    HelpersHere(Helpers* helpers, int owner) noexcept;
    ~HelpersHere();
    HelpersHere(const HelpersHere&) = delete;
    HelpersHere& operator=(const HelpersHere&) = delete;

private:
    Helpers* was_;
    int was_owner_;
};

/// Threads started to help this one while it lives -- a run solved whole, whose other cores
/// have nothing to do (engine/split): up to `count` of them, as many as the system will start,
/// this thread their only owner (`helpers_here`). Ended and waited for when it goes, and what
/// this thread's helpers were put back.
class HelperThreads {
public:
    explicit HelperThreads(int count);
    ~HelperThreads();
    HelperThreads(const HelperThreads&) = delete;
    HelperThreads& operator=(const HelperThreads&) = delete;
    /// How many threads were started.
    int started() const noexcept { return static_cast<int>(threads_.size()); }

private:
    Helpers helpers_{1};
    std::vector<std::thread> threads_;
    std::optional<HelpersHere> here_;
};

/// Lets the processor rest a moment in a loop that waits on another thread.
void cpu_relax() noexcept;

/// A wait that looks again and again: the processor rests a moment at each of the first few
/// looks, and after that the thread gives its core to any other ready to run -- a helper
/// holding the work waited for that the system has set aside, or another program -- rather
/// than keep it busy looking. With more threads ready than cores, a thread that only looked
/// would keep the one it waits for off a core: a pass shared with nine helpers then took
/// longer at some calls than at others, and a run solved whole took longer. A wait whose
/// patience is counted in looks (the block LU's solve) keeps plain ones, `cpu_relax`.
class Backoff {
public:
    void pause() noexcept {
        if (looks_ < RESTS) {
            looks_++;
            cpu_relax();
        } else {
            std::this_thread::yield();
        }
    }
    void reset() noexcept { looks_ = 0; }

private:
    static constexpr int RESTS = 64;
    int looks_ = 0;
};

}  // namespace kompartment
