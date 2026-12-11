import assert from "node:assert/strict";
import {geoPath,geoEquirectangular,geoOrthographic} from "d3-geo";
import {createThreadMotion,projectCord,cordPaths} from "../src/red-thread.mjs";

class RecordedPath {
  points=[];
  moveTo(x,y){this.points.push({x,y,move:true});}
  lineTo(x,y){this.points.push({x,y});}
  quadraticCurveTo(){}
}
globalThis.Path2D=RecordedPath;
const motion=createThreadMotion();
const route=(from,to)=>({geometry:{type:"LineString",coordinates:[from,to]}});
const flat=geoEquirectangular().scale(140).translate([480,250]);
const parts=projectCord(route([80,27],[117,39]),pen=>geoPath(flat,pen));
const still=cordPaths(parts,motion).curve.points;
motion.pull(36,0);
const displaced=cordPaths(parts,motion).curve.points;
assert.deepEqual(displaced[0],still[0]);assert.deepEqual(displaced.at(-1),still.at(-1));
const mid=Math.floor(still.length/2);
assert.ok(displaced[mid].x<still[mid].x-3);
let overshot=false;
for(let i=0;i<240;i++){motion.step(1/120);overshot ||= motion.x>0.1;}
assert.ok(overshot);assert.equal(motion.moving,false);
assert.deepEqual(cordPaths(parts,motion).curve.points,still);
motion.pull(30,10);motion.step(3);
assert.equal(motion.moving,false,"a resumed tab must not replay a stale drag");
const seam=projectCord(route([165,10],[-167,18]),pen=>geoPath(flat,pen));
assert.equal(seam.length,2);assert.ok(seam.every(p=>p.length<80));
const globe=geoOrthographic().rotate([0,0]);
assert.equal(projectCord(route([150,10],[156,32]),pen=>geoPath(globe,pen)).length,0);
console.log("Passed anchored ends, drag lag, overshoot/settling, date-line split and hidden hemisphere.");

