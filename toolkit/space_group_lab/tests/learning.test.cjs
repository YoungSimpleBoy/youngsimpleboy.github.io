'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const base = path.resolve(__dirname, '..');
const context = { window: {} };
vm.createContext(context);
for (const file of ['data/space-groups.js', 'data/learning.js']) vm.runInContext(fs.readFileSync(path.join(base, file), 'utf8'), context);
const { SpaceGroupAtlas: atlas, CrystalLearning: learning } = context.window;
const byHall = new Map(atlas.settings.map(g => [g.hallNumber, g]));
const I = [1,0,0,0,1,0,0,0,1];
const wrap = x => ((x % 1) + 1) % 1;
const mv = (r, p) => r.map(row => row.reduce((s, x, i) => s + x * p[i], 0));
const pkey = p => p.map(x => Math.round(wrap(x) * 1e7) % 1e7).join(',');
const opkey = op => op.R.flat().join(',') + '|' + pkey(op.t);
const isIdentity = op => op.R.flat().every((v, i) => v === I[i]);
const apply = (op, p) => mv(op.R, p).map((v, i) => wrap(v + op.t[i]));
for (const r of learning.relations) {
  const parent = byHall.get(r.parentHall), child = byHall.get(r.childHall);
  assert.equal(parent.number, r.parent); assert.equal(child.number, r.child);
  assert.equal(parent.operations.length / child.operations.length, r.index);
  assert.equal(r.index, 2, 'A prime index proves these selected inclusions maximal');
  assert.deepEqual(Array.from(r.basis.flat()), I);
  const parentKeys = new Set(parent.operations.map(opkey));
  const embed = op => ({ R: op.R, t: op.t.map((v, i) => v + r.origin[i] - mv(op.R, r.origin)[i]) });
  for (const op of child.operations) assert.ok(parentKeys.has(opkey(embed(op))), `Embedding ${r.parent} -> ${r.child}`);
  const pt = new Set(parent.operations.filter(isIdentity).map(op => pkey(op.t)));
  const ct = new Set(child.operations.filter(isIdentity).map(op => pkey(op.t)));
  if (r.type === 't') assert.deepEqual(ct, pt, 'Translationengleiche keeps all translations');
  else {
    assert.deepEqual(new Set(parent.operations.map(op => op.R.flat().join(','))), new Set(child.operations.map(op => op.R.flat().join(','))), 'Klassengleiche keeps the point group');
    assert.equal(pt.size / ct.size, r.index);
  }
}
for (const example of learning.examples) {
  const group = byHall.get(example.hallNumber);
  assert.equal(group.number, example.number);
  const cif = fs.readFileSync(path.join(base, example.cif), 'utf8');
  const cellKeys = ['length_a', 'length_b', 'length_c', 'angle_alpha', 'angle_beta', 'angle_gamma'];
  cellKeys.forEach((key, i) => assert.equal(example.cell[i], Number(cif.match(new RegExp('_cell_' + key + '\\s+([\\d.]+)'))[1])));
  for (const site of example.sites) {
    const orbit = new Map(group.operations.map(op => { const p = apply(op, site.position); return [pkey(p), p]; }));
    assert.equal(orbit.size, site.multiplicity, `${example.id}: ${site.element} ${site.wyckoff}`);
    for (const point of orbit.values()) for (const op of group.operations) assert.ok(orbit.has(pkey(apply(op, point))), 'Site orbit must be invariant');
    const sourceRow = cif.split('\n').find(line => /Biso/.test(line) && line.trim().split(/\s+/)[7] === site.element);
    assert.ok(sourceRow, 'Element has source CIF row');
    const parts = sourceRow.trim().split(/\s+/);
    site.position.forEach((x, i) => assert.ok(Math.abs(x - Number(parts[i + 2])) < 1e-8));
    assert.equal(Number(parts[8]), site.multiplicity);
    assert.equal(parts[8] + parts[9], site.wyckoff);
  }
  const cifRows = cif.split('\n').filter(line => /^\s*\d+\s+[-xyz0-9,]+/.test(line));
  const parse = xyz => {
    const R = [], t = [];
    for (const expression of xyz.split(',')) {
      const row = [0,0,0]; let shift = 0;
      for (const term of expression.match(/[+-]?[^+-]+/g)) {
        const variable = term.match(/^([+-]?)([xyz])$/);
        if (variable) row['xyz'.indexOf(variable[2])] += variable[1] === '-' ? -1 : 1;
        else { const [num, den = '1'] = term.split('/'); shift += Number(num) / Number(den); }
      }
      R.push(row); t.push(shift);
    }
    return { R, t };
  };
  const sourceKeys = new Set(cifRows.map(line => opkey(parse(line.trim().split(/\s+/)[1]))));
  assert.equal(sourceKeys.size, group.operations.length, `${example.id}: source CIF operation count`);
  assert.deepEqual(sourceKeys, new Set(group.operations.map(opkey)), `${example.id}: CIF and Hall setting agree`);
}
// Independently transcribed complete general-position list from the user-provided
// ITA6 sample, PDF page 23 / printed p.285: No.26 Pmc21.
const g26 = atlas.settings.find(g => g.number === 26 && g.choice === '');
assert.ok(g26);
const fixture26 = [
  { R:[[1,0,0],[0,1,0],[0,0,1]],t:[0,0,0] },
  { R:[[-1,0,0],[0,-1,0],[0,0,1]],t:[0,0,0.5] },
  { R:[[1,0,0],[0,-1,0],[0,0,1]],t:[0,0,0.5] },
  { R:[[-1,0,0],[0,1,0],[0,0,1]],t:[0,0,0] }
];
assert.deepEqual(new Set(g26.operations.map(opkey)), new Set(fixture26.map(opkey)));
assert.equal(byHall.get(530).operations.length, 96, 'ITA6 sample #230 general multiplicity 96');
console.log(`PASS: ${learning.examples.length} CIF-backed prototypes, ${learning.relations.length} subgroup embeddings, ITA6 #26 and #230 fixtures`);
