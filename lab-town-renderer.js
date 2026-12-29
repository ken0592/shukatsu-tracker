// Orthographic, vertex-coloured triangles. Positions and colours are interleaved
// as x, y, z, r, g, b. Colours are in the range 0–255.
const vertexShader = `#version 300 es
in vec3 position;
in vec3 colour;
in vec2 texcoord;
uniform vec4 rowX;
uniform vec4 rowY;
uniform vec4 rowZ;
uniform vec2 size;
uniform float inverseFocal;
out highp vec3 tint;
out highp vec2 uv;
void main() {
  vec4 p = vec4(position, 1.0);
  float x = dot(rowX, p);
  float y = dot(rowY, p);
  float z = dot(rowZ, p);
  float w = 1.0-z*inverseFocal;
  // Map the original depth interval [-100, 100] onto the clip planes.
  float clipZ = 100.0*inverseFocal-z/100.0;
  gl_Position = vec4(
    (2.0*rowX.w/size.x-1.0)*w + 2.0*(x-rowX.w)/size.x,
    (1.0-2.0*rowY.w/size.y)*w - 2.0*(y-rowY.w)/size.y,
    clipZ, w);
  tint = colour / 255.0;
  uv = texcoord;
}`;
const fragmentShader = `#version 300 es
precision highp float;
in highp vec3 tint;
in highp vec2 uv;
uniform highp sampler2D atlas;
out vec4 pixel;
void main() { pixel = vec4(uv.x < 0.0 ? tint : texture(atlas, uv).rgb, 1.0); }`;

function makeGpu(gl) {
  const shaders = [];
  let program, buffer, uvBuffer, texture;
  function release() {
    if (buffer) gl.deleteBuffer(buffer);
    if (uvBuffer) gl.deleteBuffer(uvBuffer);
    if (texture) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
  }
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error("Shader unavailable");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("Shader compilation failed");
    }
    program = gl.createProgram();
    if (!program) throw Error("Program unavailable");
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Program linking failed");
    buffer = gl.createBuffer();
    uvBuffer = gl.createBuffer();
    texture = gl.createTexture();
    if (!buffer || !uvBuffer || !texture) throw Error("Buffer unavailable");
    const position = gl.getAttribLocation(program, "position"), colour = gl.getAttribLocation(program, "colour");
    const texcoord = gl.getAttribLocation(program, "texcoord");
    const rows = ["rowX", "rowY", "rowZ"].map(name => gl.getUniformLocation(program, name));
    const size = gl.getUniformLocation(program, "size");
    const sampler = gl.getUniformLocation(program, "atlas");
    const inverseFocal = gl.getUniformLocation(program, "inverseFocal");
    if (position < 0 || colour < 0 || texcoord < 0 || rows.some(row => row === null) || size === null || sampler === null || inverseFocal === null) throw Error("Shader inputs unavailable");
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Keep a complete texture even when every triangle uses vertex colour.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
    let textured = false;
    return {
      upload(vertices, atlas) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
        textured = Boolean(atlas);
        if (atlas) {
          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, atlas.uv, gl.STATIC_DRAW);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          // Typed array row zero corresponds to v=0.
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, atlas.size, atlas.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.pixels);
        }
      },
      draw(width, height, projection, count) {
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clearDepth(1);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.disable(gl.DITHER);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(position);
        gl.enableVertexAttribArray(colour);
        gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(colour, 3, gl.FLOAT, false, 24, 12);
        if (textured) {
          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
          gl.enableVertexAttribArray(texcoord);
          gl.vertexAttribPointer(texcoord, 2, gl.FLOAT, false, 8, 0);
        } else {
          gl.disableVertexAttribArray(texcoord);
          gl.vertexAttrib2f(texcoord, -1, -1);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(sampler, 0);
        for (let i = 0; i < 3; i++) gl.uniform4fv(rows[i], projection.slice(i*4, i*4+4));
        gl.uniform2f(size, width, height);
        gl.uniform1f(inverseFocal, projection[12] > 0 ? projection[12] : 0);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      },
      release
    };
  } catch {
    release();
    return null;
  }
}

// Pixel-centre barycentric rasterization for browsers without WebGL.
function rasterize(vertices, atlas, projection, width, height, pixels, depth, projected, weights) {
  pixels.fill(0);
  depth.fill(-Infinity);
  const count = vertices.length / 6;
  const perspective = projection[12] > 0 ? projection[12] : 0;
  for (let i = 0; i < count; i++) {
    const v = i*6, p = i*3, x = vertices[v], y = vertices[v+1], z = vertices[v+2];
    projected[p] = projection[0]*x + projection[1]*y + projection[2]*z + projection[3];
    projected[p+1] = projection[4]*x + projection[5]*y + projection[6]*z + projection[7];
    projected[p+2] = projection[8]*x + projection[9]*y + projection[10]*z + projection[11];
    if (perspective) {
      const w = 1 - projected[p+2]*perspective;
      weights[i] = w > 1e-6 ? 1/w : NaN;
      projected[p] = projection[3] + (projected[p]-projection[3])*weights[i];
      projected[p+1] = projection[7] + (projected[p+1]-projection[7])*weights[i];
    }
  }
  for (let i = 0; i < count; i += 3) {
    const p = i*3, v = i*6;
    const textured = atlas && atlas.uv[i*2] >= 0;
    const ax = projected[p], ay = projected[p+1], az = projected[p+2];
    const bx = projected[p+3], by = projected[p+4], bz = projected[p+5];
    const cx = projected[p+6], cy = projected[p+7], cz = projected[p+8];
    const area = (by-cy)*(ax-cx) + (cx-bx)*(ay-cy);
    if (!Number.isFinite(area) || Math.abs(area) < 1e-8) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax,bx,cx)-.5));
    const x1 = Math.min(width-1, Math.floor(Math.max(ax,bx,cx)-.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay,by,cy)-.5));
    const y1 = Math.min(height-1, Math.floor(Math.max(ay,by,cy)-.5));
    const aX = (by-cy)/area, aY = (cx-bx)/area;
    const bX = (cy-ay)/area, bY = (ax-cx)/area;
    for (let y = y0; y <= y1; y++) {
      let a = aX*(x0+.5-cx) + aY*(y+.5-cy);
      let b = bX*(x0+.5-cx) + bY*(y+.5-cy);
      for (let x = x0, index = y*width+x0; x <= x1; x++, index++, a += aX, b += bX) {
        const c = 1-a-b;
        if (a < -1e-7 || b < -1e-7 || c < -1e-7) continue;
        // The projected barycentric weights need division by each vertex's
        // clip W for perspective-correct depth, colour and texture coordinates.
        let aa = a, bb = b, cc = c;
        if (perspective) {
          aa *= weights[i]; bb *= weights[i+1]; cc *= weights[i+2];
          const sum = aa+bb+cc;
          aa /= sum; bb /= sum; cc /= sum;
        }
        const z = aa*az + bb*bz + cc*cz;
        if (z < -100 || z > 100 || z <= depth[index]) continue;
        depth[index] = z;
        const out = index*4;
        if (textured) {
          const u = i*2, n = atlas.size;
          // Match LINEAR + CLAMP_TO_EDGE. Texel centres are at (j + .5) / n.
          const tx = Math.max(0, Math.min(n-1, (aa*atlas.uv[u] + bb*atlas.uv[u+2] + cc*atlas.uv[u+4])*n-.5));
          const ty = Math.max(0, Math.min(n-1, (aa*atlas.uv[u+1] + bb*atlas.uv[u+3] + cc*atlas.uv[u+5])*n-.5));
          const ix = Math.floor(tx), iy = Math.floor(ty), fx = tx-ix, fy = ty-iy;
          const j = (iy*n+ix)*4, right = ix < n-1 ? 4 : 0, down = iy < n-1 ? n*4 : 0;
          const tex = atlas.pixels;
          for (let k = 0; k < 3; k++) {
            const top = tex[j+k]*(1-fx) + tex[j+right+k]*fx;
            const bottom = tex[j+down+k]*(1-fx) + tex[j+down+right+k]*fx;
            pixels[out+k] = top*(1-fy) + bottom*fy;
          }
        } else {
          for (let k = 0; k < 3; k++) pixels[out+k] = aa*vertices[v+3+k] + bb*vertices[v+9+k] + cc*vertices[v+15+k];
        }
        pixels[out+3] = 255;
      }
    }
  }
}

export function createRenderer() {
  const surface = document.createElement("canvas");
  let gl = null, gpu = null, lost = false, dead = false;
  let vertices = new Float32Array(), projected = new Float32Array(), weights = new Float32Array(), atlas = null;
  let software, softwareContext, image, depth;
  function initialize() {
    if (!gl || dead || lost) return;
    gpu = makeGpu(gl);
    gpu?.upload(vertices, atlas);
  }
  function onLost(event) {
    event.preventDefault();
    lost = true;
    gpu = null;
  }
  function onRestored() {
    lost = false;
    initialize();
  }
  surface.addEventListener("webglcontextlost", onLost);
  surface.addEventListener("webglcontextrestored", onRestored);
  try {
    gl = surface.getContext("webgl2", { alpha: true, antialias: true, depth: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    initialize();
  } catch { gpu = null; }
  function softwareDraw(ctx, width, height, projection) {
    if (!software) {
      software = document.createElement("canvas");
      softwareContext = software.getContext("2d");
    }
    if (!softwareContext) return;
    if (!image || image.width !== width || image.height !== height) {
      software.width = width;
      software.height = height;
      image = softwareContext.createImageData(width, height);
      depth = new Float32Array(width*height);
    }
    rasterize(vertices, atlas, projection, width, height, image.data, depth, projected, weights);
    softwareContext.putImageData(image, 0, 0);
    ctx.drawImage(software, 0, 0);
  }
  return {
    setMesh(mesh, textureAtlas = null) {
      if (dead) return;
      if (!(mesh instanceof Float32Array) || mesh.length % 18) throw TypeError("Expected packed triangles");
      if (textureAtlas && (
        !Number.isInteger(textureAtlas.size) || textureAtlas.size < 1 ||
        !(textureAtlas.pixels instanceof Uint8Array) || textureAtlas.pixels.length !== textureAtlas.size*textureAtlas.size*4 ||
        !(textureAtlas.uv instanceof Float32Array) || textureAtlas.uv.length !== mesh.length/3
      )) throw TypeError("Expected an RGBA atlas and packed UV coordinates");
      vertices = mesh;
      atlas = textureAtlas;
      projected = new Float32Array(mesh.length/2);
      weights = new Float32Array(mesh.length/6);
      gpu?.upload(vertices, atlas);
    },
    draw(ctx, width, height, projection) {
      if (dead || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return;
      if (gpu && !lost && !gl.isContextLost()) {
        if (surface.width !== width) surface.width = width;
        if (surface.height !== height) surface.height = height;
        gpu.draw(width, height, projection, vertices.length/6);
        ctx.drawImage(surface, 0, 0);
      } else softwareDraw(ctx, width, height, projection);
    },
    destroy() {
      if (dead) return;
      dead = true;
      if (gpu) gpu.release();
      surface.removeEventListener("webglcontextlost", onLost);
      surface.removeEventListener("webglcontextrestored", onRestored);
      surface.width = surface.height = 1;
      if (software) software.width = software.height = 1;
      vertices = projected = weights = depth = image = gpu = atlas = null;
    }
  };
}
