import assert from "node:assert/strict";
import vm from "node:vm";
import {build} from "esbuild";

const {outputFiles}=await build({entryPoints:["src/cartography.mjs"],bundle:true,write:false,format:"iife",globalName:"map"});
const marks=new Map();
function graphics(){
  let first;
  const gradients=()=>({addColorStop(){}});
  return new Proxy({
    createLinearGradient:gradients,createRadialGradient:gradients,measureText:s=>({width:s.length*12}),
    beginPath(){first=null;},arc(x,y){first??=[x,y];},moveTo(x,y){first??=[x,y];},
    fill(){if(first&&["#b74040","#789ab2","#aaa9a6"].includes(this.fillStyle))marks.set(this.fillStyle,first);},
    isPointInPath:()=>false,isPointInStroke:()=>false
  },{get:(o,k)=>o[k]??(()=>{})});
}
class TracePath{moveTo(){}lineTo(){}closePath(){}arc(){}quadraticCurveTo(){}}
const painter=vm.runInNewContext(outputFiles[0].text+";map.createPainter",{
  Path2D:TracePath,window:{devicePixelRatio:2},document:{createElement:()=>({getContext:graphics})},Intl
});
const city=["1159149793","合肥","Hefei","CN",31.82,117.23];
for(const [mode,width,height] of [["globe",357,290],["flat",760,450]]){
  marks.clear();
  const canvas={clientWidth:width,clientHeight:height,getContext:graphics};
  const map=painter(canvas,[city]),g={key:city[0],city,name:"合肥",kinds:["together","remote","daily"]};
  map.paint({mode,zoom:1,lat:mode==="globe"?city[4]:0,lon:city[5],selected:g.key,markers:[g],routes:[]},{x:0,y:0});
  assert.equal(marks.size,3);
  const [blueX]=marks.get("#789ab2");
  assert.ok(marks.get("#b74040")[0]<blueX);
  assert.ok(marks.get("#aaa9a6")[0]>blueX);
  for(const [x,y] of marks.values())assert.equal(map.hit(x,y)?.key,g.key);
}
console.log("PASS three distinct painted symbols and clickable offsets in phone globe and desktop map projections.");
