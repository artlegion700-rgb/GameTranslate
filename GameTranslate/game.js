(() => {
  'use strict';
  const web=/^https?:\/\//i.test(location.href);
  if ((!web && !/^file:\/\/\/.*\.html?$/i.test(location.href.split(/[?#]/)[0])) || document.contentType!=='text/html') return;
  // Programmatic injection on a website may happen on each popup opening.
  if(globalThis.__gameTranslateRunning)return;
  globalThis.__gameTranslateRunning=true;
  const skip = 'script,style,noscript,template,code,pre[data-code],kbd,samp,textarea,input,datalist,svg,math,canvas,iframe,object,video,audio,tw-storydata,tw-passagedata,tw-story[hidden],#store-area,[translate=no],.notranslate,[hidden],[aria-hidden=true],[contenteditable]:not([contenteditable=false]),[role=textbox]';
  const choices='option,optgroup';
  const skipText=skip+','+choices;
  // SugarCube games can reveal an existing <mouse><span> using only :hover.
  // Some sites have a separate bubble linked to the trigger by aria-describedby.
  const tipBox='mouse,[role="tooltip"],[class*="tooltip" i],[class*="tool-tip" i],.hint';
  const tipTrigger=tipBox+',[aria-describedby],[tooltip],[data-tooltip],[data-tip]';
  const ask = async m => {
    const response = await chrome.runtime.sendMessage(m);
    if (!response?.ok) throw Error(response?.error || 'Нет связи с расширением.');
    return response;
  };
  let current=null, seq=0, revision=0;
  let lastError='';
  const zero=()=>({hits:0,fresh:0,waiting:0,missing:0});
  function state(){
    const stats=current?.stats||zero();
    const notice=current?.cfg.mode==='google' && stats.missing
      ? 'Остались без перевода — '+stats.missing+'. Для новых попыток нажмите «Повторить поиск».' : '';
    return {cfg:current?.cfg||null,game:current?.game||'',picked:!!current?.picked,
      stats,error:current?.error||lastError||notice};
  }

  // The game searches for the literal English key description when renumbering.
  // It can be a whole Text node or share one with the link caption.
  const shortcut=/^\((?:(Shift|Ctrl|Alt|шифт|контрол|ктрл|альт)\s*\+\s*)?(\d{1,3})\)[^\S\r\n]*/iu;
  const keyNames={shift:'Shift',ctrl:'Ctrl',alt:'Alt','шифт':'Shift','контрол':'Ctrl','ктрл':'Ctrl','альт':'Alt'};
  function modifierHint(text){
    const m=text.match(shortcut);
    if(!m?.[1])return null;
    return {key:'('+keyNames[m[1].toLowerCase()]+' + '+m[2]+')',rest:text.slice(m[0].length),prefix:m[0]};
  }

  // Counters retain their exact digits and separators. Prose with numbers stays whole.
  function fragments(raw,lang,to='ru') {
    const out=[];
    const keep=s=>{if(s)out.push({s});};
    function phrase(s) {
      if (!s) return;
      const lead=s.match(/^\s*/)[0], rest=s.slice(lead.length);
      keep(lead);
      if (!rest) return;
      const hotkey=rest.match(shortcut)?.[0] || '';
      keep(hotkey);
      const label=rest.slice(hotkey.length);
      const trimmed=label.trimEnd().replace(/\s+\(\d+:\d{2}\)$/,'');
      if (/^[+−-]?\d+(?:[.,]\d+)?\s*°\s*[CF]$/i.test(trimmed)) { keep(label);return; }
      // Keep Russian UI text untouched on the default route, but accept Cyrillic sources.
      const sourceLetters=to==='ru' && !['auto','uk','bg','kk'].includes(lang)
        ? /(?=\p{L})\P{Script=Cyrillic}/u : /\p{L}/u;
      if (sourceLetters.test(trimmed) && !/^(?:https?:\/\/|file:|data:|www\.|\S+@\S+\.\S+$)/i.test(trimmed)) {
        const match=trimmed.match(/^([^\d\n]{1,60}?)(\s*[:：]?\s*[-+−]?\d[\d\s.,/%×:+−-]*)$/u);
        const t=(match?match[1]:trimmed).trimEnd();
        if(t && sourceLetters.test(t)) out.push({s:t, translate:true});
        else keep(t);
        keep(label.slice(t.length));
      } else keep(label);
    }
    for (let line of raw.split(/(\r\n|\n|\r)/)) {
      while (line.length>2600) {
        const first=line.slice(0,2550);
        let at=Math.max(first.lastIndexOf('. '), first.lastIndexOf('! '), first.lastIndexOf('? '));
        if(at<1250) at=first.lastIndexOf(' ');
        if(at<600) at=/[\uD800-\uDBFF]$/.test(first)?2548:2549;
        phrase(line.slice(0,at+1));line=line.slice(at+1);
      }
      phrase(line);
    }
    return out;
  }

  function visible(el) {
    if (!el || el.isContentEditable || el.closest(skip)) return false;
    let box=el;
    while(box && getComputedStyle(box).display==='contents') box=box.parentElement;
    if(!box) return false;
    if (box.checkVisibility) return box.checkVisibility({visibilityProperty:true,contentVisibilityAuto:false});
    return box.getClientRects().length>0 && getComputedStyle(box).visibility!=='hidden';
  }

  function start(cfg,game,edits=[]) {
    const id=++seq, stats=zero();
    const st={cfg,game,stats,error:'',stop,sync,phrases,reloadEdits};
    current=st;lastError='';
    const live=()=>id===seq && current===st;
    const tagged=new WeakMap(), hot=new Map(), reading=new Set(), waiting=new Map(), network=new Set();
    const roots=new Set(), retries=[], labels=new WeakMap();
    const titles=new WeakMap(), pendingTitles=new Set();
    let pass=0;
    let scanTimer,sendTimer,tipTimer,working=false,engine=null,enginePromise=null,wake=false;
    const rpc=(op,texts,more={})=>ask({op,texts,...cfg,...more});
    const fail=e=>{ if(live()) st.error = String(e.message||e).slice(0,240); };
    let rules=indexEdits(edits), pendingEdits=Promise.resolve();
    function sceneOf(el){
      const scene=el?.closest('.passage,tw-passage,[data-scene]');
      if(!scene)return '';
      return (scene.getAttribute('data-passage') || scene.getAttribute('data-scene') ||
        scene.getAttribute('name') || scene.id || '').slice(0,512);
    }
    function indexEdits(rows){
      const byText=new Map();
      for(const [lang,t,v,g,s] of rows){
        if(lang!==cfg.lang || (g && g!==game))continue;
        if(!byText.has(t))byText.set(t,{scenes:new Map()});
        const entry=byText.get(t);
        if(s)entry.scenes.set(s,v);
        else if(g)entry.game=v;
        else entry.all=v;
      }
      return byText;
    }
    function variants(r,t){
      const entry=rules.get(t);
      return entry?{scene:entry.scenes.get(r.scene),game:entry.game,all:entry.all}:{};
    }
    function correction(r,t,index=rules){
      const entry=index.get(t);
      return entry && (entry.scenes.get(r.scene) || entry.game || entry.all);
    }
    function records(){
      const out=new Set();
      const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
        acceptNode(n){
          if(n.nodeType===3)return NodeFilter.FILTER_ACCEPT;
          return n.matches('script,style,template,tw-storydata,tw-passagedata,#store-area,select') ?
            NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        }
      });
      let n;
      while((n=walk.nextNode())){
        const r=tagged.get(n)?.record;
        if(r && r.node===n && validLink(r))out.add(r);
      }
      for(const option of document.querySelectorAll(choices)){
        const r=labels.get(option);
        if(r && validLink(r))out.add(r);
      }
      for(const node of document.querySelectorAll('[title]')){
        const r=titles.get(node);
        if(r && validLink(r))out.add(r);
      }
      return out;
    }
    function phrases(){
      const items=new Map();
      for(const r of records()){
        // Moving the pointer to the editor closes CSS tips. Keep text already
        // seen in the editor as long as its trigger remains on screen.
        if(!onScreen(r)){
          const box=r.entries && r.node.parentElement.closest(tipBox);
          if(!box || !(visible(box) || visible(box.parentElement)))continue;
        }
        for(const p of r.parts){
          if(!p.translate)continue;
          const item={text:p.s,scene:r.scene,shown:correction(r,p.s)||p.value||p.s,
            rules:variants(r,p.s)};
          items.set(JSON.stringify([p.s,r.scene]),item);
        }
      }
      const picked=st.picked;st.picked=null;
      return {game,lang:cfg.lang,to:cfg.to||'ru',items:[...items.values()],picked};
    }
    function reloadEdits(){
      // The storage event and the popup can arrive in either order.
      pendingEdits=pendingEdits.catch(()=>{}).then(updateEdits);
      return pendingEdits;
    }
    async function updateEdits(){
      if(!live())return;
      const data=await rpc('edits');
      if(!live())return;
      const previous=rules;
      rules=indexEdits(data.edits);
      for(const r of records()){
        let changed=false;
        for(const p of r.parts){
          if(!p.translate || correction(r,p.s)===correction(r,p.s,previous))continue;
          changed=true;
          if(correction(r,p.s) || p.value)continue;
          if(hot.has(p.s))p.value=hot.get(p.s);
          else if(!waiting.get(p.s)?.some(([rec,part])=>rec===r && part===p))enqueue(r,p);
        }
        if(changed)apply(r);
      }
      if(reading.size)lookup().catch(fail);
    }
    function pick(e){
      if(!live() || !e.isTrusted || !e.altKey || !e.target?.closest || e.target.closest(skip))return;
      const select=e.target.closest('select');
      const point=document.caretPositionFromPoint?.(e.clientX,e.clientY) || document.caretRangeFromPoint?.(e.clientX,e.clientY);
      const textNode=point?.offsetNode || point?.startContainer;
      let record=select ? labels.get(select.selectedOptions[0]) : tagged.get(textNode)?.record;
      if(!record && !select){
        const walk=document.createTreeWalker(e.target,NodeFilter.SHOW_TEXT);
        let n;
        while((n=walk.nextNode()) && !record)record=tagged.get(n)?.record;
      }
      if(!record)record=titles.get(e.target.closest('[title]'));
      if(!record || !validLink(record))return;
      let offset=point?.offset ?? point?.startOffset;
      const part=record.parts.find(p=>{
        const text=p.translate ? correction(record,p.s)||p.value||p.s : p.s;
        offset-=text.length;
        return offset<0 && p.translate;
      }) || record.parts.find(p=>p.translate);
      if(!part)return;
      e.preventDefault();e.stopImmediatePropagation();
      st.picked={text:part.s,scene:record.scene};
      rpc('editPopup').catch(()=>{}); // The next manual popup opening also reads the selection.
    }
    function validLink(r){
      if(!live())return false;
      if(r.title)return r.node.isConnected && titles.get(r.node)===r &&
        r.node.getAttribute('title')===r.shown;
      if(r.select)return r.node.isConnected && labels.get(r.node)===r &&
        r.node.closest('select')===r.select && r.node.getAttribute('label')===r.shown &&
        caption(r.node,r.initial)===r.orig;
      return r.entries.every(({node,shown},i)=>
        node.isConnected && tagged.get(node)?.record===r && node.data===shown &&
        (!i || node.previousSibling===r.entries[i-1].node));
    }
    function remember(t,v){
      if(hot.size>=12000) hot.delete(hot.keys().next().value);
      hot.set(t,v);
    }
    function apply(r) {
      if (!validLink(r)) return;
      const text=r.parts.map(p=>p.translate ? correction(r,p.s)||p.value||p.s : p.s).join('');
      if(r.title || r.select){
        // Changing an option's text would also change its value when the
        // game omits value=. The native label controls only the caption.
        setCaption(r,text===r.orig ? r.initial : text);
        return;
      }
      // The DOM nodes stay in place. Keep their individual originals so a
      // change to one variable can be combined with the unchanged English text.
      const original=text===r.orig;
      r.entries.forEach((entry,i)=>{
        const value=original ? entry.orig : i===0 ? text : '';
        if(value!==entry.shown) {
          entry.shown=value;
          entry.node.data=value;
        }
      });
    }
    function finish(t,v,failed=false) {
      const links=waiting.get(t);
      waiting.delete(t);stats.waiting=waiting.size;
      if(v)remember(t,v);
      if(!links)return;
      const updated=new Set();
      for(const [r,p] of links) {
        if(!validLink(r)) continue;
        if(v) {p.value=v; updated.add(r);}
        else {
          r.incomplete=true;
          if(failed)r.failedAt=pass;
        }
      }
      for(const r of updated)apply(r);
    }
    function onScreen(r){
      if(r.title)return titleVisible(r.node);
      if(r.select)return visible(r.select) && allowedChoice(r.node);
      return visible(r.node.parentElement);
    }
    function relevant(t) {
      return waiting.get(t)?.some(([r])=>validLink(r) && !correction(r,t) && onScreen(r));
    }
    function allowedChoice(node){
      if(node.closest(skip))return false;
      for(let el=node;el && !el.matches('select');el=el.parentElement){
        if(el.style.display==='none' || el.style.visibility==='hidden')return false;
      }
      return true;
    }
    function caption(node,initial){
      return initial || (node.matches('option') ? node.text : '');
    }
    function setCaption(r,value){
      if(r.shown===value)return;
      const attr=r.title?'title':'label';
      r.shown=value;
      if(value===null)r.node.removeAttribute(attr);
      else r.node.setAttribute(attr,value);
    }
    function restoreLabel(node){
      const old=labels.get(node);
      if(!old)return;
      if(node.getAttribute('label')===old.shown)setCaption(old,old.initial);
      labels.delete(node);
    }
    function inspectSelect(select){
      // Closed menus do not give their individual options layout boxes.
      if(!visible(select))return;
      for(const node of select.querySelectorAll(choices)){
        const old=labels.get(node);
        if(!allowedChoice(node)){
          if(old)restoreLabel(node);
          continue;
        }
        if(old && validLink(old) && old.scene===sceneOf(select) && (!old.incomplete || old.failedAt===pass))continue;
        if(old)restoreLabel(node);
        const initial=node.getAttribute('label');
        const orig=caption(node,initial);
        if(!orig || orig.length>100000)continue;
        const parts=fragments(orig,cfg.lang,cfg.to);
        if(!parts.some(p=>p.translate))continue;
        const record={node,select,orig,initial,shown:initial,parts,incomplete:false};
        labels.set(node,record);
        track(record);
      }
    }
    function titleVisible(node){
      // An image map's hit area has no layout box. It is considered only
      // after the browser has actually delivered a hover or focus event.
      if(node.matches('area'))return !node.closest(skipText);
      return !node.matches(choices) && visible(node);
    }
    function inspectTitle(node){
      if(!node.isConnected || !titleVisible(node))return;
      const old=titles.get(node);
      const intact=old && validLink(old);
      if(intact && old.scene===sceneOf(node) && (!old.incomplete || old.failedAt===pass))return;
      const shown=node.getAttribute('title');
      const orig=intact ? old.orig : shown;
      // Do not feed HTML, game macros or templates back into a tooltip plugin.
      if(!orig || orig.length>16000 || /<\/?[a-z][^>]*>|<<|\{\{|\[\[/i.test(orig))return;
      const parts=fragments(orig,cfg.lang,cfg.to);
      if(!parts.some(p=>p.translate))return;
      const record={node,title:true,orig,initial:orig,shown,parts,incomplete:false};
      titles.set(node,record);
      track(record);
    }
    function reveal(e){
      if(!live() || !e.isTrusted || !e.target?.closest)return;
      const target=e.target;
      const title=target.closest('[title]');
      if(title)schedule(title,pendingTitles);
      const trigger=target.closest('mouse,[aria-describedby]') || target.closest(tipTrigger);
      // An unmarked button may contain a tooltip or be immediately before it.
      const adjacent=target.nextElementSibling?.matches(tipBox) ? target.nextElementSibling : null;
      const child=!trigger && target.lastElementChild?.matches(tipBox) ? target.lastElementChild : null;
      if(!trigger && !adjacent && !child)return;
      const anchor=trigger || target;
      if(anchor===document.body || anchor===document.documentElement)return;
      function check(){
        if(trigger){
          schedule(trigger);
          const ids=trigger.getAttribute('aria-describedby');
          if(ids)for(const id of ids.trim().split(/\s+/)){
            const box=document.getElementById(id);
            if(box && box!==document.body && box!==document.documentElement)schedule(box);
          }
        }
        if(adjacent)schedule(adjacent);
        if(child)schedule(child);
      }
      check();
      // A CSS visibility transition may start after the first scan. No
      // mousemove handler, page-wide polling or changes to the game events.
      clearTimeout(tipTimer);
      tipTimer=setTimeout(()=>{
        if(live() && anchor.isConnected && anchor.matches(':hover,:focus-within'))check();
      },350);
    }
    function original(node){
      const entry=tagged.get(node);
      return entry && entry.shown===node.data ? entry.orig : node.data;
    }
    // Older versions could leave localized copies of a hint in the link.
    // Repair only repeated copies of the same key. Keep the original for stop().
    function linkCaption(node,source){
      if(source[0]!=='(' || !node.parentElement?.matches('a,.link-internal'))return source;
      const first=modifierHint(source);
      if(!first)return source;
      const prev=node.previousSibling;
      const before=prev?.nodeType===3 ? modifierHint(original(prev)) : null;
      const duplicate=before?.key===first.key && !before.rest;
      if(prev && !duplicate)return source;
      let tail=first.rest;
      while(tail.startsWith('(')){
        const next=modifierHint(tail);
        if(next?.key!==first.key)break;
        tail=next.rest;
      }
      if(duplicate)return tail;
      if(tail===first.rest && !/[а-я]/iu.test(first.prefix))return source;
      return first.key+(tail || /\s$/u.test(first.prefix) ? ' ' : '')+tail;
    }
    // SugarCube inserts variables as separate, adjacent Text nodes. Never
    // cross an element boundary or absorb a counter, URL or a separate line.
    function joinable(node){
      return node?.nodeType===3 && !/[\d\r\n]|https?:\/\/|file:|data:|www\.|@/i.test(original(node));
    }
    function inspect(node,visibility,seen) {
      if(!node.isConnected)return;
      const nodes=[];
      if(joinable(node)){
        while(joinable(node.previousSibling))node=node.previousSibling;
        for(let n=node;joinable(n);n=n.nextSibling){
          nodes.push(n);
          seen.delete(n);
        }
      } else nodes.push(node);
      const old=tagged.get(node)?.record;
      const intact=old && old.entries.length===nodes.length && validLink(old) &&
        old.caption===linkCaption(node,old.orig);
      if(intact && old.scene===sceneOf(node.parentElement) && (!old.incomplete || old.failedAt===pass))return;
      if(!intact){
        // A node was edited, moved, inserted or removed. Discard stale
        // translations without overwriting the game's own edits.
        for(const n of nodes){
          const entry=tagged.get(n);
          if(!entry)continue;
          tagged.delete(n);
          if(n.data===entry.shown && entry.shown!==entry.orig)n.data=entry.orig;
        }
      }
      const orig=nodes.map(original).join('');
      if(orig.length>100000 || !/\p{L}/u.test(orig))return;
      const el=node.parentElement;
      if(!visibility.has(el))visibility.set(el,visible(el));
      if(!visibility.get(el))return;
      const caption=linkCaption(node,orig);
      const parts=fragments(caption,cfg.lang,cfg.to);
      if(caption===orig && !parts.some(p=>p.translate))return;
      const entries=nodes.map(n=>({node:n,orig:original(n),shown:n.data}));
      const record={node,orig,caption,entries,parts,incomplete:false};
      for(const entry of entries){
        entry.record=record;
        tagged.set(entry.node,entry);
      }
      track(record);
    }
    function enqueue(record,p){
      let links=waiting.get(p.s);
      if(!links){links=[];waiting.set(p.s,links);reading.add(p.s);}
      links.push([record,p]);
      stats.waiting=waiting.size;
    }
    function track(record){
      record.scene=sceneOf(record.title ? record.node : record.select || record.node.parentElement);
      for(const p of record.parts) {
        if(!p.translate) continue;
        if(correction(record,p.s)){stats.hits++;continue;}
        if(hot.has(p.s)) {p.value=hot.get(p.s);stats.hits++;continue;}
        enqueue(record,p);
      }
      stats.waiting=waiting.size;
      apply(record);
    }
    function scan() {
      if(!live())return;
      scanTimer=null;
      const items=Array.from(roots);roots.clear();
      const seen=new Set(), menus=new Set();
      for(const root of items){
        if(!root.isConnected || (root.nodeType!==1 && root.nodeType!==3))continue;
        if(titles.has(root))pendingTitles.add(root);
        const el=root.nodeType===3 ? root.parentElement : root;
        const menu=el?.closest('select');
        if(menu){menus.add(menu);continue;}
        if(!el || el.closest(skipText))continue;
        if(root.nodeType===3){seen.add(root);continue;}
        const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
          acceptNode(n) {
            if(n.nodeType===3) return NodeFilter.FILTER_ACCEPT;
            if(titles.has(n))pendingTitles.add(n);
            if(n.matches('select')){menus.add(n);return NodeFilter.FILTER_REJECT;}
            return n.matches(skipText)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_SKIP;
          }
        });
        let n;
        while((n=walker.nextNode()))seen.add(n);
      }
      const visibility=new Map();
      for(const node of seen) inspect(node,visibility,seen);
      for(const menu of menus)inspectSelect(menu);
      for(const node of pendingTitles)inspectTitle(node);
      pendingTitles.clear();
      if(reading.size) lookup().catch(fail);
    }
    function schedule(root,queue=roots) {
      if(!root || !live()) return;
      queue.add(root);
      if(!scanTimer) scanTimer=setTimeout(scan,30);
    }
    function sync(){
      if(!live())return;
      st.error='';stats.missing=0;pass++;
      schedule(document.body);
    }
    async function lookup() {
      const texts=Array.from(reading);reading.clear();
      for(let i=0;i<texts.length && live();i+=150) {
        const batch=texts.slice(i,i+150);
        try {
          const {translations}=await rpc('lookup',batch);
          if(!live())return;
          batch.forEach((t,index)=>{
            const v=translations[index];
            if(v) {stats.hits++;finish(t,v);}
            else if(cfg.mode==='cache') {stats.missing++;finish(t,null,true);}
            else network.add(t);
          });
        } catch(e) {fail(e);for(const t of batch)finish(t,null,true);}
      }
      kick();
    }
    function kick() {
      if(!live() || sendTimer || working || (!network.size && !retries.length) || wake)return;
      sendTimer=setTimeout(pump,65);
    }
    // Let new scene text go first. Split only unresolved rows. Both halves
    // share one request budget, even if every response has the wrong length.
    function retryMissing(unresolved,batchSize,retry) {
      if(!unresolved.length)return;
      const budget=retry?.budget || {left:10};
      const step=Math.ceil(unresolved.length/2);
      for(let i=0;i<unresolved.length;i+=step){
        const texts=unresolved.slice(i,i+step);
        if(budget.left>0 && !(retry && batchSize===1)){
          budget.left--;
          retries.push({texts,budget});
        } else {
          stats.missing+=texts.length;
          for(const t of texts)finish(t,null,true);
        }
      }
    }
    function onGesture(e) {
      if(!e.isTrusted || !live())return;
      disarm();
      st.error='';
      prepare().then(()=>{kick();sync()}).catch(fail);
    }
    function disarm(){
      wake=false;
      window.removeEventListener('pointerdown',onGesture,true);
      window.removeEventListener('keydown',onGesture,true);
    }
    async function prepare(){
      if(engine)return engine;
      if(typeof Translator==='undefined') throw Error('Этот браузер не поддерживает локальный перевод. Выберите Google Translate.');
      if(!enginePromise) {
        enginePromise=Translator.create({sourceLanguage:cfg.lang,targetLanguage:cfg.to||'ru',
          monitor(m){m.addEventListener('downloadprogress', e=>{
            if(live())st.error='Загрузка языкового пакета · '+Math.round(e.loaded*100)+'%';
          });}
        }).then(tr=>{
          if(!live()){tr.destroy();throw Error('Перевод остановлен.');}
          st.error='';engine=tr;return tr;
        }).catch(e=>{
          enginePromise=null;
          if(e.name==='NotAllowedError' && live()){
            wake=true;
            window.addEventListener('pointerdown',onGesture,true);
            window.addEventListener('keydown',onGesture,true);
            throw Error('Нажмите Shift в игре, чтобы браузер мог загрузить языковой пакет.');
          }
          throw Error('Для пары '+cfg.lang+' → '+(cfg.to||'ru')+' языковой пакет недоступен. Выберите Google Translate.');
        });
      }
      return enginePromise;
    }
    async function pump(){
      sendTimer=null;
      if(working || !live())return;
      working=true;
      const retry=network.size ? null : retries.shift();
      const batch=[];let size=0;
      try{
        for(const t of retry?.texts || network){
          if(!relevant(t)){network.delete(t);finish(t,null);continue;}
          if(batch.length>=28 || size+t.length>3100)break;
          size+=t.length;batch.push(t);network.delete(t);
        }
        if(!batch.length)return;
        if(cfg.mode==='device'){
          const tr=await prepare();
          const done=[],values=[];
          for(const t of batch){
            if(!live())return;
            if(!relevant(t)){finish(t,null);continue;}
            const v=(await tr.translate(t)).trim();
            if(!live())return;
            if(!v)throw Error('Пустой ответ локального переводчика.');
            done.push(t);values.push(v);stats.fresh++;finish(t,v);
          }
          if(done.length)await rpc('device',done,{values});
        } else {
          const {translations,fresh}=await rpc('online',batch);
          if(!live())return;
          const unresolved=[];
          batch.forEach((t,i)=>{
            if(translations[i])finish(t,translations[i]);
            else unresolved.push(t);
          });
          stats.fresh+=fresh;stats.hits+=batch.length-unresolved.length-fresh;
          retryMissing(unresolved,batch.length,retry);
        }
        if(live())st.error='';
      }catch(e){
        if(live()){
          fail(e);
          if(wake) for(const t of batch)network.add(t);
          else {
            for(const t of [...batch,...network,...retries.flatMap(job=>job.texts)])
              if(waiting.has(t)){stats.missing++;finish(t,null,true);}
            network.clear();retries.length=0;
          }
        }
      }finally{working=false;kick();}
    }
    const observer=new MutationObserver(changes=>{
      if(!live())return;
      for(const c of changes) {
        if(c.type==='childList') {
          if(c.target.matches?.('option'))schedule(c.target);
          for(const n of c.addedNodes) if(n.nodeType===3 || n.nodeType===1)schedule(n);
          if(c.previousSibling?.nodeType===3)schedule(c.previousSibling);
          if(c.nextSibling?.nodeType===3)schedule(c.nextSibling);
        } else if(c.type==='characterData'){
          if(tagged.get(c.target)?.shown!==c.target.data){
            schedule(c.target);
            if(c.target.previousSibling?.nodeType===3)schedule(c.target.previousSibling);
            if(c.target.nextSibling?.nodeType===3)schedule(c.target.nextSibling);
          }
        } else if(c.target.nodeType===1) {
          if(c.attributeName==='title'){
            const value=c.target.getAttribute('title');
            if(titles.get(c.target)?.shown===value)continue;
            titles.delete(c.target);
            if(value && c.target.matches(':hover,:focus-within'))schedule(c.target,pendingTitles);
            continue;
          }
          if(c.attributeName==='label' && (!c.target.matches(choices) ||
            labels.get(c.target)?.shown===c.target.getAttribute('label')))continue;
          // Don't walk animated subtrees on each position, colour or opacity change.
          if(c.attributeName==='style'){
            const relevantStyles=s=>(s||'').match(/(?:^|;)\s*(?:display|visibility|content-visibility)\s*:[^;]+/gi)?.join(';')||'';
            if(relevantStyles(c.oldValue)===relevantStyles(c.target.getAttribute('style')))continue;
          }
          schedule(c.target);
        }
      }
    });
    observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,attributeFilter:['class','hidden','aria-hidden','open','style','label','title','data-passage','data-scene']});
    window.addEventListener('contextmenu',pick,true);
    window.addEventListener('mouseover',reveal,true);
    window.addEventListener('focusin',reveal,true);
    sync();

    function stop(){
      ++seq;current=null;
      observer.disconnect();disarm();
      window.removeEventListener('contextmenu',pick,true);
      window.removeEventListener('mouseover',reveal,true);
      window.removeEventListener('focusin',reveal,true);
      clearTimeout(sendTimer);clearTimeout(scanTimer);clearTimeout(tipTimer);
      if(engine)engine.destroy();
      for(const node of document.querySelectorAll('[title]')){
        const r=titles.get(node);
        if(r && node.getAttribute('title')===r.shown)setCaption(r,r.initial);
      }
      for(const option of document.querySelectorAll(choices))restoreLabel(option);
      const all=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
      let node;
      while((node=all.nextNode())){
        const r=tagged.get(node);
        if(r && node.data===r.shown && node.data!==r.orig)node.data=r.orig;
      }
      roots.clear();pendingTitles.clear();reading.clear();network.clear();retries.length=0;waiting.clear();hot.clear();
    }
  }

  async function command(m){
    if(m.op==='status')return state();
    if(m.op==='phrases')return current?.phrases() || {items:[]};
    if(m.op==='reloadEdits'){await current?.reloadEdits();return state();}
    if(m.op==='refresh'){current?.sync();return state();}
    if(m.op!=='set')return state();
    const version=++revision;
    current?.stop(); lastError='';
    const {game,edits}=await ask({op:'toggle',cfg:m.cfg});
    if(m.cfg && revision===version)start(m.cfg,game,edits);
    return state();
  }
  chrome.runtime.onMessage.addListener((m,sender,send)=>{
    if(sender.id!==chrome.runtime.id || !['set','status','refresh','phrases','reloadEdits'].includes(m.op))return;
    command(m).then(send).catch(e=>{lastError=e.message;send(state());});
    return true;
  });
  if(!web)ask({op:'resume'}).then(({cfg,game,edits})=>{
    if(cfg && !revision && !current)start(cfg,game,edits);
  }).catch(e=>{lastError=e.message;});
  else window.addEventListener('pagehide',()=>{
    if(current){current.stop();ask({op:'toggle',cfg:null}).catch(()=>{});}
  });
})();
