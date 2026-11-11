/* Independent, source-backed element-locus fixtures.
 * No.26: user-supplied ITA6 sample PDF p23 / printed p285, operations and plate.
 * No.14 and No.2: exact affine fixed sets from their standard operations.
 * No.230 inversion centers: ITA6 I-centering plus -I at the origin.
 * Counts include boundary copies in the CLOSED conventional unit cell. */
'use strict';
const assert = require('node:assert/strict');
global.window = global;
const M = require('../core/crystal.js');
require('../data/space-groups.js');
require('../core/projection-symbols.js');
const E = require('../core/element-inventory.js');
const setting = hall => SpaceGroupAtlas.settings.find(g => g.hallNumber === hall);
const inventory = hall => {const g=setting(hall);return E.build(M.closure(g.generators.map(i=>g.operations[i])),M.basis(g.operations));};
const key = values => values.map(v=>Math.abs(v)<1e-7?'0':Number(v.toFixed(7))).join(',');
const product = (...sets) => sets.reduce((out, set)=>out.flatMap(prefix=>set.map(v=>prefix.concat(v))),[[]]);
const expectSet = (actual, expected, message) => assert.deepEqual([...new Set(actual.map(key))].sort(), [...new Set(expected.map(key))].sort(),message);
const halfGrid = [0,.5,1];

// P-1 has 8 periodic centers but 27 center placements in the closed drawing.
const minusOne=inventory(2);
assert.equal(minusOne.elements.length,27);
assert.ok(minusOne.elements.every(e=>e.type==='point'&&e.kind==='inversion'));
expectSet(minusOne.elements.map(e=>e.point),product(halfGrid,halfGrid,halfGrid),'P-1 inversion centers');
assert.equal(new Set(minusOne.elements.map(e=>key(e.point.map(M.wrap)))).size,8);

// P21/c (b1): the screw is (-x,y+1/2,-z+1/2), so x=n/2, z=1/4+m/2.
// The c glide is (x,-y+1/2,z+1/2), so y=1/4+n/2.
const p21c=inventory(81),axes14=p21c.elements.filter(e=>e.type==='axis'),planes14=p21c.elements.filter(e=>e.type==='plane'),centers14=p21c.elements.filter(e=>e.type==='point');
assert.equal(axes14.length,6);assert.equal(planes14.length,2);assert.equal(centers14.length,27);
assert.ok(axes14.every(e=>e.kind==='screw'&&e.symbol==='2_1'&&key(e.direction)==='0,1,0'));
expectSet(axes14.map(e=>[e.point[0],e.point[2]]),product(halfGrid,[.25,.75]),'P21/c screw loci');
assert.ok(planes14.every(e=>e.symbol==='c'&&key(e.normal)==='0,1,0'));
expectSet(planes14.map(e=>[M.dot(e.normal,e.point)]),[[.25],[.75]],'P21/c glide planes');
expectSet(centers14.map(e=>e.point),product(halfGrid,halfGrid,halfGrid),'P21/c inversion centers');

// The complete Pmc21 diagram in the supplied manual contains a 3x3 screw grid,
// three horizontal mirror traces, and three vertical dotted c-glide traces.
const pmc21=inventory(128),axes26=pmc21.elements.filter(e=>e.type==='axis'),planes26=pmc21.elements.filter(e=>e.type==='plane');
assert.equal(pmc21.elements.length,15);assert.equal(axes26.length,9);assert.equal(planes26.length,6);
assert.ok(axes26.every(e=>e.kind==='screw'&&e.symbol==='2_1'&&key(e.direction)==='0,0,1'));
expectSet(axes26.map(e=>[e.point[0],e.point[1]]),product(halfGrid,halfGrid),'Pmc21 complete 21-axis grid');
const mirrors=planes26.filter(e=>e.symbol==='m'),glides=planes26.filter(e=>e.symbol==='c');
assert.equal(mirrors.length,3);assert.equal(glides.length,3);
assert.ok(mirrors.every(e=>key(e.normal)==='1,0,0'));assert.ok(glides.every(e=>key(e.normal)==='0,1,0'));
expectSet(mirrors.map(e=>[e.point[0]]),halfGrid.map(x=>[x]),'Pmc21 mirrors');
expectSet(glides.map(e=>[e.point[1]]),halfGrid.map(x=>[x]),'Pmc21 c glides');
const group26=setting(128),options={operations:group26.operations,basis:M.basis(group26.operations),viewDirection:[0,0,1],labels:false},project=p=>[p[1]*100,p[0]*100];
assert.ok(axes26.every(e=>CrystalSymbols.describe(e.primary,project,options).orientation==='normal'));
for(const e of mirrors)assert.doesNotMatch(CrystalSymbols.svg(e.primary,project,options),/stroke-dasharray/);
for(const e of glides)assert.match(CrystalSymbols.svg(e.primary,project,options),/stroke-dasharray="1 3"/);

// In Ia-3d, the body-center translation adds inversion centers on quarter-grid.
// This is intentionally not a claim that every compound symbol of its plate is tested.
const ia3d=inventory(530),centers230=ia3d.elements.filter(e=>e.type==='point');
assert.equal(centers230.length,35);
expectSet(centers230.map(e=>e.point),product(halfGrid,halfGrid,halfGrid).concat(product([.25,.75],[.25,.75],[.25,.75])),'Ia-3d inversion centers');
assert.equal(new Set(centers230.map(e=>key(e.point.map(M.wrap)))).size,16);
console.log('PASS: independent full-element loci for P-1, P21/c, manual Pmc21 plate, and Ia-3d inversion centers; explicit closed-cell boundary counts.');
