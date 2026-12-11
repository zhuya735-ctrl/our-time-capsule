import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import {client} from "../src/resources.mjs";

const ctx=vm.createContext({Intl,Date,TextDecoder,ArrayBuffer,DataView,Uint8Array,Uint16Array,Uint32Array,Float64Array,Blob,File,console});
ctx.self=ctx;ctx.window=ctx;
const code=client.slice(0,client.indexOf("// Portable, uncompressed ZIP."));
const places=vm.runInContext(code+"\ncapsulePlaces",ctx);
const read=async file=>places.read(new Blob([await fs.readFile("tests/fixtures/"+file)]));
for(const ext of ["jpg","png","webp","heic"]){
  const meta=await read("hefei."+ext);
  assert.equal(places.label(meta),"合肥",ext);
  assert.equal(meta.taken,"2025-01-02T00:17:43",ext);
}
const west=await read("western.jpg");
assert.equal(places.byId.get(west.cityId)[2],"Buenos Aires");
assert.equal(west.taken,"2025-01-01T23:58:01");
assert.equal((await read("only-time.jpg")).cityId,"");
assert.equal((await read("only-time.jpg")).taken,"2024-02-29T23:59:07");
assert.equal(places.label(await read("only-place.jpg")),"天津");
assert.ok(!(await read("only-place.jpg")).taken);
for(const file of ["ocean.jpg","no-tags.jpg"])assert.ok(!(await read(file)).cityId);
assert.equal(places.time("2025:02:29 12:00:00"),"");
assert.equal(places.time("2025:01:01 24:06:00"),"");
assert.equal(places.nearest(0,0),"");
assert.equal(places.suggestions("合肥市")[0][1],"合肥");
const id=places.nearest(31.85,117.28);
const story={day:"2026-07-09",photoDetails:{a:{cityId:id,taken:"2025-08-08T00:10:00"},b:{cityId:id,taken:"2025-08-08T23:55:00"},c:{label:"山中小镇"}}};
const groups=places.groupPhotos(["a","b","c","d"].map(id=>({id,m:story})));
assert.deepEqual(Array.from(groups.find(g=>g.key===id).photos,p=>p.id),["b","a"]);
assert.equal(groups.find(g=>g.key==="custom:山中小镇").photos[0].sort,story.day);
assert.equal(groups.at(-1).key,"unknown");
console.log("PASS original wall-clock EXIF and city from JPEG/PNG/WebP/HEIC, negative hemispheres, invalid/missing dates, missing GPS, offshore, manual city and city sorting.");
