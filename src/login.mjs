import { bounded } from "./request-body.mjs";

const sessionName = "__Host-capsule_session";
const challengeName = "__Host-capsule_login";
const minute = 60_000;
const challengeLifetime = 10 * minute;
const sessionLifetime = 14 * 24 * 60 * minute;
const providerTimeout = 12_000;
const verificationFailureTime = providerTimeout + 500;
const htmlHeaders = {"Content-Type": "text/html; charset=utf-8"};
const esc = text => String(text).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);

export function emailOf(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email) ? email : "";
}

export const loginStyle = `
*{box-sizing:border-box}
:root{font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;--serif:"Songti SC","Noto Serif CJK SC","STSong","SimSun",Georgia,serif;color:#2c3543;background:#283446}
body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:repeating-linear-gradient(96deg,#fff7de05 0 1px,transparent 1px 4px),radial-gradient(ellipse at 46% 18%,#455265,#2d394c 56%,#202a39)}
main{position:relative;isolation:isolate;width:min(100%,440px);padding:clamp(31px,6vw,53px) clamp(26px,5vw,44px) 35px clamp(35px,6vw,51px);background:repeating-linear-gradient(0deg,#866b4603 0 1px,transparent 1px 4px),#faf3e5;border:1px solid #dac9ad;border-radius:3px 9px 8px 3px;box-shadow:0 2px #c3b295,0 4px #eee3d1,0 5px #b6a489,0 16px 37px #131b2b66}
main:before{content:"";position:absolute;inset:0 auto 0 0;width:13px;background:linear-gradient(90deg,#c8b79b66,#f3e8d424 36%,#bba88e57 78%,#fcf5e975)}
.identity{display:flex;align-items:center;gap:11px;padding:0 0 17px;margin:0 0 27px;border-bottom:1px solid #d6c6af;color:#80504a;font:15px var(--serif);letter-spacing:.09em}
.rings{width:31px;height:20px;position:relative}.rings:before,.rings:after{content:"";position:absolute;top:3px;left:0;width:16px;height:10px;border:1.3px solid #9a7651;border-radius:50%;transform:rotate(-30deg)}.rings:after{top:6px;left:12px}
h1{font:600 clamp(28px,6.2vw,35px)/1.35 var(--serif);letter-spacing:.045em;margin:0 0 10px}
p{margin:0 0 24px;color:#62564d;overflow-wrap:anywhere}.notice{color:#8d393d}label{display:block;font-size:14px;font-weight:600}
input,button{width:100%;font:inherit;border-radius:4px;padding:11px 12px}input{display:block;background:#fffaf2;margin:7px 0 16px;border:1px solid #beaf99}
:focus-visible{outline:3px solid #ad704f;outline-offset:3px}button{cursor:pointer;background:#303e51;color:#fff2dc;border:1px solid #263344;transition:background .16s}button:hover{background:#424e60}
.links{margin-top:18px;display:flex;justify-content:space-between;align-items:center}.links button,.links a{background:transparent;color:#754944;text-decoration:underline;text-underline-offset:4px;padding:4px 0;font:inherit;border:0}
@media(prefers-reduced-motion:reduce){*{transition:none}}
`;

export function loginPage({email = "", message = "", status = 200, headers = {}} = {}) {
  const verifying = Boolean(email);
  const mailValue = '<input type="hidden" name="email" value="' + esc(email) + '">';
  const fields = verifying
    ? mailValue + '<label>邮件验证码<input name="code" inputmode="numeric" autocomplete="one-time-code" required minlength="6" maxlength="12" autofocus></label>'
    : '<label>受邀邮箱<input type="email" name="email" autocomplete="email" inputmode="email" maxlength="254" required placeholder="输入你的邮箱"></label>';
  const again = verifying ? '<div class="links"><a href="/login">换个邮箱</a><form method="post" action="/auth/send">' + mailValue + '<button>重新发送</button></form></div>' : '';
  const body = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>私密相册 · 邮箱登录</title><link rel="stylesheet" href="/login.css"></head><body><main><div class="identity"><i class="rings" aria-hidden="true"></i>我们的时间胶囊</div><h1>' + (verifying?'查看邮箱验证码':'打开私密相册') + '</h1><p>' + (verifying ? '如果 '+esc(email)+' 已受邀，请输入最新一封邮件里的验证码。' : '用受邀邮箱登录，打开属于你们的回忆。') + '</p>' + (message ? '<p class="notice" role="status">'+esc(message)+'</p>' : '') + '<form method="post" action="/auth/' + (verifying?'verify':'send') + '">' + fields + '<button>' + (verifying?'进入相册':'发送验证码') + '</button></form>' + again + '</main></body></html>';
  return new Response(body, {status, headers: {...htmlHeaders, ...headers}});
}

const hex = bytes => Array.from(bytes, n => n.toString(16).padStart(2,"0")).join("");
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));
const cookie = (name,value,ms) => name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+Math.floor(ms/1000);

function readToken(request, name) {
  const match = (request.headers.get("cookie") || "").split(";").map(s => s.trim()).find(s => s.startsWith(name+"="));
  const token = match?.slice(name.length+1) || "";
  return /^[a-f0-9]{64}$/.test(token) ? token : "";
}

async function cookieHash(request, name) {
  const token = readToken(request,name);
  return token ? digest(token) : "";
}

function membership(db,email,owner) {
  if (email === owner) return 0;
  return db.exec("SELECT revision FROM partner_access WHERE id=1 AND email=?",email).toArray()[0]?.revision;
}

export async function sessionEmail(request,db,owner) {
  const hash = await cookieHash(request,sessionName);
  if (!hash) return "";
  const row = db.exec("SELECT email,revision FROM login_sessions WHERE token_hash=? AND expires>?",hash,Date.now()).toArray()[0];
  return row && membership(db,row.email,owner) === row.revision ? row.email : "";
}

async function provider(env, action, payload) {
  const host = env.DESCOPE_HOST || "api.descope.com";
  if (!/^api(?:\.(?:euc1|aps2|cac1|euw2|aps1|sae1))?\.descope\.com$/.test(host)) throw Error("Invalid provider host");
  return fetch("https://"+host+"/v1/auth/otp/"+action+"/email",{
    method:"POST", redirect:"manual", signal:AbortSignal.timeout(providerTimeout),
    headers:{Authorization:"Bearer "+env.DESCOPE_PROJECT_ID,"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
}

async function sendCode(db,env,owner,email,token) {
  const hash = await digest(token);
  const revision = membership(db,email,owner);
  if (revision === undefined) return;
  const issued = Date.now();
  const changed = db.exec("INSERT INTO login_challenges(email,token_hash,revision,issued,attempts) VALUES(?,?,?,?,0) ON CONFLICT(email) DO UPDATE SET token_hash=excluded.token_hash,revision=excluded.revision,issued=excluded.issued,attempts=0 WHERE login_challenges.issued<=?",email,hash,revision,issued,issued-minute).rowsWritten;
  if (!changed) return;
  try {
    const res = await provider(env,"signup-in",{loginId:email});
    if (!res.ok) throw Error("Delivery unavailable");
  } catch {
    db.exec("DELETE FROM login_challenges WHERE email=? AND token_hash=? AND issued=?",email,hash,issued);
  }
  db.exec("DELETE FROM login_challenges WHERE issued<?",issued-challengeLifetime);
}

export async function loginAction(path,request,db,env,owner,ctx) {
  if (request.method !== "POST") return new Response(null,{status:405,headers:{Allow:"POST"}});
  if (request.headers.get("origin") !== new URL(request.url).origin) return new Response(null,{status:403});
  if (path === "/auth/logout") {
    const hash = await cookieHash(request,sessionName);
    if (hash) db.exec("DELETE FROM login_sessions WHERE token_hash=?",hash);
    return new Response(null,{status:303,headers:{Location:"/login","Clear-Site-Data":'"cache"',"Set-Cookie":cookie(sessionName,"",0)}});
  }
  if (!["/auth/send","/auth/verify"].includes(path)) return new Response(null,{status:404});
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return new Response(null,{status:415});
  const params = new URLSearchParams(new TextDecoder().decode(await bounded(request,2048)));
  const email = emailOf(params.get("email"));
  if (!email) return loginPage({status:400,message:"请填写完整的邮箱地址。"});
  if (path === "/auth/send") {
    const token = readToken(request,challengeName) || randomToken();
    ctx.waitUntil(sendCode(db,env,owner,email,token));
    return loginPage({email,message:"如果暂未收到邮件，请检查垃圾邮件，或在一分钟后重发。",headers:{"Set-Cookie":cookie(challengeName,token,challengeLifetime)}});
  }
  const invalid = () => loginPage({email,status:401,message:"验证码错误或已失效。请在发送验证码的同一浏览器填写，或重新发送。"});
  const code = params.get("code")?.trim();
  const challenge = readToken(request,challengeName);
  if (!challenge || !/^\d{6,12}$/.test(code || "")) return invalid();
  const now = Date.now();
  // Give all unsuccessful attempts with a well-formed challenge the same time budget.
  const rejected = async () => {
    await new Promise(resolve => setTimeout(resolve,Math.max(0,verificationFailureTime-(Date.now()-now))));
    return invalid();
  };
  const revision = membership(db,email,owner);
  const hash = await digest(challenge);
  if (revision === undefined) return rejected();
  const claimed = db.exec("UPDATE login_challenges SET attempts=attempts+1 WHERE email=? AND token_hash=? AND revision=? AND issued>? AND attempts<5 RETURNING issued",email,hash,revision,now-challengeLifetime).toArray()[0];
  if (!claimed) return rejected();
  let proof;
  try {
    const res = await provider(env,"verify",{loginId:email,code});
    if (!res.ok) return rejected();
    proof = await res.json();
  } catch { return rejected(); }
  const {user,sessionJwt} = proof || {};
  if (!sessionJwt || user?.test === true || user?.verifiedEmail !== true || emailOf(user.email)!==email) return rejected();
  const token = randomToken();
  const sessionHash = await digest(token);
  if (membership(db,email,owner)!==revision || claimed.issued<=Date.now()-challengeLifetime ||
      !db.exec("DELETE FROM login_challenges WHERE email=? AND token_hash=? AND revision=? AND issued=?",email,hash,revision,claimed.issued).rowsWritten) return rejected();
  db.exec("DELETE FROM login_sessions WHERE expires<=?",Date.now());
  db.exec("INSERT INTO login_sessions VALUES(?,?,?,?)",sessionHash,email,revision,Date.now()+sessionLifetime);
  const headers = new Headers({Location:"/","Set-Cookie":cookie(sessionName,token,sessionLifetime)});
  headers.append("Set-Cookie",cookie(challengeName,"",0));
  return new Response(null,{status:303,headers});
}
