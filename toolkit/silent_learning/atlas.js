/* Coordinates are actual neuron values, never a fitted or label-driven projection.
 * Scales stay fixed as parameters move. The output coordinates are raw logits
 * on [-12, 12]; outward triangles explicitly mark values outside that window.
 */
const COLORS = ['#8b9d80', '#bd846b'];
const INK = '#454b42';
const FAINT = '#d8d9cf';
const TAU = Math.PI * 2;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));

const DEFAULT_PAIRS = {
  mlp: [[0, 1], [0, 1], [0, 1], [0, 1]],
  cnn: [[19, 26], [14, 50], [4, 13], [0, 1]],
  rnn: [[0, 9], [0, 1], [0, 1], [0, 1]],
  gnn: [[0, 1], [0, 1], [0, 1], [0, 1]]
};

function coordinatePairs(length, first) {
  if (length < 2) return [[0, 0]];
  const result = [first.map(x => Math.min(x, length - 1))];
  for (let i = 0; i < length; i++) {
    const candidate = [i, (i + 1) % length];
    if (!result.some(pair => pair[0] === candidate[0] && pair[1] === candidate[1])) result.push(candidate);
  }
  return result;
}

export function createAtlas(canvas, { onSample = () => {}, onChange = () => {} } = {}) {
  const context = canvas.getContext('2d');
  let engine = null;
  let sampleRepresentations = [];
  let current = null;
  let lattice = [];
  let choices = [];
  let chosen = [0, 0, 0, 0];
  let panels = [];
  let hits = [];
  let hovered = -1;
  let selected = -1;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let dirty = true;
  let cachedKind = null;
  canvas.setAttribute('aria-label', '同一样本在四个网络阶段中的实际坐标。点击样本以追踪，点击每幅图右上角切换所显示的坐标对。');
  canvas.setAttribute('role', 'application');

  function axes() {
    return choices.map((pairs, stage) => pairs[chosen[stage] % pairs.length]);
  }

  function expose() {
    canvas.dataset.axes = JSON.stringify(axes());
    canvas.dataset.scales = JSON.stringify(panels.map(panel => panel.range));
    canvas.dataset.selected = String(selected);
    canvas.dataset.hovered = String(hovered);
    canvas.dataset.sampleCount = String(sampleRepresentations.length);
    canvas.dataset.projection = 'actual-coordinates';
  }

  function update(nextEngine, selectedIndex = -1) {
    if (!nextEngine || typeof nextEngine.represent !== 'function') return;
    engine = nextEngine;
    sampleRepresentations = engine.samples.map(sample => engine.represent(sample.input));
    current = engine.represent(engine.input);
    selected = Number.isInteger(selectedIndex) && selectedIndex >= 0 && selectedIndex < engine.samples.length ? selectedIndex : -1;
    if (cachedKind !== engine.kind || !choices.length) {
      choices = current.map((vector, stage) => stage === 3 ? [[0, 1]] : coordinatePairs(vector.length, DEFAULT_PAIRS[engine.kind][stage]));
      chosen = [0, 0, 0, 0];
      cachedKind = engine.kind;
      hovered = -1;
    }
    lattice = [];
    if (engine.kind === 'mlp') {
      for (let row = 0; row < 9; row++) for (let col = 0; col < 9; col++) {
        lattice.push(engine.represent([-1 + col / 4, -1 + row / 4]));
      }
    }
    dirty = true;
    expose();
  }

  function layout() {
    const rect = canvas.getBoundingClientRect();
    const nextWidth = rect.width;
    const nextHeight = rect.height;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    if (nextWidth === width && nextHeight === height && ratio === pixelRatio) return;
    width = nextWidth;
    height = nextHeight;
    pixelRatio = ratio;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    // A short strip stays a four-stage chain, even on a narrow viewport.
    const columns = height > 200 && width / height < 2 ? 2 : 4;
    const rows = columns === 2 ? 2 : 1;
    const cellWidth = width / columns;
    const cellHeight = height / rows;
    panels = Array.from({ length: 4 }, (_, stage) => {
      const left = stage % columns * cellWidth;
      const top = Math.floor(stage / columns) * cellHeight;
      const side = clamp(cellWidth * .09, 7, 22);
      const header = clamp(cellHeight * .22, 26, 37);
      const bottom = clamp(cellHeight * .09, 8, 18);
      const controlSize = cellWidth < 75 ? 18 : cellWidth < 130 ? 22 : 25;
      const innerWidth = Math.max(1, cellWidth - side * 2);
      const innerHeight = Math.max(1, cellHeight - header - bottom);
      const range = stage === 3 ? [-12, 12] : stage === 0 && engine?.kind === 'cnn' ? [0, 1] : [-1, 1];
      return {
        stage, left, top, cellWidth, cellHeight,
        x: left + side, y: top + header, w: innerWidth, h: innerHeight,
        control: { x: left + cellWidth - side - controlSize, y: top + 2, w: controlSize, h: controlSize },
        range
      };
    });
    canvas.dataset.columns = String(columns);
    dirty = true;
  }

  function point(representation, panel) {
    const pair = choices[panel.stage][chosen[panel.stage]];
    const values = representation[panel.stage];
    const a = Number(values[pair[0]]) || 0;
    const b = Number(values[pair[1]]) || 0;
    const [low, high] = panel.range;
    const u = (a - low) / (high - low);
    const v = (b - low) / (high - low);
    return { x: panel.x + clamp(u, 0, 1) * panel.w, y: panel.y + (1 - clamp(v, 0, 1)) * panel.h, overflow: u < 0 || u > 1 || v < 0 || v > 1, dx: u < 0 ? -1 : u > 1 ? 1 : 0, dy: v < 0 ? 1 : v > 1 ? -1 : 0 };
  }

  function line(x1, y1, x2, y2, stroke, thickness = 1) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.strokeStyle = stroke;
    context.lineWidth = thickness;
    context.stroke();
  }

  function symbol(p, target, radius, fill, stroke, dashed = false) {
    context.beginPath();
    if (target) context.rect(p.x - radius, p.y - radius, radius * 2, radius * 2);
    else context.arc(p.x, p.y, radius * 1.12, 0, TAU);
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = 1;
      context.setLineDash(dashed ? [1.4, 1.4] : []);
      context.stroke();
      context.setLineDash([]);
    }
  }

  function overflowMark(p, color) {
    if (!p.overflow) return;
    const angle = Math.atan2(p.dy, p.dx);
    context.save();
    context.translate(p.x, p.y);
    context.rotate(angle);
    context.beginPath();
    context.moveTo(5, 0);
    context.lineTo(-2, -3);
    context.lineTo(-2, 3);
    context.closePath();
    context.fillStyle = color;
    context.fill();
    context.restore();
  }

  function frame(panel) {
    const { x, y, w, h, stage, range } = panel;
    // The repeated four-dot glyph identifies position in the chain without text.
    const compact = panel.cellWidth < 130;
    const glyphStep = panel.cellWidth < 75 ? 4 : compact ? 5.5 : 8;
    const glyphX = x + 1;
    const glyphY = panel.top + 2 + panel.control.h / 2;
    for (let i = 0; i < 4; i++) {
      if (i) line(glyphX + (i - 1) * glyphStep, glyphY, glyphX + i * glyphStep, glyphY, FAINT, 0.8);
      context.beginPath();
      context.arc(glyphX + i * glyphStep, glyphY, i === stage ? (compact ? 2.2 : 3) : (compact ? 1.1 : 1.7), 0, TAU);
      context.fillStyle = i === stage ? INK : FAINT;
      context.fill();
    }
    if (stage === 3) {
      context.beginPath();
      context.moveTo(x, y + h); context.lineTo(x + w, y); context.lineTo(x + w, y + h); context.closePath();
      context.fillStyle = '#8b9d800c'; context.fill();
      context.beginPath();
      context.moveTo(x, y + h); context.lineTo(x, y); context.lineTo(x + w, y); context.closePath();
      context.fillStyle = '#bd846b0c'; context.fill();
      context.setLineDash([3, 5]);
      line(x, y + h, x + w, y, '#9b9f9380', 1);
      context.setLineDash([]);
    }
    const zero = (0 - range[0]) / (range[1] - range[0]);
    line(x, y + h * (1 - zero), x + w, y + h * (1 - zero), FAINT, 0.65);
    line(x + w * zero, y, x + w * zero, y + h, FAINT, 0.65);
    for (const [px, py, dx, dy] of [[x, y + h, 1, -1], [x + w, y, -1, 1]]) {
      line(px, py, px + dx * 4, py, '#bfc4b7', 0.7);
      line(px, py, px, py + dy * 4, '#bfc4b7', 0.7);
    }
    if (stage !== 3 && choices[stage].length > 1) {
      const control = panel.control;
      const cx = control.x + control.w / 2, cy = control.y + control.h / 2;
      const scale = control.w / 25;
      context.strokeStyle = '#c5c9bd'; context.lineWidth = 0.8;
      context.beginPath(); context.roundRect(control.x, control.y, control.w, control.h, 5); context.stroke();
      line(cx - 7 * scale, cy + 5 * scale, cx + 7 * scale, cy + 5 * scale, '#a7ad9f', 1);
      line(cx - 7 * scale, cy + 5 * scale, cx - 7 * scale, cy - 6 * scale, '#a7ad9f', 1);
      const pair = choices[stage][chosen[stage]];
      const dimensions = current[stage].length;
      context.beginPath(); context.arc(cx + (-4 + 10 * pair[0] / Math.max(1, dimensions - 1)) * scale, cy + 5 * scale, 2.2 * scale, 0, TAU);
      context.fillStyle = COLORS[0]; context.fill();
      context.beginPath(); context.arc(cx - 7 * scale, cy + (2 - 8 * pair[1] / Math.max(1, dimensions - 1)) * scale, 2.2 * scale, 0, TAU);
      context.fillStyle = COLORS[1]; context.fill();
    }
  }

  function drawLattice(panel) {
    if (panel.stage === 3 || !lattice.length) return;
    context.strokeStyle = '#adb7a45c';
    context.lineWidth = 0.65;
    for (let direction = 0; direction < 2; direction++) {
      for (let i = 0; i < 9; i++) {
        context.beginPath();
        for (let j = 0; j < 9; j++) {
          const p = point(lattice[direction ? j * 9 + i : i * 9 + j], panel);
          if (j === 0) context.moveTo(p.x, p.y); else context.lineTo(p.x, p.y);
        }
        context.stroke();
      }
    }
  }

  function highlight(representation, target, isCurrent) {
    if (!representation) return;
    const points = panels.map(panel => point(representation, panel));
    context.beginPath();
    points.forEach((p, i) => i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y));
    context.strokeStyle = isCurrent ? '#747d6e65' : '#747d6e38';
    context.lineWidth = 1;
    context.setLineDash(isCurrent ? [2, 4] : [1, 5]);
    context.stroke();
    context.setLineDash([]);
    for (const [index, p] of points.entries()) {
      const markerScale = clamp(panels[index].cellWidth / 135, .66, 1);
      context.beginPath(); context.arc(p.x, p.y, (isCurrent ? 7 : 6) * markerScale, 0, TAU);
      context.strokeStyle = isCurrent ? INK : '#727b69'; context.lineWidth = isCurrent ? 1.3 : 1; context.stroke();
      // The editable query has no independently verified label. Keep it neutral.
      if (isCurrent) {
        context.beginPath(); context.arc(p.x, p.y, 2.3 * markerScale, 0, TAU);
        context.fillStyle = INK; context.fill();
      } else symbol(p, target, 3 * markerScale, COLORS[target], '#faf9f3');
      overflowMark(p, INK);
    }
  }

  function draw() {
    layout();
    if (!dirty || !engine || !current || !width || !height) return;
    // A model switch changes the input range even when the canvas size does not.
    panels.forEach(panel => { panel.range = panel.stage === 3 ? [-12, 12] : panel.stage === 0 && engine.kind === 'cnn' ? [0, 1] : [-1, 1]; });
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    hits = [];
    for (const panel of panels) {
      frame(panel);
      drawLattice(panel);
      for (let index = 0; index < sampleRepresentations.length; index++) {
        const sample = engine.samples[index];
        const p = point(sampleRepresentations[index], panel);
        const test = sample.split === 'test';
        const markerScale = clamp(panel.cellWidth / 135, .66, 1);
        symbol(p, sample.target, (test ? 3 : 2.5) * markerScale, test ? '#faf9f3' : COLORS[sample.target] + 'c9', COLORS[sample.target], test);
        overflowMark(p, COLORS[sample.target]);
        hits.push({ ...p, index, stage: panel.stage });
      }
    }
    if (hovered >= 0 && hovered !== selected && sampleRepresentations[hovered]) highlight(sampleRepresentations[hovered], engine.samples[hovered].target, false);
    highlight(current, engine.selectedTarget, true);
    expose();
    dirty = false;
  }

  function local(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function controlAt(p) {
    return panels.find(panel => panel.stage !== 3 && choices[panel.stage]?.length > 1 && p.x >= panel.control.x - 5 && p.x <= panel.control.x + panel.control.w + 5 && p.y >= panel.control.y - 5 && p.y <= panel.control.y + panel.control.h + 5);
  }

  function sampleAt(p) {
    let nearest = null;
    let distance = 9 ** 2;
    for (const hit of hits) {
      const d = (hit.x - p.x) ** 2 + (hit.y - p.y) ** 2;
      if (d < distance) { nearest = hit; distance = d; }
    }
    return nearest;
  }

  function move(event) {
    const p = local(event);
    const control = controlAt(p);
    const next = control ? -1 : sampleAt(p)?.index ?? -1;
    canvas.style.cursor = control || next >= 0 ? 'pointer' : 'default';
    if (hovered !== next) { hovered = next; dirty = true; draw(); }
  }

  function leave() {
    if (hovered !== -1) { hovered = -1; dirty = true; draw(); }
    canvas.style.cursor = 'default';
  }

  function click(event) {
    const p = local(event);
    const panel = controlAt(p);
    if (panel) {
      chosen[panel.stage] = (chosen[panel.stage] + 1) % choices[panel.stage].length;
      dirty = true;
      draw();
      onChange();
      return;
    }
    const hit = sampleAt(p);
    if (hit) onSample(hit.index);
  }

  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('click', click);
  return {
    update,
    draw,
    invalidate() { dirty = true; },
    destroy() {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('click', click);
    }
  };
}
