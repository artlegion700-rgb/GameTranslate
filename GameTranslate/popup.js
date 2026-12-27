'use strict';
const $=id=>document.getElementById(id);
let tabId, busy=false, ready=false, enabled=false, lastCfg=null;
let onlinePage=false, frames=[], target={frameId:0}, editing=false;
const number=n=>Number(n||0).toLocaleString('ru-RU');
Memory.languages($('lang'),true,'en');
Memory.languages($('to'),false,'ru');
const config=()=>({lang:$('lang').value,to:$('to').value,mode:$('mode').value});
const sameConfig=cfg=>lastCfg && lastCfg.mode===cfg.mode && Memory.pair(lastCfg)===Memory.pair(cfg);
function showConfig(cfg){
  $('lang').value=cfg.lang;
  $('to').value=cfg.to||'ru';
  $('mode').value=cfg.mode;
}
const send=m=>chrome.tabs.sendMessage(tabId,m,target);
function explain(){
  const cfg=config();
  const badPair=!Memory.validPair(cfg.lang,cfg.to);
  const invalid=badPair || (cfg.mode==='device' && cfg.lang==='auto');
  $('swap').disabled=busy || cfg.lang==='auto';
  for(const id of ['lang','to','mode'])$(id).disabled=busy;
  const dirty=lastCfg && !sameConfig(cfg);
  $('note').textContent=badPair?'Выберите разные языки игры и перевода.':invalid?'Выберите точный язык для перевода на устройстве.':
    cfg.mode==='google'?'Только новые фразы отправляются Google. Сохранённые берутся с компьютера.':
    cfg.mode==='device'?'Браузер может загрузить языковой пакет. При первом запуске нажмите Shift в игре.':
    'Без сети. Незнакомые фразы останутся на языке оригинала.';
  $('start').disabled=!ready||busy||invalid;
  $('start').textContent=enabled?(dirty?'Применить':'Повторить поиск'):'Включить перевод';
  $('stop').hidden=!enabled;$('stop').disabled=busy;
  $('edit').hidden=!enabled;$('edit').disabled=busy||!!dirty;
  $('frame').disabled=busy||enabled;
}
function message(id,text){$(id).hidden=!text;$(id).textContent=text||'';}
function render(s,first=false){
  if(!s?.stats)throw Error('Не получен ответ от страницы.');
  ready=true;enabled=!!s.cfg;lastCfg=s.cfg;
  $('state').textContent=enabled?'Включён':'Выключен';
  $('state').classList.toggle('on',enabled);
  if(first && enabled)showConfig(s.cfg);
  for(const name of ['hits','fresh','waiting']) $(name).textContent=number(s.stats[name]);
  message('error',s.error||'');
  explain();
}
function targetNote(){
  const choice=frames[Number($('frame').value)];
  $('frameNote').textContent=choice?.locked?'Для встроенной игры браузер запросит доступ к '+choice.origin+'.':
    choice?.frameId===0?'Переводится текст всей страницы в этой вкладке.':'Переводится только выбранное окно игры.';
}
async function website(tab){
  onlinePage=true;
  $('file').textContent=new URL(tab.url).host;
  frames=await WebGame.scan(tabId);
  const k='game:'+tabId;
  const saved=(await chrome.storage.session.get(k))[k];
  const index=frames.findIndex(f=>!f.locked && f.documentId && f.documentId===saved?.documentId);
  $('frameBox').hidden=false;
  $('frame').replaceChildren(...frames.map((f,i)=>{
    const option=document.createElement('option');
    option.value=String(i);option.textContent=WebGame.title(f);
    return option;
  }));
  $('frame').value=String(Math.max(0,index));
  $('frame').onchange=targetNote;targetNote();
  if(index>=0){
    target={documentId:frames[index].documentId};
    try{return await send({op:'status'});}catch{}
  }
  return {cfg:null,stats:{}};
}
function problem(text){
  ready=false;$('state').textContent='Выключен';$('state').classList.remove('on');
  message('hint',text);explain();
}
async function size(){
  const k=await chrome.storage.local.getKeys();
  $('size').textContent='Записей · '+number(k.filter(x=>x.startsWith(Memory.prefix)).length);
}
async function init(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  tabId=tab?.id;
  const {prefs}=await chrome.storage.local.get('prefs');
  if(prefs)showConfig(prefs);
  explain();size().catch(()=>{});
  let state;
  if(/^https?:\/\//i.test(tab?.url||'')){
    try{state=await website(tab);}
    catch{problem('Не удалось получить доступ к игре. Откройте обычную страницу игры и нажмите значок расширения.');return;}
  }else if(/^file:\/\/\/.*\.html?$/i.test((tab?.url||'').split(/[?#]/)[0])){
    if(!await chrome.extension.isAllowedFileSchemeAccess()){
      problem('Разрешите в настройках расширения открывать локальные файлы и обновите игру.');return;
    }
    const file=new URL(tab.url).pathname.split('/').pop();
    try{$('file').textContent=decodeURIComponent(file);}catch{$('file').textContent=file;}
    state=await send({op:'status'});
  }else{
    problem('Откройте HTML-игру с компьютера или на сайте HTTP/HTTPS.');return;
  }
  render(state,true);
  if(state.picked && state.cfg)await openEditor();
  let lastFresh=-1;
  setInterval(async()=>{
    if(busy || !ready || editing || (onlinePage && !enabled))return;
    try{const s=await send({op:'status'});if(!busy)render(s);
      if(s.stats.fresh!==lastFresh){lastFresh=s.stats.fresh;await size();}
    }catch{problem('Сохраните игру и обновите вкладку, затем откройте расширение снова.');}
  },800);
}
async function change(stop=false){
  busy=true;explain();
  try{
    const cfg=config();
    if(onlinePage && !stop && !enabled){
      const i=Number($('frame').value);
      const selected=await WebGame.activate(tabId,frames[i]);
      frames[i]=selected;
      $('frame').options[i].textContent=WebGame.title(selected);targetNote();
      target={documentId:selected.documentId};
    }
    const same=!stop && sameConfig(cfg);
    const result=await send(same?{op:'refresh'}:{op:'set',cfg:stop?null:cfg});
    if(!stop && result?.cfg) await chrome.storage.local.set({prefs:cfg});
    render(result);await size();
  }catch(e){message('error',e.message);}
  finally{busy=false;explain();}
}
let screen, selected=null, saving=false;
const bestScope=item=>item.rules.scene?'scene':item.rules.game?'game':item.rules.all?'all':'';
function editNote(text='',bad=false){
  $('editMessage').textContent=text;
  $('editMessage').classList.toggle('bad',bad);
}
function listPhrases(){
  const q=$('filter').value.trim().toLowerCase();
  const matches=screen.items.filter(x=>!q || [x.text,x.shown,x.scene].some(v=>v.toLowerCase().includes(q)));
  const results=matches.slice(0,100).map(item=>{
    const b=document.createElement('button'),small=document.createElement('small');
    b.className=bestScope(item)?'phrase fixed':'phrase';
    b.textContent=item.shown;
    small.textContent=item.text+(item.scene?' · '+item.scene:'');
    b.append(small);
    b.onclick=()=>selectPhrase(item);
    return b;
  });
  $('phrases').replaceChildren(...results);
  $('matches').textContent=matches.length>100?'Первые 100 из '+matches.length+'. Уточните поиск.':
    matches.length?'Нажмите на фразу, чтобы изменить её.':'Подходящих фраз на экране нет.';
}
function scopeHint(){
  const where=$('scope').value, rules=selected.rules;
  const higher=where!=='scene' && rules.scene ? 'Для этой сцены есть отдельная правка.' :
    where==='all' && rules.game ? 'В этой игре действует отдельная правка.' : '';
  $('priority').textContent=higher || (where==='scene'?'Только в выбранной сцене этой игры.':
    where==='game'?'Для этой фразы в текущей игре.':'Для этой фразы во всех играх на выбранном языке.');
  $('resetEdit').hidden=!rules[where];
}
function selectPhrase(item){
  selected=item;editNote();
  $('listPanel').hidden=true;$('formPanel').hidden=false;
  $('source').textContent=item.text;
  $('translation').value=item.shown;
  $('sceneOption').hidden=!item.scene;$('sceneOption').disabled=!item.scene;
  $('sceneOption').textContent='Только здесь · '+item.scene;
  $('scope').value=item.rules.scene?'scene':'game';
  scopeHint();$('translation').focus();$('translation').select();
}
async function openEditor(){
  try{
    screen=await send({op:'phrases'});
    if(!screen?.game || !screen.lang)throw Error('Сначала включите перевод.');
    editing=true;selected=null;editNote();
    $('editPair').textContent=Memory.formatPair(Memory.pair(screen));
    $('main').hidden=true;$('editor').hidden=false;
    $('listPanel').hidden=false;$('formPanel').hidden=true;
    $('filter').value='';listPhrases();
    const picked=screen.items.find(x=>screen.picked?.text===x.text && screen.picked?.scene===x.scene);
    if(picked)selectPhrase(picked);else $('filter').focus();
  }catch(e){message('error',e.message);}
}
async function savePhrase(remove){
  if(saving || !selected)return;
  const where=$('scope').value, value=$('translation').value.trim();
  if(!remove && !Memory.valid(value)){editNote('Введите перевод.',true);return;}
  const row=[Memory.pair(screen),selected.text,value,where==='all'?'':screen.game,where==='scene'?selected.scene:''];
  saving=true;$('commit').disabled=$('resetEdit').disabled=$('back').disabled=true;
  let written=false;
  try{
    if(remove)await chrome.storage.local.remove(Memory.editKey(row));
    else await Memory.saveEdits([row]);
    written=true;
    await send({op:'reloadEdits'});
    const next=await send({op:'phrases'});
    if(!next?.game)throw Error();
    screen=next;
    const item=screen.items.find(x=>x.text===selected.text && x.scene===selected.scene);
    if(item){
      selected=item;scopeHint();
      $('translation').value=item.shown;
    }else{
      selected=null;$('listPanel').hidden=false;$('formPanel').hidden=true;listPhrases();
    }
    editNote(remove?'Правка снята.':'Сохранено на этом компьютере.');
  }catch(e){
    editNote(written?'Запись изменена. Откройте игру снова для обновления.':e.message,true);
  }finally{saving=false;$('commit').disabled=$('resetEdit').disabled=$('back').disabled=false;}
}
$('edit').onclick=openEditor;
$('filter').oninput=listPhrases;
$('back').onclick=()=>{
  if(saving)return;
  editNote();
  if(selected){
    selected=null;$('listPanel').hidden=false;$('formPanel').hidden=true;listPhrases();
  }else{
    editing=false;$('main').hidden=false;$('editor').hidden=true;
  }
};
$('scope').onchange=scopeHint;
$('commit').onclick=()=>savePhrase(false);
$('resetEdit').onclick=()=>savePhrase(true);
$('translation').onkeydown=e=>{
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing){e.preventDefault();savePhrase(false);}
};
$('start').onclick=()=>change();
$('stop').onclick=()=>change(true);
$('lang').onchange=$('to').onchange=$('mode').onchange=explain;
$('swap').onclick=()=>{
  const {lang,to}=config();
  if(lang==='auto')return;
  $('lang').value=to;$('to').value=lang;explain();
};
$('dict').onclick=()=>chrome.runtime.openOptionsPage();
init().catch(()=>problem('Сохраните игру и обновите вкладку после установки расширения.'));
