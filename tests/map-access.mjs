import assert from "node:assert/strict";
import {localRuntime} from "./helpers/local-album.mjs";
import {atlas} from "../src/resources.mjs";

const origin = "https://capsule.test";
const email = "owner@example.test";
const runtime = localRuntime({
  cf: false, modules: true, scriptPath: "dist/worker.mjs", compatibilityDate: "2026-05-15",
  durableObjects: {
    ALBUM: {className: "Album", useSQLite: true},
    PHOTOS: {className: "PrivatePhoto", useSQLite: true}
  },
  bindings: {OWNER_EMAIL: email, DESCOPE_PROJECT_ID: "PTestOnly"},
  async outboundService(request) {
    const {loginId,code} = await request.json();
    assert.equal(loginId,email);
    if (new URL(request.url).pathname.endsWith("/signup-in/email")) return Response.json({});
    assert.equal(code,"123456");
    return Response.json({sessionJwt:"test-session",user:{email,verifiedEmail:true}});
  }
});
function submit(path,data,cookie = "") {
  return runtime.dispatchFetch(origin+path,{
    method:"POST",redirect:"manual",
    headers:{origin,cookie,"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams(data).toString()
  });
}
try {
  const blocked = await runtime.dispatchFetch(origin+"/atlas.js");
  assert.equal(blocked.status,401);
  const challenge = await submit("/auth/send",{email});
  assert.equal(challenge.status,200);
  const verified = await submit("/auth/verify",{email,code:"123456"},challenge.headers.get("set-cookie").split(";")[0]);
  assert.equal(verified.status,303);
  const cookie = verified.headers.getSetCookie().find(s=>s.startsWith("__Host-capsule_session=")).split(";")[0];
  const options = {headers:{cookie}};
  const shell = await runtime.dispatchFetch(origin+"/",options);
  assert.equal(shell.status,200);
  assert.doesNotMatch(await shell.text(),/src=["']\/atlas\.js/);
  const map = await runtime.dispatchFetch(origin+"/atlas.js",options);
  assert.equal(map.status,200);
  assert.match(map.headers.get("content-type"),/javascript/);
  assert.match(map.headers.get("cache-control"),/no-store/);
  assert.equal(await map.text(),atlas);
  console.log("PASS private, lazily loaded map bundle served only to the logged-in owner.");
} finally {
  await runtime.dispose();
}
