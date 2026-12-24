// The times a model says it changes at, where the solver is restarted
// (src/domain/switchtimes.js, and `constantValue` in src/domain/transport.js):
// the declared switch times (a number, or the name of a parameter or an
// expression that comes to one before the run starts), plus the times waste
// packages fail at and events happen at.

#pragma once

#include <functional>
#include <optional>
#include <set>
#include <string>
#include <vector>

#include "engine/project.hpp"
#include "engine/tree.hpp"

namespace kompartment {

/// What a run has a parameter at, by qualified name, and nothing for a name it does not
/// answer for; an empty one is the model's own values throughout.
using HeldValue = std::function<std::optional<double>(const std::string&)>;

/// Every such time strictly inside the run, in order. A run may be of other values than the
/// model's -- a realisation draws the year a cap fails at, a tornado swings it, an optimiser
/// moves it -- and `held` says what this one has. Read off the model instead, the solver was
/// restarted at the model's own year in every realisation and stepped over the drawn one.
std::vector<double> switch_times(const Project& project, const HeldValue& held = {});
std::optional<double> resolve_switch_time(const Project& project, const Json& entry, const HeldValue& held = {});

/// A block's value for the run when it has one: a parameter's number, or an expression
/// made of numbers and such blocks.
std::optional<double> constant_value(const Project& project, const Json& block, const std::string& kind,
                                     const std::set<std::string>& seen = {}, const HeldValue& held = {});

/// A tree of numbers and the clock, worked out with the evaluator's arithmetic.
double evaluate_tree(const TNode& tree, double t, double t0, double t1);

}  // namespace kompartment
