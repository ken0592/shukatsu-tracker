const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../app.js'), 'utf8');
const model = require('../company-groups.js');
const { createStore } = require('../company-pins.js');

const sampleEntries = () => [
  { id: 'a', companyName: 'A社', trackType: '夏インターン', mypageUrl: 'https://example.com/a', mypageId: 'A-ID', memo: 'Aの本文', sortOrder: 0 },
  { id: 'bs', companyName: 'B社', trackType: '夏インターン', mypageUrl: 'https://example.com/b', mypageId: 'SUMMER-ID', memo: '夏の本文', sortOrder: 1 },
  { id: 'bw', companyName: 'Ｂ社', trackType: '冬インターン', mypageUrl: 'https://example.com/b', mypageId: 'WINTER-ID', memo: '冬の本文', sortOrder: 2 }
];

function harness(mode = 'local') {
  const entries = sampleEntries();
  const items = new Map([['shukatsu-tracker-entries', JSON.stringify(entries)], ['shukatsu-tracker-templates', 'ESの本文']]);
  const copies = [], notices = [], usage = [];
  const h = {
    URL,
    companyPinStoragePrefix: 'shukatsu-tracker-company-pin:',
    state: { mode, session: { user: { id: 'owner-A' } }, userScopeVersion: 0, entries, filter: 'all' },
    window: { SHUKATSU_GROUPS: model },
    localStorage: { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value), removeItem: key => items.delete(key) },
    els: { companyList: { innerHTML: '', querySelectorAll: () => [] }, detailInfoSummary: { innerHTML: '' } },
    updateCompanyCards(list, rows) { list.innerHTML = rows.map(row => row.html).join(''); },
    isTrashed: entry => Boolean(entry.deletedAt),
    companyIconMarkup: () => '', trackTag: track => track, companyStatusPicker: () => '', showToast: text => notices.push(text),
    companyPins: { isPending: () => false },
    captureUserScope: () => ({ userId: h.state.session?.user.id || '', version: h.state.userScopeVersion }),
    isCurrentUserScope: scope => scope.userId === (h.state.session?.user.id || '') && scope.version === h.state.userScopeVersion,
    copyTextToClipboard: async value => { copies.push(value); return true; },
    recordCompanyUsage: (id, kind) => usage.push([id, kind]),
    recordCompanyQuick() {},
    simpleStatus: value => value, formatDate: value => value
  };
  vm.createContext(h);
  for (const name of ['escapeHtml', 'escapeAttribute', 'normalizeExternalUrl', 'companyPinStorageKey', 'isCompanyPinned', 'toggleCompanyPin', 'copyCompanyMypageId', 'companyMypageLinks', 'companyResultIds', 'companyResultBadge', 'renderCompanyGroups', 'refreshCompanyPins', 'renderDetailInfoSummary', 'detailInfoItem', 'detailInfoLink', 'detailMypageIdMarkup', 'handleMypageVisit']) {
    const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
    const tail = source.slice(start);
    const end = tail.slice(1).search(/\n(?:async )?function /);
    assert.ok(start >= 0, name);
    vm.runInContext(end < 0 ? tail : tail.slice(0, end + 1), h);
  }
  h.renderCompanyList = () => h.renderCompanyGroups(entries);
  return { h, entries, items, copies, notices, usage };
}

function usageHarness(mode = 'local') {
  const result = harness(mode);
  const { h } = result;
  h.window.SHUKATSU_USAGE = require('../company-usage.js');
  h.state.companyOrderOwner = mode === 'local' ? 'local' : 'cloud:owner-A';
  h.state.companyViewSort = 'frequent';
  h.state.companyUsagePending = false;
  for (const name of ['companyOrderOwner', 'getCompanyUsageScores', 'recordCompanyUsage', 'refreshUsageOrder']) {
    const start = source.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(start >= 0, name);
    const tail = source.slice(start);
    const end = tail.slice(1).search(/\n(?:async )?function /);
    vm.runInContext(end < 0 ? tail : tail.slice(0, end + 1), h);
  }
  return result;
}

test('企業単位の内定・全不採用は選考の絞り込みに左右されず、削除・進捗変更を反映する', () => {
  const { h, entries } = harness();
  const [intern, a, b] = entries;
  intern.status = '採用';
  a.status = '不採用';
  b.trackType = '早期選考';
  b.status = '採用';
  const ids = filter => [...h.companyResultIds(entries, filter)];
  const html = () => { h.renderCompanyGroups([a]); return h.els.companyList.innerHTML; };
  assert.deepEqual(ids('offer'), ['bs', 'bw']);
  assert.deepEqual(ids('rejected'), []);
  assert.equal(h.companyResultIds(entries, '採用'), null);
  assert.match(html(), /data-result="offer"/);
  assert.match(html(), /内定あり/);
  b.status = '選考中';
  assert.match(html(), /一部不採用/);
  assert.deepEqual(ids('offer'), []);
  assert.deepEqual(ids('rejected'), []);
  b.status = '辞退';
  assert.deepEqual(ids('rejected'), []);
  b.deletedAt = 'today';
  assert.deepEqual(ids('rejected'), ['bs']);
  assert.match(html(), /data-result="rejected"/);
  a.status = '気になる';
  assert.doesNotMatch(html(), /data-result|company-result/);
  h.renderCompanyGroups([intern]);
  assert.match(h.els.companyList.innerHTML, /インターン合格/);
  assert.doesNotMatch(h.els.companyList.innerHTML, /内定/);
});

function cloudHarness(remote, options = {}) {
  const result = harness('cloud');
  const { h, items, notices } = result;
  h.companyPins = createStore({
    storage: () => h.localStorage,
    keyOf: model.key,
    read: async owner => [...remote.values()].filter(row => row.user_id === owner).map(row => ({ company_key: row.company_key, pinned: row.pinned })),
    seed: async rows => rows.forEach(row => {
      const key = `${row.user_id}:${row.company_key}`;
      if (!remote.has(key)) remote.set(key, structuredClone(row));
    }),
    write: async row => {
      if (options.writeError) throw options.writeError;
      remote.set(`${row.user_id}:${row.company_key}`, structuredClone(row));
      return { company_key: row.company_key, pinned: row.pinned };
    },
    onChange: () => h.renderCompanyList?.(),
    onError: error => notices.push(error.message)
  });
  return result;
}

test('固定で企業単位の表示順だけ変わり、夏冬・ES・保存済みの順序を変更しない', async () => {
  const { h, entries, items } = harness();
  const before = JSON.stringify(entries), stored = [...items];
  await h.toggleCompanyPin('bw');
  assert.equal(h.isCompanyPinned(entries[1]), true);
  assert.ok(h.els.companyList.innerHTML.indexOf('data-company-id="bs"') < h.els.companyList.innerHTML.indexOf('data-company-id="a"'));
  h.renderCompanyGroups([entries[2]]);
  assert.ok(h.els.companyList.innerHTML.includes('is-pinned'));
  await h.toggleCompanyPin('bs');
  assert.equal(h.isCompanyPinned(entries[2]), false);
  assert.equal(JSON.stringify(entries), before);
  assert.deepEqual([...items], stored);
});

test('クラウドの固定は同じアカウントの端末間で共有し、端末保存に依存しない', async () => {
  const remote = new Map();
  const first = cloudHarness(remote), second = cloudHarness(remote);
  const { h, entries, items } = first;
  const before = JSON.stringify(entries);
  await h.refreshCompanyPins();
  const localSnapshot = [...items];
  h.localStorage.getItem = () => { throw new Error('storage unavailable'); };
  await h.toggleCompanyPin('bw');
  assert.equal(remote.get('owner-A:b社').pinned, true);
  assert.equal(h.isCompanyPinned(entries[1]), true);
  assert.ok(h.els.companyList.innerHTML.includes('is-pinned'));
  assert.equal(JSON.stringify(entries), before);
  assert.deepEqual([...items], localSnapshot);

  await second.h.refreshCompanyPins();
  assert.equal(second.h.isCompanyPinned(second.entries[1]), true);
  second.h.state.session = { user: { id: 'owner-B' } };
  second.h.state.userScopeVersion++;
  await second.h.refreshCompanyPins();
  assert.equal(second.h.isCompanyPinned(second.entries[1]), false);
  assert.equal(remote.get('owner-A:b社').pinned, true);
  second.h.state.session = null;
  assert.equal(second.h.companyPinStorageKey(second.entries[0]), null);
});

test('同期失敗は表示状態を変えず、端末保存の失敗と削除済みカードを守る', async () => {
  const remote = new Map();
  const cloud = cloudHarness(remote, { writeError: new Error('offline') });
  await cloud.h.refreshCompanyPins();
  await cloud.h.toggleCompanyPin('a');
  assert.equal(cloud.h.isCompanyPinned(cloud.entries[0]), false);
  assert.equal(remote.size, 0);

  const local = harness();
  local.h.localStorage.setItem = () => { throw new Error('quota'); };
  await local.h.toggleCompanyPin('a');
  assert.equal(local.h.isCompanyPinned(local.entries[0]), false);
  local.entries[0].deletedAt = 'trash';
  const before = [...local.items];
  await local.h.toggleCompanyPin('a');
  assert.deepEqual([...local.items], before);
});

test('共通URLでも違うIDのコピー先を分け、同じIDならボタンをまとめる', () => {
  const { h, entries } = harness();
  const html = h.companyMypageLinks(entries.slice(1));
  assert.equal((html.match(/<a /g) || []).length, 1);
  assert.ok(html.includes('data-copy-mypage-id="bs"'));
  assert.ok(html.includes('data-copy-mypage-id="bw"'));
  assert.ok(html.includes('夏ID'));
  assert.ok(html.includes('冬ID'));
  assert.ok(!html.includes('SUMMER-ID'));
  assert.equal((h.companyMypageLinks([{ ...entries[1] }, { ...entries[2], mypageId: 'SUMMER-ID' }]).match(/data-copy-mypage-id=/g) || []).length, 1);
  assert.equal(h.companyMypageLinks([{ ...entries[0], mypageId: '', mypageUrl: 'javascript:alert(1)' }]), '');
  assert.ok(h.companyMypageLinks([{ ...entries[0], mypageUrl: '' }]).includes('data-copy-mypage-id="a"'));
});

test('押した選考のIDだけコピーし、保存内容と別アカウントの表示を変えない', async () => {
  const { h, entries, copies, notices, usage } = harness();
  const before = JSON.stringify(entries);
  await h.copyCompanyMypageId('bw');
  assert.deepEqual(copies, ['WINTER-ID']);
  assert.deepEqual(usage, [['bw', 'copy']]);
  assert.equal(JSON.stringify(entries), before);
  entries[2].deletedAt = 'trash';
  await h.copyCompanyMypageId('bw');
  assert.equal(copies.length, 1);
  assert.deepEqual(usage, [['bw', 'copy']], '削除済みの選考は集計しない');
  h.copyTextToClipboard = async () => { h.state.session = null; return true; };
  const count = notices.length;
  await h.copyCompanyMypageId('a');
  assert.equal(notices.length, count);
  assert.deepEqual(usage, [['bw', 'copy']], '別アカウントに切り替わった後は集計しない');
});

test('コピー失敗を集計せず、成功時のみ選考IDと操作種別を記録する', async () => {
  const { h, usage, notices } = harness();
  h.copyTextToClipboard = async () => false;
  await h.copyCompanyMypageId('a');
  assert.deepEqual(usage, []);
  assert.match(notices.at(-1), /コピーできません/);
  h.copyTextToClipboard = async () => true;
  await h.copyCompanyMypageId('a');
  assert.deepEqual(usage, [['a', 'copy']]);
});

test('カードと詳細のマイページだけに選考IDを付け、公式サイトを除外する', () => {
  const { h, entries } = harness();
  const cards = h.companyMypageLinks(entries.slice(1));
  assert.match(cards, /data-visit-mypage="bs"/);
  assert.doesNotMatch(cards, /data-visit-mypage="bw"|data-visit-mypage="[^"]*https/);
  h.renderDetailInfoSummary({ ...entries[1], officialUrl: 'https://example.org/official' });
  const detail = h.els.detailInfoSummary.innerHTML;
  assert.match(detail, /data-visit-mypage="bs"/);
  assert.match(detail, /data-copy-mypage-id="bs"/);
  assert.match(detail, /https:\/\/example\.org\/official/);
  const links = detail.match(/<a\b[^>]*>/g) || [];
  assert.equal(links.length, 2);
  assert.doesNotMatch(links.find(link => link.includes('example.org')), /data-visit-mypage/);
  h.renderDetailInfoSummary({ ...entries[0], mypageUrl: '', mypageId: '' });
  assert.doesNotMatch(h.els.detailInfoSummary.innerHTML, /data-visit-mypage|data-copy-mypage-id/);
});

test('マイページリンクの通常操作と中ボタンだけを選考IDで集計する', () => {
  const { h, usage } = harness();
  const target = { closest: selector => selector === '[data-visit-mypage]' ? { dataset: { visitMypage: 'bs' } } : null };
  h.handleMypageVisit({ type: 'click', target, button: 0, defaultPrevented: false });
  assert.deepEqual(usage, [['bs', 'visit']]);
  h.handleMypageVisit({ type: 'auxclick', target, button: 1, defaultPrevented: false });
  h.handleMypageVisit({ type: 'auxclick', target, button: 2, defaultPrevented: false });
  h.handleMypageVisit({ type: 'click', target, button: 1, defaultPrevented: false });
  h.handleMypageVisit({ type: 'click', target, button: 0, defaultPrevented: true });
  h.handleMypageVisit({ type: 'auxclick', target, button: 1, defaultPrevented: true });
  h.handleMypageVisit({ type: 'click', target: { closest: () => null }, button: 0, defaultPrevented: false });
  assert.deepEqual(usage, [['bs', 'visit'], ['bs', 'visit']]);
});

test('利用履歴は同じ企業の選考を合算し、ゴミ箱を除外して保存する', () => {
  const { h, entries, items } = usageHarness();
  h.recordCompanyUsage('bs', 'copy');
  assert.equal(h.state.companyUsagePending, true);
  h.recordCompanyUsage('bw', 'visit');
  const scores = h.getCompanyUsageScores();
  assert.ok(scores.get('b社') > 1.99 && scores.get('b社') <= 2);
  const raw = items.get(h.window.SHUKATSU_USAGE.storageKey('local'));
  assert.ok(raw);
  assert.doesNotMatch(raw, /SUMMER-ID|WINTER-ID|A-ID|https?:|example\.com/);
  entries[2].deletedAt = 'trash';
  const remaining = h.getCompanyUsageScores().get('b社');
  assert.ok(remaining > 0.99 && remaining <= 1);
  h.state.companyUsagePending = false;
  const before = items.get(h.window.SHUKATSU_USAGE.storageKey('local'));
  h.recordCompanyUsage('bw', 'copy');
  h.recordCompanyUsage('missing', 'visit');
  h.recordCompanyUsage('a', 'invalid');
  assert.equal(h.state.companyUsagePending, false);
  assert.equal(items.get(h.window.SHUKATSU_USAGE.storageKey('local')), before);
});

test('所有者切替中は利用履歴を記録しない', () => {
  const { h, items } = usageHarness('cloud');
  h.window.SHUKATSU_USAGE.record(h.localStorage, 'cloud:owner-B', 'bs', 'visit');
  h.state.session = { user: { id: 'owner-B' } };
  const before = [...items];
  h.recordCompanyUsage('bs', 'visit');
  assert.equal(h.getCompanyUsageScores().size, 0);
  assert.equal(h.state.companyUsagePending, false);
  assert.deepEqual([...items], before);
  h.state.session = null;
  h.recordCompanyUsage('bs', 'copy');
  assert.deepEqual([...items], before);
});

test('操作中は並びを保ち、一覧へ戻ったときだけ既存のカードを移動してフォーカスを戻す', () => {
  const { h, entries } = usageHarness();
  const pinned = { id: 'p', companyName: '固定先' };
  const groups = model.group([pinned, ...entries]);
  groups.forEach((group, index) => { group.pinned = index === 0; });
  h.state.companyUsageGroups = groups;
  const children = groups.map(group => ({ dataset: { companyId: group.entries[0].id } }));
  const focus = { focus() { h.document.activeElement = this; } };
  h.document = { activeElement: focus };
  h.els.companyDetailDialog = { open: true };
  h.arrangeCompanies = { busy: false };
  let moves = 0;
  h.els.companyList = {
    children, contains: el => el === focus,
    insertBefore(card, current) {
      moves++;
      children.splice(children.indexOf(card), 1);
      children.splice(children.indexOf(current), 0, card);
      h.document.activeElement = null;
    }
  };
  h.rankCompanyGroups = input => [...input].sort((a,b) =>
    (h.state.companyUsageScores.get(b.key) || 0) - (h.state.companyUsageScores.get(a.key) || 0));
  h.renderCompanySortNote = h.hideCompanyIconTooltip = () => {};
  h.renderCompanyList = () => assert.fail('企業カードを作り直してはいけない');
  h.recordCompanyUsage('bw', 'copy');
  h.refreshUsageOrder();
  h.els.companyDetailDialog.open = false;
  h.arrangeCompanies.busy = true;
  h.refreshUsageOrder();
  h.arrangeCompanies.busy = false;
  h.document.hidden = true;
  h.refreshUsageOrder();
  assert.equal(moves, 0);
  assert.equal(h.state.companyUsagePending, true);
  h.document.hidden = false;
  h.refreshUsageOrder();
  assert.equal(moves, 1);
  assert.deepEqual(children.map(card => card.dataset.companyId), ['p', 'bs', 'a']);
  assert.equal(h.document.activeElement, focus);
  assert.equal(h.state.companyUsagePending, false);
});
