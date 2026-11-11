/* Progressive disclosure: one observation surface, tools on demand. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), workspace=document.querySelector('.workspace');
  const make=(tag,attrs={},html='')=>{const el=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));el.innerHTML=html;return el;};
  const bar=make('div',{class:'observation-bar'},'<button id="catalog-open" class="catalog-trigger" aria-haspopup="dialog" aria-controls="catalog-dialog"><span id="catalog-open-label">选择空间群</span><span aria-hidden="true">⌄</span></button><div class="observation-actions"></div>');
  workspace.before(bar);
  const actions=bar.querySelector('.observation-actions');
  const display=make('details',{id:'display-tools',class:'display-tools'},'<summary>图层</summary>');
  display.append(document.querySelector('.element-toolbar'));
  actions.append(display,make('button',{id:'workbench-toggle',class:'workbench-toggle','aria-expanded':'false','aria-controls':'workbench'},'工作台'));
  const catalog=document.querySelector('.catalog');
  const catalogDialog=make('dialog',{id:'catalog-dialog','aria-labelledby':'catalog-title'},'<div class="catalog-dialog-top"><span>选择</span><button class="icon-button close-dialog" aria-label="关闭群选择">×</button></div>');
  catalogDialog.append(catalog);catalog.hidden=false;document.body.append(catalogDialog);
  $('catalog-open').onclick=()=>{display.open=false;catalogDialog.showModal();$('search').focus();};
  catalogDialog.addEventListener('click',e=>{if(e.target===catalogDialog){const r=catalogDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)catalogDialog.close();}});
  catalogDialog.addEventListener('close',()=>$('catalog-open').focus());
  const inspector=$('workbench');
  inspector.querySelector('.panel-heading').append(make('button',{id:'workbench-close',class:'icon-button','aria-label':'收起工作台'},'×'));
  function setWorkbench(open) {
    inspector.hidden=!open;workspace.classList.toggle('workbench-open',open);
    workspace.classList.remove('wide');
    $('workbench-toggle').setAttribute('aria-expanded',String(open));
    if(!open&&inspector.contains(document.activeElement))$('workbench-toggle').focus();
  }
  $('workbench-toggle').onclick=()=>{display.open=false;setWorkbench(inspector.hidden);};
  $('workbench-close').onclick=()=>setWorkbench(false);
  const comparison=make('details',{id:'projection-comparison',class:'secondary-panel'},'<summary>对照投影 <span>一般位置 · 对称元素</span></summary>');
  const projections=document.querySelector('.projection-panel');projections.before(comparison);comparison.append(projections);
  const elements=make('details',{id:'element-details',class:'inspector-disclosure'},'<summary>元素清单</summary>');
  const inspection=document.querySelector('.element-inspection');inspection.before(elements);elements.append(inspection);
  const opFocus=document.querySelector('.operation-focus'),opStart=opFocus.previousElementSibling,opEnd=$('operations');
  const operationNodes=[];let cursor=opStart;
  while(cursor){const next=cursor.nextElementSibling;operationNodes.push(cursor);if(cursor===opEnd)break;cursor=next;}
  const operations=make('details',{id:'operation-details',class:'inspector-disclosure'},'<summary>操作与矩阵</summary>');
  opStart.before(operations);operations.append(...operationNodes);
  $('element-position').onclick=()=>{setWorkbench(true);elements.open=true;};
  const reciprocalDetails=make('details',{id:'reciprocal-details',class:'reciprocal-details'},'<summary><span>反射详情</span></summary>');
  const metrics=$('reciprocal-metrics'),evidence=document.querySelector('.reciprocal-evidence'),presets=$('reciprocal-presets');
  metrics.before(reciprocalDetails);reciprocalDetails.querySelector('summary').append($('reciprocal-status'));
  reciprocalDetails.append(metrics,evidence,presets);
  document.addEventListener('click',e=>{if(!display.contains(e.target))display.open=false;});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
    if(display.open){display.open=false;display.querySelector('summary').focus();}
    else if(!inspector.hidden)setWorkbench(false);
  });
  // Inline details need no modal trapping; native dialogs retain their own
  // focus trap, Escape handling and focus return.
  window.AtelierLayout={setWorkbench,showOperation(){setWorkbench(true);operations.open=true;},stageChanged(stage){
    if(stage==='reciprocal')display.open=false;
    const labels={point:'选择点群',lattice:'选择晶格',screw:'选择螺旋群',glide:'选择滑移群',relations:'选择群关系'};
    $('catalog-open-label').textContent=labels[stage]||'选择空间群';
  }};
})();
