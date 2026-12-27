// Simulate CSS-only reveals, native titles and transient game-created popups.
const {run,build}=require('./suite.cjs');
const cases=String.raw`
const ok=(x,label)=>{if(!x)throw Error(label);log('OK  '+label);};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<180;i++){if(fn())return;await wait(15);}throw Error('timeout '+fn);}
const use=mode=>control({op:'set',cfg:mode?{mode,lang:'en'}:null});
const make=(parent,name,cls='',text='')=>{
  const el=document.createElement(name);el.className=cls;
  if(text)el.textContent=text;
  parent.append(el);return el;
};
const hover=(el,trusted=true)=>listeners.get('mouseover')?.({target:el,isTrusted:trusted});
const title=el=>el.getAttribute('title');
Object.assign(words,{
  'Allows navigation with keyboard.':'Разрешает управление с клавиатуры.',
  'Fatigue':'Усталость','Stress':'Стресс','Tips':'Подсказки',
  'Barb Street':'Улица Барб','Old tooltip':'Устаревшая подсказка',
  'Close':'Закрыть','Extra info':'Подробности'
});
const scene=make(target,'section','passage');scene.setAttribute('data-passage','School');
const mouse=make(scene,'mouse','tooltip-small linkBlue'),icon=make(mouse,'i','','(?)');
const hidden=make(mouse,'span');hidden.cssHidden=true;
const body=make(hidden,'b','','Allows navigation with keyboard.');
const child=body.firstChild;
const stat=make(scene,'div'),image=make(stat,'img');stat.setAttribute('title','Fatigue: 13.50');
const raw=make(scene,'span','tooltip-anchor','(?)');
const macro='<span class="blue">Tips: $count</span>';raw.setAttribute('tooltip',macro);
const forbidden=make(scene,'input');forbidden.setAttribute('title','Private field');
const excluded=make(scene,'div');excluded.setAttribute('translate','no');excluded.setAttribute('title','Excluded');
const coded=make(scene,'span');coded.setAttribute('title','<<print $score>>');
const untouched=make(scene,'span');untouched.setAttribute('title','Never seen');
const mapArea=make(scene,'area');mapArea.setAttribute('title','Barb Street');
mapArea.setAttribute('onclick',"go('Barb Street')");
const delayed=make(scene,'mouse','tooltip-centertop'),counter=make(delayed,'span','','Stress: 2.00');
counter.cssHidden=true;
const btn=make(scene,'button');btn.setAttribute('aria-describedby','info');
const linked=make(scene,'div');linked.setAttribute('id','info');linked.cssHidden=true;
const label=make(linked,'span','','Extra info');
const wrapper=make(scene,'button'),inside=make(wrapper,'span','tooltiptext','Tips');
const before=make(scene,'span'),after=make(scene,'span','','Extra info');
after.setAttribute('role','tooltip');inside.cssHidden=true;after.cssHidden=true;
hover(stat);
ok(!listeners.has('mouseover') && !requests.length,'Tips stay idle when translation is off');
const status=await use('google');
hover(untouched,false);hover(forbidden);hover(excluded);hover(coded);hover(raw);
await wait(220);
ok(!requests.length && !local.data['ru.v1|en|Fatigue'] && raw.getAttribute('tooltip')===macro,
  'No hidden CSS text, unvisited titles, synthetic hovers, inputs, excluded text or raw game markup sent');
// Changing a computed style generates no MutationRecord.
hidden.cssHidden=false;mouse.hover=true;hover(icon);
stat.hover=true;hover(image);
await until(()=>body.textContent===words['Allows navigation with keyboard.'] && title(stat)==='Усталость: 13.50');
ok(requests.flat().sort().join('|')==='Allows navigation with keyboard.|Fatigue' && body.firstChild===child,
  'Hover over a nested icon reveals a CSS-only game tip and an inherited title without replacing nodes or sending numbers');
hidden.cssHidden=true;mouse.hover=false;
const editor=await control({op:'phrases'});
ok(editor.items.some(i=>i.text==='Fatigue' && i.scene==='School') &&
   editor.items.some(i=>i.text==='Allows navigation with keyboard.' && i.scene==='School'),
   'Already displayed tips remain editable after the pointer moves to the popup');
await memory.saveEdits([['en','Fatigue','Утомление',status.game,'School'],
  ['en','Allows navigation with keyboard.','Управление с клавиатуры',status.game,'School']]);
await control({op:'reloadEdits'});
hidden.cssHidden=false;hover(mouse);
for(let i=0;i<15;i++){stat.setAttribute('title','Fatigue: '+i+'.25');hover(image);hover(icon);}
await until(()=>title(stat)==='Утомление: 14.25');
ok(body.textContent==='Управление с клавиатуры' && requests.flat().length===2,
  'Repeated hovers, live counter updates and manual scene fixes cost no new translations');
mouse.hover=false;hidden.cssHidden=true;
delayed.hover=true;hover(delayed);await wait(145);counter.cssHidden=false;
await until(()=>counter.textContent==='Стресс: 2.00');
ok(requests.flat().filter(t=>t==='Stress').length===1,'Delayed CSS reveal picked up without mouse movement');
linked.cssHidden=false;btn.focusWithin=true;
listeners.get('focusin')({isTrusted:true,target:btn});
await until(()=>label.textContent==='Подробности');
ok(true,'Keyboard focus reveals a separately linked tooltip');
hover(mapArea);
await until(()=>title(mapArea)==='Улица Барб');
ok(mapArea.getAttribute('onclick')==="go('Barb Street')",'Image map title works without a layout box or changes to its action');
// The game interprets the tooltip attribute itself, then creates the rendered DOM.
const balloon=make(target,'div','tooltip-popup');
const header=make(balloon,'div','tooltip-header','Tips');
const details=make(balloon,'div','tooltip-body','Stress: 8.00');
await until(()=>header.textContent==='Подсказки' && details.textContent==='Стресс: 8.00');
balloon.remove();
const again=make(target,'div','tooltip-popup','Tips');
await until(()=>again.textContent==='Подсказки');
ok(raw.getAttribute('tooltip')===macro && requests.flat().filter(x=>x==='Tips').length===1,
  'Generated popups use rendered text, retain raw game variables and reuse the cache after recreation');
inside.cssHidden=false;after.cssHidden=false;hover(wrapper);hover(before);
await until(()=>inside.textContent==='Подсказки' && after.textContent==='Подробности');
ok(true,'Unmarked controls reveal nested and adjacent HTML tooltips');
stat.setAttribute('title','Old tooltip');
await until(()=>requests.some(q=>q.includes('Old tooltip')));
stat.setAttribute('title','Stress: 4.75');
await until(()=>title(stat)==='Стресс: 4.75');
await wait(290);
ok(title(stat)==='Стресс: 4.75','A slow title response cannot overwrite a newer value');
stat.removeAttribute('title');mapArea.setAttribute('title','Close');
await use(null);await wait(430);
ok(title(stat)===null && title(mapArea)==='Close' && body.textContent==='Allows navigation with keyboard.' &&
   counter.textContent==='Stress: 2.00' && again.textContent==='Tips' && label.textContent==='Extra info' &&
   !listeners.has('mouseover') && !listeners.has('focusin'),
   'Stop restores original tooltip text, respects removed and changed titles and unregisters listeners');
const count=requests.length;
stat.hover=false;stat.setAttribute('title','Stress: 5.25');
await use('cache');hover(image);hover(mapArea);
await until(()=>title(stat)==='Стресс: 5.25');await wait(95);
ok(requests.length===count && title(mapArea)==='Close','Cache-only mode never sends new tips to the network');
await use(null);
ok(title(stat)==='Stress: 5.25','Stopping returns the exact title including decimals');
await use('device');hover(mapArea);
await until(()=>title(mapArea)==='Закрыть');
ok(requests.length===count,'On-device mode also translates unseen titles without Google');
await use(null);log('PASS');
`;
run(build(cases)).catch(e=>{console.error(e);process.exitCode=1;});
