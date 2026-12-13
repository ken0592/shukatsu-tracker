const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
function load(context, name) {
  const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
  const tail = source.slice(start);
  const end = tail.slice(1).search(/\n(?:async )?function /);
  assert.ok(start >= 0 && end > 0);
  vm.runInContext(tail.slice(0, end + 1), context);
}

function closeContext({ changed = false, pending = false, confirm = true } = {}) {
  const calls = { close: 0, toast: [], confirms: 0 };
  const context = vm.createContext({
    state: { detailSavePending: pending, detailEditingId: 'entry-1', detailBaseEntry: { esItems: [], memo: '保存済み' } },
    els: {
      companyDetailDialog: { open: true, close() { calls.close++; } },
      companyDetailForm: { reset() {} }, detailEsSearchInput: { value: '' },
      detailEsList: { textContent: '' }, detailInfoSummary: { textContent: '' }, detailTasks: { textContent: '' },
      detailMemoInput: { value: changed ? '未保存' : '保存済み' }
    },
    hasUnsavedSelectionDetails: () => changed,
    window: { confirm() { calls.confirms++; return confirm; } },
    closeEsReview() {}, showToast(message) { calls.toast.push(message); }
  });
  load(context, 'closeCompanyDetail');
  return { context, calls };
}

test('企業詳細は変更がなければ確認を出さず閉じる', () => {
  const { context, calls } = closeContext();
  assert.equal(context.closeCompanyDetail(), true);
  assert.equal(calls.confirms, 0);
  assert.equal(calls.close, 1);
});

test('企業詳細の未保存変更はキャンセルでき、確認後に破棄して閉じられる', () => {
  const cancelled = closeContext({ changed: true, confirm: false });
  assert.equal(cancelled.context.closeCompanyDetail(), false);
  assert.equal(cancelled.calls.confirms, 1);
  assert.equal(cancelled.calls.close, 0);

  const accepted = closeContext({ changed: true, confirm: true });
  assert.equal(accepted.context.closeCompanyDetail(), true);
  assert.equal(accepted.calls.confirms, 1);
  assert.equal(accepted.calls.close, 1);
});

test('企業詳細の保存中は閉じる要求を拒否する', () => {
  const { context, calls } = closeContext({ changed: true, pending: true });
  assert.equal(context.closeCompanyDetail(), false);
  assert.equal(calls.confirms, 0);
  assert.equal(calls.close, 0);
  assert.equal(calls.toast.length, 1);
});

test('保存完了後は保存中フラグが残っていても画面を閉じられる', () => {
  const { context, calls } = closeContext({ changed: true, pending: true });
  assert.equal(context.closeCompanyDetail({ afterSave: true }), true);
  assert.equal(calls.confirms, 0);
  assert.equal(calls.close, 1);
});

test('詳細タブは矢印キーとHome/Endで移動して選択状態を更新する', () => {
  const active = [];
  const focused = [];
  const context = vm.createContext({
    detailTabs: ['basic', 'es'],
    els: { detailTabs: [{ focus() { focused.push(0); } }, { focus() { focused.push(1); } }] },
    setDetailTab(name) { active.push(name); }
  });
  load(context, 'handleDetailTabKeydown');
  for (const [key, tab, expected] of [
    ['ArrowRight', 'basic', 1], ['ArrowLeft', 'basic', 1],
    ['Home', 'es', 0], ['End', 'basic', 1]
  ]) {
    let prevented = false;
    context.handleDetailTabKeydown({ key, currentTarget: { dataset: { detailTab: tab } }, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(focused.at(-1), expected);
    assert.equal(active.at(-1), ['basic', 'es'][expected]);
  }
});
