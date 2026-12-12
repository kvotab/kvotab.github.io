// What a scene's arrows and the diagram's holdings read of a run, worked out from its states where
// the run is held: the application's `heldAndCarried` (src/sim/flows.js) and `sceneFlows`
// (src/sim/sceneflows.js), number for number. An engine that holds a run for its page answers
// these itself, so that a run of an assessment's size is not sent over for a picture.
//
//     Holdings h = held_and_carried(results, "I-129");         // what each block holds, each line carries
//     SceneFlows f = scene_flows(results, shapes, ALL_NUCLIDES);    // what moves between a scene's shapes
//
// Each is worked out at every output time from the stored states, by the derivative's own
// arithmetic: a transfer carries its value times its donor's inventory, or its value alone where
// it is an absolute flux; a source delivers its value; each index carried to its two ends through
// the projection the builder writes. Nothing is solved again.
#pragma once

#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "engine/runner.hpp"
#include "util/json.hpp"

namespace kompartment {

/// What is of no nuclide, as the audit names it (`UNINDEXED`).
inline constexpr const char* UNINDEXED_FAMILY = "not by nuclide";
/// A scene's nuclide that is every nuclide together (`ALL_NUCLIDES`).
inline constexpr const char* ALL_NUCLIDES = "*";
/// The most numbers a reading of arrows hands over: arrows times output times (`FLOWS_MOST`).
inline constexpr double FLOWS_MOST = 32e6;

struct NamedSeries {
    std::string name;
    std::vector<double> series;
};

/// What every block holds of one family and what every line carries of it, at each output time
/// (`heldAndCarried`): a block what its states of the family hold, added up -- a compartment over
/// its other indices, a set of waste packages its intact and its exposed inventory, a far-field
/// path the cells this side of its release point; a line its routes' rates added up. `family`
/// is none, and there is nothing else, for a run with no compartment; `families` each family
/// with what it held at the start; `unit` what the family's blocks are counted in, "" none and
/// none more than one. A line that never carries any of the family is left out.
struct Holdings {
    std::optional<std::string> family;
    std::vector<std::pair<std::string, double>> families;
    std::optional<std::string> unit;
    std::vector<NamedSeries> held, carried;
};

/// `family` none: the one with the most inventory at the start.
Holdings held_and_carried(Results& results, const std::optional<std::string>& family);

/// A place of *Where it goes*: a state of a compartment or a set of waste packages, and what it
/// held at every output time.
struct AccountPlace {
    std::string key, label, block;
    std::vector<double> series;
};
/// A route of *Where it goes*: `kind` "transfer", "in", "out", "decay", "ingrowth" or "other";
/// `from` and `to` a place's key or `(outside)`; `cum` what it carried from the start to every
/// output time.
struct AccountLink {
    std::string kind, name, from, to;
    std::vector<double> cum;
};
/// Where the inventory goes (`flowAccount`): the account of one family over a run -- what each of
/// its places held, and what each route carried, added up between the output times by the
/// trapezium rule; what no route accounts for, each place's change of inventory less every route,
/// a route of its own (`other`). `family` none, and nothing else, for a run with no compartment;
/// `unit` "" none and none more than one.
struct Account {
    std::optional<std::string> family;
    std::vector<std::pair<std::string, double>> families;
    std::optional<std::string> unit;
    std::vector<double> t;
    std::vector<AccountPlace> places;
    std::vector<AccountLink> links;
};

/// `family` none: the one with the most inventory at the start.
Account flow_account(Results& results, const std::optional<std::string>& family);

/// A scene's shape as far as what it shows: blocks, each whole or at some of its indices.
struct SceneShape {
    std::optional<std::string> id;
    struct Shown {
        std::string block;
        std::vector<std::pair<std::string, std::string>> index;
    };
    std::vector<Shown> series;
};

/// What moves from one shape to another (`from`, `to` their ids, one of them none for what leaves
/// or enters the scene), at each output time; the transfers and sources that carry something
/// along it at some time; and, of one that leaves or enters the scene, what is at its far end.
struct SceneArrow {
    std::optional<std::string> from, to;
    std::vector<double> series;
    std::vector<std::string> lines, others;
};

/// What moves between a scene's shapes over a run (`sceneFlows`), for one nuclide, every nuclide
/// together (`ALL_NUCLIDES`), or none (what is of no nuclide). `unit` "" none, none more than one.
/// An arrow that never carries anything is left out. Throws past `FLOWS_MOST` numbers.
struct SceneFlows {
    std::optional<std::string> nuclide;
    std::optional<std::string> unit;
    std::vector<SceneArrow> arrows;
};
SceneFlows scene_flows(Results& results, const std::vector<SceneShape>& shapes, const std::optional<std::string>& nuclide);

/// The shapes of a question, as JSON gives them: `[{"id", "series": [{"block", "index": {list: name}}]}]`.
std::vector<SceneShape> scene_shapes(const Json& raw);

/// An answer as the engines send it to the page: the header's length (four bytes, little-endian),
/// the header as JSON, zeros to the next multiple of eight bytes, and then every series of it, one
/// after another, as little-endian doubles. Holdings: `{"family", "families": [{"name", "start"}],
/// "unit", "held": [names], "carried": [names], "times"}`, the held series and then the carried;
/// scene flows: `{"nuclide", "unit", "arrows": [{"from", "to", "lines", "others"}], "times"}`, each
/// arrow's series in its order.
std::string holdings_answer(const Holdings& h, std::size_t times);
std::string scene_flows_answer(const SceneFlows& f, std::size_t times);
/// *Where it goes* as the engines send it: a header -- the family, the families with what each held
/// at the start, the unit, the places and the routes by name -- then the output times, each place's
/// series and each route's total.
std::string account_answer(const Account& a);

}  // namespace kompartment
