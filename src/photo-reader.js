// A full-size download can continue from the last received byte while the viewer stays open.
const capsulePhotoReader = (() => {
  function failure(status) {
    const text={
      401:"登录已过期，重新登录后可以继续查看照片。",
      403:"当前账号没有查看这张照片的权限。",
      404:"这张照片已移除，请刷新相册。"
    };
    return Object.assign(new Error(text[status] || "本次加载没有完成，可以重试。"),{status});
  }
  const fresh=()=>({bytes:0,parts:[],type:""});
  async function read(url,buffer,total,signal,onProgress) {
    const request=new AbortController();
    const abort=()=>request.abort();
    signal.addEventListener("abort",abort,{once:true});
    if(signal.aborted)abort();
    let timer;
    const heartbeat=()=>{clearTimeout(timer);timer=setTimeout(abort,35000);};
    try {
      heartbeat();
      const resume=total && buffer.bytes>0;
      const response=await fetch(url,{signal:request.signal,headers:resume?{Range:"bytes="+buffer.bytes+"-"}:{},
        ...(total?{cache:"no-store"}:{})});
      if(!response.ok)throw failure(response.status);
      if(response.status===206){
        if(response.headers.get("Content-Range")!=="bytes "+buffer.bytes+"-"+(total-1)+"/"+total){
          Object.assign(buffer,fresh());throw Error("照片下载进度已变化，请重试。");
        }
      }else Object.assign(buffer,fresh());
      const type=response.headers.get("Content-Type") || "";
      if(!type.startsWith("image/"))throw Error("没有收到照片，请重试。");
      const reader=response.body.getReader();buffer.type=type;
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        heartbeat();buffer.parts.push(value);buffer.bytes+=value.byteLength;
        if(total && buffer.bytes>total){Object.assign(buffer,fresh());throw Error("照片大小已变化，请重试。");}
        onProgress(buffer.bytes);
      }
      if(!buffer.bytes || (total && buffer.bytes!==total))throw Error("照片还没有传完，可以继续加载。");
      return new Blob(buffer.parts,{type:buffer.type});
    }finally{clearTimeout(timer);signal.removeEventListener("abort",abort);}
  }
  return {fresh,read};
})();
