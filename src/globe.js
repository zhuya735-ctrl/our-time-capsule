import {geoInterpolate,geoDistance} from "d3-geo";
import {createThreadMotion} from "./red-thread.mjs";
import {createPainter} from "./cartography.mjs";

const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const wrap=lon=>((lon+180)%360+360)%360-180;

export function mount(canvas,groups,initial,onPick,initialMode,cityList,routes=[]){
 const painter=createPainter(canvas,cityList);
 if(!painter)throw Error("浏览器暂时无法绘制地图，仍可从城市列表翻看照片。");
 const markers=groups.filter(g=>g.city);
 const firstPair=routes.find(r=>r.key.slice(6).split("-").includes(initial?.key));
 const center=firstPair?geoInterpolate(...firstPair.geometry.coordinates)(.5):[initial?.city?.[5]??108,initial?.city?.[4]??30];
 const cameras={globe:{lat:center[1],lon:center[0],zoom:1},flat:{lat:0,lon:0,zoom:1}};
 const motion=createThreadMotion(),preference=window.matchMedia("(prefers-reduced-motion: reduce)");
 let lastFrame=null;
 let mode=initialMode,selected=initial?.key,frame=0,pan=null,pinch=null;
 const fingers=new Map();
 const camera=()=>cameras[mode];
 function constrain(){
   const c=camera();
   const limit=mode==="globe"?89.5:90*(1-1/c.zoom);
   c.lat=clamp(c.lat,-limit,limit);c.lon=wrap(c.lon);
 }
 function draw(){
   if(!frame)frame=requestAnimationFrame(now=>{
     frame=0;
     if(motion.moving && lastFrame!==null)motion.step((now-lastFrame)/1000);
     painter.paint({mode,...camera(),selected,markers,routes},motion);
     if(motion.moving){lastFrame=now;draw();}else lastFrame=null;
   });
 }
 function rest(){motion.reset();lastFrame=null;}
 function pull(dx,dy){if(routes.length&&!preference.matches)motion.pull(dx,dy);}
 function changeMotion(){if(preference.matches){rest();draw();}}
 preference.addEventListener("change",changeMotion);
 function scaleTo(value){camera().zoom=clamp(value,1,16);constrain();draw();}
 function hit(e){const r=canvas.getBoundingClientRect();return painter.hit(e.clientX-r.left,e.clientY-r.top);}
 const span=()=>{const [a,b]=fingers.values();return Math.max(1,Math.hypot(b.x-a.x,b.y-a.y));};
 canvas.onpointerdown=e=>{
   if(e.button!==0||fingers.size>=2)return;
   fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
   if(fingers.size===2){pinch={span:span(),zoom:camera().zoom};pan=null;return;}
   pan={id:e.pointerId,x:e.clientX,y:e.clientY,...camera(),drag:false};
 };
 canvas.onpointermove=e=>{
   if(!fingers.has(e.pointerId)){if(e.pointerType==="mouse")canvas.title=hit(e)?.name||"";return;}
   const previous=fingers.get(e.pointerId);
   fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(pinch){scaleTo(pinch.zoom*span()/pinch.span);return;}
   if(pan?.id!==e.pointerId)return;
   const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
   if(Math.hypot(dx,dy)>4)pan.drag=true;
   if(pan.drag){
     const speed=180/(Math.PI*Math.max(1,painter.scale));
     const oldLat=camera().lat;
     camera().lon=pan.lon-dx*speed;camera().lat=pan.lat+dy*speed;constrain();
     pull(e.clientX-previous.x,(camera().lat-oldLat)/speed);draw();
   }
 };
 function release(e,click){
   if(!fingers.delete(e.pointerId))return;
   const picked=click&&pan?.id===e.pointerId&&!pan.drag&&!pinch?hit(e):null;
   pan=null;pinch=null;
   if(fingers.size){const [id,p]=fingers.entries().next().value;pan={id,...p,...camera(),drag:true};}
   if(picked)onPick(picked.key);
 }
 canvas.onpointerup=e=>release(e,true);
 canvas.onpointercancel=canvas.onlostpointercapture=e=>release(e,false);
 canvas.onkeydown=e=>{
   const moves={ArrowLeft:[0,-12],ArrowRight:[0,12],ArrowUp:[10,0],ArrowDown:[-10,0]};
   if(!moves[e.key])return;e.preventDefault();const c=camera();
   const oldLat=c.lat;
   c.lat+=moves[e.key][0]/c.zoom;c.lon+=moves[e.key][1]/c.zoom;constrain();
   pull(-moves[e.key][1],(c.lat-oldLat)*c.zoom);draw();
 };
 const observer=new ResizeObserver(draw);observer.observe(canvas);draw();
 return {
   setMode(value){rest();mode=value;pan=null;pinch=null;fingers.clear();draw();},
   frameRoute(route){
     const [a,b]=route.geometry.coordinates,mid=geoInterpolate(a,b)(.5);
     const c=camera(),span=Math.max(.005,Math.sin(geoDistance(a,b)/2));
     c.lat=mid[1];c.lon=mid[0];c.zoom=clamp((mode==="globe"?.66:1.25)/span,1,12);
     rest();constrain();draw();
   },
   zoom(factor){scaleTo(camera().zoom*factor);},
   focus(g){rest();selected=g?.key;if(g?.city){const c=camera();if(mode==="flat")c.zoom=Math.max(2.7,c.zoom);c.lat=g.city[4];c.lon=g.city[5];constrain();}draw();},
   destroy(){observer.disconnect();cancelAnimationFrame(frame);preference.removeEventListener("change",changeMotion);}
 };
}
