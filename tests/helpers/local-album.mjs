import {Miniflare,convertV4MiniflareOptions} from "miniflare";
import path from "node:path";
import assert from "node:assert/strict";

export const origin="https://capsule.test",owner="a@example.test",partner="b@example.test";
export const localRuntime=options=>new Miniflare(convertV4MiniflareOptions(options));
export function environment(directory,script="dist/worker.mjs",images=true) {
  return localRuntime({
    cf:false,modules:true,modulesRoot:path.dirname(path.resolve(script)),scriptPath:path.resolve(script),compatibilityDate:"2026-05-15",
    durableObjects:{ALBUM:{className:"Album",useSQLite:true},PHOTOS:{className:"PrivatePhoto",useSQLite:true}},
    resourcePersistencePath:directory,
    ...(images?{images:{binding:"IMAGES"}}:{}),
    bindings:{OWNER_EMAIL:owner,DESCOPE_PROJECT_ID:"PPhotoTestOnly"},
    async outboundService(req){
      const url=new URL(req.url);
      assert.equal(url.origin,"https://api.descope.com");
      const {loginId,code}=await req.json();
      if (url.pathname.endsWith("/signup-in/email")) return Response.json({});
      assert.equal(code,"123456");
      return Response.json({sessionJwt:"test-session",user:{email:loginId,verifiedEmail:true}});
    }
  });
}
export function request(runtime,route,cookie="",method="GET",body,extra={}) {
  return runtime.dispatchFetch(origin+route,{method,redirect:"manual",headers:{
    cookie,...(method!=="GET"?{origin,"x-capsule-write":"1"}:{}),...extra
  },...(body===undefined?{}:{body:Buffer.isBuffer(body)||typeof body==="string"?body:JSON.stringify(body)})});
}
export async function login(runtime,email) {
  const form=(route,data,cookie)=>request(runtime,route,cookie,"POST",new URLSearchParams(data).toString(),{"content-type":"application/x-www-form-urlencoded"});
  const challenge=await form("/auth/send",{email},"");assert.equal(challenge.status,200);
  const done=await form("/auth/verify",{email,code:"123456"},challenge.headers.get("set-cookie").split(";")[0]);
  assert.equal(done.status,303);
  return done.headers.getSetCookie().find(s=>s.startsWith("__Host-capsule_session=")).split(";")[0];
}
export async function ok(promise,status=200) {
  const response=await promise;
  if(response.status!==status)assert.fail("Expected "+status+", received "+response.status+": "+(await response.text()).slice(0,250));
  return response;
}
