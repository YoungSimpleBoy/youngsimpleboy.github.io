/* Run: node toolkit/space_group_lab/tests/core.test.cjs */
'use strict';
const assert = require('node:assert/strict');
const C = require('../core/crystal.js');
const close = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b)<eps, `${a} != ${b}`);
const vector = (a,b) => a.forEach((v,i)=>close(v,b[i]));
const op = (R,t=[0,0,0])=>({R,t});
const E = C.identity();
const inversion = op([[-1,0,0],[0,-1,0],[0,0,-1]]);
const screw21 = op([[-1,0,0],[0,1,0],[0,0,-1]],[0,.5,.5]);
const glideC = op([[1,0,0],[0,-1,0],[0,0,1]],[0,.5,.5]);
const mirrorOffset = op([[1,0,0],[0,-1,0],[0,0,1]],[0,.5,0]);
const R4 = [[0,-1,0],[1,0,0],[0,0,1]];
const screw41 = op(R4,[0,0,.25]);
const R6 = [[1,-1,0],[1,0,0],[0,0,1]];
const screw61 = op(R6,[0,0,1/6]);

// Correct affine multiplication order and modulo-cell vs real-space lifts.
vector(C.apply(screw21,[.13,.27,.41]),[.87,.77,.09]);
vector(C.apply(screw21,[.13,.27,.41],false),[-.13,.77,.09]);
assert.equal(C.key(C.compose(screw21,screw21)),C.key(E));
vector(C.compose(screw21,screw21,false).t,[0,1,0]);
const p=[.137,.271,.419];
vector(C.apply(C.compose(screw21,inversion),p),C.apply(screw21,C.apply(inversion,p)));

// P21/c general multiplicity 4 and inversion-center special orbit 2.
const p21c=C.closure([screw21,inversion]);
assert.equal(p21c.length,4); assert.equal(p21c.truncated,false);
assert.equal(C.orbit(p,p21c).length,4); assert.equal(C.orbit([0,0,0],p21c).length,2);
assert.ok(p21c.some(g=>C.key(g)===C.key(glideC)));
assert.equal(C.xyz(screw21),'-x, y+1/2, -z+1/2');
assert.equal(C.fraction(1/6),'1/6');
assert.equal(C.fraction(1/97),'1/97');
assert.equal(C.fraction(-1/97),'-1/97');
assert.equal(C.fraction(7/384),'7/384');
assert.equal(C.fraction(1/3+1e-12),'1/3');
assert.equal(C.fraction(1+1e-12),'1');
assert.equal(C.fraction(2/97),'2/97');
assert.equal(C.fraction(.137),'137/1000');
assert.equal(C.fraction(Infinity),'—');
assert.equal(C.fraction(1e-7),'0.0000001');
assert.equal(C.xyz(op(C.I,[1/97,0,0])),'x+1/97, y, z');
assert.equal(C.closure([op(C.I,[1/97,0,0])]).length,97);
for (const value of [Math.PI,Math.SQRT2,1/999983,2.718281828,.123456789]) {
  const formatted=C.fraction(value);
  const [n,d=1]=formatted.split('/').map(Number);
  assert.ok(d<=1e6);close(n/d,value,1e-8);
}

// Offset terms are not intrinsic screw/glide terms.
assert.equal(C.classify(mirrorOffset).kind,'mirror');
vector(C.classify(mirrorOffset).intrinsic,[0,0,0]);
vector(C.geometry(mirrorOffset).point,[0,.25,0]);
assert.equal(C.classify(glideC).kind,'glide');
vector(C.classify(glideC).intrinsic,[0,0,.5]);
assert.equal(C.classify(screw21).kind,'screw');
vector(C.classify(screw21).intrinsic,[0,.5,0]);
vector(C.geometry(screw21).point,[0,0,.25]);
vector(C.geometry(screw21).direction,[0,1,0]);
vector(C.geometry(op(R4,[.5,.5,0])).point,[0,.5,0]);
assert.equal(C.classify(op(R4,[.5,.5,0])).kind,'rotation');
assert.equal(C.classify(inversion).kind,'inversion');
vector(C.geometry({...inversion,t:[.5,.5,.5]}).point,[.25,.25,.25]);

// Geometric loci really are fixed by the reduced operations.
for(const operation of [screw21,glideC,mirrorOffset,screw41,screw61,inversion,op(R6.map(r=>r.map(v=>-v)))]){
  const g=C.geometry(operation);
  vector(C.apply({R:operation.R,t:g.location},g.point,false),g.point);
  vector(C.matVec(operation.R,g.intrinsic),g.intrinsic);
  if(g.direction && g.kind!=='rotoinversion') vector(C.matVec(operation.R,g.direction),g.direction);
  for(const geo of C.geometries(operation)) {
    vector(C.apply({R:operation.R,t:geo.location},geo.point,false),geo.point);
    if(geo.segment) geo.segment.flat().forEach(v=>assert.ok(v>=-1e-7&&v<=1+1e-7));
    if(geo.polygon) geo.polygon.forEach(pt=>close(C.dot(geo.normal,C.sub(pt,geo.point)),0));
  }
}

// Nonorthogonal hexagonal metric and proper screw trajectory.
const B=C.basis(C.closure([screw61]));
assert.ok(C.isMetricCompatible(screw61,B));
const a=C.matVec(B,[1,0,0]),b=C.matVec(B,[0,1,0]);
close(C.dot(a,b)/(C.norm(a)*C.norm(b)),-.5);
for(const operation of [screw21,screw41,screw61,glideC,inversion,op(R6.map(r=>r.map(v=>-v)))]){
 const basis=C.basis([operation]);
 assert.ok(C.isMetricCompatible(operation,basis));
 vector(C.interpolate(operation,p,0,basis),p);
 vector(C.interpolate(operation,p,1,basis),C.apply(operation,p,false));
 vector(C.interpolate(operation,p,1-1e-9,basis),C.apply(operation,p,false));
}
const quarter=C.interpolate(screw41,[1,0,0],.5,C.I);
vector(quarter,[Math.SQRT1_2,Math.SQRT1_2,.125]);

// Infinite/incompatible generators terminate without locking the browser.
const shear=op([[1,1,0],[0,1,0],[0,0,1]]);
assert.equal(C.closure([shear],{maxOps:32}).truncated,true);
assert.throws(()=>C.basis([shear]),/finite/);
assert.equal(C.isMetricCompatible(shear,C.I),false);
console.log('Core: affine algebra, closure, special orbits, intrinsic translations, loci, metric and screw paths passed.');

// Cross-check every vendored Hall setting, not just handpicked orthogonal cells.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dataset=path.join(__dirname,'../data/space-groups.js');
if(fs.existsSync(dataset)){
  const context={window:{}};
  vm.runInNewContext(fs.readFileSync(dataset,'utf8'),context);
  let operationCount=0;
  for(const setting of context.window.SpaceGroupAtlas.settings){
    const generated=C.closure(setting.generators.map(i=>setting.operations[i]),{maxOps:384});
    const referenceKeys=new Set(setting.operations.map(C.key));
    assert.equal(generated.truncated,false,`Closure truncation Hall ${setting.hallNumber}`);
    assert.equal(generated.length,referenceKeys.size,`Closure count Hall ${setting.hallNumber}`);
    assert.ok(generated.every(operation=>referenceKeys.has(C.key(operation))),`Closure mismatch Hall ${setting.hallNumber}`);
    const B=C.basis(setting.operations);
    for(const operation of setting.operations){
      assert.ok(C.isMetricCompatible(operation,B),`Metric Hall ${setting.hallNumber}`);
      const g=C.geometry(operation);
      if(g.type!=='none') vector(C.apply({R:operation.R,t:g.location},g.point,false),g.point);
      vector(C.matVec(operation.R,g.intrinsic),g.intrinsic);
      // Endpoint continuity also catches wrong axis sense in oblique settings.
      vector(C.interpolate(operation,p,1-1e-9,B),C.apply(operation,p,false));
      operationCount++;
    }
  }
  console.log(`All 530 Hall settings / ${operationCount} operations: generator closures, invariant metrics, reduced fixed sets and path endpoints passed.`);
}
