// Damped displacement of the cord relative to its moving anchors, in CSS pixels.
export function createThreadMotion(){
  let x=0,y=0,vx=0,vy=0;
  const clamp=n=>Math.max(-15,Math.min(15,n));
  return {
    get x(){return x;},get y(){return y;},
    get moving(){return x!==0||y!==0||vx!==0||vy!==0;},
    pull(dx,dy){x=clamp(x-dx*.34);y=clamp(y-dy*.34);},
    reset(){x=y=vx=vy=0;},
    step(seconds){
      // The closed-form spring stays stable across dropped frames and background tabs.
      if(seconds>=2){this.reset();return;}
      const drag=5.0,frequency=7.2,t=Math.max(0,seconds);
      const decay=Math.exp(-drag*t),s=Math.sin(frequency*t),c=Math.cos(frequency*t);
      const bx=(vx+drag*x)/frequency,by=(vy+drag*y)/frequency;
      const previousX=x,previousY=y;
      x=decay*(previousX*c+bx*s);y=decay*(previousY*c+by*s);
      vx=-drag*x+decay*frequency*(bx*c-previousX*s);
      vy=-drag*y+decay*frequency*(by*c-previousY*s);
      if(Math.hypot(x,y)<.075 && Math.hypot(vx,vy)<.9)this.reset();
    }
  };
}

// D3 clips the route at the horizon, viewport and date line before we add slack.
export function projectCord(route,makePath){
  const parts=[];let points;
  const pen={
    moveTo(x,y){points=[[x,y]];parts.push(points);},
    lineTo(x,y){points.push([x,y]);},closePath(){}
  };
  makePath(pen)(route.geometry);
  return parts.map(points=>{
    const samples=[];
    let length=0;
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],[ex,ey]=points[i],dx=ex-x,dy=ey-y,span=Math.hypot(dx,dy);
      if(span<.001)continue;
      const count=Math.max(1,Math.ceil(span/4.5));
      for(let j=0;j<count;j++)samples.push([x+dx*j/count,y+dy*j/count,length+span*j/count]);
      length+=span;
    }
    if(!length)return null;
    const [x,y]=points[0],[ex,ey]=points.at(-1);
    samples.push([ex,ey,length]);
    const chord=Math.hypot(ex-x,ey-y)||1,bow=Math.min(11,length*.105);
    return {samples,length,bowX:-(ey-y)/chord*bow,bowY:(ex-x)/chord*bow*.7+bow*.38};
  }).filter(Boolean);
}

export function cordPaths(parts,motion) {
  const curve=new Path2D(),fibres=new Path2D();
  for(const {samples,length,bowX,bowY} of parts){
    const give=Math.min(1,length/72);
    let previous;
    for(const [px,py,along] of samples){
      const t=along/length;
      const slack=t===0||t===1?0:Math.sin(Math.PI*t);
      const follow=slack*(.94+.09*Math.sin(2*Math.PI*t))*give;
      const x=px+slack*bowX+motion.x*follow,y=py+slack*bowY+motion.y*follow;
      if(!previous){
        curve.moveTo(x,y);fibres.moveTo(x,y);
      }else{
        curve.lineTo(x,y);
        // A single lengthwise filament winds gently through the sheen.
        const dx=x-previous[0],dy=y-previous[1],span=Math.hypot(dx,dy)||1;
        const twist=slack*(.28+.12*Math.sin(along*.091));
        fibres.lineTo(x+dy/span*twist,y-dx/span*twist);
      }
      previous=[x,y];
    }
  }
  return {curve,fibres};
}
