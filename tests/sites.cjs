// Network-free integration tests for permission prompts, editor and online games.
const {run,build}=require('./suite.cjs');
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=f=>fs.readFileSync(path.join(__dirname,'..','GameTranslate',f),'utf8');
const ok=(x,msg)=>{assert.ok(x,msg);console.log('OK  '+msg);};
const siteCases=String.raw`
const ok=(x,label)=>{if(!x)throw Error(label);log('OK  '+label);};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const text=document.createTextNode('Open the door.');
target.append(text);
await wait(100);
const activeCfg={lang:'en',mode:'google'};
const lookup={op:'lookup',texts:['Open the door.'],...activeCfg};
ok(!requests.length && !(await send(lookup)).ok,'Web content stays idle before activation, including cached lookup');
const status=await control({op:'set',cfg:activeCfg});
await wait(440);
ok(status.cfg && text.data==='Открой дверь.' && requests.length===1,'Selected web game translates on demand');
ok(status.game===new URL(sender.url).origin+new URL(sender.url).pathname && !status.game.includes('ticket'),
  'Web game identity excludes query and fragment');
for(const delta of [{tab:{id:123}},{documentId:'another'},{frameId:777},{url:'https://elsewhere.test/other'}]){
  const rejected=await new Promise(r=>background(lookup,{...sender,...delta},r));
  if(rejected.ok)throw Error('Rejected target accepted '+JSON.stringify(delta));
}
ok(true,'Unselected tabs, documents, frames and addresses cannot access the active session');
await memory.saveEdits([['en','Open the door.','Открыть дверь',status.game,'']]);
await control({op:'reloadEdits'});
ok(text.data==='Открыть дверь','Online page accepts a correction immediately');
listeners.get('pagehide')();await wait(30);
ok(text.data==='Open the door.' && !(await send(lookup)).ok,'Web navigation restores the text and ends the session');
`;
async function site(url,frame){
  await run(build(siteCases).replace("url:'file:///C:/Test/Game.html',frameId:0",
    'url:'+JSON.stringify(url)+',frameId:'+frame+',documentId:"doc-'+frame+'"'));
}
const wait=()=>new Promise(r=>setImmediate(r));
async function popup(){
  const data={},elements={},get=k=>elements[k]??=node();
  function node(){
    return {options:[],children:[],classList:{add(){},remove(){},toggle(){}},focus(){},select(){},
      append(...c){this.children.push(...c);},replaceChildren(...c){this.children=c;this.options=c;}};
  }
  get('lang').value='en';get('mode').value='google';
  const main='https://portal.example/play',frame='https://cdn.example/game/index.html';
  let permission=false,allowed=false,request='',cfg=null,injections=0,probes=0,autoPicked=false;
  const local={
    get:async k=>typeof k==='string'?{[k]:data[k]}:{},
    getKeys:async()=>Object.keys(data),set:async d=>Object.assign(data,d),remove:async k=>{delete data[k];}
  };
  const pageInfo={title:'Home',querySelectorAll:()=>[
    {src:frame+'?token=redacted',title:'Game',getAttribute(){},getClientRects:()=>[1]},
    {src:'https://invisible.example',hidden:true}
  ],contentType:'text/html'};
  const chrome={
    storage:{local,session:{get:async()=>({})}},
    permissions:{request:async opts=>{request=opts.origins[0];return permission=allowed;}},
    scripting:{executeScript:async op=>{
      if(op.func){
        probes++;
        const result=vm.runInNewContext('('+op.func.toString()+')()',{document:pageInfo,location:new URL(main),URL});
        const list=[{frameId:0,documentId:'main',result}];
        if(permission)list.push({frameId:4,documentId:'embedded',result:{origin:'https://cdn.example',url:frame,title:'School',children:[]}});
        return list;
      }
      assert.equal(op.target.documentIds[0],'embedded');assert.equal(op.files[0],'game.js');injections++;
      return [{documentId:'embedded',frameId:4}];
    }},
    tabs:{query:async()=>[{id:20,url:main}],sendMessage:async(id,m,t)=>{
      assert.equal(id,20);assert.equal(t.documentId,'embedded');
      if(m.op==='set')cfg=m.cfg;
      if(m.op==='phrases'){
        const rules={};
        for(const [k,v] of Object.entries(data))if(k.startsWith('fix.v1|')){
          const [,game,scene]=JSON.parse(k.slice(7));rules[scene?'scene':game?'game':'all']=v;
        }
        return {lang:'en',game:frame,items:[{scene:'School',text:'Pool',shown:rules.scene||rules.game||'Бильярд',rules}]};
      }
      if(m.op==='reloadEdits')autoPicked=true;
      return {stats:{},cfg,error:''};
    }}
  };
  const env=vm.createContext({chrome,document:{getElementById:get,createElement:node},URL,console,setInterval(){}});
  for(const file of ['shared.js','web.js','popup.js'])vm.runInContext(src(file),env);
  await wait();
  ok(probes===1 && !injections && !request && get('frame').options.length===2 &&
    !get('frame').options[1].textContent.includes('redacted'),'Popup lists the page and embedded game without injecting the translator or requesting permission');
  get('frame').value='1';get('frame').onchange();
  await get('start').onclick();
  ok(!cfg && !injections && request==='https://cdn.example/*' && get('error').textContent.includes('Нет доступа'),
    'Denying a single embedded host leaves the page untouched');
  allowed=true;
  await get('start').onclick();
  ok(injections===1 && cfg.mode==='google' && !get('edit').hidden,'Permission activates only the selected iframe document');
  await get('edit').onclick();
  get('filter').value='бильярд';get('filter').oninput();get('phrases').children[0].onclick();
  ok(get('source').textContent==='Pool' && get('scope').value==='game' && get('translation').value==='Бильярд',
    'Popup searches by mistranslation and opens exact original');
  get('scope').value='scene';get('scope').onchange();
  get('translation').value='Школьный бассейн';await get('commit').onclick();
  const key='fix.v1|'+JSON.stringify(['en',frame,'School','Pool']);
  ok(data[key]==='Школьный бассейн' && autoPicked && !get('resetEdit').hidden,'Editor writes the scoped rule and requests immediate refresh');
  await get('resetEdit').onclick();
  ok(!(key in data) && get('translation').value==='Бильярд','Reset removes the chosen override and shows previous value');
  get('back').onclick();get('back').onclick();await get('stop').onclick();
  ok(!cfg && get('edit').hidden && injections===1,'Stopping the frame does not reinject the script');
}
(async()=>{
  await site('https://games.example/play?ticket=abc#start',0);
  await site('http://games.example:5000/index.html?ticket=x',7);
  await popup();
  console.log('PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
