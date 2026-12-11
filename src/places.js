const capsulePlaces = (() => {
  const radians = Math.PI / 180;
  const byId = new Map(capsuleCities.map(city => [city[0], city]));
  const region = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["zh-CN"], {type:"region"}) : null;
  const normalizeName = value => value.normalize("NFKC").trim().toLocaleLowerCase().replace(/^(.{2,})市$/u, "$1");
  const searchText = city => city[1] + " " + city[2];
  function regionName(city) {
    return /^[A-Z]{2}$/.test(city[3]) ? (region?.of(city[3]) || city[3]) : "";
  }
  function suggestions(term) {
    const q = normalizeName(term);
    if (!q) return [];
    const matches = capsuleCities.filter(city => searchText(city).toLocaleLowerCase().includes(q));
    const rank = city => [city[1],city[2]].some(s => normalizeName(s) === q) ? 0 : 1;
    return matches.sort((a,b) => rank(a)-rank(b)).slice(0,12);
  }
  function nearest(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180 || (lat===0 && lon===0)) return "";
    let best = Math.sin(45 / (2 * 6371)) ** 2, id = "";
    const cosLat = Math.cos(lat*radians);
    for (const city of capsuleCities) {
      const dy = (city[4]-lat)*radians;
      if (Math.abs(dy) > 45/6371) continue;
      const d = Math.sin(dy/2)**2 + cosLat*Math.cos(city[4]*radians)*Math.sin((city[5]-lon)*radians/2)**2;
      if (d < best) {best=d; id=city[0];}
    }
    return id;
  }
  function time(raw) {
    const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[T ](\d\d):(\d\d)(?::(\d\d))?$/.exec(String(raw||"").trim());
    if(!m) return "";
    const d=m[1]+"-"+m[2]+"-"+m[3]+"T"+m[4]+":"+m[5]+":"+(m[6]||"00");
    if(!Number.isFinite(Date.parse(d+"Z")) || new Date(d+"Z").toISOString().slice(0,19)!==d) return "";
    return d;
  }
  // WebP and PNG can store a TIFF stream in a dedicated EXIF chunk.
  function sourceBytes(bytes) {
    const tag=(i,n)=>String.fromCharCode(...bytes.subarray(i,i+n));
    if(tag(4,4)==="ftyp")return capsuleHeifExif(bytes);
    const webp=tag(0,4)==="RIFF" && tag(8,4)==="WEBP";
    const png=bytes[0]===137 && tag(1,3)==="PNG";
    if(!webp&&!png) return bytes;
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    for(let i=webp?12:8;i+8<=bytes.length;){
      const len=view.getUint32(i+(webp?4:0),webp), start=i+8, end=start+len;
      if(end+(png?4:0)>bytes.length) break;
      if(tag(i+(webp?0:4),4)===(webp?"EXIF":"eXIf")){
        return bytes.subarray(start+(tag(start,6)==="Exif\0\0"?6:0),end);
      }
      i=end+(webp?len%2:4);
    }
    return null;
  }
  async function read(file) {
    try {
      if(file.size>12*1024*1024) return {};
      const bytes=sourceBytes(new Uint8Array(await file.arrayBuffer()));
      if(!bytes) return {};
      const tags=await capsuleExif.parse(bytes,{exif:true,gps:true,xmp:false,icc:false,iptc:false,reviveValues:false});
      if(!tags) return {};
      const taken=time(tags.DateTimeOriginal);
      const hasRefs = ["N","S"].includes(tags.GPSLatitudeRef) && ["E","W"].includes(tags.GPSLongitudeRef);
      const cityId=hasRefs ? nearest(tags.latitude,tags.longitude) : "";
      return {taken,cityId};
    } catch { return {}; }
  }
  function label(detail){return byId.get(detail?.cityId)?.[1] || detail?.label || "";}
  function groupPhotos(photos,memories=[]){
    const groups=new Map();
    function group(place) {
      const city=byId.get(place?.cityId),name=label(place);
      const key=city?.[0] || (name?"custom:"+name:"unknown");
      if(!groups.has(key))groups.set(key,{key,name:name||"未标注城市",city,photos:[],calls:[],latest:""});
      return groups.get(key);
    }
    for(const p of photos){
      const d=p.m.photoDetails?.[p.id],g=group(d),sort=d?.taken||p.m.day;
      g.photos.push({...p,taken:d?.taken||"",sort});
      if(sort>g.latest)g.latest=sort;
    }
    for(const m of memories){
      const seen=new Set();
      for(const end of Object.values(m.connection||{})){
        if(!label(end))continue;
        const g=group(end);
        if(seen.has(g.key))continue;
        seen.add(g.key);g.calls.push(m);
        if(m.day>g.latest)g.latest=m.day;
      }
    }
    for(const g of groups.values()){
      g.photos.sort((a,b)=>b.sort.localeCompare(a.sort)||a.id.localeCompare(b.id));
      g.calls.sort((a,b)=>b.day.localeCompare(a.day));
    }
    return [...groups.values()].sort((a,b)=>(a.key==="unknown")-(b.key==="unknown")||b.latest.localeCompare(a.latest)||a.name.localeCompare(b.name,"zh-CN"));
  }
  const kindNames={together:"共同足迹",remote:"异地相伴",daily:"日常分享",pending:"待分类"};
  function kindOf(m){
    return Object.hasOwn(kindNames,m.kind)?m.kind:(!m.kind&&m.connection?"remote":"pending");
  }
  // Resolve a typed name only when it identifies a single catalogue city.
  let cityNames;
  function actualCity(place){
    if(byId.has(place?.cityId))return byId.get(place.cityId);
    if(!place?.label)return;
    if(!cityNames){
      cityNames=new Map();
      for(const city of capsuleCities)for(const alias of new Set([city[1],city[2]].map(normalizeName))){
        if(alias)cityNames.set(alias,cityNames.has(alias)?null:city);
      }
    }
    return cityNames.get(normalizeName(place.label));
  }
  function memoryGroups(memories){
    const groups=new Map();
    for(const m of memories){
      const kind=kindOf(m);
      const ends=kind==="remote"?Object.values(m.connection||{}):[m.storyPlaces?.[kind]];
      const places=kind==="pending"?[]:ends.filter(p=>label(p));
      const seen=new Set();
      for(const place of places.length?places:[null]){
        const city=actualCity(place), name=city?.[1]||label(place);
        const key=city?.[0]||(name?"custom:"+normalizeName(name):"unknown");
        if(seen.has(key))continue;
        seen.add(key);
        if(!groups.has(key))groups.set(key,{key,city,name:name||"未标注回忆地点",kinds:[],memories:[],latest:""});
        const group=groups.get(key);
        if(!group.kinds.includes(kind))group.kinds.push(kind);
        group.memories.push(m);
        if(m.day>group.latest)group.latest=m.day;
      }
    }
    for(const g of groups.values())g.memories.sort((a,b)=>b.day.localeCompare(a.day)||(b.created||0)-(a.created||0));
    return [...groups.values()].sort((a,b)=>(a.key==="unknown")-(b.key==="unknown")||b.latest.localeCompare(a.latest)||a.name.localeCompare(b.name,"zh-CN"));
  }
  function routes(memories){
    const pairs=new Map();
    for(const m of memories){
      if(kindOf(m)!=="remote")continue;
      const a=actualCity(m.connection?.author),b=actualCity(m.connection?.other);
      if(!a||!b||a[0]===b[0])continue;
      const key="route:"+[a[0],b[0]].sort().join("-");
      if(!pairs.has(key))pairs.set(key,{key,name:a[1]+" ↔ "+b[1],calls:[],
        geometry:{type:"LineString",coordinates:[[a[5],a[4]],[b[5],b[4]]] }});
      pairs.get(key).calls.push(m);
    }
    return [...pairs.values()];
  }
  return {nearest,read,time,byId,regionName,normalizeName,suggestions,groupPhotos,label,routes,kindOf,kindNames,memoryGroups};
})();
