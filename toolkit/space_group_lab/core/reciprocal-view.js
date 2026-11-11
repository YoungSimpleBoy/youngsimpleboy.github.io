/* Geometry-first reciprocal-space SVG views. B contains direct-cell columns;
 * B* = B^-T (crystallographic convention, no 2pi). All positions are calculated.
 * Caller owns controls, accessible SVG labels, camera drag and selection. */
(function (root) {
  "use strict";
  const M = root.CrystalMath;
  if (!M) throw new Error("CrystalMath must precede reciprocal-view.js");
  const C = {
    ink: "#2d4139",
    muted: "#81938a",
    grid: "#d9e2da",
    teal: "#387e70",
    mint: "#e5f0e8",
    coral: "#bf7854",
    amber: "#bf9d55",
    paper: "#fffefb",
  };
  const {
    add,
    sub,
    scale,
    dot,
    cross,
    norm,
    unit,
    matVec,
    transpose,
    inverse3,
  } = M;
  const esc = (value) =>
    String(value).replace(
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
  const num = (x) => (Number.isFinite(x) ? Number(x.toFixed(4)) : 0);
  const xy = (p) => p.slice(0, 2).map(num).join(",");
  const key = (h) => h.map((x) => Math.round(x)).join(",");
  const equal = (a, b) => key(a) === key(b);
  const fmt = (x) =>
    Math.abs(x) < 1e-8 ? "0" : Number(x.toPrecision(4)).toString();
  const reciprocal = (B) => transpose(inverse3(B));
  const columns = (B) => transpose(B);
  const text = (p, t, attrs = "") =>
    `<text pointer-events="none" x="${num(p[0])}" y="${num(p[1])}" fill="${C.muted}" font-family="Georgia,serif" ${attrs.includes("font-size") ? "" : 'font-size="13"'} ${attrs}>${esc(t)}</text>`;
  const path = (points, attrs = "") =>
    `<path pointer-events="none" d="M${points.map(xy).join("L")}" fill="none" stroke="${C.grid}" stroke-width="1" ${attrs}/>`;
  function arrow(a, b, color = C.teal, width = 1.6, attrs = "") {
    const d = unit(sub(b.slice(0, 2), a.slice(0, 2))),
      p = [-d[1], d[0]],
      back = sub(b.slice(0, 2), scale(d, 7));
    if (norm(sub(a, b)) < 1e-8) return "";
    return `<g pointer-events="none" ${attrs}>${path([a, b], `style="stroke:${color};stroke-width:${width}"`)}<path d="M${xy(b)}L${xy(add(back, scale(p, 2.8)))}L${xy(sub(back, scale(p, 2.8)))}Z" fill="${color}"/></g>`;
  }
  function camera({ yaw = -0.62, pitch = 0.46 } = {}) {
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch);
    return (p) => {
      const x = cy * p[0] - sy * p[1],
        y = sy * p[0] + cy * p[1];
      return [x, -cp * p[2] - sp * y, cp * y - sp * p[2]];
    };
  }
  function fit(worldPoints, options = {}, bounds = [65, 48, 470, 310]) {
    const rotate = camera(options),
      rotated = worldPoints.map(rotate),
      xs = rotated.map((p) => p[0]),
      ys = rotated.map((p) => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const zoom = Math.min(
      bounds[2] / Math.max(maxX - minX, 1e-6),
      bounds[3] / Math.max(maxY - minY, 1e-6),
    );
    const ox = bounds[0] + bounds[2] / 2 - ((maxX + minX) * zoom) / 2,
      oy = bounds[1] + bounds[3] / 2 - ((maxY + minY) * zoom) / 2;
    return {
      project: (p) => {
        const q = rotate(p);
        return [ox + q[0] * zoom, oy + q[1] * zoom, q[2]];
      },
      rotate,
      zoom,
    };
  }
  function labels() {
    const used = [];
    return (p, t, color = C.muted) => {
      const w = Math.max(15, t.length * 7.3),
        h = 16;
      const options = [
        [10, -10],
        [10, 19],
        [-w - 10, -10],
        [-w - 10, 19],
        [-w / 2, -22],
        [-w / 2, 29],
      ];
      const boxes = options.map(([x, y]) => [p[0] + x, p[1] + y - 12, w, h]);
      const b = boxes.find(
        (b) =>
          b[0] > 7 &&
          b[0] + w < 593 &&
          b[1] > 7 &&
          b[1] + h < 381 &&
          !used.some(
            (q) =>
              b[0] < q[0] + q[2] + 3 &&
              b[0] + w > q[0] - 3 &&
              b[1] < q[1] + q[3] + 3 &&
              b[1] + h > q[1] - 3,
          ),
      );
      if (!b) return "";
      used.push(b);
      return text(
        [b[0], b[1] + 12],
        t,
        `style="fill:${color};paint-order:stroke;stroke:${C.paper};stroke-width:3px"`,
      );
    };
  }
  function pointMark(
    point,
    p,
    {
      hkl = [1, 0, 0],
      orbit = [],
      showAbsent = true,
      depth = 1,
      scaleFactor = 1,
    } = {},
  ) {
    const selected = equal(point.hkl, hkl),
      origin = point.hkl.every((v) => v === 0),
      onStar = orbit.some((h) => equal(h, point.hkl));
    if (point.absent && !showAbsent && !selected) return "";
    const latticeExcluded = point.latticeAllowed === false;
    const intensity =
      point.factor?.normalizedIntensity ??
      point.normalizedIntensity ??
      point.intensity;
    const r =
      (selected
        ? 6.4
        : origin
          ? 3.3
          : typeof intensity === "number"
            ? 2.5 + 3.5 * Math.sqrt(Math.max(0, Math.min(1, intensity)))
            : 3.6) * scaleFactor;
    const color = selected
      ? C.coral
      : latticeExcluded
        ? "#a5b0a8"
        : point.absent
          ? C.coral
          : C.teal;
    const modelZero =
      !point.absent && typeof intensity === "number" && intensity < 1e-10;
    const status = latticeExcluded
      ? "格心条件排除的整数索引"
      : point.absent
        ? "系统消光"
        : modelZero
          ? "模型振幅为零（非系统消光）"
          : "对称性允许";
    let out = `<g class="reciprocal-node" data-hkl="${key(point.hkl)}" data-lattice-node="${!latticeExcluded}" data-absent="${!!point.absent}" role="button" tabindex="0" aria-label="${esc(point.hkl.join(" ") + " · " + status)}" opacity="${selected ? 1 : depth}"><title>(${point.hkl.join(" ")}) · ${status}${Number.isFinite(point.d) ? " · d = " + fmt(point.d) : ""}</title>`;
    if (onStar && !selected)
      out += `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="${num(r + 3.6)}" fill="none" stroke="${C.amber}" stroke-width="1.2"/>`;
    if (latticeExcluded)
      out += `<path d="M${num(p[0] - 2.3)},${num(p[1] - 2.3)}l4.6,4.6m-4.6,0l4.6,-4.6" fill="none" stroke="${color}" stroke-width="1"/>`;
    else
      out += `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="${num(r)}" fill="${point.absent || origin || modelZero ? C.paper : color}" stroke="${color}" stroke-width="${selected ? 1.8 : 1.1}"/>`;
    if (point.absent && !latticeExcluded)
      out += path(
        [
          [p[0] - r * 0.7, p[1] + r * 0.7],
          [p[0] + r * 0.7, p[1] - r * 0.7],
        ],
        `style="stroke:${color};stroke-width:.8"`,
      );
    if (selected)
      out += `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="${num(r + 4)}" fill="none" stroke="${C.coral}" stroke-width=".7"/>`;
    return (
      out +
      `<circle cx="${num(p[0])}" cy="${num(p[1])}" r="${Math.max(8, r + 2)}" fill="transparent" stroke="none"/></g>`
    );
  }
  function direct(options = {}) {
    const B = options.basis || M.I,
      h = options.hkl || [1, 0, 0],
      Bs = reciprocal(B),
      g = matVec(Bs, h),
      center = matVec(B, [0.5, 0.5, 0.5]);
    const cell = M.corners.map((p) => matVec(B, p)),
      cs = columns(B),
      length = Math.max(...cs.map(norm));
    const endpoint = add(center, scale(unit(g), length * 0.75)),
      frame = fit(
        cell.concat([endpoint, ...cs.map((v) => scale(v, 1.2))]),
        options,
      ),
      project = frame.project,
      label = labels();
    let out = '<g data-reciprocal-view="direct">';
    const ranges = M.corners.map((p) => dot(h, p)),
      low = Math.ceil(Math.min(...ranges) - 1e-8),
      high = Math.floor(Math.max(...ranges) + 1e-8),
      n2 = dot(h, h),
      planes = [];
    if (n2 > 0)
      for (let n = low; n <= high; n++) {
        const poly = M.planeInCell(scale(h, n / n2), h);
        if (poly.length)
          planes.push({
            n,
            poly,
            depth:
              poly
                .map((p) => project(matVec(B, p))[2])
                .reduce((a, b) => a + b, 0) / poly.length,
          });
      }
    planes.sort((a, b) => a.depth - b.depth);
    for (const plane of planes)
      out += `<polygon data-miller-plane="${plane.n}" points="${plane.poly.map((p) => xy(project(matVec(B, p)))).join(" ")}" fill="${C.amber}" fill-opacity=".13" stroke="${C.amber}" stroke-opacity=".52" stroke-width="1"><title>(${h.join(" ")}) · h·x = ${plane.n}</title></polygon>`;
    for (const [a, b] of M.edges)
      out += path(
        [project(cell[a]), project(cell[b])],
        `style="stroke:#8b9c90;stroke-width:1.15"`,
      );
    const origin = project([0, 0, 0]);
    cs.forEach((v, i) => {
      const p = project(scale(v, 1.15));
      out += arrow(origin, p, "#7e988a", 1.2) + label(p, "abc"[i]);
    });
    if (n2 > 0)
      out +=
        arrow(project(center), project(endpoint), C.coral, 2) +
        label(project(endpoint), "g ⟂ (hkl)", C.coral);
    out += `<circle cx="${num(origin[0])}" cy="${num(origin[1])}" r="3" fill="${C.teal}"/>`;
    out += text(
      [300, 402],
      n2 ? `(${h.join(" ")})   ·   d = ${fmt(1 / norm(g))}` : "000 · 原点",
      'text-anchor="middle" font-size="14"',
    );
    return out + "</g>";
  }
  function cloud(options = {}) {
    const B = options.basis || M.I,
      Bs = reciprocal(B),
      points = options.points || [],
      h = options.hkl || [1, 0, 0],
      cs = columns(Bs),
      range =
        options.range ||
        Math.max(1, ...points.flatMap((p) => p.hkl.map(Math.abs)));
    const framePoints = M.corners.map((p) =>
        matVec(
          Bs,
          p.map((x) => (2 * x - 1) * range),
        ),
      ),
      frame = fit(framePoints, options),
      project = frame.project,
      label = labels();
    const sorted = points
        .map((p) => ({ p, q: project(matVec(Bs, p.hkl)) }))
        .sort((a, b) => a.q[2] - b.q[2]),
      zs = sorted.map((r) => r.q[2]),
      minZ = Math.min(...zs, 0),
      maxZ = Math.max(...zs, 1);
    let out = '<g data-reciprocal-view="cloud">',
      axisLabels = "";
    cs.forEach((v, i) => {
      const start = project(scale(v, -range)),
        end = project(scale(v, range + 0.35));
      out +=
        path([start, end], `style="stroke:#c6d3c8;stroke-dasharray:3 5"`) +
        arrow(project([0, 0, 0]), end, "#9aafa1", 1);
      axisLabels += label(end, "abc"[i] + "*");
    });
    for (const { p, q } of sorted)
      out += pointMark(p, q, {
        ...options,
        depth: 0.33 + (0.67 * (q[2] - minZ)) / (maxZ - minZ || 1),
        scaleFactor: 0.83,
      });
    out +=
      arrow(project([0, 0, 0]), project(matVec(Bs, h)), C.coral, 1.4) +
      axisLabels;
    out += text(
      [300, 402],
      `g = ${h[0]}a* + ${h[1]}b* + ${h[2]}c*`,
      'text-anchor="middle" font-size="14"',
    );
    return out + "</g>";
  }
  function slice(options = {}) {
    const B = options.basis || M.I,
      Bs = reciprocal(B),
      axis = options.axis ?? 2,
      level = options.level ?? 0,
      range = options.range || 4,
      u = (axis + 1) % 3,
      v = (axis + 2) % 3,
      cs = columns(Bs),
      ex = unit(cs[u]),
      normal = unit(cross(cs[u], cs[v])),
      ey = unit(cross(normal, ex));
    const zero = [0, 0, 0];
    zero[axis] = level;
    const raw = (h) => {
      const p = matVec(Bs, sub(h, zero));
      return [dot(p, ex), -dot(p, ey)];
    };
    const corners = [
      [-range, -range],
      [range, -range],
      [range, range],
      [-range, range],
    ].map(([a, b]) => {
      const h = zero.slice();
      h[u] = a;
      h[v] = b;
      return raw(h);
    });
    const xs = corners.map((p) => p[0]),
      ys = corners.map((p) => p[1]),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys),
      zoom = Math.min(450 / (maxX - minX || 1), 285 / (maxY - minY || 1));
    const project = (h) => {
      const p = raw(h);
      return [
        300 + (p[0] - (minX + maxX) / 2) * zoom,
        205 + (p[1] - (minY + maxY) / 2) * zoom,
      ];
    };
    const coordinate = (a, b) => {
      const p = zero.slice();
      p[u] = a;
      p[v] = b;
      return p;
    };
    let out = `<g data-reciprocal-view="slice" data-slice-axis="${axis}" data-slice-level="${level}">`;
    for (let i = -range; i <= range; i++)
      out +=
        path(
          [project(coordinate(i, -range)), project(coordinate(i, range))],
          `stroke-opacity="${i === 0 ? 0.8 : 0.38}"`,
        ) +
        path(
          [project(coordinate(-range, i)), project(coordinate(range, i))],
          `stroke-opacity="${i === 0 ? 0.8 : 0.38}"`,
        );
    const label = labels();
    for (const p of options.points || [])
      if (
        p.hkl[axis] === level &&
        Math.abs(p.hkl[u]) <= range &&
        Math.abs(p.hkl[v]) <= range
      )
        out += pointMark(p, project(p.hkl), options);
    const o = project(zero),
      endX = project(coordinate(range + 0.55, 0)),
      endY = project(coordinate(0, range + 0.55));
    out +=
      arrow(o, endX, "#96ad9e", 1) +
      arrow(o, endY, "#96ad9e", 1) +
      label(endX, "hkl"[u]) +
      label(endY, "hkl"[v]);
    out += text(
      [300, 402],
      `${"hkl"[axis]} = ${level}   ·   (${options.hkl?.join(" ") || "1 0 0"})`,
      'text-anchor="middle" font-size="14"',
    );
    return out + "</g>";
  }
  function phase(options = {}) {
    const f = options.factor || options,
      terms = f.terms || [],
      denominator =
        f.weightSum ||
        terms.reduce((s, t) => s + Math.hypot(t.re, t.im), 0) ||
        1;
    const origin = [300, 204],
      radius = 142,
      project = (p) => [origin[0] + p[0] * radius, origin[1] - p[1] * radius];
    let out = '<g data-reciprocal-view="phase">';
    out +=
      `<circle cx="300" cy="204" r="142" fill="none" stroke="${C.grid}" stroke-dasharray="2 5"/>` +
      path(
        [
          [135, 204],
          [465, 204],
        ],
        'stroke-dasharray="3 5"',
      ) +
      path(
        [
          [300, 40],
          [300, 368],
        ],
        'stroke-dasharray="3 5"',
      );
    out += text([478, 208], "Re") + text([304, 28], "Im");
    let p = [0, 0];
    terms.forEach((t, i) => {
      const q = add(p, [t.re / denominator, t.im / denominator]),
        a = project(p),
        b = project(q);
      const color = i % 2 ? C.coral : C.teal;
      const delta = sub(b, a),
        length = norm(delta),
        direction = unit(delta);
      // Keep exact complex coordinates, including coincident opposite vectors.
      // Distinct arrow positions on their common undirected segment reveal
      // cancellation without moving or bending the contributions.
      const forward =
        delta[0] > 1e-8 || (Math.abs(delta[0]) < 1e-8 && delta[1] > 0);
      const fraction = i % 2 ? 2 / 3 : 1 / 3;
      const tip = add(a, scale(delta, forward ? fraction : 1 - fraction));
      const back = sub(tip, scale(direction, Math.min(5, length * 0.18))),
        side = [-direction[1], direction[0]];
      const head =
        length > 12
          ? `<path data-phase-direction="${i}" d="M${xy(tip)}L${xy(add(back, scale(side, 2.4)))}L${xy(sub(back, scale(side, 2.4)))}Z" fill="${color}"/>`
          : "";
      out += `<g data-phase-term="${i}"><title>${i + 1} · φ / 2π = ${fmt(t.phase ?? Math.atan2(t.im, t.re) / (2 * Math.PI))}</title>${path([a, b], `style="stroke:${color};stroke-opacity:.7;stroke-width:1.35"`)}${head}<circle cx="${num(b[0])}" cy="${num(b[1])}" r="${terms.length > 48 ? 1.4 : 2.2}" fill="${color}"/></g>`;
      p = q;
    });
    out +=
      arrow(origin, project(p), C.coral, 2.4) +
      `<circle cx="300" cy="204" r="3" fill="${C.coral}"/>`;
    out += text(
      [300, 402],
      `F / Σ|f| = ${fmt(p[0])} ${p[1] < 0 ? "−" : "+"} ${fmt(Math.abs(p[1]))}i`,
      'text-anchor="middle" font-size="14"',
    );
    return out + "</g>";
  }
  function ewald(options = {}) {
    const B = options.basis || M.I,
      Bs = reciprocal(B),
      wavelength = options.wavelength || 1,
      beam = unit(options.incident || options.beam || [1, 0, 0]),
      radius = 1 / wavelength,
      kIn = scale(beam, radius),
      center = scale(kIn, -1),
      h = options.hkl || [1, 0, 0],
      g = matVec(Bs, h),
      tolerance = options.tolerance ?? radius * 0.025;
    const rotate = camera(options),
      qCenter = rotate(center),
      qG = rotate(g);
    const minX = Math.min(qCenter[0] - radius, 0, qG[0]),
      maxX = Math.max(qCenter[0] + radius, 0, qG[0]),
      minY = Math.min(qCenter[1] - radius, 0, qG[1]),
      maxY = Math.max(qCenter[1] + radius, 0, qG[1]),
      zoom = Math.min(445 / (maxX - minX || 1), 290 / (maxY - minY || 1));
    const project = (p) => {
      const q = rotate(p);
      return [
        300 + (q[0] - (maxX + minX) / 2) * zoom,
        205 + (q[1] - (maxY + minY) / 2) * zoom,
        q[2],
      ];
    };
    const sc = project(center),
      o = project([0, 0, 0]),
      selected = project(g),
      error = norm(add(kIn, g)) - radius;
    let out = `<g data-reciprocal-view="ewald" data-ewald-radius="${num(radius)}" data-excitation-error="${num(error)}">`;
    out += `<circle cx="${num(sc[0])}" cy="${num(sc[1])}" r="${num(radius * zoom)}" fill="${C.mint}" fill-opacity=".25" stroke="#a4c0af" stroke-width="1.1"/>`;
    for (let axis = 0; axis < 3; axis++) {
      const curve = Array.from({ length: 97 }, (_, i) => {
        const p = center.slice();
        p[(axis + 1) % 3] += radius * Math.cos((i * Math.PI) / 48);
        p[(axis + 2) % 3] += radius * Math.sin((i * Math.PI) / 48);
        return project(p);
      });
      out += path(
        curve,
        'style="stroke:#b7cabe;stroke-width:.7;stroke-dasharray:3 5"',
      );
    }
    const points = (options.points || [])
      .filter(
        (p) =>
          (p.latticeAllowed !== false || equal(p.hkl, h)) &&
          (norm(matVec(Bs, p.hkl)) <= radius * 2.2 || equal(p.hkl, h)),
      )
      .map((p) => {
        const cart = matVec(Bs, p.hkl);
        return {
          p,
          q: project(cart),
          hit: Math.abs(norm(add(kIn, cart)) - radius) <= tolerance,
        };
      })
      .sort((a, b) => a.q[2] - b.q[2]);
    for (const { p, q, hit } of points) {
      if (q[0] < 22 || q[0] > 578 || q[1] < 30 || q[1] > 374) continue;
      out += `<g data-on-ewald="${hit}" opacity="${hit ? 1 : 0.28}">${pointMark(p, q, { ...options, scaleFactor: hit ? 1 : 0.65, showAbsent: true })}</g>`;
    }
    out += arrow(sc, o, C.teal, 1.9) + arrow(o, selected, C.coral, 2);
    const reflection =
      options.reflection || (options.points || []).find((p) => equal(p.hkl, h));
    const intensity =
      reflection?.factor?.normalizedIntensity ??
      reflection?.normalizedIntensity ??
      reflection?.intensity;
    const diffracted =
      Math.abs(error) <= tolerance &&
      reflection &&
      !reflection.absent &&
      reflection.latticeAllowed !== false &&
      !reflection.modelZero &&
      intensity > 1e-10 &&
      h.some((v) => v !== 0);
    out +=
      `<g data-diffracted-ray="${!!diffracted}">` +
      (diffracted
        ? arrow(sc, selected, C.teal, 1.5)
        : path(
            [sc, selected],
            `style="stroke:${C.muted};stroke-width:1.2;stroke-dasharray:4 4"`,
          )) +
      "</g>";
    out += `<circle cx="${num(sc[0])}" cy="${num(sc[1])}" r="2.5" fill="${C.teal}"/><circle cx="${num(o[0])}" cy="${num(o[1])}" r="3" fill="${C.ink}"/>`;
    const label = labels();
    out += label(o, "O") + label(sc, "−k₀") + label(selected, "g", C.coral);
    out += text(
      [300, 402],
      `|k₀| = 1/λ   ·   Δ = ${fmt(error)}`,
      'text-anchor="middle" font-size="14"',
    );
    return out + "</g>";
  }
  root.ReciprocalView = {
    direct,
    cloud,
    slice,
    phase,
    ewald,
    viewBox: "0 0 600 420",
  };
  if (typeof module !== "undefined" && module.exports)
    module.exports = root.ReciprocalView;
})(typeof window !== "undefined" ? window : globalThis);
