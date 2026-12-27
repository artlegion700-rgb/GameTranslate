// Standalone interface and demo checks, including permission and domain guards.
const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path'),fs=require('node:fs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const ext=f=>read('GameTranslate/'+f);
const info=JSON.parse(ext('manifest.json'));
assert.equal(info.manifest_version,3);
assert.deepEqual(info.host_permissions,['https://translate.googleapis.com/*']);
assert.deepEqual(info.content_scripts[0].matches,['file:///*']);
for(const icon of Object.values(info.icons))assert.ok(ext(icon).length>90);
for(const page of ['popup','cache']){
  const html=ext(page+'.html');
  for(const [,id] of ext(page+'.js').matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes('id="'+id+'"'),'missing '+id);
  for(const [,file] of html.matchAll(/(?:src|href)="([^"]+)"/g))assert.ok(ext(file).length);
}
const tick=()=>new Promise(r=>setImmediate(r));
async function popup(allowed,url){
  const page={},get=id=>page[id]??={options:[],append(o){this.options.push(o);},classList:{add(){},remove(){},toggle(){}}};
  get('mode').value='google';get('lang').value='en';
  let cfg=null, calls=0;
  const chrome={storage:{local:{get:async()=>({}),set:async()=>{},getKeys:async()=>[]}},
    tabs:{query:async()=>[{id:1,url}],sendMessage:async(id,m)=>{
      calls++;if(m.op==='set')cfg=m.cfg;
      return {cfg,stats:{hits:8,fresh:3,waiting:1},error:''};
    }},extension:{isAllowedFileSchemeAccess:async()=>allowed}};
  vm.runInNewContext(ext('shared.js')+'\n'+ext('popup.js'),{chrome,document:{getElementById:get,createElement:()=>({})},setInterval:()=>1,URL,console});
  await tick();
  if(!allowed || !/^file:\/\/\/.*\.html?(?:[?#]|$)/i.test(url)){
    assert.equal(get('start').disabled,true);assert.equal(calls,0);assert.ok(get('hint').textContent);return;
  }
  assert.equal(get('file').textContent,'Game 01.html');assert.equal(get('start').disabled,false);
  await get('start').onclick();assert.equal(cfg.mode,'google');assert.equal(get('stop').hidden,false);
  assert.equal(cfg.to,'ru');assert.equal(get('to').options.length,32);
  assert.equal(get('lang').options.length,33);
  get('to').value='en';get('to').onchange();assert.equal(get('start').disabled,true);
  get('to').value='fr';get('to').onchange();assert.equal(get('start').textContent,'Применить');
  await get('start').onclick();assert.equal(cfg.to,'fr');
  get('swap').onclick();await get('start').onclick();assert.equal(cfg.lang,'fr');assert.equal(cfg.to,'en');
  get('to').value='ru';
  get('mode').value='device';get('lang').value='auto';get('mode').onchange();assert.equal(get('start').disabled,true);
  get('mode').value='cache';get('lang').value='en';get('lang').onchange();
  await get('start').onclick();assert.equal(cfg.mode,'cache');
  await get('stop').onclick();assert.equal(cfg,null);assert.equal(get('stop').hidden,true);
}
(async()=>{
  await popup(false,'file:///C:/Test/Game%2001.html');await popup(true,'chrome://extensions');
  await popup(true,'file:///C:/Test/Game.txt');
  await popup(true,'file:///C:/Test/Game%2001.html#start');
  console.log('OK  Manifest, UI elements, source files, permissions, modes, start and stop');
  const html=read('Demo.html'),code=html.match(/<script>([\s\S]+?)<\/script>/)[1];
  const dict=new Map(JSON.parse(read('Demo-ru.json')).rows.map(r=>[r[1],r[2]]));
  const german=JSON.parse(read('Demo-de.json'));
  assert.ok(german.rows.every(r=>r[0]==='en>de' && r[2]));
  assert.deepEqual(german.rows.map(r=>r[1]),[...dict.keys()]);
  assert.ok(dict.has(html.match(/id="hint">([^<]+)/)[1]));
  assert.ok(dict.has(html.match(/id="restart" title="([^"]+)"/)[1]));
  console.log('OK  Demo CSS tooltip and native title included in the offline dictionary');
  const objects={},get=id=>objects[id]??={firstChild:{data:''},replaceChildren(...args){this.nodes=args;}};
  const document={getElementById:get,createElement:()=>({nodes:[],append(a){this.nodes.push(a)}})};
  const env=vm.createContext({document});
  vm.runInContext(code,env);
  for(const i of [0,1,2,3]){
    vm.runInContext('show('+i+')',env);
    const [title,body,nav]=get('scene').nodes;
    for(const n of [title,body,...nav.nodes]){
      assert.ok(dict.has(n.textContent),n.textContent);
      n.textContent=dict.get(n.textContent);
    }
    const before=get('turn').firstChild.data;
    nav.nodes[0].onclick();
    assert.notEqual(get('turn').firstChild.data,before);
  }
  get('restart').onclick();assert.equal(get('turn').firstChild.data,'Turn: 1');
  console.log('OK  All demo scenes and translated choices, restart and counters. PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
