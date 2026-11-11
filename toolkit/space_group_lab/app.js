/* Symmetry Atelier: the displayed orbit is generated from editable affine generators.
 * Reference operation lists are used only to identify/check a generated setting. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id),
    M = window.CrystalMath,
    D = window.SpaceGroupAtlas,
    L = window.CrystalLearning;
  if (!M || !D || !L) {
    $("match-status").textContent =
      "数据未加载，请刷新或通过本地 HTTP 服务打开。";
    return;
  }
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
  const hm = (s) =>
    esc(s)
      .replace(/_([0-9])/g, "<sub>$1</sub>")
      .replace(/[-−]([1-6])/g, '<span class="overbar">$1</span>');
  const symbols = {
    triclinic: "三斜",
    monoclinic: "单斜",
    orthorhombic: "正交",
    tetragonal: "四方",
    trigonal: "三方",
    hexagonal: "六方",
    cubic: "立方",
  };
  const kinds = {
    identity: "恒等",
    translation: "平移",
    rotation: "旋转",
    screw: "螺旋",
    mirror: "镜映",
    glide: "滑移",
    inversion: "反演",
    rotoinversion: "旋转反演",
  };
  const stages = [
    ["point", "点对称"],
    ["lattice", "晶格"],
    ["screw", "螺旋"],
    ["glide", "滑移"],
    ["atlas", "空间群"],
    ["relations", "群与子群"],
    ["reciprocal", "倒易空间"],
  ];
  const byHall = new Map(D.settings.map((s) => [s.hallNumber, s]));
  const defaults = Array.from({ length: 230 }, (_, i) =>
    byHall.get(Number(D.defaultHall[i + 1])),
  );
  const signature = (ops) => ops.map(M.key).sort().join(";");
  const signatures = new Map();
  D.settings.forEach((g) => {
    const k = signature(g.operations);
    if (!signatures.has(k)) signatures.set(k, []);
    signatures.get(k).push(g);
  });
  const state = {
    stage: "atlas",
    view: "projection",
    motion: "combined",
    symbolScale: 0.85,
    inventory: null,
    elementId: null,
    layers: new Set([
      "rotation",
      "screw",
      "rotoinversion",
      "mirror",
      "glide",
      "inversion",
    ]),
    group: defaults[13],
    generators: [],
    operations: [],
    selected: 1,
    seed: [0.17, 0.29, 0.37],
    basis: null,
    orbit: [],
    geometries: [],
    axis: 2,
    filter: "all",
    search: "",
    yaw: -0.62,
    pitch: 0.46,
    zoom: 1,
    spin: false,
    playing: false,
    progress: 1,
    example: null,
    dirty: true,
    matched: [],
    custom: false,
  };
  const pointRepresentatives = [];
  const seenPG = new Set();
  defaults.forEach((g) => {
    if (!seenPG.has(g.pointGroup)) {
      pointRepresentatives.push(g);
      seenPG.add(g.pointGroup);
    }
  });
  const latticeNumbers = [
    1, 3, 5, 16, 21, 22, 23, 75, 79, 146, 168, 195, 196, 197,
  ];
  const latticeNames = [
    "aP",
    "mP",
    "mC",
    "oP",
    "oC",
    "oF",
    "oI",
    "tP",
    "tI",
    "hR",
    "hP",
    "cP",
    "cF",
    "cI",
  ];
  const cloneOp = (op) => ({ R: op.R.map((r) => r.slice()), t: op.t.slice() });
  let toastTimer,
    frameTime = 0,
    drag = null,
    builderEdited = false;
  function toast(text) {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 3500);
  }
  function catalogGroups() {
    if (state.stage === "point") return pointRepresentatives;
    if (state.stage === "lattice")
      return latticeNumbers.map((n) => defaults[n - 1]);
    if (state.stage === "screw")
      return [4, 76, 77, 78, 144, 145, 169, 170, 171, 172, 173, 19, 96].map(
        (n) => defaults[n - 1],
      );
    if (state.stage === "glide")
      return [7, 9, 14, 26, 29, 33, 39, 43, 70, 88, 230].map(
        (n) => defaults[n - 1],
      );
    if (state.stage === "relations")
      return [...new Set(L.relations.flatMap((r) => [r.parent, r.child]))]
        .sort((a, b) => a - b)
        .map((n) => defaults[n - 1]);
    return defaults;
  }
  function catalog() {
    window.AtelierLayout?.stageChanged(state.stage);
    document.body.dataset.stage = state.stage;
    $("reciprocal-panel").hidden = state.stage !== "reciprocal";
    $("journey").innerHTML = stages
      .map(
        ([id, name], i) =>
          `<button data-stage="${id}" class="${state.stage === id ? "active" : ""}"><span>0${i + 1}</span>${name}</button>`,
      )
      .join("");
    const names = {
      point: "32 种点群",
      lattice: "14 种布拉维格子",
      screw: "旋转 ＋ 轴向平移",
      glide: "镜映 ＋ 面内平移",
      atlas: "空间群图谱",
      relations: "群—子群关系",
      reciprocal: "空间群 → 倒易空间",
    };
    $("catalog-title").textContent = names[state.stage];
    $("system-filters").innerHTML = [
      ["all", "全部"],
      ...Object.entries(symbols),
    ]
      .map(
        ([id, n]) =>
          `<button data-system="${id}" class="${state.filter === id ? "active" : ""}">${n}</button>`,
      )
      .join("");
    const query = state.search.toLowerCase().replace(/[\s_]/g, "");
    const rows = catalogGroups().filter(
      (g) =>
        (state.filter === "all" || g.system === state.filter) &&
        (!query ||
          `${g.number} ${g.hm} ${g.full} ${g.pointGroup} ${symbols[g.system]}`
            .toLowerCase()
            .replace(/[\s_]/g, "")
            .includes(query)),
    );
    $("catalog-count").textContent = rows.length;
    let prev = "";
    $("catalog").innerHTML =
      rows
        .map((g) => {
          let header = "";
          if (prev !== g.system) {
            prev = g.system;
            header = `<div class="catalog-section">${symbols[g.system]} <span> / ${g.system.toUpperCase()}</span></div>`;
          }
          let title = hm(g.hm),
            number = String(g.number).padStart(3, "0");
          if (state.stage === "point") {
            title = hm(g.pointGroup);
            number = "P";
          }
          if (state.stage === "lattice") {
            title = latticeNames[latticeNumbers.indexOf(g.number)];
            number = "T";
          }
          return (
            header +
            `<button class="group-row ${g.number === state.group.number ? "active" : ""}" data-hall="${g.hallNumber}"><span class="number">${number}</span><span class="symbol">${title}</span><small>${state.stage === "atlas" ? g.operations.length : ""}</small></button>`
          );
        })
        .join("") || '<div class="empty">没有匹配项</div>';
    $("relations-panel").hidden = state.stage !== "relations";
  }
  function setStage(stage) {
    const preserve =
      (stage === "reciprocal" && state.stage !== "point") ||
      (state.stage === "reciprocal" && stage === "atlas");
    state.stage = stage;
    state.filter = "all";
    state.search = "";
    $("search").value = "";
    if (preserve) {
      catalog();
      recompute();
      updateURL();
      return;
    }
    const first = {
      point: 2,
      lattice: 22,
      screw: 76,
      glide: 26,
      relations: 14,
    };
    selectGroup(defaults[(first[stage] || state.group.number) - 1].hallNumber);
  }
  function selectGroup(hall, keepExample = false) {
    const group = byHall.get(+hall);
    if (!group) return;
    state.group = group;
    state.elementId = null;
    state.custom = false;
    state.selected = 1;
    state.playing = false;
    state.progress = 1;
    if (!keepExample) {
      state.example = null;
      $("example").value = "";
    }
    state.basis = M.basis(group.operations);
    let gens = group.generators.map((i) => cloneOp(group.operations[i]));
    if (state.stage === "point") {
      const target = M.closure(
        group.operations.map((op) => ({ R: op.R, t: [0, 0, 0] })),
        { maxOps: 48 },
      );
      gens = [];
      let built = M.closure(gens);
      for (const op of target) {
        if (!built.some((x) => M.key(x) === M.key(op))) {
          gens.push(cloneOp(op));
          built = M.closure(gens);
        }
      }
    } else if (state.stage === "lattice") {
      gens = group.operations
        .filter((op) => M.classify(op).kind === "translation")
        .map(cloneOp);
      state.seed = [0, 0, 0];
      updateSeedInputs();
    }
    if (state.stage === "point" || state.stage === "lattice") {
      const target = signature(M.closure(gens));
      for (let i = gens.length - 1; i >= 0; i--) {
        const reduced = gens.filter((_, j) => j !== i);
        if (signature(M.closure(reduced)) === target) gens = reduced;
      }
    }
    state.generators = gens.map((op) => ({ op, enabled: true }));
    state.baseline = signature(M.closure(gens));
    state.chooseOperation = true;
    $("setting").innerHTML = D.settings
      .filter((s) => s.number === group.number)
      .map(
        (s) =>
          `<option value="${s.hallNumber}">${esc(s.full)} · ${esc(s.choice || "标准")} · H${s.hallNumber}</option>`,
      )
      .join("");
    $("setting").value = group.hallNumber;
    if (state.stage !== "lattice" && state.seed.every((v) => v === 0)) {
      state.seed = [0.17, 0.29, 0.37];
      updateSeedInputs();
    }
    catalog();
    recompute();
    updateURL();
  }
  function updateURL() {
    const p = new URLSearchParams({
      hall: state.group.hallNumber,
      stage: state.stage,
    });
    history.replaceState(null, "", "#" + p);
  }
  function recompute() {
    const gens = state.generators.filter((g) => g.enabled).map((g) => g.op);
    state.operations = M.closure(gens, { maxOps: 384 });
    if (state.chooseOperation) {
      const index = state.operations.findIndex((op) =>
        ["screw", "glide"].includes(M.classify(op).kind),
      );
      state.selected =
        index >= 0 ? index : Math.min(1, state.operations.length - 1);
      state.chooseOperation = false;
    }
    state.edited = signature(state.operations) !== state.baseline;
    state.selected = Math.min(state.selected, state.operations.length - 1);
    state.words = generatorWords();
    state.orbit = M.orbit(state.seed, state.operations);
    state.matched = state.operations.truncated
      ? []
      : signatures.get(signature(state.operations)) || [];
    state.custom =
      signature(state.operations) !== signature(state.group.operations);
    if (state.example) {
      // A changed group no longer represents the verified prototype.
      if (state.custom) {
        state.example = null;
        $("example").value = "";
      }
    }
    if (state.example) state.basis = cellBasis(state.example.cell);
    else if (!state.basis) state.basis = M.basis(state.group.operations);
    state.pointOnly =
      state.stage === "point" &&
      state.generators
        .filter((g) => g.enabled)
        .every((g) => g.op.t.every((v) => Math.abs(v) < 1e-8));
    state.inventory = CrystalElements.build(state.operations, state.basis, {
      periodic: !state.pointOnly,
    });
    if (state.pointOnly) {
      const seen = new Set();
      state.orbit = state.operations.flatMap((op, opIndex) => {
        const point = M.apply(op, state.seed, false),
          key = point.map((v) => v.toFixed(7)).join(",");
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ point, opIndex, det: M.determinant(op.R) }];
      });
    }
    renderGenerators();
    renderHeader();
    renderOperations();
    selectOperation(state.selected);
    renderRelations();
    renderExample();
    window.ReciprocalLab?.update({
      operations: state.operations,
      basis: state.basis,
      seed: state.seed,
      example: state.example,
      group: state.group,
      custom: state.custom,
      active: state.stage === "reciprocal",
      selectOperation,
      selectGroup,
    });
    state.dirty = true;
  }
  function renderHeader() {
    let label = hm(state.group.hm),
      meta = `${state.group.full} · ${state.group.choice || "默认设置"} · Hall ${state.group.hallNumber}`;
    let kicker = `${state.group.system.toUpperCase()} · № ${String(state.group.number).padStart(3, "0")}`;
    if (state.stage === "point" && !state.edited) {
      label = hm(state.group.pointGroup);
      kicker = "POINT GROUP · G / T";
      meta = "仅旋转部分 R · 原点处的点对称";
    } else if (state.stage === "lattice" && !state.edited) {
      label =
        latticeNames[latticeNumbers.indexOf(state.group.number)] ||
        state.group.centering;
      kicker = "BRAVAIS LATTICE · T";
      meta = "格心平移 + 整数平移 ℤ³";
    } else if (state.custom) {
      label = state.matched.length ? hm(state.matched[0].hm) : "⟨ g₁, g₂, … ⟩";
      kicker = "GENERATOR ASSEMBLY · 自定义组合";
      meta = state.matched.length
        ? `${state.matched[0].full} · Hall ${state.matched[0].hallNumber}`
        : `基底：${state.group.full} · Hall ${state.group.hallNumber}`;
    }
    $("group-symbol").innerHTML = label;
    $("group-kicker").textContent = kicker;
    $("group-meta").textContent = meta;
    $("closure-count").textContent =
      `${state.generators.filter((g) => g.enabled).length} → ${state.operations.length}`;
    let msg = state.operations.truncated
      ? "闭包超过 384：当前为截断预览，不作空间群识别"
      : state.matched.length
        ? `✓ 操作集匹配 № ${state.matched[0].number} · Hall ${state.matched[0].hallNumber}`
        : "有限闭包 · 未匹配数据库中的同基底／同原点设置";
    if (state.stage === "point" && !state.edited)
      msg = `${state.operations.length} 个点操作 · G / T ≅ P`;
    if (state.stage === "lattice" && !state.edited)
      msg = `每个常规胞 ${state.operations.length} 个格点 · T / ℤ³`;
    $("match-status").textContent = msg;
    $("match-status").classList.toggle("warning", !!state.operations.truncated);
    document.querySelector(".scene-annotation").innerHTML = state.example
      ? state.example.sites
          .map(
            (s) =>
              `<span class="dot" style="background:${s.color}"></span>${esc(s.element)}`,
          )
          .join("") +
        `<span>${state.example.sites.reduce((n, s) => n + M.orbit(s.position, state.operations).length, 0)} 个原子 / 胞</span>`
      : `<span class="dot coral"></span>起始点 <span class="dot teal"></span>等价点 <span>${state.orbit.length} 个位置</span>`;
    $("orbit-info").textContent =
      `轨道 ${state.orbit.length} · 稳定子 ${state.operations.length / state.orbit.length}${state.orbit.length < state.operations.length ? " · 特殊位置" : ""}`;
  }
  function generatorWords() {
    const words = new Map([[M.key(M.identity()), "1"]]),
      active = state.generators
        .map((g, i) => ({
          ...g,
          name: "g" + String(i + 1).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[d]),
        }))
        .filter((g) => g.enabled);
    for (const op of state.operations) {
      const w = words.get(M.key(op)) || "…";
      for (const g of active) {
        const key = M.key(M.compose(op, g.op));
        if (!words.has(key))
          words.set(key, w === "1" ? g.name : w + "·" + g.name);
      }
    }
    return words;
  }
  function renderGenerators() {
    $("generators").innerHTML =
      state.generators
        .map(
          (g, i) =>
            `<div class="generator ${g.enabled ? "" : "disabled"}"><input type="checkbox" data-toggle-gen="${i}" ${g.enabled ? "checked" : ""} aria-label="启用生成元 ${i + 1}"><button class="generator-text" data-select-gen="${i}" title="${esc(M.xyz(g.op))}"><span class="muted">g${i + 1}</span> ${esc(M.xyz(g.op))}</button><button class="remove" data-remove-gen="${i}" aria-label="移除生成元 ${i + 1}">×</button></div>`,
        )
        .join("") ||
      '<div class="empty">仅有整数平移 ℤ³<br><button class="text-button" id="empty-add">＋ 加入第一个生成元</button></div>';
  }
  function renderOperations() {
    $("operations").innerHTML = state.operations
      .map(
        (op, i) =>
          `<button class="operation-row ${i === state.selected ? "active" : ""}" data-operation="${i}"><span>${String(i + 1).padStart(2, "0")}</span><span>${esc(M.xyz(op))}</span></button>`,
      )
      .join("");
  }
  function currentOperation() {
    return state.previewOperation || state.operations[state.selected];
  }
  function selectOperation(index, override = null, elementId = null) {
    state.previewOperation = override;
    state.selected =
      (index + state.operations.length) % state.operations.length;
    state.playing = false;
    state.progress = 1;
    const op = currentOperation(),
      c = M.classify(op);
    state.elementId =
      elementId ||
      state.inventory?.elements.find((e) =>
        e.representatives.some(
          (r) =>
            r.opIndex === state.selected &&
            r.operation.t.every((v, i) => Math.abs(v - op.t[i]) < 1e-8),
        ),
      )?.id ||
      null;
    state.geometries = elementGeometries(op);
    const axisSymbol = ["screw", "rotation", "rotoinversion"].includes(c.kind)
      ? CrystalSymbols.describe(M.geometry(op), (p) => [p[0], p[1]], {
          basis: state.basis,
          viewDirection: [0, 0, 1],
          operations: state.operations,
        }).symbol
      : c.symbol;
    $("op-symbol").innerHTML = hm(axisSymbol);
    $("op-kind").textContent = kinds[c.kind];
    $("op-triplet").textContent = M.xyz(op);
    $("op-index").textContent =
      `${state.selected + 1} / ${state.operations.length} · ${state.previewOperation ? "原始操作" : state.words.get(M.key(op)) || "1"}`;
    $("seitz-matrix").innerHTML =
      '<div class="matrix">' +
      op.R.map(
        (row, i) =>
          row.map((v) => `<span>${v}</span>`).join("") +
          `<span class="translation">${M.fraction(op.t[i])}</span>`,
      ).join("") +
      "</div>";
    $("intrinsic").textContent =
      `t∥ = (${c.intrinsic.map(M.fraction).join(", ")})`;
    $("scene-formula").textContent = M.xyz(op);
    $("element-title").textContent = c.symbol;
    document
      .querySelectorAll("[data-operation]")
      .forEach((b) =>
        b.classList.toggle("active", +b.dataset.operation === state.selected),
      );
    document
      .querySelectorAll("[data-select-gen]")
      .forEach((b) =>
        b.parentElement.classList.toggle(
          "selected",
          M.key(state.generators[+b.dataset.selectGen].op) === M.key(op),
        ),
      );
    updateProgress();
    renderElementInventory();
    renderProjections();
    state.dirty = true;
  }
  function elementGeometries(op) {
    const selected = selectedElement();
    let entries = visibleElements();
    if (state.view === "focus" || !$("all-elements").checked)
      entries = selected ? [selected] : [];
    return entries.map((e) => {
      const g = primary(e);
      return {
        ...g,
        ...(state.view === "focus" && g.contactOnly
          ? {
              segment: g.extendedSegment || g.segment,
              polygon: g.extendedPolygon || g.polygon,
            }
          : {}),
        _elementId: e.id,
        _element: e,
      };
    });
  }
  const families = {
    rotation: { name: "旋转轴", color: "#427aa1" },
    screw: { name: "螺旋轴", color: "#d28735" },
    rotoinversion: { name: "反轴", color: "#7870ac" },
    mirror: { name: "镜面", color: "#5e9b96" },
    glide: { name: "滑移面", color: "#bc6c8d" },
    inversion: { name: "反演中心", color: "#c7654d" },
  };
  function familyOf(e) {
    return families[e.kind]
      ? e.kind
      : e.type === "point"
        ? "inversion"
        : e.type === "plane"
          ? "glide"
          : "rotation";
  }
  function selectedElement() {
    return state.inventory?.elements.find((e) => e.id === state.elementId);
  }
  function primary(e) {
    return e.primary || e.representatives[0];
  }
  function visibleElements() {
    return (state.inventory?.elements || []).filter((e) =>
      state.layers.has(familyOf(e)),
    );
  }
  function elementLocation(e) {
    if (e.type === "point") return `(${e.point.map(M.fraction).join(", ")})`;
    if (e.type === "axis")
      return `(${e.point.map(M.fraction).join(", ")}) + λ[${e.direction.join(" ")}]`;
    return `${e.normal
      .map((v, i) =>
        v ? `${v === 1 ? "" : v === -1 ? "−" : v}${"xyz"[i]}` : "",
      )
      .filter(Boolean)
      .join(" + ")
      .replace(/\+ −/g, "− ")} = ${M.fraction(M.dot(e.normal, e.point))}`;
  }
  function renderElementInventory() {
    const elements = state.inventory?.elements || [];
    const counts = Object.fromEntries(
      Object.keys(families).map((k) => [
        k,
        elements.filter((e) => familyOf(e) === k).length,
      ]),
    );
    $("element-summary").innerHTML =
      `完整元素 <strong>${elements.length}</strong><span class="tiny muted">${state.pointOnly ? "原点处 · 点群" : "晶胞内位置 · 含边界"}</span>`;
    $("element-filters").innerHTML =
      `<button data-layer="all" class="active">全部</button>` +
      Object.entries(families)
        .map(
          ([key, f]) =>
            `<button data-layer="${key}" class="${state.layers.has(key) ? "active" : ""}" style="--family:${f.color}" aria-pressed="${state.layers.has(key)}"><i></i>${f.name}<b>${counts[key]}</b></button>`,
        )
        .join("");
    $("closure-count").textContent =
      `${state.generators.filter((g) => g.enabled).length} 生成元 → ${state.operations.length} 操作`;
    const visible = visibleElements();
    $("element-list-count").textContent =
      `${visible.length} / ${elements.length}`;
    $("element-list").innerHTML =
      visible
        .map(
          (e) =>
            `<button class="element-entry ${e.id === state.elementId ? "active" : ""}" data-select-element="${esc(e.id)}" style="--family:${families[familyOf(e)].color}"><span class="element-mark">${hm(e.symbol || primary(e).symbol)}</span><span>${families[familyOf(e)].name}<span class="element-coordinates">${esc(elementLocation(e))}</span></span><span class="element-opcount">${e.operationIndices.length} op</span></button>`,
        )
        .join("") || '<div class="empty">当前图层没有几何元素</div>';
    const e = selectedElement();
    $("selected-element-info").innerHTML = e
      ? `${hm(e.symbol)} · ${esc(elementLocation(e))}<br><span class="tiny muted">${e.operationIndices.length} 个关联操作</span> <button id="isolate-element" class="text-button">单独观察 ↗</button>`
      : "点击图符或列表定位元素";
    $("element-position").innerHTML = e
      ? `${hm(e.symbol)} · ${esc(elementLocation(e))}`
      : `${visible.length} / ${elements.length} 个元素位置`;
  }
  function chooseElement(id, isolate = false) {
    const e = state.inventory.elements.find((e) => e.id === id);
    if (!e) return;
    const rep = primary(e);
    const index = rep.opIndex ?? rep.operationIndex ?? e.operationIndices[0];
    selectOperation(index, rep.operation, id);
    if (isolate) setSceneView("focus");
  }
  function setSceneView(view) {
    state.view = view;
    document.querySelector(".stage").dataset.view = view;
    document.querySelectorAll("[data-view]").forEach((el) => {
      if (el.tagName === "BUTTON")
        el.classList.toggle("active", el.dataset.view === view);
    });
    state.geometries = elementGeometries(currentOperation());
    state.dirty = true;
    renderProjections();
  }
  function updateElementVisibility() {
    if (selectedElement() && !state.layers.has(familyOf(selectedElement())))
      state.elementId = null;
    state.geometries = elementGeometries(currentOperation());
    renderElementInventory();
    renderProjections();
    state.dirty = true;
  }
  function sampleMotion(op, p, u) {
    if (state.motion === "combined")
      return M.interpolate(op, p, u, state.basis);
    const c = M.classify(op),
      linear = { R: op.R, t: c.location };
    return u <= 0.5
      ? M.interpolate(linear, p, u * 2, state.basis)
      : M.add(M.apply(linear, p, false), M.scale(c.intrinsic, (u - 0.5) * 2));
  }
  function updateProgress() {
    $("progress").value = Math.round(state.progress * 1000);
    $("progress-label").textContent = state.progress.toFixed(2);
    $("play").textContent = state.playing ? "Ⅱ" : "▶";
    $("play").setAttribute(
      "aria-label",
      state.playing ? "暂停操作动画" : "播放所选操作",
    );
  }
  function updateSeedInputs() {
    ["x", "y", "z"].forEach((x, i) => ($("seed-" + x).value = state.seed[i]));
  }
  function cellBasis([a, b, c, alpha, beta, gamma]) {
    const rad = Math.PI / 180,
      ca = Math.cos(alpha * rad),
      cb = Math.cos(beta * rad),
      cg = Math.cos(gamma * rad),
      sg = Math.sin(gamma * rad),
      z = Math.sqrt(Math.max(0, 1 - cb * cb - ((ca - cb * cg) / sg) ** 2)),
      s = 3 / (a + b + c);
    return [
      [a * s, b * cg * s, c * cb * s],
      [0, b * sg * s, ((c * (ca - cb * cg)) / sg) * s],
      [0, 0, c * z * s],
    ];
  }
  function renderExample() {
    const e = state.example;
    $("example-source").innerHTML = e
      ? `<a href="${esc(e.source)}" target="_blank" rel="noreferrer">${esc(e.name)} · AFLOW ↗</a> · ${e.sites.map((s) => `${esc(s.element)} ${s.wyckoff}`).join(" / ")}<br><a href="${esc(e.cif)}" download>原始 CIF ↓</a> · 原型参数`
      : "一般位置示意，不代表真实原子结构";
  }
  function renderRelations() {
    const relevant = L.relations.filter(
      (r) => r.parent === state.group.number || r.child === state.group.number,
    );
    $("relations-panel").innerHTML =
      '<div class="section-title">群—子群嵌入 <span class="tiny muted">A1 · 已验证示例</span></div>' +
      relevant
        .map(
          (r) =>
            `<div class="relation-row"><button data-relation-hall="${r.parentHall}">${hm(byHall.get(r.parentHall).hm)}</button><span>→ ${r.type}${r.index} →</span><button data-relation-hall="${r.childHall}">${hm(byHall.get(r.childHall).hm)}</button><span>P = I<br>p = (${r.origin.map(M.fraction).join(", ")})</span></div>`,
        )
        .join("") +
      '<div class="tiny muted">x<sub>母群</sub> = P x<sub>子群</sub> + p · 10 个嵌入示例，非完整 A1 数据库</div>';
  }
  // Orthogonal projection onto a plane perpendicular to the chosen cell axis.
  function projection() {
    const d = state.axis,
      u = (d + 1) % 3,
      v = (d + 2) % 3,
      columns = M.transpose(state.basis),
      normal = M.unit(columns[d]);
    const vertical = M.unit(
      M.sub(columns[u], M.scale(normal, M.dot(columns[u], normal))),
    );
    let horizontal = M.unit(M.cross(vertical, normal));
    if (M.dot(horizontal, columns[v]) < 0) horizontal = M.scale(horizontal, -1);
    const raw = (p) => {
      const c = M.matVec(state.basis, p);
      return [M.dot(c, horizontal), M.dot(c, vertical)];
    };
    const lower = state.pointOnly ? -1 : 0;
    const cell = Array.from({ length: 4 }, () => [lower, lower, lower]);
    cell[1][v] = 1;
    cell[2][v] = 1;
    cell[2][u] = 1;
    cell[3][u] = 1;
    const points = cell.map(raw),
      xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys),
      scale = Math.min(255 / (maxX - minX), 210 / (maxY - minY));
    const x0 = (350 - (maxX - minX) * scale) / 2 - minX * scale,
      y0 = 34 - minY * scale;
    return {
      project: (p) => {
        const q = raw(p);
        return [x0 + q[0] * scale, y0 + q[1] * scale];
      },
      cell,
      u,
      v,
      d,
      scale,
    };
  }
  const svgText = (p, text, attrs = "") =>
    `<text x="${p[0]}" y="${p[1]}" ${attrs}>${esc(text)}</text>`;
  const pathPoints = (pts) =>
    pts.map((p) => p.map((x) => x.toFixed(2)).join(",")).join(" ");
  function plotBase(pr) {
    if (state.pointOnly) {
      const o = pr.project([0, 0, 0]),
        a = [0, 0, 0],
        b = [0, 0, 0],
        c = [0, 0, 0],
        d = [0, 0, 0];
      a[pr.u] = -1;
      b[pr.u] = 1;
      c[pr.v] = -1;
      d[pr.v] = 1;
      return (
        `<g stroke="#c8d1c5" stroke-width=".65" stroke-dasharray="3 3"><path d="M${pr.project(a)}L${pr.project(b)}M${pr.project(c)}L${pr.project(d)}"/></g>` +
        svgText(
          [o[0] + 7, o[1] - 7],
          "0",
          'class="plot-axis-label" font-size="9" fill="#657b6d"',
        )
      );
    }
    const corners = pr.cell.map(pr.project),
      o = corners[0];
    return (
      `<g fill="none" stroke="#92a398" stroke-width=".8"><polygon points="${pathPoints(corners)}"/><path d="M${o[0]},${o[1] - 7}v-12h34"/><path d="M${o[0] + 34},${o[1] - 19}l-4,-2v4z" fill="#657b6d"/></g>` +
      svgText(
        [o[0] - 28, o[1] - 22],
        "0",
        'class="plot-axis-label" font-size="9" fill="#86958b"',
      ) +
      svgText(
        [corners[3][0] - 28, corners[3][1] + 25],
        "abc"[pr.u],
        'class="plot-axis-label" font-size="13" font-style="italic" fill="#657b6d"',
      ) +
      svgText(
        [corners[1][0] + 25, corners[1][1] - 22],
        "abc"[pr.v],
        'class="plot-axis-label" font-size="13" font-style="italic" fill="#657b6d"',
      )
    );
  }
  function localInsetPlan(geometries, pr, options) {
    const inclined = geometries.filter(
      (g) => CrystalSymbols.describe(g, pr.project, options).requiresInset,
    );
    if (!inclined.length || !CrystalSymbols.inset)
      return { insets: [], covered: new Set() };
    const candidates = new Map(),
      add = (p) => {
        if (p.every((v) => v >= -1e-7 && v <= 1 + 1e-7))
          candidates.set(p.map((v) => v.toFixed(7)).join(","), p);
      };
    M.corners.forEach(add);
    for (const e of state.inventory.elements) {
      if (e.type === "point" || e.kind === "rotoinversion") add(e.point);
    }
    for (const g of inclined) {
      g.polygon.forEach(add);
      if (g.polygon.length)
        add(M.scale(g.polygon.reduce(M.add, [0, 0, 0]), 1 / g.polygon.length));
    }
    const contains = (g, p) =>
      g.type === "plane"
        ? Math.abs(M.dot(g.normal, M.sub(p, g.point))) < 1e-7
        : g.type === "axis"
          ? M.norm(M.cross(M.sub(p, g.point), g.direction)) < 1e-7
          : M.norm(M.sub(p, g.point)) < 1e-7;
    const rows = [...candidates.values()]
      .map((p) => ({
        point: p,
        screen: pr.project(p),
        planes: inclined.filter((g) => contains(g, p)),
        axes: geometries.filter((g) => g.type === "axis" && contains(g, p))
          .length,
        simple: p.reduce(
          (n, v) =>
            n +
            (M.fraction(v).includes("/")
              ? Number(M.fraction(v).split("/")[1])
              : 1),
          0,
        ),
      }))
      .filter((r) => r.planes.length);
    const covered = new Set(),
      insets = [];
    while (covered.size < inclined.length && insets.length < 12) {
      const choices = rows.filter(
        (r) =>
          r.planes.some((g) => !covered.has(g._elementId)) &&
          !insets.some(
            (c) =>
              Math.hypot(c.screen[0] - r.screen[0], c.screen[1] - r.screen[1]) <
              43,
          ),
      );
      choices.sort(
        (a, b) =>
          b.planes.filter((g) => !covered.has(g._elementId)).length -
            a.planes.filter((g) => !covered.has(g._elementId)).length ||
          a.simple - b.simple ||
          b.axes - a.axes ||
          a.point[pr.d] - b.point[pr.d],
      );
      if (!choices.length) break;
      const next = choices[0];
      insets.push(next);
      next.planes.forEach((g) => covered.add(g._elementId));
    }
    return { insets, covered };
  }
  function heightLabel(values, anchor, occupied) {
    const fontScale = state.symbolScale;
    const sorted = [...values].sort((a, b) => parseNumber(a) - parseNumber(b));
    const widths = sorted.map((s) =>
      s.includes("/")
        ? (Math.max(...s.split("/").map((x) => x.length)) * 4 + 3) * fontScale
        : s.length * 4.2 * fontScale,
    );
    const width =
        widths.reduce((a, b) => a + b, 0) +
        Math.max(0, sorted.length - 1) * 3.5 * fontScale,
      height = 13 * fontScale;
    const options = [
      [7, -10],
      [7, 10],
      [-width - 7, -10],
      [-width - 7, 10],
      [-width / 2, -19],
      [-width / 2, 21],
      [18, -2],
      [-width - 18, -2],
    ];
    for (const radius of [30, 42, 56, 72])
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8;
        options.push([
          Math.cos(angle) * radius - width / 2,
          Math.sin(angle) * radius,
        ]);
      }
    const overlap = (a, b) =>
      Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) *
      Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
    const candidates = options
      .map(([x, y]) => [anchor[0] + x, anchor[1] + y - 7, width, height])
      .filter(
        (b) =>
          b[0] > 4 && b[0] + width < 346 && b[1] > 3 && b[1] + height < 272,
      );
    // A crowded annotation stays in the element's tooltip/inspector. Never
    // overwrite a glyph or another height merely to force it into the plate.
    const box = candidates.find(
      (b) => !occupied.some((r) => overlap(b, r) > 0),
    );
    if (!box) return "";
    occupied.push([box[0] - 2, box[1] - 2, width + 4, height + 4]);
    const baseline = box[1] + 8 * fontScale;
    let x = box[0],
      out = `<g class="height-label" data-label-box="${box.join(",")}" aria-label="${esc(sorted.join(", "))}"><title>高度 ${esc(sorted.join(", "))}</title>`;
    sorted.forEach((value, i) => {
      const w = widths[i];
      if (value.includes("/")) {
        const [n, d] = value.split("/");
        out += `<text x="${x + w / 2}" y="${baseline - 4 * fontScale}" text-anchor="middle" font-size="${6 * fontScale}">${esc(n)}</text><path d="M${x + 0.5},${baseline - 2.5 * fontScale}h${w - 1}" stroke="currentColor" stroke-width=".45"/><text x="${x + w / 2}" y="${baseline + 4 * fontScale}" text-anchor="middle" font-size="${6 * fontScale}">${esc(d)}</text>`;
      } else
        out += svgText([x, baseline], value, `font-size="${7 * fontScale}"`);
      x += w;
      if (i < sorted.length - 1) {
        out += svgText([x, baseline], ",", `font-size="${7 * fontScale}"`);
        x += 3.5 * fontScale;
      }
    });
    const center = [box[0] + width / 2, box[1] + height / 2];
    const edge = [
      Math.max(box[0], Math.min(box[0] + width, anchor[0])),
      Math.max(box[1], Math.min(box[1] + height, anchor[1])),
    ];
    if (Math.hypot(center[0] - anchor[0], center[1] - anchor[1]) > 23)
      out =
        `<path class="label-leader" d="M${anchor}L${edge}" stroke="#929f93" stroke-width=".4" opacity=".6"/>` +
        out;
    return out + "</g>";
  }
  function symbolFootprints(svg) {
    const root = svg.getCTM();
    if (!root) return [];
    const inverse = root.inverse(),
      boxes = [];
    for (const mark of svg.querySelectorAll(
      "[data-symbol-mark], .local-inset, .plot-axis-label",
    )) {
      const b = mark.getBBox(),
        matrix = mark.getCTM();
      if (!matrix || (!b.width && !b.height)) continue;
      const transform = inverse.multiply(matrix);
      const corners = [
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x + b.width, b.y + b.height],
        [b.x, b.y + b.height],
      ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(transform));
      const xs = corners.map((p) => p.x),
        ys = corners.map((p) => p.y);
      boxes.push([
        Math.min(...xs) - 2,
        Math.min(...ys) - 2,
        Math.max(...xs) - Math.min(...xs) + 4,
        Math.max(...ys) - Math.min(...ys) + 4,
      ]);
    }
    return boxes;
  }
  function renderProjections() {
    if (state.stage === "reciprocal") return;
    const pr = projection(),
      project = pr.project,
      op = currentOperation(),
      target = M.apply(op, state.seed, !state.pointOnly),
      base = plotBase(pr);
    let position = base;
    const pointGroups = new Map(),
      occupiedLabels = [];
    for (const p of state.orbit) {
      const q = project(p.point),
        k = q.map((v) => v.toFixed(2)).join(",");
      if (!pointGroups.has(k)) pointGroups.set(k, []);
      pointGroups.get(k).push({ ...p, q });
    }
    for (const points of pointGroups.values()) {
      const p = points[0],
        q = p.q,
        active = points.some((x) =>
          state.pointOnly
            ? M.norm(M.sub(x.point, target)) < 1e-7
            : M.pointKey(x.point) === M.pointKey(target),
        ),
        seed = points.some((x) => x.opIndex === 0),
        color = seed ? "#c47454" : active ? "#367d6d" : "#4d6258";
      position += `<circle cx="${q[0]}" cy="${q[1]}" r="${active ? 5.3 : 4.1}" fill="${active ? "#e2eee5" : "#fdfdf9"}" stroke="${color}" stroke-width="1.1"/>`;
      if (points.some((x) => x.det < 0))
        position += svgText(
          [q[0] - 2, q[1] + 2],
          ",",
          `fill="${color}" font-size="12"`,
        );
      const heights = [
        ...new Set(
          points.map((p) => Number(p.point[pr.d].toFixed(3)).toString()),
        ),
      ];
      if (pointGroups.size <= 36 || active || seed) {
        const text =
            heights.slice(0, 3).join(",") + (heights.length > 3 ? "…" : ""),
          width = text.length * 4.5,
          candidates = [
            [q[0] + 7, q[1] - 5],
            [q[0] + 7, q[1] + 13],
            [q[0] - width - 7, q[1] - 5],
            [q[0] - width - 7, q[1] + 13],
          ];
        const label =
          candidates.find(
            (p) =>
              !occupiedLabels.some(
                (b) =>
                  p[0] < b[0] + b[2] + 2 &&
                  p[0] + width > b[0] - 2 &&
                  p[1] - 8 < b[1] + 2 &&
                  p[1] > b[1] - 10,
              ),
          ) || candidates[0];
        occupiedLabels.push([...label, width]);
        position += svgText(label, text, 'font-size="8" fill="#8b9288"');
      }
    }
    let elements = base;
    if (!state.inventory.elements.length) {
      const p = project(state.seed),
        q = project(M.apply(op, state.seed, false));
      elements += `<path d="M${p}L${q}" stroke="#b78357" stroke-width="1.5" fill="none"/>`;
      elements += svgText(
        [175, 246],
        M.classify(op).kind === "translation"
          ? "t = (" + op.t.map(M.fraction).join(", ") + ")"
          : "1 · 恒等",
        'font-size="11" text-anchor="middle" fill="#7c8f80"',
      );
    }
    const symbolOptions = {
      viewDirection: [0, 1, 2].map((i) => (i === pr.d ? 1 : 0)),
      basis: state.basis,
      operations: state.operations,
      color: "#334a3d",
      heightLabels: false,
      elements: state.inventory.elements,
      canonicalProjection: !state.pointOnly,
      size: 7 * state.symbolScale,
    };
    const insetPlan = localInsetPlan(state.geometries, pr, symbolOptions);
    const projectedElements = new Map();
    for (const g of state.geometries) {
      if (insetPlan.covered.has(g._elementId)) continue;
      const coords = (g.segment || g.polygon || [g.point])
        .map(project)
        .map((p) => p.map((v) => v.toFixed(2)).join(","))
        .sort()
        .join(";");
      const info = CrystalSymbols.elementInfo(g._element, symbolOptions);
      let glideKey = "";
      if (g.type === "plane" && info.orientation === "parallel" && info.glide) {
        const p = project(g.point),
          q = project(M.add(g.point, info.glide));
        const vector = q.map((v, i) => v - p[i]),
          length = Math.hypot(...vector);
        if (length > 1e-8) {
          const sign = vector.find((v) => Math.abs(v) > 1e-8) < 0 ? -1 : 1;
          glideKey =
            "|glide:" +
            vector.map((v) => ((v * sign) / length).toFixed(5)).join(",");
        }
      }
      const anchor =
          info.orientation === "inclined" &&
          g.type === "axis" &&
          CrystalSymbols.projectionAnchor
            ? CrystalSymbols.projectionAnchor(g, symbolOptions)
            : null,
        key =
          info.symbol +
          glideKey +
          "|" +
          g.type +
          "|" +
          (anchor
            ? project(anchor.point)
                .map((v) => v.toFixed(4))
                .join(",") +
              "|" +
              g.direction.join(",")
            : coords +
              (g.kind === "rotoinversion"
                ? "|center:" +
                  project(g.point)
                    .map((v) => v.toFixed(4))
                    .join(",")
                : ""));
      if (info.suppressed) continue;
      if (!projectedElements.has(key))
        projectedElements.set(key, { g, info, heights: new Set(), ids: [] });
      projectedElements.get(key).ids.push(g._elementId);
      const fixed =
        g.type === "point" ||
        g.kind === "rotoinversion" ||
        (g.type === "axis" && Math.abs(g.direction[pr.d]) < 1e-8) ||
        (g.type === "plane" &&
          g.normal.every((v, i) => i === pr.d || Math.abs(v) < 1e-8));
      if (fixed)
        projectedElements.get(key).heights.add(M.fraction(g.point[pr.d]));
    }
    const elementLabelBoxes = insetPlan.insets.map((i) => [
      i.screen[0] - 19,
      i.screen[1] - 19,
      38,
      38,
    ]);
    const pendingHeightLabels = [];
    let parallelPlaneIndex = 0;
    for (const { g, info, heights, ids } of projectedElements.values()) {
      const active = ids.includes(state.elementId),
        e = g._element;
      const options = {
        ...symbolOptions,
        element: e,
        representatives: e.representatives,
        labels: false,
        color: active ? "#b65d36" : "#20251f",
      };
      let cornerAnchor = null;
      if (g.type === "plane" && info.orientation === "parallel") {
        const points = g.polygon.map(project),
          i = parallelPlaneIndex++;
        cornerAnchor = [i < 5 ? 22 : 310, 38 + 42 * (i % 5)];
        options.cornerOffset = [
          cornerAnchor[0] - Math.min(...points.map((p) => p[0])) + 12,
          cornerAnchor[1] - Math.min(...points.map((p) => p[1])) + 12,
        ];
      }
      const markup = CrystalSymbols.elementSVG
        ? CrystalSymbols.elementSVG(e, project, options)
        : CrystalSymbols.svg(g, project, options);
      if (!markup) continue;
      const center =
        cornerAnchor ||
        project(
          g.type === "plane"
            ? M.scale(g.polygon.reduce(M.add, [0, 0, 0]), 1 / g.polygon.length)
            : g.type === "axis"
              ? M.scale(M.add(g.segment[0], g.segment[1]), 0.5)
              : g.point,
        );
      elementLabelBoxes.push([center[0] - 7, center[1] - 7, 14, 14]);
      const heightsText = heights.size
        ? " · 高度 " + [...heights].join(", ")
        : "";
      elements += `<g class="symmetry-element" tabindex="0" role="button" aria-label="${esc(e.symbol + " " + elementLocation(e) + heightsText)}" data-element-id="${esc(ids[0])}" data-element-ids="${esc(ids.join("|"))}"><title>${esc(e.symbol + " · " + elementLocation(e) + heightsText)}</title>${markup}<circle cx="${center[0]}" cy="${center[1]}" r="7" fill="transparent" stroke="none"/></g>`;
      if (heights.size) {
        const anchor =
          cornerAnchor ||
          (g.type === "point" || g.kind === "rotoinversion"
            ? project(g.point)
            : project(g.segment ? g.segment[0] : g.point));
        pendingHeightLabels.push({
          heights,
          anchor,
          externalAxis:
            g.type === "axis" &&
            info.orientation === "parallel" &&
            g.kind !== "rotoinversion"
              ? ids[0]
              : null,
          priority: active
            ? 0
            : g.type === "point" || g.kind === "rotoinversion"
              ? 2
              : 3,
        });
      }
    }
    for (const inset of insetPlan.insets) {
      const id = inset.planes[0]._elementId;
      const local = CrystalSymbols.inset(
        inset.point,
        state.geometries.map((g) => g._element),
        project,
        {
          ...symbolOptions,
          screenCenter: inset.screen,
          radius: 18 * (0.5 + 0.5 * state.symbolScale),
          glyphScale: state.symbolScale,
          color: "#20251f",
        },
      );
      elements += `<g class="local-inset" data-inset-center="${inset.point.join(",")}" data-element-id="${esc(id)}"><title>局部球投影 · (${inset.point.map(M.fraction).join(", ")})</title>${local}</g>`;
      pendingHeightLabels.push({
        heights: new Set([M.fraction(inset.point[pr.d])]),
        anchor: inset.screen,
        priority: 1,
      });
    }
    // Use actual transformed symbol ink, including endpoint flags and inclined
    // anchors; the geometric midpoint is not a glyph's bounding box.
    let measurementPlot = $("symbol-measure");
    if (!measurementPlot) {
      measurementPlot = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      measurementPlot.id = "symbol-measure";
      measurementPlot.setAttribute("viewBox", "0 0 350 280");
      measurementPlot.setAttribute("aria-hidden", "true");
      measurementPlot.setAttribute("inert", "");
      document.body.append(measurementPlot);
    }
    measurementPlot.innerHTML = elements;
    elementLabelBoxes.push(...symbolFootprints(measurementPlot));
    const projectedMarks = [
      ...measurementPlot.querySelectorAll(".symmetry-element"),
    ];
    for (const label of pendingHeightLabels) {
      if (!label.externalAxis) continue;
      const mark = projectedMarks
        .find((g) => g.dataset.elementId === label.externalAxis)
        ?.querySelector("[data-symbol-mark]");
      if (mark) {
        const b = mark.getBBox(),
          transform = measurementPlot
            .getCTM()
            .inverse()
            .multiply(mark.getCTM());
        const p = new DOMPoint(
          b.x + b.width / 2,
          b.y + b.height / 2,
        ).matrixTransform(transform);
        label.anchor = [p.x, p.y];
      }
    }
    pendingHeightLabels.sort((a, b) => (a.priority || 0) - (b.priority || 0));
    let visibleHeightCount = 0;
    for (const label of pendingHeightLabels) {
      const markup = heightLabel(
        label.heights,
        label.anchor,
        elementLabelBoxes,
      );
      if (markup) visibleHeightCount++;
      elements += markup;
    }
    $("manual-plot").dataset.hiddenHeights =
      pendingHeightLabels.length - visibleHeightCount;
    $("manual-plot").dataset.insetCount = insetPlan.insets.length;
    $("manual-plot").dataset.insetPlanes = insetPlan.covered.size;
    $("position-plot").innerHTML = position;
    $("element-plot").innerHTML = elements;
    $("manual-plot").innerHTML = elements;
    document
      .querySelectorAll("[data-manual-axis]")
      .forEach((b) =>
        b.classList.toggle("active", +b.dataset.manualAxis === state.axis),
      );
    const unsupported =
      window.CrystalSymbols &&
      state.geometries.some(
        (g) =>
          !insetPlan.covered.has(g._elementId) &&
          !window.CrystalSymbols.describe(g, project, {
            viewDirection: [0, 1, 2].map((i) => (i === pr.d ? 1 : 0)),
            basis: state.basis,
            operations: state.operations,
          }).supported,
      );
    $("manual-plot").dataset.hasFallback = String(unsupported);
    $("element-title").textContent = unsupported
      ? "含几何示意"
      : $("all-elements").checked
        ? "完整元素 · 含边界"
        : "单个元素";
    $("projection-subtitle").textContent =
      `[${[0, 1, 2].map((i) => (i === state.axis ? 1 : 0)).join("")}]`;
    $("height-label").textContent =
      `高度 ${"xyz"[pr.d]} · ${visibleHeightCount < pendingHeightLabels.length ? "悬停查看完整标注" : "分数坐标"}`;
  }
  // 3D drawing uses the same fractional orbits and lattice metric as the projections.
  const canvas = $("scene"),
    ctx = canvas.getContext("2d");
  let cw = 0,
    ch = 0,
    dpr = 1;
  function resize() {
    const r = canvas.getBoundingClientRect();
    cw = r.width;
    ch = r.height;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    state.dirty = true;
  }
  let viewFit = { scale: 1, x: 0, y: 0 };
  function rotate3(p) {
    const v = M.matVec(state.basis, M.sub(p, [0.5, 0.5, 0.5])),
      cy = Math.cos(state.yaw),
      sy = Math.sin(state.yaw),
      cp = Math.cos(state.pitch),
      sp = Math.sin(state.pitch),
      x = cy * v[0] - sy * v[1],
      y = sy * v[0] + cy * v[1];
    return [x, -(cp * v[2] + sp * y), cp * y - sp * v[2]];
  }
  function fitScene() {
    const op = currentOperation(),
      points = state.pointOnly
        ? M.corners.map((p) => p.map((v) => 2 * v - 1))
        : [...M.corners];
    if (!state.example && state.view === "focus")
      for (let i = 0; i <= 24; i++)
        points.push(sampleMotion(op, state.seed, i / 24));
    const q = points.map(rotate3),
      xs = q.map((p) => p[0]),
      ys = q.map((p) => p[1]),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys),
      scale =
        Math.min((cw - 110) / (maxX - minX), (ch - 190) / (maxY - minY)) *
        state.zoom;
    viewFit = {
      scale,
      x: cw * 0.53 - ((minX + maxX) * scale) / 2,
      y: ch * 0.55 - ((minY + maxY) * scale) / 2,
    };
  }
  function project3(p) {
    const q = rotate3(p);
    return [
      viewFit.x + q[0] * viewFit.scale,
      viewFit.y + q[1] * viewFit.scale,
      q[2],
    ];
  }

  function line3(a, b, color, width = 1, dash = []) {
    const p = project3(a),
      q = project3(b);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function ball(p, r, color, alpha = 1) {
    const q = project3(p);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(q[0], q[1], r, 0, Math.PI * 2);
    const gradient = ctx.createRadialGradient(
      q[0] - r * 0.3,
      q[1] - r * 0.35,
      r * 0.05,
      q[0],
      q[1],
      r,
    );
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.25, color);
    gradient.addColorStop(1, color);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = "#ffffffb0";
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  let elementHits = [];
  function arrow3(a, b, color, width = 1.5) {
    line3(a, b, color, width);
    const p = project3(a),
      q = project3(b),
      angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
    ctx.beginPath();
    ctx.moveTo(q[0], q[1]);
    ctx.lineTo(
      q[0] - 7 * Math.cos(angle - 0.4),
      q[1] - 7 * Math.sin(angle - 0.4),
    );
    ctx.lineTo(
      q[0] - 7 * Math.cos(angle + 0.4),
      q[1] - 7 * Math.sin(angle + 0.4),
    );
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function drawElement3(g) {
    const e = g._element,
      active = e.id === state.elementId,
      color = families[familyOf(e)].color;
    const dim = state.elementId && !active && state.view === "focus" ? 0.15 : 1;
    ctx.globalAlpha = dim;
    if (g.type === "plane") {
      const pts = g.polygon.map(project3);
      ctx.beginPath();
      pts.forEach((p, i) =>
        i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
      );
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = active
        ? 0.24
        : state.geometries.length > 35
          ? 0.035
          : 0.09;
      ctx.fill();
      ctx.globalAlpha = active ? 1 : 0.55;
      ctx.strokeStyle = color;
      ctx.lineWidth = active ? 2.4 : 1.1;
      ctx.setLineDash(e.kind === "glide" ? [7, 3] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const center = M.scale(
          g.polygon.reduce(M.add, [0, 0, 0]),
          1 / g.polygon.length,
        ),
        q = project3(center);
      elementHits.push({ id: e.id, type: "plane", points: pts });
      if (active || state.geometries.length < 12) {
        ctx.font = "italic 17px Georgia";
        ctx.fillStyle = color;
        ctx.fillText(e.symbol, q[0] + 5, q[1] - 5);
      }
      if (active && M.norm(g.intrinsic) > 0.001)
        arrow3(center, M.add(center, g.intrinsic), color, 2.4);
    } else if (g.type === "axis") {
      const a = project3(g.segment[0]),
        b = project3(g.segment[1]);
      line3(g.segment[0], g.segment[1], color, active ? 3.2 : 1.7);
      elementHits.push({ id: e.id, type: "axis", points: [a, b] });
      // End-cap polygons are geometric orientation cues; canonical symbols are in the manual view.
      const axis = M.unit(M.matVec(state.basis, g.direction)),
        u = M.unit(
          M.cross(axis, Math.abs(axis[2]) < 0.8 ? [0, 0, 1] : [0, 1, 0]),
        ),
        v = M.cross(axis, u),
        inv = M.inverse3(state.basis),
        r = active ? 0.035 : 0.026,
        n = g.rotationOrder || g.order;
      for (const end of g.segment) {
        const cap = Array.from({ length: n === 2 ? 18 : n }, (_, i) => {
          const t = (i * 2 * Math.PI) / (n === 2 ? 18 : n),
            offset = M.add(
              M.scale(u, Math.cos(t) * r * (n === 2 ? 0.38 : 1)),
              M.scale(v, Math.sin(t) * r),
            );
          return project3(M.add(end, M.matVec(inv, offset)));
        });
        ctx.beginPath();
        cap.forEach((p, i) =>
          i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
        );
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      }
      if (active || state.geometries.length < 15) {
        const q = project3(M.scale(M.add(g.segment[0], g.segment[1]), 0.5));
        ctx.font = "15px Georgia";
        ctx.fillStyle = color;
        ctx.fillText(e.symbol.replace(/_/g, ""), q[0] + 7, q[1] - 6);
      }
    } else {
      const q = project3(g.point);
      ctx.beginPath();
      ctx.arc(q[0], q[1], active ? 7 : 4, 0, Math.PI * 2);
      ctx.fillStyle = "#fffefb";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = active ? 2.3 : 1.3;
      ctx.stroke();
      elementHits.push({ id: e.id, type: "point", points: [q] });
      if (active) {
        ctx.beginPath();
        ctx.arc(q[0], q[1], 12, 0, Math.PI * 2);
        ctx.strokeStyle = color + "55";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  function distanceToSegment(p, a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
        ),
      );
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function pickElement(x, y) {
    let best = null;
    for (const h of elementHits) {
      let distance =
        h.type === "point"
          ? Math.hypot(x - h.points[0][0], y - h.points[0][1])
          : Math.min(
              ...h.points
                .slice(0, h.type === "axis" ? 1 : undefined)
                .map((p, i) =>
                  distanceToSegment(
                    [x, y],
                    p,
                    h.points[(i + 1) % h.points.length],
                  ),
                ),
            );
      if (h.type === "plane") distance += 3;
      if (distance < 9 && (!best || distance < best.distance))
        best = { id: h.id, distance };
    }
    if (best) chooseElement(best.id);
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!state.basis) return;
    fitScene();
    // subtle ground shadow, drawn in screen space and never used as geometry
    const shadow = ctx.createRadialGradient(
      cw * 0.54,
      ch * 0.8,
      5,
      cw * 0.54,
      ch * 0.8,
      cw * 0.24,
    );
    shadow.addColorStop(0, "#6c806813");
    shadow.addColorStop(1, "#6c806800");
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, cw, ch);
    if ($("show-neighbors").checked)
      for (const shift of [
        [-1, 0, 0],
        [1, 0, 0],
        [0, -1, 0],
        [0, 1, 0],
      ])
        for (const [i, j] of M.edges)
          line3(
            M.add(M.corners[i], shift),
            M.add(M.corners[j], shift),
            "#b7c5b548",
            0.7,
          );
    elementHits = [];
    if ($("show-elements").checked) {
      const geometries = state.geometries
        .slice()
        .sort(
          (a, b) =>
            (a.type === "plane" ? -1 : 1) - (b.type === "plane" ? -1 : 1),
        );
      for (const g of geometries) drawElement3(g);
    }
    if (!state.pointOnly)
      for (const [i, j] of M.edges)
        line3(M.corners[i], M.corners[j], "#8eaa9380", 1);
    const origin = [0, 0, 0];
    for (let axis = 0; axis < 3; axis++) {
      const end = [0, 0, 0];
      end[axis] = 1.13;
      line3(origin, end, ["#b27358", "#658975", "#8394a2"][axis], 1.25);
      const q = project3(end);
      ctx.fillStyle = ["#b27358", "#658975", "#8394a2"][axis];
      ctx.font = "italic 16px Georgia";
      ctx.fillText("abc"[axis], q[0] + 5, q[1] + 4);
    }
    const op = currentOperation();
    const trajectory = [];
    for (let i = 0; i <= 60; i++)
      trajectory.push(sampleMotion(op, state.seed, i / 60));
    if (
      state.view === "focus" &&
      (state.selected > 0 || M.norm(op.t) > 0.001)
    ) {
      ctx.beginPath();
      trajectory
        .map(project3)
        .forEach((p, i) =>
          i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
        );
      ctx.strokeStyle = "#d19b6a90";
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    let points = (
      $("show-orbit").checked
        ? state.orbit
        : state.view === "focus"
          ? [{ point: state.seed, opIndex: 0, det: 1 }]
          : []
    ).map((p) => ({
      ...p,
      color: p.opIndex === 0 ? "#d78360" : "#528c79",
      radius: state.orbit.length > 60 ? 4.1 : 8,
    }));
    if (state.example) {
      points = [];
      for (const site of state.example.sites)
        for (const p of M.orbit(site.position, state.operations))
          points.push({
            ...p,
            color: site.color,
            radius: site.element === "O" ? 6.8 : 10,
            element: site.element,
          });
    }
    if ($("show-neighbors").checked) {
      const copies = [];
      for (const shift of [
        [1, 0, 0],
        [0, 1, 0],
      ])
        for (const p of points)
          copies.push({ ...p, point: M.add(p.point, shift), alpha: 0.2 });
      points.push(...copies);
    }
    points.sort((a, b) => project3(b.point)[2] - project3(a.point)[2]);
    for (const p of points) {
      if ($("show-motif").checked && !state.example && !p.alpha) {
        const rotation = state.operations[p.opIndex].R;
        for (let a = 0; a < 3; a++) {
          const v = [0, 0, 0];
          v[a] = 0.075;
          const end = M.add(p.point, M.matVec(rotation, v));
          line3(p.point, end, ["#d58a62", "#5f9d89", "#9c8eae"][a], 1.4);
          ball(end, 2.8, ["#d58a62", "#5f9d89", "#9c8eae"][a], 0.85);
        }
      }
      ball(p.point, p.radius, p.color, p.alpha || 1);
      if ($("show-labels").checked && !p.alpha) {
        const q = project3(p.point);
        ctx.font = "9px monospace";
        ctx.fillStyle = "#768b7a";
        ctx.fillText(
          p.element || p.point.map((v) => v.toFixed(2)).join(","),
          q[0] + 9,
          q[1] - 6,
        );
      }
    }
    if (
      state.view === "focus" &&
      (state.selected > 0 || M.norm(op.t) > 0.001) &&
      !state.example
    ) {
      const moving = sampleMotion(op, state.seed, state.progress),
        q = project3(moving);
      ball(moving, 8, "#d78360");
      if ($("show-motif").checked) {
        for (let axis = 0; axis < 3; axis++) {
          const offset = [0, 0, 0];
          offset[axis] = 0.12;
          const endpoint = sampleMotion(
            op,
            M.add(state.seed, offset),
            state.progress,
          );
          line3(moving, endpoint, ["#d58a62", "#5f9d89", "#9c8eae"][axis], 2.2);
          ball(endpoint, 4, ["#d58a62", "#5f9d89", "#9c8eae"][axis]);
        }
      }

      ctx.beginPath();
      ctx.arc(q[0], q[1], 13, 0, Math.PI * 2);
      ctx.strokeStyle = "#d7836050";
      ctx.stroke();
      const end = M.apply(op, state.seed, false),
        wrapped = M.apply(op, state.seed);
      if (state.progress === 1 && M.norm(M.sub(end, wrapped)) > 0.01) {
        line3(end, wrapped, "#d7836045", 0.8, [2, 5]);
        ball(wrapped, 5, "#d78360", 0.6);
      }
    }
  }
  function frame(t) {
    const dt = Math.min(t - frameTime || 16, 50);
    frameTime = t;
    if (state.spin) {
      state.yaw += dt * 0.00014;
      state.dirty = true;
    }
    if (state.playing) {
      state.progress = Math.min(1, state.progress + dt / 2400);
      if (state.progress >= 1) state.playing = false;
      updateProgress();
      state.dirty = true;
    }
    if (state.dirty) {
      draw();
      state.dirty = false;
    }
    requestAnimationFrame(frame);
  }
  // Generator construction: templates populate editable matrices, never point lists.
  function parseNumber(text) {
    const t = String(text).trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\/[+-]?\d+(?:\.\d*)?)?$/.test(t))
      throw new Error("请输入有效数字或分数，例如 1/4。");
    const parts = t.split("/").map(Number),
      value = parts.length === 2 ? parts[0] / parts[1] : parts[0];
    if (!Number.isFinite(value) || Math.abs(value) > 12)
      throw new Error("坐标／平移需是 −12 到 12 的有限数。");
    return value;
  }
  function templateOperation() {
    const kind = $("element-kind").value,
      axis = +$("element-axis").value,
      n = +$("element-order").value,
      m = +$("element-screw").value,
      glide = $("element-glide").value,
      origin = ["x", "y", "z"].map((x) => parseNumber($("origin-" + x).value));
    let R = M.I.map((r) => r.slice()),
      t = [0, 0, 0];
    if (["rotation", "screw", "rotoinversion"].includes(kind)) {
      if (axis === 3) {
        if (n !== 3) throw new Error("[111] 模板使用三重旋转：请选择 n = 3。");
        R = [
          [0, 0, 1],
          [1, 0, 0],
          [0, 1, 0],
        ];
      } else {
        const templates = {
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
          },
          base = templates[n],
          perm = [(axis + 1) % 3, (axis + 2) % 3, axis];
        R = M.I.map((r) => r.map(() => 0));
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++) R[perm[i]][perm[j]] = base[i][j];
      }
      if (kind === "rotoinversion") R = R.map((r) => r.map((v) => -v));
      if (kind === "screw") {
        if (m >= n) throw new Error("螺距要求 0 < m < n。");
        if (axis === 3) t = [m / n, m / n, m / n];
        else t[axis] = m / n;
      }
    } else if (kind === "inversion") R = M.I.map((r) => r.map((v) => -v));
    else if (kind === "mirror" || kind === "glide") {
      if (axis === 3)
        throw new Error("此模板的面法向支持 a、b、c；斜面可直接编辑矩阵。");
      R[axis][axis] = -1;
      if (kind === "glide") {
        if ("abc".includes(glide)) {
          const j = "abc".indexOf(glide);
          if (j === axis) throw new Error("滑移分量必须位于镜面内。");
          t[j] = 0.5;
        } else if (glide === "n" || glide === "d") {
          t = t.map((_, i) => (i === axis ? 0 : glide === "n" ? 0.5 : 0.25));
        } else throw new Error("请选择 a、b、c、n 或 d 滑移。");
      }
    } else if (kind === "translation") {
      const templates = {
        a1: [1, 0, 0],
        b1: [0, 1, 0],
        c1: [0, 0, 1],
        a: [0.5, 0, 0],
        b: [0, 0.5, 0],
        c: [0, 0, 0.5],
        n: [0.5, 0.5, 0],
        d: [0.25, 0.25, 0],
        I: [0.5, 0.5, 0.5],
        C: [0.5, 0.5, 0],
        R: [2 / 3, 1 / 3, 1 / 3],
      };
      t = templates[glide].slice();
    }
    return { R, t: M.add(t, M.sub(origin, M.matVec(R, origin))) };
  }
  function populateMatrix(op) {
    $("matrix-inputs").innerHTML = op.R.map(
      (r, i) =>
        r
          .map(
            (v, j) =>
              `<input data-r="${i},${j}" value="${v}" aria-label="R ${i + 1}${j + 1}">`,
          )
          .join("") +
        `<input data-t="${i}" value="${M.fraction(op.t[i])}" aria-label="t ${"xyz"[i]}">`,
    ).join("");
  }
  function matrixOperation() {
    const R = M.I.map((r) => r.slice()),
      t = [0, 0, 0];
    document.querySelectorAll("[data-r]").forEach((el) => {
      const [i, j] = el.dataset.r.split(",").map(Number);
      R[i][j] = parseNumber(el.value);
    });
    document
      .querySelectorAll("[data-t]")
      .forEach((el) => (t[+el.dataset.t] = parseNumber(el.value)));
    return { R, t };
  }
  function builderPreview(fromMatrix = false) {
    const plane = ["mirror", "glide"].includes($("element-kind").value);
    [...$("element-axis").options].forEach((o, i) => {
      o.textContent = plane
        ? ["(001) · c*", "(010) · b*", "(100) · a*", "斜面 · 编辑矩阵"][i]
        : ["c · [001]", "b · [010]", "a · [100]", "[111] · 三重轴"][i];
    });
    try {
      const op = fromMatrix ? matrixOperation() : templateOperation();
      if (!fromMatrix) populateMatrix(op);
      $("builder-preview").textContent = M.xyz(op);
      $("builder-error").textContent = "";
    } catch (e) {
      $("builder-error").textContent = e.message;
    }
  }
  function openBuilder() {
    builderEdited = false;
    $("generator-dialog").showModal();
    builderPreview();
  }
  function addGenerator(event) {
    event.preventDefault();
    try {
      const op = builderEdited ? matrixOperation() : templateOperation();
      if (
        !op.R.flat().every(Number.isInteger) ||
        Math.abs(M.determinant(op.R)) !== 1
      )
        throw new Error("R 必须为可逆整数矩阵，det R = ±1。");
      const c = M.classify(op);
      if (![1, 2, 3, 4, 6].includes(c.rotationOrder))
        throw new Error("晶体学旋转阶数只能为 1、2、3、4、6。");
      if (!M.isMetricCompatible(op, state.basis))
        throw new Error(
          "该操作不保持当前晶格度量。请先选择相容晶格（如四方 n=4、六方 n=3/6），或编辑当前基底中的矩阵。",
        );
      if (state.generators.some((g) => M.key(g.op) === M.key(op)))
        throw new Error("这个生成元已在工作台中。");
      const test = M.closure(
        [...state.generators.filter((g) => g.enabled).map((g) => g.op), op],
        { maxOps: 384 },
      );
      if (test.truncated)
        throw new Error(
          "组合闭包超过 384，未加入。请检查平移分母与基底；工作台暂不处理更大的超胞商群。",
        );
      state.generators.push({ op, enabled: true });
      state.selected = test.findIndex((x) => M.key(x) === M.key(op));
      recompute();
      $("generator-dialog").close();
    } catch (e) {
      $("builder-error").textContent = e.message;
    }
  }
  function references() {
    const content = `<h3>从生成元到群</h3><p>显示点集由当前生成元实时闭包后作用于起始点得到。数据库中的 7,388 个操作只作为 230 类、530 个 Hall 设置的参照。有限列表是模常规胞整数平移 ℤ³ 的代表；完整空间群还包含所有整数平移。生成元可拆除、启停、补入；操作乘积采用先右后左。</p><h3>坐标、设置与度量</h3><p>分数坐标列向量：r′ = Rr + t。默认采用唯一轴 b、优先原点选择 2、菱方群优先 H 轴；每个具体设置均显示 Hall 编号。常规胞基底按点群不变度量生成，真实原型使用来源 CIF 参数。平移保留有理数；内禀平移 t∥ = (I+R+⋯+Rⁿ⁻¹)t/n。</p><h3>投影与符号</h3><p>沿晶胞轴作正交投影，c 方向投影中 a 向下、b 向右；斜晶胞也投到垂直于投影轴的平面。空圈表示位置，圈内逗号表示手性反转，数值为实际分数高度。重叠位置合并高度。完整元素由全部闭包操作和有界的整数平移枚举得到，包含只接触晶胞角／棱的元素。共轴／共面操作保留关联，反轴的不同中心分别记录。图中可按类型分层，也可点选单个位置。局部球面投影中的每个圆对应一个明确的三维中心，高度不混合。复杂图版使用计算排版，未声称逐页复刻 ITA 原版。</p><p>实线镜面、滑移虚线及精确分数标签；螺旋沿轴的内禀平移单列。镜映、反演动画中间帧是示意变形，不是群中的连续操作。动画终点保留未折回晶胞的坐标，并以虚线连接等价周期像。</p><h3>范围</h3><p>覆盖 230 类空间群的生成与全部 530 个数据库设置；50 个标准图符由同一个绘图模块生成。图中数量是闭晶胞内的元素位置数（含周期边界副本），不是周期独立元素数。A1 面板提供 10 个经仿射包含验证的指数 2 嵌入，带变基和原点位移，并非完整 A1 子群表。7 个晶体原型使用 AFLOW 原始 CIF；任意点轨道不伪装成真实晶体。用户提供的 ITA6 PDF 为 33 页样本，包含 #26 / #230 的参考表。</p><h3>可解析的入门资料</h3><p><a href="https://www.iucr.org/what-we-do/education/pamphlets/space-group-patterns" target="_blank" rel="noreferrer">IUCr · Space group patterns（HTML 图案教程）↗</a><br><a href="https://www.iucr.org/what-we-do/education/pamphlets/matrices-mappings-and-crystallographic-symmetry" target="_blank" rel="noreferrer">IUCr · Matrices, mappings…（HTML；§3.5 / §5.2）↗</a><br><a href="https://cryst.ehu.es/cryst/help/mat.html" target="_blank" rel="noreferrer">Bilbao MATRIX（操作、内禀平移与元素位置）↗</a><br><a href="https://www.cryst.ehu.es/html/cryst/xml/gen.html" target="_blank" rel="noreferrer">Bilbao GENPOS（XML 输出说明）↗</a><br><a href="https://gemmi.readthedocs.io/en/latest/symmetry.html#groups-of-operations" target="_blank" rel="noreferrer">Gemmi（可执行的 Hall 生成与闭包）↗</a></p><h3>参考</h3><p><a href="https://it.iucr.org/Ac/" target="_blank" rel="noreferrer">International Tables A ↗</a><br><a href="https://it.iucr.org/A1b/" target="_blank" rel="noreferrer">International Tables A1 ↗</a><br><a href="https://symmdb.iucr.org/" target="_blank" rel="noreferrer">IUCr Symmetry Database ↗</a><br><a href="https://spglib.readthedocs.io/en/v2.7.0/api/autodoc/spglib.spg.html" target="_blank" rel="noreferrer">spglib 2.7.0 · BSD-3-Clause ↗</a><br><a href="REFERENCES.md" target="_blank">本地来源与核对记录 ↗</a></p>`;
    $("reference-content").innerHTML =
      content +
      `<h3>B · 倒易空间</h3><p>B* = B⁻ᵀ，不含 2π。晶面法向、倒易星、格心条件和螺旋／滑移消光均从当前操作集合计算。只要 Rᵀh = h 且 h·t ∉ ℤ，便由对称性强制 F(h) = 0。相位视图采用 F = Σ fⱼ exp(2πih·xⱼ)，默认 fⱼ = 1；当前模型相消与系统消光分别标记。</p><p>Ewald 球半径为 1/λ，球心为 −kᵢₙ；满足球面几何仍须有非零结构因子。相对晶胞使用长度单位 u，CIF 原型使用 Å。本轮是 B 卷基础，未覆盖完整结构解析、Patterson 或动力学衍射。</p><p><a href="https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o1v0001/" target="_blank" rel="noreferrer">ITB §1.1 · 官方 HTML ↗</a><br><a href="docs/RECIPROCAL.md" target="_blank">倒易空间约定、公式与来源 ↗</a></p>`;
    $("reference-dialog").showModal();
  }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type })),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // Event routing uses delegated data attributes so every generated row remains interactive.
  $("journey").onclick = (e) => {
    const b = e.target.closest("[data-stage]");
    if (b) setStage(b.dataset.stage);
  };
  $("system-filters").onclick = (e) => {
    const b = e.target.closest("[data-system]");
    if (b) {
      state.filter = b.dataset.system;
      catalog();
    }
  };
  $("catalog").onclick = (e) => {
    const b = e.target.closest("[data-hall]");
    if (b) {
      selectGroup(b.dataset.hall);
      $("catalog-dialog")?.close();
    }
  };
  $("search").oninput = (e) => {
    state.search = e.target.value;
    catalog();
  };
  $("setting").onchange = (e) => selectGroup(e.target.value);
  $("generators").onclick = (e) => {
    const rem = e.target.closest("[data-remove-gen]"),
      sel = e.target.closest("[data-select-gen]");
    if (rem) {
      state.generators.splice(+rem.dataset.removeGen, 1);
      recompute();
    }
    if (sel) {
      const op = state.generators[+sel.dataset.selectGen].op,
        index = state.operations.findIndex((x) => M.key(x) === M.key(op));
      if (index >= 0) selectOperation(index, op);
      else toast("启用这个生成元后可检查它的操作。");
    }
    if (e.target.id === "empty-add") openBuilder();
  };
  $("generators").onchange = (e) => {
    if (e.target.matches("[data-toggle-gen]")) {
      state.generators[+e.target.dataset.toggleGen].enabled = e.target.checked;
      recompute();
    }
  };
  $("operations").onclick = (e) => {
    const b = e.target.closest("[data-operation]");
    if (b) selectOperation(+b.dataset.operation);
  };
  $("prev-op").onclick = () => selectOperation(state.selected - 1);
  $("next-op").onclick = () => selectOperation(state.selected + 1);
  $("restore-generators").onclick = () => selectGroup(state.group.hallNumber);
  $("add-generator").onclick = openBuilder;
  $("generator-form").onsubmit = addGenerator;
  for (const id of [
    "element-kind",
    "element-axis",
    "element-order",
    "element-screw",
    "element-glide",
    "origin-x",
    "origin-y",
    "origin-z",
  ])
    $(id).addEventListener("input", () => {
      builderEdited = false;
      builderPreview();
    });
  $("matrix-inputs").oninput = () => {
    builderEdited = true;
    builderPreview(true);
  };
  $("play").onclick = () => {
    if (state.view !== "focus") setSceneView("focus");
    if (!state.playing) {
      if (state.progress >= 1) state.progress = 0;
      state.playing = true;
    } else state.playing = false;
    updateProgress();
  };
  $("progress").oninput = (e) => {
    state.progress = e.target.value / 1000;
    state.playing = false;
    updateProgress();
    state.dirty = true;
  };
  for (const axis of ["x", "y", "z"])
    $("seed-" + axis).onchange = () => {
      const values = ["x", "y", "z"].map((a) => Number($("seed-" + a).value));
      if (values.some((v) => !Number.isFinite(v))) return;
      state.seed = M.wrapVector(values);
      updateSeedInputs();
      recompute();
    };
  document.querySelector(".integer-translations").onclick = (e) => {
    const b = e.target.closest("[data-translation]");
    if (!b) return;
    const op = M.identity();
    op.t[+b.dataset.translation] = 1;
    selectOperation(0, op);
    setSceneView("focus");
    state.progress = 0;
    state.playing = true;
    updateProgress();
  };
  $("random-seed").onclick = () => {
    state.seed = [0, 0, 0].map(
      () => Math.round((0.1 + Math.random() * 0.8) * 100) / 100,
    );
    updateSeedInputs();
    recompute();
  };
  $("projection-axis").onclick = (e) => {
    const b = e.target.closest("[data-axis]");
    if (!b) return;
    state.axis = +b.dataset.axis;
    document
      .querySelectorAll("[data-axis]")
      .forEach((x) => x.classList.toggle("active", x === b));
    renderProjections();
  };
  $("symbol-scale").oninput = (e) => {
    state.symbolScale = Number(e.target.value) / 100;
    $("symbol-scale-value").value = e.target.value + "%";
    renderProjections();
  };
  $("wide-view").onclick = () => {
    const wide = document.querySelector(".workspace").classList.toggle("wide");
    $("wide-view").textContent = wide ? "收起 ↙" : "宽幅 ↗";
    $("wide-view").setAttribute("aria-pressed", String(wide));
    requestAnimationFrame(() => {
      resize();
      renderProjections();
    });
  };
  $("all-elements").onchange = () => {
    if (!$("all-elements").checked) setSceneView("focus");
    else if (state.view === "focus") setSceneView("projection");
    state.geometries = elementGeometries(currentOperation());
    renderProjections();
    state.dirty = true;
  };
  $("spin").onclick = () => {
    state.spin = !state.spin;
    $("spin").classList.toggle("active", state.spin);
    $("spin").setAttribute("aria-pressed", String(state.spin));
  };
  $("reset-camera").onclick = () => {
    state.yaw = -0.62;
    state.pitch = 0.46;
    state.zoom = 1;
    state.dirty = true;
  };
  $("fullscreen").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.querySelector(".stage").requestFullscreen();
    } catch {
      toast("当前浏览器不支持全屏。");
    }
  };
  for (const id of [
    "show-elements",
    "show-neighbors",
    "show-labels",
    "show-motif",
    "show-orbit",
  ])
    $(id).onchange = () => (state.dirty = true);
  canvas.addEventListener("pointerdown", (e) => {
    drag = {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    state.yaw += (e.clientX - drag.x) * 0.007;
    state.pitch = Math.max(
      -1.5,
      Math.min(1.5, state.pitch + (e.clientY - drag.y) * 0.007),
    );
    drag = {
      ...drag,
      x: e.clientX,
      y: e.clientY,
      moved:
        drag.moved ||
        Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4,
    };
    state.dirty = true;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (drag && !drag.moved) {
      const r = canvas.getBoundingClientRect();
      pickElement(e.clientX - r.left, e.clientY - r.top);
    }
    drag = null;
  });
  canvas.addEventListener("pointercancel", () => (drag = null));
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      state.zoom = Math.max(
        0.45,
        Math.min(1.8, state.zoom * Math.exp(-e.deltaY * 0.001)),
      );
      state.dirty = true;
    },
    { passive: false },
  );
  canvas.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      state.yaw +=
        e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0;
      state.pitch +=
        e.key === "ArrowUp" ? 0.1 : e.key === "ArrowDown" ? -0.1 : 0;
      state.dirty = true;
    }
  });
  $("example").innerHTML =
    '<option value="">抽象一般位置</option>' +
    L.examples
      .map(
        (e) =>
          `<option value="${e.id}">${esc(e.formula)} · ${esc(e.name)} #${e.number}</option>`,
      )
      .join("");
  $("example").onchange = (e) => {
    const example = L.examples.find((x) => x.id === e.target.value);
    state.example = example || null;
    if (example) {
      state.stage = "atlas";
      state.example = example;
      selectGroup(example.hallNumber, true);
      setSceneView("structure");
    } else recompute();
  };
  $("relations-panel").onclick = (e) => {
    const b = e.target.closest("[data-relation-hall]");
    if (b) selectGroup(b.dataset.relationHall);
  };
  function enlargeProjection(id) {
    const target = $(id),
      dialog = $("projection-dialog");
    $("large-projection").innerHTML = target.innerHTML;
    $("large-projection-title").textContent =
      id === "position-plot" ? "一般位置投影" : "对称元素投影";
    $("large-projection-caption").textContent =
      `${state.group.full} · Hall ${state.group.hallNumber} · 沿 ${"abc"[state.axis]} · ${state.custom ? "自定义生成元" : "标准生成元"}`;
    dialog.showModal();
  }
  $("position-plot").onclick = () => enlargeProjection("position-plot");
  $("element-plot").onclick = () => enlargeProjection("element-plot");
  $("references-open").onclick = references;
  $("projection-note").onclick = references;
  for (const b of document.querySelectorAll(".close-dialog"))
    b.onclick = () => b.closest("dialog").close();
  for (const dialog of document.querySelectorAll("dialog"))
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          dialog.close();
      }
    });
  $("export-element-svg").onclick = () =>
    download(
      `elements-hall-${state.group.hallNumber}-${"abc"[state.axis]}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 310"><rect width="350" height="310" fill="#fffefb"/>${$("manual-plot").innerHTML}<text x="175" y="292" text-anchor="middle" font-size="9" fill="#222">${esc(state.group.full)} · Hall ${state.group.hallNumber} · along ${"abc"[state.axis]} · boundary-inclusive</text></svg>`,
      "image/svg+xml",
    );
  $("export-json").onclick = () =>
    download(
      `symmetry-hall-${state.group.hallNumber}.json`,
      JSON.stringify(
        {
          convention:
            "fractional column vectors; (R|t)r=Rr+t; operations modulo Z^3",
          reference: {
            number: state.group.number,
            hallNumber: state.group.hallNumber,
            hall: state.group.hall,
            choice: state.group.choice,
          },
          basis: state.basis,
          generators: state.generators,
          operations: state.operations,
          truncated: state.operations.truncated,
          elementConvention: state.inventory.convention,
          elements: state.inventory.elements.map((e) => ({
            id: e.id,
            type: e.type,
            kind: e.kind,
            symbol: e.symbol,
            point: e.point,
            direction: e.direction,
            normal: e.normal,
            operationIndices: e.operationIndices,
            contactOnly: e.primary.contactOnly,
          })),
          seed: state.seed,
          orbit: state.orbit,
        },
        null,
        2,
      ),
      "application/json",
    );
  $("export-svg").onclick = () =>
    download(
      `projection-hall-${state.group.hallNumber}-${"abc"[state.axis]}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 350 310"><rect width="350" height="310" fill="#fdfdf9"/>${$("position-plot").innerHTML}<text x="175" y="290" text-anchor="middle" font-size="10" fill="#657b6d">${state.custom ? "Custom / reference " : ""}Hall ${state.group.hallNumber} · ${esc(state.group.full)} · along ${"abc"[state.axis]}</text></svg>`,
      "image/svg+xml",
    );
  $("scene-mode").onclick = (e) => {
    const b = e.target.closest("[data-view]");
    if (b) setSceneView(b.dataset.view);
  };
  $("element-filters").onclick = (e) => {
    const b = e.target.closest("[data-layer]");
    if (!b) return;
    const key = b.dataset.layer;
    if (key === "all") state.layers = new Set(Object.keys(families));
    else if (e.shiftKey) {
      state.layers = new Set([key]);
    } else {
      if (state.layers.has(key)) state.layers.delete(key);
      else state.layers.add(key);
    }
    updateElementVisibility();
  };
  $("element-filters").ondblclick = (e) => {
    const b = e.target.closest("[data-layer]");
    if (b && b.dataset.layer !== "all") {
      state.layers = new Set([b.dataset.layer]);
      updateElementVisibility();
    }
  };
  $("element-list").onclick = (e) => {
    const b = e.target.closest("[data-select-element]");
    if (b) chooseElement(b.dataset.selectElement);
  };
  $("element-list").ondblclick = (e) => {
    const b = e.target.closest("[data-select-element]");
    if (b) chooseElement(b.dataset.selectElement, true);
  };
  $("selected-element-info").onclick = (e) => {
    if (e.target.id === "isolate-element") setSceneView("focus");
  };
  $("clear-element").onclick = () => {
    state.elementId = null;
    if (state.view === "focus") setSceneView("structure");
    updateElementVisibility();
  };
  $("manual-plot").onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      const g = e.target.closest("[data-element-id]");
      if (g) {
        e.preventDefault();
        chooseElement(g.dataset.elementId);
      }
    }
  };
  $("manual-plot").onclick = (e) => {
    const g = e.target.closest("[data-element-id]");
    if (g) chooseElement(g.dataset.elementId);
  };
  $("motion-options").onclick = (e) => {
    const b = e.target.closest("[data-motion]");
    if (!b) return;
    state.motion = b.dataset.motion;
    document
      .querySelectorAll("[data-motion]")
      .forEach((x) => x.classList.toggle("active", x === b));
    setSceneView("focus");
    state.progress = 0;
    state.playing = true;
    updateProgress();
  };
  $("manual-axis").onclick = (e) => {
    const b = e.target.closest("[data-manual-axis]");
    if (!b) return;
    state.axis = +b.dataset.manualAxis;
    document
      .querySelectorAll("[data-axis]")
      .forEach((x) =>
        x.classList.toggle("active", +x.dataset.axis === state.axis),
      );
    renderProjections();
  };
  $("symbol-legend").onclick = () => {
    const entries = CrystalSymbols.legend ? CrystalSymbols.legend() : [];
    $("symbol-gallery").innerHTML = entries
      .map(
        (e) =>
          `<div class="symbol-card">${e.svg}<div class="symbol-name">${hm(e.label || e.symbol || e.id)}</div><small>${esc({ rotation: "旋转轴", screw: "螺旋轴", inversion: "反演", rotoinversion: "反轴", composite: "轴与反演", plane: "面", parallel: "平行投影", inclined: "倾斜投影" }[e.category] || e.category || "")}</small></div>`,
      )
      .join("");
    $("legend-dialog").showModal();
  };
  const params = new URLSearchParams(location.hash.slice(1));
  if (stages.some(([x]) => x === params.get("stage")))
    state.stage = params.get("stage");
  selectGroup(byHall.has(+params.get("hall")) ? +params.get("hall") : 81);
  new ResizeObserver(resize).observe(canvas);
  resize();
  requestAnimationFrame(frame);
  // Read-only inspector for scientific checks, no cached point datasets.
  window.SymmetryAtelier = {
    getState: () => ({
      stage: state.stage,
      hall: state.group.hallNumber,
      generators: state.generators.map((g) => ({
        enabled: g.enabled,
        op: cloneOp(g.op),
      })),
      operations: state.operations.map(cloneOp),
      orbit: state.orbit.map((p) => ({ ...p })),
      basis: state.basis,
      selected: state.selected,
      pointOnly: state.pointOnly,
      currentOperation: cloneOp(currentOperation()),
      movingPoint: sampleMotion(currentOperation(), state.seed, state.progress),
      seed: state.seed.slice(),
      motion: state.motion,
      elementId: state.elementId,
      elements: state.inventory?.elements.map((e) => ({
        id: e.id,
        type: e.type,
        kind: e.kind,
        symbol: e.symbol,
        point: e.point,
        operationIndices: e.operationIndices,
      })),
      view: state.view,
    }),
    selectGroup,
    setStage,
  };
})();
