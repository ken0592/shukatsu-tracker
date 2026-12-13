import { Group, Mesh, MeshBasicMaterial, SphereGeometry, TorusGeometry, CatmullRomCurve3, TubeGeometry, Vector3 } from './vendor/three.module.min.js';

// Shared modelling tools. Dimensions are radii, Y points up, +Z faces the camera.
const solids=new Map();
const material=new MeshBasicMaterial();
const sides=[-1,1];
function group(parent,x=0,y=0,z=0){
  const item=new Group();
  item.position.set(x,y,z);
  parent?.add(item);
  return item;
}

function shape(parent,geometry,tint,x,y,z,w,h,d,surface){
  const item=new Mesh(geometry,material);
  item.position.set(x,y,z);
  item.scale.set(w,h,d);
  item.userData={tint,surface};
  parent.add(item);
  return item;
}

// A tapered superellipsoid makes a soft triangular ear, a pillow-shaped
// robot shell or a round ceramic body from one shared indexed mesh.
function oval(parent,tint,x,y,z,w,h=w,d=w,surface='soft',power=1,taper=0){
  const radius=Math.max(w,h,d);
  const segments=radius>.42?40:radius>.13?24:16;
  const key=[segments,power,taper].join('/');
  if(!solids.has(key)){
    const geo=new SphereGeometry(1,segments,segments/2);
    if(power!==1 || taper!==0){
      const p=geo.attributes.position,n=geo.attributes.normal;
      const signed=(v,e)=>Math.sign(v)*Math.abs(v)**e;
      const normal=new Vector3();
      for(let i=0;i<p.count;i++){
        const a=p.getX(i),b=p.getY(i),c=p.getZ(i);
        const y=signed(b,power),s=1-taper*y;
        const x=signed(a,power),z=signed(c,power);
        p.setXYZ(i,x*s,y,z*s);
        const nx=signed(a,2-power)/s,nz=signed(c,2-power)/s;
        normal.set(nx,signed(b,2-power)+taper*(x*nx+z*nz),nz).normalize();
        n.setXYZ(i,normal.x,normal.y,normal.z);
      }
    }
    solids.set(key,geo);
  }
  return shape(parent,solids.get(key),tint,x,y,z,w,h,d,surface);
}

function hoop(parent,tint,x,y,z,r,tube,surface='satin',horizontal=false){
  const item=shape(parent,new TorusGeometry(r,tube,10,36),tint,x,y,z,1,1,1,surface);
  if(horizontal) item.rotation.x=Math.PI/2;
  return item;
}

function lifeRing(parent) {
  const ring=group(parent,0,-.55,0);
  for(const s of sides) {
    const patch=.38;
    const start=s === 1 ? .69 : Math.PI-.69;
    const band=new TorusGeometry(.53,.134,16,12,patch);
    const item=shape(ring,band,'#fff4cf',0,0,0,1,1,1,'satin');
    item.rotation.set(Math.PI/2,0,start-patch*.5);
  }
  hoop(ring,'#ff7112',0,0,0,.53,.129,'satin',true);
  return ring;
}

function cord(parent,tint,points,r,surface='soft'){
  const path=new CatmullRomCurve3(points.map(p=>new Vector3(...p)));
  return shape(parent,new TubeGeometry(path,Math.max(8,points.length*3),r,8,false),tint,0,0,0,1,1,1,surface);
}

function eyes(parent,gap,y,z,r,blushY,blushZ,colour='#301827'){
  const result=[];
  for(const s of sides) {
    const eye=group(parent,s*gap,y,z);
    eye.rotation.y=s*.27;
    oval(eye,colour,0,0,0,r,r*1.14,r*.68,'eye');
    result.push(eye);
    if(blushY!=null){
      const cheek=oval(parent,'#ff8e92',s*gap*1.29,blushY,blushZ,r*1.08,r*.53,r*.29);
      cheek.rotation.y=s*.46;
      cheek.rotation.x=.26;
    }
  }
  return result;
}

function blossom(parent,x,y,z,k){
  const sprig=group(parent,x,y,z);
  sprig.scale.setScalar(k);
  for(let i=0;i<5;i++){
    const petal=group(sprig);
    petal.rotation.z=i*Math.PI*.4;
    oval(petal,'#ff78a2',0,.095,0,.079,.104,.046,'satin',.94,-.23);
    oval(petal,'#ffd3dc',0,.09,.035,.032,.058,.019);
  }
  oval(sprig,'#ffb91e',0,0,.06,.061,.061,.042,'metal');
  return sprig;
}

function maple(parent,x,y,z,k){
  const stem=group(parent,x,y,z);
  stem.scale.setScalar(k);
  for(let i=-2;i<=2;i++){
    const twig=group(stem);
    twig.rotation.z=i*.8;
    const l=.12-.021*Math.abs(i);
    oval(twig,i%2?'#fa670e':'#eb2e13',0,l*.87,0,.045,l,.026,'satin',.96,.7);
  }
  cord(stem,'#e35c0c',[[0,.09,.008],[0,0,0],[.03,-.1,.01]],.012);
  return stem;
}

function star(parent,x,y,z,r,tint='#ffbf36'){
  const jewel=group(parent,x,y,z);
  for(let i=0;i<5;i++){
    const ray=group(jewel);
    ray.rotation.z=i*Math.PI*.4;
    oval(ray,tint,0,r*.48,0,r*.24,r*.57,r*.22,'metal',.87,.62);
  }
  oval(jewel,tint,0,0,.002,r*.48,r*.48,r*.27,'metal');
  return jewel;
}

function paws(parent,tint,x,y,z,w=.16){
  return sides.map(s=>{
    const foot=group(parent,s*x,y,z);
    oval(foot,tint,0,0,0,w,w*.67,w*1.18,'satin',.87);
    foot.rotation.y=s*.26;
    return foot;
  });
}

function smile(parent,y,z,width=.076) {
  for(const s of sides){
    cord(parent,'#481e2d',[[0,y,z],[s*width*.52,y-.034,z-.003],[s*width,y-.012,z-.009]],.012);
  }
  oval(parent,'#673032',0,y+.027,z,.042,.031,.024,'satin',.95,-.32);
}

export { group, sides, oval, hoop, lifeRing, cord, eyes, blossom, maple, star, paws, smile };
