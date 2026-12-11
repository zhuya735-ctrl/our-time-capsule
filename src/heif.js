// Read the Exif metadata item, without decoding the photograph or requesting a URL.
// Offsets in iloc can be relative to a base offset, the file, or an idat payload.
function capsuleHeifExif(bytes) {
  const tag=(pos)=>String.fromCharCode(...bytes.subarray(pos,pos+4));
  function reader(start,end){
    let pos=start;
    return {get pos(){return pos;},uint(width){
      if(width>8||pos+width>end)throw Error("invalid field");
      let n=0;
      for(let i=0;i<width;i++)n=n*256+bytes[pos++];
      if(!Number.isSafeInteger(n))throw Error("invalid offset");
      return n;
    }};
  }
  function* boxes(start,end){
    let count=0;
    while(start+8<=end){
      if(++count>8192)throw Error("too many boxes");
      const r=reader(start,end);
      let size=r.uint(4);const type=tag(r.pos);r.uint(4);
      if(size===1)size=r.uint(8);
      if(size===0)size=end-start;
      if(size<r.pos-start||size>end-start)throw Error("invalid box");
      yield {type,start:r.pos,end:start+size};
      start+=size;
    }
  }
  const meta=Array.from(boxes(0,bytes.length)).find(b=>b.type==="meta");
  if(!meta)return null;
  const children=Array.from(boxes(meta.start+4,meta.end));
  const box=name=>children.find(b=>b.type===name);
  const iinf=box("iinf"),iloc=box("iloc"),idat=box("idat");
  if(!iinf||!iloc)return null;
  const exifIds=[];
  for(const entry of boxes(iinf.start+4+(bytes[iinf.start]===0?2:4),iinf.end)){
    const version=bytes[entry.start];
    if(entry.type!=="infe"||![2,3].includes(version))continue;
    const r=reader(entry.start+4,entry.end),id=r.uint(version===2?2:4);
    if(r.uint(2)===0&&r.pos+4<=entry.end&&tag(r.pos)==="Exif")exifIds.push(id);
  }
  if(!exifIds.length)return null;
  let wanted=exifIds[0];
  const pitm=box("pitm"),iref=box("iref");
  if(pitm&&iref&&exifIds.length>1){
    const primary=reader(pitm.start+4,pitm.end).uint(bytes[pitm.start]===0?2:4);
    const width=bytes[iref.start]===0?2:4;
    for(const ref of boxes(iref.start+4,iref.end)){
      if(ref.type!=="cdsc")continue;
      const r=reader(ref.start,ref.end),from=r.uint(width),count=r.uint(2);
      for(let i=0;i<count;i++)if(r.uint(width)===primary&&exifIds.includes(from))wanted=from;
    }
  }
  const r=reader(iloc.start+4,iloc.end),version=bytes[iloc.start];
  if(version>2)return null;
  const a=r.uint(1),b=r.uint(1),offsetSize=a>>4,lengthSize=a&15,baseSize=b>>4,indexSize=version?b&15:0;
  const idWidth=version===2?4:2,count=r.uint(idWidth);
  for(let i=0;i<count;i++){
    const id=r.uint(idWidth),method=version?r.uint(2)&15:0,external=r.uint(2),base=r.uint(baseSize);
    const num=r.uint(2),parts=[];
    if(num>1024)return null;
    let total=0;
    for(let j=0;j<num;j++){
      r.uint(indexSize);
      const offset=r.uint(offsetSize),length=r.uint(lengthSize);
      if(id!==wanted)continue;
      if(external||method>1||(method===1&&!idat))return null;
      const limit=method===1?idat.end:bytes.length;
      const start=(method===1?idat.start:0)+base+offset;
      const size=length||limit-start;
      if(start>limit||size>limit-start||total+size>bytes.length)return null;
      total+=size;parts.push(bytes.subarray(start,start+size));
    }
    if(id!==wanted)continue;
    let item=parts[0];
    if(parts.length>1){
      item=new Uint8Array(total);let cursor=0;
      for(const part of parts){item.set(part,cursor);cursor+=part.length;}
    }
    if(!item||item.length<8)return null;
    const skip=4+new DataView(item.buffer,item.byteOffset,item.byteLength).getUint32(0);
    return skip+4<=item.length?item.subarray(skip):null;
  }
  return null;
}
