(function (global) {
  "use strict";

  const cardSelector = ".company-group-card";
  const controls = "a, input, select, textarea, label, button:not([data-detail-id])";
  const nameOf = card => card.querySelector(".company-group-open strong").textContent;
  const pinned = card => card.classList.contains("is-pinned");
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  const point = e => ({ x: e.clientX, y: e.clientY });

  // Slots in the last grid row may be empty. Choose the row by its actual
  // bounds first, so the last card is reachable even in a wide grid.
  function slotAt(slots, x, y) {
    let best = 0, dx = Infinity, dy = Infinity;
    slots.forEach((slot, i) => {
      const vertical = Math.max(0, slot.y - y, y - slot.y - slot.h);
      const horizontal = Math.abs(x - slot.x - slot.w / 2);
      if (vertical < dy || (vertical === dy && horizontal < dx)) {
        best = i;
        dx = horizontal;
        dy = vertical;
      }
    });
    return best;
  }

  function mount({ list, start, bar, save, onEnd }) {
    const undo = bar.querySelector("[data-undo-order]");
    const done = bar.querySelector("[data-finish-order]");
    const heading = bar.querySelector("strong");
    const hint = bar.querySelector("span");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const moves = new WeakMap();
    const history = [];
    const cards = () => [...list.querySelectorAll(cardSelector)];
    const canAnimate = () => !reduced.matches && document.documentElement.dataset.motion !== "off";
    let editing = false, selected = null, press = null;

    function message(title = "配置を変更", note = "ドラッグかタップで移動") {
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
      message(nameOf(card), pinned(card) ? "固定したカードの位置をタップ" : "移動先のカードをタップ");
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
        card.setAttribute("aria-label", `${nameOf(card)}${pinned(card) ? "（固定）" : ""}。矢印キーで移動`);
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
      for (const card of cards()) {
        for (const key of ["tabindex", "role", "aria-label", "aria-pressed"]) card.removeAttribute(key);
        for (const child of card.children) child.inert = false;
        moves.get(card)?.cancel();
      }
      if (onEnd) queueMicrotask(onEnd);
    }

    // Measure grid positions independently of the wiggle and slide animations.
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
        if ((!x && !y) || card === press?.card || !card.animate) return;
        moves.get(card)?.cancel();
        moves.set(card, card.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: "none" }],
          { duration: 190, easing: "cubic-bezier(.2,.8,.2,1)" }));
      });
    }

    function ordered(items, card, index) {
      const next = items.filter(item => item !== card);
      next.splice(index, 0, card);
      return next;
    }

    function place(card, index, input = "tap") {
      const items = cards();
      const previous = items.indexOf(card);
      if (previous < 0 || index === previous || !items[index]) return;
      if (pinned(items[index]) !== pinned(card)) {
        message("固定した企業は先頭です", "同じ固定状態のカード同士で移動");
        return;
      }
      const next = ordered(items, card, index);
      const peers = next.filter(item => pinned(item) === pinned(card));
      const restore = save(peers.map(item => item.dataset.companyId));
      if (!restore) return;
      history.push({ card, previous, restore });
      select(null);
      const insert = () => list.insertBefore(card, next[index + 1] || null);
      // The drag preview has already slid the neighbours into their slots.
      if (input === "drag") insert();
      else slide(items, insert);
      if (input === "keyboard") card.focus({ preventScroll: true });
      if (input !== "drag") card.scrollIntoView({ block: "nearest" });
      message(nameOf(card), `${index + 1}番目に移動しました`);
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
      const rect = p.card.getBoundingClientRect();
      p.items = cards();
      p.index = p.items.indexOf(p.card);
      const firstNormal = p.items.findIndex(item => !pinned(item));
      p.min = pinned(p.card) ? 0 : firstNormal;
      p.max = pinned(p.card) && firstNormal >= 0 ? firstNormal - 1 : p.items.length - 1;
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
      copy.classList.remove("is-picked");
      p.ghost.append(copy);
      document.body.append(p.ghost);
      begin();
      select(null);
      p.card.classList.add("is-vacant");
      document.body.classList.add("arrange-dragging");
      if (!p.touch) {
        try { list.setPointerCapture(p.id); } catch { /* Window listeners also track the drag. */ }
      }
      message(nameOf(p.card), pinned(p.card) ? "先頭の固定枠内で移動" : "移動先で離してください");
      preview();
    }

    function preview() {
      const p = press;
      if (!p?.ghost) return;
      const { x, y } = p.pos;
      p.ghost.style.transform = `translate3d(${x - p.dx}px, ${y - p.dy}px, 0)`;
      if (!p.moved) return;
      const rect = list.getBoundingClientRect();
      // A tall card can change both row heights as it crosses a boundary.
      // Don't switch back until the pointer actually moves away from it.
      const gridX = x - rect.left, gridY = y - rect.top;
      if (p.lastShift && Math.hypot(gridX - p.lastShift.x, gridY - p.lastShift.y) < 10) return;
      const target = slotAt(p.slots, gridX, gridY);
      const index = clamp(target, p.min, p.max);
      if (index === p.index && p.blocked === (index !== target)) return;
      p.blocked = index !== target;
      if (index !== p.index) {
        p.index = index;
        p.lastShift = { x: gridX, y: gridY };
        const next = ordered(p.items, p.card, index);
        slide(p.items, () => next.forEach((item, i) => { item.style.order = i; }));
        p.slots = layout(next);
      }
      message(nameOf(p.card), p.blocked ? "固定した企業は先頭です" : `${p.items.length}社中 ${index + 1}番目`);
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
      if (!editing && distance > 9) return cancel();
      p.pos = pos;
      if (!editing) return;
      if (event.cancelable) event.preventDefault();
      if (!p.moved && distance < 5) return;
      if (!p.ghost) lift();
      if (!p.ghost) return;
      if (!p.moved) p.slots = layout(p.items);
      p.moved = true;
      preview();
      if (!p.frame) p.frame = requestAnimationFrame(scrollEdge);
    }

    function cancel() {
      const p = press;
      if (!p) return;
      press = null;
      window.clearTimeout(p.timer);
      if (!p.ghost) return;
      cancelAnimationFrame(p.frame);
      p.ghost.remove();
      p.card.classList.remove("is-vacant");
      for (const item of p.items) item.style.removeProperty("order");
      document.body.classList.remove("arrange-dragging");
      if (!p.touch && list.hasPointerCapture?.(p.id)) list.releasePointerCapture(p.id);
      message();
    }

    function release(event, pos) {
      const p = press;
      if (p.ghost && (p.moved || Math.hypot(pos.x - p.origin.x, pos.y - p.origin.y) >= 5)) move(event, pos);
      cancel();
      if (!editing) return;
      if (event.cancelable) event.preventDefault();
      if (p.moved) {
        const slot = p.items.indexOf(p.card);
        if (slot !== p.index) place(p.card, p.index, "drag");
        else if (p.blocked) message("固定した企業は先頭です", "固定を解除すると移動できます");
      } else {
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
    list.addEventListener("touchcancel", cancel);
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
      const { card, previous, restore } = history.pop();
      if (!restore()) return end();
      const items = cards();
      const next = ordered(items, card, previous);
      select(null);
      slide(items, () => list.insertBefore(card, next[previous + 1] || null));
      card.scrollIntoView({ block: "nearest" });
      message(nameOf(card), "元の位置に戻しました");
    });
    list.addEventListener("keydown", event => {
      if (!editing || press) return;
      const card = event.target.closest(cardSelector);
      if (!card) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        pickOrPlace(card);
        return;
      }
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      const items = cards();
      const columns = items.filter(item => item.offsetTop === items[0].offsetTop).length;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
      const index = items.indexOf(card);
      const target = index + step;
      if (event.key === "ArrowDown" && target >= items.length && Math.floor(index / columns) < Math.floor((items.length - 1) / columns)) {
        place(card, items.length - 1, "keyboard");
      } else {
        place(card, target, "keyboard");
      }
    });
    document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || (!editing && !press)) return;
      event.preventDefault();
      end();
      start.focus({ preventScroll: true });
    });
    document.addEventListener("pointerdown", event => {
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
