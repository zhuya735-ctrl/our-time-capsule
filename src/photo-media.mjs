import {DurableObject} from "cloudflare:workers";

import {bounded} from "./request-body.mjs";
import {isM4a,recordingLimit} from "./recordings.mjs";

const partSize = 256*1024;
const formats = new Map([
  ["thumb",{dimension:448,quality:70,small:36*1024}],
  ["view",{dimension:1440,quality:78,small:96*1024}]
]);

function byteRange(header,size) {
  if (!header || !header.startsWith("bytes=")) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return false;
  const start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start<=end && start<size ? {start,end} : false;
}

// Only called after checking the session, album membership and a live reference.
export async function servePhoto(request,photo,id,row) {
  const kind = new URL(request.url).searchParams.get("size");
  if (kind!==null) {
    const format=formats.get(kind);
    if (!format) return new Response(null,{status:400});
    const tag='"'+id+'-'+kind+'-1"';
    const validators=(request.headers.get("if-none-match") || "").split(",").map(s=>s.trim().replace(/^W\//,""));
    if (validators.includes(tag)) return new Response(null,{status:304,headers:{ETag:tag}});
    const result=row.size<=format.small ? await photo.download(row.mime,row.size) : await photo.display(kind,row.mime,row.size);
    if (!result.ok) return result;
    const headers=new Headers(result.headers);
    headers.set("ETag",tag);
    return new Response(result.body,{headers});
  }
  return serveOriginal(request,photo,row);
}

export async function serveOriginal(request,photo,row) {
  const range=byteRange(request.headers.get("range"),row.size);
  if (range===false) return new Response(null,{status:416,headers:{"Content-Range":"bytes */"+row.size}});
  const download=new URL(request.url).searchParams.get("download")==="1" && row.filename;
  const disposition=download?"attachment; filename*=UTF-8''"+encodeURIComponent(row.filename).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16)):"inline";
  if(request.method==="HEAD"){
    const headers={"Content-Type":row.mime,"Content-Length":String(range?range.end-range.start+1:row.size),"Accept-Ranges":"bytes","Content-Disposition":disposition};
    if(range)headers["Content-Range"]="bytes "+range.start+"-"+range.end+"/"+row.size;
    return new Response(null,{status:range?206:200,headers});
  }
  const response=await photo.download(row.mime,row.size,range);
  if(!download || !response.ok)return response;
  const headers=new Headers(response.headers);
  headers.set("Content-Disposition",disposition);
  return new Response(response.body,{status:response.status,headers});
}

export class PrivatePhoto extends DurableObject {
  async save(bytes) {
    if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length>12*1024*1024) throw Error("invalid photo");
    this.#storeBytes(bytes);
  }

  async saveRecording(stream) {
    let bytes;
    try{bytes=await bounded(new Response(stream),recordingLimit);}
    catch(e){if(e.status)return {error:e.status,message:e.message};throw e;}
    if(!isM4a(bytes))return {error:415,message:"无法读取这段录音，请选择原始 M4A 音频文件。"};
    this.#storeBytes(bytes);
    return {size:bytes.byteLength};
  }

  #storeBytes(bytes){
    this.dimensions=null;
    const storage=this.ctx.storage;
    storage.transactionSync(()=>{
      storage.sql.exec("CREATE TABLE IF NOT EXISTS chunks (part INTEGER PRIMARY KEY,data BLOB NOT NULL)");
      storage.sql.exec("DELETE FROM chunks");
      for (let offset=0;offset<bytes.length;offset+=partSize) {
        storage.sql.exec("INSERT INTO chunks(part,data) VALUES(?,?)",offset/partSize,bytes.subarray(offset,offset+partSize));
      }
    });
  }

  #hasSource() {
    return this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chunks'").toArray().length>0;
  }

  async download(mime="application/octet-stream",size,range=null) {
    const sql=this.ctx.storage.sql;
    if (!this.#hasSource()) return new Response(null,{status:404});
    size ??= sql.exec("SELECT SUM(length(data)) AS n FROM chunks").one().n;
    if (!size) return new Response(null,{status:404});
    const start=range?.start ?? 0,end=range?.end ?? size-1;
    let offset=start;
    const stream=new ReadableStream({
      type:"bytes",
      pull(controller) {
        const part=Math.floor(offset/partSize);
        const row=sql.exec("SELECT data FROM chunks WHERE part=?",part).toArray()[0];
        if (!row) { controller.error(new Error("Missing photo data")); return; }
        const from=offset-part*partSize;
        const bytes=new Uint8Array(row.data).subarray(from,from+end-offset+1);
        if (!bytes.length) { controller.error(new Error("Incomplete photo data")); return; }
        offset+=bytes.length;
        controller.enqueue(bytes);
        if (offset>end) controller.close();
      }
    });
    const headers={"Content-Type":mime,"Content-Length":String(end-start+1),"Content-Disposition":"inline","Accept-Ranges":"bytes"};
    if (range) headers["Content-Range"]="bytes "+start+"-"+end+"/"+size;
    if(mime==="audio/mp4"){
      const fixed=new FixedLengthStream(end-start+1);
      this.ctx.waitUntil(stream.pipeTo(fixed.writable).catch(()=>{}));
      return new Response(fixed.readable,{status:range?206:200,headers});
    }
    return new Response(stream,{status:range?206:200,headers});
  }

  async display(kind,mime,size) {
    const format=formats.get(kind);
    if (!format || !this.#hasSource()) return new Response(null,{status:404});
    const sql=this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS renditions (kind TEXT PRIMARY KEY,data BLOB NOT NULL)");
    const saved=sql.exec("SELECT data FROM renditions WHERE kind=?",kind).toArray()[0];
    if (saved) return saved.data.byteLength ? new Response(saved.data,{headers:{"Content-Type":"image/webp"}}) : this.download(mime,size);
    try {
      if(!this.dimensions){
        const infoSource=await this.download(mime,size);
        if(!infoSource.ok)return infoSource;
        const info=await this.env.IMAGES.info(infoSource.body);
        if(!(info.width>0 && info.height>0))throw Error("Image dimensions unavailable");
        this.dimensions={width:info.width,height:info.height};
      }
      // Specify one edge so both portrait and landscape keep their aspect ratio.
      const side=this.dimensions.width>=this.dimensions.height?"width":"height";
      const source=await this.download(mime,size);
      if (!source.ok) return source;
      const result=await this.env.IMAGES.input(source.body)
        .transform({[side]:Math.min(this.dimensions[side],format.dimension),fit:"scale-down"})
        .output({format:"image/webp",quality:format.quality,anim:false});
      const response=result.response();
      if (!response.ok) throw Error("Image conversion unavailable");
      const bytes=await response.arrayBuffer();
      if (!bytes.byteLength || !this.#hasSource()) return new Response(null,{status:404});
      if(bytes.byteLength>=size){
        // A zero-length entry records that the original is already smaller.
        sql.exec("INSERT OR IGNORE INTO renditions(kind,data) VALUES(?,zeroblob(0))",kind);
        return this.download(mime,size);
      }
      // Keep each stored preview below SQLite's per-row size limit.
      if (bytes.byteLength<1800*1024) sql.exec("INSERT OR IGNORE INTO renditions(kind,data) VALUES(?,?)",kind,bytes);
      return new Response(bytes,{headers:{"Content-Type":"image/webp"}});
    } catch {
      return new Response(null,{status:503,headers:{"Retry-After":"3"}});
    }
  }
  async erase(){await this.ctx.storage.deleteAll()}
}
