import { DurableObject } from "cloudflare:workers";
import { emailOf, loginAction, loginPage, loginStyle, sessionEmail } from "./login.mjs";
import { api } from "./service.mjs";
import { member } from "./profiles.mjs";
export { PrivatePhoto } from "./photo-media.mjs";
import { shell, css, client, atlas, audioCompat, cover, migrations } from "./resources.mjs";

const privateHeaders={
  "Cache-Control":"private, no-store, max-age=0",
  "Vary":"Cookie",
  "Referrer-Policy":"same-origin",
  "X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow",
  "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'"
};
function privateResponse(res,decoder=false) {
  const headers=new Headers(res.headers);
  for(const [name,value] of Object.entries(privateHeaders)) {
    if(name==="Cache-Control" && (res.ok || res.status===304) && res.headers.has("ETag")) {
      headers.set(name,"private, no-cache, must-revalidate");
    } else headers.set(name,value);
  }
  if(decoder&&res.ok)headers.set("Content-Security-Policy","default-src 'none'; script-src 'wasm-unsafe-eval'");
  return new Response(res.body,{status:res.status,headers});
}
function reject(request,status,message){
  return privateResponse(Response.json({error:message},{status}));
}
export default {
  async fetch(request,env){
    try {
      if(!emailOf(env.OWNER_EMAIL) || !env.DESCOPE_PROJECT_ID)
        return reject(request,503,"相册主人尚未完成邮箱登录配置。");
      const album=env.ALBUM.get(env.ALBUM.idFromName("main"));
      return privateResponse(await album.fetch(request),new URL(request.url).pathname==="/audio-compat.js");
    } catch {return reject(request,503,"相册暂时无法连接，请稍后再试。")}
  }
};
export class Album extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.db=ctx.storage.sql;
    ctx.storage.transactionSync(()=>{
      this.db.exec("CREATE TABLE IF NOT EXISTS schema_versions (version INTEGER PRIMARY KEY)");
      for(let i=0;i<migrations.length;i++){
        if(this.db.exec("SELECT 1 FROM schema_versions WHERE version=?",i+1).toArray().length)continue;
        for(const sql of migrations[i])this.db.exec(sql);
        this.db.exec("INSERT INTO schema_versions VALUES(?)",i+1);
      }
    });
  }
  async fetch(request){
    const owner=emailOf(this.env.OWNER_EMAIL);
    const path=new URL(request.url).pathname;
    try {
      if(request.method==="GET" && path==="/login.css")return new Response(loginStyle,{headers:{"Content-Type":"text/css; charset=utf-8"}});
      if(request.method==="GET" && path==="/login")return loginPage();
      if(path.startsWith("/auth/"))return await loginAction(path,request,this.db,this.env,owner,this.ctx);
      const email=await sessionEmail(request,this.db,owner);
      if(!email){
        if(request.method==="GET" && path==="/")return loginPage();
        return reject(request,401,"请用受邀邮箱重新登录相册。");
      }
      const user=await member(email,owner,this.db);
      if(request.method==="GET"){
        const assets={"/":[shell,"text/html"],"/album.css":[css,"text/css"],"/album.js":[client,"text/javascript"],"/atlas.js":[atlas,"text/javascript"],"/audio-compat.js":[audioCompat,"text/javascript"]};
        if(Object.hasOwn(assets,path)){const [body,mime]=assets[path];return new Response(body,{headers:{"Content-Type":mime+"; charset=utf-8"}})}
        if(path==="/cover.jpg")return new Response(Uint8Array.from(atob(cover),c=>c.charCodeAt(0)),{headers:{"Content-Type":"image/jpeg"}});
      }
      const photo=id=>this.env.PHOTOS.get(this.env.PHOTOS.idFromName(id));
      return await api(request,{db:this.db,owner,photo},this.ctx,user,path);
    }catch(e){return reject(request,e.status||500,e.status?e.message:"操作暂未完成，请重试。")}
  }
}
