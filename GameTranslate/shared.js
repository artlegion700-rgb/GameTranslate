"use strict";
// Only the extension's own pages and worker have access to the dictionary.
const Memory = (() => {
  const targets = ['ru','en','de','fr','es','it','pt','ja','ko','zh-CN','zh-TW','pl','tr','uk',
    'nl','sv','fi','da','no','cs','sk','hu','ro','bg','el','kk','vi','id','th','hi','ar','fa'];
  const sources = ['auto', ...targets];
  const validPair = (lang,to) => sources.includes(lang) && targets.includes(to) && lang!==to;
  // Preserve all v1 keys for Russian. Other pairs use a single canonical source>target field.
  const pair = ({lang,to='ru'}) => to==='ru' ? lang : lang+'>'+to;
  function split(id){
    const [lang,to='ru']=id.split('>');
    return {lang,to};
  }
  function validId(id){
    if(typeof id!=='string' || id.length>20)return false;
    const cfg=split(id);
    return validPair(cfg.lang,cfg.to) && pair(cfg)===id;
  }
  const formatPair=id=>{
    const {lang,to}=split(id);
    return lang+' → '+to;
  };
  function languages(select,source,defaultCode){
    const names=new Intl.DisplayNames(['ru'],{type:'language'});
    for(const code of source?sources:targets){
      const o=document.createElement('option');
      o.value=code;
      const label=code==='auto'?'Определить':code==='zh-CN'?'Китайский (упр.)':
        code==='zh-TW'?'Китайский (трад.)':names.of(code);
      o.textContent=label[0].toUpperCase()+label.slice(1);
      select.append(o);
    }
    select.value=defaultCode;
  }
  const prefix = 'ru.v1|';
  const key = (lang, text) => prefix + lang + '|' + text;
  const valid = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 16000;
  const validRow = row => Array.isArray(row) && row.length === 3 && validId(row[0]) &&
    valid(row[1]) && row[1].length <= 3200 && valid(row[2]);
  const area = chrome.storage.local;
  async function lookup(lang, texts) {
    const keys = texts.map(text => key(lang,text));
    const data = await area.get(keys);
    return keys.map(k => Object.hasOwn(data,k) && valid(data[k]) ? data[k] : null);
  }
  async function store(rows) {
    if (!rows.length) return;
    if (!rows.every(validRow)) throw new Error('В словаре есть некорректная запись.');
    await area.set(Object.fromEntries(rows.map(([l,t,r]) => [key(l,t),r])));
  }
  async function keys() {
    return (await area.getKeys()).filter(k => k.startsWith(prefix));
  }
  // Keep user choices independent of cache writes, even for an in-flight batch.
  // Row: [pair, source, translation, game (empty = all), passage].
  const editPrefix='fix.v1|';
  const editKey=([lang,text,,game,scene])=>editPrefix+JSON.stringify([lang,game,scene,text]);
  const validEdit=row=>Array.isArray(row) && row.length===5 && validRow(row.slice(0,3)) &&
    typeof row[3]==='string' && row[3].length<=8192 && typeof row[4]==='string' &&
    row[4].length<=512 && (!row[4] || !!row[3]);
  async function saveEdits(rows){
    if(!rows.every(validEdit))throw Error('Проверьте оригинал и перевод.');
    if(rows.length)await area.set(Object.fromEntries(rows.map(row=>[editKey(row),row[2]])));
  }
  async function edits(lang,game){
    const starts=lang?[game,''].map(g=>editPrefix+JSON.stringify([lang,g]).slice(0,-1)+','):[];
    const ids=(await area.getKeys()).filter(k=>{
      if(!k.startsWith(editPrefix))return false;
      if(!lang)return true;
      return starts.some(prefix=>k.startsWith(prefix));
    });
    const out=[];
    for(let i=0;i<ids.length;i+=400){
      for(const [k,v] of Object.entries(await area.get(ids.slice(i,i+400)))){
        try {
          const [l,g,s,t]=JSON.parse(k.slice(editPrefix.length));
          const row=[l,t,v,g,s];
          if(validEdit(row))out.push(row);
        }catch{/* Ignore unknown records. */}
      }
    }
    return out;
  }
  async function dump() {
    const all = await keys(), rows = [];
    for (let i=0; i<all.length; i+=500) {
      const entries = await area.get(all.slice(i,i+500));
      for (const [k,v] of Object.entries(entries)) {
        const pos = k.indexOf('|',prefix.length);
        const row = [k.slice(prefix.length,pos),k.slice(pos+1),v];
        if (validRow(row)) rows.push(row);
      }
    }
    const fixes=await edits();
    const mixed=rows.some(r=>r[0].includes('>')) || fixes.some(r=>r[0].includes('>'));
    return {format:mixed?'GameTranslate-pairs-1':'GameTranslate-ru-1', rows, edits:fixes};
  }
  return {sources,targets,validPair,pair,split,formatPair,languages,prefix,key,valid,validRow,lookup,store,keys,dump,
    editPrefix,editKey,validEdit,saveEdits,edits};
})();
