import {openTrack,decodeTrack,closeTrack} from "../vendor/alac-0.1.1/index.mjs";

function waveHeader(track,size) {
  const header=new Uint8Array(44),v=new DataView(header.buffer);
  const tag=(at,name)=>header.set(new TextEncoder().encode(name),at);
  const frameBytes=track.channels*track.bytesPerSample;
  tag(0,"RIFF");v.setUint32(4,size+36,true);tag(8,"WAVE");tag(12,"fmt ");
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,track.channels,true);
  v.setUint32(24,track.sampleRate,true);v.setUint32(28,track.sampleRate*frameBytes,true);
  v.setUint16(32,frameBytes,true);v.setUint16(34,track.bits,true);
  tag(36,"data");v.setUint32(40,size,true);return header;
}
self.onmessage=({data})=>{
  let track;
  try{
    track=openTrack(new Uint8Array(data));
    if(!track)throw Error("此浏览器无法解码这段录音，可保存原文件收听。");
    const frameBytes=track.channels*track.bytesPerSample,size=track.samples*frameBytes;
    if(!Number.isSafeInteger(size)||!size||size>128*1024*1024)throw Error("这段录音较长，请保存原文件收听。");
    const parts=[waveHeader(track,size)];
    for(let i=0;i<track.samples;i+=65536){
      const count=Math.min(track.samples-i,65536);
      const chunk=decodeTrack(track,i,count);
      if(chunk.length!==count*frameBytes)throw Error("未能解码这段录音，可保存原文件收听。");
      parts.push(new Blob([chunk]));
    }
    self.postMessage({audio:new Blob(parts,{type:"audio/wav"})});
  }catch(error){self.postMessage({error:error.message});}
  finally{if(track)closeTrack(track);self.close();}
};
