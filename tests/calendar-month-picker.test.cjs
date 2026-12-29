"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../app.js"), "utf8");

function extract(name) {
  const start = source.indexOf("function " + name + "(");
  assert.notEqual(start, -1);
  const tail = source.slice(start);
  const next = tail.slice(1).search(/\n(?:async )?function /u);
  return next < 0 ? tail : tail.slice(0, next + 1);
}

function harness() {
  function element() {
    return {
      hidden: true, value: "", attrs: {}, handlers: {}, validity: "", focused: false,
      addEventListener(type, fn) { this.handlers[type] = fn; },
      setAttribute(name, value) { this.attrs[name] = value; },
      setCustomValidity(value) { this.validity = value; },
      reportValidity() { this.reported = true; },
      focus() { this.focused = true; },
      select() { this.selected = true; },
      fire(type, event = {}) {
        this.handlers[type]?.({ preventDefault() {}, ...event });
      }
    };
  }
  const toggle = element(), form = element(), year = element(), month = element(), close = element();
  const selectors = {
    "#calendarMonthToggle": toggle, "#calendarMonthPicker": form, "#calendarYearInput": year,
    "#calendarMonthInput": month, "#calendarMonthPickerClose": close
  };
  let renders = 0;
  const context = vm.createContext({
    Date, document: { querySelector: selector => selectors[selector] },
    state: { calendarYear: 2026, calendarMonth: 11, selectedDay: "2026-12-29" },
    renderCalendar() { renders++; }
  });
  for (const name of ["calendarDate", "bindCalendarMonthPicker", "moveCalendarMonth"]) {
    vm.runInContext(extract(name), context);
  }
  context.bindCalendarMonthPicker();
  return { ...selectors, toggle, form, year, month, close, state: context.state,
    move: context.moveCalendarMonth, date: context.calendarDate, renders: () => renders };
}

test("年月見出しから表示月へ移動しても日付を自動選択しない", () => {
  const h = harness();
  h.toggle.fire("click");
  assert.equal(h.form.hidden, false);
  assert.equal(h.toggle.attrs["aria-expanded"], "true");
  assert.equal(h.year.value, "2026");
  assert.equal(h.month.value, "12");
  assert.ok(h.year.focused && h.year.selected);
  h.year.value = "2003";
  h.month.value = "1";
  h.form.fire("submit");
  assert.deepEqual([h.state.calendarYear, h.state.calendarMonth, h.state.selectedDay], [2003, 0, ""]);
  assert.equal(h.renders(), 1);
  assert.equal(h.form.hidden, true);
  assert.equal(h.toggle.attrs["aria-expanded"], "false");
  assert.ok(h.toggle.focused);
});

test("不正な年を拒否し、Escape と閉じるボタンは表示月を変更しない", () => {
  const h = harness();
  h.toggle.fire("click");
  for (const value of ["0000", "123", "20ab", "10000"]) {
    h.year.value = value;
    h.form.fire("submit");
    assert.ok(h.year.validity);
    assert.equal(h.state.calendarYear, 2026);
    h.year.fire("input");
    assert.equal(h.year.validity, "");
  }
  h.form.fire("keydown", { key: "Escape" });
  assert.equal(h.form.hidden, true);
  h.toggle.fire("click");
  h.close.fire("click");
  assert.equal(h.form.hidden, true);
  assert.equal(h.renders(), 0);
});

test("4桁の古い年も正しい暦で表示し、年境界を移動できる", () => {
  const h = harness();
  h.toggle.fire("click");
  h.year.value = "0099";
  h.month.value = "12";
  h.form.fire("submit");
  assert.equal(h.date(99, 11, 1).getFullYear(), 99);
  h.move(1);
  assert.deepEqual([h.state.calendarYear, h.state.calendarMonth], [100, 0]);
  h.state.calendarYear = 1;
  h.state.calendarMonth = 0;
  const before = h.renders();
  h.move(-1);
  assert.equal(h.renders(), before);
  assert.deepEqual([h.state.calendarYear, h.state.calendarMonth], [1, 0]);
});
