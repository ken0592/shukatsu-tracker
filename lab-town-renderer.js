// Orthographic, vertex-coloured triangles. Positions and colours are interleaved
// as x, y, z, r, g, b. Colours are in the range 0–255.
const vertexShader = `#version 300 es
in vec3 position;
in vec3 colour;
uniform vec4 rowX;
uniform vec4 rowY;
uniform vec4 rowZ;
uniform vec2 size;
out highp vec3 tint;
void main() {
  vec4 p = vec4(position, 1.0);
  float x = dot(rowX, p);
  float y = dot(rowY, p);
  float z = dot(rowZ, p);
  gl_Position = vec4(2.0*x/size.x-1.0, 1.0-2.0*y/size.y, -z/100.0, 1.0);
  tint = colour / 255.0;
}`;
const fragmentShader = `#version 300 es
precision mediump float;
in highp vec3 tint;
out vec4 pixel;
void main() { pixel = vec4(tint, 1.0); }`;

function makeGpu(gl) {
  const shaders = [];
  let program, buffer;
  function release() {
    if (buffer) gl.deleteBuffer(buffer);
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
    if (!buffer) throw Error("Buffer unavailable");
    const position = gl.getAttribLocation(program, "position"), colour = gl.getAttribLocation(program, "colour");
    const rows = ["rowX", "rowY", "rowZ"].map(name => gl.getUniformLocation(program, name));
    const size = gl.getUniformLocation(program, "size");
    if (position < 0 || colour < 0 || rows.some(row => row === null) || size === null) throw Error("Shader inputs unavailable");
    return {
      upload(vertices) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      },
      draw(width, height, projection, count) {
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clearDepth(1);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(position);
        gl.enableVertexAttribArray(colour);
        gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(colour, 3, gl.FLOAT, false, 24, 12);
        for (let i = 0; i < 3; i++) gl.uniform4fv(rows[i], projection.slice(i*4, i*4+4));
        gl.uniform2f(size, width, height);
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
function rasterize(vertices, projection, width, height, pixels, depth, projected) {
  pixels.fill(0);
  depth.fill(-Infinity);
  const count = vertices.length / 6;
  for (let i = 0; i < count; i++) {
    const v = i*6, p = i*3, x = vertices[v], y = vertices[v+1], z = vertices[v+2];
    projected[p] = projection[0]*x + projection[1]*y + projection[2]*z + projection[3];
    projected[p+1] = projection[4]*x + projection[5]*y + projection[6]*z + projection[7];
    projected[p+2] = projection[8]*x + projection[9]*y + projection[10]*z + projection[11];
  }
  for (let i = 0; i < count; i += 3) {
    const p = i*3, v = i*6;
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
        const z = a*az + b*bz + c*cz;
        if (z < -100 || z > 100 || z <= depth[index]) continue;
        depth[index] = z;
        const out = index*4;
        for (let k = 0; k < 3; k++) pixels[out+k] = a*vertices[v+3+k] + b*vertices[v+9+k] + c*vertices[v+15+k];
        pixels[out+3] = 255;
      }
    }
  }
}

export function createRenderer() {
  const surface = document.createElement("canvas");
  let gl = null, gpu = null, lost = false, dead = false;
  let vertices = new Float32Array(), projected = new Float32Array();
  let software, softwareContext, image, depth;
  function initialize() {
    if (!gl || dead || lost) return;
    gpu = makeGpu(gl);
    gpu?.upload(vertices);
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
    rasterize(vertices, projection, width, height, image.data, depth, projected);
    softwareContext.putImageData(image, 0, 0);
    ctx.drawImage(software, 0, 0);
  }
  return {
    setMesh(mesh) {
      if (dead) return;
      if (!(mesh instanceof Float32Array) || mesh.length % 18) throw TypeError("Expected packed triangles");
      vertices = mesh;
      projected = new Float32Array(mesh.length/2);
      gpu?.upload(vertices);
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
      vertices = projected = depth = image = gpu = null;
    }
  };
}
