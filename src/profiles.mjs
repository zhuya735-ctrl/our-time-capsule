export async function identity(email) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  return {
    id: Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,"0")).join(""),
    defaultName: email.split("@")[0].slice(0,80)
  };
}

function profile(db, account) {
  const row = db.exec("SELECT nickname,revision FROM display_names WHERE user_id=?",account.id).toArray()[0];
  const nickname = row?.nickname || "";
  return {...account,nickname,name:nickname || account.defaultName,revision:row?.revision || 0};
}

export async function member(email, owner, db) {
  const isOwner = email === owner;
  if (!isOwner && !db.exec("SELECT 1 FROM partner_access WHERE id=1 AND email=?",email).toArray().length)
    throw Object.assign(new Error("这个邮箱尚未获得相册访问权限。"),{status:403});
  return {...profile(db,await identity(email)),isOwner};
}

export async function editableProfiles(db,user) {
  const own = profile(db,{id:user.id,defaultName:user.defaultName});
  if (!user.isOwner) return [own];
  const partner = db.exec("SELECT email FROM partner_access WHERE id=1").toArray()[0]?.email;
  if (!partner) return [own];
  return [own,profile(db,await identity(partner))];
}

export async function saveNickname(db,user,body,fail) {
  if (typeof body.nickname!=="string" || typeof body.id!=="string") fail(400,"请检查昵称。");
  const name = body.nickname.trim();
  if ([...name].length>24 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(name)) fail(400,"昵称最多 24 个字，请勿使用控制字符。");
  if (body.id!==user.id) {
    const partner = user.isOwner && db.exec("SELECT email,revision FROM partner_access WHERE id=1").toArray()[0];
    if (!partner?.email || (await identity(partner.email)).id!==body.id ||
        !db.exec("SELECT 1 FROM partner_access WHERE id=1 AND email=? AND revision=?",partner.email,partner.revision).toArray().length)
      fail(403,"只能修改自己或当前受邀成员的昵称。");
  }
  const old = db.exec("SELECT nickname,revision,mutation FROM display_names WHERE user_id=?",body.id).toArray()[0];
  if (old?.mutation===body.mutation && old.nickname===name) return;
  if ((old?.nickname || "")===name) return;
  if ((old?.revision || 0)!==body.revision) fail(409,"昵称刚被更新，请重新打开昵称设置。");
  db.exec("INSERT INTO display_names(user_id,nickname,revision,mutation) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET nickname=excluded.nickname,revision=excluded.revision,mutation=excluded.mutation",body.id,name,body.revision+1,body.mutation);
}
