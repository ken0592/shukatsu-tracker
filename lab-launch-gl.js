import { castRelief } from "./lab-inlay.js";

// Static geometry for the moving camera. Sculpt the relief only on a
// material or invitation change, without rebuilding the mesh mid-flight.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in uint paint;
#ifdef MACHINE
layout(location=2) in uint joint;
layout(location=3) in vec3 normal;
layout(location=4) in vec3 crown;
uniform mat4 transforms[JOINTS];
out vec3 surfaceNormal;
flat out float deck;
out vec3 world;
out vec2 brushed;
out vec2 bend;
#endif
uniform vec4 orbit;    // heading cos/sin, pitch sin/cos
uniform vec4 viewport; // world-to-clip scale and origin
uniform float lift, shade, light, pixelsPerUnit, inkStrength;
uniform int vehicle;
uniform sampler2D tiles;
flat out vec3 color;
out vec2 address;
flat out vec2 ink;
void main() {
  bool rocket = light == 0. && gl_VertexID >= vehicle;
  vec3 p = position;
#ifdef MACHINE
  p = (transforms[joint]*vec4(position,1.)).xyz;
  world=p;
  bend=(mat3(transforms[joint])*crown).xy;
  deck=joint==0u ? 1. : 0.;
  brushed=15.*vec2(dot(position,vec3(1.,-.17,.41)),dot(position,vec3(.21,1.,-.67)));
  vec3 n=mat3(transforms[joint])*normal;
  surfaceNormal=dot(n,n)>.0 ? normalize(n) : vec3(0.);
#endif
  float y = p.y + (rocket ? lift : 0.);
  float d = dot(p.xz,orbit.yx);
  vec2 xy = vec2(dot(p.xz,vec2(orbit.x,-orbit.y)), orbit.w*y-orbit.z*d);
  gl_Position = vec4(viewport.zw + viewport.xy*xy, -(orbit.w*d+orbit.z*y)/80., 1.);
  address = position.xz/.3+20.5;
  uint tag=paint>>24;
  bool printed = rocket && tag>0u && tag<255u;
  ink = vec2(printed ? inkStrength : 0.);
#ifdef MACHINE
  // Match the metal and edge reflections in mapInk. Finder sockets
  // have a matte finish and keep their full contrast at every angle.
  if (printed && (tag>>5)>0u) {
    uint finish=tag>>5;
    float enamel=mix(.97,.598,smoothstep(.118,.252,orbit.z));
    float reflectance=finish==7u ? .976 : finish==6u ? enamel : float(finish)*.127;
    ink = 1.-orbit.w*vec2(reflectance,.97);
  }
#endif
  if (light > 0.) {
    gl_Position.z -= 1.2/80.;
    gl_PointSize = float(paint>>24) * pixelsPerUnit/16.;
  }
  if (paint < 1681u) {
    color = texelFetch(tiles,ivec2(paint%41u,paint/41u),0).rgb;
  } else {
    color = vec3(uvec3(paint,paint>>8,paint>>16)&255u)/255.;
    if (!rocket && light == 0.) color = mix(color,vec3(4.,12.,27.)/255.,shade);

  }
}`;
const fragment = `#version 300 es
precision highp float;
flat in vec3 color;
in vec2 address;
flat in vec2 ink;
uniform sampler2D tiles;
uniform vec3 paper;
uniform float light;
out vec4 pixel;
uniform vec4 orbit;
#ifdef MACHINE
in vec3 surfaceNormal;
flat in float deck;
in vec3 world;
in vec2 brushed;
in vec2 bend;
uniform highp sampler2D metal;
uniform highp sampler2D shadows;
uniform vec4 lights[2];
uniform vec2 exposure;

float visibility(vec3 p, vec4 l, int index) {
  float d=dot(p.xz,l.yx);
  int size=textureSize(shadows,0).x;
  vec2 uv=vec2(dot(p.xz,vec2(l.x,-l.y)),l.z*d-l.w*(p.y-14.))*8.+float(size)*.5-.5;
  if(any(lessThan(uv,vec2(0.))) || any(greaterThanEqual(uv,vec2(size-1)))) return 1.;
  ivec2 k=ivec2(uv)+ivec2(0,index*size);
  vec2 f=fract(uv);
  float h=l.w*d+l.z*p.y+.13;
  vec4 z=vec4(texelFetch(shadows,k,0).r,texelFetch(shadows,k+ivec2(1,0),0).r,
              texelFetch(shadows,k+ivec2(0,1),0).r,texelFetch(shadows,k+ivec2(1,1),0).r);
  vec4 visible=step(z,vec4(h));
  return mix(mix(visible.x,visible.y,f.x),mix(visible.z,visible.w,f.x),f.y);
}

// Same world-space illumination and local grain as the software resolve.
vec3 illuminate(vec3 base) {
  vec3 n=surfaceNormal;
  if(dot(n,n)<.1 || (deck>0. && exposure.x==0.)) return base;
  n=normalize(n);
  vec3 eye=vec3(orbit.y*orbit.w,orbit.z,orbit.x*orbit.w);
  vec3 r=reflect(-eye,n);
  float grazing=1.-min(1.,abs(dot(n,eye)));
  float edge=grazing*grazing*grazing;
  float polish=base.r>base.g*1.45 ? .43 : base.g>150./255. ? .83 : base.g<37./255. ? .41 : .72;
  float level=.33+.13*n.y+.53*max(0.,dot(n,vec3(-.48,.71,.52)))+.25*max(0.,dot(n,vec3(.77,.4,-.51)));
  vec2 finish=texelFetch(metal,ivec2(floor(brushed)) & ivec2(255),0).ba-.5;
  float grain=finish.x*exposure.y*.64, patina=finish.y;
  vec2 uv=128.+88.*r.xy+9.*bend+(world.xy-vec2(0.,16.))*vec2(1.73,1.65)+vec2(patina*4.,grain*3.);
  vec2 lightMap=texelFetch(metal,ivec2(clamp(uv,0.,255.)),0).rg;
  float occ=1.;
  if(exposure.x>0.) {
    vec3 p=world+n*.117;
    occ-=exposure.x*(.57-.37*visibility(p,lights[0],0)-.2*visibility(p,lights[1],1));
  }
  if(deck>0.) return base*occ;
  float damp=occ*(.76+.24*clamp((world.y+1.5)/15.,0.,1.));
  float diffuse=level*(.84+.10*grain+.16*patina);
  float glint=(polish+.35*edge)*(.94+.21*grain);
  float cool=(lightMap.r*157.+edge*71.+grain*26.)*glint;
  float amber=lightMap.g*168.*glint;
  vec3 lit=base*(diffuse+vec3(0.,.043,.066))+(vec3(.69,.91,1.)*cool+vec3(1.,.59,.25)*amber)/255.;
  bool face=world.y>25.5;
  vec3 delta=world-(face ? vec3(0.,28.14,3.39) : vec3(0.,22.44,3.93));
  if(face) delta.x=max(0.,abs(delta.x)-1.14);
  float spill=exposure.x*clamp(1.-dot(delta,delta)*(face ? .38 : .19),0.,1.);
  float bounce=exposure.x*clamp(1.-world.y*.18,0.,1.)*clamp(.45-.48*n.y,0.,1.);
  vec3 ambient=vec3(3.,7.,10.)+vec3(32.,18.,6.)*bounce+vec3(0.,47.,60.)*spill*spill;
  return clamp(lit*damp+ambient/255.,0.,1.);
}

// The metal is still lit in the final pose. Keep the luminance of
// dark inlays separate from that of the silver, including along bevels.
bool isDark(ivec2 p) {
  if(any(lessThan(p,ivec2(0))) || any(greaterThanEqual(p,ivec2(41)))) return false;
  return texelFetch(tiles,p,0).g<.5;
}
#endif
uniform highp sampler2D relief;
uniform highp sampler2D swatches;
uniform highp sampler2D artwork;
uniform float focus;
vec3 inlay(vec3 surface, vec3 tone, ivec2 p) {
#ifdef MACHINE
  float amount=1.-smoothstep(.18,.82,orbit.w);
#else
  float amount=1.;
#endif
  if(amount<=0.) return tone;
  bool inside=all(greaterThanEqual(p,ivec2(0))) && all(lessThan(p,ivec2(41)));
  bool finder=inside && ((p.x<8 && (p.y<8 || p.y>32)) || (p.x>32 && p.y<8));
  int span=textureSize(artwork,0).x;
  if(span==1 && (finder || all(lessThanEqual(abs(p-34),ivec2(2))))) return tone;
  // Same material and relief as the software renderer. Only the robot
  // replaces the baked light with its live metal reflections.
  int size=textureSize(relief,0).x;
  ivec2 pos=ivec2(clamp((address+5.)*(float(size)/51.),0.,float(size-1)));
  ivec2 sampleRG=ivec2(texelFetch(relief,pos,0).rg*255.+.5);
  int shade=sampleRG.x;
#ifdef MACHINE
  vec2 xz=(address-20.5)*.3;
  float strip=xz.x+.62*xz.y+orbit.w*5.;
  float q=(strip+1.7)*.85,w=(strip-4.)*1.8;
  float glow=.36/(1.+q*q)+.22/(1.+w*w);
  float l=dot(surface,vec3(.25,.57,.18));
  bool dark=tone.g<.5;
  float rim=0.;
  if(dark) {
    vec2 uv=fract(address);
    if(uv.x<.135 && !isDark(p-ivec2(1,0))) rim-=.34-uv.x*2.5;
    if(uv.y<.135 && !isDark(p-ivec2(0,1))) rim-=.34-uv.y*2.5;
    if(uv.x>.865 && !isDark(p+ivec2(1,0))) rim+=(uv.x-.865)*4.;
    if(uv.y>.865 && !isDark(p+ivec2(0,1))) rim+=(uv.y-.865)*4.;
  }
  float v=clamp((l-.12)*1.23+(world.y-14.)*.054+glow+rim,0.,1.);
  shade=int(255.*v+.5);
#endif
  int bank=textureSize(swatches,0).y/2;
  int row=sampleRG.y+(tone.g<.5 ? 0 : bank);
  vec3 finish=texelFetch(swatches,ivec2(shade,row),0).rgb;
  // The same local UVs follow a part through its entire flight. The first
  // layer holds the lit relief, the second the diffuse surface colour.
  if(span>1) {
    ivec2 uv=ivec2(clamp((address+5.)*(float(span)/51.),0.,float(span-1)));
    vec3 exposed=texelFetch(artwork,uv,0).rgb;
    vec3 paint=texelFetch(artwork,uv+ivec2(0,span),0).rgb;
    if(finder) {
      bool core=(abs(p.x-3)<=1 && (abs(p.y-3)<=1 || abs(p.y-37)<=1)) ||
        (abs(p.x-37)<=1 && abs(p.y-3)<=1);
      float detail=core ? .96-.78*min(1.,focus*3.) : .96-.50*max(0.,1.5*focus-.5);
      return mix(tone,mix(paint,exposed,detail),amount);
    }
    if(orbit.w<.02 && all(greaterThan(uv,ivec2(0))) && all(lessThan(uv,ivec2(span-1))))
      exposed=textureLod(artwork,(address+5.)/vec2(51.,102.),0.).rgb;
    float turn=smoothstep(.02,.45,orbit.w);
    if(focus>0. && turn==0.) {
      float level=dot(exposed,vec3(.25,.5,.25))*255.;
      float contrast=.035*focus*min(1.,abs(level-128.)/64.);
      exposed=mix(exposed,vec3(step(128.,level)),contrast);
    }
    finish=mix(mix(exposed,paint,turn),finish,.09*turn);
  }
  return mix(tone,finish,amount);
}
void main() {
#ifdef MACHINE
  vec3 surface=illuminate(color);
#else
  vec3 surface=color;
#endif
  if (ink.x > 0.) {
    ivec2 p=ivec2(floor(address));
    bool inside=all(greaterThanEqual(p,ivec2(0))) && all(lessThan(p,ivec2(41)));
    vec3 tone=inside ? texelFetch(tiles,p,0).rgb : paper;
    pixel=vec4(mix(surface,inlay(surface,tone,p),inside ? ink.x : ink.y),1.);
  } else if (light == 0.) {
    pixel = vec4(surface,1.);
  } else {
    float r = 2.*length(gl_PointCoord-.5);
    float halo = light * (1.-smoothstep(0.,1.,r)) / (1.+14.*r*r);
    pixel = vec4(mix(vec3(1.),color,smoothstep(0.,.12,r)),1.) * halo;
  }
}`;

// Pack positions and flat face paint together. Each triangle shares one
// material, including the risers and clipped treads on the leading edges.
function pack({xyz,faces,firstFace,lamps,rig,mapped,qr}) {
  const stride=rig ? 9 : 4;
  const floats=new Float32Array((faces.length/5*6+lamps.length)*stride);
  const words=new Uint32Array(floats.buffer);
  const normals=rig && new Uint32Array(rig.normals.buffer);
  const smooth=rig && new Uint32Array(rig.metal.smooth.buffer);
  const centres=rig?.metal.centres;
  let n=0, vehicle=0, normal=0, centre=0;
  function put(i,color) {
    floats[n++]=xyz[i]; floats[n++]=xyz[i+1]; floats[n++]=xyz[i+2];
    words[n++]=color;
    if(rig) {
      words[n++]=rig.joints[i/3];
      if(normal>>>24) {
        // True curvature uses interpolated vertex normals. Do not add
        // a separate optical crown to each little patch.
        words[n++]=smooth[i/3];
        n+=3;
      } else {
        words[n++]=normal;
        for(let k=0;k<3;k++) floats[n++]=xyz[i+k]-centres[centre+k];
      }
    }
  }
  for(let i=0;i<faces.length;i+=5) {
    if(i===firstFace) vehicle=n/stride;
    const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3],raw=faces[i+4];
    const paint=!mapped && i>=firstFace && (raw>=0 || raw===qr.paper) ? 0x01ffffff : raw;
    if(rig) { normal=normals[i/5]; centre=3*i/5; }
    put(a,paint); put(b,paint); put(c,paint);
    if(c!==d) { put(a,paint); put(c,paint); put(d,paint); }
  }
  const count=n/stride;
  for(const {x,y,z,color,r,joint} of lamps) {
    floats[n++]=x; floats[n++]=y; floats[n++]=z;
    words[n++]=Math.min(255,Math.round(r*32))<<24 | (color&255)<<16 | color&0xff00 | color>>>16;
    if(rig) { words[n++]=joint || 0; n+=4; }
  }
  return {data:words.subarray(0,n),vehicle,count,stride:stride*4};
}

export function createLaunchGL(mesh,onLoss) {
  if(typeof WebGL2RenderingContext==="undefined") return null;
  const canvas=document.createElement("canvas");
  let gl;
  function release() {
    canvas.removeEventListener("webglcontextlost",onLoss);
    canvas.width=canvas.height=1;
    if(gl && !gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  try {
    gl=canvas.getContext("webgl2",{antialias:true,depth:true,alpha:true,
      failIfMajorPerformanceCaveat:true,preserveDrawingBuffer:true});
    if(!gl) return null;
    const program=gl.createProgram();
    const sourceVertex=mesh.rig ? vertex.replace("precision highp float;",
      "#define MACHINE\n#define JOINTS "+(mesh.rig.length+1)+"\nprecision highp float;") : vertex;
    const sourceFragment=mesh.rig ? fragment.replace("precision highp float;","#define MACHINE\nprecision highp float;") : fragment;
    for(const [type,source] of [[gl.VERTEX_SHADER,sourceVertex],[gl.FRAGMENT_SHADER,sourceFragment]]) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    const {data,vehicle,count,stride}=pack(mesh);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      release();
      return null;
    }
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.DITHER);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
    gl.vertexAttribIPointer(1,1,gl.UNSIGNED_INT,stride,12);
    if(mesh.rig) {
      gl.enableVertexAttribArray(2);
      gl.vertexAttribIPointer(2,1,gl.UNSIGNED_INT,stride,16);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3,3,gl.BYTE,true,stride,20);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4,3,gl.FLOAT,false,stride,24);
    }
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,41,41);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    const uniform=name=>gl.getUniformLocation(program,name);
    const exposure=mesh.rig && uniform("exposure");
    const focus=uniform("focus");
    function atlas(unit,name,format,w,h,channels,type,data) {
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D,0,format,w,h,0,channels,type,data);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.uniform1i(uniform(name),unit);
    }
    if(mesh.rig) {
      const {size,lights,texture,shadows}=mesh.rig.metal;
      gl.uniform4fv(uniform("lights[0]"),lights);
      atlas(1,"metal",gl.RGBA8,256,256,gl.RGBA,gl.UNSIGNED_BYTE,texture);
      atlas(2,"shadows",gl.R32F,size,size*2,gl.RED,gl.FLOAT,shadows);
    }
    const {size,surface,ink,paper:ground}=mesh.atlas;
    const swatches=new Uint32Array(ink.length*2);
    swatches.set(ink); swatches.set(ground,ink.length);
    atlas(3,"relief",gl.RG8,size,size,gl.RG,gl.UNSIGNED_BYTE,surface);
    atlas(4,"swatches",gl.RGBA8,256,swatches.length/256,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(swatches.buffer));
    atlas(5,"artwork",gl.RGBA8,1,1,gl.RGBA,gl.UNSIGNED_BYTE,null);
    // Filter only the continuous paint. texelFetch keeps the engraved
    // finders and the moving parts at their original sampling positions.
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
    const transforms=mesh.rig && uniform("transforms[0]");
    const orbit=uniform("orbit"),viewport=uniform("viewport"),lift=uniform("lift"),shade=uniform("shade");
    const light=uniform("light"), pixelsPerUnit=uniform("pixelsPerUnit"), strength=uniform("inkStrength");
    gl.uniform1i(uniform("vehicle"),vehicle);
    const paper=mesh.qr.paper;
    gl.uniform3f(uniform("paper"),(paper&255)/255,(paper>>8&255)/255,(paper>>16&255)/255);
    gl.blendFunc(gl.ONE,gl.ONE);
    const pixels=new Uint32Array(41*41),bytes=new Uint8Array(pixels.buffer);
    if(gl.getError()!==gl.NO_ERROR) { release(); return null; }
    canvas.addEventListener("webglcontextlost",onLoss,{once:true});
    let previous,uploaded;
    return {
      canvas,
      draw(view,grid,dimming,glow,inkStrength) {
        if(gl.isContextLost()) return false;
        const {w,h,c,s,up,side,scale,cx,cy}=view;
        if(canvas.width!==w || canvas.height!==h) {
          canvas.width=w; canvas.height=h;
          if(gl.drawingBufferWidth!==w || gl.drawingBufferHeight!==h) return false;
          gl.viewport(0,0,w,h);
        }
        const art=mesh.atlas.art;
        if(art && (uploaded!==art || previous!==grid)) {
          gl.activeTexture(gl.TEXTURE5);
          if(uploaded!==art) {
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,art.size,art.size*2,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,art.size,art.size,art.size,gl.RGBA,
              gl.UNSIGNED_BYTE,new Uint8Array(art.base.buffer));
          }
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,art.size,art.size,gl.RGBA,
            gl.UNSIGNED_BYTE,new Uint8Array(castRelief(art,grid).buffer));
          gl.activeTexture(gl.TEXTURE0);
          uploaded=art;
        }
        if(previous!==grid) {
          for(let i=0;i<pixels.length;i++)
            pixels[i]=grid[Math.floor(i/41)][i%41] ? mesh.qr.ink[i] : mesh.qr.paper;
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,41,41,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
          previous=grid;
        }
        gl.uniform4f(orbit,c,s,up,side);
        gl.uniform4f(viewport,2*scale/w,2*scale/h,2*cx/w-1,1-2*cy/h);
        gl.uniform1f(lift,view.lift);
        gl.uniform1f(focus,view.focus);
        if(mesh.rig) {
          gl.uniformMatrix4fv(transforms,false,mesh.rig.update(view.t));
          const fade=Math.min(1,Math.max(0,1-(view.t-.022)*8.7));
          gl.uniform2f(exposure,fade*fade*(3-2*fade),Math.min(1,scale*.075));
        }
        gl.uniform1f(strength,mesh.mapped ? inkStrength : 1);
        gl.uniform1f(shade,dimming);
        gl.uniform1f(light,0);
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES,0,count);
        if(glow>0) {
          gl.uniform1f(light,glow);
          gl.uniform1f(pixelsPerUnit,scale);
          gl.enable(gl.BLEND);
          gl.depthMask(false);
          gl.drawArrays(gl.POINTS,count,mesh.lamps.length);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        return !gl.isContextLost();
      },
      destroy:release
    };
  } catch {
    release();
    return null;
  }
}
