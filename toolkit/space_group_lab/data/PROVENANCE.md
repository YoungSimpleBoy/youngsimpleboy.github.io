# Crystallographic operation data

`space-groups.js` is generated from **spglib 2.7.0**, with no browser dependency on
Python, external APIs, or fetched coordinate lists. It contains the 230 space-group
types in all 530 settings provided by spglib's Hall database.

## Sources and notation

- [spglib 2.7 API: `get_symmetry_from_database` and `get_spacegroup_type`](https://spglib.readthedocs.io/en/v2.7.0/api/autodoc/spglib.spg.html)
- [Pinned upstream source](https://github.com/spglib/spglib/tree/v2.7.0)
- [International Tables A: guide to the space-group tables](https://it.iucr.org/Ac/ch2o1v0001/contents/)
- [IUCr: modern symmetry-element nomenclature](https://www.iucr.org/who-we-are/commissions/commission-on-crystallographic-nomenclature/published-reports/symsym)
- [International Tables symmetry database](https://it.iucr.org/resources/symmetrydatabase/)

spglib's BSD-3-Clause license is reproduced in `SPGLIB-LICENSE.txt`. The operation
data are an open-source computational reference, not a digitization of the
copyrighted International Tables diagrams. No claim of endorsement or independent
entry-by-entry certification by IUCr is made.

Every operation acts on a **fractional column vector** as `x′ = R x + t`.
`R` has integer entries. `t24` stores the exact integer numerator of `t` with
denominator 24; `t` is its equivalent floating-point representation for rendering.
The matrices must not be applied directly to Cartesian coordinates in an oblique
cell: convert with the chosen lattice basis.

The listed operations are representatives modulo integer translations of the
chosen conventional unit cell. The infinite integer translations are implicit;
centering translations remain explicit operations. Their number is therefore the
general-position multiplicity in that setting, not the order of an infinite space
group. In particular, hexagonal axes and primitive rhombohedral axes have different
representative counts.

`hallNumber` is spglib's setting identifier (1–530), not an International Tables
space-group number. `number` is the International Tables type number (1–230).
`hm` is the conventional short symbol for that type. `full`, `hall`, and `choice`
specify the actual selected coordinate setting; an alternative setting may have
a different centering letter from `hm`. `centering` describes the selected basis,
so a rhombohedral type in primitive R axes has `centering: "P"`.

## Defaults and generation

The UI default policy is explicit: unique axis **b**, cell choice **1** for
monoclinic groups when available; **H** (hexagonal) axes for rhombohedral types;
origin choice **2** when offered; otherwise the first corresponding Hall entry.
These are useful conventions, not a statement that alternate settings are invalid.

The `generators` field contains zero-based indices into `operations`. A deterministic
greedy algorithm adds an operation only if it is outside the current closure,
then removes generators that became redundant. Removing any remaining generator
therefore produces a proper subgroup. This is an irredundant generating set, not
necessarily a set of smallest possible cardinality.
These generators reconstruct the entire listed group by Seitz multiplication;
they are **not** claimed to be the printed generator order in International Tables.
Rendering may take these generators, compute closure, and apply the resulting
operations to any seed; there is no baked list of atomic or general-position
coordinates. The full operation list supplies the independently sourced target
for matching and verification.

## Reproduce and verify

From this project directory:

```sh
python3 -m venv /tmp/space-group-lab-venv
/tmp/space-group-lab-venv/bin/pip install spglib==2.7.0
/tmp/space-group-lab-venv/bin/python scripts/generate_space_groups.py
node scripts/validate-data.cjs
```

`validation.json` records the generator version, count, and SHA-256 of the emitted
artifact. The dependency-free Node validator checks every setting for identity,
uniqueness, integer unimodular rotations, exact translations, all pairwise
products, inverses, centering and point-group multiplicities, generator closure,
and a general-position orbit. Reference checks include P2₁/c, screw powers,
hexagonal versus rhombohedral axes, and diamond in origin choice 2.

These tests establish algebraic consistency and agreement with the exported
spglib database; they do not certify a graphical depiction against every printed
International Tables convention. Wyckoff tables and the complete maximal-subgroup
catalogue of Volume A1 are separate datasets and are not included in this file.
