import assert from "node:assert/strict";
import {localRuntime} from "./helpers/local-album.mjs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {unzipSync} from "fflate";
import {randomUUID as uuid} from "node:crypto";
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"capsule-integration-"));
const origin="https://capsule.test";
const accounts={a:"a@example.test",b:"b@example.test",other:"uninvited@example.test"};
const project="PIntegrationFixtureOnly";
const codes = new Map();
const {randomInt} = await import("node:crypto");
const opts={
 modules:true,scriptPath:"dist/worker.mjs",compatibilityDate:"2026-05-15",
 durableObjects:{ALBUM:{className:"Album",useSQLite:true},PHOTOS:{className:"PrivatePhoto",useSQLite:true}},
 resourcePersistencePath:temp,bindings:{OWNER_EMAIL:accounts.a,DESCOPE_PROJECT_ID:project},cf:false,
 async outboundService(req){
   const u=new URL(req.url);
   assert.equal(u.origin,"https://api.descope.com");assert.equal(req.headers.get("Authorization"),"Bearer "+project);
   const {loginId,code}=await req.json();
   if(u.pathname==="/v1/auth/otp/signup-in/email"){
     codes.set(loginId,String(randomInt(100000,1000000)));return Response.json({});
   }
   assert.equal(u.pathname,"/v1/auth/otp/verify/email");
   if(!codes.has(loginId)||codes.get(loginId)!==code)return Response.json({}, {status:401});
   codes.delete(loginId);
   return Response.json({sessionJwt:"provider-session",user:{email:loginId,verifiedEmail:true,test:false}});
 }
};
const previousBuild=process.env.CAPSULE_PREVIOUS_WORKER;
let runtime=localRuntime(previousBuild?{...opts,modulesRoot:path.dirname(path.resolve(previousBuild)),scriptPath:path.resolve(previousBuild)}:opts);
const sessions={};
const challengePages={};
const dispatch=(actor,p,method="GET",body=null,extra={})=>runtime.dispatchFetch(origin+p,{method,redirect:"manual",headers:{cookie:sessions[actor]||"",...(method==="GET"?{}:{"origin":origin,"x-capsule-write":"1"}),...extra},...(body!==null?{body:Buffer.isBuffer(body)||typeof body==="string"?body:JSON.stringify(body)}:{})});
const form=(actor,path,data,cookie="")=>dispatch(actor,path,"POST",new URLSearchParams(data).toString(),{"content-type":"application/x-www-form-urlencoded",cookie});
async function login(actor){
 const email=accounts[actor];
 const challenge=await ok(form(actor,"/auth/send",{email}),200);
 challengePages[actor]=challenge.clone();
 const challengeCookie=challenge.headers.get("set-cookie").split(";")[0];
 for(let tries=0; !codes.has(email) && tries<100; tries++)
   await new Promise(resolve=>setTimeout(resolve,10));
 const code=codes.get(email);
 assert.ok(code,"The simulated provider should have received the send request");
 await ok(form(actor,"/auth/verify",{email,code}),401);
 await ok(form(actor,"/auth/verify",{email,code:"000000"},challengeCookie),401);
 const verified=await ok(form(actor,"/auth/verify",{email,code},challengeCookie),303);
 const session=verified.headers.getSetCookie().find(v=>v.startsWith("__Host-capsule_session="));
 assert.match(session,/HttpOnly/); assert.match(session,/Secure/);
 sessions[actor]=session.split(";")[0];
 await ok(form(actor,"/auth/verify",{email,code},challengeCookie),401);
}
async function ok(r,status){const res=await r;assert.equal(res.status,status,await res.clone().text().then(t=>t.slice(0,200)));return res}
const snap=async actor=>(await ok(dispatch(actor,"/api/album"),200)).json();
const art=await fs.readFile("tests/shore.jpg");
const upload=async actor=>(await ok(dispatch(actor,"/api/upload","POST",art),201)).json();
const change=(over={})=>({day:"2025-01-03",title:"测试回忆",body:"一段虚构的文字",photos:[],revision:0,mutation:uuid(),...over});
try{
 if(previousBuild){
   await login("a");const oldPicture=await upload("a"),oldPath="/api/memory/"+uuid();
   await ok(dispatch("a",oldPath,"PUT",change({photos:[oldPicture.id]})),200);
   assert.equal((await snap("a")).memories[0].photoDetails,undefined);
   await runtime.dispose();runtime=localRuntime(opts);
   const upgraded=(await snap("a")).memories[0];
   assert.deepEqual(upgraded.photoDetails,{});
   assert.deepEqual(upgraded.photos,[oldPicture.id]);assert.equal(upgraded.revision,1);
   assert.deepEqual(Buffer.from(await (await ok(dispatch("a","/media/"+oldPicture.id),200)).arrayBuffer()),art);
   await ok(dispatch("a",oldPath,"DELETE",change({revision:1})),200);
   console.log("PASS database created by the preceding release survives upgrade, existing session, memory and image retained.");
 }
 await ok(dispatch(null,"/api/album","GET",null,{"Cf-Access-Authenticated-User-Email":accounts.a,"oai-authenticated-user-email":accounts.a}),401);
 const unknownEmail = await ok(form("other","/auth/send",{email:accounts.other}),200);
 assert.equal(codes.has(accounts.other),false);
 await ok(form("other","/auth/verify",{email:accounts.other,code:"123456"}),401);
 await ok(dispatch(null,"/auth/send","POST","",{"content-type":"application/x-www-form-urlencoded",origin:"https://elsewhere.test"}),403);
 await login("a");
 if (!previousBuild) {
   const invitedEmail = challengePages.a;
   const invitedCookie = invitedEmail.headers.get("set-cookie");
   const unknownCookie = unknownEmail.headers.get("set-cookie");
   const withoutToken = value => value.replace(/=[a-f0-9]{64};/,"=<challenge>;");
   assert.match(unknownCookie,/^__Host-capsule_login=[a-f0-9]{64};/);
   assert.equal(withoutToken(invitedCookie),withoutToken(unknownCookie));
   assert.equal(
     (await invitedEmail.text()).replaceAll(accounts.a,accounts.other),
     await unknownEmail.text()
   );
   assert.equal(codes.has(accounts.other),false);
 }
 assert.equal((await snap("a")).memories.length,0);
 await ok(dispatch("a","/"),200);const cover=await ok(dispatch("a","/cover.jpg"),200);assert.deepEqual(Buffer.from(await cover.arrayBuffer()),await fs.readFile("src/cover.jpg"));
 const a=uuid(),b=uuid(),ap="/api/memory/"+a,bp="/api/memory/"+b,p1=await upload("a"),p2=await upload("a");
 await ok(dispatch("a","/media/"+p1.id),404);
 const hefei={cityId:"1159149793",label:"",taken:"2025-01-02T00:17:43"};
 const manual={cityId:"",label:"山中小镇",taken:""};
 const aStory=change({photos:[p1.id,p2.id],photoDetails:{[p1.id]:manual,[p2.id]:hefei}});await ok(dispatch("a",ap,"PUT",aStory),200);
 await ok(dispatch("a",ap,"PUT",aStory),200);
 const large=Buffer.alloc(12*1024*1024);art.copy(large);
 const largePic=await (await ok(dispatch("a","/api/upload","POST",large),201)).json();
 const largeStory="/api/memory/"+uuid();
 await ok(dispatch("a",largeStory,"PUT",change({photos:[largePic.id]})),200);
 assert.deepEqual(Buffer.from(await (await ok(dispatch("a","/media/"+largePic.id),200)).arrayBuffer()),large);
 await ok(dispatch("a",largeStory,"DELETE",change({revision:1})),200);
 const acl="/api/access";
 const grant=(email,revision)=>({email,revision,mutation:uuid()});
 assert.deepEqual(await (await ok(dispatch("a",acl),200)).json(),{email:"",revision:0});
 await ok(dispatch("b","/api/album"),401);
 await ok(dispatch("b","/media/"+p1.id),401);
 await ok(dispatch("other",acl,"PUT",grant(accounts.other,0)),401);
 await ok(dispatch("a",acl,"PUT",grant(accounts.a,0)),400);
 const initialGrant=grant(accounts.b.toUpperCase(),0);
 await ok(dispatch("a",acl,"PUT",initialGrant),200);
 await ok(dispatch("a",acl,"PUT",initialGrant),200);
 await ok(dispatch("a",acl,"PUT",grant(accounts.other,1)),409);
 await login("b");
 await ok(dispatch("b",acl),403);
 await ok(dispatch("b",acl,"PUT",grant("",1)),403);
 assert.equal((await snap("a")).user.isOwner,true);
 assert.equal((await snap("b")).user.isOwner,false);
 let album=await snap("b");assert.equal(album.memories.length,1);assert.deepEqual(album.memories[0].photos,[p1.id,p2.id]);assert.equal(album.memories[0].owner,(await snap("a")).user.id);
 assert.deepEqual(album.memories[0].photoDetails,aStory.photoDetails);
 const media=await ok(dispatch("b","/media/"+p1.id),200);assert.match(media.headers.get("Cache-Control"),/no-store/);assert.deepEqual(Buffer.from(await media.arrayBuffer()),art);
 await ok(dispatch("b",bp,"PUT",change({day:"2023-04-02",title:"电脑补记的旧故事"})),200);album=await snap("a");assert.deepEqual(album.memories.map(m=>m.id),[a,b]);
 const original=(await snap("a")).memories;
 const revoke=grant("",1);
 await ok(dispatch("a",acl,"PUT",revoke),200);
 await ok(dispatch("a",acl,"PUT",revoke),200);
 assert.match(await (await ok(dispatch("b","/"),200)).text(),/打开私密相册/);
 for(const url of ["/album.js","/api/album","/media/"+p1.id])await ok(dispatch("b",url),401);
 await ok(dispatch("b",bp,"PUT",change({revision:1})),401);
 await ok(dispatch("b","/api/upload","POST",art),401);
 await ok(dispatch("a",acl,"PUT",initialGrant),409);
 assert.deepEqual((await snap("a")).memories,original);
 assert.deepEqual(Buffer.from(await (await ok(dispatch("a","/media/"+p1.id),200)).arrayBuffer()),art);
 await ok(dispatch("a",acl,"PUT",grant(accounts.b,2)),200);
 await ok(dispatch("b","/api/album"),401);
 await login("b");
 assert.deepEqual((await snap("b")).memories,original);
 await ok(dispatch("b",bp,"PUT",change({revision:1,day:"2023-04-02",title:"电脑补记的旧故事"})),200);
 console.log("PASS owner-managed grant/revoke/rejoin without restart; photo bytes, stories, authorship retained.");
 console.log("PASS A -> B photo and bytes; B -> A backdated text; duplicate write retry.");
 for(const actor of [null,"other"]){const status=401;assert.match(await (await ok(dispatch(actor,"/"),200)).text(),/打开私密相册/);for(const url of ["/api/album","/cover.jpg","/media/"+p1.id])await ok(dispatch(actor,url),status);await ok(dispatch(actor,ap,"PUT",change()),status);await ok(dispatch(actor,"/api/upload","POST",art),status)}
 await ok(dispatch("b",ap,"PUT",change({revision:1})),403);await ok(dispatch("b",ap,"DELETE",change({revision:1})),403);
 await ok(dispatch("a",ap,"PUT",change({revision:1}),{origin:"https://elsewhere.test"}),403);
 await ok(dispatch("a","/api/upload","POST",Buffer.from("plain text")),415);
 await ok(dispatch("a",ap,"PUT",change({revision:1,day:"2025-02-30"})),400);
 for(const photoDetails of [{[uuid()]:hefei},{[p2.id]:{...hefei,taken:"2025-02-30T12:00:00"}},{[p2.id]:{...hefei,cityId:"25.4,117.3"}}])
   await ok(dispatch("a",ap,"PUT",change({revision:1,photos:[p1.id,p2.id],photoDetails})),400);
 await ok(dispatch("b",ap,"PUT",change({revision:1,photos:[p1.id,p2.id],photoDetails:{[p2.id]:manual}})),403);
 console.log("PASS anonymous/uninvited page, data, image, writes; author controls; input validation.");
 const settings={since:"2024-02-29",motto:"在海边",cover:p1.id,revision:0,mutation:uuid()};
 await ok(dispatch("a","/api/settings","PUT",settings),200);
 await ok(dispatch("b","/api/settings","PUT",{...settings,motto:"两个人的相册",revision:1,mutation:uuid()}),200);
 await ok(dispatch("a",ap,"PUT",change({revision:1,photos:[p2.id]})),200);
 await ok(dispatch("a",ap,"PUT",change({revision:1,photos:[p2.id]})),409);
 await ok(dispatch("b","/media/"+p1.id),200);
 await runtime.dispose();runtime=localRuntime(opts);
 album=await snap("b");assert.equal(album.memories.length,2);assert.equal(album.settings.motto,"两个人的相册");assert.deepEqual(album.memories[0].photos,[p2.id]);assert.deepEqual(Buffer.from(await (await ok(dispatch("b","/media/"+p2.id),200)).arrayBuffer()),art);
 const lib=vm.runInNewContext((await Promise.all(["cities.js","places.js","backup.js"].map(f=>fs.readFile("src/"+f,"utf8")))).join("\n")+"\ncapsuleZip",{TextEncoder,Uint8Array,Uint32Array,Blob,Date,fetch:async url=>dispatch("a",url)});
 assert.deepEqual(album.memories[0].photoDetails,{[p2.id]:hefei});
 const plan=lib.plan(album,"",new Map([[hefei.cityId,[hefei.cityId,"合肥","Hefei","CN",31.85,117.28]]]));const backup=await lib.build(plan,0,id=>"/media/"+id,()=>{});const zip=unzipSync(new Uint8Array(await backup.arrayBuffer()));
 const exported=JSON.parse(new TextDecoder().decode(zip["album.json"]));
 assert.deepEqual(exported.memories,album.memories);
 assert.equal(exported.places[hefei.cityId].name,"合肥");
 assert.match(new TextDecoder().decode(zip["回忆.txt"]),/合肥 · 2025-01-02 00:17:43/);
 assert.deepEqual(Buffer.from(zip["photos/"+p1.id+".jpg"]),art);assert.deepEqual(Buffer.from(zip["photos/"+p2.id+".jpg"]),art);assert.match(new TextDecoder().decode(zip["回忆.txt"]),/电脑补记/);
 assert.equal(lib.plan(album,"2023-04").manifest.memories.length,1);
 console.log("PASS shared settings, cover retained on story edit, revision conflict, restart persistence, ZIP round trip.");
 await ok(dispatch("a",ap,"DELETE",change({revision:2})),200);await ok(dispatch("b","/media/"+p2.id),404);assert.equal((await snap("b")).memories.length,1);
 console.log("PASS deletion removes story and direct photo access.");
 await ok(dispatch("a","/auth/logout","POST"),303);
 await ok(dispatch("a","/api/album"),401);
 console.log("PASS OTP identity, single-use challenge and session cookies, revocation, login CSRF and logout.");
} finally {await runtime.dispose();await fs.rm(temp,{recursive:true,force:true})}

