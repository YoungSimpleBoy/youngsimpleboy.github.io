import {createEngine} from './engine.js?v=experience-1';
import {createAtlas} from './atlas.js?v=experience-1';
import {createMicroscope} from './microscope.js';
import {inputDistance,nearestTraining,makeProbe,interpolateInput} from './evidence.js';
import {createGenerativeView} from './generative-view.js?v=quality-2';
import {createTransformerView} from './transformer-view.js?v=flow-2';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const C = {paper:'#f6f5f0',ink:'#353b31',sage:'#8b9d80',clay:'#bd846b',line:'#d5dacc',faint:'#e6e9df',muted:'#a2aa96'};
const TAU = Math.PI * 2;
const clamp = (x,a=0,b=1) => Math.max(a,Math.min(b,x));
const lerp = (a,b,t) => a+(b-a)*t;
const rgba = (hex,a) => {const n=parseInt(hex.slice(1),16); return `rgba(${n>>16},${(n>>8)&255},${n&255},${clamp(a)})`;};
const mix = (a,b,t) => {let A=parseInt(a.slice(1),16),B=parseInt(b.slice(1),16);return `rgb(${Math.round(lerp(A>>16,B>>16,t))},${Math.round(lerp(A>>8&255,B>>8&255,t))},${Math.round(lerp(A&255,B&255,t))})`;};
const copy = (x) => structuredClone(x);
const models = new Map();
const surfaces = {};
let engine, kind='mlp', prediction, running=false, split='train', selectedIndex=0;
let dirty=true, analyticsDirty=true, heatDirty=true, lastTrain=0, lastNetworkFrame=-Infinity, landscape=null, landscapeStep=-12, path=[];
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
let sampleHits=[], drag=null, reducedMotion=motionPreference.matches;
motionPreference.addEventListener('change',event=>{reducedMotion=event.matches;dirty=true;});
let hoveredSample=-1;
let linkMode=false,graphAnchor=null;
let atlas,microscope,inspected={},networkHits=[];
let generativeView,transformerView;
const isGenerative=(value=kind)=>value==='vae'||value==='gan';
const isSpecial=(value=kind)=>isGenerative(value)||value==='transformer';
const specialView=()=>kind==='transformer'?transformerView:generativeView;
let probeBase=null,probeTip=null,probeAmount=0,probeIndex=0,nearest=[],beforeModel=null,beforePrediction=null;
const distanceReferences=new WeakMap();

function context(id){
  const el=$(`#${id}`),box=el.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);
  if(!surfaces[id] || surfaces[id].w!==box.width || surfaces[id].h!==box.height || surfaces[id].dpr!==dpr){
    el.width=Math.round(box.width*dpr);el.height=Math.round(box.height*dpr);
    surfaces[id]={el,ctx:el.getContext('2d'),w:box.width,h:box.height,dpr};
    heatDirty=true;analyticsDirty=true;dirty=true;
  }
  const s=surfaces[id];s.ctx.setTransform(dpr,0,0,dpr,0,0);s.ctx.clearRect(0,0,s.w,s.h);return s;
}
function line(c,x1,y1,x2,y2,color=C.line,width=1,dash=[]){c.beginPath();c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();c.setLineDash([]);}
function circle(c,x,y,r,fill,stroke,width=1){c.beginPath();c.arc(x,y,Math.max(0,r),0,TAU);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}
function rect(c,x,y,w,h,fill,stroke,r=0){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}}
function shape(c,x,y,size,target,fill,stroke,width=1){
  if(target===0)circle(c,x,y,size*.52,fill,stroke,width);
  else{c.beginPath();c.rect(x-size*.46,y-size*.46,size*.92,size*.92);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}}
}
function arrow(c,x1,y1,x2,y2,color=C.line,width=1){line(c,x1,y1,x2,y2,color,width);let a=Math.atan2(y2-y1,x2-x1),s=4;line(c,x2,y2,x2-Math.cos(a-.65)*s,y2-Math.sin(a-.65)*s,color,width);line(c,x2,y2,x2-Math.cos(a+.65)*s,y2-Math.sin(a+.65)*s,color,width);}
function curve(c,points,color,width=1,dash=[]){c.beginPath();c.moveTo(...points[0]);for(let p of points.slice(1))c.lineTo(...p);c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
function signalColor(v){return v<0?C.clay:C.sage;}
function valueColor(v){return mix(C.paper,signalColor(v),clamp(Math.abs(v)*.8+.12));}
function pulse(c,x1,y1,x2,y2,phase,offset=0,color=C.sage){if(reducedMotion)return;const t=(phase+offset)%1;if(t<.75){circle(c,lerp(x1,x2,t/.75),lerp(y1,y2,t/.75),2.1,color);}}
function activate(){dirty=true;analyticsDirty=true;}
function updatePrediction(){prediction=engine.predict();beforePrediction=beforeModel?.predict(engine.input)||null;nearest=nearestTraining(engine,engine.input,3);dirty=true;analyticsDirty=true;document.body.dataset.model=kind;document.body.dataset.step=engine.stepCount;document.body.dataset.probability=prediction.probs[0].toFixed(5);document.body.dataset.inputDistance=(nearest[0]?.distance??0).toFixed(6);document.body.dataset.trainingCount=engine.samples.filter(s=>s.split==='train').length;document.body.dataset.beforeProbability=beforePrediction?beforePrediction.probs[0].toFixed(5):'';microscope?.update(engine,inspected);inspected=microscope?.selection||inspected;atlas?.update(engine,selectedIndex);}
function resetProbe(){probeBase=copy(engine.input);probeTip=makeProbe(kind,probeBase);probeAmount=0;probeIndex=selectedIndex;$('#probe').value=0;renderProbe();}
function changeProbe(value){setRunning(false);probeAmount=clamp(value);$('#probe').value=probeAmount*100;engine.input=interpolateInput(kind,probeBase,probeTip,probeAmount);selectedIndex=probeAmount===0?probeIndex:-1;updatePrediction();activate();}
function renderProbe(){for(const [id,input] of [['probe-origin',probeBase],['probe-destination',probeTip]]){if(!input)continue;const cv=$('#'+id);cv.width=48;cv.height=48;const c=cv.getContext('2d');c.scale(2,2);miniInput(c,input,kind,3,3,18,18,.85);}}
function inspectUnit(selection){inspected=selection;microscope.update(engine,inspected);inspected=microscope.selection;activate();}

function useModel(next){
  setRunning(false);
  if(engine&&!isSpecial())models.set(kind,{engine,path,selectedIndex,beforeModel,probeBase,probeTip,probeAmount,probeIndex});
  $('#discriminative-main').hidden=isSpecial(next);$('#generative-main').hidden=!isGenerative(next);$('#transformer-main').hidden=next!=='transformer';
  $$('.model').forEach(b=>{const on=b.dataset.model===next;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on);});
  generativeView.deactivate();transformerView.deactivate();
  if(isSpecial(next)){kind=next;specialView().activate(next);syncRate();return;}
  kind=next;const saved=models.get(next);engine=saved?.engine||createEngine(next,73);path=saved?.path||[];selectedIndex=saved?.selectedIndex??0;
  if(!saved){engine.sample(0);engine.selectedTarget=engine.samples[0].target;}
  beforeModel=saved?.beforeModel||null;
  if(saved){({probeBase,probeTip,probeAmount,probeIndex}=saved);$('#probe').value=probeAmount*100;renderProbe();}else resetProbe();
  landscape=null;heatDirty=true;inspected={};
  $$('.model').forEach(b=>{const on=b.dataset.model===kind;b.classList.toggle('active',on);b.setAttribute('aria-pressed',on);});
  $('#clear-input').hidden=kind!=='cnn';
  $('#edit-edges').hidden=kind!=='gnn';graphAnchor=null;
  $('#input').setAttribute('aria-label',({mlp:'拖动圆环改变二维输入；方向键微调',cnn:'在方格上绘制输入；点击已填色格可擦除',rnn:'拖动序列控制点改变时序输入',gnn:'拖动节点改变布局；点击节点切换特征'})[kind]);
  syncTarget();syncRate();updatePrediction();activate();
  $('.workbench').classList.remove('changing');requestAnimationFrame(()=>$('.workbench').classList.add('changing'));
}
function syncTarget(){$$('[data-target]').forEach(b=>{const on=+b.dataset.target===engine.selectedTarget;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',on);});}
function syncRate(){const min=isSpecial()?0.0001:0.001,max=isSpecial()?0.03:0.12,model=isSpecial()?specialView().engine:engine;$('#rate').value=clamp(Math.log(model.learningRate/min)/Math.log(max/min))*100;}
function setRunning(value){if(!value&&running&&isGenerative())generativeView.flush({force:true});running=value;document.body.dataset.running=String(value);$('#play').classList.toggle('playing',value);$('#play').setAttribute('aria-pressed',value);$('#play').setAttribute('aria-label',value?'暂停学习':'开始学习');activate();}
function train(steps=1){if(isSpecial()){specialView().train(steps);return;}engine.train(steps);updatePrediction();heatDirty=true;if(engine.stepCount-landscapeStep>=12||steps===1)landscape=null;activate();}

let heatCache=null;
function drawInput(time){
  const {ctx:c,w,h}=context('input'),pad=Math.max(16,w*.08),inner=w-pad*2;
  if(kind==='mlp'){
    if(heatDirty || !heatCache || heatCache.width!==Math.round(w)){
      heatCache=document.createElement('canvas');heatCache.width=Math.round(w);heatCache.height=Math.round(h);const b=heatCache.getContext('2d'),n=26;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){const p=engine.predict([(x+.5)/n*2-1,1-(y+.5)/n*2]).probs[0];b.fillStyle=mix('#ebe4d9','#e0e7d9',p);b.fillRect(x*w/n,y*h/n,w/n+1,h/n+1);}
      heatDirty=false;
    }
    c.drawImage(heatCache,0,0,w,h);
    for(let i=1;i<8;i++){line(c,w*i/8,0,w*i/8,h,rgba(C.paper,.65));line(c,0,h*i/8,w,h*i/8,rgba(C.paper,.65));}
    for(let s of engine.samples){const x=(s.input[0]+1)/2*w,y=(1-s.input[1])/2*h,col=s.target?C.clay:C.sage;shape(c,x,y,4.5,s.target,s.split==='train'?rgba(col,.65):C.paper,rgba(col,.7));}
    const x=(engine.input[0]+1)/2*w,y=(1-engine.input[1])/2*h;
    line(c,x,0,x,h,rgba(C.ink,.16),1,[2,4]);line(c,0,y,w,y,rgba(C.ink,.16),1,[2,4]);
    circle(c,x,y,11,C.paper,C.ink,1.2);circle(c,x,y,3.5,C.ink);circle(c,x,y,16,null,rgba(C.ink,.1));
  }else if(kind==='cnn'){
    const cell=inner/8;
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){let v=engine.input[y*8+x];rect(c,pad+x*cell+1,pad+y*cell+1,cell-2,cell-2,mix('#e4e7dc',C.ink,v),null,1);}
    {const xx=inspected.col??2,yy=inspected.row??2;rect(c,pad+xx*cell,pad+yy*cell,cell*3,cell*3,rgba(C.sage,.10),rgba(C.ink,.55),1);}
    const a=pad+inner+5;line(c,a,pad,a,pad+inner,C.line);line(c,a-2,pad,a+2,pad,C.line);line(c,a-2,pad+inner,a+2,pad+inner,C.line);
  }else if(kind==='rnn'){
    for(let y=1;y<5;y++)line(c,pad,h*y/5,w-pad,h*y/5,rgba(C.line,.75),1,[2,5]);
    const coords=engine.input.map((v,i)=>[pad+i*inner/9,pad+(1-v)/2*(h-2*pad)]);
    for(let i=0;i<10;i++)line(c,coords[i][0],h-pad,coords[i][0],coords[i][1],rgba(C.sage,.25));
    curve(c,coords,C.ink,1.5);coords.forEach(([x,y],i)=>{circle(c,x,y,4.5,C.paper,C.ink,1.2);if(drag?.index===i)circle(c,x,y,9,null,rgba(C.ink,.2));});
    arrow(c,pad,h-pad+7,w-pad,h-pad+7,C.muted);
  }else{
    const nodes=engine.input.nodes.map(n=>({x:pad+(n.x+1)/2*inner,y:pad+(1-n.y)/2*(h-pad*2),value:n.value}));
    for(let [a,b] of engine.input.edges){const A=nodes[a],B=nodes[b];line(c,A.x,A.y,B.x,B.y,rgba(C.ink,.23),1.2);}
    nodes.forEach((n,i)=>{circle(c,n.x,n.y,10,C.paper,rgba(C.ink,.4));shape(c,n.x,n.y,9,n.value>0?0:1,n.value>0?C.sage:C.clay);if(drag?.index===i||graphAnchor===i)circle(c,n.x,n.y,15,null,rgba(C.ink,.4));if(linkMode&&graphAnchor!==null&&graphAnchor!==i){line(c,nodes[graphAnchor].x,nodes[graphAnchor].y,n.x,n.y,rgba(C.ink,.12),1,[2,5]);}});
  }
}

function edge(c,a,b,v,phase,offset,active){const magnitude=clamp(Math.abs(v));line(c,a[0],a[1],b[0],b[1],rgba(signalColor(v),.11+magnitude*.22),.6+magnitude*.6);if(active)pulse(c,...a,...b,phase,offset,rgba(signalColor(v),.75));}
function drawNetwork(time){
  const {ctx:c,w,h}=context('network'),active=!reducedMotion,phase=reducedMotion?0:(time%1900)/1900,back=running&&!reducedMotion&&(time%1500)>1200;
  networkHits=[];const param=microscope?.parameter;const shared=(x,y,strong=false)=>{circle(c,x,y,strong?4.2:2.8,C.paper,strong?C.ink:rgba(C.ink,.35),1);circle(c,x,y,strong?1.2:.8,strong?C.ink:rgba(C.ink,.4));};
  if(kind==='mlp'){
    const layers=prediction.layers||[engine.input,Array(6).fill(0),Array(5).fill(0),prediction.probs];
    const nodeRadius=Math.min(8.5,w*.039,h*.05),counts=[2,6,5,2],positions=counts.map((n,l)=>Array.from({length:n},(_,i)=>[lerp(w*.12,w*.87,l/3),h/2+(i-(n-1)/2)*Math.min(38,(h-38)/6)]));
    arrow(c,0,h/2,positions[0][0][0]-14,h/2,C.line);
    for(let l=0;l<3;l++)for(let a=0;a<counts[l];a++)for(let b=0;b<counts[l+1];b++){
      const activation=layers[l]?.[a]??0,weight=prediction.weights?.[l]?.[a]?.[b]??1,v=Math.tanh(activation*weight);
      edge(c,positions[l][a],positions[l+1][b],v,back?1-phase:phase,l*.24+(a+b)*.037,active&&(a+b)%3===0);
      const name=l===0?'w1':l===1?'w2':'out';if(param?.name===name&&param.index===b*counts[l]+a)shared(lerp(positions[l][a][0],positions[l+1][b][0],.5),lerp(positions[l][a][1],positions[l+1][b][1],.5),true);
    }
    for(let l=0;l<4;l++)positions[l].forEach(([x,y],i)=>{const v=layers[l]?.[i]??0,r=l===0||l===3?nodeRadius+1:nodeRadius;circle(c,x,y,r,C.paper,rgba(C.ink,.31));circle(c,x,y,Math.max(1.5,r-2.5),valueColor(v));if(active&&Math.floor(phase*4)===l)circle(c,x,y,r+4,null,rgba(back?C.clay:C.sage,.21));});
    for(let l=1;l<=2;l++)positions[l].forEach(([x,y],i)=>{networkHits.push({x,y,r:17,selection:{layer:l-1,unit:i}});if(inspected.layer===l-1&&inspected.unit===i){circle(c,x,y,nodeRadius+4,null,C.ink,1.2);line(c,x,y+nodeRadius+7,x,h-25,rgba(C.ink,.15),1,[2,4]);}});
    arrow(c,w*.9,h/2,w,h/2,C.line);
    for(let l=0;l<4;l++){circle(c,positions[l][0][0],h-24,1.7,active&&Math.floor(phase*4)===l?C.ink:C.line);}
  }else if(kind==='cnn'){
    const mapSize=Math.min(54,w*.18,h*.24),poolSize=mapSize*.68,gap=Math.min(87,h*.29),ys=[h/2-gap,h/2,h/2+gap],x1=w*.27,x2=w*.64,x3=w*.9;
    arrow(c,0,h/2,w*.09,h/2,C.line);
    const drawMap=(map,x,y,size)=>{const n=map?.length||6,cell=size/n;for(let row=0;row<n;row++)for(let col=0;col<n;col++)rect(c,x-size/2+col*cell+.5,y-size/2+row*cell+.5,Math.max(.3,cell-.6),Math.max(.3,cell-.6),valueColor(map?.[row]?.[col]??0),null,.5);};
    for(let k=0;k<3;k++){
      edge(c,[w*.09,h/2],[x1-mapSize/2-5,ys[k]],.5,phase,k*.18,active);
      edge(c,[x1+mapSize/2+5,ys[k]],[x2-poolSize/2-7,ys[k]],.5,phase,k*.18+.25,active);
      for(let i=0;i<2;i++)edge(c,[x2+poolSize/2+6,ys[k]],[x3-7,h/2+(i-.5)*34],prediction.probs[i],phase,k*.1+.5,active);
      drawMap(prediction.maps?.[k],x1,ys[k],mapSize);drawMap(prediction.pooledMaps?.[k],x2,ys[k],poolSize);
      for(let row=0;row<6;row++)for(let col=0;col<6;col++){const xx=x1-mapSize/2+(col+.5)*mapSize/6,yy=ys[k]-mapSize/2+(row+.5)*mapSize/6;networkHits.push({x:xx,y:yy,r:mapSize/12+1,selection:{filter:k,row,col}});if(inspected.filter===k){if(inspected.row===row&&inspected.col===col)rect(c,xx-mapSize/12,yy-mapSize/12,mapSize/6,mapSize/6,null,C.ink);else circle(c,xx,yy,.65,rgba(C.ink,.4));}}
      const f=prediction.filters?.[k];if(f && w>240){drawMap(f,x1-mapSize*.68,ys[k]-mapSize*.67,mapSize*.35);}
    }
    for(let i=0;i<2;i++){circle(c,x3,h/2+(i-.5)*34,8,C.paper,C.line);circle(c,x3,h/2+(i-.5)*34,4.5,mix(C.paper,i?C.clay:C.sage,prediction.probs[i]));}
    arrow(c,x3+14,h/2,w,h/2,C.line);
  }else if(kind==='rnn'){
    const small=w<300,cols=small?5:10,rows=small?2:1,cell=Math.min(31,(w-16)/cols*.70,h/(rows*3.6)),step=(w-16)/cols,states=prediction.states||[],rowGap=Math.min(100,h*.44),stem=Math.min(47,h/(rows*3.3)),loop=Math.min(cell*1.8,h/(rows*3));
    const pts=Array.from({length:10},(_,i)=>[8+step*(i%cols+.5),h*.45+(Math.floor(i/cols)-(rows-1)/2)*rowGap]);
    for(let i=0;i<10;i++){
      const [x,y]=pts[i],prev=pts[i-1];
      if(prev){if(i%cols===0){c.beginPath();c.moveTo(prev[0],prev[1]+cell/2);c.bezierCurveTo(prev[0],prev[1]+rowGap*.55,x,y-rowGap*.55,x,y-cell/2);c.strokeStyle=C.line;c.stroke();}else{arrow(c,prev[0]+cell/2+2,y,x-cell/2-2,y,C.line);if(active)pulse(c,prev[0]+cell/2,y,x-cell/2,y,phase,i*.07);}}
      rect(c,x-cell/2,y-cell/2,cell,cell,C.paper,rgba(C.ink,.3),3);
      const ss=states[i]||[];for(let j=0;j<5;j++){const inset=Math.min(4,cell*.16),bh=(cell-2*inset)/5;rect(c,x-cell/2+inset,y-cell/2+inset+j*bh,cell-2*inset,Math.max(.6,bh-.6),valueColor(ss[j]??0),null,.3);}
      networkHits.push({x,y,r:Math.max(12,cell*.65),selection:{time:i,unit:inspected.unit??0}});if(inspected.time===i)rect(c,x-cell/2-3,y-cell/2-3,cell+6,cell+6,null,C.ink,4);
      line(c,x,y+cell/2,x,y+stem-4,C.line);circle(c,x,y+stem,Math.min(3.5,cell*.2),valueColor(engine.input[i]));
      c.beginPath();c.moveTo(x-cell*.2,y-cell/2);c.bezierCurveTo(x-cell,y-loop,x+cell,y-loop,x+cell*.2,y-cell/2);c.strokeStyle=rgba(C.ink,.2);c.stroke();
      shared(x,param?.name==='wx'?y+stem*.7:y-cell*.95,i===inspected.time);
      if(active&&Math.floor(phase*10)===i)rect(c,x-cell/2-3,y-cell/2-3,cell+6,cell+6,null,rgba(C.sage,.6),5);
    }
    arrow(c,0,pts[0][1],pts[0][0]-cell/2-3,pts[0][1],C.line);const last=pts[9];arrow(c,last[0]+cell/2+3,last[1],w,last[1],C.line);
    line(c,w*.12,h-19,w*.88,h-19,rgba(C.line,.7),1,[2,4]);for(let i=0;i<10;i++)circle(c,lerp(w*.12,w*.88,i/9),h-19,1.6,active&&Math.floor(phase*10)===i?C.ink:C.line);
  }else{
    const small=w<300,count=3,size=Math.min(w/(count+.5),(h-36)*.72,110),centers=Array.from({length:count},(_,i)=>[lerp(w*.17,w*.83,i/(count-1)),h/2]),nodeStates=prediction.nodeStates||[];
    let previous=null;
    centers.forEach(([cx,cy],l)=>{
      const nodes=engine.input.nodes.map(n=>[cx+n.x*size*.39,cy-n.y*size*.63]);
      if(previous)nodes.forEach((p,i)=>edge(c,previous[i],p,.3,phase,i*.1+l*.2,active&&i%2===0));
      engine.input.edges.forEach(([a,b],j)=>{line(c,...nodes[a],...nodes[b],rgba(C.ink,.18),.8);if(active&&Math.floor(phase*count)===l)pulse(c,...nodes[a],...nodes[b],phase*2,j*.13);});
      nodes.forEach(([x,y],i)=>{let val=l===0?engine.input.nodes[i].value:(nodeStates[Math.min(l-1,1)]?.[i]||[0]).reduce((a,b)=>a+b,0)/5;circle(c,x,y,small?3.8:6.5,C.paper,rgba(C.ink,.3));circle(c,x,y,small?2:3.8,valueColor(val));});
      if(l>0)nodes.forEach(([x,y],i)=>{networkHits.push({x,y,r:small?8:11,selection:{layer:l-1,node:i,unit:inspected.unit??0}});if(inspected.layer===l-1){shared(x,y-11,i===inspected.node);if(i===inspected.node)circle(c,x,y,small?7:10,null,C.ink,1.1);}});
      const wave=active&&Math.floor(phase*count)===l;if(wave)circle(c,...nodes[Math.floor(time/800)%nodes.length],size*.28,null,rgba(C.sage,.18));
      circle(c,cx,h-28,1.8,wave?C.ink:C.line);previous=nodes;
    });
    arrow(c,0,h/2,w*.05,h/2,C.line);arrow(c,w*.95,h/2,w,h/2,C.line);
  }
}

function drawOutput(){
  const {ctx:c,w,h}=context('output'),small=h<180,r=Math.min(w*.30,small?h*.27:61),cx=w*.52,cy=small?h*.44:h*.44,p=prediction.probs[0],color=p>=.5?C.sage:C.clay;
  // A low landscape slot keeps the probability ring and adds a readable strip.
  if(h<60){
    const rr=Math.min(12,h*.35),xx=w*.33,yy=h*.44,bx=w*.52,bw=w*.44;
    c.lineWidth=Math.max(2,rr*.23);c.beginPath();c.arc(xx,yy,rr,-Math.PI/2,-Math.PI/2+TAU*p);c.strokeStyle=C.sage;c.stroke();c.beginPath();c.arc(xx,yy,rr,-Math.PI/2+TAU*p,Math.PI*1.5);c.strokeStyle=C.clay;c.stroke();
    shape(c,xx,yy,rr*.75,p>=.5?0:1,color);arrow(c,w*.12,yy,w*.21,yy,C.line);
    if(beforePrediction){const old=beforePrediction.probs[0];line(c,bx,yy-8,bx+bw*old,yy-8,rgba(C.sage,.7),1,[2,2]);line(c,bx+bw*old,yy-8,bx+bw,yy-8,rgba(C.clay,.7),1,[2,2]);}
    rect(c,bx,yy-2,bw*p,4,C.sage,null,1);rect(c,bx+bw*p,yy-2,bw*(1-p),4,C.clay,null,1);shape(c,bx,yy+8,4,0,C.sage);shape(c,bx+bw,yy+8,4,1,C.clay);return;
  }
  const stroke=Math.max(4,r*.13);
  c.lineWidth=stroke;c.beginPath();c.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+TAU*p);c.strokeStyle=C.sage;c.stroke();c.beginPath();c.arc(cx,cy,r,-Math.PI/2+TAU*p,Math.PI*1.5);c.strokeStyle=C.clay;c.stroke();
  circle(c,cx,cy,r*.73,null,rgba(C.line,.55));shape(c,cx,cy,r*.58,p>=.5?0:1,mix(C.paper,color,.45+Math.abs(p-.5)),null);
  if(beforePrediction){
    const old=beforePrediction.probs[0],rr=r*.73;c.lineWidth=1.4;c.setLineDash([2,3]);
    c.beginPath();c.arc(cx,cy,rr,-Math.PI/2,-Math.PI/2+TAU*old);c.strokeStyle=rgba(C.sage,.75);c.stroke();
    c.beginPath();c.arc(cx,cy,rr,-Math.PI/2+TAU*old,Math.PI*1.5);c.strokeStyle=rgba(C.clay,.75);c.stroke();c.setLineDash([]);
    circle(c,cx+Math.cos(-Math.PI/2+TAU*old)*rr,cy+Math.sin(-Math.PI/2+TAU*old)*rr,2.2,C.paper,C.muted);
  }
  const px=cx+Math.cos(-Math.PI/2+TAU*p)*r,py=cy+Math.sin(-Math.PI/2+TAU*p)*r;circle(c,px,py,3,C.paper,color,1);
  if(!small){
    const y=cy+r+35,bw=Math.min(112,w*.72),x=cx-bw/2;rect(c,x,y,bw,3,C.faint,null,1);rect(c,x,y,bw*p,3,C.sage,null,1);rect(c,x+bw*p,y,bw*(1-p),3,C.clay,null,1);shape(c,x,y+20,7,0,C.sage);shape(c,x+bw,y+20,7,1,C.clay);
  }else{shape(c,cx-r*.7,cy+r+14,4.5,0,C.sage);shape(c,cx+r*.7,cy+r+14,4.5,1,C.clay);}
}

function miniInput(c,input,kind,x,y,w,h,alpha=1){
  c.save();c.globalAlpha=alpha;
  if(kind==='mlp'){line(c,x+w*.1,y+h/2,x+w*.9,y+h/2,rgba(C.line,.8),.6);line(c,x+w/2,y+h*.1,x+w/2,y+h*.9,rgba(C.line,.8),.6);circle(c,x+(input[0]+1)/2*w*.8+w*.1,y+(1-input[1])/2*h*.8+h*.1,2.1,C.ink);}
  else if(kind==='cnn'){for(let j=0;j<8;j++)for(let i=0;i<8;i++)if(input[j*8+i]>.15){c.fillStyle=rgba(C.ink,input[j*8+i]*.8);c.fillRect(x+i*w/8,y+j*h/8,Math.max(1,w/8-.5),Math.max(1,h/8-.5));}}
  else if(kind==='rnn'){curve(c,input.map((v,i)=>[x+i*w/9,y+(1-v)/2*h]),C.ink,1);}
  else{let ns=input.nodes.map(n=>[x+(n.x+1)/2*w,y+(1-n.y)/2*h]);input.edges.forEach(([a,b])=>line(c,...ns[a],...ns[b],rgba(C.ink,.3),.6));ns.forEach((p,i)=>circle(c,...p,1.7,input.nodes[i].value>0?C.sage:C.clay));}
  c.restore();
}
function distanceReference(){
  const cached=distanceReferences.get(engine);if(cached?.count===engine.samples.length)return cached.values;
  const samples=engine.samples.filter(s=>s.split==='train');
  const values=samples.map((s,i)=>samples.reduce((best,t,j)=>i===j?best:Math.min(best,inputDistance(kind,s.input,t.input)),1));
  distanceReferences.set(engine,{count:engine.samples.length,values});return values;
}
function drawEvidence(c,w,h){
  const near=nearest[0];if(!near)return 0;
  const size=Math.max(14,Math.min(32,h*.23,w*.22)),left=2,start=left+size+10,span=Math.max(1,w-start-size-3),query=start+near.distance*span,y=2,mid=y+size/2;
  line(c,start+size/2,mid,w-size/2-3,mid,C.faint,1);
  line(c,left+size+2,mid,query-3,mid,rgba(C.ink,.4),1,[2,3]);
  rect(c,left,y,size,size,C.paper,rgba(near.target?C.clay:C.sage,.6),2);
  miniInput(c,near.input,kind,left+3,y+3,size-6,size-8,.75);
  shape(c,left+size/2,y+size-2,3.5,near.target,near.target?C.clay:C.sage);
  rect(c,query,y,size,size,C.paper,rgba(C.ink,.65),2);miniInput(c,engine.input,kind,query+3,y+3,size-6,size-6,.95);
  const axisY=y+size+6;
  line(c,start+size/2,axisY,w-size/2-3,axisY,C.faint,.7);
  for(const [i,distance] of distanceReference().entries())circle(c,start+size/2+distance*span,axisY+(i%3-1)*1.2,.8,rgba(C.muted,.5));
  circle(c,query+size/2,axisY,2.3,C.paper,C.ink,.9);
  sampleHits.push({x:left,y,w:size,h:size,index:near.index});
  $('#samples').dataset.nearestIndex=near.index;$('#samples').dataset.distance=near.distance.toFixed(6);
  return size+17;
}
function drawSamples(){
  const {ctx:c,w,h}=context('samples');sampleHits=[];
  const top=drawEvidence(c,w,h),all=engine.samples.map((s,i)=>({...s,index:i,distance:inputDistance(kind,engine.input,s.input)})).filter(s=>s.split===split).sort((a,b)=>a.distance-b.distance||a.index-b.index),gap=w<150?4:7,cols=Math.max(2,Math.min(6,Math.floor((w+gap)/38))),rows=Math.max(1,Math.min(2,Math.floor((h-top-17)/36))),count=cols*rows,cw=(w-(cols-1)*gap)/cols,ch=Math.max(12,(h-top-18-(rows-1)*gap)/rows);
  const display=all.slice(0,count);
  display.forEach((s,i)=>{
    const x=(i%cols)*(cw+gap),y=top+Math.floor(i/cols)*(ch+gap),p=engine.predict(s.input).probs,pred=p[0]>=.5?0:1,confidence=p[pred],col=pred?C.clay:C.sage,isSelected=s.index===selectedIndex;
    rect(c,x+.5,y+.5,cw-1,ch-1,mix(C.paper,col,.04+.11*confidence),null,2);
    c.setLineDash(split==='test'?[2,3]:[]);rect(c,x+.5,y+.5,cw-1,ch-1,null,isSelected?C.ink:rgba(col,.20+confidence*.45),2);c.setLineDash([]);
    const compact=ch<30,ty=compact?y+ch/2:y+ch-7,tx=x+cw*(compact?.67:.36),px=x+cw*(compact?.87:.66),symbolSize=compact?3.5:4.5;
    miniInput(c,s.input,kind,compact?x+3:x+cw*.18,y+(compact?3:4),cw*(compact?.42:.64),compact?Math.max(3,ch-6):ch*.52,.65);
    shape(c,tx,ty,symbolSize,s.target,split==='train'?(s.target?C.clay:C.sage):C.paper,s.target?C.clay:C.sage);
    shape(c,px,ty,symbolSize,pred,col);
    if(pred!==s.target)line(c,(tx+px)/2-1,ty-2,(tx+px)/2+1,ty+2,rgba(C.ink,.35));
    if(hoveredSample===s.index)rect(c,x-1,y-1,cw+2,ch+2,null,rgba(C.ink,.5),3);
    sampleHits.push({x,y,w:cw,h:ch,index:s.index});
  });
  const metrics=engine.metrics(),acc=split==='train'?metrics.trainAccuracy:metrics.testAccuracy,by=h-7;line(c,0,by,w,by,C.faint,3);line(c,0,by,w*acc,by,C.sage,3,split==='test'?[3,3]:[]);circle(c,w*acc,by,3,C.paper,C.sage);
}

function contour(c,values,n,x,y,w,h,level,color){
  c.beginPath();c.strokeStyle=color;c.lineWidth=.8;
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const vs=[values[j*n+i],values[j*n+i+1],values[(j+1)*n+i+1],values[(j+1)*n+i]],ps=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],hits=[];
    for(let k=0;k<4;k++){let q=(k+1)%4;if((vs[k]<level)!==(vs[q]<level)){let t=(level-vs[k])/(vs[q]-vs[k]);hits.push([x+lerp(ps[k][0],ps[q][0],t)/(n-1)*w,y+lerp(ps[k][1],ps[q][1],t)/(n-1)*h]);}}
    if(hits.length>=2){c.moveTo(...hits[0]);c.lineTo(...hits[1]);}if(hits.length===4){c.moveTo(...hits[2]);c.lineTo(...hits[3]);}
  }c.stroke();
}
function drawOptimization(){
  const {ctx:c,w,h}=context('optimization');
  if(!landscape){landscape=engine.landscape(17);landscapeStep=engine.stepCount;if(landscape?.point){path.push({step:engine.stepCount,point:[...landscape.point]});if(path.length>220)path.shift();}}
  const {values,size:n,point}=landscape||{},gx=4,gy=0,gw=w-8,gh=h*.60;
  if(values?.length){
    const sorted=[...values].sort((a,b)=>a-b),min=sorted[0],max=sorted[sorted.length-1];
    for(let k=1;k<=11;k++){let level=min+(max-min)*Math.pow(k/12,1.7);contour(c,values,n,gx,gy,gw,gh,level,rgba(C.sage,.17+k*.035));}
    const pointMap=p=>[gx+clamp(p[0])*gw,gy+clamp(p[1])*gh];
    const pts=path.map(p=>pointMap(p.point));if(pts.length>1)curve(c,pts,rgba(C.ink,.5),1.1);
    if(pts.length)circle(c,...pts[0],2.5,C.paper,C.muted);
    if(point){const p=pointMap(point);circle(c,...p,7,rgba(C.paper,.75));circle(c,...p,3.2,C.ink);}
  }
  const top=h*.73,bottom=h-5,history=engine.history||[],maxLoss=Math.max(.75,...history.map(v=>Math.max(v.trainLoss,v.testLoss)).filter(Number.isFinite));
  line(c,gx,bottom,w-4,bottom,C.line,.7);line(c,gx,top,gx,bottom,C.line,.7);
  const end=Math.max(60,engine.stepCount),stepX=s=>gx+s/end*gw,lossY=v=>bottom-clamp(v/maxLoss)*(bottom-top);
  for(let key of ['trainLoss','testLoss']){
    const pts=history.filter(v=>Number.isFinite(v[key])).map(v=>[stepX(v.step),lossY(v[key])]);
    if(pts.length>1)curve(c,pts,key==='trainLoss'?C.ink:C.sage,1.2,key==='testLoss'?[3,3]:[]);
    if(pts.length)circle(c,...pts.at(-1),2.2,key==='trainLoss'?C.ink:C.paper,key==='trainLoss'?null:C.sage);
  }
}

function entropy(p){return p<=0||p>=1?0:-(p*Math.log(p)+(1-p)*Math.log(1-p))/Math.LN2;}
function drawInformation(){
  const {ctx:c,w,h}=context('information'),p=prediction.probs[0],wide=w>430;
  const treeW=wide?w*.46:w,x=treeW/2,y=Math.min(9,h*.06),branchY=wide?h*.42:h*.25,left=treeW*.17,right=treeW*.83;
  circle(c,x,y,2.3,C.ink);
  for(let target=0;target<2;target++){
    const xx=target?right:left,prob=prediction.probs[target],col=target?C.clay:C.sage;
    c.beginPath();c.moveTo(x,y+6);c.bezierCurveTo(x,y+Math.min(17,h*.13),xx,branchY-Math.min(14,h*.1),xx,branchY);c.strokeStyle=rgba(col,.35+prob*.5);c.lineWidth=.8+prob*4;c.stroke();shape(c,xx,branchY+Math.min(9,h*.075),Math.min(9,h*.08),target,col);
  }
  const bx=treeW*.11,bw=treeW*.78,by=wide?h*.75:h*.47,bh=Math.min(wide?8:7,h*.055);
  rect(c,bx,by,bw*p,bh,C.sage,null,1);rect(c,bx+bw*p,by,bw*(1-p),bh,C.clay,null,1);
  // The small target marker exposes confident-but-wrong predictions.
  const targetP=prediction.probs[engine.selectedTarget],surprise=clamp(-Math.log(Math.max(targetP,1e-7))/5);
  shape(c,bx+bw*(engine.selectedTarget===0?p*.5:p+(1-p)*.5),by-Math.min(6,h*.04),Math.min(4,h*.035),engine.selectedTarget,null,C.ink);
  line(c,bx,by+bh+Math.min(6,h*.035),bx+bw*surprise,by+bh+Math.min(6,h*.035),rgba(C.ink,.5),1);
  const ox=wide?w*.55:treeW*.11,oy=wide?11:h*.68,cw=wide?w*.4:treeW*.78,ch=wide?h*.64:h*.21;
  line(c,ox,oy+ch,ox+cw,oy+ch,C.line,.8);
  const pts=Array.from({length:65},(_,i)=>[ox+cw*i/64,oy+ch*(1-entropy(i/64))]);curve(c,pts,rgba(C.muted,.6),1);
  const px=ox+cw*p,py=oy+ch*(1-entropy(p));line(c,px,oy+ch,px,py,rgba(C.ink,.28),1,[2,3]);circle(c,px,py,4,C.paper,C.ink,1.1);
  const labelY=oy+ch+Math.min(12,h*.065);shape(c,ox,labelY,4,1,C.clay);shape(c,ox+cw,labelY,4,0,C.sage);shape(c,ox+cw/2-3,labelY,3.5,0,C.sage);shape(c,ox+cw/2+4,labelY,3.5,1,C.clay);
}

function inputPosition(e){const b=$('#input').getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top,w:b.width,h:b.height};}
function changeInput(e,start=false){
  const {x,y,w,h}=inputPosition(e),pad=Math.max(16,w*.08),inner=w-2*pad;
  if(kind==='mlp'){engine.input=[clamp(x/w)*2-1,1-clamp(y/h)*2];}
  else if(kind==='cnn'){const ix=Math.floor((x-pad)/inner*8),iy=Math.floor((y-pad)/inner*8);if(ix<0||ix>7||iy<0||iy>7)return;if(start||drag.paint===undefined)drag.paint=engine.input[iy*8+ix]>.5?0:1;engine.input[iy*8+ix]=drag.paint;}
  else if(kind==='rnn'){if(start)drag.index=Math.round(clamp((x-pad)/inner)*9);engine.input[drag.index]=1-clamp((y-pad)/(h-2*pad))*2;}
  else if(kind==='gnn'){
    if(start){let best=Infinity;engine.input.nodes.forEach((n,i)=>{const nx=pad+(n.x+1)/2*inner,ny=pad+(1-n.y)/2*(h-2*pad),d=Math.hypot(nx-x,ny-y);if(d<best){best=d;drag.index=i;}});if(best>27){drag.index=-1;return;}}
    if(drag.index<0)return;if(!start&&!linkMode){let n=engine.input.nodes[drag.index];n.x=clamp((x-pad)/inner)*2-1;n.y=1-clamp((y-pad)/(h-2*pad))*2;}
  }
  if(kind!=='gnn')selectedIndex=-1;resetProbe();updatePrediction();activate();
}

$('#input').addEventListener('pointerdown',e=>{e.preventDefault();setRunning(false);drag={x:e.clientX,y:e.clientY,index:0,moved:false};$('#input').setPointerCapture(e.pointerId);changeInput(e,true);});
$('#input').addEventListener('pointermove',e=>{if(!drag)return;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>4)drag.moved=true;changeInput(e);});
$('#input').addEventListener('pointerup',e=>{if(drag&&kind==='gnn'&&!drag.moved&&drag.index>=0){if(linkMode){if(graphAnchor===null)graphAnchor=drag.index;else{if(graphAnchor!==drag.index){const edge=engine.input.edges.findIndex(([a,b])=>(a===graphAnchor&&b===drag.index)||(b===graphAnchor&&a===drag.index));if(edge>=0)engine.input.edges.splice(edge,1);else engine.input.edges.push([graphAnchor,drag.index]);}graphAnchor=null;}}else{const node=engine.input.nodes[drag.index];node.value=node.value>0?-1:1;}selectedIndex=-1;resetProbe();updatePrediction();activate();}drag=null;});
$('#input').addEventListener('pointercancel',()=>{drag=null;});
$('#network').addEventListener('pointerdown',e=>{const b=e.currentTarget.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;const hit=networkHits.filter(a=>Math.hypot(x-a.x,y-a.y)<=a.r).sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];if(hit)inspectUnit(hit.selection);});
$('#network').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();$(`[data-unit-step="${e.key==='ArrowLeft'?-1:1}"]`).click();}if(e.key==='Enter'){e.preventDefault();$('#micro-arithmetic').focus({preventScroll:true});}});
$('#input').addEventListener('keydown',e=>{if(kind==='mlp'&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();setRunning(false);const i=e.key==='ArrowLeft'||e.key==='ArrowRight'?0:1,sign=e.key==='ArrowRight'||e.key==='ArrowUp'?1:-1;engine.input[i]=clamp(engine.input[i]+sign*.05,-1,1);selectedIndex=-1;resetProbe();updatePrediction();activate();}});
function loadSample(index){setRunning(false);selectedIndex=index;engine.sample(index);syncTarget();resetProbe();updatePrediction();activate();}
$('#samples').addEventListener('pointerdown',e=>{const b=e.currentTarget.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,hit=sampleHits.find(a=>x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h);if(hit)loadSample(hit.index);});
$('#samples').addEventListener('pointermove',e=>{const b=e.currentTarget.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;const hit=sampleHits.find(a=>x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h);let index=hit?.index??-1;if(index!==hoveredSample){hoveredSample=index;analyticsDirty=true;}});
$('#samples').addEventListener('pointerleave',()=>{hoveredSample=-1;analyticsDirty=true;});
$('#samples').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();const visible=engine.samples.map((s,i)=>({...s,i})).filter(s=>s.split===split),at=visible.findIndex(s=>s.i===selectedIndex);loadSample(visible[(at+1)%visible.length].i);}});
$$('[data-model]').forEach(b=>b.addEventListener('click',()=>useModel(b.dataset.model)));
$$('[data-target]').forEach(b=>b.addEventListener('click',()=>{engine.selectedTarget=+b.dataset.target;syncTarget();updatePrediction();activate();}));
$('#probe').addEventListener('input',e=>changeProbe(+e.target.value/100));
$('#probe-start').addEventListener('click',()=>changeProbe(0));
$('#probe-end').addEventListener('click',()=>changeProbe(1));
$$('[data-split]').forEach(b=>b.addEventListener('click',()=>{split=b.dataset.split;$$('[data-split]').forEach(x=>{x.classList.toggle('chosen',x===b);x.setAttribute('aria-pressed',x===b);});analyticsDirty=true;}));
$('#add-sample').addEventListener('click',()=>{setRunning(false);beforeModel=engine.snapshot();engine.addSample(engine.input,engine.selectedTarget);selectedIndex=engine.samples.length-1;heatDirty=true;landscape=null;$('[data-split="train"]').click();$('.input-module').classList.remove('added');requestAnimationFrame(()=>$('.input-module').classList.add('added'));updatePrediction();activate();});
$('#clear-input').addEventListener('click',()=>{setRunning(false);engine.input.fill(0);selectedIndex=-1;resetProbe();updatePrediction();activate();});
$('#edit-edges').addEventListener('click',()=>{linkMode=!linkMode;graphAnchor=null;$('#edit-edges').setAttribute('aria-pressed',linkMode);activate();});
$('#play').addEventListener('click',()=>setRunning(!running));
$('#step').addEventListener('click',()=>{setRunning(false);train(1);});
$('#reset').addEventListener('click',()=>{setRunning(false);if(isSpecial()){specialView().reset();return;}engine.reset();beforeModel=null;microscope.clear();path=[];landscape=null;heatDirty=true;updatePrediction();activate();});
$('#rate').addEventListener('input',e=>{if(isSpecial()){specialView().engine.learningRate=.0001*Math.pow(300,+e.target.value/100);return;}engine.learningRate=.001*Math.pow(120,+e.target.value/100);});
$('#expand').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{}});
document.addEventListener('keydown',e=>{if(e.target.matches('input,button,a,canvas'))return;if(e.code==='Space'){e.preventDefault();setRunning(!running);}if(e.key.toLowerCase()==='r')$('#reset').click();if(e.key==='ArrowRight'||e.key==='ArrowLeft'){const kinds=['mlp','cnn','rnn','gnn','vae','gan','transformer'];useModel(kinds[(kinds.indexOf(kind)+(e.key==='ArrowRight'?1:kinds.length-1))%kinds.length]);}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)setRunning(false);});
new ResizeObserver(()=>{dirty=true;analyticsDirty=true;heatDirty=true;}).observe($('.workbench'));
atlas=createAtlas($('#representations'),{onSample:loadSample});
microscope=createMicroscope({onParameter(ref,value){setRunning(false);engine.setParameter(ref,value);landscape=null;heatDirty=true;updatePrediction();activate();},onSelection(selection){inspectUnit(selection);},onFocus(){dirty=true;}});
generativeView=createGenerativeView({onPause(){setRunning(false);},onChange(){dirty=true;analyticsDirty=true;}});
transformerView=createTransformerView({onPause(){setRunning(false);},onChange(){dirty=true;analyticsDirty=true;}});

function frame(time){
  if(document.hidden){requestAnimationFrame(frame);return;}
  if(running&&isGenerative())generativeView.trainSlice(7);
  else if(running&&time-lastTrain>110){train(isSpecial()?9:2);lastTrain=time;}
  if(isSpecial()){specialView().draw(time,running);requestAnimationFrame(frame);return;}
  // Replay the fixed forward computation; animation itself never changes parameters.
  if(dirty){drawInput(time);drawOutput();}
  if(dirty||(!reducedMotion&&time-lastNetworkFrame>=1000/30)){drawNetwork(time);lastNetworkFrame=time;}
  dirty=false;
  if(analyticsDirty){drawSamples();drawOptimization();drawInformation();analyticsDirty=false;}
  atlas.draw();microscope.draw();
  requestAnimationFrame(frame);
}
useModel('mlp');
requestAnimationFrame(frame);
