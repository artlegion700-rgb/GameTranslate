// Run the actual dictionary event handlers with a temporary in-memory area.
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const ext=f=>fs.readFileSync(path.join(__dirname,'..','GameTranslate',f),'utf8');
const ok=(x,msg)=>{assert.ok(x,msg);console.log('OK  '+msg);};
const data={'ru.v1|en|Pool':'Бильярд'},page={};
const local={
  getKeys:async()=>Object.keys(data),
  get:async k=>k==null?{...data}:Object.fromEntries([k].flat().filter(t=>t in data).map(t=>[t,data[t]])),
  set:async o=>Object.assign(data,o),
  remove:async k=>{for(const t of [k].flat())delete data[t];},
  setAccessLevel:async()=>{}
};
const element=()=>({value:'',children:[],classList:{toggle(){}},setAttribute(){},append(...nodes){this.children.push(...nodes);},
  replaceChildren(n){this.children=n.children;},blur(){}});
const get=id=>page[id]??=element();
let backup;
const chrome={storage:{local}};
const env=vm.createContext({chrome,console,confirm:()=>true,Blob,
  document:{getElementById:get,createElement:()=>({...element(),click(){}}),createDocumentFragment:element},
  setTimeout:()=>0,URL:{createObjectURL:blob=>{backup=blob;return 'blob:test';}}});
const main=async()=>{
  for(const f of ['shared.js','cache.js'])vm.runInContext(ext(f),env);
  await new Promise(r=>setImmediate(r));
  const cell=get('results').children[0].children[1];
  cell.value='Бассейн';
  await cell.onkeydown({key:'Enter'});
  const pool='fix.v1|'+JSON.stringify(['en','','','Pool']);
  ok(data[pool]==='Бассейн' && data['ru.v1|en|Pool']==='Бильярд','Dictionary editing protects the user override without destroying cache fallback');
  get('addLang').value='en';get('addSource').value='Lounge';get('addValue').value='Гостиная';
  await get('addForm').onsubmit({preventDefault(){}});
  const lounge='fix.v1|'+JSON.stringify(['en','','','Lounge']);
  ok(data[lounge]==='Гостиная' && get('onlyEdits').checked && get('results').children.length===1,'Pre-fill new custom translations before visiting a game');
  await get('save').onclick();
  const exported=JSON.parse(await backup.text());
  ok(exported.edits.length===2 && exported.rows.length===1,'JSON export preserves both manual and automatic layers');
  await get('clear').onclick();
  ok(data[pool] && data[lounge] && !data['ru.v1|en|Pool'],'Clear cache keeps both manual rules');
  const restore=async obj=>{
    get('file').files=[{size:1024,text:async()=>JSON.stringify(obj)}];await get('file').onchange();
  };
  delete data[lounge];data[pool]='Плавательный бассейн';
  await restore(exported);
  ok(data[lounge]==='Гостиная' && data[pool]==='Плавательный бассейн' && data['ru.v1|en|Pool']==='Бильярд','Import adds missing corrections without overwriting newer ones');
  await restore({format:'GameTranslate-ru-1',rows:[['en','Old key','Старый ключ']]});
  ok(data['ru.v1|en|Old key']==='Старый ключ','Legacy dictionary without edits still imports');
  await restore({format:'GameTranslate-ru-1',rows:[['en','Bad import','Ошибка']],edits:[['en','X','Y','','Unknown scene']]});
  ok(!data['ru.v1|en|Bad import'],'Invalid rule rejected before importing any rows');
  get('addTo').value='de';get('addLang').value='en';get('addSource').value='Pool';get('addValue').value='Schwimmbad';
  await get('addForm').onsubmit({preventDefault(){}});
  const de='fix.v1|'+JSON.stringify(['en>de','','','Pool']);
  ok(data[de]==='Schwimmbad' && get('pairFilter').value==='en>de' && get('results').children.length===1,'Dictionary shows only selected language pair');
  data['ru.v1|en>de|Pool']='Becken';
  await get('save').onclick();
  const mixed=JSON.parse(await backup.text());
  delete data[de];delete data['ru.v1|en>de|Pool'];
  await restore(mixed);
  ok(mixed.format==='GameTranslate-pairs-1' && data[de]==='Schwimmbad' && data[pool]==='Плавательный бассейн' &&
    data['ru.v1|en>de|Pool']==='Becken','Multilingual backup round-trips both translations and edits');
  const notified=[];
  let changed;
  chrome.storage.onChanged={addListener(fn){changed=fn;}};
  chrome.storage.session={get:async()=>({'game:43':{cfg:{lang:'en'},documentId:'abc'},prefs:{}})};
  chrome.tabs={onRemoved:{addListener(){}},sendMessage:async(...a)=>notified.push(a)};
  chrome.runtime={onMessage:{addListener(){}}};
  env.importScripts=()=>{};
  vm.runInContext(ext('worker.js'),env);
  changed({'ru.v1|en|Pool':{}},'local');
  changed({[pool]:{}},'local');
  await new Promise(r=>setImmediate(r));
  ok(notified.length===1 && notified[0][0]===43 && notified[0][1].op==='reloadEdits' &&
    notified[0][2].documentId==='abc','Only manual writes trigger live sync, targeted to active game documents');
  console.log('PASS');
};
main().catch(e=>{console.error(e);process.exitCode=1;});
