/* Crystallographic affine geometry. Fractional coordinates are column vectors.
 * Algebra is modulo Z^3 unless explicitly unwrapped; geometry is never wrapped.
 * Intrinsic translation and fixed-set construction follow IUCr, Matrices,
 * mappings and crystallographic symmetry, §5.2 (2002), equations 5.2.5–5.2.8.
 * https://www.iucr.org/what-we-do/education/pamphlets/matrices-mappings-and-crystallographic-symmetry
 * Geometry terminology: IUCr nomenclature report (1989), doi:10.1107/S0108767388010456.
 */
(function (root) {
  'use strict';
  const EPS = 1e-8;
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const clean = x => Math.abs(x) < EPS ? 0 : x;
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const scale = (a, s) => a.map(v => v * s);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const norm = a => Math.sqrt(dot(a, a));
  const unit = a => norm(a) < EPS ? [0, 0, 0] : scale(a, 1 / norm(a));
  const matVec = (R, v) => R.map(row => dot(row, v));
  const transpose = R => I.map((_, i) => R.map(row => row[i]));
  const matMul = (A, B) => A.map(row => transpose(B).map(col => dot(row, col)));
  const matrixEqual = (A, B) => A.every((r, i) => r.every((v, j) => Math.abs(v - B[i][j]) < EPS));
  const wrap = x => { const r = x - Math.floor(x); return r > 1-EPS || r < EPS ? 0 : r; };
  const wrapVector = p => p.map(wrap);
  const identity = () => ({R: I.map(row => row.slice()), t: [0, 0, 0]});
  function determinant(A) { return dot(A[0], cross(A[1], A[2])); }
  function inverse3(A) {
    const d = determinant(A);
    if (Math.abs(d) < EPS) throw new Error('Singular basis');
    return transpose([cross(A[1], A[2]), cross(A[2], A[0]), cross(A[0], A[1])]).map(row => scale(row, 1/d));
  }
  function apply(op, p, wrapped = true) {
    const q = add(matVec(op.R, p), op.t);
    return wrapped ? wrapVector(q) : q;
  }
  function compose(a, b, wrapped = true) {
    const t = add(matVec(a.R, b.t), a.t);
    return {R: matMul(a.R, b.R), t: wrapped ? wrapVector(t) : t};
  }
  // spglib/ITA conventional settings have translations on the 1/24 grid.
  // Keep arbitrary user coordinates separate from operation keys.
  function key(op) {
    return op.R.flat().map(v => Math.round(v)).join(',') + '|' + op.t.map(v => {
      const n = wrap(v)*24;
      return Math.abs(n-Math.round(n)) < EPS ? Math.round(n) : n.toFixed(8);
    }).join(',');
  }
  const pointKey = p => wrapVector(p).map(v => v.toFixed(7)).join(',');
  function fraction(v) {
    if (!Number.isFinite(v)) return '—';
    if (Math.abs(v) < EPS) return '0';
    const nearest = Math.round(v);
    if (Math.abs(v-nearest) < EPS) return String(nearest);
    const sign = v < 0 ? '-' : '', value = Math.abs(v), maxDenominator = 1e6;
    // First sufficiently accurate continued-fraction convergent: simple
    // crystallographic fractions stay simple despite floating-point noise.
    // The bound prevents formatting a binary float as an enormous exact ratio.
    let x = value, n0 = 0, n1 = 1, d0 = 1, d1 = 0;
    const format = (n, d) => sign + (d === 1 ? String(n) : n + '/' + d);
    for (let iteration = 0; iteration < 40; iteration++) {
      const a = Math.floor(x), n2 = a*n1+n0, d2 = a*d1+d0;
      if (d2 > maxDenominator || !Number.isSafeInteger(n2)) {
        const k = d1 ? Math.floor((maxDenominator-d0)/d1) : 0;
        const n = k*n1+n0, d = k*d1+d0;
        if (d > 0 && Number.isSafeInteger(n) && Math.abs(value-n/d) < EPS) return format(n,d);
        break;
      }
      if (Math.abs(value-n2/d2) < EPS) return format(n2,d2);
      [n0,n1,d0,d1] = [n1,n2,d1,d2];
      const remainder = x-a;
      if (remainder === 0) break;
      x = 1/remainder;
    }
    // Keep fallback parseable by the editable matrix inputs. Twelve decimal
    // places retain the EPS tolerance without introducing an arbitrary ratio.
    return v.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  }
  function xyz(op) {
    return op.R.map((row, i) => {
      const terms = [];
      row.forEach((v, j) => {
        if (Math.abs(v) > EPS) terms.push((v < 0 ? '-' : terms.length ? '+' : '') + (Math.abs(v) === 1 ? '' : fraction(Math.abs(v))) + 'xyz'[j]);
      });
      if (Math.abs(op.t[i]) > EPS) terms.push((op.t[i] < 0 ? '-' : terms.length ? '+' : '') + fraction(Math.abs(op.t[i])));
      return terms.join('') || '0';
    }).join(', ');
  }
  function closure(generators, options = 384) {
    const limit = Math.max(1, Math.floor(typeof options === 'number' ? options : options.maxOps || 384));
    const out = [identity()], seen = new Set([key(out[0])]);
    for (let i = 0; i < out.length; i++) for (const g of generators) {
      const next = compose(out[i], g), k = key(next);
      if (next.R.flat().some(v => !Number.isFinite(v) || Math.abs(v) > 1e6) || next.t.some(v => !Number.isFinite(v))) {
        out.truncated = true; return out;
      }
      if (!seen.has(k)) {
        if (out.length >= limit) { out.truncated = true; return out; }
        seen.add(k); out.push(next);
      }
    }
    out.truncated = false;
    return out;
  }
  function orbit(point, operations) {
    const seen = new Set(), out = [];
    operations.forEach((op, opIndex) => {
      const p = apply(op, point), k = pointKey(p);
      if (!seen.has(k)) { seen.add(k); out.push({point: p, opIndex, det: determinant(op.R)}); }
    });
    return out;
  }
  function matrixOrder(R) {
    let p = I;
    for (let n = 1; n <= 12; n++) { p = matMul(p, R); if (matrixEqual(p, I)) return n; }
    throw new Error('Matrix is not a finite crystallographic operation');
  }
  function solve(A, b = [0, 0, 0]) {
    const M = A.map((r, i) => r.concat(b[i]));
    const pivots = [];
    let row = 0;
    for (let c = 0; c < 3 && row < 3; c++) {
      let best = row;
      for (let r = row+1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
      if (Math.abs(M[best][c]) < EPS) continue;
      [M[best], M[row]] = [M[row], M[best]];
      const pivot = M[row][c]; M[row] = M[row].map(v => v/pivot);
      for (let r = 0; r < 3; r++) if (r !== row) {
        const f = M[r][c]; M[r] = M[r].map((v, j) => clean(v-f*M[row][j]));
      }
      pivots.push(c); row++;
    }
    if (M.some(r => r.slice(0, 3).every(v => Math.abs(v) < EPS) && Math.abs(r[3]) > EPS)) return null;
    const point = [0, 0, 0]; pivots.forEach((p, r) => { point[p] = clean(M[r][3]); });
    const nullspace = [];
    for (let c = 0; c < 3; c++) if (!pivots.includes(c)) {
      const v = [0, 0, 0]; v[c] = 1;
      pivots.forEach((p, r) => { v[p] = clean(-M[r][c]); }); nullspace.push(v);
    }
    return {point, nullspace, rank: row};
  }
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  function primitive(v) {
    // A fixed crystallographic 1/24 grid belongs to conventional translations,
    // not to nullspace directions in an arbitrary unimodular cell basis.
    // Clear the actual rational denominators before reducing to primitive form.
    const ratios = v.map(x => {
      const text = fraction(x);
      if (text.includes('/')) return text.split('/').map(Number);
      const digits = (text.split('.')[1] || '').length;
      const denominator = 10**digits;
      return [Math.round(Number(text)*denominator), denominator];
    });
    const denominator = ratios.reduce((a, [,b]) => a/gcd(a,b)*b, 1);
    let p = ratios.map(([n,d]) => n*(denominator/d));
    if (!Number.isSafeInteger(denominator) || p.some(x => !Number.isSafeInteger(x))) {
      throw new Error('Cannot represent this cell direction with exact integer coordinates');
    }
    const d = p.reduce((a, b) => gcd(Math.abs(a), Math.abs(b)), 0) || 1;
    p = p.map(x => x/d);
    if ((p.find(x => x !== 0) || 1) < 0) p = scale(p, -1);
    return p.map(clean);
  }
  function classify(op) {
    const order = matrixOrder(op.R), det = Math.round(determinant(op.R));
    let v = op.t.slice(), intrinsic = [0, 0, 0];
    for (let i = 0; i < order; i++) { intrinsic = add(intrinsic, v); v = matVec(op.R, v); }
    intrinsic = scale(intrinsic, 1/order).map(clean);
    const location = sub(op.t, intrinsic).map(clean);
    const translated = norm(intrinsic) > EPS;
    const negativeI = I.map(r => scale(r, -1));
    let kind, symbol, rotationOrder = order, sense = 1;
    if (matrixEqual(op.R, I)) { kind = translated ? 'translation' : 'identity'; symbol = translated ? 't' : '1'; }
    else if (matrixEqual(op.R, negativeI)) { kind = 'inversion'; symbol = '−1'; }
    else if (det === 1) {
      kind = translated ? 'screw' : 'rotation'; symbol = String(order);
      const d = primitive(solve(op.R.map((r, i) => r.map((v, j) => v-I[i][j]))).nullspace[0]);
      const ref = Math.abs(d[0]) < EPS ? [1, 0, 0] : [0, 1, 0];
      const s = dot(d, cross(ref, matVec(op.R, ref)));
      sense = Math.abs(s) < EPS ? 1 : Math.sign(s);
      // This is an operation descriptor. An element's n_j label additionally
      // needs its element set and the shortest axial lattice translation.
      if (translated) symbol += (sense > 0 ? '+' : '−') + ' · t';
      else if (order > 2) symbol += sense > 0 ? '+' : '−';
    } else if (order === 2 && Math.round(op.R[0][0]+op.R[1][1]+op.R[2][2]) === 1) {
      kind = translated ? 'glide' : 'mirror'; symbol = translated ? 'g' : 'm';
      // Do not infer e/d/n element sets from a single operation; preserve g.
    } else {
      kind = 'rotoinversion'; rotationOrder = matrixOrder(op.R.map(r => scale(r, -1))); symbol = '−' + rotationOrder;
    }
    return {kind, order, rotationOrder, intrinsic, location, symbol, sense, det,
      label: symbol + (translated ? ' (' + intrinsic.map(fraction).join(', ') + ')' : '')};
  }
  function geometry(op, shift = [0, 0, 0]) {
    const operation = {R: op.R, t: add(op.t, shift)}, c = classify(operation);
    const A = I.map((r, i) => r.map((v, j) => v-op.R[i][j]));
    const solution = solve(A, c.location);
    const common = {...c, operation, shift, point: solution ? solution.point : [0, 0, 0]};
    if (c.kind === 'identity' || c.kind === 'translation') return {...common, type: 'none'};
    if (c.kind === 'inversion') return {...common, type: 'point'};
    if (c.kind === 'mirror' || c.kind === 'glide') {
      return {...common, type: 'plane', normal: primitive(A.find(r => norm(r) > EPS)), spanning: solution.nullspace};
    }
    const axisMatrix = c.kind === 'rotoinversion'
      ? I.map((r, i) => r.map((v, j) => v+op.R[i][j])) : A;
    const ns = solve(axisMatrix).nullspace;
    return {...common, type: 'axis', direction: primitive(ns[0])};
  }
  function lineInCell(point, direction, bounds = [0, 1]) {
    let lo = -Infinity, hi = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(direction[i]) < EPS) { if (point[i] < bounds[0]-EPS || point[i] > bounds[1]+EPS) return null; }
      else {
        const a = (bounds[0]-point[i])/direction[i], b = (bounds[1]-point[i])/direction[i];
        lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
      }
    }
    return lo <= hi+EPS ? [add(point, scale(direction, lo)), add(point, scale(direction, hi))] : null;
  }
  const corners = Array.from({length: 8}, (_, n) => [n&1, (n>>1)&1, (n>>2)&1]);
  const edges = [];
  corners.forEach((_, i) => { for (let bit = 1; bit <= 4; bit *= 2) if (!(i&bit)) edges.push([i, i|bit]); });
  function planeInCell(point, normal) {
    const c = dot(point, normal), out = [], seen = new Set();
    function push(p) { const k = p.map(v => v.toFixed(7)).join(','); if (!seen.has(k)) { seen.add(k); out.push(p); } }
    for (const [ia, ib] of edges) {
      const a = corners[ia], b = corners[ib], da = dot(normal, a)-c, db = dot(normal, b)-c;
      if (Math.abs(da) < EPS) push(a.slice()); if (Math.abs(db) < EPS) push(b.slice());
      if (da*db < -EPS) push(add(a, scale(sub(b, a), da/(da-db))));
    }
    if (out.length < 3) return [];
    const center = scale(out.reduce(add, [0, 0, 0]), 1/out.length);
    const u = unit(sub(out[0], center)), v = unit(cross(normal, u));
    return out.sort((a, b) => Math.atan2(dot(sub(a, center), v), dot(sub(a, center), u))-Math.atan2(dot(sub(b, center), v), dot(sub(b, center), u)));
  }
  function geometries(op, options = {}) {
    if (matrixEqual(op.R, I)) return [];
    const extent = options.extent === undefined ? 2 : options.extent;
    const out = [], seen = new Set();
    for (let a = -extent; a <= extent; a++) for (let b = -extent; b <= extent; b++) for (let c = -extent; c <= extent; c++) {
      const g = geometry(op, [a, b, c]);
      let k;
      if (g.type === 'axis') {
        const segment = lineInCell(g.point, g.direction);
        if (!segment || norm(sub(segment[0], segment[1])) < EPS) continue;
        g.segment = segment;
        const near = sub(g.point, scale(g.direction, dot(g.point, g.direction)/dot(g.direction, g.direction)));
        k = 'a'+g.direction.concat(near).map(v => clean(v).toFixed(6)).join(',');
        if (g.kind === 'rotoinversion') {
          if (g.point.some(x => x < -EPS || x > 1+EPS)) continue;
          k += '|center:' + g.point.map(v => clean(v).toFixed(6)).join(',');
        }
      } else if (g.type === 'plane') {
        g.polygon = planeInCell(g.point, g.normal); if (!g.polygon.length) continue;
        k = 'p'+g.normal.concat(dot(g.point, g.normal)).map(v => clean(v).toFixed(6)).join(',');
      } else {
        if (g.point.some(x => x < -EPS || x > 1+EPS)) continue;
        k = 'i'+g.point.map(v => clean(v).toFixed(6)).join(',');
      }
      // Same geometric element can represent several operations. Prefer the
      // representative with shortest intrinsic translation for the drawing.
      if (!seen.has(k)) { seen.add(k); g.geometryKey = k; out.push(g); }
      else {
        const existing = out.find(x => x.geometryKey === k);
        if (norm(g.intrinsic) < norm(existing.intrinsic)-EPS) Object.assign(existing, g);
      }
    }
    return out;
  }
  function basis(operations) {
    // An arbitrary positive-definite metric averaged over the finite point
    // group is invariant under every R, including oblique/rhombohedral settings.
    const seed = [[1, -.11, -.24], [-.11, 1.35, -.06], [-.24, -.06, 1.8]];
    const rotationalClosure = closure(operations.map(op => ({R: op.R, t: [0, 0, 0]})), 48);
    if (rotationalClosure.truncated) throw new Error('Generators do not define a finite crystallographic point group');
    const rotations = rotationalClosure.map(op => op.R);
    let G = I.map(r => r.map(() => 0));
    rotations.forEach(R => { const g = matMul(transpose(R), matMul(seed, R)); G = G.map((r, i) => r.map((v, j) => v+g[i][j]/rotations.length)); });
    const s = 3/(G[0][0]+G[1][1]+G[2][2]); G = G.map(r => scale(r, s));
    const L = I.map(r => r.map(() => 0));
    for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) {
      let v = G[i][j]; for (let k = 0; k < j; k++) v -= L[i][k]*L[j][k];
      L[i][j] = i === j ? Math.sqrt(Math.max(v, EPS)) : v/L[j][j];
    }
    return transpose(L);
  }
  function isMetricCompatible(op, B, tolerance = 1e-7) {
    const G = matMul(transpose(B), B), transformed = matMul(transpose(op.R), matMul(G, op.R));
    return G.every((row, i) => row.every((v, j) => Math.abs(v-transformed[i][j]) < tolerance));
  }
  function rodrigues(v, axis, angle) {
    return add(add(scale(v, Math.cos(angle)), scale(cross(axis, v), Math.sin(angle))), scale(axis, dot(axis, v)*(1-Math.cos(angle))));
  }
  function interpolate(op, p, progress, B = basis([op])) {
    const u = Math.max(0, Math.min(1, progress));
    if (u === 0) return p.slice(); if (u === 1) return apply(op, p, false);
    const g = geometry(op), inverse = inverse3(B);
    if (g.kind === 'identity' || g.kind === 'translation') return add(p, scale(op.t, u));
    if (g.kind === 'rotation' || g.kind === 'screw' || g.kind === 'rotoinversion') {
      const center = matVec(B, g.point), direction = unit(matVec(B, g.direction));
      const ref = unit(cross(direction, Math.abs(direction[0]) < .8 ? [1, 0, 0] : [0, 1, 0]));
      const Q = matMul(B, matMul(g.kind === 'rotoinversion' ? op.R.map(r => scale(r, -1)) : op.R, inverse));
      const mapped = matVec(Q, ref);
      let angle = Math.atan2(dot(direction, cross(ref, mapped)), dot(ref, mapped));
      if (Math.abs(Math.abs(angle)-Math.PI) < EPS) angle = Math.PI;
      const initial = sub(matVec(B, p), center);
      if (g.kind === 'rotoinversion') {
        // Improper operations have no continuous rigid path to identity.
        // Show rotation then inversion as two explicit illustrative stages.
        const turn = Math.min(1, u*2), inversion = Math.max(0, (u-.5)*2);
        return matVec(inverse, add(center, scale(rodrigues(initial, direction, angle*turn), 1-2*inversion)));
      }
      return matVec(inverse, add(add(center, rodrigues(initial, direction, angle*u)), scale(matVec(B, g.intrinsic), u)));
    }
    if (g.kind === 'mirror' || g.kind === 'glide') {
      const reflected = add(matVec(op.R, p), g.location);
      return add(add(p, scale(sub(reflected, p), Math.min(1, 2*u))), scale(g.intrinsic, Math.max(0, 2*u-1)));
    }
    return add(p, scale(sub(apply(op, p, false), p), u));
  }
  root.CrystalMath = {EPS, I, identity, apply, compose, key, determinant, fraction, xyz, closure, orbit, classify, geometry, geometries, basis, interpolate, isMetricCompatible,
    toCartesian: (p, B) => matVec(B, p), matVec, matMul, transpose, inverse3, matrixOrder, solve, wrap, wrapVector, pointKey, lineInCell, planeInCell, corners, edges,
    add, sub, scale, dot, cross, norm, unit};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CrystalMath;
})(typeof window !== 'undefined' ? window : globalThis);
