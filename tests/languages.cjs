// Exercise the real popup-to-worker language contract with simulated providers.
const {run,build}=require('./suite.cjs');
const cases=String.raw`
const ok=(x,label)=>{if(!x)throw Error(label);log('OK  '+label);};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<200;i++){if(fn())return;await wait(15);}throw Error('timeout '+fn);}
const use=(lang,to,mode='cache')=>control({op:'set',cfg:{lang,to,mode}});
const scene=document.createElement('section');
scene.setAttribute('data-scene','school');
const text=document.createTextNode('Pool');
scene.append(text);target.append(scene);
await wait(40);
const seen=new Set();
for(const lang of memory.sources)for(const to of memory.targets){
  if(lang===to)continue;
  const pair=memory.pair({lang,to});
  if(seen.has(pair)||!memory.validRow([pair,'A','B']))throw Error('bad pair '+pair);
  seen.add(pair);
}
ok(seen.size===1024 && !memory.validRow(['en>ru','a','b']) && !memory.validRow(['en>en','a','b']),'All 1024 distinct dictionary directions, including detection, have unique keys');
await memory.store([['en','Pool','Бильярд'],['en>de','Pool','Becken']]);
await memory.saveEdits([['en','Pool','Бассейн',sender.url,'school'],['en>de','Pool','Schwimmbad',sender.url,'school']]);
await use('en','ru');await until(()=>text.data==='Бассейн');
await use('en','de');await until(()=>text.data==='Schwimmbad');
ok((await control({op:'phrases'})).to==='de' && !requests.length,'Scene rules switch between Russian and German with no network traffic');
const stale=await send({op:'lookup',lang:'en',to:'ru',mode:'cache',texts:['Pool']});
ok(!stale.ok,'Worker rejects mismatched target from previous session');
await use('en','es');await wait(120);
ok(text.data==='Pool' && !requests.length,'Unknown pair keeps original in cache-only mode');
words.Pool='Piscina';
await use('en','es','google');await until(()=>text.data==='Piscina');
ok(lastURL.searchParams.get('sl')==='en' && lastURL.searchParams.get('tl')==='es','Google request uses both selected languages');
await use('en','ru');await until(()=>text.data==='Бассейн');
await use('en','es');await until(()=>text.data==='Piscina');
ok(requests.length===1,'Switching back reuses the correct translation');
let device;
Translator.create=async cfg=>{device=cfg;return {translate:async t=>t==='Золото'?'Gold':t,destroy(){}};};
await control({op:'set',cfg:null});text.data='Золото: 18';
await use('ru','en','device');await until(()=>text.data==='Gold: 18');
ok(device.sourceLanguage==='ru' && device.targetLanguage==='en' && requests.length===1,'Cyrillic and counters work in device mode');
await control({op:'set',cfg:null});
text.data='Old scene';
words['Old scene']='Ancienne scène';
await use('en','fr','google');await until(()=>requests.length===2);
await use('en','de','google');
words['Old scene']='Alte Szene';
await until(()=>requests.length===3);
await until(()=>text.data==='Alte Szene');
ok((await memory.lookup('en>fr',['Old scene']))[0]==='Ancienne scène','Delayed response stays in its own language cache');
await control({op:'set',cfg:null});text.data='Привет';
words['Привет']='Hello';
await use('auto','en','google');await until(()=>text.data==='Hello');
ok(lastURL.searchParams.get('sl')==='auto' && lastURL.searchParams.get('tl')==='en','Autodetection accepts Cyrillic source');
for(const [lang,to] of [['de','de'],['en','auto'],['ru','invalid']]){
  const res=await send({op:'toggle',cfg:{lang,to,mode:'google'}});
  if(res.ok)throw Error('Unexpected pair accepted');
}
ok(true,'Invalid directions rejected');
log('PASS');
`;
run(build(cases)).catch(e=>{console.error(e);process.exitCode=1;});
