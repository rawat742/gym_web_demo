'use strict';
const $=selector=>document.querySelector(selector);
const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=String(text);return node};
const page=document.body.dataset.page;
function bindPage(){
 $('#page-year').textContent=String(new Date().getFullYear());
 document.querySelectorAll('.inner-photo img').forEach(img=>{const hide=()=>img.hidden=true;img.addEventListener('error',hide);if(img.complete&&!img.naturalWidth)hide()})
}
async function config(path){const response=await fetch(path,{cache:'no-cache'});if(!response.ok)throw new Error('Configuration unavailable');return response.json()}
async function exercises(){
 const dataset=await config('config/exercises.json');
 if(!Array.isArray(dataset)||!dataset.length)throw new Error('No exercises available');
 const rows=dataset.filter(r=>r&&['group','name','equipment','target','description','cue'].every(k=>typeof r[k]==='string'&&r[k].trim()));
 if(!rows.length)throw new Error('No exercises available');
 const muscleGroups=['All',...new Set(rows.map(row=>row.group))];
 const equipmentGroups=[...new Set(rows.map(row=>row.equipment))].sort();
 const filterRoot=$('#muscle-filters'),equipment=$('#equipment-filter'),search=$('#exercise-search');
 let muscle='All';
 function render(){
  const q=search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered=rows.filter(r=>(muscle==='All'||r.group===muscle)&&(equipment.value==='All'||equipment.value===r.equipment)&&q.every(word=>[r.name,r.target,r.group,r.equipment,r.description].join(' ').toLowerCase().includes(word)));
  $('#results-heading').textContent=muscle==='All'?'All exercises':muscle+' exercises';
  $('#result-count').textContent=filtered.length+' of '+rows.length+' exercises';
  $('#exercise-results').replaceChildren(...filtered.map(r=>{
   const card=make('article','exercise-card');
   const meta=make('div','exercise-meta');meta.append(make('span','',r.group),make('span','',r.equipment));
   const details=make('details');details.append(make('summary','','Technique cue'),make('p','',r.cue));
   const body=make('div','exercise-card-body');body.append(meta,make('h3','',r.name),make('p','exercise-target','Targets: '+r.target),make('p','',r.description),details);
   if(typeof r.image==='string'&&/^assets\/exercises\/[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png)$/.test(r.image)){
    const visual=make('figure','exercise-visual'),img=make('img');img.src=r.image;img.alt='Illustrative reference: '+r.name;img.loading='lazy';img.decoding='async';img.width=480;img.height=360;
    img.addEventListener('error',()=>visual.remove());visual.append(img);card.append(visual)
   }
   card.append(body);
   return card
  }));
  $('#empty-results').hidden=filtered.length!==0;
  [...filterRoot.children].forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.group===muscle)));
 }
 function reset(){muscle='All';equipment.value='All';search.value='';render()}
 muscleGroups.forEach(group=>{const button=make('button','muscle-chip',group==='All'?'All muscles':group);button.type='button';button.dataset.group=group;button.setAttribute('aria-pressed',String(group===muscle));button.addEventListener('click',()=>{muscle=group;render()});filterRoot.append(button)});
 equipmentGroups.forEach(group=>{const option=make('option','',group==='Barbell'?'Barbell / Rod':group);option.value=group;equipment.append(option)});
 equipment.addEventListener('change',render);search.addEventListener('input',render);$('#clear-filters').addEventListener('click',reset);$('#empty-reset').addEventListener('click',reset);
 render();
}
async function about(){
 const {founder}=await config('config/content.json');
 if(!founder||typeof founder!=='object')return;
 const name=typeof founder.name==='string'?founder.name.trim():'';
 if(name){$('#founder-name').textContent=name;$('#message-signature').textContent=name+' · '+(founder.role||'Founder');$('#message-signature').hidden=!founder.message}
 if(typeof founder.role==='string'&&founder.role.trim())$('#founder-role').textContent=founder.role;
 if(Array.isArray(founder.journey)&&founder.journey.some(v=>typeof v==='string'&&v.trim()))$('#founder-journey').replaceChildren(...founder.journey.filter(v=>typeof v==='string'&&v.trim()).map(p=>make('p','',p)));
 if(typeof founder.message==='string'&&founder.message.trim())$('#founder-message-text').replaceChildren(make('p','',founder.message));
 if(Array.isArray(founder.milestones)){
  const milestones=founder.milestones.filter(v=>v&&typeof v.title==='string'&&v.title.trim());
  if(milestones.length){$('#founder-milestones').replaceChildren(...milestones.map(v=>{const item=make('article','milestone');item.append(make('strong','',v.title),make('p','',v.description||''));return item}));$('#founder-milestones').hidden=false}
 }
 if(typeof founder.photo==='string'&&/^assets\/founder\/[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png)$/.test(founder.photo)){
  const img=$('#founder-photo');img.alt=name?'Photograph of '+name:'Founder photograph';img.addEventListener('load',()=>{img.hidden=false;$('#founder-photo-placeholder').hidden=true});img.addEventListener('error',()=>{img.hidden=true;$('#founder-photo-placeholder').hidden=false});img.src=founder.photo
 }
}
bindPage();
function ready(){document.dispatchEvent(new Event('pf:content-ready'))}
if(page==='exercises')exercises().catch(()=>{$('#result-count').textContent='Exercise library is temporarily unavailable.'}).finally(ready);
else if(page==='about')about().catch(()=>{}).finally(ready);
else ready();
