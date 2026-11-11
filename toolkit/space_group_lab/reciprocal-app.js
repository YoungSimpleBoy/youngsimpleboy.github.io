/* International Tables B teaching view, driven by the existing affine closure. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    M = window.CrystalMath;
  const esc = (x) =>
    String(x).replace(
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
  const fmt = (x) =>
    !Number.isFinite(x)
      ? "∞"
      : Math.abs(x) < 1e-8
        ? "0"
        : Number(x.toPrecision(4)).toString();
  const S = {
    view: "dual",
    hkl: [0, 1, 0],
    range: 2,
    axis: 2,
    level: 0,
    yaw: -0.62,
    pitch: 0.42,
    wavelength: 0.8,
    angle: 0,
    beam: [1, 0, 0],
    showAbsent: true,
  };
  let source,
    context,
    points = [],
    record,
    drag = null;
  const math = () => window.CrystalReciprocal;
  function beam() {
    const a = (S.angle * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return [
      c * S.beam[0] - s * S.beam[1],
      s * S.beam[0] + c * S.beam[1],
      S.beam[2],
    ];
  }
  function update(data) {
    source = data;
    if (!data.active) return;
    if (data.operations.truncated) {
      context = null;
      record = null;
      points = [];
      for (const id of [
        "reciprocal-plot",
        "reciprocal-direct",
        "reciprocal-metrics",
        "reciprocal-witnesses",
        "reciprocal-count",
        "reciprocal-equation",
      ])
        $(id).innerHTML = "";
      $("reciprocal-status").textContent = "闭包截断 · 暂不判定消光";
      return;
    }
    const C = math();
    const sites = C.expandSites(
      data.example ? data.example.sites : [{ position: data.seed }],
      data.operations,
    );
    context = C.createContext(data.operations, data.basis, { sites });
    rebuild();
  }
  function rebuild() {
    if (!context) return;
    points = [];
    for (let h = -S.range; h <= S.range; h++)
      for (let k = -S.range; k <= S.range; k++)
        for (let l = -S.range; l <= S.range; l++) {
          const p = context.reflection([h, k, l]);
          points.push({ ...p, intensity: p.factor?.normalizedIntensity ?? 1 });
        }
    render();
  }
  function setHKL(hkl) {
    S.hkl = hkl.map((v) => Math.max(-5, Math.min(5, Math.round(v))));
    ["h", "k", "l"].forEach((x, i) => ($("reciprocal-" + x).value = S.hkl[i]));
    if (S.view === "slice") {
      S.level = S.hkl[S.axis];
      $("reciprocal-level").value = S.level;
    }
    render();
  }
  function render() {
    if (!context || !source?.active) return;
    const C = math(),
      V = window.ReciprocalView;
    record = context.reflection(S.hkl);
    const visible = S.showAbsent ? points : points.filter((p) => !p.absent);
    const drawPoints = visible.some((p) =>
      p.hkl.every((v, i) => v === S.hkl[i]),
    )
      ? visible
      : [
          ...visible,
          { ...record, intensity: record.factor.normalizedIntensity },
        ];
    const opts = {
      basis: source.basis,
      points: drawPoints,
      hkl: S.hkl,
      orbit: record.star,
      yaw: S.yaw,
      pitch: S.pitch,
      range: S.range,
    };
    $("reciprocal-scenes").classList.toggle("dual", S.view === "dual");
    $("reciprocal-direct").innerHTML =
      S.view === "dual"
        ? '<text x="300" y="25" text-anchor="middle" fill="#71867a" font-size="14" font-family="serif" pointer-events="none">实空间 · hx + ky + lz = n</text>' +
          V.direct(opts)
        : "";
    const zero = S.hkl.every((v) => v === 0),
      factor = record.factor;
    let equation = "Aᵀ A* = I　 ·　 g = h a* + k b* + l c*";
    if (S.view === "dual")
      $("reciprocal-plot").innerHTML =
        '<text x="300" y="25" text-anchor="middle" fill="#71867a" font-size="14" font-family="serif" pointer-events="none">倒易空间 · g = B* h</text>' +
        V.cloud(opts);
    if (S.view === "slice") {
      $("reciprocal-plot").innerHTML = V.slice({
        ...opts,
        axis: S.axis,
        level: S.level,
      });
      equation = "Rᵀh = h,　h·t ∉ ℤ　 ⟹　 F(h) = 0";
    }
    if (S.view === "phase") {
      $("reciprocal-plot").innerHTML = V.phase({
        terms: factor.terms,
        factor,
        normalized: true,
        hkl: S.hkl,
      });
      equation = "F(hkl) = Σⱼ fⱼ exp[2πi(hxⱼ + kyⱼ + lzⱼ)]";
    }
    let ew;
    if (S.view === "ewald") {
      const incident = beam();
      ew = C.ewald(S.hkl, source.basis, S.wavelength, incident);
      $("reciprocal-plot").innerHTML = V.ewald({
        ...opts,
        wavelength: S.wavelength,
        beam: incident,
        incident,
        tolerance: 0.035,
      });
      equation = "kout − kin = g　 ·　 |kin| = |kout| = 1/λ";
    }
    $("reciprocal-equation").textContent = equation;
    $("reciprocal-group").innerHTML =
      (source.custom
        ? "⟨gᵢ⟩ · "
        : esc(source.group.hm)
            .replace(/_([0-9])/g, "<sub>$1</sub>")
            .replace(/-([1-6])/g, '<span class="overbar">$1</span>') + " · ") +
      "#" +
      source.group.number;
    $("reciprocal-legend").hidden = S.view === "phase";
    $("reciprocal-slice-controls").hidden = S.view !== "slice";
    $("reciprocal-ewald-controls").hidden = S.view !== "ewald";
    const unit = source.example ? " Å" : " u";
    const metrics = [
      ["h k l", S.hkl.join(" ")],
      ["dₕₖₗ" + (zero ? "" : " /" + unit), zero ? "—" : fmt(record.d)],
      ["|F|² / (Σfⱼ)²", fmt(factor.normalizedIntensity)],
      S.view === "ewald"
        ? ["球面偏差", fmt(ew.error)]
        : ["对称星 · 点数", record.star.length],
    ];
    $("reciprocal-metrics").innerHTML = metrics
      .map(
        ([a, b]) =>
          `<div><small>${esc(a)}</small><strong>${esc(b)}</strong></div>`,
      )
      .join("");
    const status = zero
      ? "000 · 直射束"
      : record.absenceType === "lattice"
        ? "格心条件不满足"
        : record.absent
          ? "系统消光 · 螺旋 / 滑移"
          : factor.normalizedIntensity < 1e-12
            ? "对称性允许 · 当前模型相消"
            : "对称性允许";
    $("reciprocal-status").textContent = status;
    $("reciprocal-status").dataset.absent = String(record.absent);
    const grid = points.filter((p) => p.hkl.some((v) => v !== 0)),
      lattice = grid.filter((p) => p.latticeAllowed),
      allowed = lattice.filter((p) => !p.absent);
    $("reciprocal-count").textContent =
      `${grid.length} 指数点 · ${lattice.length} 倒易格点 · ${allowed.length} 允许`;
    $("reciprocal-witnesses").innerHTML =
      record.witnesses
        .slice(0, 6)
        .map(
          (w) =>
            `<button data-witness="${w.opIndex}" title="${esc(M.xyz(w.operation))}">操作 ${String(w.opIndex + 1).padStart(2, "0")}　h·t = ${esc(w.phaseFraction ?? M.fraction(w.phase))} ∉ ℤ</button>`,
        )
        .join("") ||
      `<span class="tiny muted">${zero ? "F(000) = Σfⱼ" : `固定 h 的 ${record.stabilizerCount ?? C.extinction(S.hkl, source.operations).stabilizerCount} 个操作均满足 h·t ∈ ℤ`}</span>`;
    $("reciprocal-model").textContent =
      (source.example ? source.example.name + " · " : "生成轨道 · ") +
      "等散射点 fⱼ = 1" +
      (source.example ? " · Å" : " · 相对长度 u") +
      (S.view === "ewald" ? " · 球壳仅为显示容差" : "");
    document
      .querySelectorAll("[data-reciprocal-view]")
      .forEach((b) =>
        b.classList.toggle("active", b.dataset.reciprocalView === S.view),
      );
    $("reciprocal-plot").dataset.view = S.view;
    $("reciprocal-plot").dataset.hkl = S.hkl.join(",");
    $("reciprocal-plot").dataset.absent = String(record.absent);
  }
  $("reciprocal-tabs").onclick = (e) => {
    const b = e.target.closest("[data-reciprocal-view]");
    if (b) {
      S.view = b.dataset.reciprocalView;
      render();
    }
  };
  ["h", "k", "l"].forEach(
    (x, i) =>
      ($("reciprocal-" + x).onchange = (e) => {
        const n = Number(e.target.value);
        if (Number.isInteger(n)) {
          const h = S.hkl.slice();
          h[i] = n;
          setHKL(h);
        } else e.target.value = S.hkl[i];
      }),
  );
  $("reciprocal-extent").oninput = (e) => {
    S.range = Number(e.target.value);
    $("reciprocal-extent-value").value = "±" + S.range;
    rebuild();
  };
  $("reciprocal-absent").onchange = (e) => {
    S.showAbsent = e.target.checked;
    render();
  };
  $("reciprocal-slice-axis").onchange = (e) => {
    S.axis = Number(e.target.value);
    S.level = S.hkl[S.axis];
    $("reciprocal-level").value = S.level;
    render();
  };
  $("reciprocal-level").onchange = (e) => {
    const h = S.hkl.slice();
    h[S.axis] = Number(e.target.value);
    setHKL(h);
  };
  $("reciprocal-wavelength").oninput = (e) => {
    S.wavelength = Number(e.target.value);
    $("reciprocal-wavelength-value").value = S.wavelength.toFixed(2);
    render();
  };
  $("reciprocal-angle").oninput = (e) => {
    S.angle = Number(e.target.value);
    $("reciprocal-angle-value").value = S.angle + "°";
    render();
  };
  $("reciprocal-bragg").onclick = () => {
    if (!context || !record) return;
    const g = record.g,
      n = M.norm(g),
      c = (-S.wavelength * n) / 2;
    if (!n || Math.abs(c) > 1) {
      $("reciprocal-status").textContent = !n
        ? "000 · 直射束"
        : "λ > 2d · 所选反射无法满足 Bragg 条件";
      return;
    }
    const d = M.scale(g, 1 / n),
      p = M.unit(M.cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
    S.beam = M.add(M.scale(d, c), M.scale(p, Math.sqrt(1 - c * c)));
    S.angle = 0;
    $("reciprocal-angle").value = 0;
    $("reciprocal-angle-value").value = "0°";
    render();
  };
  $("reciprocal-presets").onclick = (e) => {
    const b = e.target.closest("[data-reciprocal-preset]");
    if (!b || !source) return;
    source.selectGroup(
      SpaceGroupAtlas.defaultHall[Number(b.dataset.reciprocalPreset)],
    );
    setHKL(b.dataset.hkl.split(",").map(Number));
  };
  $("reciprocal-witnesses").onclick = (e) => {
    const b = e.target.closest("[data-witness]");
    if (b) {
      source.selectOperation(Number(b.dataset.witness));
      window.AtelierLayout?.showOperation();
    }
  };
  for (const id of ["reciprocal-plot", "reciprocal-direct"]) {
    const svg = $(id);
    svg.onpointerdown = (e) => {
      if (!["dual", "ewald"].includes(S.view)) return;
      drag = {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
    };
    svg.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      drag.moved ||=
        Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4;
      S.yaw += dx * 0.008;
      S.pitch = Math.max(-1.3, Math.min(1.3, S.pitch + dy * 0.008));
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.moved) render();
    };
    svg.onpointerup = (e) => {
      const moved = drag?.moved;
      drag = null;
      if (!moved) {
        const p = e.target.closest("[data-hkl]");
        if (p) setHKL(p.dataset.hkl.split(",").map(Number));
      }
    };
    svg.onpointerleave = () => {
      drag = null;
    };
    svg.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const p = e.target.closest("[data-hkl]");
        if (p) {
          e.preventDefault();
          setHKL(p.dataset.hkl.split(",").map(Number));
        }
      }
    };
  }
  $("reciprocal-export").onclick = () => {
    if (!context || !record) return;
    const paired = S.view === "dual";
    const inner = paired
      ? `<svg x="0" width="600" height="420" viewBox="0 0 600 420">${$("reciprocal-direct").innerHTML}</svg><svg x="600" width="600" height="420" viewBox="0 0 600 420">${$("reciprocal-plot").innerHTML}</svg>`
      : $("reciprocal-plot").innerHTML;
    const width = paired ? 1200 : 600,
      xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 450"><rect width="${width}" height="450" fill="#fffefb"/>${inner}<text x="${width / 2}" y="440" text-anchor="middle" font-size="11" fill="#556b60">Hall ${source.group.hallNumber} · hkl ${S.hkl.join(" ")} · equal scatterers f=1 · crystallographic reciprocal basis</text></svg>`;
    const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" })),
      a = document.createElement("a");
    a.href = url;
    a.download = `reciprocal-${S.view}-hall-${source.group.hallNumber}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $("reciprocal-wide").onclick = () => {
    $("wide-view").click();
    const wide = document
      .querySelector(".workspace")
      .classList.contains("wide");
    $("reciprocal-wide").textContent = wide ? "收起 ↙" : "宽幅 ↗";
    $("reciprocal-wide").setAttribute("aria-pressed", String(wide));
  };
  window.ReciprocalLab = {
    update,
    setHKL,
    getState: () => ({
      ...S,
      points: points.length,
      reflection: record,
      sites: context?.sites.length,
    }),
  };
})();
