/* ITA-style SVG glyphs for selected affine geometric elements.
 * Reference: ITA (2006), ch.1.4, §§1.4.1–1.4.6; the corresponding ITA6
 * tables are 2.1.2.2–2.1.2.7. Glyphs were visually checked against the tables.
 * https://onlinelibrary.wiley.com/iucr/itc/Ab/ch1o4v0001/
 * This does not generate the complete ITA plates: inclined cubic
 * plane-insert conventions and composite element-set symbols are not claimed.
 */
(function (root) {
  "use strict";
  const EPS = 1e-7,
    I = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const mul = (a, s) => a.map((v) => v * s);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const len = (a) => Math.sqrt(dot(a, a));
  const unit = (a) => (len(a) < EPS ? a : mul(a, 1 / len(a)));
  const mv = (B, p) => B.map((r) => dot(r, p));
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const near = (a, b) => Math.abs(a - b) < EPS;
  const wrap = (x) => ((x % 1) + 1) % 1;
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const num = (x) => Number(x.toFixed(4));
  const pt = (p) => p.map(num).join(",");
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const identity = (op) =>
    op.R.every((r, i) => r.every((v, j) => v === I[i][j]));
  const latticeCache = new WeakMap();
  function lattice(operations) {
    if (operations && latticeCache.has(operations))
      return latticeCache.get(operations);
    const centers = operations
        ? operations.filter(identity).map((op) => op.t)
        : [[0, 0, 0]],
      out = [];
    for (const t of centers)
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++)
          for (let c = -2; c <= 2; c++) out.push(add(t, [a, b, c]));
    if (operations) latticeCache.set(operations, out);
    return out;
  }
  function axialPeriod(direction, operations) {
    const k = direction.findIndex((v) => Math.abs(v) > EPS);
    let shortest = Infinity;
    for (const t of lattice(operations))
      if (len(cross(t, direction)) < EPS) {
        const s = t[k] / direction[k];
        if (s > EPS && s < shortest) shortest = s;
      }
    return Number.isFinite(shortest) ? shortest : 1;
  }
  function axisInfo(g, options) {
    if (g.kind === "rotoinversion")
      return {
        symbol: "−" + g.rotationOrder,
        n: g.rotationOrder,
        m: 0,
        roto: true,
      };
    const n = g.order,
      period = axialPeriod(g.direction, options.operations),
      k = g.direction.findIndex((v) => Math.abs(v) > EPS);
    const screw =
      wrap(((g.sense || 1) * g.intrinsic[k]) / g.direction[k] / period) * n;
    if (Math.abs(screw - Math.round(screw)) > 1e-5)
      return {
        symbol: g.symbol,
        n,
        m: null,
        reason: "Axial repeat could not be established",
      };
    const m = Math.round(screw) % n;
    return { symbol: String(n) + (m ? "_" + m : ""), n, m, period };
  }
  function planeInfo(g, options) {
    const B = options.basis || I,
      candidates = [];
    for (const t of lattice(options.operations))
      if (Math.abs(dot(g.normal, t)) < EPS) {
        const v = sub(g.intrinsic, t);
        candidates.push({ v, length: len(mv(B, v)) });
      }
    candidates.sort((a, b) => a.length - b.length);
    const v = candidates[0]?.v || g.intrinsic,
      n = len(v);
    if (n < EPS) return { symbol: "m", glide: [0, 0, 0] };
    // A complete element set may have two axial half-glides related by centering.
    const axial = candidates.filter(
      (c) =>
        c.v.filter((x) => Math.abs(x) > EPS).length === 1 &&
        c.v.some((x) => near(Math.abs(x), 0.5)),
    );
    const directions = new Set(
      axial.map((c) => c.v.findIndex((x) => Math.abs(x) > EPS)),
    );
    if (directions.size > 1)
      return { symbol: "e", glide: v, alternatives: axial.map((c) => c.v) };
    const nonzero = v.map(Math.abs).filter((x) => x > EPS);
    if (nonzero.length === 1 && near(nonzero[0], 0.5))
      return { symbol: "abc"[v.findIndex((x) => Math.abs(x) > EPS)], glide: v };
    if (nonzero.length >= 2 && nonzero.every((x) => near(x, 0.5)))
      return { symbol: "n", glide: v };
    if (
      nonzero.length >= 2 &&
      nonzero.every((x) => near(x, 0.25)) &&
      lattice(options.operations).some((t) => len(sub(t, mul(v, 2))) < EPS)
    )
      return { symbol: "d", glide: v };
    return {
      symbol: "g",
      glide: v,
      reason: "General glide, no special printed element symbol inferred",
    };
  }
  function cubicView(options) {
    const B = options.basis || I,
      columns = I.map((_, i) => B.map((row) => row[i]));
    const squared = columns.map((v) => dot(v, v)),
      view = options.viewDirection || [0, 0, 1];
    return (
      squared.every((v) => near(v, squared[0])) &&
      columns.every((v, i) =>
        columns.every((w, j) => i === j || Math.abs(dot(v, w)) < EPS),
      ) &&
      view.filter((v) => Math.abs(v) > EPS).length === 1
    );
  }
  function describe(g, project, options = {}) {
    const B = options.basis || I,
      view = options.viewDirection || [0, 0, 1],
      realView = unit(mv(B, view));
    if (g.type === "none")
      return { supported: true, symbol: g.symbol, orientation: "none" };
    if (g.type === "point")
      return { supported: true, symbol: "−1", orientation: "point" };
    if (g.type === "axis") {
      const info = axisInfo(g, options),
        d = unit(mv(B, g.direction)),
        cos = Math.abs(dot(d, realView));
      const orientation =
        cos > 1 - EPS ? "normal" : cos < EPS ? "parallel" : "inclined";
      const entries = g.direction.map(Math.abs).filter((v) => v > EPS),
        diagonal = entries.every((v) => near(v, entries[0]));
      const standardInclined =
        cubicView(options) &&
        diagonal &&
        ((info.n === 2 && entries.length === 2 && !info.roto) ||
          (info.n === 3 && entries.length === 3));
      const supported =
        (orientation === "normal" &&
          [2, 3, 4, 6].includes(info.n) &&
          info.m !== null) ||
        (orientation === "parallel" &&
          ((info.n === 2 && !info.roto) ||
            (info.n === 4 && cubicView(options))) &&
          info.m !== null) ||
        (orientation === "inclined" && standardInclined && info.m !== null);
      return {
        ...info,
        orientation,
        supported,
        reason: supported
          ? ""
          : info.reason ||
            "This orientation has no implemented ITA glyph; geometric trace shown",
      };
    }
    const info = planeInfo(g, options);
    // Whether a view lies in a plane is invariant under change of basis.
    const edgeOn = Math.abs(dot(g.normal, view)) < EPS;
    const spanning = g.spanning || [];
    const parallel =
      spanning.length === 2 &&
      spanning.every((v) => Math.abs(dot(unit(mv(B, v)), realView)) < EPS);
    const orientation = edgeOn ? "normal" : parallel ? "parallel" : "inclined";
    const supported =
      (orientation === "normal" && info.symbol !== "g") ||
      (orientation === "parallel" &&
        ["m", "a", "b", "c", "n", "e", "d"].includes(info.symbol));
    const requiresInset =
      orientation === "inclined" &&
      cubicView(options) &&
      ["m", "a", "b", "c", "n", "d", "e"].includes(info.symbol);
    return {
      ...info,
      orientation,
      supported,
      requiresInset,
      reason: supported
        ? ""
        : requiresInset
          ? "Inclined cubic plane is represented in a local orthographic circular insert"
          : info.reason ||
            "This plane orientation has no implemented ITA glyph; geometric trace shown",
    };
  }
  function polygon(n, r = 1, angle = -Math.PI / 2) {
    return Array.from({ length: n }, (_, i) => [
      Math.cos(angle + (i * 2 * Math.PI) / n) * r,
      Math.sin(angle + (i * 2 * Math.PI) / n) * r,
    ]);
  }
  function axisGlyph(info) {
    const { n, m, roto } = info;
    if (n === 2) {
      // The twofold rotation mark is a symmetric pointed ellipse. The 2_1
      // mark is curved, not a dash-pattern variation of the same ellipse.
      let mark = m
        ? '<path d="M.28,-1.35 C-.21,-1.05 -.52,-.48 -.36,.1 C-.23,.46 .16,.6 -.28,1.35 C.22,1.05 .52,.48 .36,-.1 C.23,-.46 -.16,-.6 .28,-1.35Z"/>'
        : '<path d="M0,-1 C.52,-.5 .52,.5 0,1 C-.52,.5 -.52,-.5 0,-1Z"/>';
      if (info.centrosymmetric)
        mark += '<circle r=".21" fill="var(--symbol-paper,#fff)"/>';
      return mark;
    }
    const vertices = polygon(n, 1, n === 4 ? -Math.PI / 4 : -Math.PI / 2);
    let out = '<polygon points="' + vertices.map(pt).join(" ") + '"/>';
    if (roto) {
      if (n === 3)
        return out + '<circle r=".24" fill="var(--symbol-paper,#fff)"/>';
      if (n === 4)
        return (
          '<polygon points="' +
          vertices.map(pt).join(" ") +
          '" fill="var(--symbol-paper,#fff)" stroke="currentColor" stroke-width=".14"/><path d="M-.707,.707 Q-.6,-.6 .707,-.707 Q.6,.6 -.707,.707Z"/>'
        );
      if (n === 6)
        return (
          '<polygon points="' +
          vertices.map(pt).join(" ") +
          '" fill="var(--symbol-paper,#fff)" stroke="currentColor" stroke-width=".14"/><polygon points="' +
          polygon(3, 0.88).map(pt).join(" ") +
          '"/>'
        );
    }
    if (m) {
      const step = gcd(n, m),
        direction = m >= n / 2 ? -1 : 1;
      for (let i = 0; i < n; i += step) {
        const a = vertices[i],
          neighbor = vertices[(i + direction + n) % n],
          b = add(a, mul(unit(sub(a, neighbor)), 0.55));
        out +=
          '<path d="M' +
          pt(a) +
          " L" +
          pt(b) +
          '" stroke="currentColor" stroke-width=".15" fill="none"/>';
      }
    }
    if (info.centrosymmetric)
      out += '<circle r=".24" fill="var(--symbol-paper,#fff)"/>';
    return out;
  }
  function parallelFourGlyph(info) {
    // ITA 1.4.6 uses an oblique parallelogram at the end of the axis shaft,
    // rather than the edge-on collapse of a square. This fixed shear is a
    // graphical convention, not a change to the cell or operation geometry.
    return '<g transform="matrix(.38 .32 0 1 0 0)">' + axisGlyph(info) + "</g>";
  }
  function inclinedGlyph(info) {
    // Local horizontal direction is the projection of the axis towards
    // positive height. The white notch leaves the shaft visible, as in 1.4.7.
    if (info.n === 2)
      return (
        axisGlyph(info) +
        '<path d="M0,0 L1.3,0" stroke="var(--symbol-paper,#fff)" stroke-width=".35" fill="none"/><path d="M0,0 L1.3,0" stroke="currentColor" stroke-width=".12" fill="none"/>'
      );
    const full = [
        [-1, 0],
        [0.5, -Math.sqrt(3) / 2],
        [0.5, Math.sqrt(3) / 2],
      ],
      project = (v) => [v[0] / Math.sqrt(3), v[1]],
      vertices = full.map(project);
    let out = '<polygon points="' + vertices.map(pt).join(" ") + '"/>';
    if (info.m) {
      const direction = info.m === 1 ? 1 : -1;
      for (let i = 0; i < 3; i++) {
        const a = full[i],
          next = full[(i + direction + 3) % 3],
          b = add(a, mul(unit(sub(a, next)), 0.55));
        out +=
          '<path d="M' +
          pt(project(a)) +
          " L" +
          pt(project(b)) +
          '" fill="none" stroke="currentColor" stroke-width=".12"/>';
      }
    }
    return (
      out +
      '<path d="M-.13,0 L1.1,0" stroke="var(--symbol-paper,#fff)" stroke-width=".32" stroke-linecap="round" fill="none"/><path d="M-.13,0 L1.1,0" stroke="currentColor" stroke-width=".11" fill="none"/>'
    );
  }
  function line(a, b, extra = "") {
    return (
      '<path d="M' +
      pt(a) +
      " L" +
      pt(b) +
      '" fill="none" stroke="currentColor" ' +
      (extra.includes("stroke-width") ? "" : 'stroke-width="1.5" ') +
      extra +
      "/>"
    );
  }
  function arrow(point, direction, size = 5, half = false) {
    const d = unit(direction),
      p = [-d[1], d[0]],
      back = sub(point, mul(d, size));
    return (
      '<path data-symbol-mark="arrow" d="M' +
      pt(point) +
      " L" +
      pt(add(back, mul(p, size * 0.32))) +
      " L" +
      pt(half ? back : sub(back, mul(p, size * 0.32))) +
      'Z" fill="currentColor"/>'
    );
  }
  function extent(points) {
    let result = [points[0], points[0]],
      max = 0;
    for (const a of points)
      for (const b of points) {
        const d = len(sub(a, b));
        if (d > max) {
          max = d;
          result = [a, b];
        }
      }
    return result;
  }
  function labelAt(p, label, options) {
    return options.labels === false
      ? ""
      : '<text x="' +
          num(p[0] + 9) +
          '" y="' +
          num(p[1] - 9) +
          '" font-size="10" fill="currentColor" stroke="none">' +
          esc(label) +
          "</text>";
  }
  function svg(g, project, options = {}) {
    const info = options.element
        ? elementInfo(options.element, options)
        : describe(g, project, options),
      size = options.size || 7,
      color = options.color || "currentColor",
      p = project(g.point);
    if (info.suppressed) return "";
    let out = "";
    if (g.type === "none") return "";
    if (g.type === "point")
      out =
        '<circle data-symbol-mark="center" cx="' +
        num(p[0]) +
        '" cy="' +
        num(p[1]) +
        '" r="' +
        num(size * 0.32) +
        '" fill="var(--symbol-paper,#fff)" stroke="currentColor" stroke-width="1.4"/>';
    else if (g.type === "axis") {
      const segment = (g.segment || [g.point, add(g.point, g.direction)]).map(
        project,
      );
      if (info.orientation === "normal" && info.supported)
        out =
          '<g data-symbol-mark="axis" transform="translate(' +
          pt(p) +
          ") scale(" +
          size +
          ')">' +
          axisGlyph(info) +
          "</g>";
      else if (info.orientation === "inclined" && info.supported) {
        const B = options.basis || I,
          view = mv(B, options.viewDirection || [0, 0, 1]),
          axis = mv(B, g.direction);
        // Table 1.4.7's dot is the actual intersection with the h=0 plane.
        const canonical = projectionAnchor(g, options);
        const anchor = canonical.point,
          q = project(anchor);
        const increasing = mul(g.direction, dot(axis, view) > 0 ? 1 : -1),
          direction = unit(sub(project(add(anchor, increasing)), q));
        const center = add(q, mul(direction, size * 1.65)),
          angle = (Math.atan2(direction[1], direction[0]) * 180) / Math.PI;
        out = line(
          q,
          add(center, mul(direction, size * 1.1)),
          'stroke-width="1"',
        );
        out +=
          '<g data-symbol-mark="axis" transform="translate(' +
          pt(center) +
          ") rotate(" +
          num(angle) +
          ") scale(" +
          size +
          ')">' +
          inclinedGlyph(info) +
          "</g>";
        out +=
          '<circle data-symbol-mark="center" cx="' +
          num(q[0]) +
          '" cy="' +
          num(q[1]) +
          '" r="' +
          num(info.roto ? size * 0.25 : 1.7) +
          '" fill="' +
          (info.roto ? "var(--symbol-paper,#fff)" : "currentColor") +
          '" stroke="currentColor" stroke-width="1"/>';
      } else {
        const [a, b] = segment,
          d = sub(b, a);
        // ITA §1.4.6: horizontal-axis symbols stand outside the unit cell.
        // Do not connect them with a solid shaft across the diagram: that
        // would overwrite mirror/glide trace patterns along the same line.
        out = info.supported
          ? ""
          : line(a, b, 'stroke-dasharray="3 4" opacity=".7"');
        if (info.supported && info.n === 2) {
          const direction = unit(d);
          for (const [endpoint, sign] of [
            [a, -1],
            [b, 1],
          ]) {
            const outward = mul(direction, sign),
              q = add(endpoint, mul(outward, size * 4));
            out +=
              line(sub(q, mul(outward, size * 1.35)), q, 'stroke-width="1"') +
              arrow(q, outward, size, !!info.m);
          }
        }
        if (info.supported && info.n === 4) {
          const direction = unit(d),
            angle = (Math.atan2(direction[1], direction[0]) * 180) / Math.PI;
          for (const [endpoint, sign] of [
            [a, -1],
            [b, 1],
          ]) {
            const outward = mul(direction, sign),
              q = add(endpoint, mul(outward, size * 4));
            // Only the outside annotation moves along the same axis line.
            // Any actual rotoinversion centre below remains at project(g.point).
            out += line(
              sub(q, mul(outward, size * 1.1)),
              q,
              'stroke-width="1"',
            );
            out +=
              '<g data-symbol-mark="axis" transform="translate(' +
              pt(q) +
              ") rotate(" +
              num(angle) +
              ") scale(" +
              size +
              ')">' +
              parallelFourGlyph(info) +
              "</g>";
          }
          if (info.roto)
            out +=
              '<g data-symbol-mark="axis" transform="translate(' +
              pt(p) +
              ") rotate(" +
              num(angle) +
              ") scale(" +
              size * 0.75 +
              ')">' +
              parallelFourGlyph(info) +
              "</g>";
        }
        if (!info.supported)
          out += labelAt(mul(add(a, b), 0.5), info.symbol + " · 几何", options);
      }
    } else {
      const polygonPoints = (g.polygon || []).map(project);
      if (!polygonPoints.length) return "";
      if (info.orientation === "normal") {
        const [a, b] = extent(polygonPoints),
          B = options.basis || I,
          v = info.glide,
          view = unit(mv(B, options.viewDirection || [0, 0, 1]));
        const projected = sub(project(add(g.point, v)), p),
          normal = Math.abs(dot(mv(B, v), view));
        let pattern = "";
        if (info.symbol === "e") pattern = "8 3 1 3 1 3";
        else if (info.symbol === "d" || (normal > EPS && len(projected) > EPS))
          pattern = "8 3 1 3";
        else if (info.symbol !== "m")
          pattern = len(projected) < EPS ? "1 3" : "8 4";
        out = line(
          a,
          b,
          pattern
            ? 'stroke-dasharray="' + pattern + '" stroke-linecap="round"'
            : "",
        );
        if (info.symbol === "d") {
          const sign = dot(mv(B, v), view) >= 0 ? 1 : -1;
          out += arrow(mul(add(a, b), 0.5), mul(projected, sign), size * 0.75);
        }
      } else if (info.orientation === "parallel" && info.supported) {
        // A corner in the upper-left of this plane's projected polygon, following
        // §1.4.2. Distinct planes keep their own explicit height labels.
        const cornerOffset = options.cornerOffset || [0, 0];
        const x =
            Math.min(...polygonPoints.map((p) => p[0])) - 12 + cornerOffset[0],
          y =
            Math.min(...polygonPoints.map((p) => p[1])) - 12 + cornerOffset[1];
        const c = [x, y],
          right = [x + 18, y],
          down = [x, y + 18];
        out = line(down, c) + line(c, right);
        if (info.symbol !== "m") {
          const v = sub(project(add(g.point, info.glide)), p),
            d = unit(v);
          if (info.symbol === "e")
            out += arrow(right, [1, 0], 5) + arrow(down, [0, 1], 5);
          else if (info.symbol === "d") {
            // A d label alone does not determine its partner's diagonal.
            // Distinct heights can have (1/4,1/4,0) versus (1/4,-1/4,0),
            // as in #70 and #227. Draw only this measured vector unless an
            // actual paired plane's glide is explicitly supplied.
            const q = add(c, mul(d, 17));
            out += line(c, q) + arrow(q, d, 5);
            if (options.pairedGlide) {
              const c2 = add(c, [5, 5]);
              const pairedDirection = unit(
                sub(project(add(g.point, options.pairedGlide)), p),
              );
              const q2 = add(c2, mul(pairedDirection, 17));
              out +=
                line(add(c2, [0, 18]), c2) +
                line(c2, add(c2, [18, 0])) +
                line(c2, q2) +
                arrow(q2, pairedDirection, 5);
            }
          } else if (info.symbol === "n")
            out +=
              line(c, add(c, mul(d, 17))) + arrow(add(c, mul(d, 17)), d, 5);
          else {
            const q = add(c, mul(d, 18));
            out += line(c, q) + arrow(q, d, 5);
          }
        }
        const cornerScale = size / 7;
        // Scale this external annotation about its own anchor. The plane's
        // coordinates and the requested cornerOffset remain unchanged.
        out =
          '<g data-symbol-mark="plane-corner" transform="translate(' +
          pt(c) +
          ") scale(" +
          num(cornerScale) +
          ") translate(" +
          pt(mul(c, -1)) +
          ')">' +
          out +
          "</g>";
        out += labelAt(
          [x + 18 * cornerScale, y + 10 * cornerScale],
          info.symbol,
          options,
        );
      } else {
        out =
          '<polygon points="' +
          polygonPoints.map(pt).join(" ") +
          '" fill="currentColor" fill-opacity=".035" stroke="currentColor" stroke-dasharray="3 4" stroke-width="1"/>' +
          labelAt(p, info.symbol + " · 几何", options);
      }
    }
    if (
      options.heightLabels &&
      (g.type === "point" ||
        info.orientation === "parallel" ||
        g.kind === "rotoinversion")
    ) {
      const B = options.basis || I,
        view = mv(B, options.viewDirection || [0, 0, 1]);
      const axis = (options.viewDirection || [0, 0, 1]).findIndex(
        (v) => Math.abs(v) > EPS,
      );
      const h = options.height ? options.height(g.point) : g.point[axis];
      const text =
        typeof h === "number" && root.CrystalMath
          ? root.CrystalMath.fraction(h)
          : String(h);
      out += labelAt(p, "h=" + text, options);
    }
    const periodicShift =
      g.type === "axis" && info.orientation === "inclined"
        ? projectionAnchor(g, options).shift
        : [0, 0, 0];
    return (
      '<g data-periodic-shift="' +
      periodicShift.join(",") +
      '" color="' +
      esc(color) +
      '" fill="currentColor" data-crystal-symbol="' +
      esc(info.symbol) +
      '" data-standard-glyph="' +
      info.supported +
      '"><title>' +
      esc(info.symbol + (info.reason ? " — " + info.reason : "")) +
      "</title>" +
      out +
      "</g>"
    );
  }

  function projectionAnchor(g, options = {}) {
    const B = options.basis || I,
      viewFraction = options.viewDirection || [0, 0, 1],
      view = mv(B, viewFraction);
    let point = g.point.slice();
    if (g.type === "axis" && g.kind !== "rotoinversion") {
      const axis = mv(B, g.direction),
        denominator = dot(axis, view);
      if (Math.abs(denominator) > EPS)
        point = sub(
          point,
          mul(g.direction, dot(mv(B, point), view) / denominator),
        );
    }
    const shift = [0, 0, 0];
    if (options.canonicalProjection !== false && cubicView(options)) {
      const depth = viewFraction.findIndex((v) => Math.abs(v) > EPS);
      for (let i = 0; i < 3; i++)
        if (i !== depth && (point[i] < -EPS || point[i] > 1 + EPS)) {
          shift[i] = -Math.floor(point[i] + EPS);
          point[i] += shift[i];
        }
    }
    return { point, shift };
  }
  function primary(element) {
    return element.primary || element.representatives?.[0] || element;
  }
  function onAxis(point, g) {
    return len(cross(sub(point, g.point), g.direction)) < EPS;
  }
  function sameAxis(a, b) {
    return (
      a.type === "axis" &&
      b.type === "axis" &&
      len(cross(a.direction, b.direction)) < EPS &&
      onAxis(b.point, a)
    );
  }
  function elementInfo(element, options = {}) {
    const g = primary(element),
      info = describe(g, (p) => [p[0], p[1]], options);
    if (g.type !== "axis") return info;
    const all = options.elements || [],
      siblings = all.map(primary).filter((x) => sameAxis(g, x));
    const rotos = siblings
      .filter((x) => x.kind === "rotoinversion")
      .sort((a, b) => b.rotationOrder - a.rotationOrder);
    // -4 contains a proper2 subelement; -6 contains a proper3 subelement. Keep
    // those in the inventory, but the plate uses the containing -n glyph.
    if (
      g.kind !== "rotoinversion" &&
      rotos.some((x) => x.rotationOrder > g.order)
    ) {
      return {
        ...info,
        suppressed: true,
        containedBy: "−" + rotos[0].rotationOrder,
      };
    }
    if (g.kind === "rotoinversion") {
      const superior = siblings.find(
        (x) => x.kind !== "rotoinversion" && x.order >= g.rotationOrder,
      );
      if (superior)
        return {
          ...info,
          suppressed: true,
          containedBy: String(superior.order) + "/m",
        };
    }
    // The white centre of an axis normal to the page is allowed only if an
    // actual -I operation has an inversion centre on this very line.
    const centers = all
      .map(primary)
      .filter(
        (x) =>
          x.type === "point" && x.kind === "inversion" && onAxis(x.point, g),
      );
    const canCombine =
      info.orientation === "normal" &&
      !info.roto &&
      centers.length &&
      (info.n === 2 ||
        (info.n === 4 && [0, 2].includes(info.m)) ||
        (info.n === 6 && [0, 3].includes(info.m)));
    return canCombine
      ? {
          ...info,
          symbol: info.symbol + "/m",
          centrosymmetric: true,
          inversionCenters: centers.map((x) => x.point),
        }
      : info;
  }
  function elementSVG(element, project, options = {}) {
    return svg(primary(element), project, { ...options, element });
  }
  function glyph(symbol, options = {}) {
    symbol = String(symbol).replace(/-/g, "−");
    if (symbol === "1") return "";
    if (symbol === "−1")
      return '<circle r=".28" fill="var(--symbol-paper,#fff)" stroke="currentColor" stroke-width=".12"/>';
    const match = symbol.match(/^(−?)([2346])(?:_([1-5]))?(\/m)?$/);
    if (match)
      return axisGlyph({
        n: +match[2],
        m: +(match[3] || 0),
        roto: !!match[1],
        centrosymmetric: !!match[4],
      });
    return "";
  }
  function planePattern(g, options) {
    const info = planeInfo(g, options),
      B = options.basis || I,
      view = unit(mv(B, options.viewDirection || [0, 0, 1])),
      v = mv(B, info.glide);
    const normal = Math.abs(dot(v, view)),
      parallel = len(sub(v, mul(view, dot(v, view))));
    return {
      info,
      pattern:
        info.symbol === "m"
          ? ""
          : info.symbol === "e"
            ? "7 2 1 2 1 2"
            : info.symbol === "d" || (normal > EPS && parallel > EPS)
              ? "7 2 1 2"
              : normal > EPS
                ? "1 2"
                : "6 3",
    };
  }
  // Local circular inserts are literal orthographic projections of a sphere
  // about a chosen special point, as in ITA §1.4.3. They are separate from the
  // global cell diagram and never relocate planes or axes to convenient pixels.
  function inset(center, elements, project, options = {}) {
    const B = options.basis || I,
      radius = options.radius || 52,
      glyphScale =
        Number.isFinite(options.glyphScale) && options.glyphScale > 0
          ? options.glyphScale
          : 1,
      color = options.color || "currentColor",
      screen = options.screenCenter || project(center);
    const realView = unit(mv(B, options.viewDirection || [0, 0, 1])),
      anchor = project(center);
    // Recover the orthogonal screen directions from the caller's projection.
    const Binv = root.CrystalMath?.inverse3(B);
    if (!Binv) return "";
    const projected = (v) => {
      const q = project(add(center, mv(Binv, v)));
      return sub(q, anchor);
    };
    let x = I.map((v) => projected(v)[0]),
      y = I.map((v) => projected(v)[1]);
    x = unit(x);
    y = unit(y);
    const onSphere = (v) =>
      add(screen, [dot(v, x) * radius, dot(v, y) * radius]);
    let out =
      '<circle cx="' +
      num(screen[0]) +
      '" cy="' +
      num(screen[1]) +
      '" r="' +
      radius +
      '" fill="var(--symbol-paper,#fff)" stroke="currentColor" stroke-width=".8"/>';
    const unique = new Map(),
      local = [];
    for (const e of elements) {
      const g = primary(e);
      if (
        (g.type === "plane" &&
          Math.abs(dot(g.normal, sub(center, g.point))) < EPS) ||
        (g.type === "axis" &&
          onAxis(center, g) &&
          (g.kind !== "rotoinversion" || len(sub(center, g.point)) < EPS)) ||
        (g.type === "point" && len(sub(center, g.point)) < EPS)
      ) {
        const key =
          g.type +
          "|" +
          (g.type === "plane"
            ? g.normal.join(",")
            : g.type === "axis"
              ? g.direction.join(",") + "|" + g.kind
              : g.point.join(","));
        if (!unique.has(key)) {
          unique.set(key, true);
          local.push(e);
        }
      }
    }
    const drawnPlanes = new Set();
    for (const e of local) {
      const g = primary(e);
      if (g.type !== "plane") continue;
      const info = planePattern(g, options),
        normal = unit(mv(root.CrystalMath.transpose(Binv), g.normal));
      const nx = dot(normal, x),
        ny = dot(normal, y),
        projectionKey =
          [nx * nx, ny * ny, nx * ny].map(num).join(",") + "|" + info.pattern;
      if (drawnPlanes.has(projectionKey)) continue;
      drawnPlanes.add(projectionKey);
      const helper = Math.abs(normal[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0],
        u = unit(cross(normal, helper)),
        v = unit(cross(normal, u));
      const curve = Array.from({ length: 97 }, (_, i) =>
        onSphere(
          add(
            mul(u, Math.cos((i * Math.PI) / 48)),
            mul(v, Math.sin((i * Math.PI) / 48)),
          ),
        ),
      );
      out +=
        '<path d="M' +
        curve.map(pt).join(" L") +
        '" fill="none" stroke="currentColor" stroke-width="1"' +
        (info.pattern ? ' stroke-dasharray="' + info.pattern + '"' : "") +
        "/>";
      if (info.info.symbol === "d") {
        // Direction arrows: use the in-plane component whose projection-normal
        // component is positive, as specified in ITA §1.4.1/§1.4.3.
        let glide = mv(B, info.info.glide);
        if (dot(glide, realView) < 0) glide = mul(glide, -1);
        const screenGlide = [dot(glide, x), dot(glide, y)];
        for (const i of [24, 72])
          out += arrow(
            curve[i],
            screenGlide,
            Math.max(3, radius * 0.09) * glyphScale,
          );
      }
    }
    for (const e of local) {
      const g = primary(e);
      if (g.type !== "axis") continue;
      const info = elementInfo(e, { ...options, elements: local });
      if (info.suppressed) continue;
      let d = unit(mv(B, g.direction));
      if (dot(d, realView) < 0) d = mul(d, -1);
      const p = onSphere(d),
        screenD = [dot(d, x), dot(d, y)],
        angle = (Math.atan2(screenD[1], screenD[0]) * 180) / Math.PI;
      if (info.orientation === "parallel" && info.n === 2) {
        for (const sign of [-1, 1]) {
          const q = onSphere(mul(d, sign)),
            direction = mul(screenD, sign);
          out +=
            line(
              sub(q, mul(direction, 8 * glyphScale)),
              q,
              'stroke-width=".8"',
            ) +
            arrow(
              q,
              direction,
              Math.max(4, radius * 0.07) * glyphScale,
              !!info.m,
            );
        }
        continue;
      }
      const mark =
        info.orientation === "inclined"
          ? inclinedGlyph(info)
          : info.orientation === "parallel" && info.n === 4
            ? parallelFourGlyph(info)
            : axisGlyph(info);
      out +=
        '<g transform="translate(' +
        pt(p) +
        ") rotate(" +
        (info.orientation === "normal" ? 0 : num(angle)) +
        ") scale(" +
        num(Math.max(4, radius * 0.12) * glyphScale) +
        ')" fill="currentColor">' +
        mark +
        "</g>";
    }
    if (local.some((e) => primary(e).type === "point"))
      out +=
        '<circle cx="' +
        num(screen[0]) +
        '" cy="' +
        num(screen[1]) +
        '" r="' +
        num(2.1 * glyphScale) +
        '" fill="var(--symbol-paper,#fff)" stroke="currentColor" stroke-width="1"/>';
    return (
      '<g color="' +
      esc(color) +
      '" data-crystal-inset="orthographic" data-inset-center="' +
      center.map(num).join(",") +
      '"><title>' +
      esc(
        "局部正交投影 · " +
          center.map((x) => root.CrystalMath.fraction(x)).join(", "),
      ) +
      "</title>" +
      out +
      "</g>"
    );
  }
  function legend(options = {}) {
    const color = options.color || "#172d26",
      entries = [],
      reference = "ITA §1.4 / ITA6 §2.1.2";
    function entry(id, label, category, fragment) {
      entries.push({
        id,
        label,
        category,
        source: reference,
        svg:
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 60" role="img" aria-label="' +
          esc(label) +
          '"><g color="' +
          esc(color) +
          '" fill="currentColor" stroke-linejoin="round">' +
          fragment +
          "</g></svg>",
      });
    }
    for (const n of [2, 3, 4, 6])
      for (let m = 0; m < n; m++) {
        const symbol = String(n) + (m ? "_" + m : "");
        entry(
          symbol,
          symbol,
          m ? "screw" : "rotation",
          '<g transform="translate(40 30) scale(13)">' + glyph(symbol) + "</g>",
        );
      }
    for (const symbol of ["−1", "−3", "−4", "−6"])
      entry(
        symbol,
        symbol,
        symbol === "−1" ? "inversion" : "rotoinversion",
        '<g transform="translate(40 30) scale(13)">' + glyph(symbol) + "</g>",
      );
    for (const symbol of ["2/m", "2_1/m", "4/m", "4_2/m", "6/m", "6_3/m"])
      entry(
        symbol,
        symbol,
        "composite",
        '<g transform="translate(40 30) scale(13)">' + glyph(symbol) + "</g>",
      );
    for (const [symbol, pattern, label] of [
      ["m", "", "m"],
      ["axial-parallel", "8 4", "a / b / c · ∥"],
      ["axial-normal", "1 3", "a / b / c · ⊥"],
      ["n", "8 3 1 3", "n"],
      ["e", "8 3 1 3 1 3", "e"],
      ["d", "8 3 1 3", "d"],
    ]) {
      const style = pattern
        ? 'stroke-dasharray="' + pattern + '" stroke-linecap="round"'
        : "";
      let fragment = line([12, 30], [68, 30], style);
      if (symbol === "d")
        fragment =
          line([12, 24], [68, 24], style) +
          line([12, 38], [68, 38], style) +
          arrow([43, 24], [-1, 0], 6) +
          arrow([43, 38], [1, 0], 6);
      entry(symbol, label, symbol === "m" ? "mirror" : "glide", fragment);
    }

    // The same symbol changes with its orientation to the projection plane.
    for (const symbol of ["2", "2_1", "4", "4_1", "4_2", "4_3", "−4"]) {
      const match = symbol.match(/^(−?)([24])(?:_([1-3]))?$/),
        info = { n: +match[2], m: +(match[3] || 0), roto: !!match[1] };
      let fragment = "";
      if (info.n === 2)
        fragment =
          line([14, 30], [27, 30], 'stroke-width="1"') +
          line([53, 30], [66, 30], 'stroke-width="1"') +
          arrow([14, 30], [-1, 0], 8, !!info.m) +
          arrow([66, 30], [1, 0], 8, !!info.m);
      else
        fragment =
          line([20, 30], [29, 30], 'stroke-width="1"') +
          line([51, 30], [60, 30], 'stroke-width="1"') +
          '<g transform="translate(14 30) scale(11)">' +
          parallelFourGlyph(info) +
          '</g><g transform="translate(66 30) scale(11)">' +
          parallelFourGlyph(info) +
          "</g>";
      entry(
        symbol + "-parallel",
        symbol + " · ∥",
        info.roto ? "rotoinversion" : info.m ? "screw" : "rotation",
        fragment,
      );
    }
    for (const symbol of ["2", "2_1", "3", "3_1", "3_2", "−3"]) {
      const match = symbol.match(/^(−?)([23])(?:_([12]))?$/),
        info = { n: +match[2], m: +(match[3] || 0), roto: !!match[1] };
      const fragment =
        '<g transform="translate(40 30) rotate(-35)">' +
        line([-17, 0], [20, 0], 'stroke-width="1"') +
        '<circle cx="-17" cy="0" r="' +
        (info.roto ? 3 : 1.8) +
        '" stroke="currentColor" fill="' +
        (info.roto ? "var(--symbol-paper,#fff)" : "currentColor") +
        '"/><g transform="scale(12)">' +
        inclinedGlyph(info) +
        "</g></g>";
      entry(
        symbol + "-inclined",
        symbol + " · 斜",
        info.roto ? "rotoinversion" : info.m ? "screw" : "rotation",
        fragment,
      );
    }
    for (const symbol of ["m", "a", "b", "n", "e", "d"]) {
      const c = [30, 18],
        right = [56, 18],
        down = [30, 45];
      let fragment = line(down, c) + line(c, right);
      if (symbol === "a" || symbol === "e") fragment += arrow(down, [0, 1], 6);
      if (symbol === "b" || symbol === "e") fragment += arrow(right, [1, 0], 6);
      if (symbol === "n")
        fragment += line(c, [48, 36]) + arrow([48, 36], [1, 1], 6);
      if (symbol === "d")
        fragment +=
          line([35, 50], [35, 23]) +
          line([35, 23], [61, 23]) +
          line(c, [18, 30]) +
          arrow([18, 30], [-1, 1], 6) +
          line([35, 23], [52, 40]) +
          arrow([52, 40], [1, 1], 6);
      entry(
        symbol + "-parallel-plane",
        symbol + " · 面∥",
        symbol === "m" ? "mirror" : "glide",
        fragment,
      );
    }
    return entries;
  }
  root.CrystalSymbols = {
    svg,
    describe,
    axisGlyph,
    axialPeriod,
    elementInfo,
    elementSVG,
    glyph,
    legend,
    inset,
    projectionAnchor,
    reference: "https://onlinelibrary.wiley.com/iucr/itc/Ab/ch1o4v0001/",
  };
})(window);
