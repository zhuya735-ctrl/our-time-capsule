import {geoGraticule,geoEquirectangular,geoOrthographic,geoPath} from "d3-geo";
import {projectCord,cordPaths} from "./red-thread.mjs";
import {feature} from "topojson-client";
import topology from "./boundaries.json";
import names from "./map-labels.json";
import cityOrder from "./city-order.json";

const land=feature(topology,topology.objects.land);
const countries=feature(topology,topology.objects.countries);
const provinces=feature(topology,topology.objects.provinces);
const grid=geoGraticule().step([30,30])();
const rad=Math.PI/180;
const regions=typeof Intl.DisplayNames==="function"?new Intl.DisplayNames(["zh-CN"],{type:"region"}):null;
const countryNames=names.countries.map(([area,x,y,name,iso])=>[area,x,y,/^[A-Z]{2}$/.test(iso)&&regions?regions.of(iso):name]);
const inside=(r,x,y)=>x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];

export function createPainter(canvas,cityList){
 const display=canvas.getContext("2d");
 const base=document.createElement("canvas"),ctx=base.getContext("2d");
 if(!display||!ctx)return null;
 const byId=new Map(cityList.map(c=>[c[0],c]));
 const cities=cityOrder.map(id=>byId.get(id)).filter(Boolean);
 const globe=geoOrthographic().precision(.65),flat=geoEquirectangular().precision(.65);
 let hitPoints=[],hitRoutes=[],cords=[],mapClip,scale=1,cache=null;
 function paintBase({mode,lat,lon,zoom,selected,markers,routes},w,h,dpr){
   if(base.width!==canvas.width||base.height!==canvas.height){base.width=canvas.width;base.height=canvas.height;}
   ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
   const sphere=mode==="globe";
   scale=zoom*(sphere?Math.min(w*.437,h*.419):Math.min((w-20)/(2*Math.PI),(h-12)/Math.PI));
   const shift=sphere?h*.51:h*.5+scale*lat*rad;
   const projection=(sphere?globe:flat).scale(scale).translate([w/2,shift]).rotate([-lon,sphere?-lat:0,0]).clipExtent([[0,0],[w,h]]);
   const path=geoPath(projection,ctx);
   function shape(geo,fill,stroke,width){
     ctx.beginPath();path(geo);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
   }
   const cx=w/2,cy=shift,extent=sphere?scale:Math.min(w,h);
   const globeTone=ctx.createRadialGradient(cx-extent*.38,cy-extent*.46,extent*.02,cx,cy,extent*1.21);
   globeTone.addColorStop(0,"#60738b");globeTone.addColorStop(.64,"#344862");globeTone.addColorStop(1,"#213149");
   mapClip=new Path2D();geoPath(projection,mapClip)({type:"Sphere"});
   if(sphere && zoom<1.6){
     const shade=ctx.createRadialGradient(cx,cy+scale*.66,0,cx,cy+scale*.66,scale*1.07);
     shade.addColorStop(0,"rgba(41,34,38,.23)");shade.addColorStop(1,"rgba(41,34,38,0)");
     ctx.save();ctx.translate(0,(cy+scale*.66)*.44+scale*.17);ctx.scale(1,.56);
     ctx.fillStyle=shade;ctx.fillRect(0,0,w,h*2);ctx.restore();
   }
   if(sphere && zoom<=1.12){
     const ring=scale+7;
     ctx.beginPath();ctx.arc(cx,cy,ring,0,2*Math.PI);ctx.strokeStyle="rgba(149,123,88,.42)";ctx.lineWidth=.75;ctx.stroke();
     ctx.beginPath();
     for(let i=0;i<48;i++){
       const a=i*Math.PI/24,cs=Math.cos(a),sn=Math.sin(a),outer=ring+(i%4===0?3:1.5);
       ctx.moveTo(cx+ring*cs,cy+ring*sn);ctx.lineTo(cx+outer*cs,cy+outer*sn);
     }
     ctx.stroke();
   }
   shape({type:"Sphere"},globeTone,sphere?"#aa947d":"#857e83",.9);
   shape(grid,null,"rgba(227,218,202,.16)",.65);
   const paper=ctx.createLinearGradient(0,0,w,h);
   paper.addColorStop(0,"#f8ecd7");paper.addColorStop(.52,"#ebd9bb");paper.addColorStop(1,"#d8be9e");
   shape(land,paper,"#b59977",.7);
   shape(provinces,null,zoom>1.5?"rgba(136,106,82,.67)":"rgba(136,106,82,.48)",zoom>1.5?.65:.46);
   shape(countries,null,"#907760",zoom>1.4?.96:.69);
   if(sphere){
     const light=ctx.createRadialGradient(cx-scale*.26,cy-scale*.29,scale*.48,cx,cy,scale*1.01);
     light.addColorStop(0,"rgba(22,28,44,0)");light.addColorStop(.74,"rgba(22,28,44,.03)");light.addColorStop(1,"rgba(22,28,44,.32)");
     ctx.fillStyle=light;ctx.fill(mapClip);
     ctx.strokeStyle="rgba(246,215,171,.75)";ctx.lineWidth=1.0;ctx.stroke(mapClip);
   }
   // Material colours depend only on the camera. Cache gradients with the projected atlas.
   cords=routes.flatMap(route=>projectCord(route,pen=>geoPath(projection,pen)).map(part=>{
     const [x,y]=part.samples[0],[ex,ey]=part.samples.at(-1);
     const body=display.createLinearGradient(x,y,ex,ey),gloss=display.createLinearGradient(x,y,ex,ey);
     for(const [t,color] of [[0,"#7b2938"],[.24,"#af4148"],[.43,"#cb625b"],[.64,"#9b3342"],[.82,"#bd5654"],[1,"#772a3c"]])body.addColorStop(t,color);
     for(const [t,color] of [[0,"#eab6a015"],[.22,"#e9b8a440"],[.39,"#ffe0c5db"],[.55,"#ecb8a02a"],[.77,"#f3cab18f"],[1,"#d69d900c"]])gloss.addColorStop(t,color);
     return {route,parts:[part],body,gloss};
   }));
   const sinLat=Math.sin(lat*rad),cosLat=Math.cos(lat*rad);
   function point(lng,latitude,margin=0){
     if(sphere){const v=latitude*rad;if(sinLat*Math.sin(v)+cosLat*Math.cos(v)*Math.cos((lng-lon)*rad)<(margin ? .31 : .035))return;}
     const p=projection([lng,latitude]);if(p[0]<margin||p[1]<margin||p[0]>w-margin||p[1]>h-margin)return;return p;
   }
   const occupied=[];
   // Controls sit outside the atlas plate.
   function available(box){
     if(sphere){
       const dx=Math.max(Math.abs(box[0]-cx),Math.abs(box[2]-cx));
       const dy=Math.max(Math.abs(box[1]-cy),Math.abs(box[3]-cy));
       if(dx*dx+dy*dy>(scale-3)*(scale-3))return false;
     }
     return box[0]>=2&&box[1]>=2&&box[2]<=w-2&&box[3]<=h-2&&!occupied.some(r=>box[0]<r[2]&&box[2]>r[0]&&box[1]<r[3]&&box[3]>r[1]);
   }
   function dot(x,y,r,fill,stroke){
     ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();
     if(stroke){ctx.lineWidth=1;ctx.strokeStyle=stroke;ctx.stroke();}
   }
   const marked=new Set(markers.map(m=>m.key));
   hitPoints=[];
   for(const m of markers){const p=point(m.city[5],m.city[4]);if(!p)continue;const kinds=m.kinds||[],marks=[];
     if(kinds.includes("remote"))marks.push({kind:"remote",dx:0});
     if(kinds.includes("together"))marks.push({kind:"together",dx:marks.length?-11:0});
     if(kinds.includes("daily"))marks.push({kind:"daily",dx:marks.length?10:0});
     hitPoints.push({key:m.key,name:m.name,x:p[0],y:p[1],marks});
     occupied.push([p[0]+Math.min(0,...marks.map(a=>a.dx))-6,p[1]-6,p[0]+Math.max(0,...marks.map(a=>a.dx))+6,p[1]+6]);}
   const active=hitPoints.find(m=>m.key===selected);
   const joined=new Set(routes.flatMap(route=>route.key.slice(6).split("-")));
   for(const m of hitPoints)m.threaded=joined.has(m.key);
   ctx.font="600 13px system-ui,sans-serif";
   if(active){
     const label=active.name.length>16?active.name.slice(0,15)+"…":active.name;
     const width=ctx.measureText(label).width+14;
     const left=Math.min(Math.max(3,active.x+10),w-width-3),top=Math.max(3,Math.min(h-26,active.y-27));
     active.caption=label;active.box=[left,top,left+width,top+23];occupied.push(active.box);
   }
   const partner=active?.threaded && hitPoints.find(m=>m!==active && routes.some(r=>{
     const ends=r.key.slice(6).split("-");return ends.includes(active.key)&&ends.includes(m.key);
   }));
   if(partner){
     ctx.font="500 12px system-ui,sans-serif";
     const text=partner.name.slice(0,16),width=ctx.measureText(text).width+12;
     const x=partner.x,y=partner.y;
     for(const [left,top] of [[x-width-9,y+5],[x+9,y+5],[x-width-9,y-24],[x+9,y-24]]){
       const box=[left,top,left+width,top+20];if(!available(box))continue;
       partner.caption=text;partner.box=box;occupied.push(box);break;
     }
   }
   ctx.lineJoin="round";ctx.textBaseline="middle";
   function nameAt(text,p,kind){
     const city=kind==="city",country=kind==="country";
     const size=country?13:city?11:10.5;
     ctx.font=country?`600 ${size}px Georgia,"Songti SC","Noto Serif CJK SC",serif`:`500 ${size}px system-ui,sans-serif`;
     const width=ctx.measureText(text).width;
     const positions=city?[[p[0]+5,p[1]-2],[p[0]-width-5,p[1]-2],[p[0]-width/2,p[1]-11]]:[[p[0]-width/2,p[1]]];
     for(const [x,y] of positions){
       const box=[x-5,y-size/2-3,x+width+5,y+size/2+3];if(!available(box))continue;
       occupied.push(box);ctx.strokeStyle=country?"#fff2dc":"#fff6e5";ctx.lineWidth=city?2.15:2.1;ctx.strokeText(text,x,y);
       ctx.fillStyle=country?"#322c30":city?"#252e42":"#594c4b";ctx.fillText(text,x,y);
       if(city){dot(p[0],p[1],1.85,"#343c50","#fff4dc");occupied.push([p[0]-2,p[1]-2,p[0]+2,p[1]+2]);}
       return true;
     }
     return false;
   }
   for(const [area,x,y,name] of countryNames){
     if(area*rad*rad*scale*scale<1900)break;
     const p=point(x,y,12);if(p)nameAt(name,p,"country");
   }
   const limit=Math.min(cities.length,Math.max(90,Math.round(scale*scale/100)));
   const mapArea=Math.min(w*h,(sphere?Math.PI:2*Math.PI*Math.PI)*scale*scale);
   const cityBudget=Math.max(3,Math.min(42,Math.floor(mapArea/(zoom<1.45?10000:5000))));
   if(scale>300){
     for(const [area,x,y,name] of names.regions){
       if(area*rad*rad*scale*scale<1700)break;
       const p=point(x,y,10);if(p)nameAt(name,p,"region");
     }
   }
   let cityCount=0;
   for(let i=0;i<limit&&cityCount<cityBudget;i++){
     const c=cities[i];if(marked.has(c[0]))continue;
     const p=point(c[5],c[4],10);if(p&&nameAt(c[1],p,"city"))cityCount++;
   }
 }
 function drawPin(m,selected){
   const r=m.key===selected?5.1:4.6;
   for(const {kind,dx} of m.marks){
     const x=m.x+dx,y=m.y;
     display.beginPath();
     if(kind==="together"){
       display.moveTo(x,y+r);display.bezierCurveTo(x-r*2.2,y-r*.4,x-r*.82,y-r*1.8,x,y-r*.65);
       display.bezierCurveTo(x+r*.82,y-r*1.8,x+r*2.2,y-r*.4,x,y+r);
     }else if(kind==="remote")display.arc(x,y,r,0,2*Math.PI);
     else{display.moveTo(x,y-r);display.lineTo(x+r*.86,y);display.lineTo(x,y+r);display.lineTo(x-r*.86,y);}
     display.closePath();display.lineWidth=1.05;display.strokeStyle="#fff3db";
     display.fillStyle=kind==="together"?"#b74040":kind==="remote"?"#789ab2":"#aaa9a6";
     display.fill();display.stroke();
   }
 }
 function drawCaption(m,selected){
   if(!m.box)return;
   const [x,y,x2,y2]=m.box,active=m.key===selected;
   display.beginPath();if(display.roundRect)display.roundRect(x,y,x2-x,y2-y,5);else display.rect(x,y,x2-x,y2-y);
   display.fillStyle=active?"#283449":"#fbf0da";display.fill();
   display.strokeStyle=active?"#d8b78c":"#ba9c7c";display.lineWidth=.8;display.stroke();
   display.font=(active?"600 13px":"500 12px")+" system-ui,sans-serif";display.textBaseline="middle";
   display.fillStyle=active?"#fff2d9":"#573b39";display.fillText(m.caption,x+(active?7:6),(y+y2)/2);
 }
 function paint(state,motion){
   const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
   const dpr=Math.min(window.devicePixelRatio||1,2);
   const key=[w,h,dpr,state.mode,state.lat,state.lon,state.zoom,state.selected,state.markers,state.routes];
   if(!cache || key.some((v,i)=>v!==cache[i])){
     if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
     paintBase(state,w,h,dpr);cache=key;
   }
   display.setTransform(1,0,0,1,0,0);display.clearRect(0,0,canvas.width,canvas.height);display.drawImage(base,0,0);
   display.setTransform(dpr,0,0,dpr,0,0);
   hitRoutes=[];display.save();display.clip(mapClip);display.lineCap="round";display.lineJoin="round";
   for(const {route,parts,body,gloss} of cords){
     const {curve,fibres}=cordPaths(parts,motion);
     display.save();display.translate(.28,.62);display.strokeStyle="rgba(57,28,33,.27)";display.lineWidth=2.05;display.stroke(curve);display.restore();
     display.strokeStyle="#742a38";display.lineWidth=1.95;display.stroke(curve);
     display.strokeStyle=body;display.lineWidth=1.49;display.stroke(curve);
     display.strokeStyle=gloss;display.lineWidth=.48;display.stroke(fibres);
     hitRoutes.push({key:route.key,name:route.name,curve});
   }
   display.restore();
   for(const m of hitPoints)drawPin(m,state.selected);
   for(const m of hitPoints)drawCaption(m,state.selected);
 }
 function hit(x,y){
   let best=22,found;
   for(const m of hitPoints){const d=Math.min(Math.hypot(m.x-x,m.y-y),...m.marks.map(a=>Math.hypot(m.x+a.dx-x,m.y-y)));if(d<best){best=d;found=m;}}
   const marker=found||hitPoints.find(m=>m.box&&inside(m.box,x,y));
   if(marker && (best<=9 || (marker.box&&inside(marker.box,x,y))))return marker;
   display.save();display.resetTransform();display.lineWidth=15;display.setLineDash([]);
   const route=display.isPointInPath(mapClip,x,y) && hitRoutes.find(r=>display.isPointInStroke(r.curve,x,y));
   display.restore();return route||marker;
 }
 return {paint,hit,get scale(){return scale;}};
}
