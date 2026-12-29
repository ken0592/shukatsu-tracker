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
test('フォームにない業種・予定・面接メモは基本編集や詳細保存で消えない', async () => {
  const original = { id: 'a', companyName: '検証A社', industry: '旧業種', eventDate: '2026-10-01', eventType: '面接', interviewNotes: '保存済みの面接メモ', memo: '元のメモ', priority: '中', trackType: '夏インターン', status: '気になる', esItems: [], esContent: '', updatedAt: 'v1', createdAt: 'v0' };
  const values = { companyName: '検証A社', trackType: '夏インターン', status: '気になる', deadline: '', priority: '最優先', mypageId: '', officialUrl: '', logoUrl: '', mypageUrl: '', esContent: '', memo: '編集したメモ' };
  const state = { entries: [original], editingId: 'a', editingBaseEntry: original, entryDraft: null, mode: 'local', detailEditingId: 'a', detailBaseEntry: original };
  const context = vm.createContext({ state, FormData: class { get(name) { return values[name] ?? null; } },
    els: { entryForm: {}, entryDialog: { close() {} }, detailMemoInput: { value: '詳細のメモ' } },
    normalizeEntry: e => ({ ...e }), entryEsText: e => e.esContent, normalizeEsItems: () => [], esItemsToLegacyText: () => '',
    aiImportIdentityKey: e => e.companyName + e.trackType, nextCompanySortOrder: () => 0, getEntryCelebration: () => null, updateEntrySaveButton() {}, updateDetailSaveButton() {},
    saveLocalEntries: () => true, resetEntryForm() {}, closeCompanyDetail() {}, render() {}, showToast() {}, collectDetailEsItems: () => [] });
  load(context, 'handleEntrySubmit'); load(context, 'handleDetailSubmit');
  await context.handleEntrySubmit({ preventDefault() {} });
  assert.equal(state.entries[0].priority, '最優先');
  assert.equal(state.entries[0].memo, '編集したメモ');
  for (const field of ['industry', 'eventDate', 'eventType', 'interviewNotes']) assert.equal(state.entries[0][field], original[field]);
  state.detailBaseEntry = state.entries[0];
  await context.handleDetailSubmit({ preventDefault() {} });
  assert.equal(state.entries[0].memo, '詳細のメモ');
  for (const field of ['industry', 'eventDate', 'eventType', 'interviewNotes']) assert.equal(state.entries[0][field], original[field]);
});
test('予定の変更と解除では従来の進捗と複数のESを保持し、明示的な進捗変更は反映する', async () => {
  const original = {
    id: 'a', companyName: '検証A社', trackType: '本選考', status: '一次面接',
    eventDate: '2026-12-13', eventType: '面接', esContent: '回答1\n回答2',
    esItems: [{ id: 'q1', answer: '回答1' }, { id: 'q2', answer: '回答2' }]
  };
  const values = { ...original, status: '選考中', eventDate: '2026-12-14', eventType: 'Webテスト', esContent: 'プレビュー' };
  const state = { entries: [original], editingId: 'a', editingBaseEntry: original, mode: 'local' };
  const entryForm = { dataset: { initialStatus: '選考中' }, elements: { esContent: { readOnly: true } } };
  const context = vm.createContext({
    state, FormData: class { get(name) { return values[name] ?? ''; } },
    els: { entryForm, entryDialog: { close() {} } },
    normalizeEntry: e => ({ ...e }), entryEsText: e => e.esContent, normalizeEsItems: () => [],
    aiImportIdentityKey: e => e.companyName + e.trackType, nextCompanySortOrder: () => 0, getEntryCelebration: () => null,
    updateEntrySaveButton() {}, saveLocalEntries: () => true, resetEntryForm() {}, render() {}, showToast() {}
  });
  load(context, 'handleEntrySubmit');
  await context.handleEntrySubmit({ preventDefault() {} });
  assert.equal(state.entries[0].eventDate, '2026-12-14');
  assert.equal(state.entries[0].eventType, 'Webテスト');
  assert.equal(state.entries[0].status, '一次面接');
  assert.equal(state.entries[0].esContent, original.esContent);
  assert.deepEqual(state.entries[0].esItems, original.esItems);
  state.editingBaseEntry = state.entries[0];
  Object.assign(values, { eventDate: '', eventType: '', status: '採用' });
  await context.handleEntrySubmit({ preventDefault() {} });
  assert.equal(state.entries[0].eventDate, '');
  assert.equal(state.entries[0].eventType, '');
  assert.equal(state.entries[0].status, '採用');
  assert.deepEqual(state.entries[0].esItems, original.esItems);
});
test('志望度4段階はAI・CSVと優先順位の並びで維持される', () => {
  const ai = require('../ai.js'), csv = require('../csv-import.js');
  const context = vm.createContext({}); load(context, 'priorityScore');
  for (const [i, priority] of ['最優先', '高', '中', '低'].entries()) {
    assert.equal(ai.sanitizeCards([{ companyName: 'A社', priority }])[0].priority, priority);
    assert.equal(csv.importCsv(`企業名,志望度\nA社,${priority}`).cards[0].priority, priority);
    assert.equal(context.priorityScore(priority), i);
  }
  assert.equal(csv.importCsv('企業名,志望度\nA社,第一志望').cards[0].priority, '最優先');
  assert.equal(context.priorityScore('未定'), 4);
});

test('面接対策メモは新規・既存・AI取込のいずれでも展開できる', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  for (const [field, input] of [['entryInterviewField', 'interviewNotesInput'], ['detailInterviewField', 'detailInterviewNotesInput']]) {
    const markup = html.match(new RegExp(`<details[^>]*id="${field}"[^>]*>([\\s\\S]*?)</details>`));
    assert.ok(markup, field);
    assert.match(markup[1], /<summary>面接対策メモ<\/summary>/);
    assert.ok(markup[1].includes(`id="${input}"`));
    assert.match(markup[1], /aria-label="面接対策メモ"/);
    assert.doesNotMatch(markup[0].split('>')[0], /hidden/);
  }
  const fields = { '#entryInterviewField': {}, '#detailInterviewField': {}, '#entryEsLabel': {} };
  const state = { entryDraftKind: null };
  const context = vm.createContext({
    state, document: { querySelector: key => fields[key] },
    els: { entryForm: { dataset: {}, querySelector: () => ({}), elements: { esContent: {} } } },
    normalizeEntry: entry => entry, simpleStatus: value => value, setFormValue() {}, fillAdditionalEvents() {},
    entryEsText: () => '', hasStructuredEs: () => false
  });
  load(context, 'fillEntryForm');
  for (const [notes, kind, expected] of [['', null, false], ['面接質問', null, true], ['', 'ai', true], ['  ', null, false]]) {
    state.entryDraftKind = kind;
    context.fillEntryForm({ interviewNotes: notes });
    assert.equal(fields['#entryInterviewField'].open, expected);
  }
});

test('企業詳細で空欄から入力した面接対策メモを保存し、基本編集でも保持する', async () => {
  const original = { id: 'a', companyName: 'A社', trackType: '本選考', status: '選考中', interviewNotes: '', memo: '', esItems: [], esContent: '' };
  const state = { entries: [original], detailEditingId: 'a', detailBaseEntry: original, mode: 'local' };
  const context = vm.createContext({
    state, els: { detailInterviewNotesInput: { value: '  質問を準備  ' }, detailMemoInput: { value: '' } },
    normalizeEntry: e => ({ ...e }), collectDetailEsItems: () => [], esItemsToLegacyText: () => '',
    saveLocalEntries: () => true, closeCompanyDetail() {}, updateDetailSaveButton() {}, render() {}, showToast() {}
  });
  load(context, 'handleDetailSubmit');
  await context.handleDetailSubmit({ preventDefault() {} });
  assert.equal(state.entries[0].interviewNotes, '質問を準備');
  const values = { ...state.entries[0] };
  Object.assign(context, {
    FormData: class { get(name) { return values[name] ?? null; } },
    entryEsText: e => e.esContent, normalizeEsItems: () => [], aiImportIdentityKey: e => e.companyName + e.trackType,
    nextCompanySortOrder: () => 0, getEntryCelebration: () => null, updateEntrySaveButton() {}, resetEntryForm() {},
  });
  Object.assign(state, { editingId: 'a', editingBaseEntry: state.entries[0] });
  Object.assign(context.els, { entryForm: {}, entryDialog: { close() {} } });
  load(context, 'handleEntrySubmit');
  await context.handleEntrySubmit({ preventDefault() {} });
  assert.equal(state.entries[0].interviewNotes, '質問を準備');
});

test('企業詳細を開き直すと保存済みの面接対策メモだけ展開する', () => {
  const field = {};
  const entries = [{ id: 'a', companyName: 'A社', esItems: [], interviewNotes: '' }];
  const context = vm.createContext({
    state: { entries, detailTab: 'basic' },
    els: {
      detailCompanyTitle: {}, detailCompanyMeta: {}, detailMemoInput: {}, detailInterviewNotesInput: {},
      detailEsSearchInput: {}, companyDetailDialog: { showModal() {} }
    },
    document: { querySelector: () => field },
    recordCompanyQuick() {},
    normalizeEntry: e => ({ ...e }), simpleStatus: value => value,
    renderDetailTasks() {}, renderDetailInfoSummary() {}, renderDetailBranches() {},
    renderDetailEsItems() {}, createEsItem: () => ({}), renderTemplateOptions() {}, setDetailTab() {}
  });
  load(context, 'openCompanyDetail');
  context.openCompanyDetail('a');
  assert.equal(field.open, false);
  entries[0].interviewNotes = '面接質問';
  context.openCompanyDetail('a');
  assert.equal(field.open, true);
  assert.equal(context.els.detailInterviewNotesInput.value, '面接質問');
});
