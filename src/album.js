(function client(){
"use strict";
const $=(sel,root=document)=>root.querySelector(sel);
const root=$("#app"),dlg=$("#dialog"),isDemo=!!window.capsulePreview;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const uid=()=>crypto.randomUUID?crypto.randomUUID():[4,2,2,2,6].map(n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("")).join("-");
const icons={globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 7h14M5 17h14"/>',album:'<rect x="3" y="4" width="17" height="16" rx="2"/><path d="M7 4v16m3-5 3-4 4 5m-3-8h.01"/>',cover:'<path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-3-1-6 0-9 2-3-2-6-3-9-2zM12 7v14"/>',time:'<path d="M5 4v16M10 6h10m-10 6h7m-7 6h10"/><circle cx="5" cy="6" r="1.5"/><circle cx="5" cy="17" r="1.5"/>',photos:'<rect x="6" y="3" width="15" height="15" rx="2"/><path d="M3 8v11c0 1 .8 2 2 2h11m-9-5 5-5 3 3 2-2 3 3"/><circle cx="16.5" cy="7.5" r="1"/>',gear:'<path d="m9 3-.7 2.4-2 .9-2.2-.7-1.6 2.8 1.5 1.8-.1 2.3-1.4 1.7 1.7 2.9 2.1-.6 2 .9.7 2.4h3.4l.8-2.3 2-.9 2.2.6 1.6-2.8-1.5-1.9v-2.1l1.5-1.9-1.6-2.8-2.2.6-2-.9-.8-2.4z" transform="translate(1 1)"/><circle cx="12" cy="12" r="3.1"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',plus:'<path d="M12 5v14m-7-7h14"/>',heart:'<path d="M20 5c-3-2-6 0-8 2-2-3-5-4-8-2-5 4 0 9 8 15 8-6 12-11 8-15Z"/>',chev:'<path d="m9 5 7 7-7 7"/>',back:'<path d="m15 5-7 7 7 7"/>',close:'<path d="m6 6 12 12m0-12L6 18"/>',pen:'<path d="m4 16-1 5 5-1L20 8l-4-4Zm9-9 4 4"/>',image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 5 5"/>'};
const I=k=>`<svg class="ico" aria-hidden="true" viewBox="0 0 24 24">${icons[k]}</svg>`;
const btn=(a,t,c="secondary",i="")=>`<button type="button" class="${c}" data-act="${esc(a)}">${i?I(i):""}${esc(t)}</button>`;
const icoBtn=(act,i,label)=>`<button type="button" class="iconbtn" data-act="${esc(act)}" title="${esc(label)}" aria-label="${esc(label)}">${I(i)}</button>`;
const fmt=d=>d.replaceAll("-",".");
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date());
const days=(s,d=today())=>s?Math.round((Date.parse(d+"T00:00:00Z")-Date.parse(s+"T00:00:00Z"))/86400000)+1:0;
const jsonReq=async(path,options={})=>{const r=await fetch(path,{cache:"no-store",...options});let b;try{b=await r.json()}catch{throw Error("登录可能已过期。请保留本页，重新登录后再试。")}if(!r.ok)throw Error(b.error||"保存失败，请重试。");return b};
const live={
 read:()=>jsonReq("/api/album"),
 write:(path,body,method)=>jsonReq(path,{method,headers:{"Content-Type":"application/json","X-Capsule-Write":"1"},body:JSON.stringify(body)}),
 url:id=>"/media/"+encodeURIComponent(id),
 upload:(file,report,recording=false)=>new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open("POST",recording?"/api/recordings":"/api/upload");if(recording)x.setRequestHeader("X-Capsule-Filename",encodeURIComponent(file.name));x.setRequestHeader("X-Capsule-Write","1");x.upload.onprogress=e=>report(e.lengthComputable?e.loaded/e.total:0);x.onerror=()=>reject(Error("网络中断，请重试。"));x.ontimeout=()=>reject(Error("上传超时，请重试。"));x.timeout=recording?600000:180000;x.onload=()=>{let r;try{r=JSON.parse(x.responseText)}catch{}if(x.status>=200&&x.status<300&&r?.id)resolve(r);else reject(Error(r?.error||"上传失败，请检查登录状态后重试。"))};x.send(file)})
};
const api=window.capsulePreview||live;
let data,view="home",storyId="",previous="home",busy=false,editor=null,settingEditor=null,light=[],lightIndex=0,backupPlan=null,toastTimer;
const imageSrc=id=>api.url(id);
const displaySrc=(id,kind)=>isDemo?imageSrc(id):imageSrc(id)+"?size="+kind;
const coverSrc=()=>data.settings.cover?displaySrc(data.settings.cover,"view"):(isDemo?api.cover:"/cover.jpg");
const notify=msg=>{const t=$("#toast");t.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.textContent="",3000)};
const getStory=id=>data.memories.find(m=>m.id===id);
const pic=(id,alt,attrs="")=>`<img data-small-photo src="${esc(displaySrc(id,"thumb"))}" alt="${esc(alt)}" loading="lazy" decoding="async" ${attrs}>`;
const meta=m=>`<span class="meta"><time class="date" datetime="${esc(m.day)}">${fmt(esc(m.day))}</time><span class="dot"></span><span>${esc(m.author)}</span></span>`;
const newButton=()=>btn("new","记一件小事","primary","plus");
const empty=(text,add=false)=>`<div class="empty">${I("album")}<p>${esc(text)}</p>${add?newButton():""}</div>`;
function card(m){
 const excerpt=m.body.trim().split("\n").filter(Boolean).slice(0,2).join(" ");
 const mount=m.photos[0]?pic(m.photos[0],m.title):`<span class="note-leaf">${excerpt?`<span>${esc(excerpt.slice(0,100))}</span>`:I(m.recordings?.length?"heart":"pen")}</span>`;
 return `<button class="card" data-story="${esc(m.id)}"><span class="card-mount">${mount}</span><span class="cardbody">${meta(m)}<span class="cardtitle">${esc(m.title)}</span></span></button>`;
}
function home(){
 const n=days(data.settings.since);
 const inscription=data.settings.since?`<span>始于 <time datetime="${esc(data.settings.since)}">${fmt(esc(data.settings.since))}</time></span>`:"";
 return `<section class="hero"><div class="binding" aria-hidden="true"></div><div class="cover-copy"><div class="dedication"><span class="twin-rings" aria-hidden="true"></span>${inscription}</div><h1><span>我们的</span>时间胶囊</h1><p class="motto">${esc(data.settings.motto)}</p><div class="heroactions">${newButton()}<div class="dayline">${n>0?`<span>今天是在一起的第 <strong>${n}</strong> 天</span>`:btn("settings","设置在一起的日期","smallbtn")}</div></div></div><figure class="film"><div class="mounted-cover"><img data-cover-photo src="${esc(coverSrc())}" alt="相册封面"><button type="button" data-act="cover-retry" class="cover-retry" hidden>重试封面</button></div><figcaption><i lang="en">Our Time Capsule</i><button type="button" data-act="settings" aria-label="设置相册封面">相册封面 ${I("pen")}</button></figcaption></figure></section><section class="recent"><div class="sectionbar"><h2>最近的回忆</h2>${btn("time","查看时间轴","textbtn","time")}</div>${data.memories.length?`<div class="cards">${data.memories.slice(0,3).map(card).join("")}</div>`:empty("相册的第一页，留给你们的第一件小事。")}</section>`;
}
function timeline(){
 const months=new Map();
 for(const m of data.memories){const month=m.day.slice(0,7);if(!months.has(month))months.set(month,[]);months.get(month).push(m);}
 const rows=Array.from(months,([month,items])=>`<section class="month-leaf"><h2 class="month"><small>${esc(month.slice(0,4))} 年</small><span>${Number(month.slice(5))}<i> 月</i></span></h2><div class="month-entries">${items.map(m=>`<button class="entry" data-story="${esc(m.id)}"><time datetime="${esc(m.day)}">${esc(m.day.slice(-2))}<small>${esc(m.author)}</small></time><span><strong>${esc(m.title)}</strong>${kindBadge(capsulePlaces.kindOf(m))}<small>${esc(m.body.split("\n")[0])}</small></span>${m.photos[0]?pic(m.photos[0],""):""}</button>`).join("")}</div></section>`).join("");
 return `<section class="page"><div class="pagebar"><div><h1>回忆时间轴</h1><p>共 ${data.memories.length} 件小事，按发生日期排列</p></div>${newButton()}</div><div class="timeline">${rows||empty("还没有回忆，写下第一件小事吧。",true)}</div></section>`;
}
function photoList(){return data.memories.flatMap(m=>m.photos.map(id=>({id,m})))}
let atlasFilter="all",captureGroups=[],atlasGroups=[],atlasRoutes=[], cityKey="", globeControl=null, mapReady=null, mapMode="globe";
const atlasKinds=["together","remote","daily"];
function kindBadge(kind){
  return `<span class="kind-badge"><i class="kind-symbol ${kind}" aria-hidden="true">${({together:"♥",remote:"●",daily:"◆",pending:"○"})[kind]}</i>${capsulePlaces.kindNames[kind]}</span>`;
}
function globe(){
  const all=capsulePlaces.memoryGroups(data.memories);
  const memories=atlasFilter==="all"?data.memories:data.memories.filter(m=>capsulePlaces.kindOf(m)===atlasFilter);
  atlasGroups=atlasFilter==="all"?all:capsulePlaces.memoryGroups(memories);
  atlasRoutes=capsulePlaces.routes(memories);
  const joint=all.filter(g=>g.key!=="unknown" && g.kinds.includes("together")).length;
  const current=atlasGroups.find(g=>g.key===cityKey)||atlasGroups[0];
  cityKey=current?.key||"";
  const filters=["all",...atlasKinds].map(k=>`<button type="button" data-map-kind="${k}" aria-pressed="${k===atlasFilter}">${k==="all"?"全部回忆":kindBadge(k)}</button>`).join("");
  const cities=atlasGroups.map((g,i)=>`<button class="city-choice" data-city="${i}" aria-pressed="${g.key===cityKey}"><span><b>${esc(g.name)}</b><small class="city-kinds">${Object.keys(capsulePlaces.kindNames).filter(k=>g.kinds.includes(k)).map(kindBadge).join("")}</small></span><span>${g.memories.length} 条</span></button>`).join("");
  const routes=atlasRoutes.length?`<details class="route-list"${atlasRoutes.length===1?" open":""}><summary>两地连线（${atlasRoutes.length}）</summary>${atlasRoutes.map((r,i)=>`<button type="button" class="city-choice" data-route="${i}"><b>${esc(r.name)}</b><span>${r.calls.length} 次</span></button>`).join("")}</details>`:"";
  return `<section class="page"><div class="atlas-intro"><div><h1>足迹地球</h1><p><strong>共同到访 ${joint} 座城市</strong> · 当前显示 ${memories.length} 条回忆</p></div>${newButton()}</div><div class="kind-filter" role="group" aria-label="按回忆类型筛选">${filters}</div><div class="atlas-layout"><div class="globe-stage"><div class="atlas-toolbar"><div class="map-switch" role="group" aria-label="地图视图"><button type="button" data-act="map-globe" aria-pressed="${mapMode==="globe"}">地球</button><button type="button" data-act="map-flat" aria-pressed="${mapMode==="flat"}">世界地图</button></div><div class="globe-tools"><button type="button" aria-label="放大地图" data-act="zoom-in">＋</button><button type="button" aria-label="缩小地图" data-act="zoom-out">−</button></div></div><canvas id="world" tabindex="0" aria-label="足迹地图。可拖动或使用方向键，点城市或两地连线查看回忆。"></canvas><div class="map-legend" aria-label="地图图例"><span><i class="line-country"></i>国界</span><span><i class="line-region"></i>省 / 州界</span><span><i class="dot-city"></i>城市</span>${atlasRoutes.length?'<span><i class="line-call"></i>两地红线</span>':""}</div><p class="globe-note" id="map-note" role="status">正在展开地图…</p></div><aside class="atlas-index"><h2>回忆里的城市</h2><div class="atlas-list">${cities||'<p class="hint">这个分类还没有回忆。</p>'}</div>${routes}</aside></div><section id="citytime" class="atlas-time" aria-live="polite"></section></section>`;
}
function callRows(memories){
  return memories.map(m=>`<button class="call-row" data-story="${esc(m.id)}"><small>${fmt(esc(m.day))} · ${esc(m.author)}</small><strong>${esc(m.title)}</strong><span>${kindBadge(capsulePlaces.kindOf(m))}${capsulePlaces.kindOf(m)==="remote"&&m.connection?" · "+esc(connectionTitle(m.connection)):""}</span></button>`).join("");
}
function connectionTitle(c){
  return c?[c.author,c.other].map(place=>capsulePlaces.label(place)||"地点待补").join(" ↔ "):"";
}
function pickRoute(route){
  if(!route)return;
  globeControl?.frameRoute(route);
  for(const b of root.querySelectorAll("[data-city]"))b.setAttribute("aria-pressed","false");
  const target=$("#citytime");
  target.innerHTML=`<div class="sectionbar"><h2>${esc(route.name)}</h2>${btn("back-map","返回地图","textbtn","globe")}</div><p class="hint">这两座城市之间的 ${route.calls.length} 条回忆</p>${callRows(route.calls)}`;
  target.scrollIntoView({block:"nearest"});
}
function pickCity(key,focus=true){
  const group=atlasGroups.find(g=>g.key===key);if(!group)return;
  cityKey=key;if(focus)globeControl?.focus(group);
  root.querySelectorAll("[data-city]").forEach(b=>b.setAttribute("aria-pressed",String(atlasGroups[Number(b.dataset.city)].key===key)));
  const target=$("#citytime");if(!target)return;
  const hint=group.key==="unknown"?"作者可以在编辑回忆时补充类型和实际地点。":!group.city?"此地名已保存，暂时没有可绘制的坐标。":"";
  target.innerHTML=`<div class="sectionbar"><h2>${esc(group.name)}</h2>${btn("back-map","返回地图","textbtn","globe")}</div>${hint?`<p class="hint">${hint}</p>`:""}${callRows(group.memories)}`;
  if(focus&&matchMedia("(max-width:740px)").matches)target.scrollIntoView({block:"start"});
}
function gallery(){const pics=photoList();captureGroups=capsulePlaces.groupPhotos(pics);return `<section class="page"><div class="pagebar"><div><h1>照片相册</h1><p>${pics.length} 张照片</p></div>${newButton()}</div>${pics.length?`<details class="capture-index"><summary>按照片拍摄地翻看</summary><p class="hint">按照片资料归档，和共同到访城市分开计算。</p>${captureGroups.map((g,i)=>`<button class="city-choice" data-capture-city="${i}"><b>${esc(g.name)}</b><span>${g.photos.length} 张</span></button>`).join("")}</details>`:""}${pics.length?`<div class="gallery">${pics.map((p,i)=>`<button class="tile" data-gallery="${i}">${pic(p.id,p.m.title)}<span class="tile-caption"><b>${esc(p.m.title)}</b><time datetime="${esc(p.m.day)}">${fmt(esc(p.m.day))}</time></span></button>`).join("")}</div>`:empty("带照片的回忆会出现在这里。",true)}</section>`}
const soundJobs=new Set(),soundUrls=new Set();
function clearSounds(){
  for(const job of soundJobs)job.abort();
  soundJobs.clear();for(const url of soundUrls)URL.revokeObjectURL(url);soundUrls.clear();
}
async function playCompatible(card,button){
  const audio=card.querySelector("audio"),message=card.querySelector("[data-audio-message]");
  const job=new AbortController();soundJobs.add(job);button.disabled=true;
  let worker,timer;
  try{
    message.textContent="正在读取原录音…";
    const res=await fetch(card.querySelector("a[download]").href,{signal:job.signal});
    if(!res.ok)throw Error(res.status===401?"请重新登录后收听。":"未能下载录音，可以重试。");
    const buffer=await res.arrayBuffer();job.signal.throwIfAborted();
    message.textContent="正在准备兼容播放…";
    worker=new Worker("/audio-compat.js");
    const blob=await new Promise((resolve,reject)=>{
      const fail=()=>reject(Error("未能准备兼容播放，可保存原文件收听。"));
      job.signal.addEventListener("abort",fail,{once:true});
      timer=setTimeout(fail,45000);worker.onerror=fail;
      worker.onmessage=({data})=>data.audio?resolve(data.audio):reject(Error(data.error));
      worker.postMessage(buffer,[buffer]);
    });
    if(!audio.isConnected)return;
    const url=URL.createObjectURL(blob);soundUrls.add(url);audio.src=url;
    message.textContent="兼容播放";button.hidden=true;
    try{await audio.play();}catch{message.textContent="点播放键收听。";}
  }catch(error){if(!job.signal.aborted)message.textContent=error.message;}
  finally{clearTimeout(timer);worker?.terminate();soundJobs.delete(job);button.disabled=false;}
}
const audioUrl=id=>"/recordings/"+encodeURIComponent(id);
function storyExtras(m){
  const kind=capsulePlaces.kindOf(m),location=capsulePlaces.label(m.storyPlaces?.[kind]);
  const connection=kind==="remote"?m.connection:null;
  const places=connection?`<section class="story-call"><h2>两地连线</h2><p><span><small>${esc(m.author)}当时在</small><b>${esc(capsulePlaces.label(connection.author)||"地点待补")}</b></span><i aria-hidden="true">↔</i><span><small>对方当时在</small><b>${esc(capsulePlaces.label(connection.other)||"地点待补")}</b></span></p></section>`:"";
  const sounds=(m.recordings||[]).map(id=>{
    const item=data.recordings?.find(a=>a.id===id);
    if(!item)return "";
    return `<figure class="sound-card"><figcaption>${esc(item.filename)}</figcaption><audio controls preload="none" aria-label="${esc(item.filename)}" src="${audioUrl(id)}"></audio><div><small>${fileSize(item.size)}</small> <span data-audio-message role="status"></span> <button type="button" class="textbtn" data-retry-audio hidden>重试播放</button> <a href="${audioUrl(id)}?download=1" download>保存原录音</a></div></figure>`;
  }).join("");
  return `<div class="story-kind">${kindBadge(kind)}${location && (kind==="together"||kind==="daily")?`<span>${kind==="together"?"共同到访":"分享者所在城市"} · ${esc(location)}</span>`:""}</div>`+places+(sounds?`<section class="story-sounds"><h2>录音</h2>${sounds}</section>`:"");
}
function story(){const m=getStory(storyId);if(!m)return `<section class="page">${empty("这条回忆已被移除。")}${btn("time","查看时间轴")}</section>`;return `<article class="page story">${btn(previous,"返回"+({home:"封面",photos:"相册",time:"时间轴",globe:"地球"}[previous]||"时间轴"),"textbtn backlink","back")}<header class="story-heading">${meta(m)}<h1>${esc(m.title)}</h1></header><p class="storytext">${esc(m.body)}</p>${storyExtras(m)}<div class="storypics">${m.photos.map((p,i)=>`<button data-storyphoto="${i}" aria-label="查看第 ${i+1} 张大图">${pic(p,m.title)}</button>`).join("")}</div>${m.owner===data.user.id?`<div class="tools">${btn("edit","编辑回忆","secondary","pen")}${btn("delete","删除回忆","danger")}</div>`:""}</article>`}
let renderedPage="";
function render(){
 const pageKey=view==="story"?view+"/"+storyId:view;
 const turningPage=pageKey!==renderedPage;
 renderedPage=pageKey;
 clearSounds();
 globeControl?.destroy();globeControl=null;
 const nav=[["home","cover","封面"],["time","time","时间轴"],["photos","photos","相册"],["globe","globe","地球"]].map(([v,i,t])=>`<button data-act="${v}" ${v===(view==="story"?previous:view)?'aria-current="page"':""}>${I(i)}${t}</button>`).join("");
 root.innerHTML=`<header class="sitehead"><div class="wrapper headrow"><button class="brand" data-act="home"><span class="mark">${I("album")}</span>我们的时间胶囊</button><nav class="nav" aria-label="主导航">${nav}</nav><span class="private">${I("lock")}${isDemo?"虚构预览":"双人私享"}</span>${icoBtn("settings","gear","相册设置")}</div></header><main id="main" data-page="${view}" tabindex="-1" class="wrapper${turningPage?" page-turn":""}">${({home,time:timeline,photos:gallery,globe,story})[view]()}</main><footer class="foot wrapper"><span>我们的时间胶囊</span><span>${isDemo?"试阅相册 · 内容均为虚构":"两个人的私密相册"}</span></footer>`;
 attachGlobe();
}
function loadMap(){
 if(window.capsuleGlobe)return Promise.resolve(window.capsuleGlobe);
 if(!mapReady)mapReady=new Promise((resolve,reject)=>{
   const script=document.createElement("script");
   const fail=()=>{mapReady=null;script.remove();reject(Error("地图暂未加载。"));};
   script.src="/atlas.js";script.onload=()=>window.capsuleGlobe?resolve(window.capsuleGlobe):fail();script.onerror=fail;
   document.head.appendChild(script);
 });
 return mapReady;
}
async function attachGlobe(){
 if(view!=="globe")return;
 const canvas=$("#world");pickCity(cityKey,false);
 try{
   const map=await loadMap();if(!canvas.isConnected)return;
   globeControl?.destroy();globeControl=map.mount(canvas,atlasGroups,atlasGroups.find(g=>g.key===cityKey),key=>key.startsWith("route:")?pickRoute(atlasRoutes.find(r=>r.key===key)):pickCity(key),mapMode,capsuleCities,atlasRoutes);
   $("#map-note").textContent="拖动或双指缩放 · 点城市或红线看回忆";
 }catch(e){if(canvas.isConnected)$("#map-note").innerHTML=esc(e.message)+" "+btn("map-retry","重试","textbtn");}
}
function route(){const [v,id]=location.hash.slice(1).split("/");view=["home","time","photos","globe","story"].includes(v)?v:"home";storyId=id||"";render()}
function go(v,id=""){const hash="#"+v+(id?"/"+id:"");if(location.hash===hash)route();else location.hash=hash;window.scrollTo(0,0)}
window.addEventListener("hashchange",()=>{if(data)route()});
function close(){if(busy)return;clearPhoto();if(dlg.open)dlg.close();dlg.className="";dlg.innerHTML="";backupPlan=null}
function openDlg(title,content,klass=""){clearPhoto();dlg.className=klass;dlg.innerHTML=`<div class="modalhead"><h2 id="dlgtitle">${esc(title)}</h2>${icoBtn("close","close","关闭")}</div><div class="modalbody">${content}</div>`;dlg.setAttribute("aria-labelledby","dlgtitle");if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
dlg.addEventListener("cancel",e=>{e.preventDefault();close()});
dlg.addEventListener("click",e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});
const key=id=>"capsule-draft-"+data.user.id+"-"+id;
function stash(){
 if(!editor||!$("#memoryform"))return;
 const f=$("#memoryform");Object.assign(editor,{day:f.day.value,title:f.title.value,body:f.body.value});
 try{if(!isDemo)sessionStorage.setItem(key(editor.storage),JSON.stringify({id:editor.id,day:editor.day,title:editor.title,body:editor.body,revision:editor.revision,kind:editor.kind,storyPlaces:editor.storyPlaces,connection:editor.connection}))}catch{}
}
function cleanThumbs(x){for(const p of x?.list||[])if(p.preview?.startsWith("blob:"))URL.revokeObjectURL(p.preview)}
function draft(m){
 const storage=m?.id||"new";
 if(editor?.storage===storage&&editor.owner===data.user.id)return editor;
 cleanThumbs(editor);let local;
 try{if(!isDemo)local=JSON.parse(sessionStorage.getItem(key(storage))||"null")}catch{}
 const original={id:m?.id||uid(),owner:data.user.id,storage,day:m?.day||today(),title:m?.title||"",body:m?.body||"",revision:m?.revision||0,list:(m?.photos||[]).map(id=>({id,preview:displaySrc(id,"thumb"),detail:{...m.photoDetails?.[id]}})),sounds:(m?.recordings||[]).map(id=>({...data.recordings?.find(r=>r.id===id),id})),
   connection:{author:{...m?.connection?.author},other:{...m?.connection?.other}},kind:m?capsulePlaces.kindOf(m):"",storyPlaces:{together:{...m?.storyPlaces?.together},daily:{...m?.storyPlaces?.daily}},mutation:"",signature:""};
 if(local&&local.revision===original.revision)Object.assign(original,{id:local.id,day:local.day,title:local.title,body:local.body,connection:local.connection||original.connection,kind:local.kind??(local.callEnabled?"remote":original.kind),storyPlaces:local.storyPlaces||original.storyPlaces});
 return original;
}
const feedback='<p class="notice" id="error" role="alert"></p><div class="progress" id="progress" aria-live="polite"></div>';
const picker=(name,multiple)=>`<label class="picker">${I("image")}<b>${multiple?"选择照片":"选择封面照片"}</b><span class="hint">JPG、PNG、WebP，支持的浏览器也可转换 HEIC · 每张最多 12 MB${multiple?" · 最多 12 张":""}</span><input class="sr" type="file" id="${name}" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" ${multiple?"multiple":""}></label><div id="thumbs" class="thumbs"></div>`;
function thumbs(state){const el=$("#thumbs");if(el)el.innerHTML=state.list.map((p,i)=>`<figure><img src="${esc(p.preview)}" alt="已选照片 ${i+1}"><button type="button" data-remove="${i}" aria-label="移除第 ${i+1} 张照片">×</button></figure>`).join("");if(state===editor)photoFields(state);}
function photoFields(state){
 const target=$("#photoDetails");if(!target)return;
 target.innerHTML=state.list.map((p,i)=>{
   const d=p.detail||{},place=capsulePlaces.label(d);
   return `<details class="loc-fields"><summary>第 ${i+1} 张 · 拍摄地 <span data-caption="${i}">${esc(place||"未标注城市")}</span></summary><label class="field">照片拍摄城市<input data-place="${i}" value="${esc(place)}" maxlength="60" autocomplete="off" placeholder="搜索城市，或填写地名"></label><div class="loc-results" data-matches="${i}"></div><label class="field">拍摄时间（当地）<input data-taken="${i}" type="datetime-local" step="1" value="${esc(d.taken||"")}"></label></details>`;
 }).join("");
}
function bindCityFields(el,detailAt,changed=()=>{}){
 function setPlace(i,city,fillInput=false){
   const d=detailAt(i),input=el.querySelector(`[data-place="${i}"]`);
   d.cityId=city?.[0]||"";d.label=city?"":input.value.trim();if(fillInput&&city)input.value=city[1];
   const caption=el.querySelector(`[data-caption="${i}"]`);
   if(caption)caption.textContent=capsulePlaces.label(d)||"未标注城市";
   changed();
 }
 el.oninput=ev=>{
   const input=ev.target;
   if(input.hasAttribute("data-taken")){detailAt(input.dataset.taken).taken=capsulePlaces.time(input.value);return;}
   if(!input.hasAttribute("data-place"))return;
   const i=input.dataset.place,matches=capsulePlaces.suggestions(input.value);
   const exact=matches.filter(c=>[c[1],c[2]].some(v=>capsulePlaces.normalizeName(v)===capsulePlaces.normalizeName(input.value)));
   setPlace(i,exact.length===1?exact[0]:null);
   el.querySelector(`[data-matches="${i}"]`).innerHTML=matches.map(c=>`<button type="button" data-choice="${c[0]}" data-index="${i}">${esc(c[1])} · ${esc(capsulePlaces.regionName(c))}</button>`).join("");
 };
 el.onclick=ev=>{
   const b=ev.target.closest("[data-choice]");if(!b)return;
   const i=b.dataset.index;setPlace(i,capsulePlaces.byId.get(b.dataset.choice),true);
   el.querySelector(`[data-matches="${i}"]`).replaceChildren();
 };
}
async function scanSaved(){
 if(!editor||busy)return;
 working(true);let found=0,failures=0;
 try{
   for(const [i,p] of editor.list.entries()){
     const d=p.detail;if(!p.id||p.file||((d.cityId||d.label)&&d.taken))continue;
     progress(`正在读取第 ${i+1} 张照片`,i/editor.list.length);
     try{
       const res=await fetch(imageSrc(p.id),{cache:"no-store"});if(!res.ok)throw Error();
       const meta=await capsulePlaces.read(await res.blob());let changed=false;
       if(!d.taken&&meta.taken){d.taken=meta.taken;changed=true;}
       if(!d.cityId&&!d.label&&meta.cityId){d.cityId=meta.cityId;changed=true;}
       if(changed)found++;
     }catch{failures++;}
   }
   photoFields(editor);$("#error").textContent=(found?`已为 ${found} 张照片补全资料，保存回忆后同步。`:"没有读到可补全的拍摄资料，可手动填写。")+(failures?`有 ${failures} 张暂时无法下载，可重试。`:"");
 }finally{progress("",0);working(false);}
}
function kindEditor(e){
  const options=e.kind==="pending"?["pending",...atlasKinds]:atlasKinds;
  return `<section class="kind-editor"><label class="field">回忆类型<select id="memory-kind" name="kind" required><option value="" disabled ${!e.kind?"selected":""}>选择这段回忆的类型</option>${options.map(k=>`<option value="${k}" ${k===e.kind?"selected":""}>${capsulePlaces.kindNames[k]}</option>`).join("")}</select></label><div id="memory-locations"></div></section>`;
}
function locationFields(e){
  const host=$("#memory-locations");
  const fields=e.kind==="remote"?[["author","我当时的城市"],["other","对方当时的城市"]]:e.kind==="together"?[["together","我们共同到访的城市"]]:e.kind==="daily"?[["daily","分享者当时的城市"]]:[];
  const detail=k=>(e.kind==="remote"?e.connection:e.storyPlaces)[k];
  const hint={remote:"可以先填一方。选好两座不同城市后，地图会用红绳相连。",together:"只记录你们现实中一起到过的城市。",daily:"这条日常只记录分享者的位置。",pending:"旧回忆可以稍后分类，照片原有的拍摄地已保留。"}[e.kind];
  host.innerHTML=(hint?`<p class="hint">${hint}</p>`:"")+fields.map(([k,title])=>`<label class="field">${title}（选填）<input data-place="${k}" autocomplete="off" maxlength="60" value="${esc(capsulePlaces.label(detail(k)))}" placeholder="输入城市名"></label><div class="loc-results" data-matches="${k}"></div>`).join("");
  bindCityFields(host,detail,stash);
}
function soundList(e){
  const list=$("#recording-files");
  list.innerHTML=e.sounds.map((p,i)=>`<div class="sound-file"><span>${esc(p.filename)} <small>${fileSize(p.size)}</small></span><button class="textbtn" type="button" data-remove-sound="${i}" aria-label="移除录音 ${esc(p.filename)}">移除</button></div>`).join("");
}
function selectSounds(input,e){
  const files=Array.from(input.files);input.value="";
  if(e.sounds.length+files.length>3){showError(Error("每条回忆最多 3 段录音。"));return;}
  for(const f of files){
    if(!/\.m4a$/i.test(f.name)||!f.size||f.size>24*1024*1024){showError(Error("请选择非空的 .m4a 文件，每段最多 24 MB。"));return;}
  }
  e.sounds.push(...files.map(file=>({file,filename:file.name,size:file.size})));
  $("#error").textContent="";soundList(e);
}
function openEditor(m){
 editor=draft(m);const e=editor;
 openDlg(m?"编辑回忆":"记一件小事",`<form id="memoryform">${kindEditor(e)}<label class="field">发生日期<input type="date" name="day" required value="${esc(e.day)}"></label><label class="field">标题<input name="title" required maxlength="100" placeholder="给这一天起个名字" value="${esc(e.title)}"></label><label class="field">正文<textarea name="body" maxlength="12000" placeholder="写下你想留住的片刻…">${esc(e.body)}</textarea></label>${picker("photoFile",true)}<div class="atlas-details"><p class="hint">照片定位只用于标注拍摄地。点每张照片的资料可修改。不含拍摄时间的照片按回忆日期排列。</p><div id="photoDetails"></div>${m?.photos?.length?btn("scanSaved","从已存照片补读资料","secondary scan-old"):""}</div>${isDemo?"":`<label class="picker"><b>选择 M4A 录音</b><span class="hint">最多 3 段，每段 24 MB，可单独添加</span><input class="sr" id="recordingFile" type="file" multiple accept=".m4a,audio/mp4,audio/x-m4a"></label><div id="recording-files"></div>`}${feedback}<div class="actions">${btn("close","稍后再写")}<button class="primary" type="submit">保存回忆</button></div></form>`);
 thumbs(e);bindCityFields($("#photoDetails"),i=>e.list[i].detail);
 if(!isDemo){
   soundList(e);$("#recordingFile").onchange=ev=>selectSounds(ev.target,e);
 }
 locationFields(e);
 $("#memory-kind").onchange=ev=>{e.kind=ev.target.value;locationFields(e);stash();};
 $("#memoryform").addEventListener("input",stash);$("#memoryform").onsubmit=ev=>{ev.preventDefault();saveMemory()};
 $("#photoFile").onchange=ev=>selectFiles(ev.target,e,false);
}
function showError(error){const el=$("#error");if(el)el.textContent=error?.message||String(error);else notify(error?.message||String(error))}
function progress(text,value){const el=$("#progress");if(el){el.innerHTML=text?`<label>${esc(text)}<progress max="100" value="${Math.round(value*100)}"></progress></label>`:""}}
function working(flag){busy=flag;for(const el of dlg.querySelectorAll("button,input,textarea,select"))el.disabled=flag}
async function compatible(file){
 if(file.size>12*1024*1024)throw Error("照片超过 12 MB，请选择较小的副本。");
 if(!/heic|heif/i.test(file.type+" "+file.name))return file;
 const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();const cv=document.createElement("canvas");cv.width=img.naturalWidth;cv.height=img.naturalHeight;cv.getContext("2d").drawImage(img,0,0);const blob=await new Promise(resolve=>cv.toBlob(resolve,"image/jpeg",.9));if(!blob||blob.size>12*1024*1024)throw Error();return new File([blob],"photo.jpg",{type:"image/jpeg"})}catch{throw Error("这个浏览器无法转换这张 HEIC 照片。请从手机相册导出为 JPEG 后重试。")}finally{URL.revokeObjectURL(url)}
}
async function selectFiles(input,state,single){
 const files=Array.from(input.files);input.value="";if(!files.length)return;
 if(!single&&state.list.length+files.length>12){showError(Error("一条回忆最多可选 12 张照片。"));return}
 working(true);$("#error").textContent="";
 try{for(const [i,f] of files.entries()){if(!single)progress(`正在读取第 ${i+1} / ${files.length} 张照片的拍摄资料`,i/files.length);const detail=single?{}:await capsulePlaces.read(f);const file=await compatible(f);if(single){cleanThumbs(state);state.list=[]}state.list.push({file,preview:URL.createObjectURL(file),id:null,detail})}thumbs(state)}catch(e){thumbs(state);showError(e)}finally{progress("",0);working(false)}
}
async function uploadAll(state){
 for(const [i,p] of state.list.entries()){
  if(p.id)continue;
  const report=n=>progress(`正在上传第 ${i+1} / ${state.list.length} 张照片 · ${Math.round(n*100)}%`,n);
  report(0);const img=await api.upload(p.file,report);p.id=img.id;
 }
 return state.list.map(p=>p.id);
}
function mutation(state,body){const sig=JSON.stringify(body);if(state.signature!==sig){state.signature=sig;state.mutation=uid()}return {...body,mutation:state.mutation}}
async function saveMemory(){
 if(busy)return;stash();working(true);$("#error").textContent="";
 const e=editor;
 try{const photos=await uploadAll(e);
  for(const [i,p] of e.sounds.entries()){
    if(p.id)continue;
    const report=n=>progress(`正在上传录音 ${i+1} / ${e.sounds.length} · ${Math.round(n*100)}%`,n);
    report(0);p.id=(await api.upload(p.file,report,true)).id;
  }
  const body=mutation(e,{kind:e.kind,...(e.kind==="remote"?{connection:e.connection}:e.kind==="pending"?{}:{place:e.storyPlaces[e.kind]}),...(isDemo?{}:{recordings:e.sounds.map(p=>p.id)}),day:e.day,title:e.title,body:e.body,revision:e.revision,photos,photoDetails:Object.fromEntries(e.list.map(p=>[p.id,p.detail||{}]))});
  await api.write("/api/memory/"+e.id,body,"PUT");data=await api.read();try{sessionStorage.removeItem(key(e.storage))}catch{}cleanThumbs(e);editor=null;working(false);close();go("story",e.id);notify("这件小事已收好");
 }catch(err){showError(err);if(String(err.message).includes("过期"))for(const p of [...e.list,...e.sounds])if(p.file)p.id=null;$("#memoryform button[type=submit]").textContent="重试保存"}finally{working(false);progress("",0)}
}
function releaseHistory(){
 const entries=albumReleases.map(({version,title,changes,releasedAt},index)=>
   `<details class="release-entry"${index===0?" open":""}><summary><b>v${esc(version)}</b> ${esc(title)}<time datetime="${esc(releasedAt)}">${esc(releasedAt.slice(0,16).replace("T"," "))}</time></summary><ul>${changes.map(change=>`<li>${esc(change)}</li>`).join("")}</ul></details>`
 ).join("");
 return `<section class="settingblock"><details class="release-history"><summary><strong>版本更新记录</strong><span>当前 v${esc(albumReleases[0].version)}</span></summary><p class="hint release-clock">更新包时间 · 北京时间</p>${entries}</details></section>`;
}
function nicknameSection(){
 if(isDemo||!data.profiles)return "";
 const forms=data.profiles.map(p=>{
   const label=p.id===data.user.id?"我的昵称":"对方的昵称";
   return `<form class="nickname-form" data-id="${esc(p.id)}" data-revision="${p.revision}"><label class="field">${label}<input name="nickname" value="${esc(p.nickname)}" placeholder="${esc(p.defaultName)}" maxlength="48" autocomplete="off"></label><button class="secondary" type="submit">保存${label}</button><p class="nickname-status" role="status"></p></form>`;
 }).join("");
 return `<section class="settingblock"><h3>相册昵称</h3><p>时间轴和故事都会显示这个名字。最多 24 个字，留空恢复默认名字。</p>${forms}</section>`;
}
async function saveName(ev){
 ev.preventDefault();if(busy)return;
 const form=ev.currentTarget,input=form.elements.nickname,status=$(".nickname-status",form);
 const nickname=input.value.trim(),id=form.dataset.id;
 if([...nickname].length>24){status.textContent="昵称最多 24 个字。";return;}
 working(true);status.textContent="正在保存…";
 try{
   await api.write("/api/nickname",{id,nickname,revision:Number(form.dataset.revision),mutation:uid()},"PUT");
   data=await api.read();
   const saved=data.profiles.find(p=>p.id===id);
   if(saved){form.dataset.revision=saved.revision;input.value=saved.nickname;}
   $("#account-display").textContent=data.user.name;render();
   status.textContent="昵称已保存，以前的回忆也已更新。";
 }catch(error){status.textContent=error.message;}
 finally{working(false);}
}
function settings(){
 cleanThumbs(settingEditor);const s=data.settings;settingEditor={revision:s.revision,list:s.cover?[{id:s.cover,preview:displaySrc(s.cover,"thumb")}]:[],signature:"",mutation:""};
 openDlg("相册设置",`<form id="settingsform"><label class="field">在一起的日期<input type="date" name="since" max="${today()}" value="${esc(s.since)}"><span class="hint">当天算第 1 天，按北京时间更新。</span></label><label class="field">封面短句<input name="motto" maxlength="100" required value="${esc(s.motto)}"></label>${picker("coverFile",false)}${feedback}<div class="actions"><button class="primary" type="submit">保存设置</button></div></form>${nicknameSection()}<section class="settingblock"><h3>备份回忆</h3><p>下载文字、日期、作者、封面和照片。可以按月保存。</p>${btn("backup","导出备份")}</section><section class="settingblock"><h3>${isDemo?"试阅身份":"当前账号"}</h3><p><span id="account-display">${esc(data.user.name)}</span>${isDemo?" · 当前页面的试写仅在这次预览中保留。":" · 账号标识用于核对成员、标明作者及管理自己的回忆。"}</p>${!isDemo&&data.user.isOwner?btn("access","成员与权限","secondary","lock"):""} ${isDemo?btn("switch","切换到另一位试阅者"):'<form id="signout" method="post" action="/auth/logout"><button class="secondary" type="submit">退出登录</button></form>'}</section>${releaseHistory()}`);
 for(const form of dlg.querySelectorAll(".nickname-form"))form.onsubmit=saveName;
 thumbs(settingEditor);$("#coverFile").onchange=e=>selectFiles(e.target,settingEditor,true);
 $("#settingsform").onsubmit=async ev=>{ev.preventDefault();if(busy)return;const f=ev.target,state=settingEditor;working(true);$("#error").textContent="";
 try{const [cover]=await uploadAll(state);await api.write("/api/settings",mutation(state,{since:f.since.value,motto:f.motto.value,cover:cover||"",revision:state.revision}),"PUT");data=await api.read();working(false);close();render();notify("封面设置已保存")}catch(err){showError(err)}finally{working(false);progress("",0)}};
 if($("#signout"))$("#signout").onsubmit=()=>{try{for(const k of Object.keys(sessionStorage))if(k.startsWith("capsule-draft-"+data.user.id+"-"))sessionStorage.removeItem(k)}catch{}};
}
function memberPanel(state) {
  const content=state.email?
    `<p>第二位成员 <strong>${esc(state.email)}</strong></p><div class="tools"><button class="danger" type="button" id="revoke">撤销成员访问</button></div>`:
    `<form id="addmember"><p>目前只有你可以打开这本相册。</p><label class="field">第二位成员的常用邮箱<input type="email" name="email" required maxlength="254" autocomplete="off"></label><button class="primary" type="submit">添加到相册名单</button></form>`;
  openDlg("成员与权限",`${content}${feedback}<section class="settingblock"><h3>邮箱验证码</h3><p>保存后把相册网址发给她。她打开链接、填邮箱、输入邮件里的验证码，就能进入相册。</p><p>在本页移除邮箱即可撤销访问。原有回忆和照片会保留。</p></section>`);
  const commit=async email=>{
    if(busy)return;
    working(true);
    try{
      const updated=await api.write("/api/access",mutation(state,{email,revision:state.revision}),"PUT");
      working(false);memberPanel(updated);
      notify(email?"已添加，可以把相册网址发给她":"相册访问已撤销");
    }catch(error){showError(error)}finally{working(false)}
  };
  const form=$("#addmember");
  if(form)form.onsubmit=ev=>{ev.preventDefault();commit(form.elements.email.value)};
  if($("#revoke"))$("#revoke").onclick=()=>{
    openDlg("撤销成员访问？",`<p>${esc(state.email)} 将无法再打开相册或提交更改。现有回忆和照片会保留。</p>${feedback}<div class="actions">${btn("access","返回")}<button type="button" class="danger" id="confirmrevoke">确认撤销</button></div>`);
    $("#confirmrevoke").onclick=()=>commit("");
  };
}
async function manageAccess(){
  if(isDemo || !data.user.isOwner)return;
  openDlg("成员与权限",`<p id="loadingaccess">正在读取成员名单…</p>${feedback}`);
  const loading=$("#loadingaccess");
  try{const state=await jsonReq("/api/access");if(loading.isConnected)memberPanel(state)}
  catch(error){if(loading.isConnected){loading.textContent="暂时无法读取成员名单。";showError(error)}}
}
let openPhoto=null;
function clearPhoto(){
 if(!openPhoto)return;
 openPhoto.request?.abort();
 for(const url of openPhoto.urls)URL.revokeObjectURL(url);
 openPhoto=null;
}
function fileSize(n){return n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB";}
async function showPhoto(kind){
 const s=openPhoto;if(!s)return;
 s.request?.abort();
 const task=new AbortController();s.request=task;s.kind=kind;
 const current=()=>openPhoto===s && s.request===task;
 const message=$("#photo-message"),retry=$("#photo-retry"),signin=$("#photo-signin"),image=$("#display-photo");
 retry.hidden=true;signin.hidden=true;
 $("#photo-original").hidden=kind==="original";
 const original=kind==="original",buffer=original?s.original:capsulePhotoReader.fresh();
 const progress=bytes=>{
   const text=original&&s.size?"正在加载原图 · "+Math.min(100,Math.floor(bytes/s.size*100))+"%":"正在加载清晰预览…";
   if(current() && message.textContent!==text)message.textContent=text;
 };
 progress(buffer.bytes);
 try{
   let blob=original && s.size && buffer.bytes===s.size?new Blob(buffer.parts,{type:buffer.type}):null;
   if(!blob)blob=await capsulePhotoReader.read(original?imageSrc(s.id):displaySrc(s.id,"view"),buffer,original?s.size:0,task.signal,progress);
   if(!current())return;
   const url=URL.createObjectURL(blob);s.urls.push(url);
   const decoded=new Image();decoded.src=url;await decoded.decode();
   if(!current())return;
   image.src=url;image.hidden=false;
   message.textContent=original?"原图 · "+fileSize(blob.size):"";
 }catch(error){
   if(!current())return;
   if(original && buffer.bytes===s.size)Object.assign(buffer,capsulePhotoReader.fresh());
   const auth=error.status===401 || error.status===403;
   message.textContent=auth||error.status===404?error.message:
     (original && buffer.bytes?"下载中断，重试可从 "+fileSize(buffer.bytes)+" 处继续。":
      original?"原图暂未打开。":"清晰预览暂未打开，可重试或查看原图。");
   retry.hidden=auth || error.status===404;
   signin.hidden=error.status!==401;
 }finally{if(current())s.request=null;}
}
function viewer(list,index){
 light=list;lightIndex=index;const p=list[index];if(!p)return;
 const d=p.m.photoDetails?.[p.id]||{};
 const size=data.images.find(row=>row.id===p.id)?.size || 0;
 const photo=isDemo?pic(p.id,p.m.title):
   `<img id="display-photo" src="${esc(displaySrc(p.id,"thumb"))}" alt="${esc(p.m.title)}"><div class="photo-controls"><span id="photo-message" role="status"></span><button id="photo-retry" type="button" data-act="photo-retry" hidden>重试这张</button><button id="photo-original" type="button" data-act="photo-original">查看原图${size?" · "+fileSize(size):""}</button><a id="photo-signin" href="/login" hidden>重新登录</a></div>`;
 openDlg(p.m.title,`${photo}<p class="lightdetail">照片拍摄地 · ${esc(capsulePlaces.label(d)||"未标注城市")} · ${esc(d.taken?d.taken.replace("T"," ").slice(0,16)+" 拍摄":p.m.day+" 回忆日期")}</p><div class="lightbar">${icoBtn("prev","back","上一张")}<span>${index+1} / ${list.length}</span>${btn("source","对应的故事","textbtn","cover")}${icoBtn("next","chev","下一张")}</div>`,"lightbox");
 dlg.querySelector('[data-act="prev"]').disabled=index===0;dlg.querySelector('[data-act="next"]').disabled=index===list.length-1;
 if(!isDemo){
   openPhoto={id:p.id,size,kind:"view",urls:[],request:null,original:capsulePhotoReader.fresh()};
   showPhoto("view");
 }
}
function backup(){
 const months=[...new Set(data.memories.map(m=>m.day.slice(0,7)))];
 openDlg("导出备份",`<label class="field">回忆范围<select id="bmonth"><option value="">全部回忆</option>${months.map(m=>`<option>${esc(m)}</option>`).join("")}</select></label><p class="hint">每个 ZIP 含可直接阅读的文字和相册索引。照片和录音较多时会分卷，请下载所有分卷并解压到同一文件夹。</p><div class="tools" id="parts"></div>${feedback}`);
 const update=()=>{backupPlan=capsuleZip.plan(data,$("#bmonth").value,capsulePlaces.byId);$("#parts").innerHTML=backupPlan.parts.map((_,i)=>btn("zip-"+i,backupPlan.parts.length===1?"下载 ZIP":`下载第 ${i+1} / ${backupPlan.parts.length} 卷`,"primary")).join("")};$("#bmonth").onchange=update;update();
}
async function download(i){
 if(busy||!backupPlan)return;working(true);
 try{const plan=backupPlan;const blob=await capsuleZip.build(plan,i,imageSrc,(a,n)=>progress(`正在打包附件 ${a} / ${n}`,a/n));const a=document.createElement("a");const url=URL.createObjectURL(blob);a.href=url;a.download=`我们的时间胶囊-${plan.manifest.month||"全部"}-${today()}-${i+1}.zip`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),90000);notify("备份已生成")}catch(err){showError(err)}finally{working(false);progress("",0)}
}
async function act(a){
 if(busy)return;
 if(["home","time","photos","globe"].includes(a)){close();go(a);return}
 if(a==="close"){stash();close();return}
 if(a==="new"){if(view!=="story")previous=view;openEditor(null);return}
 if(a==="settings"){settings();return}
 if(a==="cover-retry"){
   const img=$("[data-cover-photo]");if(img){$("[data-act=cover-retry]").hidden=true;img.src=img.src;}return;
 }
 if(a==="photo-retry" && openPhoto){await showPhoto(openPhoto.kind);return;}
 if(a==="photo-original" && openPhoto){await showPhoto("original");return;}
 if(a==="access"){await manageAccess();return}
 if(a==="map-flat"||a==="map-globe"){
   mapMode=a==="map-flat"?"flat":"globe";globeControl?.setMode(mapMode);
   root.querySelectorAll(".map-switch button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.act===a)));return;
 }
 if(a==="map-retry"){await attachGlobe();return;}
 if(a==="zoom-in"||a==="zoom-out"){globeControl?.zoom(a==="zoom-in"?1.6:1/1.6);return}
 if(a==="back-map"){$("#world")?.focus({preventScroll:true});$(".globe-stage")?.scrollIntoView({block:"center"});return}
 if(a==="scanSaved"){await scanSaved();return}
 if(a==="edit"){openEditor(getStory(storyId));return}
 if(a==="delete"){openDlg("删除这条回忆？",`<p>《${esc(getStory(storyId).title)}》和它附带的照片、录音会一起移除。</p>${feedback}<div class="actions">${btn("close","保留回忆")}${btn("confirmDelete","确认删除","danger")}</div>`);return}
 if(a==="confirmDelete"){const m=getStory(storyId);working(true);try{await api.write("/api/memory/"+m.id,{revision:m.revision,mutation:uid()},"DELETE");data=await api.read();working(false);close();go("time");notify("回忆已删除")}catch(err){showError(err)}finally{working(false)}return}
 if(a==="prev"&&lightIndex>0)viewer(light,lightIndex-1);
 if(a==="next"&&lightIndex+1<light.length)viewer(light,lightIndex+1);
 if(a==="source"){const m=light[lightIndex].m;if(view!=="story")previous=view;close();go("story",m.id)}
 if(a==="backup")backup();
 if(a.startsWith("zip-"))await download(Number(a.slice(4)));
 if(a==="switch"&&isDemo){cleanThumbs(editor);editor=null;api.switch();data=await api.read();close();render();notify("正在以"+data.user.name+"试阅")}
 if(a==="reload")location.reload();
}
document.addEventListener("error",ev=>{
 const img=ev.target;
 if(img instanceof HTMLAudioElement){
   const card=img.closest(".sound-card");if(!card)return;
   const button=card.querySelector("[data-retry-audio]"),message=card.querySelector("[data-audio-message]");
   const format=[3,4].includes(img.error?.code);
   button.hidden=false;button.dataset.compat=format?"1":"";
   button.textContent=format?"兼容播放":"重试播放";
   message.textContent=format?"当前浏览器需要兼容播放。":"录音加载中断。";return;
 }
 if(!(img instanceof HTMLImageElement)||!img.matches("[data-small-photo],[data-cover-photo]"))return;
 if(!img.dataset.retried){
   img.dataset.retried="1";
   setTimeout(()=>{if(img.isConnected)img.src=img.src;},1200);
 }else if(img.hasAttribute("data-cover-photo")){
   const retry=$("[data-act=cover-retry]");if(retry)retry.hidden=false;
 }else{img.alt="预览暂未加载，点开查看照片";}
},true);
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b||busy)return;
 if(b.hasAttribute("data-route")){pickRoute(atlasRoutes[Number(b.dataset.route)]);return}
 if(b.hasAttribute("data-city")){pickCity(atlasGroups[Number(b.dataset.city)].key);return}
 if(b.hasAttribute("data-retry-audio")){const card=b.closest(".sound-card"),audio=card.querySelector("audio");if(b.dataset.compat){playCompatible(card,b);return;}b.hidden=true;audio.load();audio.play().catch(()=>{b.hidden=false});return}
 if(b.hasAttribute("data-capture-city")){viewer(captureGroups[Number(b.dataset.captureCity)].photos,0);return}
 if(b.hasAttribute("data-map-kind")){atlasFilter=b.dataset.mapKind;render();root.querySelector(`[data-map-kind="${atlasFilter}"]`)?.focus({preventScroll:true});return}
 if(b.dataset.act){act(b.dataset.act).catch(showError);return}
 if(b.dataset.story){previous=view;go("story",b.dataset.story)}
 if(b.hasAttribute("data-gallery"))viewer(photoList(),Number(b.dataset.gallery));
 if(b.hasAttribute("data-storyphoto")){const m=getStory(storyId);viewer(m.photos.map(id=>({id,m})),Number(b.dataset.storyphoto))}
 if(b.hasAttribute("data-remove-sound")){editor.sounds.splice(Number(b.dataset.removeSound),1);soundList(editor);return;}
 if(b.hasAttribute("data-remove")){const state=$("#memoryform")?editor:settingEditor;const [p]=state.list.splice(Number(b.dataset.remove),1);if(p?.preview?.startsWith("blob:"))URL.revokeObjectURL(p.preview);thumbs(state)}
});
document.addEventListener("keydown",e=>{if(dlg.open&&dlg.classList.contains("lightbox")){if(e.key==="ArrowLeft")act("prev");if(e.key==="ArrowRight")act("next")}});
window.addEventListener("pageshow",ev=>{if(ev.persisted&&!isDemo)location.reload()});
async function init(){try{data=await api.read();route()}catch(err){root.innerHTML=`<main class="loading"><h1>相册暂未打开</h1><p>${esc(err.message)}</p>${btn("reload","重试")}</main>`}}
init();
})();
