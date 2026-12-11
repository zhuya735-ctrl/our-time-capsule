import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "esbuild";
process.chdir(fileURLToPath(new URL("../",import.meta.url)));
const read=name=>fs.readFileSync(path.join("src",name),"utf8");
const releases=JSON.parse(read("releases.json"));
const {version}=JSON.parse(fs.readFileSync("package.json","utf8"));
if(releases[0]?.version!==version)throw Error("当前版本号与更新记录不一致。");
for(const release of releases){
  if(!release.version || !release.title?.trim() || !Array.isArray(release.changes) || !release.changes.length || release.changes.some(note=>typeof note!=="string" || !note.trim()))
    throw Error("请填写每一版的版本号、标题和具体更新内容。");
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\+08:00$/.test(release.releasedAt)||!Number.isFinite(Date.parse(release.releasedAt)))throw Error("缺少有效的北京时间："+release.version);
}
const history=releases.map(r=>["v"+r.version+"　"+r.title+"　"+r.releasedAt.slice(0,16).replace("T"," ")+"（北京时间）",...r.changes.map(s=>"• "+s)].join("\r\n")).join("\r\n\r\n");
fs.mkdirSync("dist",{recursive:true});
fs.writeFileSync("dist/版本更新记录.txt","\uFEFF我们的时间胶囊 · 版本更新记录\r\n\r\n"+history+"\r\n");
const exif=await build({entryPoints:["src/exif-entry.mjs"],bundle:true,minify:true,format:"iife",globalName:"capsuleExif",write:false,platform:"browser",target:"es2022"});
const map=await build({entryPoints:["src/globe.js"],bundle:true,minify:true,format:"iife",globalName:"capsuleGlobe",write:false,platform:"browser",target:"es2022",charset:"utf8"});
const audioCompat=await build({entryPoints:["src/audio-compat.mjs"],bundle:true,minify:true,format:"iife",write:false,platform:"browser",target:"es2022",charset:"utf8"});
const values={audioCompat:audioCompat.outputFiles[0].text,atlas:map.outputFiles[0].text,shell:read("shell.html"),css:read("album.css")+"\n"+read("keepsake.css"),client:[exif.outputFiles[0].text,"const albumReleases="+JSON.stringify(releases)+";",...["cities.js","heif.js","places.js","backup.js","photo-reader.js","album.js"].map(read)].join("\n"),cover:fs.readFileSync("src/cover.jpg").toString("base64"),
  migrations:fs.readdirSync("src").filter(name=>/^\d+.*\.sql$/.test(name)).sort().map(name=>read(name).split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))};
fs.writeFileSync("src/resources.mjs",Object.entries(values).map(([k,v])=>"export const "+k+"="+JSON.stringify(v)+";").join("\n"));
await build({entryPoints:["src/worker.mjs"],outfile:"dist/worker.mjs",bundle:true,format:"esm",target:"es2022",external:["cloudflare:workers"],charset:"utf8"});
