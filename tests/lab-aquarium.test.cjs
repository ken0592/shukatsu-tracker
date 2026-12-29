const test = require("node:test");
const assert = require("node:assert/strict");
const { drawWhale } = require("../lab-whale.js");
const { drawTurtle } = require("../lab-turtle.js");
const { drawManta } = require("../lab-manta.js");
const { drawJellyfish } = require("../lab-jellyfish.js");
const { drawAquarium } = require("../lab-aquarium.js");

// A small Canvas 2D recorder. Geometry, gradient stops and state nesting are
// checked while a rolling hash distinguishes drawings and animation frames.
function canvas() {
  let hash=2166136261, fills=0, strokes=0, state={globalAlpha: .63}, stack=[];
  const mix = n => { hash=Math.imul(hash ^ n, 16777619) >>> 0; };
  function value(v) {
    if (typeof v === "number") {
      assert.ok(Number.isFinite(v), "non-finite canvas coordinate " + v);
      mix(Math.round(v*100000));
    } else if (typeof v === "string") {
      for (let i=0; i<v.length; i++) mix(v.charCodeAt(i));
    }
  }
  const methods = new Set(["beginPath","closePath","moveTo","lineTo","bezierCurveTo",
    "quadraticCurveTo","arc","ellipse","rect","clip","translate","rotate","scale","transform",
    "fillRect","strokeRect","clearRect","fill","stroke"]);
  const ctx = new Proxy({}, {
    get(_, key) {
      if (key==="save") return () => { stack.push({...state}); mix(1); };
      if (key==="restore") return () => {
        assert.ok(stack.length, "unbalanced restore");
        state=stack.pop(); mix(2);
      };
      if (key==="createLinearGradient" || key==="createRadialGradient") return (...args) => {
        args.forEach(value); mix(3);
        return { addColorStop(offset, colour) {
          assert.ok(Number.isFinite(offset) && offset>=0 && offset<=1, "invalid gradient stop");
          value(offset); value(colour);
        } };
      };
      if (methods.has(key)) return (...args) => {
        mix(key.length); args.forEach(value);
        if (key==="fill" || key==="fillRect") fills++;
        if (key==="stroke" || key==="strokeRect") strokes++;
        if (key==="arc") assert.ok(args[2]>=0, "negative arc radius");
        if (key==="ellipse") assert.ok(args[2]>=0 && args[3]>=0, "negative ellipse radius");
      };
      return state[key];
    },
    set(_, key, v) {
      if (key==="globalAlpha") assert.ok(Number.isFinite(v) && v>=0 && v<=1, "invalid alpha");
      state[key]=v;
      if (typeof v==="number" || typeof v==="string") value(v);
      return true;
    }
  });
  return {ctx, result() {
    assert.equal(stack.length,0, "unbalanced save");
    assert.equal(state.globalAlpha,.63, "inherited alpha was changed");
    return {hash,fills,strokes};
  }};
}

test("each species draws distinct, finite, animated geometry at side and overhead views", () => {
  const species = [
    ["whale", drawWhale, {pitch:.4,turn:.31}],
    ["turtle", drawTurtle, {pitch:.4,turn:.31}],
    ["manta", drawManta, {pitch:.4,turn:.31}],
    ["jellyfish", drawJellyfish, {x:0,y:0,radius:.5,pitch:.4,yaw:.31,roll:.1}]
  ];
  const hashes = new Set();
  for (const [name, draw, pose] of species) {
    function frame(time, overhead) {
      const c=canvas();
      draw(c.ctx, {...pose,time,pitch:overhead ? (name==="jellyfish" ? Math.PI/2 : 1) : pose.pitch});
      const result=c.result();
      assert.ok(result.fills>10 && result.strokes>0, name + " must draw details");
      return result.hash;
    }
    const a=frame(1,false), b=frame(1.7,false), c=frame(1,true);
    assert.notEqual(a,b, name + " should animate");
    assert.notEqual(a,c, name + " should change with the camera");
    hashes.add(a);
  }
  assert.equal(hashes.size,4, "species should have different drawing commands");
});

test("the aquarium draws side panes, transitions and the overhead surface", () => {
  const hashes=new Set();
  for (const [progress,yaw,arrival] of [[0,.57,0],[.45,-.75,0],[.9,.3,1],[1,.57,0]]) {
    const c=canvas();
    drawAquarium(c.ctx,{w:720,h:570,time:3,progress,yaw,arrival});
    const result=c.result();
    assert.ok(result.fills>100 && result.strokes>20, "aquarium should draw water and animals");
    hashes.add(result.hash);
  }
  assert.equal(hashes.size,4, "each camera state should draw a distinct scene");
});
