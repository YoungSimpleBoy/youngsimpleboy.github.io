"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const root = path.resolve(__dirname, ".."),
  ctx = { window: {} };
vm.createContext(ctx);
for (const f of [
  "core/crystal.js",
  "core/projection-symbols.js",
  "data/space-groups.js",
])
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
const { CrystalMath: M, CrystalSymbols: S, SpaceGroupAtlas: A } = ctx.window;
const I = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  project = (p) => [50 + p[1] * 200, 50 + p[0] * 200],
  opts = { basis: I, viewDirection: [0, 0, 1] };
const op = (R, t = [0, 0, 0]) => ({ R, t });
const rotations = {
  2: [
    [-1, 0, 0],
    [0, -1, 0],
    [0, 0, 1],
  ],
  3: [
    [0, -1, 0],
    [1, -1, 0],
    [0, 0, 1],
  ],
  4: [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  6: [
    [1, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
};
for (const n of [2, 3, 4, 6])
  for (let m = 0; m < n; m++) {
    const operation = op(rotations[n], [0, 0, m / n]),
      g = M.geometry(operation),
      B = M.basis([operation]);
    const d = S.describe(g, project, {
      ...opts,
      basis: B,
      operations: M.closure([operation]),
    });
    assert.equal(d.symbol, String(n) + (m ? "_" + m : ""));
    assert.equal(d.supported, true);
    const rendered = S.svg(g, project, { ...opts, basis: B });
    assert.ok(!/NaN|undefined/.test(rendered));
    const reversed = M.compose(operation, operation, false);
    if (n === 3) {
      const inverse = M.geometry(reversed);
      assert.equal(
        S.describe(inverse, project, { ...opts, basis: B }).symbol,
        d.symbol,
        "right-handed element label must not depend on using inverse rotation",
      );
    }
  }
assert.equal(
  S.describe(M.geometry(op(I.map((r) => r.map((x) => -x)))), project, opts)
    .symbol,
  "−1",
);
for (const n of [3, 4, 6]) {
  const g = M.geometry(op(rotations[n].map((r) => r.map((x) => -x))));
  assert.equal(
    S.describe(g, project, { ...opts, basis: M.basis([g.operation]) }).symbol,
    "−" + n,
  );
  assert.ok(S.svg(g, project, opts));
}
const mirror = [
  [-1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
for (const [t, symbol, pattern] of [
  [[0, 0, 0], "m", ""],
  [[0, 0.5, 0], "b", "8 4"],
  [[0, 0, 0.5], "c", "1 3"],
  [[0, 0.5, 0.5], "n", "8 3 1 3"],
]) {
  const o = op(mirror, t),
    g = M.geometries(o).find((x) => x.point.every((v) => Math.abs(v) < 1e-8));
  assert.equal(S.describe(g, project, opts).symbol, symbol);
  const rendered = S.svg(g, project, opts);
  if (pattern)
    assert.ok(rendered.includes('stroke-dasharray="' + pattern + '"'));
}
const f = A.settings.find((g) => g.hallNumber === 523).operations;
const fakeGlide = M.geometry(op(mirror, [0, 0.5, 0.5]));
assert.equal(
  S.describe(fakeGlide, project, { ...opts, operations: f }).symbol,
  "m",
  "A coplanar centering-equivalent pure reflection takes precedence",
);
const fTranslations = f.filter(
  (o) => JSON.stringify(o.R) === JSON.stringify(I),
);
const diamond = M.geometry(op(mirror, [0, 0.25, 0.25]));
assert.equal(
  S.describe(diamond, project, { ...opts, operations: fTranslations }).symbol,
  "d",
);
const e = M.geometry(op(mirror, [0, 0.5, 0]));
assert.equal(
  S.describe(e, project, { ...opts, operations: fTranslations }).symbol,
  "e",
);
const i = A.settings.find((g) => g.hallNumber === 529).operations;
assert.equal(
  S.axialPeriod([1, 1, 1], i),
  0.5,
  "Body centering halves the [111] lattice repeat",
);
const inclined = M.geometry(
  op([
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ]),
);
assert.equal(
  S.describe(inclined, project, opts).supported,
  true,
  "ITA body-diagonal threefold glyph",
);
assert.equal(
  S.describe(inclined, project, {
    ...opts,
    basis: [
      [1, 0, 0],
      [0, 1.2, 0],
      [0, 0, 1.4],
    ],
  }).supported,
  false,
  "Do not invent the cubic glyph for a noncubic metric",
);
for (const t of [
  [0, 0, 0],
  [1 / 3, 1 / 3, 1 / 3],
  [2 / 3, 2 / 3, 2 / 3],
]) {
  const g = M.geometry(
    op(
      [
        [0, 0, 1],
        [1, 0, 0],
        [0, 1, 0],
      ],
      t,
    ),
  );
  assert.equal(S.describe(g, project, opts).supported, true);
  assert.ok(S.svg(g, project, opts).includes('data-standard-glyph="true"'));
}
const face = M.geometry(
  op([
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ]),
);
assert.equal(
  S.describe(face, project, { ...opts, viewDirection: [1, 0, 0] }).supported,
  true,
);
for (let m = 0; m < 4; m++) {
  const g = M.geometry(
    op(
      [
        [1, 0, 0],
        [0, 0, -1],
        [0, 1, 0],
      ],
      [m / 4, 0, 0],
    ),
  );
  assert.equal(S.describe(g, project, opts).supported, true);
  assert.equal(S.describe(g, project, opts).orientation, "parallel");
  assert.ok(!/NaN|undefined/.test(S.svg(g, project, opts)));
}
const parallel = M.geometries(
  op(
    [
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ],
    [0, 0.5, 0],
  ),
)[0];
assert.equal(S.describe(parallel, project, opts).orientation, "parallel");
assert.equal(S.describe(parallel, project, opts).symbol, "2_1");
console.log(
  "PASS: crystallographic symbol classification, 15 normal axis glyphs, handedness, glide line conventions and centering-aware element reduction",
);
// Source-table glyph catalog and actual composite elements, not inferred from group number.
assert.equal(S.legend().length, 50);
assert.ok(S.glyph("2").includes("C.52,-.5 .52,.5 0,1"));
assert.notEqual(S.glyph("2"), S.glyph("2_1"));
assert.ok(S.glyph("−1").includes("<circle"));
for (const symbol of ["2/m", "2_1/m", "4/m", "4_2/m", "6/m", "6_3/m"])
  assert.ok(S.glyph(symbol).includes("<circle"));
const four = M.geometry(op(rotations[4])),
  center = M.geometry(op(I.map((r) => r.map((v) => -v))));
const axisElement = { primary: four },
  centerElement = { primary: center },
  elements = [axisElement, centerElement];
assert.equal(S.elementInfo(axisElement, { ...opts, elements }).symbol, "4/m");
assert.ok(
  S.elementSVG(axisElement, project, { ...opts, elements }).includes(
    'data-crystal-symbol="4/m"',
  ),
);
const displacedCenter = { primary: { ...center, point: [0.5, 0, 0] } };
assert.equal(
  S.elementInfo(axisElement, {
    ...opts,
    elements: [axisElement, displacedCenter],
  }).symbol,
  "4",
  "An off-axis inversion centre must not create a white-hole composite",
);
assert.equal(
  S.elementInfo(axisElement, { ...opts, viewDirection: [1, 0, 0], elements })
    .symbol,
  "4",
  "Parallel axes keep inversion centres at their actual locations",
);
const improperFour = {
    primary: M.geometry(op(rotations[4].map((r) => r.map((v) => -v)))),
  },
  two = { primary: M.geometry(op(rotations[2])) };
assert.equal(
  S.elementInfo(two, { ...opts, elements: [two, improperFour] }).suppressed,
  true,
);
assert.equal(
  S.elementInfo(improperFour, { ...opts, elements: [two, improperFour] })
    .suppressed,
  undefined,
);
const offCellInclined = { ...inclined, point: [0, 0, 1], direction: [1, 1, 1] };
const canon = S.projectionAnchor(offCellInclined, opts);
assert.deepEqual(Array.from(canon.point), [0, 0, 0]);
assert.deepEqual(Array.from(canon.shift), [1, 1, 0]);
assert.deepEqual(
  Array.from(
    S.projectionAnchor(offCellInclined, { ...opts, canonicalProjection: false })
      .point,
  ),
  [-1, -1, 0],
);
const i230 = A.settings.find((s) => s.number === 230),
  geometries = i230.operations.flatMap((o) => M.geometries(o)),
  inventory = geometries.map((primary) => ({ primary }));
const circle = S.inset([0.5, 0.5, 0], inventory, project, {
  ...opts,
  operations: i230.operations,
  radius: 70,
  screenCenter: [175, 175],
});
assert.ok(circle.includes('data-crystal-inset="orthographic"'));
assert.ok(circle.includes('stroke-dasharray="7 2 1 2"'));
assert.ok(!/NaN|undefined/.test(circle));
assert.ok(
  geometries
    .filter((g) => g.type === "plane")
    .some(
      (g) =>
        S.describe(g, project, { ...opts, operations: i230.operations })
          .requiresInset,
    ),
);
for (const g of geometries.filter((g) => g.type === "axis")) {
  const d = S.describe(g, project, { ...opts, operations: i230.operations });
  if (d.orientation === "inclined") {
    const a = S.projectionAnchor(g, opts);
    assert.ok(a.point[0] >= -1e-7 && a.point[0] <= 1 + 1e-7);
    assert.ok(a.point[1] >= -1e-7 && a.point[1] <= 1 + 1e-7);
  }
}
console.log(
  "PASS: 50 manual legend marks, actual-locus composite axes, local orthographic circles and periodic inclined-axis anchor placement",
);
// ITA1.4.6 symbols lie outside the cell: the cell-long solid line must not
// erase a coincident mirror/glide trace in a complete space-group diagram.
for (const operation of [
  op(
    [
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ],
    [0, 0.5, 0],
  ),
  op(
    [
      [1, 0, 0],
      [0, 0, -1],
      [0, 1, 0],
    ],
    [0.25, 0, 0],
  ),
]) {
  const g = M.geometries(operation).find(
    (g) =>
      g.segment && g.segment.every((p) => p.every((x) => x >= 0 && x <= 1)),
  );
  const rendered = S.svg(g, project, opts),
    ends = g.segment.map(project);
  assert.ok(
    !rendered.includes(
      'd="M' + ends[0].join(",") + " L" + ends[1].join(",") + '"',
    ),
    "Parallel-axis shaft must not span the cell",
  );
  assert.ok(
    rendered.includes("data-symbol-mark="),
    "Visible glyph ink is measurable independently of shafts",
  );
}
for (const number of [70, 227]) {
  const setting = A.settings.find(
      (s) => s.hallNumber === A.defaultHall[number],
    ),
    B = M.basis(setting.operations),
    options = { ...opts, basis: B, operations: setting.operations };
  const planes = setting.operations
    .flatMap((o) => M.geometries(o))
    .filter(
      (g) => g.type === "plane" && g.normal[0] === 0 && g.normal[1] === 0,
    );
  const plane0 = planes.find((g) => Math.abs(g.point[2]) < 1e-8),
    planeQuarter = planes.find((g) => Math.abs(g.point[2] - 0.25) < 1e-8);
  const first = S.describe(plane0, project, options),
    second = S.describe(planeQuarter, project, options);
  assert.equal(first.symbol, "d");
  assert.equal(second.symbol, "d");
  assert.ok(
    M.norm(M.cross(first.glide, second.glide)) > 0.01,
    "Different-height d planes have distinct diagonal directions; merging by d alone loses information",
  );
  const single = S.svg(plane0, project, { ...options, labels: false }),
    paired = S.svg(plane0, project, {
      ...options,
      labels: false,
      pairedGlide: second.glide,
    });
  assert.equal(
    (single.match(/data-symbol-mark="arrow"/g) || []).length,
    1,
    "A single d plane must not invent its paired glide",
  );
  assert.equal(
    (paired.match(/data-symbol-mark="arrow"/g) || []).length,
    2,
    "Pair only with an actual supplied glide vector",
  );
  assert.notEqual(
    single,
    S.svg(plane0, project, {
      ...options,
      labels: false,
      cornerOffset: [0, 26],
    }),
    "Parallel-plane corner supports external layout offsets",
  );
}
console.log(
  "PASS: external parallel-axis marks and distinct d-plane diagonals at #70/#227 heights",
);
// Symbol-size controls affect ink size, never geometric plane or sphere locations.
const horizontalMirror = M.geometries(
  op([
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, -1],
  ]),
).find((g) => g.point[2] === 0);
const ordinaryCorner = S.svg(horizontalMirror, project, {
  ...opts,
  labels: false,
});
assert.equal(
  ordinaryCorner,
  S.svg(horizontalMirror, project, { ...opts, labels: false, size: 7 }),
  "Default corner size is unchanged",
);
const smallCorner = S.svg(horizontalMirror, project, {
  ...opts,
  labels: false,
  size: 4.2,
});
assert.ok(
  smallCorner.includes("translate(38,38) scale(0.6) translate(-38,-38)"),
  "Corner scales around its own unchanged anchor",
);
const offsetCorner = S.svg(horizontalMirror, project, {
  ...opts,
  labels: false,
  size: 4.2,
  cornerOffset: [12, 20],
});
assert.ok(
  offsetCorner.includes("translate(50,58) scale(0.6) translate(-50,-58)"),
  "External cornerOffset is not scaled into a different location",
);
const insetOptions = {
  ...opts,
  radius: 50,
  screenCenter: [100, 110],
  operations: M.closure([four.operation, center.operation]),
};
const insetDefault = S.inset([0, 0, 0], elements, project, insetOptions);
assert.equal(
  insetDefault,
  S.inset([0, 0, 0], elements, project, { ...insetOptions, glyphScale: 1 }),
);
const insetSmall = S.inset([0, 0, 0], elements, project, {
  ...insetOptions,
  glyphScale: 0.6,
});
assert.ok(insetDefault.includes("scale(6)"));
assert.ok(insetSmall.includes("scale(3.6)"));
assert.ok(
  insetSmall.includes('cx="100" cy="110" r="50"'),
  "Inset circle radius and centre are independent of glyph size",
);
assert.ok(
  insetSmall.includes('r="1.26"'),
  "Actual inversion-centre mark scales with the other glyphs",
);
console.log(
  "PASS: symbol scaling preserves plane-corner anchors and local-sphere geometry",
);
const parallelFourOperation = op([
  [1, 0, 0],
  [0, 0, -1],
  [0, 1, 0],
]);
const parallelFour = M.geometries(parallelFourOperation).find((g) =>
  g.point.every((v) => Math.abs(v) < 1e-8),
);
const fourOutside = S.svg(parallelFour, project, opts);
assert.ok(
  fourOutside.includes("translate(50,22)") &&
    fourOutside.includes("translate(50,278)"),
  "External fourfold symbols leave four symbol-size units of separation from the boundary",
);
assert.ok(
  !fourOutside.includes('d="M50,50 L50,22"'),
  "The outside symbol must not grow a long connecting shaft back into the cell",
);
const parallelRotoOperation = op(
  parallelFourOperation.R.map((r) => r.map((v) => -v)),
);
const parallelRoto = M.geometries(parallelRotoOperation).find((g) =>
  g.point.every((v) => Math.abs(v) < 1e-8),
);
assert.ok(
  S.svg(parallelRoto, project, opts).includes(
    "translate(50,50) rotate(90) scale(5.25)",
  ),
  "The actual rotoinversion-centre mark stays at its crystallographic position",
);
console.log(
  "PASS: outside-axis annotation spacing preserves actual rotoinversion centres",
);
