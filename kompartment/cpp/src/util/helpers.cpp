#include "util/helpers.hpp"

#include <thread>
#include <vector>

#if defined(_MSC_VER) && (defined(_M_X64) || defined(_M_IX86))
#include <immintrin.h>
#elif defined(_MSC_VER) && defined(_M_ARM64)
#include <intrin.h>
#endif

namespace kompartment {

namespace {

thread_local Helpers* here = nullptr;
thread_local int here_owner = 0;

/// How many times a helper with nothing to do looks again before it sleeps: a few microseconds.
constexpr int LOOKS_BEFORE_SLEEP = 256;

}  // namespace

void cpu_relax() noexcept {
#if defined(_MSC_VER) && (defined(_M_X64) || defined(_M_IX86))
    _mm_pause();
#elif defined(_MSC_VER) && defined(_M_ARM64)
    __yield();
#elif defined(__x86_64__) || defined(__i386__)
    __builtin_ia32_pause();
#elif defined(__aarch64__) || defined(__arm__)
    __asm__ __volatile__("yield");
#else
    std::this_thread::yield();
#endif
}

Helpers::Helpers(int owners) : owners_(owners < 1 ? 1 : owners), slots_(new Slot[static_cast<std::size_t>(owners < 1 ? 1 : owners)]) {}

// The order of the steps below is what makes it safe, and every one of them is sequentially
// consistent: an owner opens its slot (an odd round) before it says so (`posted_`), and closes it
// (an even round) before it reads how many helpers are inside; a helper says it is inside before
// it reads the round again. So a helper that finds the same open round on that second reading
// is counted by the owner, which waits for it, and one that comes after the owner has counted
// finds the round closed, and does nothing. Nothing is lost between a helper's last look and its
// sleep: it sleeps only while `posted_` is what it was before that look, read under the lock the
// owner takes before it wakes the sleepers.

void Helpers::help() {
    std::vector<std::uint64_t> last(static_cast<std::size_t>(owners_), 0);
    helping_.fetch_add(1, std::memory_order_relaxed);
    for (;;) {
        const std::uint64_t seen = posted_.load(std::memory_order_seq_cst);
        if (stopped_.load(std::memory_order_seq_cst)) break;
        bool joined = false;
        for (int s = 0; s < owners_; s++) joined = join(slots_[static_cast<std::size_t>(s)], last[static_cast<std::size_t>(s)]) || joined;
        if (joined) continue;
        int looks = 0;
        while (posted_.load(std::memory_order_seq_cst) == seen && (looks < LOOKS_BEFORE_SLEEP || awake_.load(std::memory_order_relaxed))) {
            cpu_relax();
            looks++;
        }
        if (posted_.load(std::memory_order_seq_cst) != seen) continue;
        std::unique_lock<std::mutex> hold(sleep_);
        sleeping_.fetch_add(1, std::memory_order_seq_cst);
        woken_.wait(hold, [&] { return posted_.load(std::memory_order_seq_cst) != seen || stopped_.load(std::memory_order_seq_cst); });
        sleeping_.fetch_sub(1, std::memory_order_seq_cst);
    }
    helping_.fetch_sub(1, std::memory_order_relaxed);
}

void Helpers::stop() {
    stopped_.store(true, std::memory_order_seq_cst);
    posted_.fetch_add(1, std::memory_order_seq_cst);
    { std::lock_guard<std::mutex> hold(sleep_); }
    woken_.notify_all();
}

bool Helpers::join(Slot& slot, std::uint64_t& last) {
    const std::uint64_t round = slot.round.load(std::memory_order_seq_cst);
    if ((round & 1) == 0 || round == last) return false;
    slot.inside.fetch_add(1, std::memory_order_seq_cst);
    if (slot.round.load(std::memory_order_seq_cst) != round) {
        slot.inside.fetch_sub(1, std::memory_order_seq_cst);
        return false;
    }
    last = round;
    joined_.fetch_add(1, std::memory_order_relaxed);
    (*slot.body.load(std::memory_order_relaxed))(true);
    slot.inside.fetch_sub(1, std::memory_order_seq_cst);
    return true;
}

void Helpers::share(int owner, const std::function<void(bool)>& body) {
    Slot& slot = slots_[static_cast<std::size_t>(owner)];
    slot.body.store(&body, std::memory_order_relaxed);
    slot.round.fetch_add(1, std::memory_order_seq_cst);
    posted_.fetch_add(1, std::memory_order_seq_cst);
    if (sleeping_.load(std::memory_order_seq_cst) > 0) {
        { std::lock_guard<std::mutex> hold(sleep_); }
        woken_.notify_all();
    }
    body(false);
    slot.round.fetch_add(1, std::memory_order_seq_cst);
    Backoff wait;
    while (slot.inside.load(std::memory_order_seq_cst) != 0) wait.pause();
}

Helpers* helpers_here() noexcept { return here; }

int helpers_owner() noexcept { return here_owner; }

HelpersHere::HelpersHere(Helpers* helpers, int owner) noexcept : was_(here), was_owner_(here_owner) {
    here = helpers;
    here_owner = owner;
}

HelpersHere::~HelpersHere() {
    here = was_;
    here_owner = was_owner_;
}

HelperThreads::HelperThreads(int count) {
    for (int k = 0; k < count; k++) {
        try {
            threads_.emplace_back([this] {
                try {
                    helpers_.help();
                } catch (...) {
                    // A thread that cannot help (no memory for its own list) leaves it to the others.
                }
            });
        } catch (...) {
            break;   // as many as the system would start
        }
    }
    if (!threads_.empty()) here_.emplace(&helpers_, 0);
}

HelperThreads::~HelperThreads() {
    here_.reset();
    helpers_.stop();
    for (std::thread& t : threads_)
        if (t.joinable()) t.join();
}

}  // namespace kompartment
