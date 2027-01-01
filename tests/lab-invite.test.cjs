const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "..", "lab-invite.js"), "utf8");
const id = "00000000-0000-4000-8000-000000000001", token = "a".repeat(32);
const settle = () => new Promise(resolve => setImmediate(resolve));
class Element {
  constructor() { this.dataset = {}; this.events = {}; this.attrs = {}; this.rects = []; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, fn) { (this.events[k] ||= []).push(fn); }
  async fire(k, event = {}) { for (const fn of this.events[k] || []) await fn(event); }
  querySelectorAll() { return this.tabs || []; }
  getContext() { return { fillRect: (...args) => this.rects.push(args) }; }
  showModal() { this.open = true; }
  close() { this.open = false; void this.fire("close"); }
  setPointerCapture() {}
}
function setup({ rpc, loadScene, origin = "https://example.test", settings = new Map(), random = () => .3, storageOff = false } = {}) {
  let now = 1000000, interval, joined = 0;
  class Clock extends Date { static now() { return now; } }
  const keys = ["Action", "Revoke", "Stage", "Status", "Hint", "Time", "Label", "Room", "Qr", "Plain", "Icon", "SceneName", "Close", "Faces", "Rotate", "Side", "Tilt", "Unavailable", "Prev", "Next", "Location", "Species", "Index"];
  const nodes = Object.fromEntries(keys.map(k => [k, new Element()]));
  const dialog = new Element();
  const doc = new Element();
  doc.documentElement = { dataset: { season: "spring" } };
  doc.getElementById = key => key === "labInvite" ? dialog : nodes[key.slice(6)];
  const urls = [], calls = [], scenes = [], createdSites = [];
  let tiltCallback;
  const math = Object.create(Math);
  math.random = random;
  const root = { document: doc,
    localStorage: { getItem: k => { if (storageOff) throw Error(); return settings.get(k); },
      setItem: (k, v) => { if (storageOff) throw Error(); settings.set(k, v); } }, location: { origin, search: "?private=ignored", hash: "#ignored" },
    SHUKATSU_INVITE_QR: { matrix(url) { urls.push(url); return [[true, false], [false, true]]; } },
    setInterval(fn) { interval = fn; return 1; }, clearInterval() { interval = null; } };
  vm.runInNewContext(source, { window: root, URL, Date: Clock, btoa, Math: math });
  const scene = { view: (top, matrix, welcome, finish) => {
    scenes.push(["view", top, welcome, matrix]); finish?.();
  }, turn: x => scenes.push(["turn", x]), step: x => scenes.push(["step", x]), tilt: x => scenes.push(["tilt", x]),
    settle: () => scenes.push(["settle"]), destroy: () => scenes.push(["destroy"]) };
  const client = { rpc: async (name, args) => {
    calls.push([name, args]);
    if (rpc) return rpc(name, args);
    if (name === "lab_issue_invite") return { data: { id, token, expires_at: new Date(99999999).toISOString() } };
    if (name === "lab_invite_state") return { data: "active" };
    return { data: true };
  } };
  const api = root.SHUKATSU_LAB_INVITE.mount({ client, onJoined: () => joined++,
    loadScene: loadScene || (async () => ({ createRoom: (_room, _face, onTilt, site) => { tiltCallback = onTilt; createdSites.push(site); return scene; } })) });
  return { api, settings, nodes, dialog, doc, urls, calls, scenes, createdSites, root, tiltFrame: value => tiltCallback?.(value), joined: () => joined,
    tick: async ms => { now += ms; interval?.(); await settle(); } };
}
test("invite URL uses only the same origin and fragment, with quiet zone", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  assert.equal(s.urls[0], `https://example.test/#lab=${Buffer.from(token,"hex").toString("base64url")}`);
  assert.equal(new URL(s.urls[0]).search, "");
  assert.equal(s.nodes.Qr.width, 192);
  assert.deepEqual(s.nodes.Qr.rects[0], [0, 0, 192, 192]);
  assert.deepEqual(s.nodes.Qr.rects[1], [80, 80, 16, 16]);
  for (const node of Object.values(s.nodes)) assert.ok(!String(node.textContent || "").includes(token));
  assert.equal(s.nodes.Qr.hidden, true);
  assert.equal(s.nodes.Room.hidden, false);
  assert.equal(s.nodes.Plain.hidden, false);
  await s.nodes.Plain.fire("click");
  assert.equal(s.nodes.Qr.hidden, false);
  assert.equal(s.nodes.Room.hidden, true);
  assert.equal(s.nodes.Plain.textContent, "立体QRに切替");
  await s.nodes.Plain.fire("click");
  assert.equal(s.nodes.Qr.hidden, true);
  assert.equal(s.nodes.Room.hidden, false);
});
test("fallback keeps its own mask after reopening and does not issue or extend the invite", async () => {
  const s = setup();
  const city = [[true, false], [false, true]], plain = [[false, true], [true, false]];
  s.root.SHUKATSU_INVITE_QR.variants = () => ({matrix:city, plain});
  s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  assert.equal(s.scenes.at(-1)[3], city);
  assert.equal(s.dialog.dataset.scanning, "true");
  const initial = s.nodes.Time.textContent;
  await s.nodes.Plain.fire("click");
  assert.deepEqual(s.nodes.Qr.rects[1], [96, 80, 16, 16]);
  await s.tick(30000);
  await s.nodes.Close.fire("click");
  s.api.open(); await settle();
  await s.nodes.Plain.fire("click");
  assert.deepEqual(s.nodes.Qr.rects.at(-2), [96, 80, 16, 16]);
  assert.notEqual(s.nodes.Time.textContent, initial);
  assert.equal(s.calls.filter(([name]) => name === "lab_issue_invite").length, 1);
});
test("QR toggle, close and reopen retain the active invite", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  assert.equal(s.dialog.dataset.season, undefined);
  await s.nodes.Action.fire("click"); await s.nodes.Action.fire("click");
  assert.equal(s.nodes.Qr.hidden, true); assert.equal(s.nodes.Room.hidden, false);
  assert.equal(s.nodes.Plain.hidden, true);
  await s.nodes.Close.fire("click"); assert.equal(s.dialog.open, false);
  s.api.open(); await settle();
  assert.ok(s.scenes.some(([n, top, , matrix]) => n === "view" && top && matrix));
  assert.equal(s.calls.filter(([n]) => n === "lab_issue_invite").length, 1);
  assert.ok(s.calls.some(([n]) => n === "lab_invite_state"));
  assert.ok(s.scenes.some(([n]) => n === "destroy"));
});
test("legacy consumed invite welcomes once and notifies the room", async () => {
  const s = setup({ rpc: async name => name === "lab_issue_invite"
    ? { data: { id, token, expires_at: new Date(99999999).toISOString() } } : { data: "used" } });
  s.api.setScope("admin"); s.api.open(); await settle(); await s.nodes.Action.fire("click");
  await s.tick(5000); await s.tick(5000);
  assert.equal(s.joined(), 1); assert.equal(s.nodes.Qr.width, 1);
  assert.ok(s.scenes.some(([n, , welcome]) => n === "view" && welcome === true));
});
test("multiple joins keep the same QR visible and notify only when the count increases", async () => {
  let count = 0, state = "active";
  const s = setup({ rpc: async name => {
    if (name === "lab_issue_invite") return { data: {
      id, token, expires_at: new Date(99999999).toISOString(), join_count: 0
    } };
    if (name === "lab_invite_status") return { data: { state, join_count: count } };
    if (name === "lab_revoke_invite") { state = "revoked"; return { data: true }; }
    throw Error("Unexpected RPC " + name);
  } });
  s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  const matrix = s.scenes.at(-1)[3], url = s.urls[0];
  count = 1; await s.tick(5000);
  assert.equal(s.joined(), 1);
  assert.equal(s.nodes.Action.textContent, "QRを隠す");
  assert.equal(s.dialog.dataset.scanning, "true");
  assert.match(s.nodes.Label.textContent, /参加 1件/);
  assert.equal(s.scenes.at(-1)[3], matrix);
  await s.tick(5000); assert.equal(s.joined(), 1);
  count = 3; await s.tick(5000);
  assert.equal(s.joined(), 2);
  assert.match(s.nodes.Label.textContent, /参加 3件/);
  assert.equal(s.scenes.at(-1)[3], matrix);
  await s.nodes.Action.fire("click");
  assert.equal(s.scenes.at(-1)[2], true, "welcome waits for the issuer to hide the QR");
  await s.nodes.Close.fire("click"); s.api.open(); await settle();
  assert.equal(s.urls[0], url);
  assert.equal(s.scenes.at(-1)[3], matrix);
  assert.equal(s.calls.filter(([name]) => name === "lab_issue_invite").length, 1);
  await s.nodes.Revoke.fire("click");
  assert.equal(s.nodes.Qr.width, 1);
  assert.match(s.nodes.Status.textContent, /取り消/);
});
test("multi-use invitation expires even after a participant joins", async () => {
  const s = setup({ rpc: async name => name === "lab_issue_invite"
    ? { data: { id, token, expires_at: new Date(99999999).toISOString(), join_count: 0 } }
    : { data: { state: "active", join_count: 1 } } });
  s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click"); await s.tick(5000);
  assert.equal(s.joined(), 1);
  await s.tick(600001);
  assert.equal(s.nodes.Qr.width, 1);
  assert.match(s.nodes.Status.textContent, /期限/);
});
test("expiration and revocation remove the QR and permit reissue", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click"); await s.tick(600001);
  assert.equal(s.nodes.Qr.width, 1); assert.match(s.nodes.Status.textContent, /期限/);
  await s.nodes.Action.fire("click"); await s.nodes.Revoke.fire("click");
  assert.equal(s.calls.at(-1)[0], "lab_revoke_invite");
  assert.equal(s.calls.at(-1)[1].p_id, id);
  assert.match(s.nodes.Status.textContent, /取り消/); assert.equal(s.joined(), 0);
});
test("issue errors do not display a QR or leak the error payload", async () => {
  const s = setup({ rpc: async () => ({ error: { message: "lab_invite_limit" } }) });
  s.api.setScope("admin"); s.api.open(); await settle(); await s.nodes.Action.fire("click");
  assert.equal(s.urls.length, 0); assert.match(s.nodes.Status.textContent, /20回/);
  assert.equal(s.nodes.Action.disabled, false);
});
test("scope switch ignores outstanding issue and scene responses", async () => {
  let resolveIssue, resolveScene, created = 0;
  const s = setup({ rpc: () => new Promise(r => { resolveIssue = r; }),
    loadScene: () => new Promise(r => { resolveScene = r; }) });
  s.api.setScope("a"); s.api.open(); const pending = s.nodes.Action.fire("click");
  await settle();
  s.api.setScope("b");
  resolveIssue({ data: { id, token, expires_at: new Date(99999999).toISOString() } });
  resolveScene({ createRoom() { created++; } });
  await pending; await settle();
  assert.equal(s.urls.length, 0); assert.equal(s.dialog.open, false); assert.equal(s.joined(), 0); assert.equal(created, 0);
});
test("a late consumed-state response cannot notify another account", async () => {
  let resolveState;
  const s = setup({ rpc: async name => name === "lab_issue_invite"
    ? { data: { id, token, expires_at: new Date(99999999).toISOString() } }
    : new Promise(r => { resolveState = r; }) });
  s.api.setScope("a"); s.api.open(); await settle(); await s.nodes.Action.fire("click");
  await s.tick(5000); s.api.setScope("b"); resolveState({ data: "used" }); await settle();
  assert.equal(s.joined(), 0); assert.equal(s.dialog.open, false);
});
test("failed revocation preserves the active invitation for retry", async () => {
  const s = setup({ rpc: async name => name === "lab_issue_invite"
    ? { data: { id, token, expires_at: new Date(99999999).toISOString() } }
    : { error: { message: "failure" } } });
  s.api.setScope("admin"); s.api.open(); await settle(); await s.nodes.Action.fire("click");
  await s.nodes.Revoke.fire("click");
  assert.match(s.nodes.Status.textContent, /取り消せません/);
  assert.equal(s.nodes.Revoke.hidden, false); assert.equal(s.nodes.Revoke.disabled, false);
});
test("insecure origins and invalid tokens cannot generate QR URLs", () => {
  const s = setup(); const url = s.root.SHUKATSU_LAB_INVITE.inviteUrl;
  assert.throws(() => url({ origin: "http://example.test" }, token));
  assert.throws(() => url({ origin: "https://example.test" }, "bad"));
  assert.equal(url({ origin: "http://localhost:3000" }, token), `http://localhost:3000/#lab=${Buffer.from(token,"hex").toString("base64url")}`);
});

test("the readable QR still works if the diorama module is unavailable", async () => {
  const s = setup({ loadScene: async () => { throw new Error("offline"); } });
  s.api.setScope("admin"); s.api.open(); await settle();
  assert.equal(s.nodes.Stage.hidden, false);
  assert.equal(s.nodes.Unavailable.hidden, false);
  await s.nodes.Action.fire("click");
  assert.equal(s.nodes.Stage.hidden, false);
  assert.equal(s.nodes.Qr.hidden, false);
  assert.equal(s.nodes.Plain.hidden, true);
  await s.nodes.Action.fire("click");
  assert.equal(s.nodes.Stage.hidden, false);
  assert.equal(s.nodes.Unavailable.hidden, false);
});

test("swiping and keyboard navigation only rotate the rocket, never issue an invitation", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  const { Stage, Rotate, Side, Prev, Next, Species } = s.nodes;
  assert.equal(Rotate.hidden, false);
  assert.equal(Species.textContent, "正面");
  await Prev.fire("click");
  await Next.fire("click");
  await Stage.fire("keydown", {key:"ArrowRight", preventDefault() {}});
  assert.deepEqual(s.scenes.slice(-3), [["step",-1],["step",1],["step",1]]);
  Stage.clientWidth=500;
  await Stage.fire("pointerdown", {pointerId:1, button:0, clientX:250, clientY:140});
  await Stage.fire("pointermove", {pointerId:1, clientX:90, clientY:140});
  await Stage.fire("pointerup", {pointerId:1, clientX:90, clientY:140});
  await Stage.fire("click", {detail:1});
  assert.deepEqual(s.scenes.slice(-2), [["turn",-.32],["settle"]]);
  assert.equal(Stage.dataset.qr, "false");
  await Stage.fire("click", {detail:0});
  assert.equal(Rotate.hidden, true);
  assert.equal(Side.hidden, false);
  assert.equal(s.calls.length,0);
});
test("the rocket can be viewed overhead in a preview without issuing an invitation", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Stage.fire("click");
  assert.equal(s.calls.length, 0);
  assert.equal(s.nodes.Label.textContent, "プレビュー（招待未発行）");
  assert.equal(s.nodes.Qr.hidden, true); assert.equal(s.nodes.Plain.hidden, true);
  assert.ok(s.scenes.some(([n, top, , matrix]) => n === "view" && top && matrix === null));
  assert.equal(s.nodes.Stage.attrs["aria-label"], "ロケットを横から見る");
  await s.nodes.Action.fire("click");
  assert.equal(s.calls.filter(([n]) => n === "lab_issue_invite").length, 1);
  assert.ok(s.scenes.some(([n, top, , matrix]) => n === "view" && top && matrix));
  await s.nodes.Stage.fire("click");
  assert.equal(s.nodes.Plain.hidden, true);
  await s.nodes.Stage.fire("click");
  assert.equal(s.nodes.Plain.hidden, false);
});

test("vertical dragging scrubs in both directions and settles without issuing", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  const { Stage, Tilt, Side } = s.nodes;
  Stage.clientWidth = 400; Stage.clientHeight = 300;
  const point = (x,y) => ({pointerId:1, button:0, clientX:x, clientY:y});
  await Stage.fire("pointerdown", point(100,220));
  await Stage.fire("pointermove", point(102,160));
  assert.ok(Math.abs(s.scenes.at(-1)[1] - .29) < 1e-8);
  assert.equal(Tilt.value, "29");
  await Stage.fire("pointermove", point(130,80)); // axis remains vertical
  assert.equal(Tilt.value, "68");
  await Stage.fire("pointerup", point(130,80));
  assert.equal(Side.hidden, false);
  await Stage.fire("click", {detail:1}); // synthesized click after drag
  assert.equal(Stage.dataset.qr, "true");
  s.tiltFrame(1); // the settling animation has reached the overhead view
  await Stage.fire("pointerdown", point(100,80));
  await Stage.fire("pointermove", point(100,230));
  assert.equal(Tilt.value, "28");
  await Stage.fire("pointerup", point(100,230));
  assert.equal(Stage.dataset.qr, "false");
  assert.equal(s.calls.length, 0);
});

test("tapping the live model follows its paint back, but the hide button clears it at once", async () => {
  const s=setup();
  s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  const matrix=s.scenes.at(-1)[3];
  assert.ok(matrix);
  await s.nodes.Stage.fire("click",{detail:1});
  assert.deepEqual(s.scenes.at(-1),["view",false,false,matrix]);
  assert.equal(s.nodes.Action.textContent,"QRを表示");
  await s.nodes.Action.fire("click");
  await s.nodes.Side.fire("click");
  assert.deepEqual(s.scenes.at(-1),["view",false,false,matrix]);
  assert.equal(s.nodes.Action.textContent,"QRを表示");
  await s.nodes.Action.fire("click");
  await s.nodes.Action.fire("click");
  assert.deepEqual(s.scenes.at(-1),["view",false,false,null]);
  assert.equal(s.calls.filter(([name])=>name==="lab_issue_invite").length,1);
});

test("dragging an issued invite keeps the same matrix and cancellation never issues again", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  const matrix = s.scenes.at(-1)[3];
  const { Stage, Tilt } = s.nodes;
  Stage.clientWidth = 400; Stage.clientHeight = 300;
  s.tiltFrame(1);
  await Stage.fire("pointerdown", {pointerId:2,button:0,clientX:100,clientY:70});
  await Stage.fire("pointermove", {pointerId:2,clientX:100,clientY:220});
  assert.equal(Tilt.value, "28");
  await Stage.fire("pointercancel", {pointerId:2});
  assert.deepEqual(s.scenes.at(-1), ["view",false,false,null]);
  await Stage.fire("click", {detail:1});
  assert.equal(Stage.dataset.qr, "false");
  await Stage.fire("pointerdown", {pointerId:3,button:0,clientX:100,clientY:220});
  await Stage.fire("pointermove", {pointerId:3,clientX:100,clientY:70});
  assert.equal(s.scenes.at(-2)[3], matrix);
  assert.equal(s.calls.filter(([name]) => name === "lab_issue_invite").length, 1);
  s.doc.hidden = true; await s.doc.fire("visibilitychange");
  assert.deepEqual(s.scenes.at(-1), ["view",false,false,null]);
  await Stage.fire("pointerup", {pointerId:3});
  assert.equal(Stage.dataset.qr, "false");
});

test("manual tilt keeps the side controls available until the overhead view", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  const { Tilt, Stage, Rotate, Side, Plain } = s.nodes;
  assert.equal(Tilt.disabled, false);
  s.tiltFrame(.42);
  assert.equal(Tilt.value, "42"); assert.equal(Tilt.attrs["aria-valuetext"], "42%");
  Tilt.value = "63"; await Tilt.fire("input");
  assert.deepEqual(s.scenes.at(-1), ["tilt", .63]);
  assert.equal(Stage.dataset.qr, "false"); assert.equal(Rotate.hidden, false);
  Tilt.value = "100"; await Tilt.fire("input");
  assert.deepEqual(s.scenes.at(-1), ["tilt", 1]);
  assert.equal(Stage.dataset.qr, "true"); assert.equal(Side.hidden, false);
  assert.equal(s.calls.length, 0); assert.equal(Plain.hidden, true);
  await Side.fire("click");
  assert.equal(Stage.dataset.qr, "false"); assert.equal(Side.hidden, true);
  Tilt.value = "50"; await Tilt.fire("input");
  await s.nodes.Action.fire("click");
  assert.equal(Stage.dataset.qr, "true"); assert.equal(Plain.hidden, false);
  await Plain.fire("click"); assert.equal(Tilt.disabled, true);
  await Plain.fire("click"); assert.equal(Tilt.disabled, false);
});

test("hiding or expiring an invite clears the scene matrix, and tilting can restore it", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  const matrix = s.scenes.at(-1)[3];
  assert.ok(matrix);
  assert.equal(s.nodes.Action.textContent,"QRを隠す");
  await s.nodes.Action.fire("click");
  assert.deepEqual(s.scenes.at(-1), ["view",false,false,null]);
  s.nodes.Tilt.value = "70"; await s.nodes.Tilt.fire("input");
  assert.equal(s.scenes.at(-2)[3], matrix);
  s.nodes.Tilt.value = "0"; await s.nodes.Tilt.fire("input");
  assert.deepEqual(s.scenes.at(-2), ["view",false,false,null]);
  s.nodes.Tilt.value = "70"; await s.nodes.Tilt.fire("input");
  await s.tick(600001);
  assert.ok(s.scenes.some(([name, top, , code]) => name === "view" && !top && code === null));
  assert.equal(s.nodes.Qr.width, 1);
  assert.match(s.nodes.Status.textContent, /期限/);
});

test("a partially visible invitation can be hidden without showing its code again", async () => {
  const s = setup(); s.api.setScope("admin"); s.api.open(); await settle();
  await s.nodes.Action.fire("click");
  const matrix = s.scenes.at(-1)[3];
  await s.nodes.Action.fire("click");
  assert.equal(s.nodes.Action.textContent, "QRを表示");
  s.nodes.Tilt.value = "18"; await s.nodes.Tilt.fire("input");
  assert.equal(s.scenes.at(-2)[3], matrix);
  assert.equal(s.nodes.Action.textContent, "QRを隠す");
  assert.equal(s.dialog.dataset.scanning, "true");
  assert.equal(s.nodes.Plain.hidden, true);
  await s.nodes.Action.fire("click");
  assert.deepEqual(s.scenes.at(-1), ["view",false,false,null]);
  assert.equal(s.nodes.Action.textContent, "QRを表示");
  assert.equal(s.dialog.dataset.scanning, "false");
  assert.equal(s.calls.filter(([name]) => name === "lab_issue_invite").length, 1);
});
test("the invitation has no controls for choosing or redrawing a site", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const dialog = html.match(/<dialog id="labInvite"[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(dialog);
  assert.match(dialog, /id="inviteLocation"/);
  assert.doesNotMatch(dialog, /data-site\s*=|invitePlaces|inviteShuffle|ランダムに選ぶ/);
});

test("each fresh opening randomly selects a site and passes it to the scene", async () => {
  for (const [value, site, name] of [
    [0,"harbor","海上発射基地"], [.125,"polar","極光の雪原"],
    [.25,"mesa","夕陽の峡谷"], [.375,"lunar","月面基地"],
    [.5,"pagoda","桜の五重塔"], [.625,"clock","港の天文時計塔"],
    [.75,"mecha","月面の飛行ロボット"], [.875,"jelly","珊瑚の海のクラゲ"]
  ]) {
    const s = setup({ random: () => value });
    s.api.setScope("member"); s.api.open(); await settle();
    assert.equal(s.dialog.dataset.site, site);
    assert.equal(s.nodes.Location.textContent, name);
    assert.ok(s.nodes.Icon.attrs.d);
    assert.equal(s.nodes.Stage.attrs["aria-label"].includes("ロケット"),value<.5);
    assert.deepEqual(s.createdSites, [site]);
    assert.equal(s.settings.get("shukatsu-launch-site"), site);
  }
});

test("new openings exclude the last site, including after a reload", async () => {
  const settings = new Map([["shukatsu-launch-site", "harbor"]]);
  let draws = 0, value = 0;
  const random = () => { draws++; return value; };
  const s = setup({ settings, random });
  s.api.setScope("member"); s.api.open(); await settle();
  assert.equal(s.dialog.dataset.site, "polar");
  assert.deepEqual(s.createdSites, ["polar"]);
  await s.nodes.Close.fire("click");
  value = .999;
  s.api.open(); await settle();
  assert.equal(s.dialog.dataset.site, "jelly");
  assert.deepEqual(s.createdSites, ["polar","jelly"]);
  assert.equal(draws, 2);
  const reloaded = setup({ settings, random });
  reloaded.api.setScope("member"); reloaded.api.open(); await settle();
  assert.equal(reloaded.dialog.dataset.site, "mecha");
  assert.deepEqual(reloaded.createdSites, ["mecha"]);
  assert.equal(settings.get("shukatsu-launch-site"), "mecha");
});

test("rotating, issuing, and reopening an active invitation keep its site", async () => {
  let draws = 0;
  const s = setup({ random: () => { draws++; return .5; } });
  s.api.setScope("member"); s.api.open(); await settle();
  await s.nodes.Next.fire("click");
  await s.nodes.Stage.fire("click");
  await s.nodes.Side.fire("click");
  await s.nodes.Action.fire("click");
  const code = s.scenes.at(-1)[3];
  await s.nodes.Side.fire("click");
  await s.nodes.Close.fire("click"); s.api.open(); await settle();
  assert.equal(s.dialog.dataset.site, "pagoda");
  assert.deepEqual(s.createdSites, ["pagoda","pagoda"]);
  assert.equal(draws, 1);
  assert.ok(code);
  assert.equal(s.calls.filter(([name]) => name === "lab_issue_invite").length, 1);
});

test("random selection still avoids repeats when storage is unavailable", async () => {
  const s = setup({ storageOff: true, random: () => 0 });
  s.api.setScope("member"); s.api.open(); await settle();
  assert.equal(s.dialog.dataset.site, "harbor");
  await s.nodes.Close.fire("click"); s.api.open(); await settle();
  assert.equal(s.dialog.dataset.site, "polar");
});

test("each new scene welcomes a member with its own effect and no active QR", async () => {
  for(const [draw,keyword] of [[.51,"桜"],[.64,"金色"],[.76,"動力炉"],[.89,"泡"]]) {
    const s=setup({random:()=>draw, rpc:async name=>name==="lab_issue_invite"
      ? {data:{id,token,expires_at:new Date(99999999).toISOString()}} : {data:"used"}});
    s.api.setScope("member"); s.api.open(); await settle();
    await s.nodes.Action.fire("click");
    await s.tick(5000);
    assert.ok(s.nodes.Hint.textContent.includes(keyword));
    assert.equal(s.dialog.dataset.scanning,"false");
    assert.equal(s.nodes.Qr.width,1);
    assert.deepEqual(s.scenes.at(-1),["view",false,true,null]);
  }
});
