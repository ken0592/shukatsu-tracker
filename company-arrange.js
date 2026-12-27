(function (global) {
  "use strict";

  const cardSelector = ".company-group-card";
  const controls = "a, input, select, textarea, label, button:not([data-detail-id])";
  const nameOf = card => card.querySelector(".company-group-open strong").textContent;
  const pinned = card => card.classList.contains("is-pinned");
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const point = e => ({ x: e.clientX, y: e.clientY });

  function slotAt(slots, x, y, gap = 0) {
    // Grid cells in each row stretch to the same height. Skip whole rows
    // above the pointer, including when scrolling a long board.
    let lo = 0, hi = slots.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (slots[mid].y + slots[mid].h + gap <= y) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < slots.length && slots[i].y - gap <= y; i++) {
      const slot = slots[i];
      if (x >= slot.x - gap && x < slot.x + slot.w + gap) return i;
    }
    return -1;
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
    // The shape springs rebound independently of position. A push on the
    // side flattens that axis, while a corner push also shears the card.
    function paint(card, s) {
      const q = clamp(s.squash, -1, 1), shear = clamp(s.shear, -1, 1) * -9;
      const sx = 1 - q * (q > 0 ? .235 : .135);
      const sy = 1 + q * (q < 0 ? .235 : .135);
      const tilt = clamp(s.x * (s.held ? .33 : -.17), -3.5, 3.5);
      const bendX = clamp(-s.y * .65, -12, 12), bendY = clamp(s.x * .65, -12, 12);
      card.style.transform = "translate3d(" + s.x + "px," + s.y + "px,0) rotate(" + tilt
        + "deg) scale(" + sx + "," + sy + ") perspective(750px) rotateX(" + bendX
        + "deg) rotateY(" + bendY + "deg) skew(" + shear + "deg," + shear + "deg)";
    }
    function tick(now) {
      frame = 0;
      if (!enabled()) return stop();
      const elapsed = last ? clamp(now - last, 1, 40) : 16;
      last = now;
      const steps = Math.ceil(elapsed / 8), dt = elapsed / (steps * 1000);
      let moving = false;
      for (const [card, s] of active) {
        if (s.resting) continue;
        for (let i = 0; i < steps; i++) {
          s.vx += ((s.tx - s.x) * 620 - s.vx * 32) * dt;
          s.vy += ((s.ty - s.y) * 620 - s.vy * 32) * dt;
          s.vq += ((s.tq - s.squash) * 580 - s.vq * 19) * dt;
          s.vs += ((s.ts - s.shear) * 580 - s.vs * 19) * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.squash += s.vq * dt;
          s.shear += s.vs * dt;
        }
        if (Math.abs(s.x - s.tx) + Math.abs(s.y - s.ty) < .1 && Math.abs(s.vx) + Math.abs(s.vy) < 2
          && Math.abs(s.squash - s.tq) + Math.abs(s.shear - s.ts) < .004 && Math.abs(s.vq) + Math.abs(s.vs) < .08) {
          if (!s.tx && !s.ty && !s.tq && !s.ts) { clear(card); continue; }
          s.x = s.tx; s.y = s.ty; s.squash = s.tq; s.shear = s.ts;
          s.vx = s.vy = s.vq = s.vs = 0;
          s.resting = true;
        } else moving = true;
        paint(card, s);
      }
      if (moving) frame = requestAnimationFrame(tick);
      else last = 0;
    }
    function wake(card) {
      if (!active.has(card)) active.set(card, {
        x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, squash: 0, shear: 0, vq: 0, vs: 0, tq: 0, ts: 0
      });
      const s = active.get(card);
      s.resting = false;
      if (!frame) frame = requestAnimationFrame(tick);
      return s;
    }
    function shift(card, x, y, held = false) {
      if ((!x && !y) || !enabled()) return;
      const s = wake(card);
      s.held = held;
      s.x = held ? clamp(s.x + x, -10, 10) : s.x + x;
      s.y = held ? clamp(s.y + y, -10, 10) : s.y + y;
      // A fast swipe can cross a whole cell in one frame. Give the displaced
      // card a squeeze even if there wasn't a slow approach beforehand.
      const length = Math.hypot(x, y);
      const impact = held ? -.65 * Math.min(1, length / 12) : .92 * Math.min(1, length / 75);
      s.squash = clamp(s.squash + impact * (x * x - y * y) / (length * length), -1, 1);
      s.shear = clamp(s.shear + impact * 2 * x * y / (length * length), -1, 1);
      paint(card, s);
    }
    function push(card, x, y, squash = 0, shear = 0) {
      const prev = active.get(card);
      if (!prev && !x && !y && !squash && !shear) return;
      if (prev && prev.tx === x && prev.ty === y && prev.tq === squash && prev.ts === shear) return;
      const s = wake(card);
      s.tx = x; s.ty = y; s.tq = squash; s.ts = shear;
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

    function displace(card, before, after) {
      const x = before.x - after.x, y = before.y - after.y;
      // Wrap in from the edge instead of flying across the row.
      const wrap = y && Math.abs(x) > after.w * 1.5;
      motion.shift(card, wrap ? -Math.sign(x) * after.w * .25 : x, wrap ? y * .3 : y);
    }

    function slide(items, update) {
      const animate = canAnimate();
      const before = animate && layout(items);
      update();
      if (!animate) return;
      const after = layout(items);
      items.forEach((card, i) => {
        if (card !== press?.card) displace(card, before[i], after[i]);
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
      p.order = p.items.slice();
      p.nearby = new Set();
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
      document.body.classList.add("arrange-dragging");
      if (!p.touch && !p.keyboard) {
        try { list.setPointerCapture(p.id); } catch { /* Window listeners also track the drag. */ }
      }
      message(nameOf(p.card), p.keyboard ? "矢印で移動、スペースで確定"
        : pinned(p.card) ? "固定したカードの間で移動" : "入れたい位置までドラッグ");
      p.slots = layout(p.order);
      p.columns = p.slots.findIndex(slot => slot.y !== p.slots[0].y);
      if (p.columns < 0) p.columns = p.slots.length;
      p.bounds = list.getBoundingClientRect();
      p.top = Math.max(0, document.querySelector(".app-header").getBoundingClientRect().bottom);
      p.bottom = bar.getBoundingClientRect().top;
      preview();
    }

    // Only crossing a row can change its height. Read one stretched cell per
    // affected row and reuse the column geometry and all unaffected rows.
    function refreshRows(p, first, last) {
      const columns = p.columns;
      const start = first - first % columns;
      if (last < start + columns) return;
      const slots = p.slots.slice();
      for (let i = start; i < slots.length; i += columns) {
        const y = p.order[i].offsetTop, h = p.order[i].offsetHeight;
        if (y === slots[i].y && h === slots[i].h) {
          if (i > last) break;
          continue;
        }
        for (let j = i; j < Math.min(i + columns, slots.length); j++) {
          slots[j] = { ...slots[j], y, h };
        }
      }
      p.slots = slots;
      p.bounds = list.getBoundingClientRect();
    }

    function previewOrder(p, index) {
      const previous = p.index < 0 ? p.from : p.index;
      p.index = index;
      const next = index < 0 ? p.from : index;
      if (previous === next) return;
      const first = Math.min(previous, next), last = Math.max(previous, next);
      const before = p.slots;
      p.order.splice(previous, 1);
      p.order.splice(next, 0, p.card);
      // Keep the iOS touch target attached. Leave a gap between ranks so
      // only the placeholder's CSS order changes on subsequent moves.
      if (!p.ranked) {
        p.items.forEach((card, i) => { if (card !== p.card) card.style.order = String(i * 2); });
        p.ranked = true;
      }
      p.card.style.order = String(next * 2 + Math.sign(next - p.from));
      refreshRows(p, first, last);
      if (!canAnimate()) return;
      const step = Math.sign(next - previous);
      const start = before === p.slots ? first : first - first % p.columns;
      const end = before === p.slots ? last : p.order.length - 1;
      for (let i = start; i <= end; i++) {
        if (i === next) continue;
        const old = before[i >= first && i <= last ? i + step : i], box = p.slots[i];
        if (box.y + box.h + p.bounds.top < p.top || box.y + p.bounds.top > p.bottom) continue;
        displace(p.order[i], old, box);
      }
    }

    function pressure(p, x, y) {
      if (!canAnimate()) return;
      const cx = x - p.dx + p.size.w / 2, cy = y - p.dy + p.size.h / 2;
      const nearby = new Set();
      // Bound the contact search to the immediate neighborhood, even for a
      // board with hundreds of companies. Release previous contacts once.
      if (p.index >= 0) {
        const column = p.index % p.columns;
        const start = Math.max(0, p.index - column - 2 * p.columns);
        const end = Math.min(p.order.length, p.index - column + 3 * p.columns);
        for (let row = start; row < end; row += p.columns) {
          const limit = Math.min(end, row + Math.min(p.columns, column + 3));
          for (let i = row + Math.max(0, column - 2); i < limit; i++) {
            const card = p.order[i];
            if (card === p.card || pinned(card) !== pinned(p.card)) continue;
            const box = p.slots[i];
            const dx = (box.x + box.w / 2 - cx) / ((box.w + p.size.w) / 2);
            const dy = (box.y + box.h / 2 - cy) / ((box.h + p.size.h) / 2);
            const distance = Math.hypot(dx, dy);
            if (distance >= 1.13 || !distance) continue;
            const force = Math.min(1, (1.13 - distance) * 1.9);
            const nx = dx / distance, ny = dy / distance;
            motion.push(card, nx * force * Math.min(26, box.w * .13), ny * force * Math.min(23, box.h * .14),
              (nx * nx - ny * ny) * force, 2 * nx * ny * force);
            nearby.add(card);
          }
        }
      }
      for (const card of p.nearby) if (!nearby.has(card)) motion.push(card, 0, 0);
      p.nearby = nearby;
    }

    function preview() {
      const p = press;
      if (!p?.ghost) return;
      if (p.keyboard) {
        const slot = p.card.getBoundingClientRect();
        p.pos = { x: slot.left + p.dx, y: slot.top + p.dy };
      }
      const { x, y } = p.pos;
      if (!p.last || x !== p.last.x || y !== p.last.y) {
        p.ghost.style.transform = `translate3d(${x - p.dx}px, ${y - p.dy}px, 0)`;
        const last = p.last || p.origin;
        motion.shift(p.copy, (last.x - x) * .35, (last.y - y) * .35, true);
        p.last = p.pos;
      }
      if (!p.moved) return;
      const rect = p.bounds;
      const localX = x - rect.left, localY = y - rect.top;
      const inside = x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
      // A taller card can move a row boundary under a stationary finger.
      // Require fresh pointer or scroll travel before changing slots again.
      if (!p.keyboard && (!inside || !p.switched || Math.hypot(localX - p.switched.x, localY - p.switched.y) >= 8)) {
        let index = inside ? slotAt(p.slots, localX, localY) : -1;
        if (index < 0 && inside) {
          // Bridge narrow grid gutters without accepting an empty last cell.
          index = slotAt(p.slots, localX, localY, 7);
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

    function scrollEdge(p) {
      const y = p.pos.y;
      const { top, bottom, bounds } = p;
      const edge = Math.min(80, (bottom - top) / 4);
      if (edge <= 0) return;
      const step = clamp((y - bottom + edge) / edge, 0, 1) - clamp((top + edge - y) / edge, 0, 1);
      if (!step || (step < 0 && bounds.top >= top) || (step > 0 && bounds.bottom <= bottom)) return;
      const last = window.scrollY;
      window.scrollBy(0, Math.sign(step) * Math.ceil(14 * step * step));
      if (last !== window.scrollY) p.scrolled = true;
    }

    function drawDrag() {
      const p = press;
      if (!p?.ghost) return;
      p.frame = 0;
      if (!p.keyboard && p.moved) scrollEdge(p);
      if (p.scrolled) {
        p.scrolled = false;
        p.bounds = list.getBoundingClientRect();
        p.top = Math.max(0, document.querySelector(".app-header").getBoundingClientRect().bottom);
        p.bottom = bar.getBoundingClientRect().top;
      }
      preview();
    }

    function queueDrag(p) {
      if (!p.frame) p.frame = requestAnimationFrame(drawDrag);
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
      queueDrag(p);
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
        if (p.ranked) for (const card of p.items) card.style.removeProperty("order");
        for (const card of p.nearby) motion.push(card, 0, 0);
        p.card.classList.remove("is-drop-space");
      };
      if (committed || !p.ranked || p.index < 0 || p.index === p.from) reset();
      else slide(p.items, reset);
      press = null;
      document.body.classList.remove("arrange-dragging");
      if (!p.keyboard && !p.touch && list.hasPointerCapture?.(p.id)) list.releasePointerCapture(p.id);
      if (committed && canAnimate()) {
        const target = p.card.getBoundingClientRect();
        motion.shift(p.card, p.pos.x - p.dx - target.left, p.pos.y - p.dy - target.top);
        p.card.animate?.([{ scale: "1.045" }, { scale: "1.08 .9", offset: .28 },
          { scale: ".96 1.045", offset: .55 }, { scale: "1.015 .985", offset: .78 },
          { scale: "1" }], { duration: 360, easing: "ease-out" });
      }
      if (!committed) message();
    }

    function release(event, pos) {
      const p = press;
      if (p.ghost && !p.keyboard && (p.moved || Math.hypot(pos.x - p.origin.x, pos.y - p.origin.y) >= 5)) {
        // Release can beat the queued frame. Use the final contact, including
        // any scroll, without taking an extra automatic scroll step.
        p.pos = pos;
        p.moved = true;
        if (p.scrolled) p.bounds = list.getBoundingClientRect();
        preview();
      }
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
    function viewChanged() {
      if (!press?.ghost) return;
      press.scrolled = true;
      queueDrag(press);
    }
    window.addEventListener("scroll", viewChanged, { passive: true });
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
      else viewChanged();
      width = window.innerWidth;
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) end(); });
    return { end, start, get busy() { return editing || Boolean(press); } };
  }

  const api = { mount, slotAt };
  global.SHUKATSU_ARRANGE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
