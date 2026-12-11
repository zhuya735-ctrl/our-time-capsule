const bad=(status,message)=>{throw Object.assign(new Error(message),{status})};
export async function bounded(req,max){
  if(Number(req.headers.get("content-length"))>max)bad(413,"单个文件过大。");
  const reader=req.body?.getReader();if(!reader)bad(400,"没有收到内容。");
  const chunks=[];let total=0;
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();bad(413,"内容超出大小限制。")}chunks.push(value)}
  const out=new Uint8Array(total);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length}return out;
}
