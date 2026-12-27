'use strict';
const $=id=>document.getElementById(id);
let rows=[],timer;
function notice(t,bad=false){$('notice').textContent=t;$('notice').classList.toggle('bad',bad);}
function wrap(fn){return async event=>{try{await fn(event);}catch(e){notice(e.message,true);}};}
async function load(){
  const data=await Memory.dump();
  rows=[...data.edits,...data.rows];
  const filter=$('pairFilter'), was=filter.value;
  const ids=[...new Set(rows.map(r=>r[0]))].sort();
  const options=document.createDocumentFragment();
  for(const id of ['',...ids]){
    const option=document.createElement('option');
    option.value=id;
    option.textContent=id?Memory.formatPair(id):'Все языки';
    options.append(option);
  }
  filter.replaceChildren(options);
  filter.value=ids.includes(was)?was:'';
  $('count').textContent='Кэш · '+data.rows.length.toLocaleString('ru-RU')+'  /  Правки · '+data.edits.length.toLocaleString('ru-RU');
  draw();
}
function scopeName(row){
  if(row.length===3)return 'Кэш · правка создаст общее правило';
  const game=row[3];
  if(!game)return 'Моя правка · все игры';
  let name=game;
  try{name=decodeURIComponent(game.startsWith('file:')?game.split('/').pop():game);}catch{}
  return 'Моя правка · '+name+(row[4]?' · '+row[4]:'');
}
function draw(){
  const q=$('search').value.trim().toLowerCase();
  const pairId=$('pairFilter').value;
  const shown=rows.filter(row=>(!pairId || pairId===row[0]) && (!$('onlyEdits').checked || row.length===5) &&
    (!q || row.some(value=>value.toLowerCase().includes(q))));
  $('caption').textContent=shown.length?'Показано '+Math.min(60,shown.length)+' из '+shown.length+' · оригинал и перевод':
    rows.length?'Совпадений нет.':'Здесь появятся фразы из игры.';
  const block=document.createDocumentFragment();
  for(const row of shown.slice(0,60)){
    const [lang,s,v]=row;
    const el=document.createElement('div'), label=document.createElement('div'), input=document.createElement('input'), remove=document.createElement('button');
    const manual=row.length===5;
    el.className=manual?'row manual':'row';label.textContent='['+Memory.formatPair(lang)+'] '+s;
    const hint=document.createElement('small');hint.textContent=scopeName(row);label.append(hint);
    input.value=v;input.maxLength=16000;input.setAttribute('aria-label','Перевод '+s.slice(0,50));
    input.onkeydown=wrap(async e=>{
      if(e.key==='Escape'){input.value=row[2];return;}
      if(e.key!=='Enter' || e.isComposing)return;
      const change=input.value.trim();
      if(!change)throw Error('Пустой перевод. Для удаления нажмите ×.');
      const edited=[lang,s,change,row[3]||'',row[4]||''];
      if(!manual && rows.some(r=>r.length===5 && Memory.editKey(r)===Memory.editKey(edited)) &&
        !confirm('Заменить существующую общую правку?'))return;
      await Memory.saveEdits([edited]);
      await load();notice('Перевод сохранён. Открытые игры обновятся автоматически.');
    });
    remove.textContent='×';remove.title=manual?'Снять правку':'Удалить из кэша';
    remove.onclick=wrap(async ()=>{
      if(!confirm((manual?'Снять правку':'Удалить из кэша')+' «'+s.slice(0,90)+'»?'))return;
      await chrome.storage.local.remove(manual?Memory.editKey(row):Memory.key(lang,s));await load();notice('Запись удалена.');
    });
    el.append(label,input,remove);block.append(el);
  }
  $('results').replaceChildren(block);
}
$('search').oninput=()=>{clearTimeout(timer);timer=setTimeout(draw,120);};
$('onlyEdits').onchange=draw;
$('pairFilter').onchange=draw;
Memory.languages($('addLang'),true,'en');
Memory.languages($('addTo'),false,'ru');
Memory.languages($('probeTo'),false,'ru');
chrome.storage.local.get('prefs').then(({prefs})=>{
  if(prefs?.lang)$('addLang').value=prefs.lang;
  if(prefs?.to)$('addTo').value=$('probeTo').value=prefs.to;
});
$('addForm').onsubmit=wrap(async e=>{
  e.preventDefault();
  const lang=$('addLang').value,to=$('addTo').value;
  if(!Memory.validPair(lang,to))throw Error('Выберите разные языки.');
  const row=[Memory.pair({lang,to}),$('addSource').value.trim(),$('addValue').value.trim(),'',''];
  if(!Memory.validEdit(row))throw Error('Введите фразу и перевод.');
  if(rows.some(r=>r.length===5 && Memory.editKey(r)===Memory.editKey(row)) &&
    !confirm('Заменить существующую общую правку?'))return;
  await Memory.saveEdits([row]);
  $('search').value=row[1];$('onlyEdits').checked=true;
  $('addSource').value='';$('addValue').value='';
  await load();$('pairFilter').value=row[0];draw();notice('Правка сохранена для всех игр.');
});
$('probe').onclick=async()=>{
  const out=$('probeResult');
  out.hidden=false;out.textContent='Ждём ответ…';$('probe').disabled=true;
  try{
    const result=await chrome.runtime.sendMessage({op:'probe',to:$('probeTo').value});
    if(!result?.ok)throw Error(result?.error||'Нет ответа.');
    out.textContent=result.translations.join('  /  ')+'  ·  '+result.elapsed+' мс';
  }catch(e){out.textContent=e.message;}
  finally{$('probe').disabled=false;}
};
$('save').onclick=wrap(async()=>{
  const data=await Memory.dump();
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='GameTranslate-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
  notice('Экспортировано переводов — '+data.rows.length+', правок — '+data.edits.length+'.');
});
$('clear').onclick=wrap(async()=>{
  if(!confirm('Очистить кэш для всех языков? Отдельные ручные правки сохранятся. Изменения старых версий могут находиться в кэше.'))return;
  const keys=await Memory.keys();
  if(keys.length)await chrome.storage.local.remove(keys);
  await load();notice('Кэш очищен.');
});
$('open').onclick=()=>$('file').click();
$('file').onchange=wrap(async()=>{
  const file=$('file').files[0];$('file').value='';if(!file)return;
  if(file.size>100*1024*1024)throw Error('Размер файла превышает 100 МБ.');
  const data=JSON.parse(await file.text());
  if(!['GameTranslate-ru-1','GameTranslate-pairs-1'].includes(data?.format) ||
    !Array.isArray(data.rows) || !data.rows.every(Memory.validRow))throw Error('Ожидается резервная копия GameTranslate.');
  if(data.edits!==undefined && (!Array.isArray(data.edits) || !data.edits.every(Memory.validEdit)))throw Error('Неверный формат правок.');
  if(data.format==='GameTranslate-ru-1' && (data.rows.some(r=>r[0].includes('>')) ||
    data.edits?.some(r=>r[0].includes('>'))))throw Error('Старый формат предназначен для переводов на русский.');
  const known=new Set(await chrome.storage.local.getKeys());
  const additions=data.rows.filter(([l,t])=>{const k=Memory.key(l,t);if(known.has(k))return false;known.add(k);return true;});
  const edits=(data.edits||[]).filter(row=>{const k=Memory.editKey(row);if(known.has(k))return false;known.add(k);return true;});
  if(!confirm('Добавить переводов — '+additions.length+', правок — '+edits.length+'? Существующие записи сохранятся.'))return;
  for(let i=0;i<additions.length;i+=400)await Memory.store(additions.slice(i,i+400));
  for(let i=0;i<edits.length;i+=400)await Memory.saveEdits(edits.slice(i,i+400));
  await load();notice('Добавлено переводов — '+additions.length+', правок — '+edits.length+'.');
});
load().catch(e=>notice(e.message,true));
