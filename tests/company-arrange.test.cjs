"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mount, slotAt } = require("../company-arrange.js");

function classes(initial = []) {
  const values = new Set(initial);
  return {
    add(...names) { names.forEach(name => values.add(name)); },
    remove(...names) { names.forEach(name => values.delete(name)); },
    contains(name) { return values.has(name); }
  };
}

function makeTarget() {
  const listeners = {};
  const node = {
    listeners,
    hidden: true,
    dataset: {},
    classList: classes(),
    attrs: {},
    setAttribute(key, value) { this.attrs[key] = String(value); },
    removeAttribute(key) { delete this.attrs[key]; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    fire(type, event = {}) {
      for (const fn of listeners[type] || []) fn(event);
    },
    closest(selector) {
      for (let current = this; current; current = current.parentNode) {
        if (selector.includes(".company-group-card") && current.classList?.contains("company-group-card")) return current;
        if (selector.includes("button:not([data-detail-id])") && current.tagName === "BUTTON" && !("data-detail-id" in current.attrs)) return current;
        if (selector === "[data-detail-id]" && "data-detail-id" in current.attrs) return current;
        if (selector === "button" && current.tagName === "BUTTON") return current;
      }
      return null;
    },
    contains(target) { return target === this; },
    focus() { this.focused = true; }
  };
  return node;
}

function center({ card }) {
  return [card.offsetLeft + card.offsetWidth / 2, card.offsetTop + card.offsetHeight / 2];
}

function fixture(count = 4, pinnedCount = 1, animate = false) {
  let now = 0, id = 0;
  const timers = new Map(), frames = new Map(), saved = [];
  const windowListeners = {}, documentListeners = {};
  const body = { children: [], classList: classes(), append(node) { this.children.push(node); node.parentNode = this; } };
  const document = {
    body,
    hidden: false,
    documentElement: { dataset: {} },
    createElement() {
      const node = makeTarget();
      node.style = { setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } };
      node.append = child => { node.child = child; child.parentNode = node; };
      node.remove = () => { body.children = body.children.filter(item => item !== node); };
      return node;
    },
    querySelector(selector) {
      if (selector === ".app-header") return { getBoundingClientRect: () => ({ bottom: 60 }) };
      return null;
    },
    addEventListener(type, fn) { (documentListeners[type] ||= []).push(fn); },
    fire(type, event = {}) { for (const fn of documentListeners[type] || []) fn(event); }
  };
  const window = {
    matchMedia: () => ({ matches: !animate }),
    addEventListener(type, fn) { (windowListeners[type] ||= []).push(fn); },
    fire(type, event = {}) { for (const fn of windowListeners[type] || []) fn(event); },
    setTimeout(fn, delay) { const timer = ++id; timers.set(timer, { fn, delay }); return timer; },
    clearTimeout(timer) { timers.delete(timer); },
    fireTimer(delay) {
      const entry = [...timers.entries()].find(([, value]) => value.delay === delay);
      assert.ok(entry, `expected a ${delay}ms long press timer`);
      timers.delete(entry[0]); entry[1].fn();
    },
    requestAnimationFrame(fn) { const frame = ++id; frames.set(frame, fn); return frame; },
    cancelAnimationFrame(frame) { frames.delete(frame); },
    advance(n = 1) {
      for (let i = 0; i < n; i++) {
        now += 16;
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach(fn => fn(now));
      }
    },
    scrollY: 100,
    scrollBy() {}
  };
  global.window = window;
  global.document = document;
  global.requestAnimationFrame = window.requestAnimationFrame;
  global.cancelAnimationFrame = window.cancelAnimationFrame;

  const list = makeTarget();
  list.className = "company-list";
  list.style = { removeProperty() {} };
  list.children = [];
  list.insertBefore = (node, before) => {
    list.children = list.children.filter(child => child !== node);
    const index = before ? list.children.indexOf(before) : -1;
    list.children.splice(index < 0 ? list.children.length : index, 0, node);
    node.parentNode = list;
  };
  list.querySelectorAll = selector => selector === ".company-group-card" ? [...list.children] : [];
  list.contains = node => node === list || list.children.includes(node) || list.children.some(card => card.contains(node));
  list.getBoundingClientRect = () => ({ left: 0, top: 0, bottom: 900, right: 700 });
  list.setPointerCapture = () => {};
  list.hasPointerCapture = () => false;
  list.releasePointerCapture = () => {};
  const visualOrder = () => [...list.children].sort((a, b) => Number(a.style.order || 0) - Number(b.style.order || 0));

  const cards = Array.from({ length: count }, (_, index) => {
    const card = makeTarget();
    const child = makeTarget();
    const title = { textContent: `Company ${index}` };
    const titleButton = makeTarget();
    titleButton.tagName = "BUTTON";
    titleButton.classList.add("company-group-open");
    titleButton.attrs["data-detail-id"] = "details";
    titleButton.querySelector = selector => selector === "strong" ? title : null;
    child.parentNode = card;
    titleButton.parentNode = child;
    const detailButton = makeTarget();
    detailButton.tagName = "BUTTON";
    detailButton.attrs["data-detail-id"] = "details";
    detailButton.parentNode = child;
    const button = makeTarget();
    button.tagName = "BUTTON";
    button.parentNode = child;
    card.children = [child];
    card.classList.add("company-group-card");
    card.style = { order: "", removeProperty(key) { delete this[key === "will-change" ? "willChange" : key]; } };
    card.cloneNode = () => {
      const copy = makeTarget();
      copy.style = { removeProperty(key) { delete this[key]; } };
      copy.classList.add("company-group-card");
      copy.classList.remove = card.classList.remove.bind(copy.classList);
      return copy;
    };
    card.dataset = { companyId: `id-${index}` };
    Object.defineProperties(card, {
      offsetLeft: { get: () => visualOrder().indexOf(card) % 2 * 320 },
      offsetTop: { get: () => Math.floor(visualOrder().indexOf(card) / 2) * 220 }
    });
    card.offsetWidth = 300;
    card.offsetHeight = 190;
    card.getBoundingClientRect = () => ({ left: card.offsetLeft, top: card.offsetTop, width: 300, height: 190 });
    card.querySelector = selector => selector === ".company-group-open strong" ? title : null;
    card.contains = node => node === card || node === child || node === titleButton || node === detailButton || node === button;
    card.insertBefore = () => {};
    card.focus = () => { card.focused = true; };
    card.scrollIntoView = () => {};
    card.animate = () => ({ cancel() {} });
    return { card, child, titleButton, detailButton, button };
  });
  list.children = cards.map(({ card }) => card);
  cards.slice(0, pinnedCount).forEach(({ card }) => card.classList.add("is-pinned"));

  const start = makeTarget(), bar = makeTarget();
  start.hidden = false;
  bar.querySelector = selector => selector === "[data-undo-order]" ? undo
    : selector === "[data-finish-order]" ? done
      : selector === "strong" ? heading : hint;
  bar.getBoundingClientRect = () => ({ top: 950 });
  const undo = makeTarget(), done = makeTarget(), heading = { textContent: "" }, hint = { textContent: "" };
  const api = mount({ list, start, bar, save(order) {
    saved.push([...order]);
    return () => { saved.push(["undo", ...order]); return true; };
  } });
  function touch(type, target, x, y, identifier = 1) {
    const contact = { identifier, clientX: x, clientY: y };
    list.fire(type, {
      target,
      touches: type === "touchstart" ? [contact] : [],
      changedTouches: [contact],
      cancelable: true,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {}
    });
  }
  // CSS translate moves a card visually without changing its layout slot.
  const order = () => visualOrder().map((card, i) => {
    const [x, y] = (card.style.translate || "0px 0px").split(" ").map(parseFloat);
    return { id: card.dataset.companyId, rank: i + x / 320 + 2 * y / 220 };
  }).sort((a, b) => a.rank - b.rank).map(item => item.id);
  return { window, document, body, list, cards, start, bar, undo, done, heading, hint, saved, timers, api, touch, order, frames };
}

test("long pressing inserts a card in real time, shifts intervening cards, then saves once", () => {
  const h = fixture(5, 1);
  const picked = h.cards[4], target = h.cards[1];
  const [startX, startY] = center(picked), [targetX, targetY] = center(target);
  h.touch("touchstart", picked.titleButton, startX, startY);
  h.window.fireTimer(420);
  assert.equal(h.bar.hidden, false);
  assert.ok(picked.card.classList.contains("is-drop-space"));
  assert.ok(h.body.children.some(node => node.className.includes("arrange-ghost")));
  h.touch("touchmove", picked.titleButton, ...center(h.cards[2]));
  h.window.advance();
  assert.deepEqual(h.order(), ["id-0", "id-1", "id-4", "id-2", "id-3"]);
  h.touch("touchmove", picked.titleButton, targetX, targetY);
  h.window.advance();
  assert.deepEqual(h.order(), ["id-0", "id-4", "id-1", "id-2", "id-3"]);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-3", "id-4"], "original touch target stays in the DOM");
  assert.equal(h.saved.length, 0);
  assert.equal(h.cards[2].card.style.transform, undefined, "reduced motion keeps insertion but skips springs");
  h.touch("touchend", picked.titleButton, targetX, targetY);
  assert.deepEqual(h.saved, [["id-4", "id-1", "id-2", "id-3"]]);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-4", "id-1", "id-2", "id-3"]);
  assert.equal(picked.card.classList.contains("is-drop-space"), false);
  assert.ok(h.list.children.every(card => !card.style.order && !card.style.translate && !card.style.scale));
  assert.equal(h.body.children.length, 0);
  h.undo.fire("click");
  assert.deepEqual(h.order(), ["id-0", "id-1", "id-2", "id-3", "id-4"]);
});

test("direct mouse drag flexes nearby cards before insertion and settles after a forward move", () => {
  const h = fixture(4, 0, true);
  const picked = h.cards[0], peer = h.cards[1].card;
  const mouse = (clientX, clientY) => ({ pointerId: 9, clientX, clientY, cancelable: true, preventDefault() {} });
  h.list.fire("pointerdown", { ...mouse(150, 95), target: picked.titleButton, pointerType: "mouse", button: 0, isPrimary: true });
  h.window.fire("pointermove", mouse(278, 95));
  assert.equal(h.timers.size, 0);
  h.window.advance();
  assert.match(h.body.children[0].child.style.transform, /scale\(/);
  h.window.advance(5);
  assert.match(peer.style.transform, /translate\([1-9].+scale\(0\./, "peer compresses in the direction of pressure");
  h.window.fire("pointermove", mouse(470, 535));
  h.window.advance();
  assert.deepEqual(h.order(), ["id-0", "id-1", "id-2", "id-3"], "an empty row does not commit the insertion");
  h.window.fire("pointermove", mouse(470, 315));
  h.window.advance();
  assert.deepEqual(h.order(), ["id-1", "id-2", "id-3", "id-0"]);
  h.window.advance(3);
  h.window.fire("pointerup", mouse(470, 315));
  assert.deepEqual(h.saved, [["id-1", "id-2", "id-3", "id-0"]]);
  h.window.advance(80);
  assert.ok(h.list.children.every(card => !card.style.transform && !card.style.order && !card.style.translate));
  assert.equal(h.frames.size, 0);
  h.undo.fire("click");
  assert.deepEqual(h.order(), ["id-0", "id-1", "id-2", "id-3"]);
});

test("held and displaced cards keep horizontal text and square corners through diagonal pushes", () => {
  const h = fixture(6, 0, true);
  const picked = h.cards[0].titleButton;
  const seen = new Set();
  function checkFrame() {
    h.window.advance();
    for (const card of [...h.list.children, ...h.body.children.map(ghost => ghost.child)]) {
      if (!card.style.transform) continue;
      seen.add(card);
      assert.match(card.style.transform, /^translate\([^)]+\) scale\([^)]+\)$/);
    }
  }
  h.touch("touchstart", picked, 150, 95);
  h.window.fireTimer(420);
  for (const [x, y] of [[284, 95], [470, 95], [290, 185], [150, 315]]) {
    h.touch("touchmove", picked, x, y);
    for (let i = 0; i < 4; i++) checkFrame();
  }
  assert.ok(seen.has(h.cards[1].card) && seen.has(h.cards[2].card));
  h.touch("touchend", picked, 150, 315);
  for (let i = 0; i < 80; i++) checkFrame();
  assert.equal(h.frames.size, 0);
  assert.deepEqual(h.order().slice(0, 3), ["id-1", "id-2", "id-0"]);
});

test("side and corner contact compress one axis and widen the other without skewing", () => {
  const scale = card => card.style.transform.match(/scale\(([^,]+),([^)]+)\)/).slice(1).map(Number);
  for (const [x, y, peer, axis] of [[284, 95, 1, 0], [150, 187, 2, 1]]) {
    const h = fixture(4, 0, true);
    const picked = h.cards[0], card = h.cards[peer].card;
    h.touch("touchstart", picked.titleButton, 150, 95);
    h.window.fireTimer(420);
    h.touch("touchmove", picked.titleButton, x, y);
    h.window.advance(70);
    const shape = scale(card);
    assert.ok(shape[axis] < .82 && shape[1 - axis] > 1.1, "contact visibly flattens and widens");
    assert.equal(h.frames.size, 0, "a held, settled card stops rendering");
    h.list.fire("touchcancel");
    h.window.advance(9);
    assert.ok(scale(card)[axis] > 1, "released side rebounds");
    h.window.advance(60);
    assert.equal(card.style.transform, undefined);
  }
  const h = fixture(4, 0, true);
  h.touch("touchstart", h.cards[0].titleButton, 150, 95);
  h.window.fireTimer(420);
  h.touch("touchmove", h.cards[0].titleButton, 290, 185);
  h.window.advance(10);
  const diagonal = scale(h.cards[3].card);
  assert.ok(Math.min(...diagonal) < .97 && Math.max(...diagonal) > 1.01);
  assert.doesNotMatch(h.cards[3].card.style.transform, /skew|rotate|perspective|3d/);
});

test("many pointer events use one preview per frame without rescanning distant cards", () => {
  const h = fixture(120, 0, true);
  const target = h.cards[0].titleButton;
  h.touch("touchstart", target, 150, 95);
  h.window.fireTimer(420);
  let scans = 0;
  for (const { card } of h.cards.slice(30)) {
    const contains = card.classList.contains;
    card.classList.contains = name => { if (name === "is-pinned") scans++; return contains(name); };
  }
  for (let i = 0; i < 80; i++) h.touch("touchmove", target, i % 2 ? 470 : 150, 95);
  assert.equal(h.frames.size, 1);
  assert.equal(h.cards[0].card.style.order, "");
  h.window.advance();
  assert.deepEqual(h.order().slice(0, 3), ["id-1", "id-0", "id-2"]);
  assert.equal(scans, 0);
  assert.equal(h.saved.length, 0);
  h.touch("touchmove", target, 150, 315);
  h.touch("touchend", target, 470, 315);
  h.window.advance(80);
  assert.equal(h.saved.length, 1);
  assert.deepEqual(h.order().slice(0, 4), ["id-1", "id-2", "id-3", "id-0"], "release uses the final position");
  assert.equal(h.frames.size, 0);
  assert.equal(h.body.children.length, 0);
});

test("an icon drag measures each grid track once and reuses it on release and undo", () => {
  const h = fixture(119, 0, true);
  h.list.classList.add("icon-view");
  let widths = 0, heights = 0;
  for (const { card } of h.cards) {
    Object.defineProperties(card, {
      offsetWidth: { get() { widths++; return 300; } },
      offsetHeight: { get() { heights++; return 190; } }
    });
  }
  const target = h.cards[0].titleButton;
  h.touch("touchstart", target, 150, 95);
  h.window.fireTimer(420);
  assert.deepEqual([widths, heights], [2, 60], "two columns and a partial last row");
  h.touch("touchmove", target, 470, 315);
  h.window.advance();
  h.touch("touchend", target, 470, 315);
  h.window.advance(80);
  assert.deepEqual(h.order().slice(0, 4), ["id-1", "id-2", "id-3", "id-0"]);
  assert.deepEqual([widths, heights], [2, 60], "no forced measurement on icon drop");
  h.undo.fire("click");
  h.window.advance(80);
  assert.deepEqual(h.order().slice(0, 4), ["id-0", "id-1", "id-2", "id-3"]);
  assert.deepEqual([widths, heights], [4, 120], "undo measures before the change only");
});

test("moving across rows uses cached slots and only one spring paint per frame", () => {
  const h = fixture(120, 0, true);
  const picked = h.cards[0].titleButton;
  h.touch("touchstart", picked, 150, 95);
  h.window.fireTimer(420);
  let reads = 0;
  const painted = new Set();
  for (const { card } of h.cards) {
    const height = card.offsetHeight;
    Object.defineProperty(card, "offsetHeight", { get() { reads++; return height; } });
  }
  for (const card of [...h.list.children, h.body.children[0].child]) {
    card.style = new Proxy(card.style, {
      set(style, key, value) {
        assert.notEqual(key, "order", "no grid reorder during preview");
        if (key === "transform") {
          assert.ok(!painted.has(card), "a moving card is painted only once in a frame");
          painted.add(card);
        }
        style[key] = value;
        return true;
      }
    });
  }
  for (const [x, y] of [[270, 95], [470, 95], [470, 315], [150, 535], [150, 315]]) {
    painted.clear();
    h.touch("touchmove", picked, x, y);
    assert.equal(h.frames.size, 1, "the latest input shares the spring clock");
    h.window.advance();
    assert.ok(painted.size > 0);
    assert.equal(reads, 0);
  }
  assert.deepEqual(h.order().slice(0, 4), ["id-1", "id-2", "id-0", "id-3"]);
  assert.equal(h.cards[0].card.style.translate, "0px 220px");
  painted.clear();
  h.touch("touchend", picked, 150, 315);
  for (let i = 0; i < 80; i++) { painted.clear(); h.window.advance(); }
  assert.equal(h.frames.size, 0);
  assert.ok(h.list.children.every(card => !card.style.translate && !card.style.scale && !card.style.willChange));
});

test("a taller destination fits the preview, and a reversal clears temporary sizes", () => {
  const h = fixture(4, 0);
  h.cards[2].card.offsetHeight = h.cards[3].card.offsetHeight = 285;
  const picked = h.cards[0].titleButton;
  h.touch("touchstart", picked, 150, 95);
  h.window.fireTimer(420);
  h.touch("touchmove", picked, 150, 315);
  h.window.advance();
  assert.equal(h.cards[0].card.style.scale, "1 1.5");
  assert.equal(h.cards[0].card.style.translate, "0px 267.5px");
  h.touch("touchmove", picked, 150, 95);
  h.window.advance();
  assert.ok(h.list.children.every(card => !card.style.scale && !card.style.translate));
  h.touch("touchend", picked, 150, 95);
  assert.equal(h.saved.length, 0);
});

test("scrolling updates cached bounds and an interrupted frame never moves a card", () => {
  const h = fixture(6, 0, true);
  const target = h.cards[0].titleButton;
  h.touch("touchstart", target, 150, 95);
  h.window.fireTimer(420);
  h.touch("touchmove", target, 470, 95);
  h.window.advance();
  h.list.getBoundingClientRect = () => ({ left: 0, top: -220, bottom: 680, right: 700 });
  h.window.fire("scroll");
  h.window.advance();
  assert.deepEqual(h.order().slice(0, 4), ["id-1", "id-2", "id-3", "id-0"]);
  h.touch("touchmove", target, 470, 315);
  h.list.fire("touchcancel");
  h.window.advance(80);
  assert.equal(h.saved.length, 0);
  assert.deepEqual(h.order(), h.cards.map(({ card }) => card.dataset.companyId));
  assert.equal(h.frames.size, 0);
});

test("nearby cards keep their layers across repeated contacts and release them on cancellation", () => {
  const h = fixture(120, 0, true);
  h.window.innerHeight = 500;
  const target = h.cards[0].titleButton;
  const peer = h.cards[1].card;
  let promotions = 0;
  peer.style = new Proxy(peer.style, {
    set(style, key, value) {
      if (key === "willChange" && value === "transform") promotions++;
      style[key] = value;
      return true;
    }
  });
  h.touch("touchstart", target, 150, 95);
  h.window.fireTimer(420);
  assert.equal(peer.style.willChange, "transform", "the next card is ready before contact");
  assert.ok(h.list.children.filter(card => card.style.willChange).length < 12);
  for (let i = 0; i < 2; i++) {
    h.touch("touchmove", target, 284, 95);
    h.window.advance(8);
    assert.match(peer.style.transform, /scale\(0\./);
    h.touch("touchmove", target, 30, 95);
    h.window.advance(70);
    assert.equal(peer.style.transform, undefined, "fully released");
    assert.equal(peer.style.willChange, "transform");
  }
  assert.equal(promotions, 1, "re-contact should not cause another promotion");
  h.list.fire("touchcancel");
  h.window.advance(80);
  assert.ok(h.list.children.every(card => !card.style.willChange));
  assert.equal(h.frames.size, 0);
});

test("reduced motion does not promote any neighboring cards", () => {
  const h = fixture(20, 0, false);
  const target = h.cards[0].titleButton;
  h.touch("touchstart", target, 150, 95);
  h.window.fireTimer(420);
  h.touch("touchmove", target, 470, 95);
  h.window.advance();
  assert.ok(h.list.children.every(card => !card.style.willChange && !card.style.transform));
  h.touch("touchend", target, 470, 95);
  assert.equal(h.saved[0][1], "id-0");
});

test("long drags render only nearby slots and reuse bounds while scrolling", () => {
  const h = fixture(120, 0, true);
  let boundsReads = 0;
  h.window.innerHeight = 500;
  h.bar.getBoundingClientRect = () => ({ top: 460 });
  h.list.getBoundingClientRect = () => {
    boundsReads++;
    const top = 100 - h.window.scrollY;
    return { left: 0, right: 700, top, bottom: top + 13200 };
  };
  const picked = h.cards[0].titleButton;
  h.touch("touchstart", picked, 150, 95);
  h.window.fireTimer(420);
  h.touch("touchmove", picked, 470, 315);
  h.window.advance();
  h.window.scrollY += 11000;
  h.window.fire("scroll");
  h.window.advance();
  assert.equal(boundsReads, 1, "document scrolling needs no new grid measurement");
  assert.equal(h.cards[45].card.style.translate, undefined, "offscreen slots are not painted");
  assert.equal(h.cards[45].card.style.willChange, undefined);
  assert.equal(h.cards[5].card.style.willChange, undefined, "release layers left behind while scrolling");
  assert.equal(h.cards[104].card.style.willChange, "transform", "prepare newly visible neighbors");
  assert.ok(h.cards[100].card.style.translate, "newly visible slots show the insertion");
  h.touch("touchend", picked, 470, 315);
  h.window.advance(80);
  assert.equal(h.saved.length, 1);
  assert.equal(h.saved[0][103], "id-0");
  assert.ok(h.list.children.every(card => !card.style.translate && !card.style.scale && !card.style.willChange));
});

test("reversing a drag or cancelling a preview leaves no partial order", () => {
  for (const stop of ["back", "touchcancel", "blur", "resize", "escape"]) {
    const h = fixture(5, 0, true);
    const picked = h.cards[0], original = h.order();
    h.touch("touchstart", picked.titleButton, 150, 95);
    h.window.fireTimer(420);
    h.touch("touchmove", picked.titleButton, 150, 535);
    h.window.advance(2);
    h.touch("touchmove", picked.titleButton, 470, 95);
    h.window.advance();
    assert.deepEqual(h.order(), ["id-1", "id-0", "id-2", "id-3", "id-4"]);
    if (stop === "back") h.touch("touchend", picked.titleButton, 150, 95);
    if (stop === "touchcancel") h.list.fire("touchcancel");
    if (stop === "blur") h.window.fire("blur");
    if (stop === "resize") { h.window.innerWidth = 390; h.window.fire("resize"); }
    if (stop === "escape") h.document.fire("keydown", { key: "Escape", preventDefault() {} });
    h.window.advance(80);
    assert.deepEqual(h.order(), original, stop);
    assert.equal(h.saved.length, 0, stop);
    assert.equal(h.body.children.length, 0, stop);
    assert.ok(h.list.children.every(card => !card.style.transform && !card.style.order && !card.style.translate), stop);
  }
});

test("tapping nonadjacent cards swaps just that pair and undo restores their positions", () => {
  const h = fixture(5, 1);
  h.start.fire("click", { detail: 0 });
  const first = h.cards[1], second = h.cards[3];
  h.touch("touchstart", first.detailButton, 20, 20);
  h.touch("touchend", first.detailButton, 20, 20);
  assert.equal(first.card.attrs["aria-pressed"], "true");
  h.touch("touchstart", second.detailButton, 370, 20);
  h.touch("touchend", second.detailButton, 370, 20);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-3", "id-2", "id-1", "id-4"]);
  assert.deepEqual(h.saved[0], ["id-3", "id-2", "id-1", "id-4"]);
  h.undo.fire("click");
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-3", "id-4"]);
});

test("Space lifts a card for keyboard insertion, with preview, undo and Tab cancellation", () => {
  const h = fixture(5, 0, true);
  const original = h.order(), card = h.cards[0].card;
  const key = key => h.list.fire("keydown", { target: card, key, preventDefault() {} });
  h.start.fire("click", { detail: 0 });
  key(" ");
  key("ArrowRight");
  key("ArrowDown");
  const inserted = ["id-1", "id-2", "id-3", "id-0", "id-4"];
  assert.deepEqual(h.order(), inserted);
  assert.deepEqual(h.saved, []);
  assert.match(h.hint.textContent, /4番目/);
  key(" ");
  assert.deepEqual(h.saved, [inserted]);
  assert.deepEqual(h.order(), inserted);
  assert.equal(h.body.children.length, 0);
  h.undo.fire("click");
  assert.deepEqual(h.order(), original);
  key(" ");
  key("ArrowDown");
  key("Tab");
  h.window.advance(80);
  assert.deepEqual(h.order(), original);
  assert.equal(h.body.children.length, 0);
  assert.equal(h.saved.length, 2);
  assert.equal(h.frames.size, 0);
});

test("keyboard arrows swap with their grid partner, leaving intervening cards in place", () => {
  const h = fixture(5, 1);
  const picked = h.cards[1].card;
  h.start.fire("click", { detail: 0 });
  h.list.fire("keydown", { target: picked, key: "ArrowDown", preventDefault() {} });
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-3", "id-2", "id-1", "id-4"]);
  assert.deepEqual(h.saved[0], ["id-3", "id-2", "id-1", "id-4"]);
  assert.equal(picked.focused, true);
});

test("scrolling cancels the pending press, leaves the list usable, and taps on controls do not start rearranging", () => {
  const h = fixture();
  const card = h.cards[2];
  h.touch("touchstart", card.titleButton, 370, 250);
  h.touch("touchmove", card.titleButton, 370, 271);
  assert.equal(h.timers.size, 0);
  assert.equal(h.bar.hidden, true);
  assert.equal(h.body.children.length, 0);
  for (const target of [card.button, h.cards[0].button]) {
    h.touch("touchstart", target, 20, 20);
    assert.equal(h.timers.size, 0, "nested buttons including pin are excluded");
  }
});

test("pinned cards stay in the pinned section; undo restores the previous order and pinned moves are constrained", () => {
  const h = fixture(5, 2);
  const unpinned = h.cards[3];
  const [startX, startY] = center(unpinned), [targetX, targetY] = center(h.cards[4]);
  h.touch("touchstart", unpinned.titleButton, startX, startY);
  h.window.fireTimer(420);
  h.touch("touchmove", unpinned.titleButton, targetX, targetY);
  h.touch("touchend", unpinned.titleButton, targetX, targetY);
  assert.deepEqual(h.saved[0], ["id-2", "id-4", "id-3"]);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-4", "id-3"]);
  h.undo.fire("click");
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-3", "id-4"]);
  assert.deepEqual(h.saved[1], ["undo", "id-2", "id-4", "id-3"]);
});

test("dropping onto a pinned card cancels without saving", () => {
  const h = fixture(5, 2);
  const picked = h.cards[3];
  const [startX, startY] = center(picked), [targetX, targetY] = center(h.cards[0]);
  h.touch("touchstart", picked.titleButton, startX, startY);
  h.window.fireTimer(420);
  h.touch("touchmove", picked.titleButton, targetX, targetY);
  h.window.advance();
  assert.deepEqual(h.order(), ["id-0", "id-1", "id-2", "id-3", "id-4"]);
  h.touch("touchend", picked.titleButton, targetX, targetY);
  assert.deepEqual(h.saved, []);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-3", "id-4"]);
  assert.equal(picked.card.classList.contains("is-drop-space"), false);
});

test("dropping a long-pressed card in an empty grid cell cancels without saving", () => {
  const h = fixture(3, 1);
  const picked = h.cards[2];
  const [startX, startY] = center(picked);
  h.touch("touchstart", picked.titleButton, startX, startY);
  h.window.fireTimer(420);
  h.touch("touchmove", picked.titleButton, 470, 315);
  h.window.advance();
  assert.deepEqual(h.order(), ["id-0", "id-1", "id-2"]);
  h.touch("touchend", picked.titleButton, 470, 315);
  assert.deepEqual(h.saved, []);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2"]);
  assert.equal(picked.card.classList.contains("is-drop-space"), false);
  assert.equal(h.body.children.length, 0);
});

test("slotAt returns a card only when the pointer is inside its bounds", () => {
  const slots = [
    { x: 0, y: 0, w: 300, h: 180 }, { x: 320, y: 0, w: 300, h: 180 },
    { x: 0, y: 200, w: 300, h: 180 }
  ];
  assert.equal(slotAt(slots, 20, 20), 0);
  assert.equal(slotAt(slots, 335, 50), 1);
  assert.equal(slotAt(slots, 20, 260), 2);
  assert.equal(slotAt(slots, 310, 50), -1, "column gap is empty");
  assert.equal(slotAt(slots, 600, 260), -1, "incomplete last row stays empty");
  assert.equal(slotAt(slots, 700, 260), -1, "outside the cards is empty");
});

test("pointer cancellation and Escape remove ghost cards without saving a pending move", () => {
  const h = fixture();
  const card = h.cards[2];
  h.list.fire("pointerdown", { target: card.titleButton, pointerType: "mouse", pointerId: 7, isPrimary: true, button: 0, clientX: 370, clientY: 250 });
  assert.ok(h.timers.size);
  h.window.fire("pointercancel", { pointerId: 7 });
  assert.equal(h.timers.size, 0);
  h.list.fire("pointerdown", { target: card.titleButton, pointerType: "mouse", pointerId: 8, isPrimary: true, button: 0, clientX: 370, clientY: 250 });
  h.window.fireTimer(340);
  h.window.fire("pointermove", { pointerId: 8, clientX: 20, clientY: 30, cancelable: true, preventDefault() {} });
  h.document.fire("keydown", { key: "Escape", preventDefault() {} });
  assert.equal(h.body.children.length, 0);
  assert.deepEqual(h.saved, []);
  assert.equal(card.card.classList.contains("is-drop-space"), false);
});
