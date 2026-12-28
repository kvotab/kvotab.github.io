# What a flux may run between (src/domain/ends.js).
#
# A transfer joins two blocks that hold an inventory, or one of them and the
# world outside the model: a compartment, a far-field path, a set of waste
# packages. Not every two of them. Nothing flows into waste packages: what is
# in them was there at the start, and leaves as their release. And a release,
# out of a path or out of packages, is not delivered straight into a path.
#
# Here, once: the loader (engine/project.jl) refuses a file by it, and the
# edits (edit.jl) a line, in the application's words.

"""The kinds whose blocks hold an inventory: what a flux may run between."""
const HOLDS_INVENTORY = ("compartment", "farfield", "waste_package")

"""The kinds whose value is a release a transfer drawn out of them carries."""
const RELEASING = ("farfield", "waste_package")

"""
    no_flux_why(source, target, names) -> String

Why no flux runs from a block of the kind `source` into one of the kind
`target`, or `""` where one may; `nothing` is outside the model. `names` are
the two blocks, `(from, to)`, for the sentence.

A path's inlet takes an inventory per unit time and a release is exactly
that, but with nothing in between where the mass is would be nowhere to be
read, so there is a compartment between the two.
"""
function no_flux_why(source, target, (from, to))
    target == "waste_package" &&
        return "'$to' is a set of waste packages: nothing flows into them, their release comes out"
    target == "farfield" && source in RELEASING &&
        return "A release from $from cannot be delivered straight into $to: give it a compartment in between"
    return ""
end
