// Run from the package root with Node 20+. All network traffic is simulated.
const fs=require('node:fs'),path=require('node:path');
const src=f=>fs.readFileSync(path.join(__dirname,'..','GameTranslate',f),'utf8');
const artificialDOM=String.raw`
const NodeFilter={SHOW_TEXT:4,SHOW_ELEMENT:1,FILTER_ACCEPT:1,FILTER_REJECT:2,FILTER_SKIP:3};
let listener;
class MutationObserver{
  constructor(fn){this.fn=fn;}
  observe(){listener=this.fn;}
  disconnect(){listener=null;}
}
const getComputedStyle=el=>({display:'block', visibility:'visible'});
class Element{
  constructor(name){this.nodeType=1;this.isConnected=true;this.name=name;this.children=[];this.parentElement=null;this.attrs=new Map();this.style={};}
  matches(selector){return selector.split(',').some(s=>{
    if(s===this.name || s==='[hidden]' && this.hidden)return true;
    if(s===':hover')return this.hover;
    if(s===':focus-within')return this.focusWithin;
    if(s.startsWith('.'))return this.className?.split(/\s+/).includes(s.slice(1));
    const sub=s.match(/^\[class\*="([^"]+)" i\]$/);
    if(sub)return this.className?.toLowerCase().includes(sub[1]);
    const attr=s.match(/^\[([\w-]+)(?:="?([\w-]+)"?)?\]$/);
    return !!attr && this.attrs.has(attr[1]) && (!attr[2] || this.attrs.get(attr[1])===attr[2]);
  });}
  closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector);}
  // A native closed menu has a visible select but no visible option boxes.
  checkVisibility(){
    if(this.matches('option,optgroup,area'))return false;
    for(let n=this;n;n=n.parentElement)if(n.hidden || n.cssHidden)return false;
    return true;
  }
  getAttribute(k){return this.attrs.get(k)??null;}
  setAttribute(k,v){const oldValue=this.getAttribute(k);this.attrs.set(k,String(v));listener?.([{type:'attributes',target:this,attributeName:k,oldValue}]);}
  removeAttribute(k){const oldValue=this.getAttribute(k);if(this.attrs.delete(k))listener?.([{type:'attributes',target:this,attributeName:k,oldValue}]);}
  querySelectorAll(selector){
    const result=[];
    for(const n of this.children)if(n.nodeType===1){
      if(n.matches(selector))result.push(n);
      result.push(...n.querySelectorAll(selector));
    }
    return result;
  }
  get text(){return this.textContent.trim().replace(/\s+/g,' ');}
  get label(){return this.getAttribute('label') || this.text;}
  get value(){
    if(this.name==='select')return this.querySelectorAll('option')[this.selectedIndex??0]?.value??'';
    return this.getAttribute('value')??this.text;
  }
  append(...nodes){for(const node of nodes){node.isConnected=true;node.parentElement=this;this.children.push(node);}
    listener?.([{type:'childList',addedNodes:nodes,target:this}]);}
  set textContent(t){const text=document.createTextNode(t);this.children=[];this.append(text);}
  get firstChild(){return this.children[0];}
  get lastElementChild(){return this.children.findLast(n=>n.nodeType===1);}
  get nextElementSibling(){
    const all=this.parentElement?.children??[];
    return all.slice(all.indexOf(this)+1).find(n=>n.nodeType===1);
  }
  remove(){this.isConnected=false;this.children.forEach(x=>x.isConnected=false);this.parentElement.children=this.parentElement.children.filter(x=>x!==this);}
  get textContent(){return this.children.map(x=>x.data??x.textContent).join('');}
}
const document={
  contentType:'text/html',body:new Element('body'),
  createElement:n=>new Element(n),
  createTextNode(value){return {nodeType:3,isConnected:true,
    get previousSibling(){const all=this.parentElement?.children;return all?.[all.indexOf(this)-1];},
    get nextSibling(){const all=this.parentElement?.children;return all?.[all.indexOf(this)+1];},
    get data(){return value;},set data(v){value=v;listener?.([{target:this,type:'characterData'}]);}};},
  createTreeWalker(root,mask,filter){
    const seq=[];
    function walk(el){for(const n of el.children){
      if(n.nodeType===3){seq.push(n);continue;}
      if(filter?.acceptNode(n)!==2)walk(n);
    }}
    walk(root);let i=0;return {nextNode(){return seq[i++];}};
  }
};
document.documentElement=document.body;
document.querySelectorAll=s=>document.body.querySelectorAll(s);
document.getElementById=id=>document.querySelectorAll('[id]').find(n=>n.getAttribute('id')===id);
const listeners=new Map();
const window={removeEventListener(k,f){if(listeners.get(k)===f)listeners.delete(k);},addEventListener(k,f){listeners.set(k,f);}};
`;
const cases=String.raw`
const ok=(x,label)=>{if(!x)throw Error(label);log('OK  '+label);};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await wait(18);}throw Error('timeout '+fn.toString());}
const make=(text,name='div',hidden=false)=>{
  const el=document.createElement(name);el.hidden=hidden;el.textContent=text;target.append(el);return el;
};
const title=make('  Take the key  '), btn=make('Take the key','button'), money=make('Gold: 10');
let clicks=0;btn.onclick=()=>clicks++;
const hidden=make('Secrets','section',true),script=make('No script','code'),db=make('Hidden story','tw-storydata');
const input=make('Do not send','textarea'),russian=make('Привет'),two=make('  Hello\r\nOpen the door.  ');
const initial=btn.firstChild;
await wait(75);
ok(requests.length===0,'Disabled on first open');
const use=(mode='google',lang='en')=>control({op:'set',cfg:mode?{mode,lang}:null});
await use();
await until(()=>money.textContent==='Золото: 10');
ok(requests.length===1 && requests[0].length===4 && requests[0].includes('Gold'),'Only four distinct visible phrases and a single request');
ok(title.textContent==='  Взять ключ  ' && two.textContent==='  Привет\r\nОткрой дверь.  ','Preserve outer spaces and line endings');
ok(script.textContent==='No script' && hidden.textContent==='Secrets' && input.textContent==='Do not send' && db.textContent==='Hidden story' && russian.textContent==='Привет','Skips hidden content, code, fields, story data and Russian');
if(btn.click)btn.click();else btn.onclick();
ok(clicks===1 && btn.firstChild===initial,'Original button and text node still work');
for(let i=11;i<=110;i++)money.firstChild.data='Gold: '+i;
const again=make('Take the key');
await until(()=>money.textContent==='Золото: 110' && again.textContent==='Взять ключ');
await wait(180);
ok(requests.length===1,'100 counter changes and repeated label cost zero additional requests');
const late=make('Old scene');
await until(()=>requests.some(r=>r.includes('Old scene')));
late.firstChild.data='New scene';
const monitor=setInterval(()=>writes.push(late.textContent),5);
await until(()=>late.textContent==='Новая сцена');
clearInterval(monitor);
ok(writes.length>0 && !writes.some(x=>x==='Устаревшая сцена'),'Late response discarded');
const gone=make('Vanishing');gone.remove();
await wait(120);
ok(!requests.some(r=>r.includes('Vanishing')),'Removed text skipped');
await use(null);
ok(title.textContent==='  Take the key  '&&money.textContent==='Gold: 110'&&late.textContent==='New scene','Restore latest originals');
const calls=requests.length;
await use('cache');const unknown=make('Unknown');
await until(()=>late.textContent==='Новая сцена');
await wait(140);
ok(unknown.textContent==='Unknown' && requests.length===calls,'Persistent cache and offline misses');
await use(null);
unknown.remove();
await use('google');
await until(()=>title.textContent==='  Взять ключ  ');await wait(130);
ok(requests.length===calls,'No cloud call after reopening familiar scene');
const err=make('Limited');
await until(()=>session.data['google:until']>Date.now());await wait(60);
const s=await control({op:'status'});
ok(s.error.includes('429') && err.textContent==='Limited','HTTP 429 suspends translation, leaves original');
const block=requests.length;
const pending=make('Blocked'),duplicate=make('Hello');
await wait(230);
ok(requests.length===block && pending.textContent==='Blocked' && duplicate.textContent==='Привет','Backoff keeps cache enabled');
await use(null);
delete session.data['google:until'];err.remove();pending.remove();
await use('device');
const offline=make('Offline test');
await until(()=>offline.textContent==='Локальный тест');
await wait(70);
ok(requests.length===block && local.data['ru.v1|en|Offline test']==='Локальный тест','Device mode writes cache without Google requests');
await use(null);
const dictionary=await memory.dump();
ok(dictionary.rows.length===7 && dictionary.rows.every(memory.validRow),'Export contains only successful translations');
ok((await memory.lookup('de',['Gold']))[0]===null,'Language pairs are isolated');
ok((await send({op:'online',lang:'en',mode:'google',texts:['No consent']})).ok===false,'Worker refuses requests from inactive tabs');
const short=decodeGoogle(['A'],2);
ok(short.length===2 && short.every(x=>x===null) && decodeGoogle([['Я','en']],1)[0]==='Я','Reject incomplete response and handle auto detection');
const mixed=decodeGoogle(['  Да  ',null,{},[],[null,'en'],'\u200b','x'.repeat(16001),['Нет','en']],8);
ok(mixed.join('|')==='Да|||||||Нет' && decodeGoogle(' Войти ',1)[0]==='Войти','Empty, invisible, oversized and invalid results stay in their own slots');
await use('google');
await until(()=>money.textContent==='Золото: 110');
const first=make('Old request');
await until(()=>requests.some(q=>q.includes('Old request')));
await use(null);await wait(350);
ok(first.textContent==='Old request' && money.textContent==='Gold: 110','Stopping ignores in-flight return');
const tryProbe=url=>new Promise(r=>background({op:'probe'},{id:'test',url},r));
ok(!(await tryProbe('file:///not-an-extension.html')).ok,'Only extension page may trigger diagnostic');
const test=await tryProbe('chrome-extension://test/cache.html');
ok(test.ok && test.translations.length===2 && requests.at(-1).join('|')==='Open the window.|Take the key.','Diagnostic sends two fixed phrases');
const big=Array.from({length:3500},(_,i)=>['en','Long phrase '+i+' '+('fish '.repeat(50)),'Перевод '+i]);
await memory.store(big);
const exported=await memory.dump();
ok(exported.rows.length===3508 && (await memory.lookup('en',[big[3499][1]]))[0]==='Перевод 3499','Search and export over 900,000 source characters');
const opening=make('You are in your bedroom.');
const broken=make('Bad fragment');
const recovered=make('The calendar is hanging on a wall.');
const choices=Array.from({length:34},(_,i)=>make('Option '+i+' here','a'));
const end=choices.at(-1), beforeScene=requests.length;
await use();
await until(()=>requests.length>beforeScene);
for(let i=0;i<200 && (await control({op:'status'})).stats.waiting;i++)await wait(18);
ok(opening.textContent==='Вы в своей спальне.' && end.textContent==='Выбор 33','Malformed row does not discard the batch or stop the next batch');
ok(broken.textContent==='Bad fragment' && !local.data['ru.v1|en|Bad fragment'],'A persistent miss keeps the original and stays out of the dictionary');
ok(recovered.textContent==='На стене висит календарь.' && requests.filter(q=>q.includes('The calendar is hanging on a wall.')).length===2,'Retry only missing translations');
ok(requests.filter(q=>q.includes('You are in your bedroom.')).length===1 && requests.filter(q=>q.includes('Bad fragment')).length===2,'Retries bounded, successful phrases never resent');
const partial=await control({op:'status'});
ok(partial.stats.missing===1 && partial.stats.fresh===36 && partial.stats.waiting===0,'Failed phrases are excluded from counters of new translations');
repair=true;
const beforeRefresh=requests.length;
await control({op:'refresh'});
await until(()=>broken.textContent==='Исправлено');
ok(requests.length===beforeRefresh+1 && requests.at(-1).join()==='Bad fragment' && !(await control({op:'status'})).stats.missing,'Manual refresh retries only unresolved phrases');
await use(null);
const scene=document.createElement('section'),icon=document.createElement('img'),line=document.createElement('br');
const decoration=['The ','calendar',' is hanging on a wall.'].map(t=>document.createTextNode(t));
const project=document.createElement('a'),number=document.createElement('span'),temp=document.createElement('span');
number.textContent='(1) ';temp.textContent='11°C';
const projectText=document.createTextNode('Work on science project');
project.append(number,projectText);
let opened=0;project.onclick=()=>opened++;
scene.append(icon,...decoration,line,project,document.createTextNode(' It reads '),temp,document.createTextNode('.'));
target.append(scene);
const beforeMarkup=requests.length;
await use();
await until(()=>projectText.data==='Работать над проектом');
if(project.click)project.click();else project.onclick();
ok(scene.textContent==='На стене висит календарь.(1) Работать над проектом Показывает 11°C.' &&
   scene.firstChild===icon && opened===1 && project.firstChild===number,'SugarCube text runs, icons, line break, link and temperature preserved');
ok(requests.slice(beforeMarkup).flat().join('|')==='Work on science project|It reads','No fragmented articles, counters or temperature in requests');
decoration[1].data='clock';
await until(()=>scene.textContent.startsWith('На стене висят часы.'));
ok(requests.at(-1).join()==='The clock is hanging on a wall.','Changed variable uses original neighbours and a single translation');
await use(null);
ok(decoration.map(n=>n.data).join('|')==='The |clock| is hanging on a wall.' && projectText.data==='Work on science project','Restore individual text nodes after changing a variable');
const door=make('(8) Bathroom (0:01)','a');
const mismatch=['Open passage','Missing row','Close passage','Walk away'].map(t=>make(t));
const beforeMismatch=requests.length;
await use();
await until(()=>mismatch[3].textContent==='Уйти' && mismatch[1].textContent==='Середина' && door.textContent==='(8) Ванная (0:01)');
ok(mismatch.map(n=>n.textContent).join('|')==='Открыть проход|Середина|Закрыть проход|Уйти' &&
  local.data['ru.v1|en|Close passage']==='Закрыть проход' && requests.length>beforeMismatch+1,'Truncated response split without corrupting subsequent dictionary keys');
const withTime=requests.length;
door.firstChild.data='(9) Bathroom (0:02)';
await until(()=>door.textContent==='(9) Ванная (0:02)');
ok(requests.length===withTime,'Hotkey and duration changes reuse the translated label');
const later=make('Bad fragment again');
await until(()=>requests.some(q=>q.includes('Bad fragment again')));
later.firstChild.data='Open passage';
await until(()=>later.textContent==='Открыть проход');
await wait(400);
ok(requests.filter(q=>q.includes('Bad fragment again')).length===1 && later.textContent==='Открыть проход','Stale failed row is not retried on a new scene');
await use(null);
const makeOption=(parent,text,value,label)=>{
  const el=document.createElement('option');
  el.textContent=text;
  if(value!==undefined)el.setAttribute('value',value);
  if(label!==undefined)el.setAttribute('label',label);
  parent.append(el);return el;
};
const controls=document.createElement('select');
const modes=[
  ['Radio Buttons','radio','Переключатели'],
  ['Radio Buttons (In Columns)','columnRadio','Переключатели по столбцам'],
  ['Lists (No width limit)','lists','Списки без ограничения ширины'],
  ['Lists (Width Limit)','limitedLists','Списки с ограничением ширины']
];
const opts=modes.map(([text,id])=>makeOption(controls,text,id));
controls.selectedIndex=1;
const group=document.createElement('optgroup');group.setAttribute('label','Interface');
const byText=makeOption(group,'List box');
const byAttr=makeOption(group,'INTERNAL CHOICE','', 'Radio Buttons');
const disabled=makeOption(group,'Disabled','off');disabled.disabled=true;
const secret=makeOption(group,'Hidden option','secret');secret.hidden=true;
const invisible=makeOption(group,'Invisible option','invisible');invisible.style.display='none';
controls.append(group);
const concealed=document.createElement('select');concealed.setAttribute('hidden','');concealed.hidden=true;
const laterChoice=makeOption(concealed,'Unseen choice');
const hints=document.createElement('datalist');makeOption(hints,'Private input suggestion');
target.append(controls,concealed,hints);
const beforeMenu=requests.length;
await use();
await until(()=>opts[0].label==='Переключатели');
ok(opts.every((o,i)=>o.label===modes[i][2] && o.value===modes[i][1] && o.text===modes[i][0]) &&
  controls.selectedIndex===1 && controls.value==='columnRadio','All four Combat Controls captions translated without changing values, selection or text');
ok(group.label==='Интерфейс' && byAttr.label==='Переключатели' && byAttr.value==='' &&
   byText.label==='Выпадающий список' && byText.value==='List box' && byText.getAttribute('value')===null &&
   disabled.label==='Отключено' && disabled.disabled,'Group labels, disabled choices, empty values and implicit values preserved');
const sentMenu=requests.slice(beforeMenu).flat();
ok(sentMenu.filter(t=>t==='Radio Buttons').length===1 &&
  !sentMenu.some(t=>['INTERNAL CHOICE','Hidden option','Invisible option','Unseen choice','Private input suggestion',...modes.map(m=>m[1])].includes(t)),
  'Only visible menu captions requested once, never IDs, hidden menus or datalist values');
controls.selectedIndex=2;
const dynamic=makeOption(controls,'List box','on');
await until(()=>dynamic.label==='Выпадающий список');
dynamic.firstChild.data='Radio Buttons';
byAttr.setAttribute('label','List box');
await until(()=>dynamic.label==='Переключатели' && byAttr.label==='Выпадающий список');
ok(dynamic.value==='on' && controls.value==='lists' && requests.length===beforeMenu+1,'Dynamic options and label updates reuse cached translations');
concealed.hidden=false;concealed.removeAttribute('hidden');
await until(()=>laterChoice.label==='Новый выбор');
ok(laterChoice.value==='Unseen choice','Menu becomes translatable once visible');
const stale=makeOption(controls,'Old option','old');
await until(()=>requests.some(q=>q.includes('Old option')));
stale.textContent='List box';
await until(()=>stale.label==='Выпадающий список');
await wait(300);
ok(stale.label==='Выпадающий список' && stale.value==='old','Delayed response ignored for a replaced option caption');
await use(null);
ok(opts.every(o=>o.getAttribute('label')===null) && byAttr.getAttribute('label')==='List box' &&
  group.label==='Interface' && dynamic.label==='Radio Buttons' && controls.value==='lists','Stop restores latest original labels without resetting user selection');
const afterMenu=requests.length;
await use('cache');await until(()=>opts[1].label==='Переключатели по столбцам');
ok(requests.length===afterMenu && controls.value==='lists','Menu labels work in cache-only mode');
await use(null);
const offlineOption=makeOption(controls,'Offline menu','offline');
await use('device');
await until(()=>offlineOption.label==='Локальное меню');
ok(requests.length===afterMenu && offlineOption.value==='offline' && controls.value==='lists','New device-translated option works without a Google request');
await use(null);
// The game's numberer replaces only an exact English hint in the first
// 12 characters. If it cannot find one, it prepends a new hint.
const reNumber=(link,key)=>{
  const pattern=/\((?:(?:Ctrl|Alt|Shift) \+ )?\d\) /;
  const value=link.textContent;
  link.textContent=pattern.test(value.slice(0,12)) ? value.replace(pattern,key) : key+value;
};
const keys=['(9) ','(0) ','(Shift + 1) ','(Ctrl + 0) ','(Alt + 4) '];
const keyed=keys.map(k=>make(k+'View shoes','a'));
const splitKey=document.createElement('a'), separateHint=document.createTextNode('(Shift + 8) ');
splitKey.append(separateHint,document.createTextNode('Leave'));
target.append(splitKey);
const nested=document.createElement('a'),shortcutOnly=document.createElement('span');
shortcutOnly.textContent='(Ctrl + 5)';
nested.append(shortcutOnly,document.createTextNode(' Leave'));target.append(nested);
const duplicated=make('(шифт + 1) (шифт + 1) (шифт + 1) Обувь','a');
const layered=document.createElement('a');
layered.append(document.createTextNode('(Alt + 3) '),document.createTextNode('(альт + 3) Обувь'));
target.append(layered);
local.data['ru.v1|en|(Shift + 1) View shoes']='(шифт + 1) (шифт + 1) Обувь';
local.data['ru.v1|en|(Shift + 8)']='(шифт + 8)';
const beforeKeys=requests.length;
await use();
await until(()=>keyed[0].textContent==='(9) Посмотреть обувь' && splitKey.textContent.endsWith('Уйти'));
ok(keyed.every((el,i)=>el.textContent===keys[i]+'Посмотреть обувь') &&
   splitKey.textContent==='(Shift + 8) Уйти' && separateHint.data==='(Shift + 8) ' &&
   nested.textContent==='(Ctrl + 5) Уйти','Keep numeric and modifier shortcuts intact in combined, separate and nested text nodes');
ok(requests.slice(beforeKeys).flat().sort().join('|')==='Leave|View shoes','Shortcuts bypass old cache entries and never enter translation requests');
ok(duplicated.textContent==='(Shift + 1) Обувь' && layered.textContent==='(Alt + 3) Обувь','Clean up repeated localized hotkeys within and between link nodes');
const nRequests=requests.length;
for(let round=0;round<6;round++){
  for(let i=0;i<keyed.length;i++)reNumber(keyed[i],keys[(i+round)%keys.length]);
  reNumber(splitKey,'(Shift + 8) ');
  await wait(60);
}
ok(keyed.every((el,i)=>el.textContent===keys[i]+'Посмотреть обувь') &&
   splitKey.textContent==='(Shift + 8) Уйти' && requests.length===nRequests,'Six renumbering cycles without added prefixes or extra requests');
await use(null);
ok(duplicated.textContent==='(шифт + 1) (шифт + 1) (шифт + 1) Обувь' && layered.textContent==='(Alt + 3) (альт + 3) Обувь','Reversible cleanup of pre-existing duplicate captions');
const school=document.createElement('section'),tavern=document.createElement('section');
school.className='passage';school.setAttribute('data-passage','School');
tavern.className='passage';tavern.setAttribute('data-passage','Tavern');
const poolLink=document.createElement('a'),poolPub=document.createElement('a');
poolLink.textContent='(Shift + 4) Pool (0:01)';poolPub.textContent='Pool';
const living=document.createElement('span');living.textContent='Lounge';
school.append(poolLink,living);tavern.append(poolPub);target.append(school,tavern);
await memory.store([['en','Pool','Бильярд'],['en','Lounge','Бездельничать']]);
await use('cache');
await until(()=>poolPub.textContent==='Бильярд' && living.textContent==='Бездельничать');
const menuState=await control({op:'phrases'});
const gameKey=menuState.game;
ok(menuState.items.filter(v=>v.text==='Pool').length===2 &&
  menuState.items.some(v=>v.text==='Pool' && v.shown==='Бильярд' && v.scene==='School') &&
  !menuState.items.some(v=>v.text==='Do not send'),'Editor exposes both scene contexts and hides input fields and key hints');
if(typeof listeners!=='undefined'){
  let blocked=0;
  const pickEvent={target:poolLink,altKey:true,isTrusted:false,preventDefault:()=>blocked++,stopImmediatePropagation(){}};
  listeners.get('contextmenu')(pickEvent);
  listeners.get('contextmenu')({...pickEvent,isTrusted:true,altKey:false});
  ok(!blocked && !(await control({op:'status'})).picked,'Synthetic and regular right-clicks leave the game alone');
  listeners.get('contextmenu')({...pickEvent,isTrusted:true});
  const chosen=await control({op:'phrases'});
  ok(blocked===1 && chosen.picked.text==='Pool' && chosen.picked.scene==='School' &&
    !(await control({op:'status'})).picked,'Alt-right-click selects a phrase once and preserves its context');
}
const schoolRule=['en','Pool','Школьный бассейн',gameKey,'School'];
const gameRule=['en','Lounge','Гостиная',gameKey,''];
const globalRule=['en','Lounge','Зал','',''];
const otherGame=['en','Pool','Чужая игра','file:///Other.html',''];
await memory.saveEdits([schoolRule,gameRule,globalRule,otherGame]);
await control({op:'reloadEdits'});
ok(poolLink.textContent==='(Shift + 4) Школьный бассейн (0:01)' && poolPub.textContent==='Бильярд' &&
   living.textContent==='Гостиная','Immediate School-only fix, game override above general rule and no effect in a tavern');
ok((await memory.edits('en',gameKey)).length===3 && (await memory.edits('de',gameKey)).length===0,'Manual changes isolated by source language and game');
const menuRule=['en','Radio Buttons','Кнопки выбора',gameKey,''];
await memory.saveEdits([menuRule]);
await control({op:'reloadEdits'});
ok(opts[0].label==='Кнопки выбора' && opts[0].value==='radio','Corrections update native dropdown labels and preserve values');
const another=make('Lounge');
await until(()=>another.textContent==='Гостиная');
school.setAttribute('data-passage','Tavern');
await until(()=>poolLink.textContent==='(Shift + 4) Бильярд (0:01)');
school.setAttribute('data-passage','School');
await until(()=>poolLink.textContent==='(Shift + 4) Школьный бассейн (0:01)');
ok(true,'Rules reapplied when a scene changes on the same DOM nodes');
await use(null);
await use('cache');
await until(()=>poolLink.textContent==='(Shift + 4) Школьный бассейн (0:01)' && another.textContent==='Гостиная');
ok((await memory.dump()).edits.length===5,'Rules persist on restart and export separately from machine translations');
await local.remove(memory.editKey(gameRule));await control({op:'reloadEdits'});
ok(another.textContent==='Зал' && living.textContent==='Зал','Removing a game rule restores its global fallback');
await local.remove(memory.editKey(globalRule));await control({op:'reloadEdits'});
await until(()=>another.textContent==='Бездельничать');
ok(another.textContent==='Бездельничать','Removing last override restores cached translation without reloading page');
await use(null);
await use('google');
const oldPending=make('Old translation');
await until(()=>requests.some(q=>q.includes('Old translation')));
await memory.saveEdits([['en','Old translation','Моя правка',gameKey,'']]);
await control({op:'reloadEdits'});
await wait(400);
ok(oldPending.textContent==='Моя правка' && (await control({op:'status'})).stats.waiting===0,
   'Delayed online result cannot replace a manual correction');
await use(null);
ok(poolLink.textContent==='(Shift + 4) Pool (0:01)' && living.textContent==='Lounge' &&
   oldPending.textContent==='Old translation','Stopping restores originals after edits');
log('PASS');
`;
const template=String.raw`
(async function(){
let background,client;
const area=()=>({data:{},setAccessLevel:async()=>{},async get(query){const keys=Array.isArray(query)?query:[query];return Object.fromEntries(keys.filter(k=>Object.hasOwn(this.data,k)).map(k=>[k,this.data[k]]));},async getKeys(){return Object.keys(this.data)},async set(obj){Object.assign(this.data,obj)},async remove(k){for(const key of [k].flat())delete this.data[key]}});
const session=area(),local=area(), requests=[],writes=[];
const sender={id:'test',tab:{id:99},url:'file:///C:/Test/Game.html',frameId:0};
const send=m=>new Promise(r=>background(m,sender,r));
const control=m=>new Promise(r=>client(m,{id:'test'},r));
const chrome={runtime:{id:'test',getURL:s=>'chrome-extension://test/'+s,onMessage:{addListener(fn){if(!background)background=fn;else client=fn;}},sendMessage:send},
storage:{local,session},tabs:{onRemoved:{addListener(){}}},action:{openPopup:async()=>{},setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}}};
const words={'Take the key':'Взять ключ','Gold':'Золото','Hello':'Привет','Open the door.':'Открой дверь.','New scene':'Новая сцена','Old scene':'Устаревшая сцена','Old request':'Запоздалый ответ','Offline test':'Локальный тест'};
Object.assign(words,{
 'View shoes':'Посмотреть обувь','Leave':'Уйти',
 'Radio Buttons':'Переключатели','Radio Buttons (In Columns)':'Переключатели по столбцам',
 'Lists (No width limit)':'Списки без ограничения ширины','Lists (Width Limit)':'Списки с ограничением ширины',
 'List box':'Выпадающий список','Interface':'Интерфейс','Disabled':'Отключено','Unseen choice':'Новый выбор','Offline menu':'Локальное меню'
});
let repair=false;
let lastURL;
const fetch=async (url,options)=>{
 lastURL=new URL(url);
 const q=options.body.getAll('q');requests.push(q);
 const resultWords={...words};
 if(new URL(url).hostname!=='translate.googleapis.com'||options.credentials!=='omit'||options.method!=='POST')throw Error('Unexpected request');
 if(q.includes('Limited'))return {ok:false,status:429,headers:{get:()=>null}};
 if(q.includes('Missing row') && q.length>1)return {ok:true,json:async()=>q.slice(1).map(t=>'WRONG '+t)};
 if(q.some(x=>x.startsWith('Old')))await new Promise(r=>setTimeout(r,230));
 return {ok:true,json:async()=>q.map(t=>{
   if(t==='Bad fragment again')return [];
   if(t==='Open passage')return 'Открыть проход';
   if(t==='Close passage')return 'Закрыть проход';
   if(t==='Missing row')return 'Середина';
   if(t==='Walk away')return 'Уйти';
   if(t==='Bathroom')return 'Ванная';
   if(t==='Bad fragment')return repair?'Исправлено':null;
   if(t==='You are in your bedroom.')return 'Вы в своей спальне.';
   if(t==='The calendar is hanging on a wall.')return q.length>1?' ':'На стене висит календарь.';
   if(t==='The clock is hanging on a wall.')return 'На стене висят часы.';
   if(t==='Work on science project')return 'Работать над проектом';
   if(t==='It reads')return 'Показывает';
   if(t.startsWith('Option '))return 'Выбор '+t.split(' ')[1];
   return resultWords[t]||('??'+t);
 })};
};
const Translator={create:async()=>({translate:async t=>words[t]||t,destroy(){}})};
const location={href:sender.url};
const [memory,decodeGoogle]=(()=>{
__SHARED__
__WORKER__
return [Memory,decodeGoogle];
})();
__GAME__
__CASES__
})()
`;
const build=body=>template.replace('__SHARED__',()=>src('shared.js')).replace('__WORKER__',()=>src('worker.js').replace("importScripts('shared.js');","")).replace('__GAME__',()=>src('game.js')).replace('__CASES__',()=>body);
const source=build(cases);
const browserStart='<!doctype html><meta charset="utf-8"><title>GameTranslate QA</title><body><pre translate="no" id="results"></pre><main id="target"></main><script>const target=document.getElementById("target"), log=s=>document.getElementById("results").textContent+=s+"\\n";';
if(process.argv.includes('--html'))fs.writeFileSync(path.join(__dirname,'browser.html'),browserStart+source+'.catch(e=>log(e.stack));</script></body>');
const vm=require('node:vm');
const context={setTimeout,clearTimeout,setInterval,clearInterval,console,URL,URLSearchParams,AbortSignal,log:console.log};
const run=code=>vm.runInNewContext(artificialDOM+'\nconst target=document.body;\n'+code,{...context});
if(require.main===module)run(source).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={build,run};
