import { Matrix3 } from './vendor/three.module.min.js';
import { createCompanion } from './mascot-rig.js';

// Orthographic renderer for the small transparent mascot canvases. A local
// depth buffer avoids creating a GPU context per view, including on phones.
// Each material samples a studio light probe using its view-space normals.
const clamp = x=>Math.max(0, Math.min(1, x));
const probes = new Map();
const N = 128;
function lightProbe(tint, surface) {
  const key=tint+surface;
  if (probes.has(key)) return probes.get(key);
  const rgb=parseInt(tint.slice(1),16);
  const color=[rgb>>16, (rgb>>8)&255, rgb&255];
  const lamp=new Uint8ClampedArray(N*N*4);
  const metal=surface==='metal', glass=surface==='glass', eye=surface==='eye';
  for (let j=0; j<N; j++) for (let i=0; i<N; i++) {
    const x=i*2/(N-1)-1, y=j*2/(N-1)-1;
    const z=Math.sqrt(Math.max(0,1-x*x-y*y));
    const keyLight=clamp(.48-.32*x+.43*y+.24*z);
    const edge=(1-z)**3;
    const rim=clamp(.68*x+.69*y-.24*z)**3;
    const velour=surface==='soft';
    const glow=surface==='light';
    const spec=clamp(-.385*x+.44*y+.810*z);
    const strip=clamp(.653*x+.152*y+.742*z);
    const gloss = velour ? .11*spec**12 : .34*spec**48+.11*strip**48;
    const silk = .66+.43*keyLight+.05*edge;
    for(let c=0;c<3;c++){
      const blue=c/2;
      let base=color[c];
      const bounce = clamp(-y-.26)*(.16-.10*blue);
      const warmth = (1-blue)*.045*(keyLight-.5);
      let value=base*(silk+warmth)+
        (255-base*.6)*(gloss+rim*.6+bounce+edge*(.12+blue*.06)) + blue*16*(1-keyLight);
      if (metal){
        const band=Math.exp(-(((y+.15+x*.15)*6)**2));
        value=base*(.47+.68*keyLight-.28*band)+
          235*(spec**22+strip**64+.39*edge+.34*rim+.22*bounce);
      } else if (glass) {
        const caustic=(1+Math.sin(8*x-4*y+z*4+c*1.5))*.5;
        value=base*(.65+.33*keyLight) + 42*caustic+edge*120+rim*70+
          195*(spec**55+strip**59)+clamp(-y-.23)*80;
      } else if(eye){
        const sparkle=((x+.3)/.263)**2+((y-.32)/.225)**2;
        const glint=((x-.36)/.127)**2+((y+.24)/.123)**2;
        value=base*(.58+clamp(-y)*2.1)+17*keyLight**3+68*edge+
          247*clamp((1-sparkle)*4)+219*clamp((1-glint)*4)+58*strip**18;
      } else if(glow) {
        value=base+(255-base)*(.25*keyLight+.52*edge);
      }
      lamp[(j*N+i)*4+c]=value;
    }
  }
  probes.set(key,lamp);
  return lamp;
}

export function createStudio(key,size) {
  const model=createCompanion(key);
  let output;
  const depth=new Float32Array(size*size);
  const normal=new Matrix3();
  const scale=size/2.42;
  const items=[];
  model.root.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const geometry=mesh.geometry;
    const {tint,surface}=mesh.userData;
    items.push({mesh, probe:lightProbe(tint,surface),
      v:new Float32Array(geometry.attributes.position.count*5),
      index:geometry.index.array, p:geometry.attributes.position.array, n:geometry.attributes.normal.array});
  });
  function project({mesh,v,index,p,n,probe}) {
    if (!mesh.visible) return;
    const glow=mesh.userData.glow || 0;
    const m=mesh.matrixWorld.elements;
    const d=normal.getNormalMatrix(mesh.matrixWorld).elements;
    for(let i=0,j=0; i<p.length; i+=3,j+=5){
      const x=p[i],y=p[i+1],z=p[i+2];
      v[j]=size*.5+scale*(m[0]*x+m[4]*y+m[8]*z+m[12]);
      v[j+1]=size*.5-scale*(m[1]*x+m[5]*y+m[9]*z+m[13]);
      v[j+2]=scale*(m[2]*x+m[6]*y+m[10]*z+m[14]);
      const nx=n[i],ny=n[i+1],nz=n[i+2];
      const a=d[0]*nx+d[3]*ny+d[6]*nz;
      const b=d[1]*nx+d[4]*ny+d[7]*nz;
      const c=d[2]*nx+d[5]*ny+d[8]*nz;
      const factor=(N-1)*.5/(Math.sqrt(a*a+b*b+c*c)||1);
      v[j+3]=N*.5+a*factor;
      v[j+4]=N*.5+b*factor;
    }
    for(let i=0; i<index.length; i+=3) {
      const a=index[i]*5,b=index[i+1]*5,c=index[i+2]*5;
      const x=v[a], y=v[a+1], bx=v[b]-x, by=v[b+1]-y, cx=v[c]-x, cy=v[c+1]-y;
      const cross=by*cx-bx*cy;
      if (cross<.00001) continue;
      const x0=Math.max(0, Math.ceil(Math.min(x,v[b],v[c])-.5));
      const x1=Math.min(size-1, Math.floor(Math.max(x,v[b],v[c])-.5));
      const y0=Math.max(0, Math.ceil(Math.min(y,v[b+1],v[c+1])-.5));
      const y1=Math.min(size-1, Math.floor(Math.max(y,v[b+1],v[c+1])-.5));
      const inv=1/cross;
      for (let row=y0;row<=y1;row++){
        const dy=row+.5-y;
        let l=(cx*dy-cy*(x0+.5-x))*inv;
        let r=(by*(x0+.5-x)-bx*dy)*inv;
        for(let col=x0;col<=x1;col++,l-=cy*inv,r+=by*inv){
          const h=1-l-r;
          if (h<-.00001||l<-.00001||r<-.00001) continue;
          const k=row*size+col;
          const z=v[a+2]*h+v[b+2]*l+v[c+2]*r;
          if(z<depth[k]) continue;
          depth[k]=z;
          const u=(v[a+3]*h+v[b+3]*l+v[c+3]*r)|0;
          const w=(v[a+4]*h+v[b+4]*l+v[c+4]*r)|0;
          const j=(w*N+u)*4, t=k*4;
          output[t]=probe[j]+glow*111;
          output[t+1]=probe[j+1]+glow*61;
          output[t+2]=probe[j+2]+glow*18;
          // The crystal bell lets some of the background through.
          output[t+3]=mesh.userData.glow === undefined ? 255 : 209+glow*46;
        }
      }
    }
  }

  // Contact darkening at creases and along the shadow side of raised details.
  // Opposed pairs cancel out on a plane, even when the head is tilted.
  const offsets=[];
  for (const f of [.015,.036,.073,.13]) {
    const radius=Math.max(1,Math.round(scale*f));
    const diag=Math.max(1,Math.round(radius*.707));
    offsets.push(radius,radius*size,diag*(size-1),diag*(size+1));
  }
  function occlusion(){
    for(let i=0;i<depth.length;i++) {
      if(!output[i*4+3]) continue;
      const z=depth[i];
      let occlusion=0;
      for (let j=0;j<offsets.length;j++){
        const l=depth[i-offsets[j]]-z;
        const r=depth[i+offsets[j]]-z;
        const d=scale*(.015+.009*j);
        if(l>.28*d && l<.9*scale) occlusion+=clamp((l+Math.min(r||0,0))/d-.28);
        if(r>.28*d && r<.9*scale) occlusion+=clamp((r+Math.min(l||0,0))/d-.28);
      }
      const t=1-Math.min(.39,occlusion*.04);
      output[i*4]*=t;
      output[i*4+1]*=t;
      output[i*4+2]*=.86*t+.14;
    }
  }
  return {
    render(frame) {
      model.pose(frame);
      model.root.updateMatrixWorld(true);
      // Ownership of the last frame can have moved to the browser thread.
      output=new Uint8ClampedArray(size*size*4);
      depth.fill(-1e5);
      for(const item of items) project(item);
      occlusion();
      return output;
    }
  };
}
