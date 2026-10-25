// A neuron is exposed as a causal calculation, with real parameter intervention.
const C={paper:'#f6f5f0',ink:'#353b31',sage:'#8b9d80',clay:'#bd846b',line:'#d5dacc',soft:'#e7eadf'};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>{const x=parseInt(a.slice(1),16),y=parseInt(b.slice(1),16);t=clamp(t);return `rgb(${Math.round((x>>16)*(1-t)+(y>>16)*t)},${Math.round((x>>8&255)*(1-t)+(y>>8&255)*t)},${Math.round((x&255)*(1-t)+(y&255)*t)})`;};
const color=v=>v<0?C.clay:C.sage;
const fill=v=>mix(C.paper,color(v),Math.abs(v)*.8+.1);
function line(c,x,y,X,Y,col=C.line,width=1,dash=[]){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=col;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
function circle(c,x,y,r,col,stroke,width=1){c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(col){c.fillStyle=col;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}
function rect(c,x,y,w,h,col,stroke){if(col){c.fillStyle=col;c.fillRect(x,y,w,h);}if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.strokeRect(x,y,w,h);}}
function arrow(c,x,y,X,Y,col=C.line){line(c,x,y,X,Y,col);const a=Math.atan2(Y-y,X-x),head=Math.min(4,Math.hypot(X-x,Y-y)*.45);line(c,X,Y,X-head*Math.cos(a-.6),Y-head*Math.sin(a-.6),col);line(c,X,Y,X-head*Math.cos(a+.6),Y-head*Math.sin(a+.6),col);}
function curve(c,points,col=C.ink,width=1,dash=[]){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=col;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);}
function shape(c,x,y,t,size=7,solid=true){if(t===0)circle(c,x,y,size/2,solid?C.sage:C.paper,C.sage);else rect(c,x-size/2,y-size/2,size,size,solid?C.clay:C.paper,C.clay);}
function setup(canvas){const b=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(b.width*d)||canvas.height!==Math.round(b.height*d)){canvas.width=Math.round(b.width*d);canvas.height=Math.round(b.height*d);}const c=canvas.getContext('2d');c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,b.width,b.height);return {c,w:b.width,h:b.height};}
const refKey=p=>`${p.name}:${p.index}`;
const sameRef=(a,b)=>a&&b&&a.name===b.name&&a.index===b.index;

export function createMicroscope({onParameter,onSelection,onFocus}){
  const context=document.querySelector('#micro-context'),arithmetic=document.querySelector('#micro-arithmetic'),response=document.querySelector('#micro-response'),slider=document.querySelector('#weight-control');
  let engine,inspection,selection={},terms=[],selectedTerm=0,selectedRef=null,curveData=null,selectedRange=[-4,4],selectionKey='',original=null,dirty=true,hits=[],contextHits=[],drag=null;
  const rowTerms=info=>{
    if(engine.kind!=='gnn')return info.terms;
    const groups=new Map();
    info.terms.forEach(t=>{const key=refKey(t.param);if(!groups.has(key))groups.set(key,{...t,input:0,contribution:0,sources:[]});const g=groups.get(key);g.input+=t.input;g.contribution+=t.contribution;g.sources.push(t.source);});
    return [...groups.values()];
  };
  function selected(){return selectedTerm===terms.length?{input:1,weight:inspection.bias.value,contribution:inspection.bias.value,param:inspection.bias.param}:terms[selectedTerm];}
  function refreshCurve(){
    if(!inspection)return;const t=selected();if(!sameRef(selectedRef,t.param)){selectedRef=t.param;selectedRange=[-4,4];original=null;}
    const v=t.weight;if(v<selectedRange[0]||v>selectedRange[1]){const radius=Math.max(4,Math.ceil(Math.abs(v))+1);selectedRange=[-radius,radius];}
    curveData=engine.parameterCurve(selectedRef,{size:49,range:selectedRange});
    slider.min=selectedRange[0];slider.max=selectedRange[1];slider.step=.005;slider.value=v;
    slider.setAttribute('aria-label',`调整所选${selectedTerm===terms.length?'偏置':'权重'}`);
    document.querySelector('#undo-weight').disabled=original===null;
    arithmetic.dataset.parameter=refKey(selectedRef);arithmetic.dataset.weight=String(v);response.dataset.gradient=String(curveData.gradient);
    onFocus?.(selectedRef);dirty=true;
  }
  function selectTerm(index){selectedTerm=clamp(index,0,terms.length);refreshCurve();draw();}
  function modify(value){if(original===null)original={ref:{...selectedRef},value:selected().weight};onParameter({...selectedRef},clamp(value,...selectedRange));}
  function update(nextEngine,nextSelection={}){
    engine=nextEngine;inspection=engine.inspect(nextSelection);selection=inspection.selection;
    const key=engine.kind+JSON.stringify(selection);
    if(key!==selectionKey){selectedTerm=0;selectedRef=null;selectionKey=key;}
    terms=rowTerms(inspection);selectedTerm=Math.min(selectedTerm,terms.length);refreshCurve();dirty=true;
    context.dataset.selection=JSON.stringify(selection);context.dataset.operation=inspection.operation;
    arithmetic.dataset.sum=String(inspection.z);response.dataset.activation=String(inspection.activation);
  }
  function drawContext(){
    const {c,w,h}=setup(context),margin=Math.min(12,w*.1),s=Math.max(1,Math.min(w-margin*2,h-35,180)),x=(w-s)/2,y=Math.max(6,(h-s-19)/2),marker=Math.min(5,s*.07);contextHits=[];
    if(engine.kind==='mlp'){
      const n=23;
      for(let row=0;row<n;row++)for(let col=0;col<n;col++){
        const v=engine.predict([col/(n-1)*2-1,1-row/(n-1)*2]).layers[selection.layer+1][selection.unit];rect(c,x+col*s/n,y+row*s/n,s/n+1,s/n+1,fill(v));
      }
      for(let i=1;i<4;i++){line(c,x+s*i/4,y,x+s*i/4,y+s,C.paper,.5);line(c,x,y+s*i/4,x+s,y+s*i/4,C.paper,.5);}
      const p=engine.input;circle(c,x+(p[0]+1)*s/2,y+(1-p[1])*s/2,marker,C.paper,C.ink,1.2);
      // A single feature, not the model's classification map.
      rect(c,x,y,s,s,null,C.line);
    }else if(engine.kind==='cnn'){
      const cell=s/8;
      const gap=Math.min(1,cell*.12);
      for(let row=0;row<8;row++)for(let col=0;col<8;col++)rect(c,x+col*cell+gap,y+row*cell+gap,cell-gap*2,cell-gap*2,mix(C.soft,C.ink,engine.input[row*8+col]));
      rect(c,x+selection.col*cell,y+selection.row*cell,cell*3,cell*3,null,C.ink);
      if(selectedTerm<9){const dx=selectedTerm%3,dy=Math.floor(selectedTerm/3);circle(c,x+(selection.col+dx+.5)*cell,y+(selection.row+dy+.5)*cell,Math.min(5,cell*.3),C.paper,C.ink);}
      contextHits.push({x,y,w:s,h:s,kind:'patch'});
    }else if(engine.kind==='rnn'){
      const stateWidth=Math.min(8,s/9*.72),stateStep=Math.min(4,s*.045),yy=y+s-stateStep*5,states=engine.predict().states,waveHeight=Math.max(1,yy-y-Math.min(14,s*.16));
      const points=engine.input.map((v,i)=>[x+s*i/9,y+waveHeight*(1-v)/2]);
      curve(c,points,C.ink,1.2);
      points.forEach(([px,py],i)=>{circle(c,px,py,i===selection.time?marker:Math.min(3,s*.04),C.paper,i===selection.time?C.ink:C.sage);contextHits.push({x:px-9,y:y-5,w:18,h:s,selection:{...selection,time:i}});});
      for(let i=0;i<10;i++){const xx=x+s*i/9;for(let j=0;j<5;j++)rect(c,xx-stateWidth/2,yy+j*stateStep,stateWidth,Math.max(1,stateStep-1),fill(states[i][j]));if(i===selection.time)rect(c,xx-stateWidth/2-2,yy-2,stateWidth+4,stateStep*5+3,null,C.ink);}
    }else{
      const nodes=engine.input.nodes.map(n=>[x+(n.x+1)*s/2,y+(1-n.y)*s/2]),neighbors=new Set();
      engine.input.edges.forEach(([a,b])=>{if(a===selection.node)neighbors.add(b);if(b===selection.node)neighbors.add(a);});
      engine.input.edges.forEach(([a,b])=>line(c,...nodes[a],...nodes[b],a===selection.node||b===selection.node?C.sage:C.line,a===selection.node||b===selection.node?1.7:1));
      const nodeRadius=Math.min(7,s*.075);
      nodes.forEach(([px,py],i)=>{circle(c,px,py,nodeRadius,C.paper,i===selection.node?C.ink:C.line,i===selection.node?1.5:1);circle(c,px,py,nodeRadius*.43,fill(engine.input.nodes[i].value));if(neighbors.has(i))circle(c,px,py,nodeRadius*1.43,null,C.sage);contextHits.push({x:px-13,y:py-13,w:26,h:26,selection:{...selection,node:i}});});
    }
    // One rule, many uses: repeated double-ring glyphs carry identity.
    const count=engine.kind==='mlp'?1:engine.kind==='cnn'?6:engine.kind==='rnn'?10:7,cy=h-7,spacing=Math.min(10,(w-12)/Math.max(1,count-1)),ring=Math.min(2.7,spacing*.29);
    for(let i=0;i<count;i++){const px=w/2+(i-(count-1)/2)*spacing;circle(c,px,cy,ring,C.paper,C.line);circle(c,px,cy,Math.min(1,ring*.4),C.ink);}
  }
  function drawArithmetic(){
    const {c,w,h}=setup(arithmetic),n=terms.length+1,top=Math.min(25,h*.17),bottom=h-Math.min(18,h*.09),step=Math.min(28,Math.max(1,(bottom-top)/n)),y0=top+((bottom-top)-step*n)/2+step/2,scale=clamp(w/260,.58,1),tick=Math.min(3,step*.22),bar=Math.min(4,step*.35),gap=6*scale;
    const inputX=w*.12,weightX=w*.39,productX=w*.66,sumX=w*.91,iw=w*.075,ww=w*.09,pw=w*.08,weightDomain=Math.max(Math.abs(selectedRange[0]),Math.abs(selectedRange[1]));
    hits=[];
    // Shape-only column keys mirror a source, adjustable gain, contribution and sum.
    const keyY=Math.min(8,top*.45);
    circle(c,inputX,keyY,3*scale,C.paper,C.line);line(c,weightX-8*scale,keyY,weightX+8*scale,keyY,C.line);circle(c,weightX+2*scale,keyY,3*scale,C.paper,C.ink);
    line(c,productX-7*scale,keyY,productX+7*scale,keyY,C.sage,3*scale);circle(c,sumX,keyY,4*scale,C.paper,C.ink);
    let accumulated=0;const products=[...terms.map(t=>t.contribution),inspection.bias.value],maxSum=Math.max(4,products.reduce((a,b)=>a+Math.abs(b),0));
    for(let i=0;i<n;i++){
      const t=i===terms.length?{input:1,weight:inspection.bias.value,contribution:inspection.bias.value,param:inspection.bias.param}:terms[i],y=y0+i*step,chosen=i===selectedTerm;
      if(chosen)rect(c,0,y-step*.44,w*.79,step*.88,mix(C.paper,C.sage,.07));
      line(c,inputX-iw,y,inputX+iw,y,C.soft);line(c,inputX,y-tick,inputX,y+tick,C.line);
      line(c,inputX,y,inputX+clamp(t.input,-1,1)*iw,y,color(t.input),bar);
      if(i===terms.length)circle(c,inputX,y,Math.min(3,step*.28),C.paper,C.ink);
      arrow(c,inputX+iw+gap,y,weightX-ww-gap,y,C.line);
      line(c,weightX-ww,y,weightX+ww,y,C.line);line(c,weightX,y-tick,weightX,y+tick,C.line);
      const knob=weightX+clamp(t.weight/weightDomain,-1,1)*ww,knobRadius=Math.min(chosen?4.5:3.5,step*.32);circle(c,knob,y,knobRadius,C.paper,chosen?C.ink:C.sage,1.2);if(chosen)circle(c,knob,y,Math.min(1.2,knobRadius*.35),C.ink);if(Math.abs(t.weight)>weightDomain)arrow(c,knob-Math.sign(t.weight)*5,y-tick-1,knob,y-tick-1,C.ink);
      arrow(c,weightX+ww+gap,y,productX-pw-gap,y,C.line);
      line(c,productX-pw,y,productX+pw,y,C.soft);line(c,productX,y-tick,productX,y+tick,C.line);line(c,productX,y,productX+clamp(t.contribution/4,-1,1)*pw,y,color(t.contribution),bar);
      // The signed waterfall ends at exactly z, scaled equally for every term.
      const yy1=h/2-accumulated/maxSum*(h*.35);accumulated+=t.contribution;const yy2=h/2-accumulated/maxSum*(h*.35);
      const xx=sumX+(i-(n-1)/2)*Math.min(4,w*.006);line(c,xx,yy1,xx,yy2,color(t.contribution),3);
      line(c,productX+pw+gap,y,xx,yy1,mix(C.paper,C.line,.55),.6);
      hits.push({x:weightX-ww-8,y:y-step*.48,w:ww*2+16,h:step*.96,index:i,center:weightX,radius:ww,domain:weightDomain});
    }
    const zy=h/2-inspection.z/maxSum*(h*.35),sumRadius=Math.min(5,w*.03),zeroWidth=Math.min(15,w*.065);circle(c,sumX,zy,sumRadius,C.paper,C.ink,1.2);line(c,sumX+sumRadius+2,zy,w,zy,C.line);line(c,sumX-zeroWidth,h/2,sumX+zeroWidth,h/2,C.line,1,[2,3]);
  }
  function drawResponse(){
    const {c,w,h}=setup(response),pad=clamp(w*.07,8,20),left=pad,right=Math.max(left+1,w-pad),mid=w/2,upperTop=Math.min(16,h*.1),upperBottom=h*.44,midY=(upperTop+upperBottom)/2,marker=clamp(w*.025,2.8,4.5);
    const X=z=>mid+z/5*(w/2-pad),Y=a=>midY-a*(upperBottom-upperTop)/2;
    line(c,left,midY,right,midY,C.line);line(c,mid,upperTop,mid,upperBottom,C.line);
    curve(c,Array.from({length:81},(_,i)=>{const z=(i/80*2-1)*5;return [X(z),Y(Math.tanh(z))];}),C.ink,1.3);
    const z=inspection.z,a=inspection.activation,px=clamp(X(z),left,right),py=Y(a);
    line(c,px,midY,px,py,C.sage,1,[2,3]);line(c,mid,py,px,py,C.sage,1,[2,3]);circle(c,px,py,marker,C.paper,C.ink,1.3);
    const dz=.9,dy=inspection.derivative*dz;c.save();c.beginPath();c.rect(left,upperTop,w-pad*2,upperBottom-upperTop);c.clip();line(c,X(z-dz),Y(a-dy),X(z+dz),Y(a+dy),C.sage,1.3);c.restore();if(Math.abs(z)>5)arrow(c,px-Math.sign(z)*8,py,px,py,C.ink);
    // Exact one-parameter loss slice for the current example, including all tied uses.
    const loY=h*.65,hiY=h-Math.min(17,h*.13),bw=right-left,vals=curveData.values,maxLoss=Math.max(.2,...vals,inspection.loss),mapY=v=>hiY-v/maxLoss*(hiY-loY),mapX=v=>left+(v-selectedRange[0])/(selectedRange[1]-selectedRange[0])*bw;
    line(c,left,hiY,right,hiY,C.line);c.save();c.beginPath();c.rect(left,loY,bw,hiY-loY+1);c.clip();curve(c,vals.map((v,i)=>[left+i/(vals.length-1)*bw,mapY(v)]),C.ink,1.2);
    const wx=mapX(curveData.value),ly=mapY(inspection.loss),dx=(selectedRange[1]-selectedRange[0])*.06;
    line(c,mapX(curveData.value-dx),mapY(inspection.loss-curveData.gradient*dx),mapX(curveData.value+dx),mapY(inspection.loss+curveData.gradient*dx),C.clay,1.2);
    c.restore();
    line(c,wx,hiY,wx,ly,C.line,1,[2,3]);circle(c,wx,ly,marker,C.paper,C.ink,1.2);circle(c,wx,ly,Math.min(1.2,marker*.3),C.ink);
    if(Math.abs(curveData.gradient)>.0001){const dir=-Math.sign(curveData.gradient),arrowY=hiY+Math.min(8,h*.07);arrow(c,wx,arrowY,clamp(wx+dir*18,left,right),arrowY,C.clay);}
    const targetY=loY-Math.min(14,h*.12);
    shape(c,left+3,targetY,engine.selectedTarget,6,false);
    const p=inspection.probs[engine.selectedTarget];line(c,left+17,targetY,left+17+(w*.23)*p,targetY,engine.selectedTarget?C.clay:C.sage,3);
    response.dataset.loss=String(inspection.loss);response.dataset.point=String(curveData.point);
    hits.push({response:true,x:left,y:loY-4,w:bw,h:hiY-loY+15});
  }
  function draw(force=false){if(!engine||(!dirty&&!force))return;drawContext();drawArithmetic();drawResponse();dirty=false;}
  function point(canvas,e){const b=canvas.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};}
  arithmetic.addEventListener('pointerdown',e=>{const p=point(arithmetic,e),hit=hits.find(a=>!a.response&&p.x>=a.x&&p.x<=a.x+a.w&&p.y>=a.y&&p.y<=a.y+a.h);if(!hit)return;e.preventDefault();selectTerm(hit.index);drag={kind:'weight',center:hit.center,radius:hit.radius,domain:Math.max(Math.abs(selectedRange[0]),Math.abs(selectedRange[1]))};arithmetic.setPointerCapture(e.pointerId);});
  arithmetic.addEventListener('pointermove',e=>{if(!drag||drag.kind!=='weight')return;const p=point(arithmetic,e);modify((p.x-drag.center)/drag.radius*drag.domain);});
  arithmetic.addEventListener('pointerup',()=>{drag=null;});arithmetic.addEventListener('pointercancel',()=>{drag=null;});
  response.addEventListener('pointerdown',e=>{const p=point(response,e),hit=hits.find(a=>a.response&&p.x>=a.x&&p.x<=a.x+a.w&&p.y>=a.y&&p.y<=a.y+a.h);if(!hit)return;e.preventDefault();drag={kind:'curve',x:hit.x,w:hit.w,range:[...selectedRange]};response.setPointerCapture(e.pointerId);modify(drag.range[0]+clamp((p.x-drag.x)/drag.w)*(drag.range[1]-drag.range[0]));});
  response.addEventListener('pointermove',e=>{if(drag?.kind!=='curve')return;const p=point(response,e);modify(drag.range[0]+clamp((p.x-drag.x)/drag.w)*(drag.range[1]-drag.range[0]));});
  response.addEventListener('pointerup',()=>{drag=null;});response.addEventListener('pointercancel',()=>{drag=null;});
  context.addEventListener('pointerdown',e=>{const p=point(context,e),candidates=contextHits.filter(a=>p.x>=a.x&&p.x<=a.x+a.w&&p.y>=a.y&&p.y<=a.y+a.h),distance=a=>(p.x-a.x-a.w/2)**2+(p.y-a.y-a.h/2)**2,hit=candidates.sort((a,b)=>distance(a)-distance(b))[0];if(!hit)return;if(hit.kind==='patch'){onSelection({...selection,row:clamp(Math.floor((p.y-hit.y)/hit.h*8)-1,0,5),col:clamp(Math.floor((p.x-hit.x)/hit.w*8)-1,0,5)});}else onSelection(hit.selection);});
  slider.addEventListener('input',e=>modify(+e.target.value));
  document.querySelector('#undo-weight').addEventListener('click',()=>{if(original){const saved=original;original=null;onParameter(saved.ref,saved.value);}});
  document.querySelectorAll('[data-unit-step]').forEach(button=>button.addEventListener('click',()=>{const next={...selection},d=+button.dataset.unitStep;if(engine.kind==='cnn')next.filter=(next.filter+d+3)%3;else{const count=engine.kind==='mlp'?(next.layer===0?6:5):5;next.unit=(next.unit+d+count)%count;}onSelection(next);}));
  arithmetic.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();selectTerm((selectedTerm+(e.key==='ArrowDown'?1:terms.length))%(terms.length+1));}if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();modify(selected().weight+(e.key==='ArrowRight'?.05:-.05));}});
  new ResizeObserver(()=>{dirty=true;}).observe(arithmetic.parentElement);
  return {update,draw,clear(){original=null;selectedRef=null;dirty=true;},invalidate(){dirty=true;},get selection(){return selection;},get parameter(){return selectedRef;}};
}
