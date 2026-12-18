// The application's sparse LUs (src/solvers/sparselu.cpp): against the Python
// package's port of them, which is the application's to the bit
// (julia/tools/sparse_fixtures.py), where the fixtures have been written; and
// always against a dense solve, in every mode and kind. A port of
// julia/test/solvers/sparselu.jl. Besides, the block LU a run's start before took, taken
// again (`blocks_first`, `MatrixCarry`), against the choice made afresh; and the block LU
// shared with threads that have nothing else to do against itself on one thread, to the bit,
// and the fixtures again shared.
//
//     PYTHONPATH=kompartment/python python3 kompartment/julia/tools/sparse_fixtures.py <scratch>/sparse
//     KOMPARTMENT_SPARSE_FIXTURES=<scratch>/sparse ./test_sparselu
//
// KOMPARTMENT_SPARSE_ONLY=python|dense|enough|lazy|kept|shared runs only that part (for a sanitizer build).

#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <limits>
#include <map>
#include <optional>
#include <string>
#include <thread>
#include <vector>

#include "util/parity.hpp"
#include "check.hpp"
#include "solvers/solvers.hpp"
#include "util/helpers.hpp"
#include "util/json.hpp"

using namespace kompartment;

namespace {

int hex_digit(char c) { return c <= '9' ? c - '0' : (c | 0x20) - 'a' + 10; }

/// Doubles from little-endian hex, to the bit.
Vec unhx(const Json& h) {
    const std::string& s = h.as_string();
    Vec out(s.size() / 16);
    for (std::size_t i = 0; i < out.size(); i++) {
        unsigned char bytes[8];
        for (int b = 0; b < 8; b++) {
            bytes[b] = static_cast<unsigned char>(hex_digit(s[16 * i + 2 * static_cast<std::size_t>(b)]) * 16 +
                                                  hex_digit(s[16 * i + 2 * static_cast<std::size_t>(b) + 1]));
        }
        std::memcpy(&out[i], bytes, 8);
    }
    return out;
}

/// Whether a solve's answer is the fixture's to the bit. A NaN is a NaN whatever its sign: which
/// one a subtraction of a NaN product gives is the compiler's choice (Apple clang gives the
/// fixture's own; g++ negates the product and adds).
bool same_answer(const Vec& x, const Json& h) {
    const Vec want = unhx(h);
    if (want.size() != x.size()) return false;
    for (std::size_t i = 0; i < x.size(); i++)
        if (!check::same_bits(x[i], want[i])) return false;
    return true;
}

std::vector<I32> ivec(const Json& list) {
    std::vector<I32> out;
    out.reserve(list.size());
    for (const Json& v : list.arr()) out.push_back(static_cast<I32>(v.as_int()));
    return out;
}

/// A fill as the fixtures hold one: null where there is none.
Json fill_or_nothing(I64 f) { return f < 0 ? Json() : Json(static_cast<long long>(f)); }

int mode_of(const std::string& mode) {
    return mode == "auto" ? slu::AUTO : mode == "refactor" ? slu::REFACTOR : slu::SPARSE_MODE;
}

/// A matrix case through the port as the Python package took it: what differs, or nothing.
std::optional<std::string> replay_matrix(const Json& c, const Json& ex) {
    const int n = static_cast<int>(c.get("n").as_int());
    const bool too_big = static_cast<double>(n) * n * 8 > c.get("denseMaxBytes").as_double();
    const Json& made = ex.get("made");
    if (c.get("mode") == "auto" && n < c.get("denseBelow").as_int() && !too_big) {
        return made.get("kind").as_int() == slu::DENSE ? std::nullopt : std::optional<std::string>("dense by size");
    }
    const bool has_mass = !c.get("mass").is_null();
    const Vec mass = has_mass ? unhx(c.get("mass")) : Vec(static_cast<std::size_t>(n), 1.0);
    // A case made as a run's start after one that took the block LU (`blocksFirst`).
    const Json& first = c.get("blocksFirst");
    SparseLUMatrix sw(n, ivec(c.get("colPtr")), ivec(c.get("rowIdx")), unhx(c.get("values")), mass, has_mass,
                      mode_of(c.get("mode").as_string()), c.get("denseFill").as_double(), too_big,
                      c.get("blocks").as_bool(), true, !first.is_null() && first.as_bool());
    if (!(sw.kind == made.get("kind").as_int() && made.get("ordering") == slu::ORDERINGS[sw.ordering] &&
          made.get("fill") == fill_or_nothing(sw.fill))) {
        return "chose kind " + std::to_string(sw.kind) + ", " + slu::ORDERINGS[sw.ordering] + ", fill " +
               std::to_string(sw.fill) + "; Python " + json_text(made, 0);
    }
    if (sw.kind == slu::DENSE) return std::nullopt;
    const JArray& ops = c.get("ops").arr();
    const JArray& steps = ex.get("steps").arr();
    Vec x(static_cast<std::size_t>(n), 0.0);
    for (std::size_t k = 0; k < ops.size() && k < steps.size(); k++) {
        const Json& op = ops[k];
        const Json& step = steps[k];
        if (op.has("form")) {
            const Json& f = op.get("form");
            std::vector<std::uint8_t> held;
            const bool has_held = !f.get("held").is_null();
            if (has_held) {
                for (const Json& v : f.get("held").arr()) {
                    held.push_back(static_cast<std::uint8_t>(v.is_bool() ? (v.as_bool() ? 1 : 0) : v.as_int()));
                }
            }
            const int st = slu::form(sw, f.get("a").as_double(), unhx(f.get("values")), has_held ? held.data() : nullptr);
            if (!(st == step.get("status").as_int() && step.get("fill") == fill_or_nothing(sw.fill) &&
                  sw.repivots == step.get("repivots").as_int() && sw.fallbacks == step.get("fallbacks").as_int())) {
                return "form " + std::to_string(k + 1) + ": status " + std::to_string(st) + ", fill " +
                       std::to_string(sw.fill) + ", repivots " + std::to_string(sw.repivots) + ", fallbacks " +
                       std::to_string(sw.fallbacks) + "; Python " + json_text(step, 0);
            }
            if (st != slu::OK) {
                if (!(sw.fail_column == step.get("column").as_int() &&
                      sw.fail_nonfinite == step.get("nonfinite").as_bool())) {
                    return "form " + std::to_string(k + 1) + " failed at " + std::to_string(sw.fail_column) +
                           ", Python at " + std::to_string(step.get("column").as_int());
                }
            }
        } else {
            std::fill(x.begin(), x.end(), 0.0);
            slu::solve(sw, unhx(op.get("solve")), x);
            if (!same_answer(x, step.get("x"))) return "solve " + std::to_string(k + 1);
        }
    }
    return std::nullopt;
}

/// A single-LU case through the port as the Python package took it: what differs, or nothing.
std::optional<std::string> replay_part(const Json& c, const Json& ex) {
    const int n = static_cast<int>(c.get("n").as_int());
    const std::vector<I32> colptr = ivec(c.get("colPtr"));
    const std::vector<I32> rowidx = ivec(c.get("rowIdx"));
    const bool has_mass = !c.get("mass").is_null();
    const Vec mass = has_mass ? unhx(c.get("mass")) : Vec(static_cast<std::size_t>(n), 1.0);
    const JArray& ops = c.get("ops").arr();
    const JArray& steps = ex.get("steps").arr();
    Vec x(static_cast<std::size_t>(n), 0.0);
    const std::string lu_kind = c.get("lu").as_string();
    if (lu_kind == "gp") {
        const slu::MiterStructure m = slu::miter_structure(n, colptr, rowidx);
        Vec mx(m.mi.size(), 0.0);
        slu::GP g(n);
        const bool rcm = c.get("order") == "rcm";
        std::vector<I32> q(static_cast<std::size_t>(n));
        for (int i = 0; i < n; i++) q[i] = i;
        if (rcm) {
            slu::miter_update(mx, 1e-3, unhx(c.get("values")), mass, has_mass, m.jtom, m.diag);
            q = slu::rcm_order(n, m.mp, m.mi);
            if (q != ivec(ex.get("order"))) return "reverse Cuthill-McKee's order";
        }
        for (std::size_t k = 0; k < ops.size() && k < steps.size(); k++) {
            const Json& op = ops[k];
            const Json& step = steps[k];
            if (op.has("form")) {
                slu::miter_update(mx, op.get("form").get("a").as_double(), unhx(op.get("form").get("values")), mass,
                                  has_mass, m.jtom, m.diag);
                slu::gp_factorize(g, m.mp, m.mi, mx, q, rcm, sv::INF);
                if (step.get("singular").as_bool()) {
                    if (!(g.singular && g.nonfinite == step.get("nonfinite").as_bool() &&
                          g.fail_original == step.get("column").as_int())) {
                        return "factorisation " + std::to_string(k + 1);
                    }
                } else if (!(!g.singular && g.lnz == step.get("lnz").as_int() && g.unz == step.get("unz").as_int() &&
                             g.flops == step.get("flops").as_int())) {
                    return "factorisation " + std::to_string(k + 1);
                }
            } else if (step.has("x")) {
                std::fill(x.begin(), x.end(), 0.0);
                slu::gp_solve(g, unhx(op.get("solve")), x);
                if (!same_answer(x, step.get("x"))) return "solve " + std::to_string(k + 1);
            }
        }
        return std::nullopt;
    }
    const bool by_blocks = lu_kind == "blocks";
    slu::BK bk;
    slu::RF rf;
    if (by_blocks) {
        auto [nblocks, block] = slu::block_triangular(n, colptr, rowidx);
        if (!(nblocks == ex.get("blocks").get("nblocks").as_int() && block == ivec(ex.get("blocks").get("block")))) {
            return "the blocks";
        }
        bk = slu::bk_new(n, colptr, rowidx, nblocks, block);
    } else {
        const Json& given = c.get("columns");
        const std::vector<I32> columns = given.is_null() ? std::vector<I32>() : ivec(given);
        rf = slu::rf_new(n, colptr, rowidx, columns, !given.is_null());
    }
    for (std::size_t k = 0; k < ops.size() && k < steps.size(); k++) {
        const Json& op = ops[k];
        const Json& step = steps[k];
        if (op.has("form")) {
            const double a = op.get("form").get("a").as_double();
            const Vec values = unhx(op.get("form").get("values"));
            const bool ok = by_blocks ? slu::bk_factor(bk, a, values, mass, has_mass)
                                      : slu::rf_factor(rf, a, values, mass, has_mass);
            const I64 work = by_blocks ? bk.ops : rf.ops;
            const I64 nnz = by_blocks ? bk.nnz : rf.nnz;
            const I64 repivots = by_blocks ? slu::bk_repivots(bk) : rf.repivots;
            const bool valid = by_blocks ? bk.valid : rf.valid;
            if (!(ok == step.get("ok").as_bool() && work == step.get("ops").as_int() &&
                  nnz == step.get("nnz").as_int() && repivots == step.get("repivots").as_int() &&
                  valid == step.get("valid").as_bool())) {
                return "factorisation " + std::to_string(k + 1) + ": ok " + std::to_string(ok) + ", ops " +
                       std::to_string(work) + ", nnz " + std::to_string(nnz) + ", repivots " +
                       std::to_string(repivots) + ", valid " + std::to_string(valid) + "; Python " +
                       json_text(step, 0);
            }
        } else if (step.has("x")) {
            std::fill(x.begin(), x.end(), 0.0);
            if (by_blocks) {
                slu::bk_solve(bk, unhx(op.get("solve")), x);
            } else {
                slu::rf_solve(rf, unhx(op.get("solve")), x);
            }
            if (!same_answer(x, step.get("x"))) return "solve " + std::to_string(k + 1);
        }
    }
    return std::nullopt;
}

void against_python(const std::string& dir) {
    const Json fx = parse_json(check::read_file(dir + "/sparselu.json"));
    std::map<long long, int> kinds;
    std::size_t k = 0;
    int again = 0;
    for (const Json& c : fx.get("matrices").arr()) {
        k += 1;
        const std::optional<std::string> why = replay_matrix(c, c.get("expect"));
        CHECK_MSG(!why, "matrix case " + std::to_string(k) + ": " + why.value_or(""));
        const long long kind = c.get("expect").get("made").get("kind").as_int();
        kinds[kind] += 1;
        const Json& first = c.get("blocksFirst");
        if (!first.is_null() && first.as_bool() && kind == slu::BLOCKS) again += 1;
    }
    // Every choice was made, and the block LU taken again after a start that took it.
    CHECK(kinds[slu::DENSE] > 0 && kinds[slu::SPARSE] > 0 && kinds[slu::WHOLE] > 0 && kinds[slu::BLOCKS] > 0);
    CHECK(again > 0);
    k = 0;
    for (const Json& c : fx.get("parts").arr()) {
        k += 1;
        const std::optional<std::string> why = replay_part(c, c.get("expect"));
        CHECK_MSG(!why, "single-LU case " + std::to_string(k) + " (" + c.get("lu").as_string() + "): " +
                            why.value_or(""));
    }
    std::printf("the sparse LUs against the Python package: %zu matrices, %zu single LUs\n",
                fx.get("matrices").size(), fx.get("parts").size());
}

// --- against a dense solve ----------------------------------------------------------------------------

/// Numbers made up the same on every machine (splitmix64).
struct Random {
    std::uint64_t state;
    std::uint64_t next() {
        std::uint64_t z = (state += 0x9e3779b97f4a7c15ull);
        z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
        z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
        return z ^ (z >> 31);
    }
    /// In [0, 1).
    double uniform() { return static_cast<double>(next() >> 11) * 0x1p-53; }
    /// A whole number from lo to hi.
    int between(int lo, int hi) { return lo + static_cast<int>(next() % static_cast<std::uint64_t>(hi - lo + 1)); }
    double normal() {
        const double u = 1.0 - uniform();
        const double v = uniform();
        return std::sqrt(-2.0 * std::log(u)) * std::cos(6.283185307179586 * v);
    }
};

double norm2(const Vec& v) {
    double s = 0.0;
    for (double x : v) s += x * x;
    return std::sqrt(s);
}

void against_dense() {
    Random rng{4};
    int solved = 0;
    for (int trial = 1; trial <= 80; trial++) {
        const int n = rng.between(2, 80);
        const int kind = trial % 4;
        std::vector<I32> rows, cols;
        auto entry = [&](int r, int c) {
            rows.push_back(r);
            cols.push_back(c);
        };
        for (int j = 0; j < n; j++) {
            entry(j, j);
            if (kind == 0) {                        // random entries
                const int more = rng.between(0, 3);
                for (int e = 0; e < more; e++) entry(rng.between(0, n - 1), j);
            } else if (kind == 1) {                 // a chain feeding down, with a little back flow
                if (j + 1 < n) entry(j + 1, j);
                if (j > 0 && rng.uniform() < 0.3) entry(j - 1, j);
            } else if (kind == 3) {                 // chains side by side feeding each other, no way back:
                                                    // one long run of blocks of one state, many levels deep
                if (j + 4 < n) entry(j + 4, j);
                const int more = rng.between(0, 2);
                for (int e = 0; e < more && j + 1 < n; e++) entry(rng.between(j + 1, n - 1), j);
            } else {                                // blocks of cells one way round
                if (j % 5 != 4 && j + 1 < n) entry(j + 1, j);
                if (j % 5 != 0) entry(j - 1, j);
                if (j + 5 < n) entry(j + 5, j);
            }
        }
        const Pattern p(n, rows, cols);
        const std::size_t nnz = p.nnz();
        const std::size_t N = static_cast<std::size_t>(n);
        for (int mode : {slu::AUTO, slu::REFACTOR, slu::SPARSE_MODE}) {
            Vec J0(nnz);
            for (double& v : J0) v = rng.normal();
            SparseLUMatrix sw(n, p.colptr, p.rowval, J0, Vec(N, 1.0), false, mode, 0.15, false, true);
            if (sw.kind == slu::DENSE) continue;
            for (double a : {1e-3, 0.5, 30.0}) {
                Vec J(nnz);
                for (std::size_t q = 0; q < nnz; q++) J[q] = J0[q] * (1 + 0.5 * rng.normal());
                if (slu::form(sw, a, J, nullptr) != slu::OK) continue;
                Vec A(N * N, 0.0);
                for (std::size_t i = 0; i < N; i++) A[i * N + i] = 1.0;
                for (int jj = 0; jj < n; jj++)
                    for (I32 q = p.colptr[jj]; q < p.colptr[jj + 1]; q++)
                        A[static_cast<std::size_t>(p.rowval[q]) * N + static_cast<std::size_t>(jj)] -= a * J[q];
                Vec b(N);
                for (double& v : b) v = rng.normal();
                Vec x(N, 0.0);
                slu::solve(sw, b, x);
                Vec residual(N, 0.0);
                for (std::size_t i = 0; i < N; i++) {
                    double s = 0.0;
                    for (std::size_t j = 0; j < N; j++) s += A[i * N + j] * x[j];
                    residual[i] = s - b[i];
                }
                CHECK(norm2(residual) <= 1e-9 * (norm2(A) * norm2(x) + norm2(b)));
                solved += 1;
            }
        }
    }
    CHECK(solved > 200);
    std::printf("the sparse LUs against a dense solve: %d systems\n", solved);
}

// --- the choice made without the trials that cannot change it -----------------------------------------

/// A pattern of one of six shapes, its diagonal always there: random entries; a chain feeding
/// down with a little back flow; blocks of cells one way round; chains side by side feeding each
/// other; dense blocks each feeding the next; and one ring, which is one block.
std::pair<std::vector<I32>, std::vector<I32>> made_up_pattern(Random& rng, int n, int shape) {
    std::vector<I32> rows, cols;
    auto entry = [&](int r, int c) {
        rows.push_back(r);
        cols.push_back(c);
    };
    const int width = rng.between(3, 12);
    for (int j = 0; j < n; j++) {
        entry(j, j);
        if (shape == 0) {
            const int more = rng.between(0, 3);
            for (int e = 0; e < more; e++) entry(rng.between(0, n - 1), j);
        } else if (shape == 1) {
            if (j + 1 < n) entry(j + 1, j);
            if (j > 0 && rng.uniform() < 0.3) entry(j - 1, j);
        } else if (shape == 2) {
            if (j % 5 != 4 && j + 1 < n) entry(j + 1, j);
            if (j % 5 != 0) entry(j - 1, j);
            if (j + 5 < n) entry(j + 5, j);
        } else if (shape == 3) {
            if (j + 4 < n) entry(j + 4, j);
            const int more = rng.between(0, 2);
            for (int e = 0; e < more && j + 1 < n; e++) entry(rng.between(j + 1, n - 1), j);
        } else if (shape == 4) {
            const int b0 = j - j % width;
            for (int i = b0; i < std::min(n, b0 + width); i++)
                if (i != j && rng.uniform() < 0.6) entry(i, j);
            if (b0 + width < n) entry(rng.between(b0 + width, std::min(n - 1, b0 + 2 * width - 1)), j);
        } else {
            entry((j + 1) % n, j);
            if (rng.uniform() < 0.2) entry(rng.between(0, n - 1), j);
        }
    }
    return {rows, cols};
}

/// Whether two answers are the same to the bit.
bool same_vec(const Vec& a, const Vec& b) {
    if (a.size() != b.size()) return false;
    for (std::size_t i = 0; i < a.size(); i++)
        if (!check::same_bits(a[i], b[i])) return false;
    return true;
}

/// Where its work reaches what it is given, a Gilbert-Peierls factorisation stops there, and
/// only there: the whole factorisation's work, ended where it ends, is then no less.
void gp_enough() {
    Random rng{7};
    int stopped = 0;
    int ran_on = 0;
    for (int trial = 1; trial <= 60; trial++) {
        const int n = rng.between(5, 120);
        auto [rows, cols] = made_up_pattern(rng, n, trial % 6);
        const Pattern p(n, rows, cols);
        const slu::MiterStructure m = slu::miter_structure(n, p.colptr, p.rowval);
        Vec J(p.nnz());
        for (double& v : J) v = rng.normal();
        // Now and then a column with nothing to pivot on, part of the way along.
        if (trial % 7 == 0) {
            const int j = rng.between(n / 2, n - 1);
            for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++) J[static_cast<std::size_t>(q)] = 0.0;
        }
        Vec mx(m.mi.size(), 0.0);
        slu::miter_update(mx, 1.0, J, Vec(static_cast<std::size_t>(n), 0.0), true, m.jtom, m.diag);
        const std::vector<I32> rcm = slu::rcm_order(n, m.mp, m.mi);
        for (bool by_rcm : {true, false}) {
            slu::GP whole(n);
            slu::gp_factorize(whole, m.mp, m.mi, mx, rcm, by_rcm, sv::INF);
            CHECK(!whole.reached);
            const double all = static_cast<double>(whole.flops);
            for (double enough : {0.0, 1.0, std::floor(all / 2), all, all + 1}) {
                slu::GP g(n);
                slu::gp_factorize(g, m.mp, m.mi, mx, rcm, by_rcm, sv::INF, enough);
                CHECK_MSG(g.reached == (all >= enough), "the factorisation stopped at " + std::to_string(g.flops) + " of " +
                                                             std::to_string(whole.flops) + ", given " + std::to_string(enough));
                if (g.reached) {
                    CHECK(static_cast<double>(g.flops) >= enough && g.flops <= whole.flops);
                    stopped += 1;
                } else {
                    // Not stopped: the whole factorisation, to the last count.
                    CHECK(g.flops == whole.flops && g.lnz == whole.lnz && g.unz == whole.unz && g.singular == whole.singular);
                    ran_on += 1;
                }
            }
        }
    }
    CHECK(stopped > 100 && ran_on > 60);
    std::printf("a Gilbert-Peierls factorisation stopped at its work: %d stopped, %d ran on\n", stopped, ran_on);
}

/// What the comparisons of the choice made lazily and in full came to.
struct Tally {
    int took = 0;            // made lazily
    int full = 0;            // made in full, by auto or refactor
    int settled_later = 0;   // made lazily, and settled by a fallback later
    int fallbacks = 0;
    int solves = 0;
    int gp_cheaper = 0;      // the block LU made within its budget, and the Gilbert-Peierls LU chosen over it
};

/// One matrix's choice, made lazily and in full: the same LU, its order, fill and pivots; then
/// six formations -- now and then a state of a block of its own with nothing on its diagonal, a
/// value that is no number, rows held -- each one's status, fill, pivots chosen again, fallbacks
/// and failure, and every solve, to the bit. A formation that falls back to the Gilbert-Peierls
/// LU after a choice that left its trials out works out that LU's column order and whether it
/// fills in, as the trials made in full did.
void compare_choices(Random& rng, int n, const Pattern& p, const Vec& J0, const Vec& mass, bool has_mass, int mode,
                     double dense_fill, bool too_big, int trial, Tally& tally) {
    const std::size_t nnz = p.nnz();
    const std::size_t N = static_cast<std::size_t>(n);
    std::vector<std::size_t> diag(N, nnz);   // where J holds each diagonal entry
    for (int j = 0; j < n; j++)
        for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++)
            if (p.rowval[static_cast<std::size_t>(q)] == j) diag[static_cast<std::size_t>(j)] = static_cast<std::size_t>(q);
    SparseLUMatrix lazy(n, p.colptr, p.rowval, J0, mass, has_mass, mode, dense_fill, too_big, true, true);
    SparseLUMatrix whole(n, p.colptr, p.rowval, J0, mass, has_mass, mode, dense_fill, too_big, true, false);
    const std::string at = "case " + std::to_string(trial) + " of " + std::to_string(n) + " states, mode " + std::to_string(mode);
    const bool same = lazy.kind == whole.kind && lazy.ordering == whole.ordering && lazy.fill == whole.fill &&
                      lazy.trial_repivots == whole.trial_repivots && lazy.current == whole.current;
    CHECK_MSG(same, at + ": chose kind " + std::to_string(lazy.kind) + ", " + slu::ORDERINGS[lazy.ordering] + ", fill " +
                        std::to_string(lazy.fill) + "; in full kind " + std::to_string(whole.kind) + ", " +
                        slu::ORDERINGS[whole.ordering] + ", fill " + std::to_string(whole.fill));
    if (!same) return;   // two LUs: what follows would compare unlike things
    CHECK(whole.settled);
    const bool lazily = !lazy.settled;
    if (lazily) {
        tally.took += 1;
        CHECK(lazy.kind == slu::BLOCKS);
    } else if (mode != slu::SPARSE_MODE && lazy.kind != slu::DENSE) {
        tally.full += 1;
        CHECK(lazy.has_q == whole.has_q && lazy.fills_in == whole.fills_in);
    }
    // The block LU made within its budget, and passed over all the same: the Gilbert-Peierls
    // LU is cheaper, which only its trial, made, can say.
    if (mode == slu::AUTO && whole.kind == slu::SPARSE && !whole.fills_in) {
        auto [nb, block] = slu::block_triangular(n, p.colptr, p.rowval);
        if (nb > 1) {
            slu::BK bk = slu::bk_new(n, p.colptr, p.rowval, nb, block);
            bk.limit = slu::OPS_BUDGET;
            if (slu::bk_factor(bk, 1e-3, J0, mass, has_mass)) tally.gp_cheaper += 1;
        }
    }
    if (lazy.kind == slu::DENSE) return;
    for (int step = 0; step < 6; step++) {
        Vec J(nnz);
        for (std::size_t q = 0; q < nnz; q++) J[q] = J0[q] * (1 + 0.5 * rng.normal());
        const double a = step == 0 ? 1e-3 : (step % 2 == 0 ? 0.5 : 30.0);
        // A state of a block of its own with nothing on its diagonal, or a value that is no
        // number: the kept-pivot LU declines, and the Gilbert-Peierls LU takes the matrix.
        if (step == 2 && trial % 2 == 0) {
            const int i = rng.between(0, n - 1);
            if (diag[static_cast<std::size_t>(i)] < nnz && !has_mass) J[diag[static_cast<std::size_t>(i)]] = 2.0;   // 1 - 0.5 * 2
        }
        if (step == 4 && trial % 4 == 0) J[static_cast<std::size_t>(rng.between(0, static_cast<int>(nnz) - 1))] = std::nan("");
        std::vector<std::uint8_t> held;
        if (step == 3 && trial % 3 == 1) {
            held.assign(N, 0);
            for (auto& h : held) h = rng.uniform() < 0.1 ? 1 : 0;
        }
        const std::uint8_t* hp = held.empty() ? nullptr : held.data();
        const int st = slu::form(lazy, a, J, hp);
        const int st_whole = slu::form(whole, a, J, hp);
        CHECK_MSG(st == st_whole && lazy.fill == whole.fill && lazy.repivots == whole.repivots &&
                      lazy.fallbacks == whole.fallbacks && lazy.current == whole.current,
                  at + ", formation " + std::to_string(step + 1) + ": status " + std::to_string(st) + " against " +
                      std::to_string(st_whole) + ", fallbacks " + std::to_string(lazy.fallbacks) + " against " +
                      std::to_string(whole.fallbacks));
        if (st != slu::OK) {
            CHECK(lazy.fail_column == whole.fail_column && lazy.fail_nonfinite == whole.fail_nonfinite &&
                  check::same_bits(lazy.fail_value, whole.fail_value));
            continue;
        }
        Vec b(N);
        for (double& v : b) v = rng.normal();
        Vec x(N, 0.0);
        Vec x_whole(N, 0.0);
        slu::solve(lazy, b, x);
        slu::solve(whole, b, x_whole);
        CHECK_MSG(same_vec(x, x_whole), at + ", solve after formation " + std::to_string(step + 1));
        tally.solves += 1;
    }
    tally.fallbacks += static_cast<int>(lazy.fallbacks);
    if (lazily && lazy.settled) {
        tally.settled_later += 1;
        CHECK(lazy.has_q == whole.has_q && lazy.fills_in == whole.fills_in);
    }
}

/// Rings of cells, each block closed round on itself, now and then feeding the next.
std::pair<std::vector<I32>, std::vector<I32>> ring_pattern(Random& rng, int n, int width) {
    std::vector<I32> rows, cols;
    for (int j = 0; j < n; j++) {
        const int b0 = j - j % width;
        const int b1 = std::min(n, b0 + width);
        rows.push_back(j);
        cols.push_back(j);
        rows.push_back(j + 1 < b1 ? j + 1 : b0);
        cols.push_back(j);
        if (b1 < n && rng.uniform() < 0.2) {
            rows.push_back(b1);
            cols.push_back(j);
        }
    }
    return {rows, cols};
}

/// The choice made lazily is the choice made in full, on six shapes of matrix in every mode,
/// with and without mass, the dense LU's line low or the matrix too big for it; on rings whose
/// values are spread over twelve orders of magnitude, where the Gilbert-Peierls LU in reverse
/// Cuthill-McKee's order can fill in less than the block LU (about one in ninety), so that only
/// its trial, made, says the block LU is not chosen; and on a dense block of 240 states feeding
/// a chain of 160, whose block LU, 4,579,560 multiply-adds, is past its budget though under the
/// dense LU's, n^3/12. Not met in some 80,000 matrices tried, and not here: the Gilbert-Peierls
/// LU in the model's own column order, or the kept-pivot LU in it, cheaper than the block LU.
void lazy_choice() {
    Random rng{11};
    Tally tally;
    for (int trial = 1; trial <= 300; trial++) {
        const int n = trial % 10 == 0 ? rng.between(200, 500) : rng.between(2, 120);
        auto [rows, cols] = made_up_pattern(rng, n, trial % 6);
        const Pattern p(n, rows, cols);
        const std::size_t N = static_cast<std::size_t>(n);
        for (int mode : {slu::AUTO, slu::REFACTOR, slu::SPARSE_MODE}) {
            const bool has_mass = trial % 3 == 0;
            Vec mass(N, 1.0);
            if (has_mass)
                for (double& v : mass) v = trial % 9 == 0 && rng.uniform() < 0.2 ? 0.0 : 0.5 + rng.uniform();
            // Now and then the dense LU's line low, or the matrix too big for it.
            const double dense_fill = trial % 4 == 1 ? 1e-3 : 0.15;
            const bool too_big = trial % 11 == 0;
            Vec J0(p.nnz());
            for (double& v : J0) v = rng.normal() * (trial % 5 == 0 ? 1e3 : 1.0);
            compare_choices(rng, n, p, J0, mass, has_mass, mode, dense_fill, too_big, trial, tally);
        }
    }
    for (int trial = 1; trial <= 400; trial++) {
        const int n = rng.between(100, 300);
        auto [rows, cols] = ring_pattern(rng, n, rng.between(20, 64));
        const Pattern p(n, rows, cols);
        Vec J0(p.nnz());
        for (double& v : J0) v = std::pow(10.0, rng.between(-6, 6)) * (rng.uniform() < 0.5 ? -1 : 1);
        compare_choices(rng, n, p, J0, Vec(static_cast<std::size_t>(n), 1.0), false, slu::AUTO, 0.15, false, trial, tally);
    }
    {
        const int n = 400;
        const int m = 240;
        std::vector<I32> rows, cols;
        for (int j = 0; j < n; j++) {
            if (j < m) {
                for (int i = 0; i < m; i++) {
                    rows.push_back(i);
                    cols.push_back(j);
                }
            } else {
                rows.push_back(j);
                cols.push_back(j);
            }
            if (j >= m - 1 && j + 1 < n) {
                rows.push_back(j + 1);
                cols.push_back(j);
            }
        }
        const Pattern p(n, rows, cols);
        Vec J0(p.nnz());
        for (double& v : J0) v = rng.normal();
        auto [nb, block] = slu::block_triangular(n, p.colptr, p.rowval);
        slu::BK bk = slu::bk_new(n, p.colptr, p.rowval, nb, block);
        const Vec mass(static_cast<std::size_t>(n), 1.0);
        CHECK(slu::bk_factor(bk, 1e-3, J0, mass, false) && static_cast<double>(bk.ops) > slu::OPS_BUDGET &&
              static_cast<double>(bk.ops) <= 0.25 * n * n * n / 3);
        for (int mode : {slu::AUTO, slu::REFACTOR}) compare_choices(rng, n, p, J0, mass, false, mode, 0.15, false, 1, tally);
    }
    // Both ways were taken, the late settling, and the Gilbert-Peierls LU over a block LU in budget.
    CHECK(tally.took > 100 && tally.full > 50 && tally.settled_later > 10 && tally.fallbacks > 20 && tally.solves > 1000 &&
          tally.gp_cheaper > 0);
    std::printf("the choice made lazily against the choice made in full: %d lazily, %d in full, %d settled later, "
                "%d fallbacks, %d solves; the Gilbert-Peierls LU cheaper than a block LU in budget %d times\n",
                tally.took, tally.full, tally.settled_later, tally.fallbacks, tally.solves, tally.gp_cheaper);
}

// --- the block LU a run's start before took, taken again ----------------------------------------------

/// Whether the block LU is made on these values within the limits a choice holds it to.
bool block_made(int n, const Pattern& p, const Vec& J, const Vec& mass, bool has_mass, int mode) {
    auto [nb, block] = slu::block_triangular(n, p.colptr, p.rowval);
    if (nb <= 1) return false;
    slu::BK bk = slu::bk_new(n, p.colptr, p.rowval, nb, block);
    bk.limit = mode == slu::REFACTOR ? std::numeric_limits<double>::infinity() : slu::OPS_BUDGET;
    const bool ok = slu::bk_factor(bk, 1e-3, J, mass, has_mass);
    return ok && (mode != slu::AUTO || static_cast<double>(bk.ops) <= 0.25 * n * n * n / 3);
}

/// Mass - a*J times x, less b, at its largest, against the sizes it is made of.
double residual(int n, const Pattern& p, double a, const Vec& J, const Vec& mass, const Vec& x, const Vec& b) {
    const std::size_t N = static_cast<std::size_t>(n);
    Vec r(N);
    double scale = 0.0;
    for (std::size_t i = 0; i < N; i++) {
        r[i] = mass[i] * x[i] - b[i];
        scale = std::max(scale, std::fabs(b[i]));
    }
    for (int j = 0; j < n; j++) {
        for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++) {
            const double v = a * J[static_cast<std::size_t>(q)] * x[static_cast<std::size_t>(j)];
            r[static_cast<std::size_t>(p.rowval[static_cast<std::size_t>(q)])] -= v;
            scale = std::max(scale, std::fabs(v));
        }
    }
    double worst = 0.0;
    for (double v : r) worst = std::max(worst, std::fabs(v));
    return worst / std::max(scale, 1e-300);
}

struct KeptTally {
    int kept = 0;       // the block LU taken again
    int over = 0;       //   where a choice made afresh takes another
    int declined = 0;   // the start before took it, and it is not made within its limits
    int afresh = 0;     // chosen as afresh
    int solves = 0;
};

/// One start of a run: its matrix made with `blocks_first`, and afresh. Where the start before
/// took the block LU and it is made within its limits it is taken again, its Gilbert-Peierls LU
/// left to settle, and solves Mass - a*J; else the choice is the one made afresh, and every
/// formation and solve its, to the bit. `took`: whether this start took the block LU.
void kept_start(Random& rng, int n, const Pattern& p, const Vec& J0, const Vec& mass, bool has_mass, int mode,
                double dense_fill, bool blocks_first, const std::string& at, KeptTally& tally, bool& took) {
    SparseLUMatrix made(n, p.colptr, p.rowval, J0, mass, has_mass, mode, dense_fill, false, true, true, blocks_first);
    SparseLUMatrix fresh(n, p.colptr, p.rowval, J0, mass, has_mass, mode, dense_fill, false, true);
    took = made.kind == slu::BLOCKS;
    const bool same = made.kind == fresh.kind && made.ordering == fresh.ordering && made.fill == fresh.fill &&
                      made.trial_repivots == fresh.trial_repivots && made.current == fresh.current;
    if (blocks_first && mode != slu::SPARSE_MODE && block_made(n, p, J0, mass, has_mass, mode)) {
        tally.kept += 1;
        CHECK_MSG(made.kind == slu::BLOCKS && !made.settled, at + ": not taken again");
        if (!same) tally.over += 1;
    } else {
        if (blocks_first && mode != slu::SPARSE_MODE) tally.declined += 1;
        tally.afresh += 1;
        CHECK_MSG(same, at + ": chose kind " + std::to_string(made.kind) + ", " + slu::ORDERINGS[made.ordering] +
                            "; afresh kind " + std::to_string(fresh.kind) + ", " + slu::ORDERINGS[fresh.ordering]);
        if (!same) return;
    }
    if (made.kind == slu::DENSE) return;
    const std::size_t nnz = p.nnz();
    const std::size_t N = static_cast<std::size_t>(n);
    for (int step = 0; step < 4; step++) {
        Vec J(nnz);
        for (std::size_t q = 0; q < nnz; q++) J[q] = J0[q] * (1 + 0.5 * rng.normal());
        const double a = step == 0 ? 1e-3 : (step % 2 == 1 ? 30.0 : 0.5);
        if (step == 2 && tally.kept % 4 == 0) J[static_cast<std::size_t>(rng.between(0, static_cast<int>(nnz) - 1))] = std::nan("");
        std::vector<std::uint8_t> held;
        if (step == 3 && tally.afresh % 3 == 1) {
            held.assign(N, 0);
            for (auto& h : held) h = rng.uniform() < 0.1 ? 1 : 0;
        }
        const std::uint8_t* hp = held.empty() ? nullptr : held.data();
        const int st = slu::form(made, a, J, hp);
        Vec b(N);
        for (double& v : b) v = rng.normal();
        Vec x(N, 0.0);
        if (same) {
            const int st_fresh = slu::form(fresh, a, J, hp);
            CHECK_MSG(st == st_fresh && made.fill == fresh.fill && made.repivots == fresh.repivots &&
                          made.fallbacks == fresh.fallbacks && made.current == fresh.current,
                      at + ", formation " + std::to_string(step + 1));
            if (st != slu::OK) continue;
            Vec x_fresh(N, 0.0);
            slu::solve(made, b, x);
            slu::solve(fresh, b, x_fresh);
            CHECK_MSG(same_vec(x, x_fresh), at + ", solve after formation " + std::to_string(step + 1));
            if (made.settled && fresh.settled) CHECK(made.has_q == fresh.has_q && made.fills_in == fresh.fills_in);
        } else {
            // Another LU than the one chosen afresh: what it solves is still Mass - a*J.
            if (st != slu::OK) continue;
            slu::solve(made, b, x);
            Vec use = J;
            if (hp != nullptr)
                for (int j = 0; j < n; j++)
                    for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++)
                        if (held[static_cast<std::size_t>(p.rowval[static_cast<std::size_t>(q)])] != 0) use[static_cast<std::size_t>(q)] = 0.0;
            const double r = residual(n, p, a, use, mass, x, b);
            CHECK_MSG(r < 1e-9, at + ", formation " + std::to_string(step + 1) + " solved to " + std::to_string(r));
        }
        tally.solves += 1;
    }
}

/// Runs of four starts on made-up matrices of six shapes in three modes, the values moving a few
/// orders of magnitude entry by entry from one start to the next; rings, where the
/// Gilbert-Peierls LU can cost less than a block LU made within its budget; and the dense block
/// of 240 states, past the budget in auto. Then through `IterationMatrix`, a `MatrixCarry` says
/// which LU each start took, and the NDF restarted with one takes the block LU again and gives
/// the same run, to the bit, as one choosing afresh at every start.
void kept_blocks() {
    Random rng{12};
    KeptTally tally;
    for (int trial = 1; trial <= 200; trial++) {
        const int n = trial % 10 == 0 ? rng.between(200, 400) : rng.between(2, 120);
        auto [rows, cols] = made_up_pattern(rng, n, trial % 6);
        const Pattern p(n, rows, cols);
        const std::size_t N = static_cast<std::size_t>(n);
        for (int mode : {slu::AUTO, slu::REFACTOR, slu::SPARSE_MODE}) {
            const bool has_mass = trial % 3 == 0;
            Vec mass(N, 1.0);
            if (has_mass)
                for (double& v : mass) v = trial % 9 == 0 && rng.uniform() < 0.2 ? 0.0 : 0.5 + rng.uniform();
            const double dense_fill = trial % 4 == 1 ? 1e-3 : 0.15;
            Vec J0(p.nnz());
            for (double& v : J0) v = rng.normal() * (trial % 5 == 0 ? 1e3 : 1.0);
            bool took = false;
            for (int s = 0; s < 4; s++) {
                Vec J = J0;
                if (s > 0)
                    for (double& v : J) v = rng.normal() * std::pow(10.0, rng.between(-3 * (trial % 2), 3 * (trial % 2)));
                const bool before = took;
                kept_start(rng, n, p, J, mass, has_mass, mode, dense_fill, before,
                           "run " + std::to_string(trial) + ", mode " + std::to_string(mode) + ", start " + std::to_string(s + 1),
                           tally, took);
            }
        }
    }
    for (int trial = 1; trial <= 150; trial++) {
        const int n = rng.between(100, 300);
        auto [rows, cols] = ring_pattern(rng, n, rng.between(20, 64));
        const Pattern p(n, rows, cols);
        bool took = false;
        for (int s = 0; s < 3; s++) {
            Vec J(p.nnz());
            for (double& v : J) v = std::pow(10.0, rng.between(-6, 6)) * (rng.uniform() < 0.5 ? -1 : 1);
            const bool before = took;
            kept_start(rng, n, p, J, Vec(static_cast<std::size_t>(n), 1.0), false, slu::AUTO, 0.15, before,
                       "ring " + std::to_string(trial) + ", start " + std::to_string(s + 1), tally, took);
        }
    }
    {
        const int n = 400;
        const int m = 240;
        std::vector<I32> rows, cols;
        for (int j = 0; j < n; j++) {
            if (j < m) {
                for (int i = 0; i < m; i++) {
                    rows.push_back(i);
                    cols.push_back(j);
                }
            } else {
                rows.push_back(j);
                cols.push_back(j);
            }
            if (j >= m - 1 && j + 1 < n) {
                rows.push_back(j + 1);
                cols.push_back(j);
            }
        }
        const Pattern p(n, rows, cols);
        Vec J0(p.nnz());
        for (double& v : J0) v = rng.normal();
        const Vec mass(static_cast<std::size_t>(n), 1.0);
        for (int mode : {slu::AUTO, slu::REFACTOR}) {
            bool took = false;
            kept_start(rng, n, p, J0, mass, false, mode, 0.15, true, "the dense block, mode " + std::to_string(mode), tally, took);
            // Past the budget in auto, and not taken again; without one in refactor, taken.
            CHECK(took == (mode == slu::REFACTOR));
        }
    }
    CHECK(tally.kept > 300 && tally.over > 0 && tally.declined > 0 && tally.afresh > 600 && tally.solves > 2000);
    std::printf("the block LU taken again: %d starts took it again (%d where afresh another), %d declined at its "
                "limits, %d chosen afresh; %d solves\n",
                tally.kept, tally.over, tally.declined, tally.afresh, tally.solves);

    // Through IterationMatrix: the carry says which LU each start took.
    {
        const int n = 60;
        auto [rows, cols] = made_up_pattern(rng, n, 2);
        const Pattern p(n, rows, cols);
        Vec J(p.nnz());
        for (double& v : J) v = rng.normal();
        MatrixCarry carry;
        IterationMatrix first(n, &p, J, "auto", nullptr, nullptr, IterationMatrix::DENSE_BELOW, IterationMatrix::DENSE_FILL, &carry);
        const bool took_first = carry.block_lu && first.sw && first.sw->kind == slu::BLOCKS;
        IterationMatrix second(n, &p, J, "auto", nullptr, nullptr, IterationMatrix::DENSE_BELOW, IterationMatrix::DENSE_FILL, &carry);
        const bool took_again = carry.block_lu && second.sw && second.sw->kind == slu::BLOCKS && !second.sw->settled;
        IterationMatrix searching(n, &p, J, "sparse", nullptr, nullptr, IterationMatrix::DENSE_BELOW, IterationMatrix::DENSE_FILL, &carry);
        const bool after_searching = carry.block_lu;
        carry.block_lu = true;
        auto [srows, scols] = made_up_pattern(rng, 10, 2);
        const Pattern small(10, srows, scols);
        Vec Js(small.nnz());
        for (double& v : Js) v = rng.normal();
        IterationMatrix dense(10, &small, Js, "auto", nullptr, nullptr, IterationMatrix::DENSE_BELOW, IterationMatrix::DENSE_FILL, &carry);
        CHECK_MSG(took_first && took_again && !after_searching && !carry.block_lu && !dense.sparse,
                  "the carry through IterationMatrix: " + std::to_string(took_first) + std::to_string(took_again) +
                      std::to_string(after_searching) + std::to_string(carry.block_lu));
    }
    // The NDF restarted, with a carry and without.
    {
        const int n = 60;
        auto [rows, cols] = made_up_pattern(rng, n, 2);
        const Pattern p(n, rows, cols);
        Vec A(p.nnz());
        for (int j = 0; j < n; j++) {
            double out = 1e-2;
            for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++) {
                const std::size_t k = static_cast<std::size_t>(q);
                A[k] = p.rowval[k] == j ? 0.0 : std::pow(10.0, rng.between(-3, 3));
                out += A[k];
            }
            for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++)
                if (p.rowval[static_cast<std::size_t>(q)] == j) A[static_cast<std::size_t>(q)] = -out;
        }
        const RhsFunction f = [&](Vec& dy, double t, const Vec& y) {
            std::fill(dy.begin(), dy.end(), 0.0);
            for (int j = 0; j < n; j++)
                for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++)
                    dy[static_cast<std::size_t>(p.rowval[static_cast<std::size_t>(q)])] += A[static_cast<std::size_t>(q)] * y[static_cast<std::size_t>(j)];
            dy[0] += 1 + std::sin(t);
        };
        const JacobianSpec jac(p, std::nullopt, [&](Vec& vals, double, const Vec&) { vals = A; return true; }, true);
        Vec y0(static_cast<std::size_t>(n), 0.0);
        for (int i = 0; i < n; i += 5) y0[static_cast<std::size_t>(i)] = 1.0;
        for (const char* matrix : {"auto", "refactor"}) {
            auto solve = [&](MatrixCarry* carry) {
                NdfOptions o;
                o.rtol = 1e-6;
                o.abstol = 1e-10;
                o.jacobian = &jac;
                o.matrix = matrix;
                o.carry = carry;
                const Solution one = ndf(f, Vec{0.0, 0.5, 1.0}, y0, o);
                const Solution two = ndf(f, Vec{1.0, 1.5, 2.0}, one.end_y, o);
                std::vector<Vec> out;
                for (std::size_t i = 0; i < one.y.size(); i++) out.push_back(one.y[i]);
                for (std::size_t i = 0; i < two.y.size(); i++) out.push_back(two.y[i]);
                return out;
            };
            MatrixCarry carry;
            const std::vector<Vec> kept = solve(&carry);
            const std::vector<Vec> fresh = solve(nullptr);
            bool same = kept.size() == fresh.size();
            for (std::size_t i = 0; same && i < kept.size(); i++) same = same_vec(kept[i], fresh[i]);
            CHECK_MSG(carry.block_lu && same, std::string("the NDF restarted with a carry (") + matrix + ")");
        }
        // Through the solver set, as a run hands it over.
        MatrixCarry carry;
        SolverOptions o;
        o.rtol = 1e-6;
        o.abstol = 1e-10;
        o.jacobian = &jac;
        o.carry = &carry;
        variable_order(f, Vec{0.0, 1.0}, y0, o);
        CHECK_MSG(carry.block_lu, "the carry through the solver set");
    }
}

// --- shared with threads that have nothing else to do --------------------------------------------------

/// Chains of blocks side by side, as an assessment's far field lays out its nuclides: `width`
/// chains of `length` rings of `size` states, each ring a block, feeding the next ring of its
/// chain now and then through a state that is a block of its own, and now and then the next
/// chain's ring after it -- a wide head and a long spine of blocks, each waiting for the one
/// before.
std::pair<std::vector<I32>, std::vector<I32>> block_chains(Random& rng, int width, int length, int size) {
    std::vector<I32> rows, cols;
    auto entry = [&](int r, int c) {
        rows.push_back(r);
        cols.push_back(c);
    };
    std::vector<std::vector<int>> first(static_cast<std::size_t>(width)), last(static_cast<std::size_t>(width));
    std::vector<std::vector<int>> single(static_cast<std::size_t>(width));
    int n = 0;
    for (int c = 0; c < width; c++) {
        for (int k = 0; k < length; k++) {
            first[static_cast<std::size_t>(c)].push_back(n);
            for (int s = 0; s < size; s++) {
                entry(n + s, n + s);
                entry(s + 1 < size ? n + s + 1 : n, n + s);
            }
            n += size;
            last[static_cast<std::size_t>(c)].push_back(n - 1);
            single[static_cast<std::size_t>(c)].push_back(rng.uniform() < 0.5 ? n : -1);
            if (single[static_cast<std::size_t>(c)].back() >= 0) {
                entry(n, n);
                n += 1;
            }
        }
    }
    for (int c = 0; c < width; c++) {
        for (int k = 0; k + 1 < length; k++) {
            const int from = last[static_cast<std::size_t>(c)][static_cast<std::size_t>(k)];
            const int to = first[static_cast<std::size_t>(c)][static_cast<std::size_t>(k + 1)];
            const int via = single[static_cast<std::size_t>(c)][static_cast<std::size_t>(k)];
            if (via >= 0) {
                entry(via, from);
                entry(to, via);
            } else {
                entry(to, from);
            }
            if (c + 1 < width && rng.uniform() < 0.15) entry(first[static_cast<std::size_t>(c + 1)][static_cast<std::size_t>(k + 1)], from);
        }
    }
    return {rows, cols};
}

/// What the comparisons of the block LU shared and on one thread came to.
struct SharedTally {
    int matrices = 0;
    int formations = 0;
    int failed = 0;       // formations that fail, a block's pivot zero or a value no number
    int repivoted = 0;    // formations after which a block chose its pivots again
    int unlaid = 0;       // shared with a block's pivots chosen again since the latest layout
    int solves = 0;
    int zeros = 0;        // answers with unknowns that are zero
};

/// One matrix's block LU, factorised and solved by this thread with helpers -- everything shared
/// with them (`share_from(0, 0)`) -- and without, from the same values: fourteen formations, now
/// and then a state of a block of its own with nothing on its pivot (the formation fails there,
/// after the blocks before it), a block whose diagonal nearly cancels (its kept pivots fail the
/// test, and are chosen again), a value that is no number; each one's outcome, work, fill,
/// pivots chosen again and validity the same; and after each, three solves to the bit -- one
/// with a right-hand side of a few numbers and zeros of both signs, whose answer has unknowns
/// that are zero.
void compare_shared(Random& rng, int n, const Pattern& p, Helpers& helpers, int trial, SharedTally& tally) {
    auto [nb, block] = slu::block_triangular(n, p.colptr, p.rowval);
    if (nb < 2) return;
    tally.matrices += 1;
    slu::BK alone = slu::bk_new(n, p.colptr, p.rowval, nb, block);
    slu::BK shared = slu::bk_new(n, p.colptr, p.rowval, nb, block);
    const std::size_t N = static_cast<std::size_t>(n);
    const std::size_t nnz = p.nnz();
    const bool has_mass = trial % 3 == 0;
    Vec mass(N, 1.0);
    if (has_mass)
        for (double& v : mass) v = 0.5 + rng.uniform();
    std::vector<std::size_t> diag(N, nnz);
    for (int j = 0; j < n; j++)
        for (I32 q = p.colptr[j]; q < p.colptr[j + 1]; q++)
            if (p.rowval[static_cast<std::size_t>(q)] == j) diag[static_cast<std::size_t>(j)] = static_cast<std::size_t>(q);
    std::vector<std::vector<int>> states_of(static_cast<std::size_t>(nb));
    for (int i = 0; i < n; i++) states_of[static_cast<std::size_t>(block[static_cast<std::size_t>(i)])].push_back(i);
    std::vector<int> alone_states, larger;
    for (int b = 0; b < nb; b++) {
        if (states_of[static_cast<std::size_t>(b)].size() == 1) alone_states.push_back(states_of[static_cast<std::size_t>(b)][0]);
        else larger.push_back(b);
    }
    Vec J0(nnz);
    for (double& v : J0) v = rng.normal() * (trial % 5 == 0 ? std::pow(10.0, rng.between(-3, 3)) : 1.0);
    const std::string at = "case " + std::to_string(trial) + " of " + std::to_string(n) + " states, " + std::to_string(nb) + " blocks";
    for (int step = 0; step < 14; step++) {
        Vec J(nnz);
        for (std::size_t q = 0; q < nnz; q++) J[q] = J0[q] * (1 + 0.5 * rng.normal());
        double a = step % 3 == 0 ? 1e-3 : (step % 3 == 1 ? 0.5 : 30.0);
        if (step % 4 == 2 && !alone_states.empty()) {
            const std::size_t i = static_cast<std::size_t>(alone_states[static_cast<std::size_t>(rng.between(0, static_cast<int>(alone_states.size()) - 1))]);
            if (diag[i] < nnz) {
                a = 0.5;
                J[diag[i]] = 2.0 * mass[i];   // mass - 0.5 * 2 mass: nothing on its pivot
            }
        }
        if (step % 3 == 1 && !larger.empty()) {
            const int b = larger[static_cast<std::size_t>(rng.between(0, static_cast<int>(larger.size()) - 1))];
            for (int i : states_of[static_cast<std::size_t>(b)])
                if (diag[static_cast<std::size_t>(i)] < nnz) J[diag[static_cast<std::size_t>(i)]] = mass[static_cast<std::size_t>(i)] / a * (1 - 1e-12 * rng.uniform());
        }
        if (step % 7 == 5) J[static_cast<std::size_t>(rng.between(0, static_cast<int>(nnz) - 1))] = std::nan("");
        const bool unlaid = shared.laid_out >= 0 && slu::bk_repivots(shared) != shared.laid_out;
        const I64 chosen_before = slu::bk_repivots(alone);
        bool ok_alone, ok_shared;
        {
            HelpersHere none(nullptr, 0);
            ok_alone = slu::bk_factor(alone, a, J, mass, has_mass);
        }
        {
            HelpersHere here(&helpers, 0);
            ok_shared = slu::bk_factor(shared, a, J, mass, has_mass);
        }
        const bool same = ok_alone == ok_shared && alone.ops == shared.ops && alone.nnz == shared.nnz &&
                          slu::bk_repivots(alone) == slu::bk_repivots(shared) && alone.valid == shared.valid;
        CHECK_MSG(same, at + ", formation " + std::to_string(step + 1) + ": ok " + std::to_string(ok_shared) + " against " +
                            std::to_string(ok_alone) + ", ops " + std::to_string(shared.ops) + " against " + std::to_string(alone.ops) +
                            ", pivots chosen again " + std::to_string(slu::bk_repivots(shared)) + " against " +
                            std::to_string(slu::bk_repivots(alone)));
        if (!same) return;
        tally.formations += 1;
        if (slu::bk_repivots(alone) != chosen_before) tally.repivoted += 1;
        if (!ok_alone) {
            tally.failed += 1;
            continue;
        }
        if (unlaid) tally.unlaid += 1;
        for (int s = 0; s < 3; s++) {
            Vec b(N);
            for (double& v : b) v = rng.normal();
            if (s == 1) {
                for (std::size_t i = 0; i < N; i++) b[i] = rng.uniform() < 0.9 ? (rng.uniform() < 0.5 ? 0.0 : -0.0) : b[i];
            }
            Vec x_alone(N, 0.0), x_shared(N, 0.0);
            {
                HelpersHere none(nullptr, 0);
                slu::bk_solve(alone, b, x_alone);
            }
            {
                HelpersHere here(&helpers, 0);
                slu::bk_solve(shared, b, x_shared);
            }
            CHECK_MSG(same_vec(x_alone, x_shared), at + ", solve " + std::to_string(s + 1) + " after formation " + std::to_string(step + 1));
            tally.solves += 1;
            for (double v : x_alone)
                if (v == 0) {
                    tally.zeros += 1;
                    break;
                }
        }
    }
}

/// The block LU shared with threads that have nothing else to do -- each block's factorisation on
/// whichever thread takes it, each segment of a solve on whichever thread finds it ready -- against
/// itself on one thread, to the bit: on the six shapes of matrix, and on chains of blocks side by
/// side with a long spine, with three threads helping and everything shared; the helpers asleep
/// between pieces of work, as in a run, or kept looking, so that they take part in the smallest.
void shared_against_alone(Helpers& helpers, bool awake) {
    Random rng{awake ? 23u : 19u};
    SharedTally tally;
    helpers.stay_awake(awake);
    const slu::SharedSoFar before = slu::shared_so_far();
    const long long joined_before = helpers.joined();
    for (int trial = 1; trial <= 240; trial++) {
        const int n = trial % 8 == 0 ? rng.between(200, 600) : rng.between(4, 150);
        auto [rows, cols] = made_up_pattern(rng, n, trial % 6);
        const Pattern p(n, rows, cols);
        compare_shared(rng, n, p, helpers, trial, tally);
    }
    for (int trial = 1; trial <= 60; trial++) {
        auto [rows, cols] = block_chains(rng, rng.between(1, 10), rng.between(2, 30), rng.between(2, 24));
        int n = 0;
        for (I32 r : rows) n = std::max(n, static_cast<int>(r) + 1);
        const Pattern p(n, rows, cols);
        compare_shared(rng, n, p, helpers, 1000 + trial, tally);
    }
    helpers.stay_awake(false);
    const slu::SharedSoFar after = slu::shared_so_far();
    const long long shared_factorisations = after.factorisations - before.factorisations;
    const long long shared_solves = after.solves - before.solves;
    const long long by_helpers = after.by_helpers - before.by_helpers;
    // Every way through: failures, pivots chosen again, a layout out of date, zeros in the
    // answer; and the helpers took part, and with them awake, in many blocks and segments.
    CHECK(tally.matrices > 200 && tally.formations > 3000 && tally.failed > 100 && tally.repivoted > 300 && tally.unlaid > 10 &&
          tally.solves > 6000 && tally.zeros > 300 && shared_factorisations > 2000 && shared_solves > 5000 && helpers.joined() > joined_before);
    if (awake) CHECK_MSG(by_helpers > 20000, std::to_string(by_helpers) + " blocks and segments taken by helpers kept looking");
    std::printf("the block LU shared against itself on one thread, helpers %s: %d matrices, %d formations (%d failed, %d with pivots "
                "chosen again, %d shared with the layout out of date), %d solves (%d with zeros); %lld factorisations and %lld solves "
                "shared, the helpers joining %lld times and taking %lld blocks and segments\n",
                awake ? "kept looking" : "asleep between them", tally.matrices, tally.formations, tally.failed, tally.repivoted,
                tally.unlaid, tally.solves, tally.zeros, shared_factorisations, shared_solves, helpers.joined() - joined_before, by_helpers);
}

}  // namespace

int main() {
    const char* only_env = std::getenv("KOMPARTMENT_SPARSE_ONLY");
    const std::string only = only_env ? only_env : "";
    auto wanted = [&](const char* name) { return only.empty() || only == name; };
    const char* dir = std::getenv("KOMPARTMENT_SPARSE_FIXTURES");
    if (dir == nullptr || *dir == 0 || !std::ifstream(std::string(dir) + "/sparselu.json")) {
        std::printf("KOMPARTMENT_SPARSE_FIXTURES not set: the sparse LUs' parity tests skipped\n");
    } else if (wanted("python")) {
        // The fixtures are the other engines' numbers: compared with parity on.
        const bool was = kompartment::parity();
        kompartment::set_parity(true);
        against_python(dir);
        kompartment::set_parity(was);
    }
    // Against a dense solve both ways: as the other engines order the solve, and
    // the quicker order taken with parity off.
    for (bool exact : {true, false}) {
        if (!wanted("dense")) break;
        const bool was = kompartment::parity();
        kompartment::set_parity(exact);
        against_dense();
        kompartment::set_parity(was);
    }
    if (wanted("enough")) gp_enough();
    // The choice made lazily against the choice made in full, both ways of ordering the solve.
    for (bool exact : {true, false}) {
        if (!wanted("lazy")) break;
        const bool was = kompartment::parity();
        kompartment::set_parity(exact);
        lazy_choice();
        kompartment::set_parity(was);
    }
    // The block LU a run's start before took, taken again, both ways of ordering the solve.
    for (bool exact : {true, false}) {
        if (!wanted("kept")) break;
        const bool was = kompartment::parity();
        kompartment::set_parity(exact);
        kept_blocks();
        kompartment::set_parity(was);
    }
    // Shared with three threads helping, everything shared: against itself on one thread both
    // ways of ordering the solve, and the fixtures again, the other engines' bits.
    if (wanted("shared")) {
        Helpers helpers(1);
        std::vector<std::thread> helping;
        for (int h = 0; h < 3; h++) helping.emplace_back([&] { helpers.help(); });
        slu::share_from(0, 0);
        for (bool exact : {true, false}) {
            for (bool awake : {false, true}) {
                const bool was = kompartment::parity();
                kompartment::set_parity(exact);
                shared_against_alone(helpers, awake);
                kompartment::set_parity(was);
            }
        }
        if (dir != nullptr && *dir != 0 && std::ifstream(std::string(dir) + "/sparselu.json")) {
            const bool was = kompartment::parity();
            kompartment::set_parity(true);
            helpers.stay_awake(true);
            const slu::SharedSoFar before = slu::shared_so_far();
            {
                HelpersHere here(&helpers, 0);
                against_python(dir);
            }
            const slu::SharedSoFar after = slu::shared_so_far();
            helpers.stay_awake(false);
            CHECK(after.factorisations > before.factorisations && after.solves > before.solves && after.by_helpers > before.by_helpers);
            std::printf("  again shared: %lld factorisations and %lld solves, %lld blocks and segments taken by helpers\n",
                        after.factorisations - before.factorisations, after.solves - before.solves, after.by_helpers - before.by_helpers);
            kompartment::set_parity(was);
        }
        slu::share_from(slu::SHARE_WORK, slu::SHARE_WIDER);
        helpers.stop();
        for (auto& t : helping) t.join();
    }
    return check::summary("test_sparselu");
}
