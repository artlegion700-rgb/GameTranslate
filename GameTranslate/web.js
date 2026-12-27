'use strict';
// Probe only page addresses, titles and possible game frame locations. The
// text scanner is injected into one chosen document only after activation.
const WebGame=(()=>{
  function describe(){
    const clean=u=>u.origin+u.pathname;
    if(!/^https?:$/.test(location.protocol) || document.contentType!=='text/html')return null;
    const children=[];
    for(const frame of document.querySelectorAll('iframe[src],frame[src]')){
      if(frame.hidden || frame.getAttribute('aria-hidden')==='true' || !frame.getClientRects().length)continue;
      try{
        const u=new URL(frame.src,location.href);
        if(/^https?:$/.test(u.protocol) && u.origin!==location.origin){
          children.push({url:clean(u),origin:u.origin,title:(frame.title||'').slice(0,90)});
        }
      }catch{}
    }
    return {url:clean(location),origin:location.origin,title:document.title.slice(0,90),children};
  }
  async function scan(tabId){
    const inspect=target=>chrome.scripting.executeScript({target,func:describe});
    let results;
    try{results=await inspect({tabId,allFrames:true});}
    catch{results=await inspect({tabId});}
    const docs=results.filter(d=>d.result).map(({frameId,documentId,result})=>({frameId,documentId,...result}));
    if(!docs.some(d=>d.frameId===0))throw Error('Браузер не разрешает перевод на этой странице.');
    docs.sort((a,b)=>a.frameId-b.frameId);
    const locked=new Map();
    for(const d of docs)for(const child of d.children){
      if(!docs.some(f=>f.frameId!==0 && f.url===child.url))locked.set(child.url,{...child,locked:true});
    }
    return [...docs,...locked.values()];
  }
  function title(d){
    if(d.frameId===0)return 'Страница целиком';
    const u=new URL(d.url);
    return (d.locked?'Разрешить • ':'Игра • ')+u.host+(d.title?' — '+d.title:u.pathname);
  }
  async function activate(tabId,d){
    if(d.locked){
      const u=new URL(d.url);
      const granted=await chrome.permissions.request({origins:[u.protocol+'//'+u.hostname+'/*']});
      if(!granted)throw Error('Нет доступа к окну игры. Перевод не включён.');
      const options=await scan(tabId);
      const matches=options.filter(f=>!f.locked && f.frameId!==0 && f.url===d.url);
      if(matches.length!==1)throw Error('Откройте расширение снова и выберите загруженное окно игры.');
      d=matches[0];
    }
    const result=await chrome.scripting.executeScript({
      target:{tabId,documentIds:[d.documentId]},files:['game.js']
    });
    if(!result.some(r=>r.documentId===d.documentId))throw Error('Окно игры изменилось. Откройте расширение снова.');
    return d;
  }
  return {scan,title,activate};
})();
