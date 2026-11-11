/* Run: node toolkit/space_group_lab/tests/element-inventory.test.cjs
 * Reference-locus examples are independently tested in element-reference.test.cjs.
 * This suite verifies the complete enumeration algorithm and affine membership. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
global.window = globalThis;
const M = require('../core/crystal.js');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../core/projection-symbols.js'), 'utf8'));
const E = require('../core/element-inventory.js');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../data/space-groups.js'), 'utf8'));
const close = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const vector = (a, b) => a.forEach((v, i) => close(v, b[i]));
const keySet = geometries => new Set(geometries.map(E.locusKey));
const sameSet = (a, b, message) => assert.deepEqual([...a].sort(), [...b].sort(), message);
function uniformGeometry(op, extent) {
  const result = [];
  for(let x=-extent;x<=extent;x++)for(let y=-extent;y<=extent;y++)for(let z=-extent;z<=extent;z++) {
    const g=E.geometryFor(op,[x,y,z]);if(g)result.push(g);
  }
  return result;
}

// Primitive directions are not limited to the conventional translation grid.
const skew2 = {R: [[1, 0, 0], [14, -1, 0], [0, 0, -1]], t: [0, 0, 0]};
vector(M.geometry(skew2).direction, [1, 7, 0]);
const skewB = M.basis([skew2]);
assert.ok(M.isMetricCompatible(skew2, skewB));
vector(M.interpolate(skew2, [.137, .271, .419], 1 - 1e-9, skewB), M.apply(skew2, [.137, .271, .419], false));
const skewNew = E.enumerate(skew2);
const skewOld = uniformGeometry(skew2, 20);
sameSet(keySet(skewNew), keySet(skewOld), 'Proof-bounded enumeration covers a nonconventional sheared cell');
assert.ok(skewNew.some(g => g.shift.some(v => Math.abs(v) > 2)), 'Custom cells are not silently limited to ±2');

// −4 contains a twofold rotation subelement, not an inversion center.
const roto4 = {R: [[0, 1, 0], [-1, 0, 0], [0, 0, -1]], t: [0, 0, 0]};
const rotoOps = M.closure([roto4]);
const rotoInventory = E.build(rotoOps, M.basis(rotoOps));
assert.equal(rotoInventory.counts.inversion, 0);
assert.ok(rotoInventory.elements.some(e => e.kind === 'rotoinversion'));
assert.ok(rotoInventory.elements.some(e => e.kind === 'rotation'));
const coaxial = new Map();
for (const e of rotoInventory.elements) {
  if (!coaxial.has(e.sharedAxisId)) coaxial.set(e.sharedAxisId, []);
  coaxial.get(e.sharedAxisId).push(e);
}
assert.ok([...coaxial.values()].some(list => list.filter(e => e.kind === 'rotoinversion').length > 1), 'Separate roto centers on the same supporting line survive grouping');
assert.ok([...coaxial.values()].some(list => list.some(e => e.kind === 'rotation') && list.some(e => e.kind === 'rotoinversion')), 'Rotation subelement survives a coincident roto axis');

// Finite point groups do not implicitly contain a translation lattice.
const inversionOnly = M.closure([{R:[[-1,0,0],[0,-1,0],[0,0,-1]],t:[0,0,0]}]);
const pointInv = E.build(inversionOnly, M.I, {periodic:false});
assert.equal(pointInv.counts.points,1);
assert.equal(pointInv.periodic,false);
vector(pointInv.elements[0].point,[0,0,0]);
assert.equal(E.build(inversionOnly,M.I).counts.points,27,'Periodic and finite inventories have different cache keys');
assert.equal(E.build(inversionOnly,M.I,{periodic:false}).counts.points,1);
const mirrorOnly = M.closure([{R:[[1,0,0],[0,1,0],[0,0,-1]],t:[0,0,0]}]);
const pointMirror = E.build(mirrorOnly,M.I,{periodic:false});
assert.equal(pointMirror.counts.planes,1);
assert.equal(pointMirror.elements[0].polygon.length,4);
assert.ok(pointMirror.elements[0].polygon.some(p=>p[0]===-1));
assert.ok(pointMirror.elements[0].polygon.some(p=>p[0]===1));
const fourM=M.closure([{R:[[0,-1,0],[1,0,0],[0,0,1]],t:[0,0,0]},inversionOnly[1]]);
const pointFourM=E.build(fourM,M.I,{periodic:false});
assert.equal(pointFourM.counts.total,4);
assert.equal(pointFourM.counts.rotation,1);
assert.equal(pointFourM.counts.rotoinversion,1);
assert.equal(pointFourM.counts.mirror,1);
assert.equal(pointFourM.counts.inversion,1);
assert.deepEqual(pointFourM.elements.find(e=>e.kind==='rotation').orders,[4,2]);
const checkedPointGroups=new Set();
for(const setting of SpaceGroupAtlas.settings){
  if(checkedPointGroups.has(setting.pointGroup))continue;
  checkedPointGroups.add(setting.pointGroup);
  const ops=M.closure(setting.operations.map(op=>({R:op.R,t:[0,0,0]})));
  const finite=E.build(ops,M.basis(ops),{periodic:false});
  for(const e of finite.elements){
    vector(e.point,[0,0,0]);
    assert.equal(e.contactOnly,false);
    assert.ok(e.representatives.every(g=>g.shift.every(v=>v===0)));
  }
  const hasInversion=ops.some(op=>op.R.every((row,i)=>row.every((v,j)=>v===(i===j?-1:0))));
  assert.equal(finite.counts.inversion,hasInversion?1:0);
}
assert.equal(checkedPointGroups.size,32);

let uniqueOperations = 0, placements = 0, references = 0;
const checkedOps = new Set();
for (const setting of SpaceGroupAtlas.settings) {
  const B = M.basis(setting.operations);
  const inventory = E.build(setting.operations, B);
  assert.strictEqual(E.build(setting.operations, B), inventory, 'Repeated builds reuse the same immutable-input inventory');
  assert.equal(new Set(inventory.elements.map(e => e.id)).size, inventory.elements.length);
  assert.equal(inventory.counts.total, inventory.counts.axes + inventory.counts.planes + inventory.counts.points);
  assert.equal(inventory.counts.total, ['rotation', 'screw', 'rotoinversion', 'mirror', 'glide', 'inversion'].reduce((n, kind) => n + inventory.counts[kind], 0));
  const expected = new Set();
  setting.operations.forEach((op, opIndex) => {
    const operationKey = M.key(op);
    const current = E.enumerate(op, opIndex);
    current.forEach(g => expected.add(g.geometryKey));
    if (!checkedOps.has(operationKey)) {
      checkedOps.add(operationKey); uniqueOperations++;
      const g = M.geometry(op);
      for (const b of E.fixedLatticeBasis(g)) {
        assert.ok(b.every(Number.isInteger));
        vector(M.matVec(op.R, b), b);
      }
      if (g.type === 'plane') {
        const [u, v] = E.fixedLatticeBasis(g), cross = M.cross(u, v);
        close(M.norm(cross), M.norm(g.normal)); // Full integer lattice, index one.
      }
      // Independently compare the proof-bounded method with a generously
      // padded cube of actual lattice shifts for all conventional R,t.
      sameSet(keySet(current), keySet(uniformGeometry(op, 3)), `Loci mismatch Hall ${setting.hallNumber}, op ${opIndex}`);
      sameSet(keySet(current.filter(g=>!g.contactOnly)), keySet(M.geometries(op,{extent:3})), 'Positive-dimensional traces remain compatible with original core');
    }
  });
  sameSet(new Set(inventory.elements.map(e => e.id)), expected, `No element lost by grouping Hall ${setting.hallNumber}`);
  for (const e of inventory.elements) {
    assert.ok(e.representatives.includes(e.primary));
    assert.ok(e.operationIndices.includes(e.primary.opIndex));
    assert.strictEqual(E.representativeFor(e), e.primary);
    assert.ok(e.representatives.length >= e.operationIndices.length);
    for (const g of e.representatives) {
      const original = setting.operations[g.opIndex];
      assert.ok(original);
      assert.equal(M.key(g.operation), M.key(original));
      assert.ok(g.shift.every(Number.isInteger));
      vector(g.operation.t, M.add(original.t, g.shift));
      assert.equal(E.locusKey(g), e.id);
      vector(M.apply({R: g.operation.R, t: g.location}, g.point, false), g.point);
      vector(M.matVec(g.operation.R, g.intrinsic), g.intrinsic);
      if (g.type === 'axis') {
        if(g.contactOnly){close(M.norm(M.sub(g.segment[0],g.segment[1])),0);assert.ok(M.norm(M.sub(g.extendedSegment[0],g.extendedSegment[1]))>1e-7);}
        else assert.ok(M.norm(M.sub(g.segment[0], g.segment[1])) > 1e-7);
        if (g.kind === 'rotoinversion') vector(M.matVec(g.operation.R, g.direction), M.scale(g.direction, -1));
        else vector(M.matVec(g.operation.R, g.direction), g.direction);
      }
      if (g.type === 'plane') {
        g.polygon.forEach(p => close(M.dot(g.normal, M.sub(p, g.point)), 0));
        if(g.contactOnly){assert.ok(g.polygon.length<3);assert.ok(g.extendedPolygon.length>=3);}
      }
      if (g.type === 'point') assert.equal(g.kind, 'inversion');
      references++;
    }
    placements++;
  }
}
console.log(`PASS: complete element inventory for 530 Hall settings; ${uniqueOperations} unique affine operations; ${placements} boundary-inclusive element placements; ${references} actual affine representatives.`);
console.log('PASS: finite lattice bounds, no lost loci, full plane translation lattice, retained roto centers, no invented inversion, nonconventional axis direction [1,7,0].');

console.log('PASS: all 32 finite point groups contain original-operation elements only; no lattice copies, symmetric clipping and distinct cache keys.');
