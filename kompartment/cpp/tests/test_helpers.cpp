// The threads a split run lends the parts still running once it has none left to take
// (src/util/helpers.cpp): work shared is done once, piece by piece, by whoever comes; several
// owners share at once; an owner never waits for a helper that does not come, and waits for
// every one that did before it goes on; help ends when it is told to, before or after it starts.

#include <atomic>
#include <chrono>
#include <cstdio>
#include <functional>
#include <thread>
#include <vector>

#include "check.hpp"
#include "util/helpers.hpp"

using namespace kompartment;

namespace {

/// Pieces of work, each done once: how many times each was done, and by whom.
struct Pieces {
    explicit Pieces(int n) : done(static_cast<std::size_t>(n)), count(n) {}
    std::vector<std::atomic<int>> done;
    std::atomic<int> next{0};
    std::atomic<int> by_helpers{0};
    const int count;
    std::function<void(bool)> body() {
        return [this](bool helper) {
            for (;;) {
                const int k = next.fetch_add(1);
                if (k >= count) return;
                done[static_cast<std::size_t>(k)].fetch_add(1);
                if (helper) by_helpers.fetch_add(1);
            }
        };
    }
    bool each_once() const {
        for (const auto& d : done)
            if (d.load() != 1) return false;
        return true;
    }
};

}  // namespace

int main() {
    // No one helping: the owner does it all, and no one else is asked.
    {
        Helpers helpers(1);
        Pieces p(100);
        helpers.share(0, p.body());
        CHECK(p.each_once() && p.by_helpers.load() == 0 && helpers.joined() == 0 && helpers.helping() == 0);
    }

    // Three owners sharing at once, four threads helping: every piece of every round done once,
    // some of them by the helpers; each owner sure, as `share` returns, that nothing of its work
    // goes on (the pieces are counted after).
    {
        const int owners = 3, helping = 4, rounds = 3000;
        Helpers helpers(owners);
        std::vector<std::thread> helper_threads;
        for (int h = 0; h < helping; h++) helper_threads.emplace_back([&] { helpers.help(); });
        std::atomic<int> wrong{0};
        std::atomic<long long> by_helpers{0};
        std::vector<std::thread> owner_threads;
        for (int o = 0; o < owners; o++) {
            owner_threads.emplace_back([&, o] {
                for (int r = 0; r < rounds; r++) {
                    Pieces p(1 + (r * 7 + o) % 97);
                    helpers.share(o, p.body());
                    if (!p.each_once()) wrong.fetch_add(1);
                    by_helpers.fetch_add(p.by_helpers.load());
                }
            });
        }
        for (auto& t : owner_threads) t.join();
        CHECK(helpers.helping() == helping);
        helpers.stop();
        for (auto& t : helper_threads) t.join();
        CHECK_MSG(wrong.load() == 0, std::to_string(wrong.load()) + " rounds with a piece not done once");
        CHECK_MSG(by_helpers.load() > 0 && helpers.joined() > 0, "the helpers took part");
        CHECK(helpers.helping() == 0);
        std::printf("work shared: %d owners, %d rounds each, %lld pieces done by helpers, %lld times joined\n", owners, rounds,
                    by_helpers.load(), helpers.joined());
    }

    // A helper at work when the owner has done its share: the owner waits for it, so that what
    // the work reads is still there when the helper reads it.
    {
        Helpers helpers(1);
        std::thread helper([&] { helpers.help(); });
        while (helpers.helping() == 0) std::this_thread::yield();
        int waited = 0;
        for (int r = 0; r < 200; r++) {
            std::atomic<bool> helper_in{false};
            std::atomic<bool> helper_out{false};
            std::atomic<bool> owner_done{false};
            const std::function<void(bool)> body = [&](bool is_helper) {
                if (!is_helper) {
                    // Give a helper the time to come, then go.
                    const auto until = std::chrono::steady_clock::now() + std::chrono::microseconds(200);
                    while (!helper_in.load() && std::chrono::steady_clock::now() < until) std::this_thread::yield();
                    owner_done = true;
                    return;
                }
                helper_in = true;
                std::this_thread::sleep_for(std::chrono::microseconds(300));
                helper_out = true;
            };
            helpers.share(0, body);
            if (helper_in.load()) {
                CHECK(helper_out.load());
                waited++;
            }
        }
        helpers.stop();
        helper.join();
        CHECK_MSG(waited > 0, "a helper came at least once");
        std::printf("the owner waited for a helper still at work: %d rounds of 200\n", waited);
    }

    // Help ended before it starts: it returns at once; and work shared after has no helper.
    {
        Helpers helpers(2);
        helpers.stop();
        helpers.help();
        CHECK(helpers.helping() == 0);
        Pieces p(10);
        helpers.share(1, p.body());
        CHECK(p.each_once() && p.by_helpers.load() == 0);
    }

    // Helpers asleep: woken by work shared, and by the end of help.
    {
        Helpers helpers(1);
        std::vector<std::thread> helper_threads;
        for (int h = 0; h < 3; h++) helper_threads.emplace_back([&] { helpers.help(); });
        while (helpers.helping() < 3) std::this_thread::yield();
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        int helped = 0;
        for (int r = 0; r < 50; r++) {
            Pieces p(2000);
            helpers.share(0, p.body());
            CHECK(p.each_once());
            helped += p.by_helpers.load() > 0 ? 1 : 0;
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(20));
        helpers.stop();
        for (auto& t : helper_threads) t.join();
        CHECK(helpers.helping() == 0);
        std::printf("helpers woken from sleep: they took part in %d rounds of 50\n", helped);
    }

    // This thread's helpers, set while a scope lasts and put back after.
    {
        CHECK(helpers_here() == nullptr);
        Helpers a(2), b(3);
        {
            HelpersHere here(&a, 1);
            CHECK(helpers_here() == &a && helpers_owner() == 1);
            {
                HelpersHere inner(&b, 2);
                CHECK(helpers_here() == &b && helpers_owner() == 2);
            }
            CHECK(helpers_here() == &a && helpers_owner() == 1);
        }
        CHECK(helpers_here() == nullptr && helpers_owner() == 0);
        std::thread other([&] { CHECK(helpers_here() == nullptr); });
        other.join();
    }
    return check::summary("test_helpers");
}
