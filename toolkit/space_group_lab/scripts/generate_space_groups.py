#!/usr/bin/env python3
"""Export spglib's 530 Hall settings, never infer operations from H–M symbols.

Reproduction:
  python3 -m venv /tmp/space-group-lab-venv
  /tmp/space-group-lab-venv/bin/pip install spglib==2.7.0
  /tmp/space-group-lab-venv/bin/python scripts/generate_space_groups.py
  node scripts/validate-data.cjs

Run from any directory. Browser output has no runtime Python dependency.
"""

import hashlib
import json
from pathlib import Path

import numpy as np
import spglib

PINNED_VERSION = "2.7.0"
DENOMINATOR = 24
ROOT = Path(__file__).resolve().parents[1]
I = (1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0)
POINT_ORDERS = {
    "1": 1, "-1": 2, "2": 2, "m": 2, "2/m": 4,
    "222": 4, "mm2": 4, "mmm": 8, "4": 4, "-4": 4,
    "4/m": 8, "422": 8, "4mm": 8, "-42m": 8, "4/mmm": 16,
    "3": 3, "-3": 6, "32": 6, "3m": 6, "-3m": 12,
    "6": 6, "-6": 6, "6/m": 12, "622": 12, "6mm": 12,
    "-6m2": 12, "6/mmm": 24, "23": 12, "m-3": 24,
    "432": 24, "-43m": 24, "m-3m": 48,
}
CENTER_MULTIPLICITY = {"P": 1, "A": 2, "B": 2, "C": 2, "I": 2, "F": 4, "R": 3}


def system(number):
    for maximum, name in [(2, "triclinic"), (15, "monoclinic"),
                          (74, "orthorhombic"), (142, "tetragonal"),
                          (167, "trigonal"), (194, "hexagonal"), (230, "cubic")]:
        if number <= maximum:
            return name
    raise ValueError(number)


def compose(a, b):
    """Integer Seitz product a∘b modulo conventional unit-cell translations."""
    r = tuple(sum(a[3 * i + k] * b[3 * k + j] for k in range(3))
              for i in range(3) for j in range(3))
    t = tuple((a[9 + i] + sum(a[3 * i + k] * b[9 + k] for k in range(3))) % DENOMINATOR
              for i in range(3))
    return r + t


def closure(generators):
    seen, queue = {I}, [I]
    for a in queue:
        for b in generators:
            c = compose(a, b)
            if c not in seen:
                seen.add(c)
                queue.append(c)
            if len(seen) > 192:
                raise ValueError("Unexpected closure larger than 192")
    return seen


def generators(operations):
    indices, generated = [], {I}
    for index, op in enumerate(operations):
        if op not in generated:
            indices.append(index)
            generated = closure([operations[i] for i in indices])
    assert generated == set(operations)
    # A later generator can subsume an earlier one (especially in cubic groups).
    # Remove redundancies so every displayed preset switch matters.
    for index in reversed(indices.copy()):
        trial = [i for i in indices if i != index]
        if closure([operations[i] for i in trial]) == generated:
            indices = trial
    return indices


def select_default(settings):
    # An explicit UI policy, not a claim that other settings are nonstandard.
    for choice in ["b1", "b", "H", "2", ""]:
        matching = [s for s in settings if s["choice"] == choice]
        if matching:
            return matching[0]["hallNumber"]
    return settings[0]["hallNumber"]


def main():
    assert spglib.__version__ == PINNED_VERSION, f"Install spglib=={PINNED_VERSION} to reproduce this export"
    settings = []
    for hall_number in range(1, 531):
        kind = spglib.get_spacegroup_type(hall_number)
        data = spglib.get_symmetry_from_database(hall_number)
        rotations = data["rotations"]
        scaled = data["translations"] * DENOMINATOR
        assert np.allclose(scaled, np.rint(scaled), atol=1e-10, rtol=0)
        translations = np.rint(scaled).astype(int) % DENOMINATOR
        operations = [tuple(r.flat) + tuple(t) for r, t in zip(rotations, translations)]
        assert len(set(operations)) == len(operations) and I in operations
        assert all(abs(round(np.linalg.det(r))) == 1 for r in rotations)
        centering = kind.hall_symbol.lstrip("-")[0]
        expected = POINT_ORDERS[kind.pointgroup_international] * CENTER_MULTIPLICITY[centering]
        assert len(operations) == expected, (hall_number, len(operations), expected)
        settings.append({
            "number": kind.number,
            "hm": kind.international_short,
            "full": kind.international_full,
            "international": kind.international,
            "hall": kind.hall_symbol,
            "hallNumber": hall_number,
            "choice": kind.choice,
            "pointGroup": kind.pointgroup_international,
            "system": system(kind.number),
            "centering": centering,
            "operations": [{"R": r.tolist(), "t": (t / DENOMINATOR).tolist(), "t24": t.tolist()}
                           for r, t in zip(rotations, translations)],
            "generators": generators(operations),
        })
    defaults = {str(n): select_default([s for s in settings if s["number"] == n]) for n in range(1, 231)}
    dataset = {
        "version": "1.0.0",
        "source": {
            "name": "spglib",
            "version": PINNED_VERSION,
            "license": "BSD-3-Clause",
            "url": "https://spglib.readthedocs.io/en/v2.7.0/api/autodoc/spglib.spg.html",
            "repository": "https://github.com/spglib/spglib/tree/v2.7.0",
            "method": "get_spacegroup_type(hall_number) + get_symmetry_from_database(hall_number)",
            "defaultPolicy": "b1 or b unique axis; H hexagonal axes; origin choice 2 where available; otherwise first Hall setting",
            "operationConvention": "x′ = R x + t; fractional column coordinates; t in [0,1); integer unit-cell translations implicit",
            "generatorConvention": "Irredundant exact generators from greedy closure plus redundancy elimination, modulo integer unit-cell translations; not the printed International Tables generator order",
        },
        "translationDenominator": DENOMINATOR,
        "settings": settings,
        "defaultHall": defaults,
    }
    serialized = json.dumps(dataset, ensure_ascii=False, separators=(",", ":"))
    output = "// Generated by scripts/generate_space_groups.py; spglib BSD-3-Clause, see data/SPGLIB-LICENSE.txt.\nwindow.SpaceGroupAtlas=" + serialized + ";\n"
    destination = ROOT / "data" / "space-groups.js"
    destination.write_text(output, encoding="utf-8")
    report = {
        "generator": "scripts/generate_space_groups.py",
        "spglibVersion": PINNED_VERSION,
        "spaceGroupTypes": len(defaults),
        "hallSettings": len(settings),
        "operationRepresentatives": sum(len(s["operations"]) for s in settings),
        "translationDenominator": DENOMINATOR,
        "sha256": hashlib.sha256(output.encode("utf-8")).hexdigest(),
        "checks": ["spglib version pinned", "230 types / 530 settings", "unimodular integer matrices",
                   "exact translations on denominator 24", "identity and unique operations",
                   "multiplicity = point-group order × centering multiplicity", "exact derived-generator closure"],
        "independentValidation": "Run node scripts/validate-data.cjs for exhaustive pairwise closure, inverses, reference cases and all generators on the emitted artifact.",
    }
    (ROOT / "data" / "validation.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
