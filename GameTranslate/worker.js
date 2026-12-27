"use strict";
importScripts('shared.js');

const sessions = chrome.storage.session;
const slot = id => 'game:' + id;
const pausedKey = 'google:until';
const supported = cfg => cfg && Memory.validPair(cfg.lang,cfg.to===undefined?'ru':cfg.to) &&
  ['google','device','cache'].includes(cfg.mode) && !(cfg.mode === 'device' && cfg.lang === 'auto');
const sleep = n => new Promise(resolve => setTimeout(resolve, n));
const badge=cfg=>cfg?(cfg.to||'ru').toUpperCase().replace('ZH-',''):'';
async function rules(cfg,file){
  const rows=await Memory.edits(Memory.pair(cfg),file);
  return rows.map(([,text,value,game,scene])=>[cfg.lang,text,value,game,scene]);
}
function gamePage(sender){
  if(sender.id!==chrome.runtime.id || !sender.tab || !sender.url)return null;
  const u=new URL(sender.url);
  const web=u.protocol==='https:' || u.protocol==='http:';
  if(!web && (u.protocol!=='file:' || sender.frameId!==0 || !/\.html?$/i.test(u.pathname)))return null;
  // Neither authentication parameters nor URL fragments belong in a dictionary.
  const file=web ? u.origin+u.pathname : 'file://'+u.pathname;
  return {file,web,frameId:sender.frameId,documentId:sender.documentId};
}
const active = new Map();
const local = chrome.storage.local;
local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
chrome.tabs.onRemoved.addListener(id => sessions.remove(slot(id)));
// Manual edits are infrequent. Notify enabled games only, never send a page
// the corrections or browsing addresses of unrelated tabs.
chrome.storage.onChanged?.addListener((changes,area)=>{
  if(area!=='local' || !Object.keys(changes).some(k=>k.startsWith(Memory.editPrefix)))return;
  sessions.get(null).then(all=>{
    for(const [k,s] of Object.entries(all)){
      if(!k.startsWith('game:') || !s?.cfg)continue;
      const target=s.documentId ? {documentId:s.documentId} : {frameId:s.frameId??0};
      chrome.tabs.sendMessage(Number(k.slice(5)),{op:'reloadEdits'},target).catch(()=>{});
    }
  });
});

function decodeGoogle(raw, expected) {
  // Only an exact-length list can be matched by position. Never shift later
  // translations onto the wrong keys when a whole row is absent.
  if (expected===1 && typeof raw==='string') raw=[raw];
  if (!Array.isArray(raw)) throw Error('Google вернул ответ без списка переводов.');
  if (raw.length!==expected) return Array(expected).fill(null);
  return raw.map(item=>{
    // Auto-detection wraps each translation with its language code.
    const text=Array.isArray(item) ? item[0] : item;
    return Memory.valid(text) && /[^\s\u200B-\u200F\u2060]/u.test(text) ? text.trim() : null;
  });
}

let nextRequest=0;
async function google(lang, texts, to) {
  const deadline = (await sessions.get(pausedKey))[pausedKey] || 0;
  if (deadline > Date.now()) throw Error('Пауза Google. Кэш работает. Повторите через '+Math.ceil((deadline-Date.now())/1000)+' с.');
  const now=Date.now(), wait=Math.max(0,nextRequest-now);
  nextRequest=now+wait+300;
  if (wait) await sleep(wait);
  if ((await sessions.get(pausedKey))[pausedKey] > Date.now()) throw Error('Запросы к Google приостановлены.');
  const url = new URL('https://translate.googleapis.com/translate_a/t');
  url.search = new URLSearchParams({client:'gtx',sl:lang,tl:to,ie:'UTF-8',oe:'UTF-8'});
  const body = new URLSearchParams();
  for (const text of texts) body.append('q',text);
  let response;
  try {
    response = await fetch(url.href,{method:'POST', body, credentials:'omit', cache:'no-store',
      redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10500)});
  } catch {
    await sessions.set({[pausedKey]: Date.now()+10000});
    throw Error('Нет ответа Google. Кэш доступен. Проверьте сеть или выберите перевод на устройстве.');
  }
  if (!response.ok) {
    const limited = [403,429].includes(response.status);
    const retry = Math.max(limited ? 90 : 15, Number(response.headers.get('Retry-After')) || 0);
    await sessions.set({[pausedKey]:Date.now()+retry*1000});
    throw Error('Google · HTTP '+response.status+'. Пауза '+retry+' с. Сохранённые фразы доступны.');
  }
  let raw;
  try { raw = await response.json(); } catch { throw Error('Google вернул ответ без перевода.'); }
  return decodeGoogle(raw,texts.length);
}

// Deduplicate requests across game tabs. A second disk lookup covers races with completed batches.
async function online(cfg, texts) {
  const lang=Memory.pair(cfg);
  const cached = await Memory.lookup(lang,texts);
  const missing = [...new Set(texts.filter((text,i) => !cached[i] && !active.has(Memory.key(lang,text))))];
  let fresh=0;
  if (missing.length) {
    const p = google(cfg.lang,missing,cfg.to||'ru').then(async results=>{
      const rows = missing.flatMap((t,i) => results[i] ? [[lang,t,results[i]]] : []);
      await Memory.store(rows);
      fresh=rows.length;
      return results;
    }).finally(()=>{for(const t of missing) active.delete(Memory.key(lang,t));});
    missing.forEach((text,i)=>active.set(Memory.key(lang,text), {p,i}));
  }
  const translations=await Promise.all(texts.map(async (text,i)=>{
    if (cached[i]) return cached[i];
    const item = active.get(Memory.key(lang,text));
    return (await item.p)[item.i];
  }));
  return {translations, fresh};
}

async function handle(m,sender) {
  if(m.op==='probe' && sender.id===chrome.runtime.id && sender.url===chrome.runtime.getURL('cache.html')){
    const start=Date.now();
    const to=m.to??'ru';
    if(!Memory.targets.includes(to))throw Error('Выберите язык перевода.');
    const translations=to==='en' ? await google('ru',['Открой окно.','Возьми ключ.'],to) :
      await google('en',['Open the window.','Take the key.'],to);
    if (translations.includes(null)) throw Error('Google не перевёл одну или обе проверочные фразы.');
    return {translations,elapsed:Date.now()-start};
  }
  const page=gamePage(sender);
  if(!page)throw Error('Откройте HTML-игру на компьютере или на сайте.');
  const tabId=sender.tab.id, k=slot(tabId);
  const saved=(await sessions.get(k))[k];
  const sameDocument=saved && (saved.frameId??0)===page.frameId &&
    (!saved.documentId || saved.documentId===page.documentId);
  const cfg = sameDocument && saved.file===page.file ? saved.cfg : null;
  if (m.op==='resume') {
    // Reloading a local file keeps its preference. Websites require activation.
    if(page.web)return {cfg:null};
    const resume=saved?.file===page.file ? saved.cfg : null;
    if(resume)await sessions.set({[k]:{...page,cfg:resume}});
    else if(saved)await sessions.remove(k);
    await chrome.action.setBadgeText({tabId,text:badge(resume)}).catch(()=>{});
    return {cfg:resume,game:page.file,edits:resume?await rules(resume,page.file):[]};
  }
  if (m.op==='toggle') {
    if (m.cfg && !supported(m.cfg)) throw Error('Проверьте языки оригинала и перевода.');
    const edits=m.cfg?await rules(m.cfg,page.file):[];
    if (m.cfg) await sessions.set({[k]:{...page,cfg:m.cfg}});
    else if(sameDocument) await sessions.remove(k);
    else return {};
    await chrome.action.setBadgeBackgroundColor({tabId,color:'#11795c'}).catch(()=>{});
    await chrome.action.setBadgeText({tabId,text:badge(m.cfg)}).catch(()=>{});
    return {game:page.file,edits};
  }
  if (!cfg || cfg.lang!==m.lang || (cfg.to??'ru')!==(m.to??'ru') || cfg.mode!==m.mode) throw Error('Перевод выключен.');
  if(m.op==='edits')return {edits:await rules(cfg,page.file)};
  if(m.op==='editPopup'){
    await chrome.action.openPopup();
    return {};
  }
  const texts = m.texts;
  if (!Array.isArray(texts) || !texts.length || texts.length>160 || !texts.every(t=>Memory.valid(t) && t.length<=3200)) throw Error('Некорректная партия текста.');
  if (m.op==='lookup') return {translations:await Memory.lookup(Memory.pair(cfg),texts)};
  if (m.op==='online' && cfg.mode==='google' && texts.length<=32 && texts.join('').length<=3200) return online(cfg,texts);
  if (m.op==='device' && cfg.mode==='device' && Array.isArray(m.values) && m.values.length===texts.length) {
    await Memory.store(texts.map((t,i)=>[Memory.pair(cfg),t,m.values[i]]));
    return {};
  }
  throw Error('Эта операция недоступна.');
}
chrome.runtime.onMessage.addListener((message,sender,send)=>{
  handle(message,sender).then(result=>send({ok:true,...result})).catch(e=>send({ok:false,error:e.message}));
  return true;
});
