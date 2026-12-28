// kompartment-cpp: opens a Kompartment model, builds it, runs it and writes what it produced.
//
//   kompartment-cpp model.json                 run it and say how it went
//   kompartment-cpp project.eco                an Ecolego project (.eco), assessment (.eas) or model
//                                              XML (.xml), imported as the Julia package imports one,
//                                              what the import left out said, and run
//   kompartment-cpp project.eco --import out.json   write the imported model as JSON, and say what
//                                              the import did, without running it
//   kompartment-cpp model.json --csv out.csv   ... and write every series as the application's table
//   kompartment-cpp model.json --h5 out.h5     ... and as the application's HDF5 result file
//   kompartment-cpp model.json --repeat 3      run it several times over (timing)
//   kompartment-cpp model.json --split on      solve it in its independent parts (auto, on, off)
//   kompartment-cpp model.json --threads 4     ... on at most four threads (the machine's cores)
//   kompartment-cpp model.json --probabilistic 1000 [--seed 7] [--own-times] [--h5 out.h5 [--want all|mean|<k>]]
//                                              run it over its distributions; write every realisation,
//                                              their mean or the k-th (each realisation on its own
//                                              times: the solver's steps and the output times)
//   kompartment-cpp model.json --probabilistic 1000 --large [--most-bytes 8G] [--asked-bytes 32G]
//                                              ... holding more than a tab may: past --most-bytes (a
//                                              gigabyte) as float32, and refused past it unless --large,
//                                              which lets it come to --asked-bytes (four)
//   kompartment-cpp model.json --probabilistic 1000 --progress
//                                              ... saying how far it has got and how long it has left,
//                                              on standard error
//   kompartment-cpp model.json --scenarios [--h5 out.h5]
//                                              run every scenario; write them side by side
//   kompartment-cpp --stamp "2026-10-10 09:05:07" ...   the file's created_time (now by default)
//   kompartment-cpp --parity ...               the other engines' arithmetic to the bit
//   kompartment-cpp --serve                    the engine behind the application's local server (serve.py)

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <optional>
#include <sstream>
#include <string>

#include <iostream>

#if defined(_WIN32)
#include <io.h>
#else
#include <unistd.h>
#endif

#include "engine/probabilistic.hpp"
#include "engine/runner.hpp"
#include "engine/scenarios.hpp"
#include "importers/eco.hpp"
#include "io/datalinks.hpp"
#include "io/resultfile.hpp"
#include "model/modelshape.hpp"
#include "service.hpp"
#include "util/json.hpp"
#include "util/jsnum.hpp"
#include "util/parity.hpp"

using namespace kompartment;

namespace {
double now_s() {
    using namespace std::chrono;
    return duration<double>(steady_clock::now().time_since_epoch()).count();
}
std::string read_file(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    if (!in) throw std::runtime_error("Cannot read " + path);
    std::ostringstream ss;
    ss << in.rdbuf();
    return ss.str();
}
/// A number as given on the command line: whole where it is, else the double it reads as;
/// text that is no number as itself (read later as JavaScript's `Number()` reads it).
Json number_or_text(const std::string& s) {
    char* end = nullptr;
    const long long i = std::strtoll(s.c_str(), &end, 10);
    if (!s.empty() && end == s.c_str() + s.size()) return Json(i);
    const double d = std::strtod(s.c_str(), &end);
    if (!s.empty() && end == s.c_str() + s.size()) return Json(d);
    return Json(s);
}
/// A size as given on the command line (--most-bytes, --asked-bytes): a number of bytes, or of K,
/// M, G or T -- 1024 bytes, 1024 K, ..., as the engine gives sizes, its "1.6 GB" being 1.6 * 1024^3
/// bytes -- a B or iB after the letter allowed, in any case: 1073741824, 1G, 1.5GB, 512MiB. None
/// for anything else, and for less than a byte or more than 2^62 of them.
std::optional<long long> parse_bytes(const std::string& s) {
    char* end = nullptr;
    const double number = std::strtod(s.c_str(), &end);
    if (end == s.c_str()) return std::nullopt;
    std::string unit;
    for (const char* c = end; *c; c++) unit += static_cast<char>(std::toupper(static_cast<unsigned char>(*c)));
    double factor = 1;
    if (!unit.empty() && unit != "B") {
        static const std::string letters = "KMGT";
        const std::size_t power = letters.find(unit[0]);
        const std::string rest = unit.substr(1);
        if (power == std::string::npos || !(rest.empty() || rest == "B" || rest == "IB")) return std::nullopt;
        factor = std::ldexp(1.0, 10 * static_cast<int>(power + 1));
    }
    const double bytes = std::floor(number * factor);
    if (!(bytes >= 1 && bytes <= 4611686018427387904.0)) return std::nullopt;   // NaN too
    return static_cast<long long>(bytes);
}
/// A size in the engine's words, as `estimate` gives a run's: GB to a tenth, else whole MB, else kB.
std::string size_words(long long b) {
    char buf[64];
    if (b >= 1073741824)
        std::snprintf(buf, sizeof buf, "%.1f GB", static_cast<double>(b) / 1073741824);
    else if (b >= 1048576)
        std::snprintf(buf, sizeof buf, "%lld MB", static_cast<long long>(std::nearbyint(static_cast<double>(b) / 1048576)));
    else
        std::snprintf(buf, sizeof buf, "%lld kB", std::max(1LL, static_cast<long long>(std::nearbyint(static_cast<double>(b) / 1024))));
    return buf;
}
/// `m:ss`, or `h:mm:ss` from an hour (the other packages' `clock`, `progress_clock`).
std::string clock_words(double seconds) {
    long long s = std::max(0LL, static_cast<long long>(std::nearbyint(seconds)));
    const long long h = s / 3600;
    s %= 3600;
    char buf[64];
    if (h > 0)
        std::snprintf(buf, sizeof buf, "%lld:%02lld:%02lld", h, s / 60, s % 60);
    else
        std::snprintf(buf, sizeof buf, "%lld:%02lld", s / 60, s % 60);
    return buf;
}
/// A line that says how far a probabilistic run has got (--progress), as the Python and Julia
/// packages' `progress=true` draws one (`ProgressLine`), on standard error:
///
///     Probabilistic run [#########---------------] 380/1000 realisations  38%  0:41, about 1:07 left
///
/// It is redrawn in place where standard error is a terminal, at most ten times a second, and
/// written as a line per tenth of the way where it is not (a log file, a pipe to the script that
/// runs the engine), so that a log is not flooded. The time left is the pace since the first
/// realisation finished: that one also waited for the model to be built, and would make every
/// estimate after it too long. What the run says of itself still goes to standard output.
class ProgressLine {
public:
    explicit ProgressLine(long long total) : total_(std::max(0LL, total)), started_(now_s()) {
#if defined(_WIN32)
        in_place_ = _isatty(_fileno(stderr)) != 0;
#else
        in_place_ = isatty(fileno(stderr)) != 0;
#endif
        draw();
    }
    /// After each realisation (the run's `on_progress`): `done` of `total` are in.
    void operator()(long long done, long long total) {
        if (closed_) return;
        total_ = std::max(0LL, total);
        if (done <= done_) return;
        const double now = now_s();
        if (!first_) {
            first_ = now;
            first_done_ = done;
        }
        done_ = done;
        if (in_place_) {
            if (now - drawn_ >= REDRAW || done >= total_) draw();
            return;
        }
        const long long tenth = total_ > 0 ? (10 * done) / total_ : 10;
        if (tenth_ < tenth && tenth < 10) {
            tenth_ = tenth;
            write(text() + "\n");
        }
    }
    /// The last word: how many and how long, and how many of them failed.
    void close(long long failed) {
        std::string words = "Probabilistic run: " + std::to_string(total_) + " realisations in " + clock_words(now_s() - started_);
        if (failed > 0) words += ", " + std::to_string(failed) + " failed";
        last(words);
    }
    /// The last word of a run that stopped: where.
    void stopped() {
        last("Probabilistic run stopped after " + std::to_string(done_) + " of " + std::to_string(total_) + " realisations, " +
             clock_words(now_s() - started_));
    }

private:
    static constexpr int BAR = 24;          // The width of the bar, in characters
    static constexpr double REDRAW = 0.1;   // The least time between two redraws in place, in seconds
    long long total_;
    double started_;
    bool in_place_ = false;
    long long done_ = 0;
    std::optional<double> first_;   // When the first realisation finished
    long long first_done_ = 0;
    double drawn_ = 0;              // When the line was last drawn in place
    std::size_t width_ = 0;         // How long it was, to clear what is left of it
    long long tenth_ = 0;           // The last tenth written as a line of its own
    bool closed_ = false;

    /// The line as it stands: bar, count, share, time so far and time left.
    std::string text() const {
        const double share = total_ > 0 ? static_cast<double>(done_) / static_cast<double>(total_) : 1.0;
        const int fill = std::clamp(static_cast<int>(std::nearbyint(BAR * share)), 0, BAR);
        const double now = now_s();
        char share_words[32];
        std::snprintf(share_words, sizeof share_words, "%3.0f%%", 100 * share);
        std::string line = "Probabilistic run [" + std::string(static_cast<std::size_t>(fill), '#') +
                           std::string(static_cast<std::size_t>(BAR - fill), '-') + "] " + std::to_string(done_) + "/" + std::to_string(total_) +
                           " realisations " + share_words + "  " + clock_words(now - started_);
        // The time left at the pace since the first realisation finished, once there is one.
        if (first_ && done_ > first_done_ && done_ < total_) {
            const double pace = (now - *first_) / static_cast<double>(done_ - first_done_);
            line += ", about " + clock_words(pace * static_cast<double>(total_ - done_)) + " left";
        }
        return line;
    }
    static void write(const std::string& words) {
        std::fputs(words.c_str(), stderr);
        std::fflush(stderr);
    }
    std::string padded(const std::string& words) const {
        return "\r" + words + std::string(width_ > words.size() ? width_ - words.size() : 0, ' ');
    }
    void draw() {
        const std::string words = text();
        if (in_place_) {
            write(padded(words));
            width_ = words.size();
            drawn_ = now_s();
        } else if (done_ == 0) {
            write(words + "\n");
        }
    }
    void last(const std::string& words) {
        if (closed_) return;
        closed_ = true;
        write((in_place_ ? padded(words) : words) + "\n");
    }
};
const char* USAGE =
    "usage: kompartment-cpp model.json [--csv out.csv] [--h5 out.h5] [--repeat n] [--split auto|on|off] [--threads n] [--parity]\n"
    "       kompartment-cpp model.json --probabilistic n [--seed s] [--own-times] [--h5 out.h5 [--want all|mean|k]] [--threads n] [--parity]\n"
    "                       [--large] [--most-bytes size] [--asked-bytes size] [--progress]\n"
    "       kompartment-cpp model.json --scenarios [--h5 out.h5] [--threads n] [--parity]\n"
    "       kompartment-cpp project.eco --import out.json\n"
    "       kompartment-cpp --serve | --version\n"
    "\n"
    "  model.json           a Kompartment model; an Ecolego project (.eco), assessment (.eas) or model\n"
    "                       XML (.xml) is imported as the application imports one, and what the import\n"
    "                       left out, renamed or switched off is said before the run\n"
    "  --import out.json    write the Ecolego file's imported model as JSON, say what the import did,\n"
    "                       and run nothing\n"
    "  --csv out.csv        every series of the run, as the application's results table\n"
    "  --h5 out.h5          the HDF5 result file the application's Export to HDF5 writes (every series);\n"
    "                       of a probabilistic run, its realisations (--want); of --scenarios, every\n"
    "                       scenario's run side by side\n"
    "  --stamp 'YYYY-MM-DD hh:mm:ss'   the HDF5 file's created_time, as local time (or seconds since\n"
    "                       the epoch); now by default -- the same run and stamp give the same bytes\n"
    "  --repeat n           run it n times over (timing)\n"
    "  --split auto|on|off  the model's Split into parts, for the run\n"
    "  --threads n          the most threads a split, a probabilistic run or scenarios use (every core)\n"
    "  --probabilistic n    run n realisations over the model's distributions (Latin hypercube), the\n"
    "                       series it reports kept, and say how it went\n"
    "  --seed s             the probabilistic run's seed (1)\n"
    "  --own-times          each realisation kept on its own times as well: the solver's steps and the\n"
    "                       output times, as a run of a model whose output times are spaced 'both'\n"
    "                       reports them (refused for any other spacing); the file then holds every\n"
    "                       realisation (and one by its number) on its own times, a time x realisation\n"
    "                       matrix with how many times each has (n_times), padded with zeros\n"
    "  --want all|mean|k    what the file of a probabilistic run holds: every realisation as float32\n"
    "                       (all, the default), their mean, or realisation k (from 1)\n"
    "  --most-bytes size    what a probabilistic run holds of its realisations until it is done: in double\n"
    "                       while that fits, else as float32, and refused past it even so unless --large;\n"
    "                       1G by default, what a tab may hold\n"
    "  --large              let a probabilistic run hold more than --most-bytes, up to --asked-bytes, on a\n"
    "                       machine with the memory for it\n"
    "  --asked-bytes size   what --large lets a run come to: 4G by default, and never less than --most-bytes;\n"
    "                       a size is in bytes, or K, M, G or T of 1024 (512M, 1.5G), as the engine says them\n"
    "  --progress           say how far a probabilistic run has got and how long it has left, on standard\n"
    "                       error: a line redrawn in place in a terminal, and a line per tenth of the way\n"
    "                       in a file or a pipe\n"
    "  --scenarios          run the model once for each scenario of its scenario list\n"
    "  --parity             the other engines' numbers to the bit (KOMPARTMENT_PARITY=1)\n"
    "  --serve              the engine behind the application's local server (serve.py)\n";
}  // namespace

int main(int argc, char** argv) {
    std::string model_path, csv_path, h5_path, split, stamp_text_given, import_path;
    int repeat = 1, threads = 0;
    long long realisations = 0;
    bool probabilistic = false, scenarios = false, own_times = false, large = false, progress = false;
    std::optional<long long> most_bytes, asked_bytes;   // What a probabilistic run may hold (a tab's by default)
    Json seed(1), want("all");
    for (int i = 1; i < argc; i++) {
        std::string a = argv[i];
        if (a == "--serve") {
            // What the engine prints goes to standard error: standard output carries the protocol alone.
            serve_stdio(std::cin, std::cout);
            return 0;
        }
        if (a == "--version") {
            std::printf("kompartment-cpp %s\n", ENGINE_VERSION);
            return 0;
        }
        if (a == "--parity") set_parity(true);
        else if (a == "--csv" && i + 1 < argc) csv_path = argv[++i];
        else if (a == "--h5" && i + 1 < argc) h5_path = argv[++i];
        else if (a == "--import" && i + 1 < argc) import_path = argv[++i];
        else if (a == "--stamp" && i + 1 < argc) stamp_text_given = argv[++i];
        else if (a == "--repeat" && i + 1 < argc) repeat = std::atoi(argv[++i]);
        else if (a == "--split" && i + 1 < argc) split = argv[++i];
        else if (a == "--threads" && i + 1 < argc) threads = std::atoi(argv[++i]);
        else if (a == "--probabilistic" && i + 1 < argc) {
            probabilistic = true;
            realisations = std::atoll(argv[++i]);
        } else if (a == "--seed" && i + 1 < argc) seed = number_or_text(argv[++i]);
        else if (a == "--own-times") own_times = true;
        else if (a == "--large") large = true;
        else if (a == "--progress") progress = true;
        else if ((a == "--most-bytes" || a == "--asked-bytes") && i + 1 < argc) {
            const std::string given = argv[++i];
            const std::optional<long long> bytes = parse_bytes(given);
            if (!bytes) {
                std::fprintf(stderr, "%s '%s': a size is a number of bytes, or of K, M, G or T (1024 bytes, 1024 K, ...), such as "
                                     "1073741824, 512M or 1.5G\n", a.c_str(), given.c_str());
                return 2;
            }
            (a == "--most-bytes" ? most_bytes : asked_bytes) = bytes;
        } else if (a == "--want" && i + 1 < argc) {
            const std::string w = argv[++i];
            want = (w == "all" || w == "mean") ? Json(w) : number_or_text(w);
        } else if (a == "--scenarios") scenarios = true;
        else if (a == "--help" || a == "-h") {
            std::printf("%s", USAGE);
            return 0;
        } else model_path = a;
    }
    const bool sized = large || most_bytes || asked_bytes;
    if (model_path.empty() || (probabilistic && scenarios) || ((probabilistic || scenarios) && !csv_path.empty()) || (own_times && !probabilistic) ||
        (sized && !probabilistic) || (progress && !probabilistic)) {
        if (own_times && !probabilistic) std::fprintf(stderr, "--own-times keeps the realisations of a probabilistic run (--probabilistic n)\n");
        if (sized && !probabilistic)
            std::fprintf(stderr, "--large, --most-bytes and --asked-bytes size what a probabilistic run holds (--probabilistic n)\n");
        if (progress && !probabilistic) std::fprintf(stderr, "--progress says how far a probabilistic run has got (--probabilistic n)\n");
        if (!csv_path.empty() && (probabilistic || scenarios))
            std::fprintf(stderr, "--csv writes one run's table: a probabilistic run or scenarios are written with --h5\n");
        std::fprintf(stderr, "%s", USAGE);
        return 2;
    }
    // What a probabilistic run may hold: a tab's limits unless given, --large never letting it hold
    // less than it would without (--asked-bytes at least --most-bytes).
    if (most_bytes && asked_bytes && *asked_bytes < *most_bytes) {
        std::fprintf(stderr, "--asked-bytes %s is less than --most-bytes %s: --large lets a run hold more than it may without, not less\n",
                     size_words(*asked_bytes).c_str(), size_words(*most_bytes).c_str());
        return 2;
    }
    const long long most = most_bytes.value_or(PROB_MOST_BYTES);
    const long long asked = std::max(asked_bytes.value_or(PROB_MOST_BYTES_ASKED), most);
    Stamp stamp;
    if (!stamp_text_given.empty()) {
        std::optional<Stamp> s = parse_stamp(stamp_text_given);
        if (!s) {
            std::fprintf(stderr, "--stamp '%s': a time is YYYY-MM-DD hh:mm:ss, or seconds since the epoch\n", stamp_text_given.c_str());
            return 2;
        }
        stamp = *s;
    }
    const std::string shown = model_path.substr(model_path.find_last_of('/') + 1);
    const bool ecolego = eco::is_ecolego_path(model_path);
    if (!import_path.empty() && (!ecolego || probabilistic || scenarios || !csv_path.empty() || !h5_path.empty())) {
        std::fprintf(stderr, "--import writes an Ecolego file (.eco, .eas or .xml) as a Kompartment model, and runs nothing\n");
        return 2;
    }
    try {
        double t0 = now_s();
        Json raw;
        if (ecolego) {
            // Opened as the Julia package's `load` opens one: imported, what the import left out said.
            eco::EcoImport imported = eco::import_eco_path(model_path);
            std::printf("%s: imported from Ecolego in %.3f s\n", shown.c_str(), now_s() - t0);
            const std::string summary = imported.report.summary();
            std::size_t at = 0;
            while (at <= summary.size()) {
                const std::size_t end = summary.find('\n', at);
                const std::string line = summary.substr(at, end == std::string::npos ? std::string::npos : end - at);
                std::fputs("  ", stdout);
                std::fwrite(line.data(), 1, line.size(), stdout);   // whole, a NUL byte from the file included
                std::fputc('\n', stdout);
                if (end == std::string::npos) break;
                at = end + 1;
            }
            std::fflush(stdout);   // said before whatever the run says, on a pipe too
            if (!import_path.empty()) {
                // The imported model as the Julia package writes it (`write_model_file`).
                std::ofstream out(import_path, std::ios::binary);
                const std::string text = json_text(imported.project, 2);
                out.write(text.data(), static_cast<std::streamsize>(text.size()));
                if (!out) throw std::runtime_error("Cannot write " + import_path);
                std::printf("wrote %s\n", import_path.c_str());
                return 0;
            }
            raw = imported.project;
        } else {
            raw = parse_json(read_file(model_path));
            check_shape(raw, shown);
            // Lists of values the model keeps in its data file, read from beside the model file.
            const double l0 = now_s();
            const int linked = datalinks::resolve(raw, std::filesystem::absolute(std::filesystem::path(model_path)).parent_path());
            if (linked) {
                std::printf("%s: %d list%s of values read from %s in %.3f s\n", shown.c_str(), linked, linked == 1 ? "" : "s",
                            js_text(raw.get("data_file").get("path")).c_str(), now_s() - l0);
                std::fflush(stdout);
            }
        }
        if (!split.empty()) {
            if (!raw.get("simulation").is_object()) raw.set("simulation", Json::object());
            raw["simulation"].set("split", Json(split));
        }
        double t1 = now_s();
        if (probabilistic) {
            ProbabilisticOptions o;
            o.iterations = static_cast<double>(realisations);
            o.seed = seed;
            o.threads = threads;
            o.own_times = own_times;
            o.large = large;
            o.most_bytes = most;
            o.asked_bytes = asked;
            for (int r = 0; r < repeat; r++) {
                auto project = std::make_shared<const Project>(raw);
                const double r0 = now_s();
                // How far it has got, on standard error (--progress): told after every realisation,
                // and the last word said before what the run says of itself.
                std::optional<ProgressLine> line;
                if (progress) {
                    line.emplace(realisations);
                    o.on_progress = [&line](long long done, long long total) { (*line)(done, total); };
                }
                ProbabilisticResults prob = [&] {
                    try {
                        return run_probabilistic(project, o);
                    } catch (...) {
                        if (line) line->stopped();
                        throw;
                    }
                }();
                if (line) {
                    const Json& failed = prob.stats.get("failed");
                    line->close(failed.is_number() ? static_cast<long long>(failed.as_double()) : 0);
                }
                // Shared out side by side, or two at a time, each in the model's parts.
                const Json& parts = prob.stats.get("parts");
                const Json& threads = prob.stats.get("threads");
                const std::string how = parts.is_number()
                                            ? in_parts_text(threads.is_number() ? static_cast<long long>(threads.as_double()) : 1) +
                                                  ", each split over " + js_text(parts) + " threads"
                                            : "on " + js_text(threads) + " threads";
                std::printf("%s: %lld realisations of %zu series at %zu times, %zu inputs varied, %s failed, %s %s, read %.3f s, run %.3f s\n",
                            shown.c_str(), prob.held(), prob.outputs.size(), prob.t.size(), prob.inputs.size(), js_text(prob.stats.get("failed")).c_str(),
                            prob.precision.c_str(), how.c_str(), t1 - t0, now_s() - r0);
                if (prob.on_own_times && !prob.own_t.empty()) {
                    std::size_t least = prob.own_t[0].size(), most = least;
                    for (const auto& ti : prob.own_t) least = std::min(least, ti.size()), most = std::max(most, ti.size());
                    std::printf("  on their own times: %zu to %zu each\n", least, most);
                }
                for (const Json& line : prob.stats.get("trouble").arr()) std::printf("  %s\n", js_text(line).c_str());
                if (r + 1 == repeat && !h5_path.empty()) {
                    const double w0 = now_s();
                    ProbabilisticSaveOptions so;
                    so.want = want;
                    so.now = stamp;
                    save_probabilistic(prob, h5_path, so);
                    std::printf("wrote %s in %.3f s\n", h5_path.c_str(), now_s() - w0);
                }
            }
            return 0;
        }
        if (scenarios) {
            for (int r = 0; r < repeat; r++) {
                const double r0 = now_s();
                auto runs = run_scenarios(raw, std::nullopt, threads > 0 ? threads : 1);
                for (auto& [name, res] : runs) std::printf("%s [%s]: %s\n", shown.c_str(), name.c_str(), res.summary().c_str());
                std::printf("%s: %zu scenarios, read %.3f s, run %.3f s\n", shown.c_str(), runs.size(), t1 - t0, now_s() - r0);
                if (r + 1 == repeat && !h5_path.empty()) {
                    const double w0 = now_s();
                    ScenariosTreeOptions so;
                    so.now = stamp;
                    save_scenarios(runs, h5_path, so);
                    std::printf("wrote %s in %.3f s\n", h5_path.c_str(), now_s() - w0);
                }
            }
            return 0;
        }
        RunOptions options;
        if (threads > 0) options.threads = threads;
        for (int r = 0; r < repeat; r++) {
            auto project = std::make_shared<const Project>(raw);
            // Built here and solved -- in its independent parts on several threads, where the
            // model's `split` setting says so and the plan agrees.
            Results res = run_project(project, nullptr, options);
            auto ms = [&](const char* key) { return res.timing.get(key).is_number() ? res.timing.get(key).as_double() / 1000 : 0.0; };
            std::printf("%s: %d states, read %.3f s, build %.3f s, solve %.3f s  %s\n", shown.c_str(), res.system->nstate, t1 - t0, ms("build_ms"),
                        ms("solve_ms"), res.summary().c_str());
            // What the split did, or why it was not used where it was asked for.
            const Json& account = res.stats.get("split");
            if (account.get("used") == Json(true))
                std::printf("  split: %s parts on %s threads -- %s\n", js_text(account.get("parts")).c_str(), js_text(account.get("workers")).c_str(),
                            js_text(account.get("why")).c_str());
            else if (account.get("mode") == "on")
                std::printf("  not split: %s\n", js_text(account.get("why")).c_str());
            if (r + 1 == repeat && !csv_path.empty()) {
                double w0 = now_s();
                std::ofstream(csv_path) << res.to_csv();
                std::printf("wrote %s in %.3f s\n", csv_path.c_str(), now_s() - w0);
            }
            if (r + 1 == repeat && !h5_path.empty()) {
                const double w0 = now_s();
                SaveOptions so;
                so.now = stamp;
                if (is_hdf5_path(h5_path)) {
                    save_results(res, h5_path, so);
                } else {
                    // Whatever the name ends in, --h5 writes HDF5.
                    std::ofstream out(h5_path, std::ios::binary);
                    const std::string bytes = write_results_hdf5(res, so);
                    out.write(bytes.data(), static_cast<std::streamsize>(bytes.size()));
                    if (!out) throw std::runtime_error("Cannot write " + h5_path);
                }
                std::printf("wrote %s in %.3f s\n", h5_path.c_str(), now_s() - w0);
            }
        }
    } catch (const SolverError& e) {
        std::fprintf(stderr, "%s%s%s\n", e.message.c_str(), e.hint ? " " : "", e.hint ? e.hint->c_str() : "");
        return 1;
    } catch (const eco::EcoImportError& e) {
        // Whole: a file's own text, quoted in the words, may hold a NUL byte.
        std::fwrite(e.message.data(), 1, e.message.size(), stderr);
        std::fputc('\n', stderr);
        return 1;
    } catch (const std::exception& e) {
        std::fprintf(stderr, "%s\n", e.what());
        // A sample refused for what it would hold, in the application's words ("large=true"): what
        // to pass on the command line.
        if (probabilistic && std::strstr(e.what(), "large=true") != nullptr)
            std::fprintf(stderr, "On the command line large=true is --large, which lets the run hold up to --asked-bytes (%s) rather "
                                 "than --most-bytes (%s): --large --asked-bytes 16G lets it hold up to 16 GB.\n",
                         size_words(asked).c_str(), size_words(most).c_str());
        return 1;
    }
    return 0;
}
