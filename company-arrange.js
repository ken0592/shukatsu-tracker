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

  function insertCard(list, items, from, to) {
    const next = items[to + Number(from < to)] || null;
    list.insertBefore(items[from], next);
  }

  // Run input and springs on the same clock. Read the latest contact first,
  // then paint each moving card once, including when the direction reverses.
  function springs(enabled) {
    const active = new Map();
    let prepared = new Set();
    let frame = 0, last = 0, pending = null, drawing = false;
    function schedule(draw) {
      if (draw) pending = draw;
      if (!frame && !drawing) frame = requestAnimationFrame(tick);
    }
    // Keep a stable set of composited cards around the viewport. Promoting
    // each neighbor on first contact makes a fast sweep stutter at each edge.
    function prepareLayers(cards = []) {
      const next = new Set(cards);
      for (const card of next) {
        if (!prepared.has(card) && !active.has(card)) card.style.willChange = "transform";
      }
      for (const card of prepared) {
        if (!next.has(card) && !active.has(card)) card.style.removeProperty("will-change");
      }
      prepared = next;
    }
    function clear(card) {
      if (!active.delete(card)) return;
      card.style.removeProperty("transform");
      if (!prepared.has(card)) card.style.removeProperty("will-change");
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = last = 0;
      pending = null;
      prepareLayers();
      for (const card of active.keys()) clear(card);
    }
    // At a corner, stay on the same compression axis until the other one
    // clearly dominates. Keep the lettering and borders level throughout.
    function compression(x, y, previous) {
      if (!x && !y) return 0;
      const bias = (x * x - y * y) / (x * x + y * y);
      const axis = Math.abs(bias) < .18 && previous ? Math.sign(previous) : bias < 0 ? -1 : 1;
      return axis * (.55 + .45 * Math.abs(bias));
    }
    function paint(card, s) {
      const q = clamp(s.squash, -1, 1);
      // Integrate every spring at full precision. Skip subpixel changes at
      // the tail of a rebound, comparing against the last *painted* state.
      if (Math.abs(s.x - s.px) < .08 && Math.abs(s.y - s.py) < .08 && Math.abs(q - s.pq) < .002) return;
      s.px = s.x; s.py = s.y; s.pq = q;
      const sx = 1 - q * (q > 0 ? .235 : .135);
      const sy = 1 + q * (q < 0 ? .235 : .135);
      card.style.transform = `translate(${s.x.toFixed(2)}px,${s.y.toFixed(2)}px) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
    }
    function tick(now) {
      frame = 0;
      const draw = pending;
      pending = null;
      drawing = true;
      try { draw?.(); } finally { drawing = false; }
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
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.squash += s.vq * dt;
        }
        if (Math.abs(s.x - s.tx) + Math.abs(s.y - s.ty) < .1 && Math.abs(s.vx) + Math.abs(s.vy) < 2
          && Math.abs(s.squash - s.tq) < .004 && Math.abs(s.vq) < .08) {
          if (!s.tx && !s.ty && !s.tq) { clear(card); continue; }
          s.x = s.tx; s.y = s.ty; s.squash = s.tq;
          s.vx = s.vy = s.vq = 0;
          s.resting = true;
        } else moving = true;
        paint(card, s);
      }
      if (moving || pending) schedule();
      else last = 0;
    }
    function wake(card) {
      if (!active.has(card)) {
        if (!prepared.has(card)) card.style.willChange = "transform";
        active.set(card, {
          x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, squash: 0, vq: 0, tq: 0
        });
      }
      const s = active.get(card);
      s.resting = false;
      schedule();
      return s;
    }
    function shift(card, x, y, held = false) {
      if ((!x && !y) || !enabled()) return;
      const s = wake(card);
      s.x = held ? clamp(s.x + x, -10, 10) : s.x + x;
      s.y = held ? clamp(s.y + y, -10, 10) : s.y + y;
      // A fast swipe can cross a whole cell in one frame. Give the displaced
      // card a squeeze even if there wasn't a slow approach beforehand.
      const length = Math.hypot(x, y);
      const impact = held ? -.65 * Math.min(1, length / 12) : .92 * Math.min(1, length / 75);
      const axis = compression(x, y, held ? -s.squash : s.squash);
      s.squash = clamp(s.squash + impact * axis, -1, 1);
      // Paint together on the next frame, even when a drop happens between frames.
    }
    function push(card, x, y, force = 0) {
      const prev = active.get(card);
      if (!prev && !x && !y) return;
      const squash = force ? force * compression(x, y, prev?.tq) : 0;
      if (prev && prev.tx === x && prev.ty === y && prev.tq === squash) return;
      const s = wake(card);
      s.tx = x; s.ty = y; s.tq = squash;
    }
    return { shift, push, prepareLayers, clear, stop, schedule, cancelDraw() { pending = null; } };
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
      if (heading.textContent !== title) heading.textContent = title;
      if (hint.textContent !== note) hint.textContent = note;
      if (undo.disabled !== !history.length) undo.disabled = !history.length;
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

    function begin(items) {
      if (editing) return;
      editing = true;
      list.classList.add("is-arranging");
      start.setAttribute("aria-pressed", "true");
      bar.hidden = false;
      message();
      for (const card of items) {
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

    function columnCount(items) {
      const top = items[0].offsetTop;
      let columns = 1;
      while (columns < items.length && items[columns].offsetTop === top) columns++;
      return columns;
    }

    // Cards stretch to their grid tracks. Measure each column and row once,
    // ignoring elastic transforms. Items must be in current DOM order.
    function layout(items, columns) {
      const slots = [];
      for (let row = 0; row < items.length; row += columns) {
        const y = items[row].offsetTop, h = items[row].offsetHeight;
        const count = Math.min(columns, items.length - row);
        for (let col = 0; col < count; col++) {
          const x = row ? slots[col].x : items[col].offsetLeft;
          const w = row ? slots[col].w : items[col].offsetWidth;
          slots.push({ x, y, w, h });
        }
      }
      return slots;
    }

    function displace(card, before, after) {
      const x = before.x - after.x, y = before.y - after.y;
      // Wrap in from the edge instead of flying across the row.
      const wrap = y && Math.abs(x) > after.w * 1.5;
      motion.shift(card, wrap ? -Math.sign(x) * after.w * .25 : x, wrap ? y * .3 : y);
    }

    function slide(items, update) {
      if (!canAnimate()) return update();
      const columns = columnCount(items);
      const before = layout(items, columns);
      const home = new Map(items.map((card, i) => [card, before[i]]));
      update();
      const next = cards();
      const after = list.classList.contains("icon-view") ? before : layout(next, columns);
      next.forEach((card, i) => {
        if (card !== press?.card) displace(card, home.get(card), after[i]);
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
      const insert = input === "drag";
      const items = insert ? press.items : cards();
      const previous = insert ? press.from : items.indexOf(card);
      const partner = items[index];
      if (previous < 0 || !partner || partner === card) return;
      const fixed = pinned(card);
      if (pinned(partner) !== fixed) {
        message("固定状態が違います", "同じ固定状態の2枚を選択");
        return;
      }
      const next = insert ? press.order : items.slice();
      if (!insert) [next[previous], next[index]] = [partner, card];
      const peers = next.filter(item => pinned(item) === fixed);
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
      // Measure the grid before changing the bar, focusability or appearance.
      // These slots stay fixed under the finger until commit.
      p.columns = columnCount(p.items);
      p.slots = layout(p.items, p.columns);
      p.home = new Map(p.items.map((card, i) => [card, p.slots[i]]));
      p.fixed = pinned(p.card);
      p.bounds = list.getBoundingClientRect();
      p.scrollY = window.scrollY;
      measureHeader(p);
      p.bottom = bar.hidden ? null : bar.getBoundingClientRect().top;
      p.nearby = new Set();
      p.contacts = new Set();
      p.rendered = new Map();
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
      updateViewport(p);
      document.body.append(p.ghost);
      begin(p.items);
      select(null);
      p.card.classList.add("is-drop-space");
      document.body.classList.add("arrange-dragging");
      if (!p.touch && !p.keyboard) {
        try { list.setPointerCapture(p.id); } catch { /* Window listeners also track the drag. */ }
      }
      message(nameOf(p.card), p.keyboard ? "矢印で移動、スペースで確定"
        : p.fixed ? "固定したカードの間で移動" : "入れたい位置までドラッグ");
      preview();
    }

    function resetSlot(card) {
      card.style.removeProperty("translate");
      card.style.removeProperty("scale");
    }

    function renderSlot(p, i) {
      const card = p.order[i], home = p.home.get(card), box = p.slots[i];
      const prior = p.rendered.get(card);
      if (home === box) {
        if (prior) { resetSlot(card); p.rendered.delete(card); }
      } else if (prior?.box !== box) {
        const dy = box.y - home.y + (box.h - home.h) / 2;
        card.style.translate = (box.x - home.x) + "px " + dy + "px";
        if (box.h !== home.h && home.h > 0) card.style.scale = "1 " + box.h / home.h;
        else if (prior) card.style.removeProperty("scale");
        p.rendered.set(card, { box, index: i });
      }
    }

    // Preview only the viewport and a small buffer. The logical order remains
    // complete so a card entering view after scrolling gets its correct slot.
    function updateViewport(p) {
      const top = p.top - p.bounds.top - 180;
      const bottom = (p.bottom ?? window.innerHeight ?? Infinity) - p.bounds.top + 180;
      let lo = 0, hi = p.slots.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1, box = p.slots[mid];
        if (box.y + box.h < top) lo = mid + 1;
        else hi = mid;
      }
      // A neighboring card can cross the viewport edge by one slot, even in a very tall row.
      const start = Math.max(0, lo - 1);
      while (lo < p.slots.length && p.slots[lo].y <= bottom) lo++;
      const end = Math.min(p.slots.length, lo + 1);
      if (p.start === start && p.end === end) return;
      p.start = start;
      p.end = end;
      // Use original slots so crossing a cell never churns the layer set.
      if (canAnimate()) motion.prepareLayers(p.items.slice(start, end));
    }

    function renderSlots(p, first = 0, last = p.order.length - 1, step = 0) {
      const { start, end } = p;
      for (const [card, entry] of p.rendered) {
        if ((card !== p.card && (entry.index < start || entry.index >= end)) || p.order[entry.index] !== card) {
          resetSlot(card);
          p.rendered.delete(card);
        }
      }
      for (let i = Math.max(first, start); i < Math.min(last + 1, end); i++) {
        const card = p.order[i], box = p.slots[i];
        renderSlot(p, i);
        if (step && card !== p.card && box.y + box.h + p.bounds.top >= p.top
          && (p.bottom === null || box.y + p.bounds.top <= p.bottom)) {
          displace(card, p.slots[i + step], box);
        }
      }
      // The drop space belongs at the destination even when the original card
      // is on screen and the destination is far below it.
      const target = p.index < 0 ? p.from : p.index;
      if (target < start || target >= end) renderSlot(p, target);
    }

    function refreshBounds(p) {
      p.scrolled = false;
      const delta = window.scrollY - p.scrollY;
      if (!p.measure && Number.isFinite(delta) && delta !== 0) {
        const { left, right, top, bottom } = p.bounds;
        p.bounds = { left, right, top: top - delta, bottom: bottom - delta };
        const headerBottom = p.headerBottom - (window.scrollY - p.headerScrollY);
        p.top = Math.max(0, p.headerSticky ? Math.max(p.headerHeight, headerBottom) : headerBottom);
      } else {
        // Resize and non-window scrolling can change the grid independently.
        p.bounds = list.getBoundingClientRect();
        measureHeader(p);
        p.bottom = bar.getBoundingClientRect().top;
      }
      p.scrollY = window.scrollY;
      p.measure = false;
      updateViewport(p);
      renderSlots(p);
    }

    function measureHeader(p) {
      const header = document.querySelector(".app-header");
      const rect = header.getBoundingClientRect();
      p.headerBottom = rect.bottom;
      p.headerHeight = rect.height ?? rect.bottom - (rect.top || 0);
      p.headerScrollY = window.scrollY;
      p.headerSticky = window.getComputedStyle?.(header).position !== "static";
      p.top = Math.max(0, rect.bottom);
    }

    function previewOrder(p, index) {
      const previous = p.index < 0 ? p.from : p.index;
      p.index = index;
      const next = index < 0 ? p.from : index;
      if (previous === next) return;
      const first = Math.min(previous, next), last = Math.max(previous, next);
      const step = Math.sign(next - previous);
      p.order.splice(previous, 1);
      p.order.splice(next, 0, p.card);
      // The grid and the original touch target stay put. CSS translate handles
      // the slot offset, leaving transform free for the elastic motion.
      renderSlots(p, first, last, step);
    }

    // Only a committed move across rows can resize the grid. Read the new
    // geometry once for visible rows, then ease them from their preview slots.
    function settleRows(p) {
      const start = Math.floor(Math.min(p.from, p.index) / p.columns) * p.columns;
      const end = Math.max(p.index, p.from);
      const rows = [];
      for (let i = start; i < p.items.length; i += p.columns) {
        const old = p.slots[i];
        if (old.y + old.h + p.bounds.top < p.top) continue;
        if (p.bottom !== null && old.y + p.bounds.top > p.bottom) break;
        const y = p.order[i].offsetTop, h = p.order[i].offsetHeight;
        if (y === old.y && h === old.h) {
          if (i > end) break;
          continue;
        }
        if (y + h + p.bounds.top >= p.top) rows.push({ i, y, h, old });
      }
      for (const { i, y, h, old } of rows) {
        for (let j = i; j < Math.min(i + p.columns, p.order.length); j++) {
          const card = p.order[j];
          if (card === p.card) continue;
          motion.shift(card, 0, old.y - y + (old.h - h) / 2);
          if (h && old.h !== h) card.animate?.([{ scale: "1 " + old.h / h }, { scale: "1" }],
            { duration: 180, easing: "ease-out" });
        }
      }
    }

    function pressure(p, x, y) {
      if (!canAnimate()) return;
      const cx = x - p.dx + p.size.w / 2, cy = y - p.dy + p.size.h / 2;
      const nearby = p.contacts;
      nearby.clear();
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
            if (card === p.card) continue;
            const box = p.slots[i];
            const dx = (box.x + box.w / 2 - cx) / ((box.w + p.size.w) / 2);
            const dy = (box.y + box.h / 2 - cy) / ((box.h + p.size.h) / 2);
            const squared = dx * dx + dy * dy;
            if (squared >= 1.13 * 1.13 || !squared || pinned(card) !== p.fixed) continue;
            const distance = Math.sqrt(squared);
            const force = Math.min(1, (1.13 - distance) * 1.9);
            const nx = dx / distance, ny = dy / distance;
            motion.push(card, nx * force * Math.min(26, box.w * .13), ny * force * Math.min(23, box.h * .14), force);
            nearby.add(card);
          }
        }
      }
      for (const card of p.nearby) if (!nearby.has(card)) motion.push(card, 0, 0);
      p.contacts = p.nearby;
      p.nearby = nearby;
    }

    function preview(releasing = false) {
      const p = press;
      if (!p?.ghost) return;
      if (p.keyboard) {
        const slot = p.card.getBoundingClientRect();
        p.pos = { x: slot.left + p.dx, y: slot.top + p.dy };
      }
      const { x, y } = p.pos;
      if (!releasing && (!p.last || x !== p.last.x || y !== p.last.y)) {
        p.ghost.style.transform = `translate(${x - p.dx}px, ${y - p.dy}px)`;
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
        const blocked = index >= 0 && pinned(p.order[index]) !== p.fixed;
        if (blocked) index = -1;
        if (p.index !== index) {
          p.switched = index < 0 ? null : { x: localX, y: localY };
          previewOrder(p, index);
          if (index < 0) message(blocked ? "固定状態が違います" : "移動範囲の外です", "ここで離すと元に戻ります");
          else message(nameOf(p.card), index === p.from ? "元の位置です" : "離すと" + (index + 1) + "番目に入ります");
        }
      }
      if (!releasing) pressure(p, localX, localY);
    }

    function scrollEdge(p) {
      const y = p.pos.y;
      if (p.bottom === null) p.bottom = bar.getBoundingClientRect().top;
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
      if (!p.keyboard && p.moved) scrollEdge(p);
      if (p.scrolled) refreshBounds(p);
      preview();
    }

    function queueDrag(p) {
      motion.schedule(drawDrag);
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
      const distance = p.moved ? 0 : Math.hypot(pos.x - p.origin.x, pos.y - p.origin.y);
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
      motion.cancelDraw();
      motion.clear(p.copy);
      motion.prepareLayers();
      p.ghost.remove();
      for (const [card, { box }] of p.rendered) {
        resetSlot(card);
        if (!committed && card !== p.card) displace(card, box, p.home.get(card));
      }
      for (const card of p.nearby) motion.push(card, 0, 0);
      p.card.classList.remove("is-drop-space");
      press = null;
      document.body.classList.remove("arrange-dragging");
      if (!p.keyboard && !p.touch && list.hasPointerCapture?.(p.id)) list.releasePointerCapture(p.id);
      if (committed && canAnimate()) {
        const slot = p.slots[p.index];
        let x = p.bounds.left + slot.x, y = p.bounds.top + slot.y;
        if (slot.y !== p.slots[p.from].y && !list.classList.contains("icon-view")) {
          const target = p.card.getBoundingClientRect();
          x = target.left;
          y = target.top;
          settleRows(p);
        }
        motion.shift(p.card, p.pos.x - p.dx - x, p.pos.y - p.dy - y);
        p.card.animate?.([{ scale: "1" }, { scale: "1.08 .9", offset: .28 },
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
        if (p.scrolled) refreshBounds(p);
        preview(true);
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
      const items = cards();
      begin(items);
      const first = items[0];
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
      const items = press ? press.items : cards();
      const columns = press ? press.columns : columnCount(items);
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
      else {
        if (press?.ghost) press.measure = true;
        viewChanged();
      }
      width = window.innerWidth;
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) end(); });
    return { end, start, get editing() { return editing; }, get busy() { return editing || Boolean(press); } };
  }

  const api = { mount, slotAt };
  global.SHUKATSU_ARRANGE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
