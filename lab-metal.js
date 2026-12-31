// Lighting for the lunar hangar. Both renderers use the same reflection
// field, brushed finish and pair of light-space depth maps. None of these
// contain the invitation or depend on the current viewing direction.
const {abs,max,min,floor,sin,cos,sqrt}=Math;
const clamp=x=>min(1,max(0,x));
const size=384, scale=8, centre=14;
let finish;

function metalTexture() {
  if(finish) return finish;
  const data=new Uint8Array(256*256*4);
  let seed=8263;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const strip=(x,w)=>1/(1+(x/w)**2);
  for(let j=0;j<256;j++) {
    let brush=0;
    const line=(rand()-.5)*.65;
    for(let i=0;i<256;i++) {
      const x=(i-128)/88,y=(j-128)/88,k=4*(i+j*256);
      // Overhead skylights, long banks of fluorescents and the amber
      // gantries at either side, reflected in a curved metal surface.
      const h=y+.085*x*x;
      const panes=.72+.28*cos(x*28);
      const roof=strip(h-.78,.19)*.34+strip(h-.72,.038)*.81*panes+
        strip(h-.86,.019)*.68+strip(h-.38,.032)*.49;
      const upright=strip(abs(x+.12*y)-.77,.08)*.71+strip(x+.47,.022)*.52;
      const floor=strip(h+.68,.22)*.15+strip(h+.42,.046)*.21;
      data[k]=255*clamp(roof+upright*(.27+.67*strip(y-.18,.6))+floor);
      data[k+1]=255*clamp(strip(x-.59+.07*y,.052)*.61*strip(y-.04,.53)+
        strip(h+.23,.027)*.62*(.6+.4*sin(18*x))+strip(x+.93,.055)*.8+
        strip(x-.29,.024)*strip(h+.13,.54)*.43);
      brush=.82*brush+.18*(rand()-.5);
      const fine=line+brush+rand()-.5;
      const wear=.17*sin(i*.11+j*.07)+.1*cos(i*.23-j*.039)+.18*sin(j*.18);
      data[k+2]=255*clamp(.5+.53*fine+.18*wear);
      data[k+3]=255*clamp(.5+.47*wear+.22*(rand()-.5));
    }
  }
  // The clearcoat spreads the bright strips a few degrees. Prefilter the
  // two reflection channels once, leaving machining marks at full detail.
  const copy=data.slice();
  for(const step of [4,1024]) {
    copy.set(data);
    for(let k=2*step;k<data.length-2*step;k+=4) for(let j=k;j<k+2;j++) {
      data[j]=(copy[j-2*step]+4*copy[j-step]+6*copy[j]+4*copy[j+step]+copy[j+2*step])/16;
    }
  }
  // Hairline scuffs, in local coordinates so they stay on the castings.
  for(let i=0;i<192;i++) {
    const x=rand()*256,y=rand()*256,dx=rand()-.5,n=4+rand()*27;
    for(let j=0;j<n;j++) {
      const k=4*((floor(x+j)&255)+256*(floor(y+j*dx)&255));
      data[k+2]=i%3 ? 202 : 28;
    }
  }
  finish=data;
  return data;
}

// Share a normal only within one continuous casting. The rim, recesses,
// paint markings and machined ends keep their own flat normals, even when
// they use the same positions. Keep one compact buffer for both renderers.
function curvedNormals({xyz,faces,rig}) {
  const sum=new Float32Array(xyz.length), n=rig.normals;
  for(let i=0,k=0;i<faces.length;i+=5,k+=4) {
    if(!n[k+3]) continue;
    const count=faces[i+2]===faces[i+3] ? 3 : 4;
    for(let j=0;j<count;j++) {
      const v=faces[i+j];
      sum[v]+=n[k]; sum[v+1]+=n[k+1]; sum[v+2]+=n[k+2];
    }
  }
  const packed=new Int8Array(xyz.length/3*4);
  for(let i=0,k=0;i<sum.length;i+=3,k+=4) {
    const x=sum[i],y=sum[i+1],z=sum[i+2],len=sqrt(x*x+y*y+z*z);
    if(!len) continue;
    packed[k]=Math.round(x*127/len);
    packed[k+1]=Math.round(y*127/len);
    packed[k+2]=Math.round(z*127/len);
  }
  return packed;
}

export function prepareMetal(mesh,project,triangle) {
  const {xyz,faces,rig}=mesh;
  const shadows=new Float32Array(2*size*size);
  const vertices=new Float32Array(xyz.length), scratch=new Uint32Array(size*size);
  const lights=new Float32Array(8);
  // The closed robot occludes the skylight and a colder side light.
  // As the pieces launch we fade this occlusion, keeping the reflections.
  for(let i=0;i<2;i++) {
    const yaw=i ? 1.24 : -.71, pitch=i ? 1.04 : .81;
    const c=cos(yaw),s=sin(yaw),up=sin(pitch),side=cos(pitch);
    lights.set([c,s,up,side],4*i);
    const z=shadows.subarray(i*size*size,(i+1)*size*size);
    z.fill(-100);
    project(mesh,{vertices},{c,s,up,side,scale,cx:size/2,cy:size/2+centre*scale*side,t:0,lift:0});
    for(let j=0;j<faces.length;j+=5) {
      const a=faces[j],b=faces[j+1],c=faces[j+2],d=faces[j+3];
      triangle(vertices,size,size,z,scratch,a,b,c,1);
      if(c!==d) triangle(vertices,size,size,z,scratch,a,c,d,1);
    }
  }
  // A slight crown on each plate bends the reflected strips across
  // the surface. Keep its optical centre fixed in the part's own frame.
  const centres=new Float32Array(3*faces.length/5);
  for(let i=0,j=0;i<faces.length;i+=5,j+=3) {
    const count=faces[i+2]===faces[i+3] ? 3 : 4;
    for(let k=0;k<count;k++) for(let axis=0;axis<3;axis++)
      centres[j+axis]+=xyz[faces[i+k]+axis]/count;
  }
  rig.metal={size,shadows,lights,centres,texture:metalTexture(),smooth:curvedNormals(mesh)};
}

// Bilinear percentage-closer filtering. The normal offset removes the
// false shadow that the surface would otherwise cast on itself.
function visibility(depth,lights,i,x,y,z) {
  const c=lights[i],s=lights[i+1],up=lights[i+2],side=lights[i+3];
  const d=s*x+c*z;
  const u=(c*x-s*z)*scale+size/2-.5,v=(up*d-side*(y-centre))*scale+size/2-.5;
  if(u<0 || u>=size-1 || v<0 || v>=size-1) return 1;
  const ix=floor(u),iy=floor(v),a=u-ix,b=v-iy;
  const k=ix+size*iy+(i ? size*size : 0),h=side*d+up*y+.13;
  return (1-b)*((depth[k]<=h ? 1-a : 0)+(depth[k+1]<=h ? a : 0))+
    b*((depth[k+size]<=h ? 1-a : 0)+(depth[k+size+1]<=h ? a : 0));
}

// Only shade visible fragments. The software depth pass stores a face
// number rather than colour for this model until this resolve step.
export function shadeMetal({rig,faces},{w,colors,z,vertices},view,dimming) {
  const {shadows,lights,texture,centres,smooth}=rig.metal;
  const {cx,cy,scale:zoom,c,s,up,side,t}=view;
  const shade=clamp(1-(t-.022)*8.7),shadowMix=shade*shade*(3-2*shade);
  const clarity=clamp(zoom*.075);
  const m=rig.transforms,n=rig.normals,inv=1/zoom;
  const ex=s*side,ey=up,ez=c*side;
  // On a flat face shade the normal once per run. For a curved patch,
  // advance the barycentric coordinates along the scanline. Only visible
  // fragments need the extra work, including during the jet sequence.
  let last=0,paint,tag,red,green,blue,nx,ny,nz,rx,ry,light,edge,polish,joint,lit;
  let curved,A,B,C,u0,v0,uStep,vStep,x0,a,b,d,bendX,bendY;
  const offset=n.length/4-faces.length/5;
  for(let p=0;p<colors.length;p++) {
    const id=colors[p];
    if(!id) { last=0; continue; }
    const changed=id!==last || p%w===0;
    if(changed) {
      last=id;
      const index=(id&0x7fffffff)-1,f=index*5,k=(index+offset)*4;
      paint=faces[f+4]; tag=paint&0xff000000;
      a=n[k]; b=n[k+1]; d=n[k+2];
      joint=rig.joints[faces[f]/3]*16;
      if(!joint && dimming>0) {
        const v=1-dimming;
        paint=tag | ((paint&255)*v+4*dimming) | ((paint>>8&255)*v+12*dimming)<<8 |
          ((paint>>16&255)*v+27*dimming)<<16;
      }
      lit=!(a||b||d) || (!joint && shadowMix===0);
      curved=n[k+3];
      if(!lit) {
        red=paint&255; green=paint>>8&255; blue=paint>>16&255;
        polish=red>green*1.45 ? .43 : green>150 ? .83 : green<37 ? .41 : .72;
        if(curved) {
          const second=id>>>31,i=faces[f],j=faces[f+1+second],l=faces[f+2+second];
          const bx=vertices[j]-vertices[i],by=vertices[j+1]-vertices[i+1];
          const cx1=vertices[l]-vertices[i],cy1=vertices[l+1]-vertices[i+1];
          const det=bx*cy1-cx1*by;
          A=i/3*4; B=j/3*4; C=l/3*4;
          x0=p;
          const px=p%w+.5-vertices[i],py=floor(p/w)+.5-vertices[i+1];
          u0=(px*cy1-py*cx1)/det; v0=(py*bx-px*by)/det;
          uStep=cy1/det; vStep=-by/det;
        } else {
          const j=3*(index+offset),dx=centres[j],dy=centres[j+1],dz=centres[j+2];
          bendX=9*(m[joint]*dx+m[joint+4]*dy+m[joint+8]*dz+m[joint+12]);
          bendY=9*(m[joint+1]*dx+m[joint+5]*dy+m[joint+9]*dz+m[joint+13]);
        }
      }
    }
    if(lit) { colors[p]=paint; continue; }
    const u=(p%w+.5-cx)*inv,v=(floor(p/w)+.5-cy)*inv,depth=v*up+z[p]*side;
    const x=c*u+s*depth,y=z[p]*up-v*side,h=c*depth-s*u;
    if(changed || curved) {
      if(curved) {
        const U=u0+uStep*(p-x0),V=v0+vStep*(p-x0),W=1-U-V;
        a=smooth[A]*W+smooth[B]*U+smooth[C]*V;
        b=smooth[A+1]*W+smooth[B+1]*U+smooth[C+1]*V;
        d=smooth[A+2]*W+smooth[B+2]*U+smooth[C+2]*V;
        // The geometry already bends the reflection across this surface.
        bendX=9*x; bendY=9*y;
      }
      nx=m[joint]*a+m[joint+4]*b+m[joint+8]*d;
      ny=m[joint+1]*a+m[joint+5]*b+m[joint+9]*d;
      nz=m[joint+2]*a+m[joint+6]*b+m[joint+10]*d;
      const r=1/(sqrt(nx*nx+ny*ny+nz*nz)||1);
      nx*=r; ny*=r; nz*=r;
      const dot=nx*ex+ny*ey+nz*ez;
      rx=88*(2*dot*nx-ex)-bendX;
      ry=88*(2*dot*ny-ey)-bendY;
      const grazing=1-min(1,abs(dot));
      edge=grazing*grazing*grazing;
      light=.33+.13*ny+.53*max(0,-.48*nx+.71*ny+.52*nz)+.25*max(0,.77*nx+.4*ny-.51*nz);
    }
    let occ=1;
    if(shadowMix>0) {
      const A=x+nx*.117,B=y+ny*.117,C=h+nz*.117;
      const key=visibility(shadows,lights,0,A,B,C),fill=visibility(shadows,lights,4,A,B,C);
      occ-=shadowMix*(.57-.37*key-.2*fill);
    }
    if(!joint) {
      colors[p]=tag | red*occ | (green*occ)<<8 | (blue*occ)<<16;
      continue;
    }
    const X=x-m[joint+12],Y=y-m[joint+13],Z=h-m[joint+14];
    const localX=m[joint]*X+m[joint+1]*Y+m[joint+2]*Z;
    const localY=m[joint+4]*X+m[joint+5]*Y+m[joint+6]*Z;
    const e=m[joint+8]*X+m[joint+9]*Y+m[joint+10]*Z;
    const uv=4*((floor(15*(localX+.41*e-.17*localY))&255)+256*(floor(15*(localY-.67*e+.21*localX))&255));
    const grain=(texture[uv+2]/255-.5)*clarity*.64, patina=texture[uv+3]/255-.5;
    const i=4*(floor(max(0,min(255,128+rx+x*10.73+patina*4)))+
      256*floor(max(0,min(255,101.6+ry+y*10.65+grain*3))));
    const sky=texture[i]/255, warm=texture[i+1]/255;
    // Light spilling from the visor and reactor onto the surrounding
    // metal, and warm bounce from the runway at the ankles.
    let spill=0;
    if(shadowMix && y>18 && h>0) {
      const face=y>25.5;
      const dx=face ? max(0,abs(x)-1.14) : x, dy=y-(face ? 28.14 : 22.44), dz=h-(face ? 3.39 : 3.93);
      spill=shadowMix*clamp(1-(dx*dx+dy*dy+dz*dz)*(face ? .38 : .19));
      spill*=spill;
    }
    const bounce=shadowMix*clamp(1-y*.18)*clamp(.45-.48*ny);
    const damp=occ*(.76+.24*clamp((y+1.5)/15));
    const diffuse=light*(.84+.10*grain+.16*patina);
    const glint=(polish+.35*edge)*(.94+.21*grain);
    const cool=(sky*157+edge*71+grain*26)*glint, amber=warm*168*glint;
    const r=(red*diffuse+cool*.69+amber)*damp+3+32*bounce;
    const g=(green*(diffuse+.043)+cool*.91+amber*.59)*damp+7+18*bounce+47*spill;
    const b2=(blue*(diffuse+.066)+cool+amber*.25)*damp+10+6*bounce+60*spill;
    colors[p]=tag | min(255,max(0,r)) | min(255,max(0,g))<<8 | min(255,max(0,b2))<<16;
  }
}
