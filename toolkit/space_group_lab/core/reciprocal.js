/* Reciprocal geometry and kinematic, equal-weight teaching structure factors.
 * Fractional coordinates and Miller indices are COLUMN vectors. Direct basis
 * vectors are the columns of B. Crystallographic convention: B* = B^-T, no 2π.
 * F(h) = sum_j f_j exp(+2π i h^T x_j).
 * A space-group operation x' = R x + t implies
 * F(h) = exp(+2π i h^T t) F(R^T h). This is distinct from the ACTIVE dual action
 * h' = R^-T h, which preserves the pairing h'^T x' = h^T x + h'^T t.
 * Sources: IUCr Rotation matrices and translation vectors, §5;
 * https://dictionary.iucr.org/Structure_factor
 * ITB §1.4.2: https://onlinelibrary.wiley.com/iucr/itc/Bb/ch1o4v0001/sec1o4o2/
 * Systematic absences are derived from the COMPLETE operation closure, never
 * inferred from one numerical structure-factor zero or a group-name lookup.
 */
(function (root) {
  'use strict';
  const M = root.CrystalMath || (typeof require === 'function' ? require('./crystal.js') : null);
  if (!M) throw new Error('CrystalMath must load before CrystalReciprocal');
  const TAU = 2 * Math.PI, EPS = 1e-8;
  const clean = v => Math.abs(v) < 1e-12 ? 0 : v;
  const integral = h => {
    if (!Array.isArray(h) || h.length !== 3 || h.some(v => !Number.isSafeInteger(v)))
      throw new Error('Miller indices must be three safe integers');
    return h;
  };
  const equal = (a,b) => a.every((v,i)=>Math.abs(v-b[i])<EPS);
  const isTranslation = R => R.every((r,i)=>r.every((v,j)=>Math.abs(v-(i===j?1:0))<EPS));
  const mod = (v,d) => ((v % d) + d) % d;
  const genericPoint = [Math.SQRT2/7, Math.sqrt(3)/8, Math.sqrt(5)/9];
  const basis = B => M.transpose(M.inverse3(B));
  const metric = B => { const reciprocal = basis(B); return M.matMul(M.transpose(reciprocal),reciprocal); };
  function reciprocalOperation(op) {
    return {R:M.transpose(M.inverse3(op.R)).map(r=>r.map(clean)),t:[0,0,0]};
  }
  function transform(hkl, op) {
    integral(hkl);
    return M.matVec(reciprocalOperation(op).R,hkl).map(v=>Math.abs(v-Math.round(v))<EPS?Math.round(v):v);
  }
  function star(hkl, operations) {
    integral(hkl);
    const seen = new Set(), out = [];
    for (const op of operations) {
      const h = transform(hkl,op), key=h.join(',');
      if (!seen.has(key)) { seen.add(key); out.push(h); }
    }
    return out;
  }
  function phaseOf(hkl,t) {
    // Operations produced by closure lose t24 metadata. Recover it only when
    // all translation components really lie on the conventional 1/24 grid.
    const t24 = t.map(v=>Math.round(v*24));
    const grid = t.every((v,i)=>Math.abs(v*24-t24[i])<EPS);
    const dot24 = grid ? M.dot(hkl,t24) : NaN;
    if (grid && Number.isSafeInteger(dot24)) {
      const phase24 = mod(dot24,24), phase = phase24/24;
      return {phase,phase24,phaseFraction:M.fraction(phase),exact:true,nontrivial:phase24!==0};
    }
    const raw = M.dot(hkl,t), residual = raw-Math.round(raw);
    const phase = Math.abs(residual)<EPS ? 0 : mod(raw,1);
    return {phase,phase24:null,phaseFraction:M.fraction(phase),exact:false,nontrivial:Math.abs(residual)>=EPS};
  }
  function extinction(hkl,operations) {
    integral(hkl);
    const witnesses = [];
    let stabilizerCount = 0, latticeAllowed = true;
    operations.forEach((operation,opIndex)=>{
      if (!equal(M.matVec(M.transpose(operation.R),hkl),hkl)) return;
      stabilizerCount++;
      const phase = phaseOf(hkl,operation.t);
      if (!phase.nontrivial) return;
      const translation = isTranslation(operation.R);
      if (translation) latticeAllowed = false;
      const kind = translation ? 'translation' : M.classify(operation).kind;
      witnesses.push({opIndex,operation,...phase,kind,translation});
    });
    const absent = witnesses.length > 0;
    return {absent,allowed:!absent,latticeAllowed,stabilizerCount,witnesses,
      absenceType:!latticeAllowed?'lattice':absent?'screw-glide':null};
  }
  function sitePoint(site) {
    const p = Array.isArray(site) ? site : site.point || site.position || site.xyz;
    if (!Array.isArray(p) || p.length!==3 || p.some(v=>!Number.isFinite(v)))
      throw new Error('Each scattering site needs three finite fractional coordinates');
    return p;
  }
  function siteWeight(site) {
    const weight = Array.isArray(site) ? 1 : (site.weight ?? site.occupancy ?? 1);
    if (!Number.isFinite(weight)) throw new Error('Scattering weights must be finite real numbers');
    return weight;
  }
  function expandSites(sites,operations) {
    // Deduplicate WITHIN each asymmetric site's orbit. Two independently
    // supplied sites remain independent contributions, including occupancies.
    return sites.flatMap((site,siteIndex)=>{
      const p = sitePoint(site), weight=siteWeight(site);
      return M.orbit(p,operations).map(({point,opIndex})=>({
        point,weight,siteIndex,opIndex,element:site.element || null,
      }));
    });
  }
  function structureFactor(hkl,sites) {
    integral(hkl);
    let re=0,im=0,weightSum=0,signedWeightSum=0;
    const polygon=[[0,0]],terms=[];
    sites.forEach((site,siteIndex)=>{
      const point=sitePoint(site),weight=siteWeight(site),phase=M.wrap(M.dot(hkl,point)),angle=TAU*phase;
      const real=weight*Math.cos(angle),imaginary=weight*Math.sin(angle);
      terms.push({point:point.slice(),weight,siteIndex:site.siteIndex??siteIndex,
        opIndex:site.opIndex??null,phase,angle,re:clean(real),im:clean(imaginary)});
      re+=real;im+=imaginary;weightSum+=Math.abs(weight);signedWeightSum+=weight;
      polygon.push([clean(re),clean(im)]);
    });
    re=clean(re);im=clean(im);
    const intensity=re*re+im*im,amplitude=Math.sqrt(intensity);
    return {re,im,amplitude,intensity,phase:amplitude>EPS?Math.atan2(im,re):null,
      normalizedIntensity:weightSum?intensity/(weightSum*weightSum):0,
      weightSum,signedWeightSum,terms,polygon,
      modelZero:amplitude<=EPS*Math.max(1,weightSum)};
  }
  function createContext(operations,B,options={}) {
    const reciprocal=basis(B),reciprocalMetric=M.matMul(M.transpose(reciprocal),reciprocal);
    const sites=options.sites ?? expandSites([{point:options.seed || genericPoint}],operations);
    const rotations=[],seen=new Set();
    operations.forEach(op=>{
      const R=reciprocalOperation(op).R,k=R.flat().join(',');
      if (!seen.has(k)) {seen.add(k);rotations.push(R);}
    });
    const orbit = hkl => {
      integral(hkl);
      const keys=new Set(),out=[];
      rotations.forEach(R=>{const h=M.matVec(R,hkl).map(v=>Math.round(v)),k=h.join(',');if(!keys.has(k)){keys.add(k);out.push(h);}});
      return out;
    };
    const reflection = hkl => {
      integral(hkl);
      const g=M.matVec(reciprocal,hkl),q=M.norm(g),factor=structureFactor(hkl,sites);
      const absence=extinction(hkl,operations);
      return {hkl:hkl.slice(),g,cartesian:g,q,d:q>EPS?1/q:Infinity,origin:hkl.every(v=>v===0),
        ...absence,star:orbit(hkl),reciprocalOrbit:orbit(hkl),factor,
        intensity:factor.intensity,normalizedIntensity:factor.normalizedIntensity,
        modelZero:!absence.absent&&factor.modelZero};
    };
    return {basis:reciprocal,metric:reciprocalMetric,sites,reflection,
      extinction:hkl=>extinction(hkl,operations),star:orbit};
  }
  function reflection(hkl,operations,B,options={}) {
    return createContext(operations,B,options).reflection(hkl);
  }
  function ewald(hkl,B,wavelength,incident=[0,0,1],options={}) {
    integral(hkl);
    if (!(wavelength>0) || !Number.isFinite(wavelength)) throw new Error('Wavelength must be positive');
    if (!Array.isArray(incident)||incident.length!==3||incident.some(v=>!Number.isFinite(v))||M.norm(incident)<EPS)
      throw new Error('Incident beam needs a nonzero Cartesian direction');
    const tolerance=options.tolerance??1e-7;
    if (!Number.isFinite(tolerance)||tolerance<0) throw new Error('Ewald tolerance must be nonnegative');
    const radius=1/wavelength,unit=M.unit(incident),kIn=M.scale(unit,radius),g=M.matVec(basis(B),hkl);
    const kOut=M.add(kIn,g),error=M.norm(kOut)-radius,q=M.norm(g),origin=q<EPS;
    const accessible=!origin && q<=2*radius+EPS;
    const scatteringAngle=M.norm(kOut)>EPS?Math.acos(Math.max(-1,Math.min(1,M.dot(unit,M.unit(kOut))))):null;
    return {g,kIn,kOut,center:M.scale(kIn,-1),radius,error,q,wavelength,origin,
      onSphere:!origin&&Math.abs(error)<=tolerance,accessible,
      twoTheta:accessible?2*Math.asin(Math.min(1,wavelength*q/2)):null,
      scatteringAngle,tolerance};
  }
  root.CrystalReciprocal={basis,metric,reciprocalOperation,transform,star,phaseOf,extinction,
    expandSites,structureFactor,createContext,reflection,ewald,genericPoint:genericPoint.slice()};
  if (typeof module!=='undefined'&&module.exports) module.exports=root.CrystalReciprocal;
})(typeof window!=='undefined'?window:globalThis);
