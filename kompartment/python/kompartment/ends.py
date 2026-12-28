"""What a flux may run between. A port of ``src/domain/ends.js``.

A transfer joins two blocks that hold an inventory, or one of them and the
world outside the model: a compartment, a far-field path, a set of waste
packages. Not every two of them. Nothing flows into waste packages: what is in
them was there at the start, and leaves as their release. And a release, out
of a path or out of packages, is not delivered straight into a path.

Here, once: the loader (:mod:`kompartment.engine.project`) refuses a file by
it, and :class:`kompartment.Model` an edit, in the application's words.
"""

from __future__ import annotations

from typing import Mapping, Optional

#: The kinds whose blocks hold an inventory: what a flux may run between.
HOLDS_INVENTORY = frozenset({'compartment', 'farfield', 'waste_package'})
#: The kinds whose value is a release a transfer drawn out of them carries.
RELEASING = frozenset({'farfield', 'waste_package'})


def no_flux_why(source: Optional[str], target: Optional[str], names: Mapping[str, Optional[str]]) -> str:
    """Why no flux runs from a block of the kind ``source`` into one of the
    kind ``target``, or ``''`` where one may; ``None`` is outside the model.

    A path's inlet takes an inventory per unit time and a release is exactly
    that, but with nothing in between where the mass is would be nowhere to be
    read, so there is a compartment between the two.

    ``names`` are the two blocks (``from``, ``to``), for the sentence.
    """
    if target == 'waste_package':
        return f"'{names['to']}' is a set of waste packages: nothing flows into them, their release comes out"
    if target == 'farfield' and source in RELEASING:
        return (f"A release from {names['from']} cannot be delivered straight into {names['to']}: "
                'give it a compartment in between')
    return ''
