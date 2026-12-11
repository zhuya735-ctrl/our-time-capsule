import {editableProfiles,saveNickname} from "./profiles.mjs";
import {bounded} from "./request-body.mjs";
import {recordingName,recordingLimit} from "./recordings.mjs";
import {serveOriginal,servePhoto} from "./photo-media.mjs";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const photoRef = "EXISTS(SELECT 1 FROM memories m, json_each(m.photos) p WHERE p.value=images.id) OR EXISTS(SELECT 1 FROM settings s WHERE s.cover=images.id)";
const audioRef = "EXISTS(SELECT 1 FROM memories m,json_each(m.recordings) a WHERE a.value=images.id)";
const anyRef = "("+photoRef+") OR ("+audioRef+")";
const DEFAULT = {since:"", motto:"我们把普通的日子，留给以后慢慢看。",cover:"",revision:0};
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const json=(data,status=200)=>Response.json(data,{status});
const normalize=s=>String(s||"").trim().toLowerCase();
export const dayOK=s=>typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && s>="0001-01-01" && Number.isFinite(Date.parse(s+"T00:00:00Z")) && new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
function cleanText(s,limit){if(typeof s!=="string"||s.length>limit)fail(400,"文字长度超出限制。");return s.trim()}
function detailsFor(photos, incoming, old) {
  const previous = JSON.parse(old?.photo_details || "{}");
  if (incoming !== undefined && (!incoming || typeof incoming !== "object" || Array.isArray(incoming) || Object.keys(incoming).some(id=>!photos.includes(id))))
    fail(400,"照片资料与这条回忆不匹配。");
  const result = {};
  for (const id of photos) {
    const d=(incoming === undefined ? previous : incoming)[id];
    if (d === undefined) continue;
    if (!d || typeof d !== "object" || Array.isArray(d)) fail(400,"照片资料有误。");
    const cityId=d.cityId??"", label=cleanText(d.label??"",60), taken=d.taken??"";
    if (typeof cityId!=="string" || (cityId && !/^\d{1,14}$/.test(cityId)) || (cityId && label))
      fail(400,"请选择一座城市。");
    if (typeof taken!=="string" || (taken && (!dayOK(taken.slice(0,10)) || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(taken))))
      fail(400,"请检查照片的拍摄时间。");
    if(cityId || label || taken) result[id]={cityId,label,taken};
  }
  return JSON.stringify(result);
}
function packCity(place){
  if(place==null)return null;
  if(typeof place!=="object"||Array.isArray(place))fail(400,"请检查城市。");
  const cityId=place.cityId??"",label=cleanText(place.label??"",60);
  if(typeof cityId!=="string" || (cityId && !/^\d{1,14}$/.test(cityId)))fail(400,"请检查城市。");
  return cityId||label?{cityId,label}:null;
}
function packConnection(value){
  if(value===null)return null;
  if(!value || typeof value!=="object" || Array.isArray(value))fail(400,"请检查通话地点。");
  const author=packCity(value.author),other=packCity(value.other);
  return author||other?JSON.stringify({author,other}):null;
}
function inspect(data){
  const match=(...bytes)=>bytes.every((v,i)=>data[i]===v);
  if(match(255,216,255))return "image/jpeg";
  if(match(137,80,78,71,13,10,26,10))return "image/png";
  if(match(82,73,70,70)&&String.fromCharCode(...data.slice(8,12))==="WEBP")return "image/webp";
  fail(415,"请选择 JPG、PNG 或 WebP 照片。");
}
async function sweep(env){
  const cutoff=Date.now()-48*3600000;
  env.db.exec("UPDATE images SET retiring=1 WHERE id IN(SELECT id FROM images WHERE retiring=0 AND created<? AND NOT ("+anyRef+") LIMIT 12)",cutoff);
  const retired=env.db.exec("SELECT id FROM images WHERE retiring=1 LIMIT 12").toArray();
  await eraseFiles(env,retired);
}
async function retireRemoved(env,ids) {
  if(!ids.length) return;
  const retired=env.db.exec("UPDATE images SET retiring=1 WHERE id IN (SELECT value FROM json_each(?)) AND NOT ("+anyRef+") RETURNING id",JSON.stringify(ids)).toArray();
  await eraseFiles(env,retired);
}
async function eraseFiles(env,rows) {
  for(const {id} of rows) {
    await env.photo(id).erase();
    env.db.exec("DELETE FROM images WHERE id=? AND retiring=1",id);
  }
}
export async function api(req,env,ctx,user,path){
  const db=env.db;
  const one=(sql,...args)=>db.exec(sql,...args).toArray()[0];
  const run=(sql,...args)=>({meta:{changes:db.exec(sql,...args).rowsWritten}});
  if (path==="/api/access") {
    if (!user.isOwner) fail(403,"只有相册主人可以管理成员。");
    if (req.method==="GET"){
      return json(await one("SELECT email,revision FROM partner_access WHERE id=1") || {email:"",revision:0});
    }
    if (req.method!=="PUT") fail(405,"不支持此操作。");
  }
  // All album metadata lives in the same strongly consistent SQLite object.
  if(req.method==="GET" && path==="/api/album"){
    const settings=one("SELECT since,motto,cover,revision FROM settings WHERE id=1") || DEFAULT;
    const rows=db.exec("SELECT m.id,m.owner,COALESCE(NULLIF(n.nickname,''),m.author) AS author,m.day,m.title,m.body,m.photos,m.photo_details,m.recordings,m.call_places,m.memory_kind AS kind,m.story_places,m.revision,m.created FROM memories m LEFT JOIN display_names n ON n.user_id=m.owner ORDER BY m.day DESC,m.created DESC,m.id DESC").toArray();
    const images=db.exec("SELECT id,mime,size FROM images WHERE retiring=0 AND id IN (SELECT p.value FROM memories m,json_each(m.photos) p UNION ALL SELECT cover FROM settings)").toArray();
    const recordings=db.exec("SELECT id,mime,size,filename FROM images WHERE retiring=0 AND mime='audio/mp4' AND id IN (SELECT a.value FROM memories m,json_each(m.recordings) a)").toArray();
    return json({user,profiles:await editableProfiles(db,user),settings,memories:rows.map(({photo_details,call_places,story_places,...r})=>({...r,photos:JSON.parse(r.photos),photoDetails:JSON.parse(photo_details),recordings:JSON.parse(r.recordings),storyPlaces:JSON.parse(story_places),connection:JSON.parse(call_places)})),images,recordings});
  }
  if(req.method==="GET" && path.startsWith("/media/")){
    const id=path.slice(7);if(!uuidPattern.test(id))fail(404,"照片不存在。");
    const row=await one("SELECT mime,size FROM images WHERE id=? AND retiring=0 AND ("+photoRef+")",id);
    if(!row)fail(404,"照片已移除。");
    return servePhoto(req,env.photo(id),id,row);
  }
  if((req.method==="GET" || req.method==="HEAD") && path.startsWith("/recordings/")){
    const id=path.slice(12);
    if(!uuidPattern.test(id))fail(404,"录音不存在。");
    const row=await one("SELECT mime,size,filename FROM images WHERE id=? AND mime='audio/mp4' AND retiring=0 AND ("+audioRef+")",id);
    if(!row)fail(404,"录音已移除。");
    return serveOriginal(req,env.photo(id),row);
  }
  if(!["PUT","POST","DELETE"].includes(req.method))fail(404,"页面不存在。");
  if(req.headers.get("origin")!==new URL(req.url).origin || req.headers.get("x-capsule-write")!=="1")fail(403,"请从相册页面提交更改。");
  if(req.method==="POST"&&path==="/api/upload"){
    const bytes=await bounded(req,12*1024*1024);const mime=inspect(bytes),id=crypto.randomUUID();
    await env.photo(id).save(bytes);
    try{await run("INSERT INTO images(id,owner,mime,size,created,retiring) VALUES(?,?,?,?,?,0)",id,user.id,mime,bytes.length,Date.now())}
    catch(e){await env.photo(id).erase();throw e}
    ctx.waitUntil(sweep(env).catch(()=>{}));return json({id,mime,size:bytes.length},201);
  }
  if(req.method==="POST" && path==="/api/recordings"){
    const filename=recordingName(req.headers.get("x-capsule-filename"));
    if(!filename)fail(415,"请选择 .m4a 录音文件。");
    if(!req.body)fail(400,"没有收到录音。");
    if(Number(req.headers.get("content-length"))>recordingLimit)fail(413,"每段录音最多 24 MB。");
    const id=crypto.randomUUID(),obj=env.photo(id);
    try{
      const result=await obj.saveRecording(req.body);
      if(result.error)fail(result.error,result.message);
      await run("INSERT INTO images(id,owner,mime,size,created,filename) VALUES(?,?,'audio/mp4',?,?,?)",id,user.id,result.size,Date.now(),filename);
      ctx.waitUntil(sweep(env).catch(()=>{}));return json({id,mime:"audio/mp4",size:result.size,filename},201);
    }catch(error){await obj.erase();throw error;}
  }
  let body;try{body=JSON.parse(new TextDecoder().decode(await bounded(req,100000)))}catch(e){if(e.status)throw e;fail(400,"资料格式有误。")}
  if(!body||!Number.isSafeInteger(body.revision)||body.revision<0||!uuidPattern.test(body.mutation))fail(400,"请刷新后重试。");
  if (path==="/api/nickname" && req.method==="PUT") {
    await saveNickname(db,user,body,fail);
    return json({ok:true});
  }
  if (path==="/api/access"){
    if (typeof body.email!=="string") fail(400,"请填写对方用于登录相册的邮箱。");
    const email=normalize(body.email);
    if (email && (email===env.owner || email.length>254 || !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)))
      fail(400,"请填写第二位成员用于登录相册的邮箱。");
    const state=await one("SELECT email,revision,mutation FROM partner_access WHERE id=1") || {email:"",revision:0};
    const changed=()=>fail(409,"访问名单已更新，请重新打开成员管理。");
    if (state.revision!==body.revision) {
      if (state.mutation===body.mutation && state.email===email) return json({email,revision:state.revision});
      changed();
    }
    if (state.email===email) return json({email,revision:state.revision});
    if (email && state.email) fail(409,"相册只能添加一位成员。请先撤销现有成员的权限。");
    const revision=state.revision+1;
    const saved=await run(
      "INSERT INTO partner_access(id,email,revision,mutation) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email,revision=excluded.revision,mutation=excluded.mutation WHERE partner_access.revision=?",
      email,revision,body.mutation,state.revision
    );
    if (!saved.meta.changes) {
      const after=await one("SELECT mutation FROM partner_access WHERE id=1");
      if (after?.mutation!==body.mutation) changed();
    }
    return json({email,revision});
  }
  const conflict=()=>fail(409,"内容已在另一台设备更新，请重新打开后再编辑。草稿仍保留在本页。");
  const ownedFiles=type=>"NOT EXISTS(SELECT 1 FROM json_each(?) n WHERE NOT EXISTS(SELECT 1 FROM images i WHERE i.id=n.value AND i.owner=? AND i.retiring=0 AND "+type+"))";
  const imageGuard=ownedFiles("i.mime IN ('image/jpeg','image/png','image/webp')");
  const attachmentGuard=imageGuard+" AND "+ownedFiles("i.mime='audio/mp4'");
  if(path==="/api/settings"&&req.method==="PUT"){
    const old=await one("SELECT * FROM settings WHERE id=1")||DEFAULT;
    if(old.mutation===body.mutation)return json({ok:true});
    if(old.revision!==body.revision)conflict();
    if(body.since!==""&&(!dayOK(body.since)||body.since>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai"}).format(new Date())))fail(400,"请选择今天或更早的纪念日。");
    const motto=cleanText(body.motto,100),cover=body.cover;
    if(!motto || (cover!==""&&!uuidPattern.test(cover)))fail(400,"请填写封面短句并检查封面照片。");
    const args=[body.since,motto,cover,body.revision+1,body.mutation,JSON.stringify(cover&&old.cover!==cover?[cover]:[]),user.id,body.revision];
    const saved=await run("INSERT INTO settings(id,since,motto,cover,revision,mutation) SELECT 1,?,?,?,?,? WHERE "+imageGuard+" ON CONFLICT(id) DO UPDATE SET since=excluded.since,motto=excluded.motto,cover=excluded.cover,revision=excluded.revision,mutation=excluded.mutation WHERE settings.revision=?",...args);
    if(!saved.meta.changes){
      const after=await one("SELECT mutation FROM settings WHERE id=1");if(after?.mutation!==body.mutation)conflict();
    }
    if(old.cover && old.cover!==cover)ctx.waitUntil(retireRemoved(env,[old.cover]).catch(()=>{}));
    return json({ok:true});
  }
  const id=path.startsWith("/api/memory/")?path.slice(12):"";
  if(!uuidPattern.test(id))fail(404,"回忆不存在。");
  const old=await one("SELECT * FROM memories WHERE id=?",id);
  if(old&&old.owner!==user.id)fail(403,"只有作者可以修改这条回忆。");
  if(req.method==="DELETE"){
    if(!old)return json({ok:true});
    const result=await run("DELETE FROM memories WHERE id=? AND owner=? AND revision=?",id,user.id,body.revision);
    if(!result.meta.changes)conflict();
    ctx.waitUntil(retireRemoved(env,[...JSON.parse(old.photos),...JSON.parse(old.recordings)]).catch(()=>{}));return json({ok:true});
  }
  if(req.method!=="PUT")fail(405,"不支持此操作。");
  if(old?.mutation===body.mutation)return json({ok:true});
  if((old?.revision||0)!==body.revision)conflict();
  const title=cleanText(body.title,100),story=cleanText(body.body,12000),photos=body.photos;
  if(!title||!dayOK(body.day)||!Array.isArray(photos)||photos.length>12||new Set(photos).size!==photos.length||photos.some(p=>!uuidPattern.test(p)))fail(400,"请检查标题、日期和照片。");
  const recordings=body.recordings===undefined?JSON.parse(old?.recordings || "[]"):body.recordings;
  if(!Array.isArray(recordings)||recordings.length>3||new Set(recordings).size!==recordings.length||recordings.some(id=>typeof id!=="string"||!uuidPattern.test(id)))
    fail(400,"每条回忆最多 3 段录音。");
  const p=JSON.stringify(photos),a=JSON.stringify(recordings),details=detailsFor(photos,body.photoDetails,old);
  const call=body.connection===undefined||(body.kind!==undefined&&body.kind!=="remote")?(old?.call_places ?? null):packConnection(body.connection);
  const formerKind=old?.memory_kind;
  const legacyKind=(formerKind && formerKind!=="pending")?formerKind:call?"remote":"pending";
  const kind=body.kind===undefined?legacyKind:body.kind;
  if(!["together","remote","daily","pending"].includes(kind) || (body.kind==="pending" && (!old || old.memory_kind!=="pending")))fail(400,"请选择回忆类型。");
  const places=JSON.parse(old?.story_places||"{}");
  if((kind==="together"||kind==="daily") && body.place!==undefined)places[kind]=packCity(body.place);
  const savedPlaces=JSON.stringify(places);
  const result=old?await run("UPDATE memories SET day=?,title=?,body=?,photos=?,photo_details=?,recordings=?,call_places=?,memory_kind=?,story_places=?,revision=revision+1,mutation=? WHERE id=? AND owner=? AND revision=? AND "+attachmentGuard,body.day,title,story,p,details,a,call,kind,savedPlaces,body.mutation,id,user.id,body.revision,p,user.id,a,user.id)
    :await run("INSERT INTO memories(id,owner,author,day,title,body,photos,photo_details,recordings,call_places,memory_kind,story_places,revision,mutation,created) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,1,?,? WHERE "+attachmentGuard+" ON CONFLICT(id) DO NOTHING",id,user.id,user.defaultName,body.day,title,story,p,details,a,call,kind,savedPlaces,body.mutation,Date.now(),p,user.id,a,user.id);
  if(!result.meta.changes){const latest=await one("SELECT mutation,owner,revision FROM memories WHERE id=?",id);if(latest?.owner===user.id&&latest.mutation===body.mutation)return json({ok:true});if(!latest||latest.revision===body.revision)fail(409,"附件可能已过期，请重新选择后再保存。");conflict()}
  if(old){
    const removed=[...JSON.parse(old.photos).filter(id=>!photos.includes(id)),...JSON.parse(old.recordings).filter(id=>!recordings.includes(id))];
    ctx.waitUntil(retireRemoved(env,removed).catch(()=>{}));
  }
  return json({ok:true});
}
