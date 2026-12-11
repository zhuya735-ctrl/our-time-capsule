export const recordingLimit=24*1024*1024;

export function recordingName(header) {
  let name;
  try { name=decodeURIComponent(header || ""); } catch { return ""; }
  name=name.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,"").trim().normalize("NFC");
  return /\.m4a$/i.test(name) ? ([...name.slice(0,-4)].slice(0,100).join("") || "录音")+".m4a" : "";
}

// Read the MP4 track headers. Media payload and optional cover artwork are opaque.
export function isM4a(data) {
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const tag=offset=>String.fromCharCode(...data.subarray(offset,offset+4));
  let remaining=15000;
  function boxes(start,end) {
    const result=[];
    while(start<end){
      if(--remaining<0 || end-start<8)throw Error("Incomplete box");
      const type=tag(start+4);
      let length=view.getUint32(start),header=8;
      if(length===1){
        if(end-start<16 || view.getUint32(start+8)!==0)throw Error("Invalid extended length");
        length=view.getUint32(start+12);header=16;
      }else if(length===0)length=end-start;
      if(length<header || length>end-start)throw Error("Invalid box length");
      result.push({type,body:start+header,end:start+length});
      start+=length;
    }
    return result;
  }
  const children=box=>boxes(box.body,box.end);
  const first=(box,type)=>children(box).find(item=>item.type===type);
  try {
    const root=boxes(0,data.length);
    if(!root.some(b=>b.type==="ftyp" && b.end-b.body>=8) || !root.some(b=>b.type==="mdat" && b.end>b.body))return false;
    let sound=false;
    for(const movie of root.filter(b=>b.type==="moov")){
      for(const track of children(movie).filter(b=>b.type==="trak")){
        const media=first(track,"mdia");if(!media)return false;
        const handler=first(media,"hdlr");
        if(!handler || handler.end-handler.body<12)return false;
        const type=tag(handler.body+8);
        if(type==="vide")return false;
        if(type!=="soun")continue;
        const minf=first(media,"minf"),table=minf && first(minf,"stbl"),desc=table && first(table,"stsd");
        if(!desc || desc.end-desc.body<16 || !view.getUint32(desc.body+4))return false;
        const entries=boxes(desc.body+8,desc.end);
        if(!entries.length || entries.length!==view.getUint32(desc.body+4))return false;
        sound=true;
      }
    }
    return sound;
  }catch{return false;}
}
