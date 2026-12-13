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

function fixture(count = 4, pinnedCount = 1) {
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
    matchMedia: () => ({ matches: true }),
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
    card.style = { order: "", removeProperty(key) { delete this[key]; } };
    card.cloneNode = () => {
      const copy = makeTarget();
      copy.classList.add("company-group-card");
      copy.classList.remove = card.classList.remove.bind(copy.classList);
      return copy;
    };
    card.dataset = { companyId: `id-${index}` };
    card.offsetLeft = index % 2 * 320;
    card.offsetTop = Math.floor(index / 2) * 220;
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
  return { window, document, body, list, cards, start, bar, undo, done, heading, hint, saved, timers, api, touch };
}

test("long pressing and dragging swaps two nonadjacent unpinned cards without moving those between them", () => {
  const h = fixture(5, 1);
  const picked = h.cards[4], target = h.cards[1];
  const [startX, startY] = center(picked), [targetX, targetY] = center(target);
  h.touch("touchstart", picked.titleButton, startX, startY);
  h.window.fireTimer(420);
  assert.equal(h.bar.hidden, false);
  assert.ok(picked.card.classList.contains("is-vacant"));
  assert.ok(h.body.children.some(node => node.className.includes("arrange-ghost")));
  h.touch("touchmove", picked.titleButton, ...center(h.cards[2]));
  assert.ok(h.cards[2].card.classList.contains("is-swap-target"));
  h.touch("touchmove", picked.titleButton, targetX, targetY);
  assert.equal(h.cards[2].card.classList.contains("is-swap-target"), false);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-3", "id-4"], "preview does not move any cards");
  assert.ok(target.card.classList.contains("is-swap-target"));
  h.touch("touchend", picked.titleButton, targetX, targetY);
  assert.deepEqual(h.saved[0], ["id-4", "id-2", "id-3", "id-1"]);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-4", "id-2", "id-3", "id-1"]);
  assert.equal(picked.card.classList.contains("is-vacant"), false);
  assert.equal(target.card.classList.contains("is-swap-target"), false);
  assert.equal(h.body.children.length, 0);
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
  assert.equal(h.cards[0].card.classList.contains("is-swap-target"), false);
  h.touch("touchend", picked.titleButton, targetX, targetY);
  assert.deepEqual(h.saved, []);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2", "id-3", "id-4"]);
  assert.equal(picked.card.classList.contains("is-vacant"), false);
});

test("dropping a long-pressed card in an empty grid cell cancels without saving", () => {
  const h = fixture(3, 1);
  const picked = h.cards[2];
  const [startX, startY] = center(picked);
  h.touch("touchstart", picked.titleButton, startX, startY);
  h.window.fireTimer(420);
  h.touch("touchmove", picked.titleButton, 470, 315);
  assert.equal(picked.card.classList.contains("is-swap-target"), false);
  h.touch("touchend", picked.titleButton, 470, 315);
  assert.deepEqual(h.saved, []);
  assert.deepEqual(h.list.children.map(card => card.dataset.companyId), ["id-0", "id-1", "id-2"]);
  assert.equal(picked.card.classList.contains("is-vacant"), false);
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
  assert.equal(card.card.classList.contains("is-vacant"), false);
});
