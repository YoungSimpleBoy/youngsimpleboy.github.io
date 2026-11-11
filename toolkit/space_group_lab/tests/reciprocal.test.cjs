'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const M=require('../core/crystal.js'),Q=require('../core/reciprocal.js');
const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const vector=(a,b,eps=1e-8)=>a.forEach((v,i)=>close(v,b[i],eps));
const context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/space-groups.js'),'utf8'),context);
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/learning.js'),'utf8'),context);
const settings=context.window.SpaceGroupAtlas.settings,byHall=new Map(settings.map(s=>[s.hallNumber,s]));
const ops=hall=>byHall.get(hall).operations;

// A deliberately oblique cell: the reciprocal columns must be the dual basis,
// not normalized copies of the direct-cell axes and not multiplied by 2pi.
const B=[[3,1,.4],[0,4,.7],[0,0,5]],Bstar=Q.basis(B);
M.matMul(M.transpose(B),Bstar).forEach((row,i)=>vector(row,M.I[i]));
const reciprocalMetric=Q.metric(B),h=[2,-1,3],g=M.matVec(Bstar,h);
close(M.dot(h,M.matVec(reciprocalMetric,h)),M.dot(g,g));
close(Q.reflection([2,0,0],[M.identity()],[[3,0,0],[0,4,0],[0,0,5]]).d,1.5);
assert.equal(Q.reflection([0,0,0],[M.identity()],M.I).d,Infinity);
assert.equal(Q.reflection([0,0,0],[M.identity()],M.I).origin,true);
assert.throws(()=>Q.transform([1.5,0,0],M.identity()),/integers/);
assert.equal(Q.star([1,2,3],ops(1)).length,1); // No artificial Friedel inversion.
assert.equal(Q.star([1,2,3],ops(2)).length,2);
assert.equal(Q.star([0,0,0],ops(530)).length,1);

// Independent textbook extinction fixtures, before using any structure factors.
const absent=(hall,hkl)=>Q.extinction(hkl,ops(hall)).absent;
assert(absent(529,[1,0,0]));assert(absent(529,[1,1,1]));assert(!absent(529,[1,1,0]));
assert(!absent(529,[2,0,0])); // I: h+k+l even.
assert(absent(523,[1,0,0]));assert(absent(523,[1,1,0]));assert(!absent(523,[1,1,1]));
assert(!absent(523,[2,0,0])); // F: unmixed parity.
assert(absent(6,[0,1,0]));assert(!absent(6,[0,2,0]));assert(!absent(6,[1,1,0])); // P21: 0k0.
assert(absent(81,[0,1,0]));assert(absent(81,[1,0,1]));assert(!absent(81,[1,0,2]));
assert(!absent(81,[1,1,1])); // P21/c: h0l, l even; 0k0, k even.
assert(absent(128,[0,0,1]));assert(absent(128,[1,0,1]));assert(!absent(128,[0,1,1]));
const screw41={R:[[0,-1,0],[1,0,0],[0,0,1]],t:[0,0,1/4]},g41=M.closure([screw41]);
for(let l=-6;l<=6;l++)assert.equal(Q.extinction([0,0,l],g41).absent,l%4!==0);
assert.equal(Q.extinction([1,0,1],g41).absent,false);
assert.equal(Q.extinction([1,0,0],ops(529)).latticeAllowed,false);
assert.equal(Q.extinction([0,1,0],ops(6)).latticeAllowed,true);
assert.equal(Q.extinction([0,1,0],ops(6)).absenceType,'screw-glide');
assert.equal(Q.extinction([1,0,0],ops(529)).absenceType,'lattice');
assert.equal(Q.extinction([0,0,0],ops(530)).absent,false);
const phase=Q.phaseOf([-1,0,0],[1/4,0,0]);
assert.equal(phase.phase24,18);assert.equal(phase.phaseFraction,'3/4');assert.equal(phase.exact,true);
const translated97=M.closure([{R:M.I,t:[1/97,0,0]}]);
assert.equal(Q.extinction([1,0,0],translated97).absent,true);
assert.equal(Q.extinction([97,0,0],translated97).absent,false);

// Deduplicate a special-position orbit only once, without collapsing different
// asymmetric sites or assuming unlike atoms have different (unprovided) f_j.
const inversion=ops(2);
assert.equal(Q.expandSites([{point:[0,0,0]}],inversion).length,1);
assert.equal(Q.expandSites([{position:[.17,.29,.37]}],inversion).length,2);
assert.equal(Q.expandSites([{point:[0,0,0]},{point:[0,0,0],weight:.5}],inversion).length,2);
const weighted=Q.structureFactor([1,0,0],[{point:[0,0,0],weight:2},{point:[.5,0,0],weight:1}]);
close(weighted.re,1);close(weighted.im,0);close(weighted.normalizedIntensity,1/9);
vector(weighted.polygon.at(-1),[weighted.re,weighted.im]);
assert.equal(Q.structureFactor([1,0,0],[]).normalizedIntensity,0);
assert.throws(()=>Q.structureFactor([1,0,0],[{point:[NaN,0,0]}]),/finite/);

// Diamond's 222 zero is motif-specific: allowed by Fd-3m for a general orbit,
// but zero for the supplied 8a carbon orbit. Never call that a space-group
// systematic absence. 200, in contrast, is a true glide-related absence.
const diamond=context.window.CrystalLearning.examples.find(e=>e.id==='diamond');
const diamondSites=Q.expandSites(diamond.sites,ops(diamond.hallNumber));
assert.equal(diamondSites.length,8);
const diamond222=Q.reflection([2,2,2],ops(526),M.I,{sites:diamondSites});
assert.equal(diamond222.absent,false);assert.equal(diamond222.modelZero,true);
assert.equal(Q.reflection([2,0,0],ops(526),M.I,{sites:diamondSites}).absent,true);
assert.equal(Q.reflection([4,0,0],ops(526),M.I,{sites:diamondSites}).modelZero,false);

// Ewald construction uses the same no-2pi convention: center=-k_in, r=1/lambda.
const elastic=Q.ewald([1,0,-1],M.I,1);
vector(elastic.kIn,[0,0,1]);vector(elastic.kOut,[1,0,0]);vector(elastic.center,[0,0,-1]);
assert.equal(elastic.onSphere,true);close(elastic.twoTheta,Math.PI/2);close(elastic.scatteringAngle,Math.PI/2);
const off=Q.ewald([1,0,0],M.I,1);assert(off.accessible);assert(!off.onSphere);close(off.twoTheta,Math.PI/3);
assert.equal(Q.ewald([3,0,0],M.I,1).accessible,false);
assert.equal(Q.ewald([0,0,0],M.I,1).onSphere,false);
assert.throws(()=>Q.ewald([1,0,0],M.I,0),/positive/);
assert.throws(()=>Q.ewald([1,0,0],M.I,1,[0,0,0]),/nonzero/);

// Cross-check all 530 Hall settings against independent direct complex sums of
// three generic orbits. No extinction labels are imported from a prewritten table.
// Several generic points prevent a numerical accidental zero masquerading as an
// identically-zero Fourier coefficient.
const seeds=[Q.genericPoint,[Math.sqrt(7)/13,Math.sqrt(11)/17,Math.sqrt(13)/19],[Math.sqrt(17)/23,Math.sqrt(19)/29,Math.sqrt(23)/31]];
const indices=[];
for(let h=-2;h<=2;h++)for(let k=-2;k<=2;k++)for(let l=-2;l<=2;l++)if(h||k||l)indices.push([h,k,l]);
let comparisons=0,absences=0;
for(const setting of settings){
 const operations=M.closure(setting.generators.map(i=>setting.operations[i]));
 const direct=M.basis(operations),reciprocal=Q.basis(direct);
 const generated=seeds.map(seed=>M.orbit(seed,operations).map(p=>p.point));
 const shifted=operations.map(op=>({R:op.R,t:M.add(op.t,M.sub(seeds[1],M.matVec(op.R,seeds[1])))}));
 for(const hkl of indices){
  const result=Q.extinction(hkl,operations);
  let maxAmplitude=0;
  for(const orbit of generated){
   let real=0,imaginary=0;
   for(const p of orbit){const a=2*Math.PI*(hkl[0]*p[0]+hkl[1]*p[1]+hkl[2]*p[2]);real+=Math.cos(a);imaginary+=Math.sin(a);}
   maxAmplitude=Math.max(maxAmplitude,Math.hypot(real,imaginary)/orbit.length);
  }
  if(result.absent){assert(maxAmplitude<1e-10,`Forbidden amplitude Hall ${setting.hallNumber}, ${hkl}: ${maxAmplitude}`);absences++;}
  else assert(maxAmplitude>1e-7,`Allowed but identically zero? Hall ${setting.hallNumber}, ${hkl}: ${maxAmplitude}`);
  assert.equal(result.absent,Q.extinction(hkl,shifted).absent,`Origin shift Hall ${setting.hallNumber}, ${hkl}`);
  comparisons++;
 }
 const testH=[1,2,-3],p=seeds[0],sites=generated[0].map(point=>({point}));
 const F=Q.structureFactor(testH,sites);
 for(const op of operations){
  const hPrime=Q.transform(testH,op);
  // Active dual transform preserves h·x when translations are stripped off.
  close(M.dot(hPrime,M.matVec(op.R,p)),M.dot(testH,p));
  const physicalR=M.matMul(direct,M.matMul(op.R,M.inverse3(direct)));
  vector(M.matVec(reciprocal,hPrime),M.matVec(physicalR,M.matVec(reciprocal,testH)));
  // Independently verify the +phase F(h) relation, including translations.
  const related=Q.structureFactor(M.matVec(M.transpose(op.R),testH),sites),angle=2*Math.PI*M.dot(testH,op.t);
  close(F.re,Math.cos(angle)*related.re-Math.sin(angle)*related.im,1e-7);
  close(F.im,Math.sin(angle)*related.re+Math.cos(angle)*related.im,1e-7);
 }
}
console.log(`PASS: reciprocal dual/metric, active R^-T action and Fourier phase relation; ${comparisons} reflection checks over all 530 settings (${absences} systematic absences), each checked against three generic-orbit sums and arbitrary origin shifts; I/F/21/c/41, diamond model zeros, phase polygons and Ewald geometry.`);
