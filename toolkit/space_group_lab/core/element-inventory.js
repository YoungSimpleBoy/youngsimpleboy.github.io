/* Complete geometric-element inventory from a finite affine space-group quotient.
 *
 * For every R,t, write an operation's translation as t+k = location+w,
 * with w in F=ker(I-R). If its reduced fixed set meets the unit cube,
 * k=(I-R)x-t+w for some x in [0,1]^3. Translating w by F∩Z³ leaves that
 * fixed set unchanged. Reduce w to a centered fundamental parallelepiped
 * of this integer lattice. The bounds below therefore enumerate at least
 * one representative of every locus, without an arbitrary neighbor extent.
 *
 * A rotoinversion element comprises an axis AND a center. These placements
 * remain distinct, with sharedAxisId linking coincident supporting lines.
 * Inversion centers are only created by actual −I operations.
 */
(function (root) {
  'use strict';
  const M = root.CrystalMath || (typeof require === 'function' ? require('./crystal.js') : null);
  if (!M) throw new Error('CrystalElements requires CrystalMath');
  const EPS = 1e-7;
  const cache = new WeakMap();
  const clean = x => Math.abs(x) < EPS ? 0 : x;
  const coordinateKey = p => p.map(x => clean(x).toFixed(7)).join(',');
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  const withinBounds = (p, bounds) => p.every(v => v >= bounds[0] - EPS && v <= bounds[1] + EPS);

  function primitive(v) {
    // Geometry normals/directions from the integer R already have rational
    // coordinates; the crystallographic core returns primitive integers.
    const rounded = v.map(x => Math.round(x));
    if (v.some((x, i) => Math.abs(x - rounded[i]) > EPS)) {
      throw new Error('Element direction must use integer fractional coordinates');
    }
    const d = rounded.reduce((n, x) => gcd(n, Math.abs(x)), 0) || 1;
    let out = rounded.map(x => clean(x / d));
    if ((out.find(x => x !== 0) || 1) < 0) out = out.map(x => clean(-x));
    return out;
  }

  function extendedGCD(a, b) {
    let oldR = Math.abs(a), r = Math.abs(b), oldS = 1, s = 0, oldT = 0, t = 1;
    while (r) {
      const q = Math.floor(oldR / r);
      [oldR, r] = [r, oldR - q * r];
      [oldS, s] = [s, oldS - q * s];
      [oldT, t] = [t, oldT - q * t];
    }
    return {g: oldR, u: oldS * Math.sign(a), v: oldT * Math.sign(b)};
  }

  function fixedLatticeBasis(geometry) {
    if (geometry.kind === 'rotation' || geometry.kind === 'screw') {
      return [primitive(geometry.direction)];
    }
    if (geometry.type === 'plane') {
      const [a, b, c] = primitive(geometry.normal);
      if (!a && !b) return [[1, 0, 0], [0, 1, 0]];
      const {g, u, v} = extendedGCD(a, b);
      // Their cross product is ± the primitive normal, so this is the
      // entire integer lattice in the plane, not a sublattice of index >1.
      return [[b / g, -a / g, 0], [-c * u, -c * v, g]];
    }
    return [];
  }

  function translationBounds(op, geometry = M.geometry(op)) {
    const basis = fixedLatticeBasis(geometry);
    return op.R.map((row, i) => {
      const coefficients = row.map((v, j) => Number(i === j) - v);
      const halfWidth = basis.reduce((sum, v) => sum + Math.abs(v[i]) / 2, 0);
      const lower = coefficients.reduce((sum, v) => sum + Math.min(0, v), 0) - op.t[i] - halfWidth;
      const upper = coefficients.reduce((sum, v) => sum + Math.max(0, v), 0) - op.t[i] + halfWidth;
      return [Math.ceil(lower - EPS), Math.floor(upper + EPS)];
    });
  }

  function lineKey(point, direction) {
    const d = primitive(direction);
    const perpendicular = M.sub(point, M.scale(d, M.dot(point, d) / M.dot(d, d)));
    return `axis|${coordinateKey(d)}|${coordinateKey(perpendicular)}`;
  }

  function locusKey(geometry) {
    if (geometry.type === 'point') return `point|${coordinateKey(geometry.point)}`;
    if (geometry.type === 'plane') {
      const normal = primitive(geometry.normal);
      return `plane|${coordinateKey(normal)}|${coordinateKey([M.dot(normal, geometry.point)])}`;
    }
    const key = lineKey(geometry.point, geometry.direction);
    // Pure axes have no privileged origin along the line. Rotoinversions do.
    return geometry.kind === 'rotoinversion' ? `${key}|center:${coordinateKey(geometry.point)}` : key;
  }

  function planeIntersection(point, normal, bounds = [0, 1]) {
    const corners = M.corners.map(p => p.map(v => bounds[0] + v * (bounds[1] - bounds[0])));
    const distance = M.dot(normal, point), out = [], seen = new Set();
    const push = p => {const key = coordinateKey(p); if (!seen.has(key)) {seen.add(key); out.push(p);}};
    for (const [i, j] of M.edges) {
      const a = corners[i], b = corners[j], da = M.dot(normal, a) - distance, db = M.dot(normal, b) - distance;
      if (Math.abs(da) < EPS) push(a.slice());
      if (Math.abs(db) < EPS) push(b.slice());
      if (da * db < -EPS) push(M.add(a, M.scale(M.sub(b, a), da / (da - db))));
    }
    // A tangent plane is still a real boundary element: retain its edge or
    // point contact instead of dropping it because its area is zero.
    if (out.length < 3) return out;
    const center = M.scale(out.reduce(M.add, [0, 0, 0]), 1 / out.length);
    const u = M.unit(M.sub(out[0], center)), v = M.unit(M.cross(normal, u));
    return out.sort((a, b) => Math.atan2(M.dot(M.sub(a, center), v), M.dot(M.sub(a, center), u)) - Math.atan2(M.dot(M.sub(b, center), v), M.dot(M.sub(b, center), u)));
  }

  function clippedGeometry(op, shift, opIndex = 0, options = {}) {
    const bounds = options.bounds || [0, 1];
    const margin = (bounds[1] - bounds[0]) / 4;
    const extendedBounds = [bounds[0] - margin, bounds[1] + margin];
    const g = M.geometry(op, shift);
    g.opIndex = opIndex;
    g.operationIndex = opIndex;
    if (g.type === 'none') return null;
    if (g.type === 'axis') {
      if (g.kind === 'rotoinversion' && !withinBounds(g.point, bounds)) return null;
      g.segment = M.lineInCell(g.point, g.direction, bounds);
      if (!g.segment) return null;
      g.contactOnly = M.norm(M.sub(g.segment[0], g.segment[1])) < EPS;
      if (g.contactOnly) g.extendedSegment = M.lineInCell(g.point, g.direction, extendedBounds);
      g.sharedAxisId = lineKey(g.point, g.direction);
    } else if (g.type === 'plane') {
      g.polygon = planeIntersection(g.point, g.normal, bounds);
      if (!g.polygon.length) return null;
      const area = g.polygon.slice(1, -1).reduce((sum, p, i) =>
        sum + M.norm(M.cross(M.sub(p, g.polygon[0]), M.sub(g.polygon[i + 2], g.polygon[0]))) / 2, 0);
      g.contactOnly = area < EPS;
      if (g.contactOnly) g.extendedPolygon = planeIntersection(g.point, g.normal, extendedBounds);
    } else if (!withinBounds(g.point, bounds)) return null;
    g.geometryKey = locusKey(g);
    return g;
  }

  function enumerate(op, opIndex = 0) {
    const base = M.geometry(op);
    if (base.type === 'none') return [];
    const bounds = translationBounds(op, base), out = [];
    // This bound is a computational guard for extreme user-supplied bases,
    // not a silent truncation. Conventional Hall settings remain far below it.
    const candidates = bounds.reduce((n, [a, b]) => n * Math.max(0, b - a + 1), 1);
    if (candidates > 200000) throw new Error('The selected cell needs too many geometric-element representatives');
    for (let x = bounds[0][0]; x <= bounds[0][1]; x++) {
      for (let y = bounds[1][0]; y <= bounds[1][1]; y++) {
        for (let z = bounds[2][0]; z <= bounds[2][1]; z++) {
          const g = clippedGeometry(op, [x, y, z], opIndex);
          if (g) out.push(g);
        }
      }
    }
    return out;
  }

  function representativeScore(g, B) {
    const order = g.rotationOrder || g.order;
    // Prefer highest-order operation, then shortest intrinsic translation.
    // The original reference lift wins ties so normal selection is familiar.
    return [-order, M.norm(M.matVec(B, g.intrinsic)), M.norm(g.shift), g.opIndex];
  }
  function compareScores(a, b) {
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > EPS) return a[i] - b[i];
    return 0;
  }
  function canonicalKind(primary, symbol) {
    if (primary.type === 'plane') return symbol === 'm' ? 'mirror' : 'glide';
    if (primary.kind === 'rotoinversion' || primary.type === 'point') return primary.kind;
    if (primary.type === 'axis') {
      // Standard axis symbols expose the subscript explicitly. If a symbol
      // module is unavailable, use the operation's exact intrinsic vector.
      if (typeof symbol === 'string' && /^\d+(?:_\d+)?$/.test(symbol)) return symbol.includes('_') ? 'screw' : 'rotation';
      return primary.kind;
    }
    return primary.kind;
  }

  function build(operations, B = M.basis(operations), options = {}) {
    const viewDirection = options.viewDirection || [0, 0, 1];
    const periodic = options.periodic !== false;
    const bounds = periodic ? [0, 1] : (options.bounds || [-1, 1]);
    const signature = JSON.stringify([B, viewDirection, periodic, bounds]);
    const hit = cache.get(operations);
    if (hit && hit.signature === signature) return hit.inventory;
    const grouped = new Map(), translations = [];
    operations.forEach((op, opIndex) => {
      const classification = M.classify(op);
      if (classification.kind === 'translation') translations.push({opIndex, operation: op, intrinsic: classification.intrinsic});
      const geometries = periodic ? enumerate(op, opIndex) : [clippedGeometry(op, [0, 0, 0], opIndex, {bounds})].filter(Boolean);
      for (const g of geometries) {
        if (!grouped.has(g.geometryKey)) grouped.set(g.geometryKey, []);
        grouped.get(g.geometryKey).push(g);
      }
    });
    const elements = [...grouped].sort(([a], [b]) => a.localeCompare(b)).map(([id, representatives]) => {
      representatives.sort((a, b) => compareScores(representativeScore(a, B), representativeScore(b, B)));
      const primary = representatives[0];
      let symbolInfo;
      if (root.CrystalSymbols) symbolInfo = root.CrystalSymbols.describe(primary, p => [p[0], p[1]], {basis: B, viewDirection, operations});
      else symbolInfo = {symbol: primary.symbol, supported: false, reason: 'Symbol module not loaded'};
      const kinds = [...new Set(representatives.map(g => g.kind))];
      return {
        id, type: primary.type, kind: canonicalKind(primary, symbolInfo.symbol), kinds,
        symbol: symbolInfo.symbol, symbolInfo,
        point: primary.point, direction: primary.direction, normal: primary.normal,
        segment: primary.segment, polygon: primary.polygon,
        contactOnly: !!primary.contactOnly, extendedSegment: primary.extendedSegment, extendedPolygon: primary.extendedPolygon,
        sharedAxisId: primary.sharedAxisId,
        primary, representatives,
        operationIndices: [...new Set(representatives.map(g => g.opIndex))].sort((a, b) => a - b),
        orders: [...new Set(representatives.map(g => g.rotationOrder || g.order))].sort((a, b) => b - a),
      };
    });
    const counts = {total: elements.length, axes: 0, planes: 0, points: 0,
      rotation: 0, screw: 0, rotoinversion: 0, mirror: 0, glide: 0, inversion: 0,
      translations: translations.length, contactOnly: elements.filter(e => e.contactOnly).length};
    elements.forEach(e => {counts[e.type === 'axis' ? 'axes' : e.type === 'plane' ? 'planes' : 'points']++; counts[e.kind]++;});
    const inventory = {elements, counts, translations, periodic, bounds,
      convention: periodic ? 'Boundary-inclusive loci in [0,1]^3; coincident proper axes grouped, rotoinversion centers retained separately; operations are unwrapped affine representatives.' : 'Finite point-group elements from the supplied operations only; no lattice translations or periodic copies; clipped to a symmetric neighborhood of the origin.'};
    cache.set(operations, {signature, inventory});
    return inventory;
  }

  function filter(inventory, families) {
    const wanted = families instanceof Set ? families : new Set(Array.isArray(families) ? families : [families]);
    return inventory.elements.filter(e => wanted.has('all') || wanted.has(e.kind));
  }
  function representativeFor(element, opIndex) {
    return (Number.isInteger(opIndex) && element.representatives.find(g => g.opIndex === opIndex)) || element.primary;
  }

  root.CrystalElements = {build, enumerate, filter, representativeFor, locusKey, lineKey,
    fixedLatticeBasis, translationBounds, planeIntersection, geometryFor: clippedGeometry};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CrystalElements;
})(typeof window !== 'undefined' ? window : globalThis);
