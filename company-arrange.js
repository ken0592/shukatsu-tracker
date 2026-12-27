(function (global) {
  "use strict";

  const cardSelector = ".company-group-card";
  const controls = "a, input, select, textarea, label, button:not([data-detail-id])";
  const nameOf = card => card.querySelector(".company-group-open strong").textContent;
  const pinned = card => card.classList.contains("is-pinned");
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const point = e => ({ x: e.clientX, y: e.clientY });

  function slotAt(slots, x, y) {
    return slots.findIndex(slot => x >= slot.x && x < slot.x + slot.w && y >= slot.y && y < slot.y + slot.h);
  }

  function inserted(items, from, to) {
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  }

  function insertCard(list, items, from, to) {
    const next = items[to + Number(from < to)] || null;
    list.insertBefore(items[from], next);
  }

  // Offsets are relative to the live CSS grid. A new insertion changes the
  // origin, not the current velocity, so reversing direction stays smooth.
  function springs(enabled) {
    const active = new Map();
    let frame = 0, last = 0;
    function clear(card) {
      if (active.delete(card)) card.style.removeProperty("transform");
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = last = 0;
      for (const card of active.keys()) clear(card);
    }
    function paint(card, s) {
      const stretch = clamp((Math.abs(s.x) - Math.abs(s.y)) / 16, -1, 1);
      const squeeze = stretch * (s.held ? -.085 : .082);
      const tilt = clamp(s.x * (s.held ? .32 : -.14), -2.4, 2.4);
      card.style.transform = "translate3d(" + s.x + "px," + s.y + "px,0) rotate(" + tilt
        + "deg) scale(" + (1 - squeeze) + "," + (1 + squeeze * .76) + ")";
    }
    function tick(now) {
      frame = 0;
      if (!enabled()) return stop();
      const elapsed = last ? clamp(now - last, 1, 40) : 16;
      last = now;
      const steps = Math.ceil(elapsed / 8), dt = elapsed / (steps * 1000);
      let moving = false;
      for (const [card, s] of active) {
        for (let i = 0; i < steps; i++) {
          s.vx += ((s.tx - s.x) * 540 - s.vx * 32) * dt;
          s.vy += ((s.ty - s.y) * 540 - s.vy * 32) * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
        }
        if (Math.abs(s.x - s.tx) + Math.abs(s.y - s.ty) < .1 && Math.abs(s.vx) + Math.abs(s.vy) < 2) {
          if (!s.tx && !s.ty) { clear(card); continue; }
          s.x = s.tx; s.y = s.ty; s.vx = s.vy = 0;
        } else moving = true;
        paint(card, s);
      }
      if (moving) frame = requestAnimationFrame(tick);
      else last = 0;
    }
    function state(card) {
      if (!active.has(card)) active.set(card, { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 });
      if (!frame) frame = requestAnimationFrame(tick);
      return active.get(card);
    }
    function shift(card, x, y, held = false) {
      if (!enabled() || (!x && !y)) return;
      const s = state(card);
      s.held = held;
      s.x = held ? clamp(s.x + x, -14, 14) : s.x + x;
      s.y = held ? clamp(s.y + y, -14, 14) : s.y + y;
      paint(card, s);
    }
    function push(card, x, y) {
      if (!enabled() || (!x && !y && !active.has(card))) return;
      const s = state(card);
      s.tx = x; s.ty = y;
    }
    return { shift, push, clear, stop };
  }

  function mount({ list, start, bar, save, onEnd }) {
    const undo = bar.querySelector("[data-undo-order]");
    const done = bar.querySelector("[data-finish-order]");
    const heading = bar.querySelector("strong");
    const hint = bar.querySelector("span");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const history = [];
    const cards = () => [...list.querySelectorAll(cardSelector)];
    const canAnimate = () => !reduced.matches && document.documentElement.dataset.motion !== "off";
    const motion = springs(canAnimate);
    let editing = false, selected = null, press = null;

    function message(title = "カードの配置変更", note = "ドラッグで挿入、2枚タップで交換") {
      heading.textContent = title;
      hint.textContent = note;
      undo.disabled = !history.length;
    }

    function select(card) {
      selected?.classList.remove("is-picked");
      selected?.setAttribute("aria-pressed", "false");
      selected = card;
      if (!selected) return;
      selected.classList.add("is-picked");
      selected.setAttribute("aria-pressed", "true");
      message(nameOf(card), pinned(card) ? "固定中の相手をタップ" : "交換相手をタップ");
    }

    function begin() {
      if (editing) return;
      editing = true;
      list.classList.add("is-arranging");
      start.setAttribute("aria-pressed", "true");
      bar.hidden = false;
      message();
      for (const card of cards()) {
        card.tabIndex = 0;
        card.setAttribute("role", "button");
        card.setAttribute("aria-label", nameOf(card) + (pinned(card) ? "（固定）" : "") + "。ドラッグかスペースキーで挿入、矢印キーで交換");
        card.setAttribute("aria-pressed", "false");
        for (const child of card.children) child.inert = true;
      }
    }

    function end() {
      cancel();
      if (!editing) return;
      editing = false;
      history.length = 0;
      select(null);
      bar.hidden = true;
      start.setAttribute("aria-pressed", "false");
      list.classList.remove("is-arranging");
      motion.stop();
      for (const card of cards()) {
        for (const key of ["tabindex", "role", "aria-label", "aria-pressed"]) card.removeAttribute(key);
        for (const child of card.children) child.inert = false;
      }
      if (onEnd) queueMicrotask(onEnd);
    }

    // Layout coordinates exclude the elastic offsets and the ghost.
    function layout(items) {
      return items.map(card => ({ x: card.offsetLeft, y: card.offsetTop, w: card.offsetWidth, h: card.offsetHeight }));
    }

    function slide(items, update) {
      const animate = canAnimate();
      const before = animate && layout(items);
      update();
      if (!animate) return;
      const after = layout(items);
      items.forEach((card, i) => {
        const x = before[i].x - after[i].x, y = before[i].y - after[i].y;
        if (card === press?.card) return;
        // At a row wrap, tuck in from the edge instead of flying across the row.
        const wrap = y && Math.abs(x) > after[i].w * 1.5;
        motion.shift(card, wrap ? -Math.sign(x) * after[i].w * .25 : x, wrap ? y * .3 : y);
      });
    }

    function swapSlots(items, from, to) {
      const first = Math.min(from, to), last = Math.max(from, to);
      slide(items, () => {
        list.insertBefore(items[last], items[first]);
        if (last > first + 1) list.insertBefore(items[first], items[last + 1] || null);
      });
    }

    function place(card, index, input = "tap") {
      const items = cards();
      const previous = items.indexOf(card);
      const partner = items[index];
      if (previous < 0 || !partner || partner === card) return;
      if (pinned(partner) !== pinned(card)) {
        message("固定状態が違います", "同じ固定状態の2枚を選択");
        return;
      }
      const insert = input === "drag";
      const next = insert ? inserted(items, previous, index) : items.slice();
      if (!insert) [next[previous], next[index]] = [partner, card];
      const peers = next.filter(item => pinned(item) === pinned(card));
      const restore = save(peers.map(item => item.dataset.companyId));
      if (!restore) return;
      history.push({ previous, index, restore, insert });
      select(null);
      if (insert) {
        insertCard(list, items, previous, index);
        message(nameOf(card), (previous + 1) + "番目から" + (index + 1) + "番目に移動しました");
        return true;
      }
      swapSlots(items, previous, index);
      if (input === "keyboard") card.focus({ preventScroll: true });
      card.scrollIntoView({ block: "nearest" });
      message("2枚を入れ替えました", `${previous + 1}番目 ↔ ${index + 1}番目`);
    }

    function pickOrPlace(card) {
      if (selected && selected !== card) place(selected, cards().indexOf(card));
      else if (selected) { select(null); message(); }
      else {
        select(card);
        card.scrollIntoView({ block: "nearest" });
      }
    }

    function lift() {
      const p = press;
      if (!p || !list.contains(p.card)) return cancel();
      window.clearTimeout(p.timer);
      motion.clear(p.card);
      const rect = p.card.getBoundingClientRect();
      p.items = cards();
      p.from = p.items.indexOf(p.card);
      p.index = p.from;
      p.order = p.items;
      p.size = { w: rect.width, h: rect.height };
      p.dx = p.origin.x - rect.left;
      p.dy = p.origin.y - rect.top;
      // Attach to the viewport, outside panels with backdrop filters. The
      // real card stays put in the DOM so iOS keeps dispatching touch events.
      p.ghost = document.createElement("div");
      p.ghost.className = `${list.className} arrange-ghost`;
      p.ghost.classList.remove("is-arranging");
      p.ghost.inert = true;
      p.ghost.setAttribute("aria-hidden", "true");
      p.ghost.style.width = `${rect.width}px`;
      p.ghost.style.height = `${rect.height}px`;
      const copy = p.card.cloneNode(true);
      p.copy = copy;
      copy.classList.remove("is-picked");
      p.ghost.append(copy);
      document.body.append(p.ghost);
      begin();
      select(null);
      p.card.classList.add("is-drop-space");
      p.slots = layout(p.order);
      document.body.classList.add("arrange-dragging");
      if (!p.touch && !p.keyboard) {
        try { list.setPointerCapture(p.id); } catch { /* Window listeners also track the drag. */ }
      }
      message(nameOf(p.card), p.keyboard ? "矢印で移動、スペースで確定"
        : pinned(p.card) ? "固定したカードの間で移動" : "入れたい位置までドラッグ");
      preview();
    }

    function previewOrder(p, index) {
      p.index = index;
      const next = index < 0 ? p.from : index;
      if (p.order[next] === p.card) return;
      p.order = inserted(p.items, p.from, next);
      // CSS order keeps the original touch target attached on iOS. The grid
      // can resize rows for taller cards without changing the saved order.
      slide(p.items, () => {
        p.order.forEach((card, i) => { card.style.order = String(i); });
      });
      p.slots = layout(p.order);
    }

    function pressure(p, x, y) {
      if (!canAnimate()) return;
      const cx = x - p.dx + p.size.w / 2, cy = y - p.dy + p.size.h / 2;
      p.order.forEach((card, i) => {
        if (card === p.card || pinned(card) !== pinned(p.card)) return;
        const box = p.slots[i];
        const dx = (box.x + box.w / 2 - cx) / ((box.w + p.size.w) / 2);
        const dy = (box.y + box.h / 2 - cy) / ((box.h + p.size.h) / 2);
        const distance = Math.hypot(dx, dy);
        const force = p.index < 0 ? 0 : clamp((1.24 - distance) * 1.5, 0, 1) / Math.max(.25, distance);
        motion.push(card, dx * force * Math.min(16, box.w * .085), dy * force * Math.min(14, box.h * .09));
      });
    }

    function preview() {
      const p = press;
      if (!p?.ghost) return;
      if (p.keyboard) {
        const slot = p.card.getBoundingClientRect();
        p.pos = { x: slot.left + p.dx, y: slot.top + p.dy };
      }
      const { x, y } = p.pos;
      p.ghost.style.transform = `translate3d(${x - p.dx}px, ${y - p.dy}px, 0)`;
      const last = p.last || p.origin;
      motion.shift(p.copy, (last.x - x) * .42, (last.y - y) * .42, true);
      p.last = p.pos;
      if (!p.moved) return;
      const rect = list.getBoundingClientRect();
      const localX = x - rect.left, localY = y - rect.top;
      const inside = x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
      // A taller card can move a row boundary under a stationary finger.
      // Require fresh pointer or scroll travel before changing slots again.
      if (!p.keyboard && (!inside || !p.switched || Math.hypot(localX - p.switched.x, localY - p.switched.y) >= 8)) {
        let index = inside ? slotAt(p.slots, localX, localY) : -1;
        if (index < 0 && inside) {
          // Bridge narrow grid gutters without accepting an empty last cell.
          index = p.slots.findIndex(s => localX >= s.x - 7 && localX < s.x + s.w + 7
            && localY >= s.y - 7 && localY < s.y + s.h + 7);
        }
        const blocked = index >= 0 && pinned(p.order[index]) !== pinned(p.card);
        if (blocked) index = -1;
        if (p.index !== index) {
          p.switched = index < 0 ? null : { x: localX, y: localY };
          previewOrder(p, index);
          if (index < 0) message(blocked ? "固定状態が違います" : "移動範囲の外です", "ここで離すと元に戻ります");
          else message(nameOf(p.card), index === p.from ? "元の位置です" : "離すと" + (index + 1) + "番目に入ります");
        }
      }
      pressure(p, localX, localY);
    }

    function scrollEdge() {
      const p = press;
      if (!p?.ghost) return;
      p.frame = 0;
      const y = p.pos.y;
      const top = Math.max(0, document.querySelector(".app-header").getBoundingClientRect().bottom);
      const bottom = bar.getBoundingClientRect().top;
      const edge = Math.min(80, (bottom - top) / 4);
      if (edge <= 0) return;
      const step = clamp((y - bottom + edge) / edge, 0, 1) - clamp((top + edge - y) / edge, 0, 1);
      const bounds = list.getBoundingClientRect();
      if (!step || (step < 0 && bounds.top >= top) || (step > 0 && bounds.bottom <= bottom)) return;
      const last = window.scrollY;
      window.scrollBy(0, Math.sign(step) * Math.ceil(14 * step * step));
      if (last === window.scrollY) return;
      preview();
      p.frame = requestAnimationFrame(scrollEdge);
    }

    function down(event, id, pos, touch) {
      if (press) return cancel();
      const card = event.target.closest(cardSelector);
      if (!card || start.hidden || (!editing && event.target.closest(controls))) return;
      press = { id, card, pos, origin: pos, touch, moved: false };
      if (!editing) press.timer = window.setTimeout(lift, touch ? 420 : 340);
    }

    function move(event, pos) {
      const p = press;
      const distance = Math.hypot(pos.x - p.origin.x, pos.y - p.origin.y);
      if (!editing && distance > 9) {
        if (p.touch) return cancel();
        lift();
      }
      p.pos = pos;
      if (!editing) return;
      if (event.cancelable) event.preventDefault();
      if (!p.moved && distance < 5) return;
      if (!p.ghost) lift();
      if (!p.ghost) return;
      p.moved = true;
      preview();
      if (!p.frame) p.frame = requestAnimationFrame(scrollEdge);
    }

    function cancel(committed = false) {
      const p = press;
      if (!p) return;
      window.clearTimeout(p.timer);
      if (!p.ghost) { press = null; return; }
      cancelAnimationFrame(p.frame);
      motion.clear(p.copy);
      p.ghost.remove();
      const reset = () => {
        p.items.forEach(card => {
          card.style.removeProperty("order");
          motion.push(card, 0, 0);
        });
        p.card.classList.remove("is-drop-space");
      };
      if (committed) reset();
      else slide(p.items, reset);
      press = null;
      document.body.classList.remove("arrange-dragging");
      if (!p.keyboard && !p.touch && list.hasPointerCapture?.(p.id)) list.releasePointerCapture(p.id);
      if (committed && canAnimate()) {
        const target = p.card.getBoundingClientRect();
        motion.shift(p.card, p.pos.x - p.dx - target.left, p.pos.y - p.dy - target.top);
        p.card.animate?.([{ scale: "1.045" }, { scale: ".954 1.036", offset: .38 },
          { scale: "1.015 .985", offset: .68 }, { scale: "1" }], { duration: 330, easing: "ease-out" });
      }
      if (!committed) message();
    }

    function release(event, pos) {
      const p = press;
      if (p.ghost && !p.keyboard && (p.moved || Math.hypot(pos.x - p.origin.x, pos.y - p.origin.y) >= 5)) move(event, pos);
      if (!editing) return cancel();
      if (event.cancelable) event.preventDefault();
      if (p.moved || p.keyboard) {
        const saved = p.index >= 0 && p.index !== p.from && place(p.card, p.index, "drag");
        cancel(Boolean(saved));
        if (p.keyboard) p.card.focus({ preventScroll: true });
        if (!saved) message("移動を取り消しました", "ドラッグで挿入、2枚タップで交換");
      } else {
        cancel();
        pickOrPlace(p.card);
      }
    }

    // Pointer events for mouse and pen. A pending touch must remain scrollable
    // until the hold fires, so use cancelable touchmove for that gesture.
    list.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch" || event.button !== 0 || !event.isPrimary) return;
      down(event, event.pointerId, point(event), false);
    });
    window.addEventListener("pointermove", event => {
      if (press && !press.touch && press.id === event.pointerId) move(event, point(event));
    });
    window.addEventListener("pointerup", event => {
      if (press && !press.touch && press.id === event.pointerId) release(event, point(event));
    });
    function stopPointer(event) {
      if (press && !press.touch && press.id === event.pointerId) cancel();
    }
    window.addEventListener("pointercancel", stopPointer);
    list.addEventListener("lostpointercapture", event => {
      if (event.target === list) stopPointer(event);
    });
    list.addEventListener("touchstart", event => {
      if (event.touches.length !== 1) return cancel();
      const t = event.touches[0];
      down(event, t.identifier, point(t), true);
    }, { passive: true });
    function trackTouch(action) {
      return event => {
        if (!press?.touch) return;
        const touch = Array.from(event.changedTouches).find(t => t.identifier === press.id);
        if (touch) action(event, point(touch));
      };
    }
    list.addEventListener("touchmove", trackTouch(move), { passive: false });
    list.addEventListener("touchend", trackTouch(release), { passive: false });
    list.addEventListener("touchcancel", () => cancel());
    window.addEventListener("scroll", () => { if (press?.ghost) preview(); }, { passive: true });
    for (const type of ["contextmenu", "dragstart"]) {
      list.addEventListener(type, event => {
        if (event.target.closest(cardSelector) && (editing || !event.target.closest(controls))) event.preventDefault();
      });
    }
    list.addEventListener("click", event => {
      if (!editing) return;
      event.preventDefault();
      event.stopPropagation();
      const card = event.target.closest(cardSelector);
      if (card && !event.detail) pickOrPlace(card);
    }, true);

    start.addEventListener("click", event => {
      if (editing) return end();
      begin();
      const first = cards()[0];
      if (first && list.getBoundingClientRect().top + Math.min(360, first.offsetHeight * 2) > bar.getBoundingClientRect().top) {
        first.scrollIntoView({ block: "start" });
      }
      if (!event.detail) first?.focus({ preventScroll: true });
    });
    done.addEventListener("click", () => {
      end();
      start.focus({ preventScroll: true });
    });
    undo.addEventListener("click", () => {
      if (press || !history.length) return;
      const { previous, index, restore, insert } = history.pop();
      if (!restore()) return end();
      const items = cards();
      select(null);
      if (insert) slide(items, () => insertCard(list, items, index, previous));
      else swapSlots(items, index, previous);
      items[index].scrollIntoView({ block: "nearest" });
      message(nameOf(items[index]), insert ? "移動を元に戻しました" : "交換を元に戻しました");
    });
    list.addEventListener("keydown", event => {
      if (!editing || (press && !press.keyboard)) return;
      const card = event.target.closest(cardSelector);
      if (!card) return;
      if (press && event.key === "Tab") { cancel(); return; }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (event.repeat) return;
        if (press) return release(event, press.pos);
        if (event.key === "Enter") return pickOrPlace(card);
        const rect = card.getBoundingClientRect();
        const pos = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        press = { keyboard: true, card, pos, origin: pos, moved: false };
        lift();
        return;
      }
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      const items = cards();
      const columns = items.filter(item => item.offsetTop === items[0].offsetTop).length;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
      const index = (press ? press.index : items.indexOf(card)) + step;
      if (!press) return place(card, index, "keyboard");
      if (!items[index] || pinned(items[index]) !== pinned(card)) return;
      press.moved = true;
      previewOrder(press, index);
      card.scrollIntoView({ block: "nearest" });
      preview();
      message(nameOf(card), (index + 1) + "番目・スペースで確定");
    });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || (!editing && !press)) return;
      event.preventDefault();
      end();
      start.focus({ preventScroll: true });
    });
    document.addEventListener("pointerdown", event => {
      if (press?.keyboard) cancel();
      if (press?.touch && !event.isPrimary) return cancel();
      if (editing && !press && !list.contains(event.target) && !bar.contains(event.target) && !start.contains(event.target)) end();
    }, true);
    window.addEventListener("blur", end);
    let width = window.innerWidth;
    window.addEventListener("resize", () => {
      // Mobile browsers also resize when the address bar scrolls out of view.
      if (width !== window.innerWidth) cancel();
      width = window.innerWidth;
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) end(); });
    return { end, start, get busy() { return editing || Boolean(press); } };
  }

  const api = { mount, slotAt };
  global.SHUKATSU_ARRANGE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
