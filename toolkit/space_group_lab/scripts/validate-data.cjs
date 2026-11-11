#!/usr/bin/env node
// Dependency-free tests of the emitted browser artifact using exact integer arithmetic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const bytes = fs.readFileSync(path.join(root, 'data/space-groups.js'), 'utf8');
const context = { window: {} };
vm.runInNewContext(bytes, context);
const atlas = JSON.parse(JSON.stringify(context.window.SpaceGroupAtlas));
const D = atlas.translationDenominator;
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const key = a => a.join(',');
const wrap = (x, d = D) => ((x % d) + d) % d;
const pack = op => op.R.flat().concat(op.t24);
function compose(a, b, periodic = true) {
  const c = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    c.push(a[3*i]*b[j] + a[3*i+1]*b[j+3] + a[3*i+2]*b[j+6]);
  for (let i = 0; i < 3; i++) {
    const t = a[9+i] + a[3*i]*b[9] + a[3*i+1]*b[10] + a[3*i+2]*b[11];
    c.push(periodic ? wrap(t) : t);
  }
  return c;
}
function closure(gens) {
  const result = [identity], keys = new Set([key(identity)]);
  for (let i = 0; i < result.length; i++) for (const g of gens) {
    const next = compose(result[i], g), k = key(next);
    if (!keys.has(k)) { keys.add(k); result.push(next); }
    assert(keys.size <= 192, 'Finite closure exceeds 192 representatives');
  }
  return keys;
}
function orbit(ops, point, denominator) {
  return new Set(ops.map(a => [0,1,2].map(i =>
    wrap(a[3*i]*point[0] + a[3*i+1]*point[1] + a[3*i+2]*point[2]
      + a[9+i] * denominator / D, denominator)).join(',')));
}
const pointOrders = {'1':1,'-1':2,'2':2,m:2,'2/m':4,'222':4,mm2:4,mmm:8,'4':4,'-4':4,
  '4/m':8,'422':8,'4mm':8,'-42m':8,'4/mmm':16,'3':3,'-3':6,'32':6,'3m':6,'-3m':12,
  '6':6,'-6':6,'6/m':12,'622':12,'6mm':12,'-6m2':12,'6/mmm':24,'23':12,'m-3':24,
  '432':24,'-43m':24,'m-3m':48};
const centers = {P:1,A:2,B:2,C:2,I:2,F:4,R:3};
assert.equal(atlas.settings.length, 530);
assert.equal(new Set(atlas.settings.map(s => s.number)).size, 230);
assert.equal(Object.keys(atlas.defaultHall).length, 230);
assert.equal(new Set(atlas.settings.map(s => s.hallNumber)).size, 530);
assert.equal(D, 24);
let products = 0, operations = 0;
for (const setting of atlas.settings) {
  const tag = `Hall ${setting.hallNumber} (${setting.full}, ${setting.choice})`;
  const ops = setting.operations.map(pack), keys = new Set(ops.map(key));
  assert.equal(keys.size, ops.length, `${tag}: uniqueness`);
  assert(keys.has(key(identity)), `${tag}: identity`);
  assert.equal(ops.length, pointOrders[setting.pointGroup] * centers[setting.centering], `${tag}: multiplicity`);
  assert.equal(new Set(ops.map(a => a.slice(0,9).join(','))).size, pointOrders[setting.pointGroup], `${tag}: point group order`);
  for (const op of setting.operations) {
    assert(op.R.flat().every(Number.isInteger), `${tag}: integer matrix`);
    assert(op.t24.every(t => Number.isInteger(t) && t >= 0 && t < D), `${tag}: exact translation`);
    assert(op.t.every((t,i) => Math.abs(t - op.t24[i]/D) < 1e-14), `${tag}: float export agrees`);
    const [a,b,c,d,e,f,g,h,i] = op.R.flat();
    assert.equal(Math.abs(a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)), 1, `${tag}: unimodular`);
  }
  for (const a of ops) {
    let hasInverse = false;
    for (const b of ops) {
      const product = compose(a,b), k = key(product);
      assert(keys.has(k), `${tag}: closure`);
      if (k === key(identity)) hasInverse = true;
      products++;
    }
    assert(hasInverse, `${tag}: inverse`);
  }
  const generated = closure(setting.generators.map(i => {
    assert(Number.isInteger(i) && i >= 0 && i < ops.length, `${tag}: generator index`);
    return ops[i];
  }));
  assert.deepEqual([...generated].sort(), [...keys].sort(), `${tag}: generator reconstruction`);
  // A deliberately nonspecial rational seed. No stored position lists are used.
  assert.equal(orbit(ops, [137*D,271*D,419*D], 997*D).size, ops.length, `${tag}: general orbit`);
  operations += ops.length;
}
for (let n = 1; n <= 230; n++) {
  const s = atlas.settings.find(s => s.hallNumber === atlas.defaultHall[n]);
  assert.equal(s.number, n, `Default mapping ${n}`);
}
const group = n => atlas.settings.find(s => s.hallNumber === atlas.defaultHall[n]);
for (const [n,expected] of [[1,1],[2,2],[4,2],[14,4],[19,4],[62,8],[76,4],[146,9],[194,24],[221,48],[225,192],[227,192],[230,96]])
  assert.equal(group(n).operations.length, expected, `Reference multiplicity #${n}`);
assert.equal(group(14).hall, '-P 2ybc');
assert.equal(group(14).choice, 'b1');
assert.equal(group(227).choice, '2');
assert.equal(group(146).choice, 'H');
assert.equal(atlas.settings.find(s => s.hallNumber === 434).operations.length, 3, 'R3 primitive R axes');
const p21 = group(4).operations.map(pack).find(a => key(a) !== key(identity));
assert.deepEqual(compose(p21,p21,false), identity.slice(0,9).concat([0,D,0]), '2₁² = translation b');
const p41 = group(76).operations.map(pack).find(a => a[11] === D/4);
let fourth = identity;
for (let j = 0; j < 4; j++) fourth = compose(p41, fourth, false);
assert.deepEqual(fourth, identity.slice(0,9).concat([0,0,D]), '4₁⁴ = translation c');
const p21cReference = [identity,
  [-1,0,0,0,1,0,0,0,-1,0,12,12],
  [-1,0,0,0,-1,0,0,0,-1,0,0,0],
  [1,0,0,0,-1,0,0,0,1,0,12,12]];
assert.deepEqual(group(14).operations.map(pack).map(key).sort(), p21cReference.map(key).sort(), 'P2₁/c unique b: four reference operations');
assert.equal(orbit(group(225).operations.map(pack), [0,0,0], D).size, 4, 'Fm-3m 4a');
assert.equal(orbit(group(227).operations.map(pack), [3,3,3], D).size, 8, 'Fd-3m choice 2 diamond 8a');
assert.deepEqual([39,41,64,67,68].map(n => group(n).hm), ['Aem2','Aea2','Cmce','Cmme','Ccce'], 'Modern e-glide H–M names');
const provenance = JSON.parse(fs.readFileSync(path.join(root,'data/validation.json'), 'utf8'));
assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), provenance.sha256, 'Generated artifact SHA256');
console.log(`PASS: 230 types; 530 Hall settings; ${operations} affine representatives; ${products.toLocaleString('en-US')} exact pairwise products.`);
console.log('PASS: all inverses, multiplicities, generator closures, generic orbits, screw powers, P2₁/c, R axes, diamond and modern e-glide symbols.');
