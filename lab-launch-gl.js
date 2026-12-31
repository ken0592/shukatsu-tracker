// Static geometry for the moving camera. No readPixels or per-frame mesh
// rebuilds: a new invitation changes only the 41 x 41 paint texture.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in uint paint;
uniform vec4 orbit;    // heading cos/sin, pitch sin/cos
uniform vec4 viewport; // world-to-clip scale and origin
uniform float lift, shade, light, pixelsPerUnit, inkStrength;
uniform int vehicle;
uniform sampler2D tiles;
flat out vec3 color;
out vec2 address;
flat out float ink;
void main() {
  bool rocket = light == 0. && gl_VertexID >= vehicle;
  float y = position.y + (rocket ? lift : 0.);
  float d = dot(position.xz,orbit.yx);
  vec2 xy = vec2(dot(position.xz,vec2(orbit.x,-orbit.y)), orbit.w*y-orbit.z*d);
  gl_Position = vec4(viewport.zw + viewport.xy*xy, -(orbit.w*d+orbit.z*y)/80., 1.);
  address = position.xz/.3+20.5;
  ink = rocket && (paint>>24)==1u ? inkStrength : 0.;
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
flat in float ink;
uniform sampler2D tiles;
uniform vec3 paper;
uniform float light;
out vec4 pixel;
void main() {
  if (ink > 0.) {
    ivec2 p=ivec2(floor(address));
    bool inside=all(greaterThanEqual(p,ivec2(0))) && all(lessThan(p,ivec2(41)));
    pixel=vec4(mix(color,inside ? texelFetch(tiles,p,0).rgb : paper,ink),1.);
  } else if (light == 0.) {
    pixel = vec4(color,1.);
  } else {
    float r = 2.*length(gl_PointCoord-.5);
    float halo = light * (1.-smoothstep(0.,1.,r)) / (1.+14.*r*r);
    pixel = vec4(mix(vec3(1.),color,smoothstep(0.,.12,r)),1.) * halo;
  }
}`;

// Pack positions and flat face paint together. Each triangle shares one
// material, including the risers and clipped treads on the leading edges.
function pack({xyz,faces,firstFace,lamps}) {
  const floats=new Float32Array((faces.length/5*6+lamps.length)*4);
  const words=new Uint32Array(floats.buffer);
  let n=0, vehicle=0;
  function put(i,color) {
    floats[n++]=xyz[i]; floats[n++]=xyz[i+1]; floats[n++]=xyz[i+2];
    words[n++]=color;
  }
  for(let i=0;i<faces.length;i+=5) {
    if(i===firstFace) vehicle=n/4;
    const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3],paint=faces[i+4];
    put(a,paint); put(b,paint); put(c,paint);
    if(c!==d) { put(a,paint); put(c,paint); put(d,paint); }
  }
  const count=n/4;
  for(const {x,y,z,color,r} of lamps) {
    floats[n++]=x; floats[n++]=y; floats[n++]=z;
    words[n++]=Math.min(255,Math.round(r*32))<<24 | (color&255)<<16 | color&0xff00 | color>>>16;
  }
  return {data:words.subarray(0,n),vehicle,count};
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
    for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    const {data,vehicle,count}=pack(mesh);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      release();
      return null;
    }
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.DITHER);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,16,0);
    gl.vertexAttribIPointer(1,1,gl.UNSIGNED_INT,16,12);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,41,41);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    const uniform=name=>gl.getUniformLocation(program,name);
    const orbit=uniform("orbit"),viewport=uniform("viewport"),lift=uniform("lift"),shade=uniform("shade");
    const light=uniform("light"), pixelsPerUnit=uniform("pixelsPerUnit"), strength=uniform("inkStrength");
    gl.uniform1i(uniform("vehicle"),vehicle);
    const paper=mesh.qr.paper;
    gl.uniform3f(uniform("paper"),(paper&255)/255,(paper>>8&255)/255,(paper>>16&255)/255);
    gl.blendFunc(gl.ONE,gl.ONE);
    const pixels=new Uint32Array(41*41),bytes=new Uint8Array(pixels.buffer);
    if(gl.getError()!==gl.NO_ERROR) { release(); return null; }
    canvas.addEventListener("webglcontextlost",onLoss,{once:true});
    let previous;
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
        if(previous!==grid) {
          for(let i=0;i<pixels.length;i++)
            pixels[i]=grid[Math.floor(i/41)][i%41] ? mesh.qr.ink[i] : mesh.qr.paper;
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,41,41,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
          previous=grid;
        }
        gl.uniform4f(orbit,c,s,up,side);
        gl.uniform4f(viewport,2*scale/w,2*scale/h,2*cx/w-1,1-2*cy/h);
        gl.uniform1f(lift,view.lift);
        gl.uniform1f(strength,inkStrength);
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
