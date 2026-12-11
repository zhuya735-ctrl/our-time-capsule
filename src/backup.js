// Portable, uncompressed ZIP. Each download is bounded, even for a large album.
const capsuleZip=(()=>{
  const encoder=new TextEncoder();
  const table=Uint32Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
  const push16=(a,v)=>a.push(v&255,(v>>>8)&255);
  const push32=(a,v)=>{push16(a,v);push16(a,v>>>16)};
  async function zip(entries){
    const payload=[],directory=[];let offset=0,dirSize=0;
    for(const [path,blob] of entries){
      let crc=0xffffffff;const reader=blob.stream().getReader();
      for(;;){const {done,value}=await reader.read();if(done)break;for(const byte of value)crc=table[(crc^byte)&255]^(crc>>>8)}
      crc=(crc^0xffffffff)>>>0;
      const name=encoder.encode(path),fields=[];
      [20,2048,0,0,33].forEach(v=>push16(fields,v));
      [crc,blob.size,blob.size].forEach(v=>push32(fields,v));
      push16(fields,name.length);push16(fields,0);
      const local=[];push32(local,0x04034b50);local.push(...fields,...name);
      const central=[];push32(central,0x02014b50);push16(central,20);central.push(...fields);
      [0,0,0].forEach(v=>push16(central,v));push32(central,0);push32(central,offset);central.push(...name);
      payload.push(new Uint8Array(local),blob);directory.push(new Uint8Array(central));offset+=local.length+blob.size;dirSize+=central.length;
    }
    const end=[];push32(end,0x06054b50);[0,0,entries.length,entries.length].forEach(n=>push16(end,n));push32(end,dirSize);push32(end,offset);push16(end,0);
    return new Blob([...payload,...directory,new Uint8Array(end)],{type:"application/zip"});
  }
  const ext=m=>({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[m]||"jpg";
  function plan(album,month,cityIndex=new Map()){
    const memories=album.memories.filter(m=>!month||m.day.startsWith(month));
    const ids=new Set(memories.flatMap(m=>m.photos));if(album.settings.cover)ids.add(album.settings.cover);
    const pictures=album.images.filter(i=>ids.has(i.id)).map(i=>({...i,path:"photos/"+i.id+"."+ext(i.mime)}));
    const audioIds=new Set(memories.flatMap(m=>m.recordings||[]));
    const recordings=(album.recordings||[]).filter(r=>audioIds.has(r.id)).map(r=>({...r,path:"recordings/"+r.id+".m4a"}));
    const parts=[[]];let bytes=0;
    for(const p of [...pictures,...recordings]){if(parts.at(-1).length&&(bytes+p.size>96*1024*1024||parts.at(-1).length>=1000)){parts.push([]);bytes=0}parts.at(-1).push(p);bytes+=p.size}
    const places={};
    for(const m of memories)for(const d of [...Object.values(m.photoDetails||{}),...Object.values(m.connection||{}),...Object.values(m.storyPlaces||{})]){
      const c=cityIndex.get(d?.cityId);
      if(c)places[c[0]]={name:c[1],region:c[3],center:[c[4],c[5]]};
    }
    const manifest={format:"our-time-capsule/1",exportedAt:new Date().toISOString(),month:month||null,settings:album.settings,memories,places,recordings,images:pictures,parts:parts.map(list=>list.map(p=>p.path))};
    return {parts,manifest};
  }
  async function build(plan,part,photoUrl,progress){
    const storyText=plan.manifest.memories.map(m=>{
      const kind=capsulePlaces.kindOf(m),name=p=>plan.manifest.places[p?.cityId]?.name||p?.label||"地点待补";
      const lines=[m.day+" · "+m.author+" · "+capsulePlaces.kindNames[kind],m.title,m.body];
      if(m.storyPlaces?.[kind])lines.push((kind==="together"?"共同到访":"分享者所在城市")+" · "+name(m.storyPlaces[kind]));
      for(const [i,id] of m.photos.entries()){
        const d=m.photoDetails?.[id];
        if(!d)continue;
        const place=plan.manifest.places[d.cityId]?.name||d.label||"未标注城市";
        lines.push(`照片 ${i+1} · 拍摄地 ${place} · ${d.taken?d.taken.replace("T"," ")+" 拍摄":m.day+"（回忆日期）"}`);
      }
      if(kind==="remote"&&m.connection){
        lines.push("两地连线 · "+m.author+"："+name(m.connection.author)+" ↔ 对方："+name(m.connection.other));
      }
      for(const id of m.recordings||[]){
        const r=plan.manifest.recordings.find(r=>r.id===id);
        if(r)lines.push("录音 · "+r.filename+" · "+r.path);
      }
      return lines.join("\n");
    }).join("\n\n────────\n\n");
    const entries=[["album.json",new Blob([JSON.stringify(plan.manifest,null,2)],{type:"application/json"})],["回忆.txt",new Blob([storyText])]];
    const photos=plan.parts[part];
    for(let i=0;i<photos.length;i++){progress(i+1,photos.length);const p=photos[i];const res=await fetch(p.mime==="audio/mp4"?"/recordings/"+encodeURIComponent(p.id):photoUrl(p.id));if(!res.ok)throw Error("有附件未能下载，请刷新相册后再试。");entries.push([p.path,await res.blob()])}
    return zip(entries);
  }
  return {plan,build};
})();
