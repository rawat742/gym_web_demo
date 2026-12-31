"use strict";
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const el = (tag, cls, content) => { const node = document.createElement(tag); if (cls) node.className = cls; if (content != null) node.textContent = String(content); return node; };
const profileIcon = '<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><circle cx="50" cy="33" r="18" stroke="currentColor" stroke-width="4"/><path d="M18 85v-9c0-19 14-31 32-31s32 12 32 31v9" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>';
let config, day = 'Mon', category = 'All', billMode = 'term', calcMode = 'bmi', selectedEnquiry = '', slideIndex = 0, slideTimer, slidePaused = false;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const days = [['Mon','Monday'],['Tue','Tuesday'],['Wed','Wednesday'],['Thu','Thursday'],['Fri','Friday'],['Sat','Saturday'],['Sun','Sunday']];
const knownCategories = ['Strength','Yoga','HIIT','Boxing'];
const limited = (value, max = 300) => typeof value === 'string' ? value.slice(0,max) : '';
const imageExtensions = ['webp','jpg','jpeg','png'];
const validPhone = value => /^\+?[1-9]\d{6,14}$/.test(value);
const phoneClean = value => String(value || '').replace(/[\s().-]/g,'');
function validHttps(value) { try { const url = new URL(value); return url.protocol === 'https:' ? url : null; } catch { return null; } }
function imagePath(folder, number, extension) { if (!['hero','trainers','transformations'].includes(folder) || !/^\d{1,2}$/.test(String(number)) || !imageExtensions.includes(extension)) return null; return 'assets/' + folder + '/' + number + '.' + extension; }
function loadPicture(folder, number, target, {alt = '', priority = 'low', onLoaded} = {}) {
 const extensions = config?.imageDiscovery?.extensions?.filter(ext => imageExtensions.includes(ext)) || imageExtensions;
 let i = 0;
 return new Promise(resolve => {
   const img = new Image(); img.alt = alt; img.decoding = 'async'; img.fetchPriority = priority;
   function next() { if(i >= extensions.length) {resolve(null);return;} const path = imagePath(folder,number,extensions[i++]); if(!path) {next();return;} img.src = path; }
   img.onload = () => { if(target) target.append(img); if(onLoaded) onLoaded(img); resolve(img); };
   img.onerror = next; next();
 });
}
function money(value) { return config.currency + Math.round(value).toLocaleString('en-IN'); }
function safeText(selector, value) { const node = $(selector); if(node) node.textContent = value || ''; }
function renderStatic() {
 $$('[data-brand]').forEach(n => n.textContent = config.brand);
 safeText('#announcement',(config.demo ? 'DEMO · ' : '') + config.announcement);
 if (!config.announcement && !config.demo) $('#announcement').hidden = true;
 safeText('#year',new Date().getFullYear());
 $('#demo-disclosure').hidden = !config.demo;
 const stats = $('#stats');
 config.stats.forEach(s => { const card=el('div','stat'); card.append(el('strong','',s.value),el('span','',s.label)); stats.append(card); });
 safeText('#address',config.contact.address); safeText('#opening-hours',config.contact.hours.join('\n')); safeText('#contact-phone',config.contact.displayPhone);
 const phone = phoneClean(config.contact.phone), wa = phoneClean(config.contact.whatsapp).replace(/^\+/,'');
 const actions = $('#contact-actions');
 if (validPhone(phone)) { const a=el('a','btn btn-outline','Call gym'); a.href='tel:'+phone; actions.append(a); }
 if (validPhone(wa)) { const a=el('a','btn btn-primary','WhatsApp'); a.href='https://wa.me/'+wa; a.target='_blank'; a.rel='noopener noreferrer'; actions.append(a); }
 if(!actions.children.length) actions.append(el('span','small-note','Contact links will appear when the gym number is configured.'));
 const map=validHttps(config.contact.mapUrl); if(map){const button=el('a','btn btn-outline','Open map');button.href=map.href;button.target='_blank';button.rel='noopener noreferrer';$('#map-placeholder').replaceChildren(el('span','map-pin','●'),el('strong','','Gym location'),button);}
 ['slot','goal'].forEach(key => { const values = key === 'slot' ? config.slots : config.goals; values.forEach(v=>{const o=el('option','',v);o.value=v;$('#trial-'+key).append(o);});});
 if(!config.demo) { $('#pricing-note').textContent='Confirm taxes, joining fees and actual membership terms before purchase.'; $('#schedule-note').textContent='Class availability is subject to confirmation.'; $('#trainer-note').hidden=true; }
 const endpoint = getEndpoint();
 $('#form-privacy-note').textContent = config.demo ? 'Demo mode: your information is not sent or saved.' : endpoint ? 'Your details will be sent privately to the gym for trial follow-up.' : validPhone(wa) ? 'No details are sent until you choose to send the prepared message via WhatsApp.' : 'Online submissions are not yet configured. No information is transmitted.';
}
let slideItems = [];
function showSlide(index) {
 if (!slideItems.length) return;
 slideIndex=(index+slideItems.length)%slideItems.length;
 const slide = slideItems[slideIndex], content = slide.content;
 const title = $('#hero-title'); const parts = content.title.split('\n'); title.replaceChildren(document.createTextNode(parts[0] || 'BUILT FOR')); if(parts.length>1) title.append(document.createElement('br'),el('em','',parts.slice(1).join(' ')));
 safeText('#hero-eyebrow',content.eyebrow); safeText('#hero-description',content.description);
 slideItems.forEach((s,i)=>{if(s.img)s.img.classList.toggle('active',i===slideIndex);});
 $$('#slide-dots button').forEach((button,i)=>{button.classList.toggle('active',i===slideIndex);button.setAttribute('aria-current', i===slideIndex?'true':'false');});
}
function updateDots() { const target=$('#slide-dots');target.replaceChildren();slideItems.forEach((s,i)=>{const b=el('button');b.type='button';b.setAttribute('aria-label','Show slide '+(i+1));b.addEventListener('click',()=>{showSlide(i);restartSlides();});target.append(b);});showSlide(slideIndex); }
function restartSlides() { clearInterval(slideTimer); if(!slidePaused && slideItems.length>1 && !document.hidden) slideTimer=setInterval(()=>{const box=$('.hero').getBoundingClientRect();if(box.bottom>($('.site-header')?.getBoundingClientRect().height||0)&&box.top<innerHeight)showSlide(slideIndex+1);},6500); }
async function initSlideshow() {
 const data = config.heroSlides; slideItems=data.slice(0,Math.max(1,data.length)).map(content=>({content,img:null}));
 updateDots(); slidePaused=motion.matches;
 $('#pause-slide').textContent=slidePaused?'▶':'Ⅱ'; $('#pause-slide').setAttribute('aria-label',slidePaused?'Play slideshow':'Pause slideshow');
 const visual=$('#hero-visual');
 for(let i=0;i<data.length;i++){loadPicture('hero',i+1,visual,{priority:i===0?'high':'low'}).then(img=>{slideItems[i].img=img;if(img)img.classList.toggle('active',i===slideIndex);});}
 const max=Math.min(12,Math.max(data.length,Number(config.imageDiscovery?.maxHeroImages)||8));
 for(let i=data.length+1;i<=max;i++){const img=await loadPicture('hero',i,visual);if(!img)break;slideItems.push({content:data[(i-1)%data.length],img});updateDots();}
 restartSlides();
}
function renderPlans(){if(!config)return;const root=$('#plan-grid');root.replaceChildren();config.plans.forEach(plan=>{const card=el('article','plan-card'+(plan.popular?' popular':''));if(plan.popular)card.append(el('div','popular-label','MOST POPULAR'));card.append(el('h3','',plan.name),el('p','tagline',plan.tagline));
 const line=el('div','price-line');const amount=billMode==='month'?plan.price/plan.months:billMode==='year'?plan.price/plan.months*12:plan.price;line.append(el('span','price',money(amount)),el('span','price-context',billMode==='month'?'/ month':billMode==='year'?'/ year':'/ '+(plan.months===1?'month':plan.months+' months'))); card.append(line,el('p','term-total',billMode!=='term'?'Actual plan: '+money(plan.price)+' / '+plan.months+' mo.':plan.months===1?'Monthly payment':money(plan.price/plan.months)+' monthly equivalent'));
 const ul=el('ul');plan.features.forEach(f=>{const li=el('li');li.append(el('span','check','✓'),el('span','',f));ul.append(li);});card.append(ul);
 const b=el('button','btn '+(plan.popular?'btn-primary':'btn-outline'),'Enquire about '+plan.name);b.type='button';b.dataset.openTrial='';b.dataset.selection=plan.name+' membership';card.append(b);root.append(card);
 });}
function renderScheduleFilters(){const d=$('#day-filter'),c=$('#category-filter');d.replaceChildren();c.replaceChildren();days.forEach(([abbr,full])=>{const button=el('button','day-btn'+(day===abbr?' active':''),abbr);button.type='button';button.setAttribute('aria-label',full);button.setAttribute('aria-pressed',String(day===abbr));button.append(el('small','',full));button.addEventListener('click',()=>{day=abbr;renderScheduleFilters();renderSchedule();});d.append(button);});
 ['All',...config.categories.filter(v=>knownCategories.includes(v))].forEach(value=>{const b=el('button','filter-btn'+(category===value?' active':''),value==='All'?'All classes':value);b.type='button';b.setAttribute('aria-pressed',String(category===value));b.addEventListener('click',()=>{category=value;renderScheduleFilters();renderSchedule();});c.append(b);});}
function renderSchedule(){const body=$('#schedule-body');body.replaceChildren();const items=config.schedule.filter(v=>v.day===day&&(category==='All'||v.category===category));if(!items.length){const row=el('tr');const cell=el('td','empty-schedule','No classes match this selection. Try another day or category.');cell.colSpan=5;row.append(cell);body.append(row);return;}
 items.forEach(item=>{const tr=el('tr');const name=el('td','',item.name),type=el('span','class-type '+item.category.toLowerCase(),item.category);name.append(document.createElement('br'),type);const action=el('td'),b=el('button','class-cta','Request trial');b.type='button';b.dataset.openTrial='';b.dataset.selection=item.name+' · '+day+' '+item.time;action.append(b);const coach=el('td','schedule-coach',item.coach),duration=el('td','schedule-duration',item.duration);tr.append(el('td','',item.time),name,coach,duration,action);body.append(tr);});}
function renderTrainers(){config.trainers.forEach((coach,i)=>{const card=el('article','trainer-card');const photo=el('div','trainer-photo');photo.innerHTML=profileIcon;const placeholder=el('span','',config.demo?'Illustrative profile':'Coach photo');photo.append(placeholder);loadPicture('trainers',coach.image||i+1,photo,{alt:config.demo?'Illustrative coach image':coach.name,onLoaded(){photo.classList.add('has-image');if(!config.demo)placeholder.remove();else placeholder.textContent='Illustrative photo';}});const info=el('div','trainer-info');const meta=el('div','trainer-meta');meta.append(el('span','',coach.certification),el('span','',coach.experience));info.append(el('h3','',coach.name),el('p','trainer-role',coach.role),meta);card.append(photo,info);$('#trainer-grid').append(card);});}
function renderCommunity(){config.transformations.forEach((data,i)=>{const card=el('article','transform-card');const photo=el('div','transform-image');photo.append(el('div','','BEFORE'),el('div','','AFTER'));loadPicture('transformations',data.image||i+1,photo,{alt:'Consented member progress photo',onLoaded(){photo.classList.add('has-image');}});const copy=el('div','copy');copy.append(el('h3','',data.label),el('p','',data.description));card.append(photo,copy);$('#transform-grid').append(card);});config.reviews.forEach(data=>{const card=el('article','review-card');card.append(el('span','quote-mark','“'),el('h3','',data.title),el('p','',data.quote),el('small','',data.author));$('#review-grid').append(card);});}
function getEndpoint(){if(config.demo||!config.leadEndpoint)return null;try{const url=new URL(config.leadEndpoint,location.href);if(url.origin===location.origin&&(url.protocol==='https:'||['localhost','127.0.0.1'].includes(url.hostname)))return url;}catch{}return null;}
function openTrial(selection=''){selectedEnquiry=limited(selection,150);const dialog=$('#trial-dialog');$('#trial-form').reset();$('#trial-form').hidden=false;$('#trial-confirmation').hidden=true;$('#form-error').textContent='';$('#trial-selection').textContent=selection?'Interested in: '+selection:'';$('#trial-selection').hidden=!selection;$('#whatsapp-send').hidden=true;$('#whatsapp-send').removeAttribute('href');if(!dialog.open)dialog.showModal();}
function finishTrial(title,message,waLink){$('#trial-form').reset();$('#trial-form').hidden=true;$('#trial-confirmation').hidden=false;safeText('#confirmation-title',title);safeText('#confirmation-message',message);const a=$('#whatsapp-send');if(waLink){a.href=waLink;a.hidden=false;}else{a.removeAttribute('href');a.hidden=true;}$('#trial-confirmation h3').setAttribute('tabindex','-1');$('#trial-confirmation h3').focus();}
async function submitTrial(event){event.preventDefault();if(!config){$('#form-error').textContent='The form is loading. Please try again shortly.';return;}const form=event.currentTarget,fd=new FormData(form),name=String(fd.get('name')||'').trim(),phone=phoneClean(fd.get('phone')),slot=String(fd.get('slot')||''),goal=String(fd.get('goal')||''),error=$('#form-error');error.textContent='';
 if(name.length<2||name.length>80||!validPhone(phone)||!config.slots.includes(slot)||!config.goals.includes(goal)||!fd.has('consent')||fd.get('website')) {error.textContent='Please enter a valid name, phone number, time, goal and consent.';return;}
 const endpoint=getEndpoint(),wa=phoneClean(config.contact.whatsapp).replace(/^\+/,'');
 if(config.demo){finishTrial('Demo request validated','Your trial form is complete. This is a demo, so no enquiry has been sent or saved.');return;}
 if(endpoint){const submit=$('button[type=submit]',form);submit.disabled=true;submit.textContent='Sending…';try{const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({name,phone,slot,goal,selection:selectedEnquiry,consent:true,website:''})});const data=await result.json();if(!result.ok||data.ok!==true)throw new Error('Not accepted');finishTrial('Trial request received','Thank you. The gym will contact you to confirm availability. Your visit is not booked until confirmed.');}catch{error.textContent='We could not send your enquiry. Please try again later or contact the gym directly.';}finally{submit.disabled=false;submit.textContent='Request Free Trial';}return;}
 if(validPhone(wa)){const message='Hello, I would like to request a free trial.\nName: '+name+'\nPhone: '+phone+'\nPreferred time: '+slot+'\nGoal: '+goal+(selectedEnquiry?'\nInterest: '+selectedEnquiry:'');finishTrial('Your message is ready','Open WhatsApp and send the prepared message to the gym. Nothing has been sent yet.','https://wa.me/'+wa+'?text='+encodeURIComponent(message));return;}
 finishTrial('Online booking unavailable','Your information has not been sent or saved. Please contact the gym directly after contact details are configured.');
}
function openPolicy(key){const title=key==='privacy'?'Privacy policy':'Membership & refund policy';safeText('#policy-title',title);safeText('#policy-content',config?.policy?.[key]||'Policy is loading. Please check again shortly.');if(!$('#policy-dialog').open)$('#policy-dialog').showModal();}
function bindEvents(){
 document.addEventListener('click',e=>{const trigger=e.target.closest('[data-open-trial]');if(trigger){openTrial(trigger.dataset.selection||'');}const close=e.target.closest('[data-close]');if(close){const id=close.dataset.close;if(['trial-dialog','policy-dialog'].includes(id))document.getElementById(id).close();}const policy=e.target.closest('[data-policy]');if(policy&&['privacy','terms'].includes(policy.dataset.policy))openPolicy(policy.dataset.policy);});
 $$('dialog').forEach(dialog=>dialog.addEventListener('click',e=>{if(e.target===dialog){const bounds=dialog.getBoundingClientRect();if(e.clientX<bounds.left||e.clientX>bounds.right||e.clientY<bounds.top||e.clientY>bounds.bottom)dialog.close();}}));
 $('#trial-dialog').addEventListener('close',()=>{$('#trial-form').reset();$('#whatsapp-send').removeAttribute('href');$('#form-error').textContent='';});$('#trial-form').addEventListener('submit',submitTrial);
 $$('[data-billing]').forEach(b=>b.addEventListener('click',()=>{billMode=b.dataset.billing;$$('[data-billing]').forEach(n=>{n.classList.toggle('active',n===b);n.setAttribute('aria-pressed',String(n===b));});renderPlans();}));
 $('#prev-slide').addEventListener('click',()=>{showSlide(slideIndex-1);restartSlides();});$('#next-slide').addEventListener('click',()=>{showSlide(slideIndex+1);restartSlides();});$('#pause-slide').addEventListener('click',()=>{slidePaused=!slidePaused;$('#pause-slide').textContent=slidePaused?'▶':'Ⅱ';$('#pause-slide').setAttribute('aria-label',slidePaused?'Play slideshow':'Pause slideshow');restartSlides();});
 document.addEventListener('visibilitychange',restartSlides);motion.addEventListener('change',e=>{if(e.matches){slidePaused=true;$('#pause-slide').textContent='▶';$('#pause-slide').setAttribute('aria-label','Play slideshow');restartSlides();}});
 $$('[data-calc]').forEach(b=>b.addEventListener('click',()=>{calcMode=b.dataset.calc;$$('[data-calc]').forEach(n=>{n.classList.toggle('active',b===n);n.setAttribute('aria-pressed',String(b===n));});const fields=$('#energy-fields');fields.hidden=calcMode==='bmi';$$('input,select',fields).forEach(n=>{n.disabled=fields.hidden;n.required=!fields.hidden;});$('#calc-result').textContent='';}));
 $('#calc-form').addEventListener('submit',e=>{e.preventDefault();const h=Number($('#height').value),w=Number($('#weight').value),age=Number($('#age').value);const result=$('#calc-result');if(h<120||h>230||w<35||w>250||!Number.isFinite(h+w)){result.textContent='Enter valid adult height and weight within the supported ranges.';return;}if(calcMode==='bmi'){const bmi=w/(h/100)**2;result.textContent='Estimated BMI: '+bmi.toFixed(1)+' kg/m². A single estimate cannot diagnose health.';return;}const f=Number($('#activity').value),sex=$('#sex').value;if(age<18||age>80||!['m','f'].includes(sex)||![1.2,1.375,1.55,1.725].includes(f)){result.textContent='Please provide valid adult age and activity inputs.';return;}const estimate=(10*w+6.25*h-5*age+(sex==='m'?5:-161))*f;result.textContent='Estimated daily energy maintenance: '+Math.round(estimate/50)*50+' kcal/day. This is an approximate calculation, not an intake target or diet recommendation.';});
}
async function start(){try{const response=await fetch('config/content.json',{cache:'no-cache'});if(!response.ok)throw new Error('Config unavailable');config=await response.json();renderStatic();renderPlans();renderScheduleFilters();renderSchedule();renderTrainers();renderCommunity();initSlideshow();}catch{const note=el('div','noscript','The site configuration could not be loaded. Please contact the gym or ask the site owner to check config/content.json.');document.body.append(note);}finally{document.dispatchEvent(new Event('pf:content-ready'));}}
bindEvents();
if(new URLSearchParams(location.search).get('trial')==='1'){openTrial();history.replaceState(null,'',location.pathname+location.hash);}
start();
