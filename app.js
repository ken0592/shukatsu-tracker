const storageKey = "shukatsu-tracker-entries";
const templateStorageKey = "shukatsu-tracker-templates";
const storageBackupKey = `${storageKey}-last-good`;
const storagePendingKey = `${storageKey}-pending`;
const templateStorageBackupKey = `${templateStorageKey}-last-good`;
const templateStoragePendingKey = `${templateStorageKey}-pending`;
const mascotPositionKey = "shukatsu-tracker-mascot-position";
const companyPinStoragePrefix = "shukatsu-tracker-company-pin:";
const companyViewModeStorageKey = "shukatsu-tracker-company-view-mode";
const companyViewModes = ["normal", "medium", "compact", "ultra-compact", "icon"];
const detailTabs = ["basic", "es"];
const detailEsModes = ["read", "edit"];
const trashFilterValue = "trash";
const companyNameCollator = new Intl.Collator("ja", {
  usage: "sort",
  sensitivity: "base",
  numeric: true
});
const simpleStatuses = ["気になる", "応募済み", "選考中", "採用", "不採用", "辞退"];
// Accept older records and backups without rewriting their original status.
const activeStatuses = ["気になる", "応募予定", "応募済み", "ES提出済み", "Webテスト", "一次面接", "二次面接", "最終面接", "結果待ち", "選考通過", "インターン選考通過", "インターン参加決定", "選考中"];
const finishedStatuses = ["内定", "落選", "辞退", "参加済み", "採用", "不採用"];
const celebrationStatuses = ["内定", "選考通過", "インターン選考通過", "インターン参加決定", "採用"];
const rejectionStatuses = ["落選", "不採用"];
const initialCalendarDate = new Date();
const trackTypeHints = {
  インターン: "時期が未設定、または夏・秋・冬以外のインターンです。時期が決まっていれば種類を変更できます。",
  夏インターン: "この企業の夏インターンの応募・ES・面接をまとめます。冬インターンは企業内に別の選考として追加できます。",
  秋インターン: "この企業の秋インターンの応募・ES・面接をまとめます。夏・冬の記録と分けて管理できます。",
  冬インターン: "冬インターンの応募・ES・面接をまとめます。夏インターンの記録と分けて管理できます。",
  早期選考: "インターン後など、通常より早く進む本選考です。迷ったら本選考寄りとして扱えば大丈夫です。",
  本選考: "内定に向けた通常選考です。ES締切、Webテスト、面接予定を中心に追います。",
  説明会: "説明会や企業理解イベントを置いておく枠です。応募するならあとで本選考に変えられます。",
  面談: "カジュアル面談や社員面談を置いておく枠です。",
  "OB/OG訪問": "OB/OG訪問の予定やメモを残す枠です。"
};
const trackTypeClassNames = {
  インターン: "intern",
  夏インターン: "intern",
  秋インターン: "intern",
  冬インターン: "intern",
  早期選考: "early",
  本選考: "main",
  説明会: "event",
  面談: "event",
  "OB/OG訪問": "event"
};
const entryMergeFields = [
  { key: "companyName", label: "企業名" },
  { key: "industry", label: "業種" },
  { key: "mypageId", label: "マイページID" },
  { key: "officialUrl", label: "企業公式サイト" },
  { key: "logoUrl", label: "企業アイコン" },
  { key: "trackType", label: "選考の種類" },
  { key: "status", label: "ステータス" },
  { key: "deadline", label: "締切日" },
  { key: "schedule", label: "選考の予定", type: "schedule" },
  { key: "priority", label: "志望度" },
  { key: "mypageUrl", label: "企業マイページ" },
  { key: "esItems", label: "ESの質問・回答", type: "es" },
  { key: "interviewNotes", label: "面接対策メモ", type: "long" },
  { key: "memo", label: "その他メモ", type: "long" },
  { key: "deletedAt", label: "ゴミ箱の状態", type: "trash" }
];
const quoteMonthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const quoteEntries = window.SHUKATSU_DAILY_QUOTES || [];
const dailyQuotes = buildDailyQuotes();
const defaultMascotImage = "./assets/buddy-winter.png";

ensureMascotDom();

const appConfig = window.SHUKATSU_CONFIG || {};
const localAi = window.SHUKATSU_AI || null;
const localCsv = window.SHUKATSU_CSV || null;
const hasCloudConfig = Boolean(appConfig.supabaseUrl && appConfig.supabaseAnonKey && window.supabase);
const supabaseClient = hasCloudConfig
  ? window.supabase.createClient(appConfig.supabaseUrl, appConfig.supabaseAnonKey)
  : null;

let companyQuick = null;

const state = {
  entries: [],
  bulkIcons: null,
  summerMigration: null,
  pendingStatusChanges: new Set(),
  templates: [],
  filter: "all",
  archiveView: false,
  archive: { ids: new Set(), count: 0, rejected: [] },
  archivePrompt: null,
  archiveSaving: false,
  archiveSelection: null,
  companyRefreshPending: false,
  searchQuery: "",
  searchNamesOnly: false,
  statusFilter: "all",
  companySort: "name",
  companyViewSort: "",
  companyUsageScores: null,
  companyUsageGroups: null,
  companyUsagePending: false,
  companyOrderOwner: null,
  companyOrderIds: [],
  deadlineFilter: "all",
  priorityFilter: "all",
  companyViewMode: companyViewModes.includes(localStorage.getItem(companyViewModeStorageKey))
    ? localStorage.getItem(companyViewModeStorageKey)
    : "normal",
  actionScope: "",
  agendaExpanded: false,
  selectedDay: "",
  todayKey: toDateInputValue(initialCalendarDate),
  mode: hasCloudConfig ? "cloud" : "local",
  session: null,
  userScopeVersion: 0,
  loading: true,
  cloudRequestId: 0,
  cloudLoadError: "",
  cloudSortOrderAvailable: true,
  cloudTemplateSortOrderAvailable: true,
  cloudDeletedAtAvailable: false,
  cloudDeletedAtWarningShown: false,
  editingId: null,
  editingBaseEntry: null,
  entryFormSnapshot: null,
  entryDraft: null,
  entryDraftKind: null,
  entryImportConflictDetails: [],
  entryImportReviewKey: "",
  entryImportValueApplied: false,
  entrySavePending: false,
  detailEditingId: null,
  detailBaseEntry: null,
  detailSavePending: false,
  detailTab: "basic",
  detailEsMode: "read",
  pendingEntryConflict: null,
  trashDeletePending: false,
  pendingSelectionChanges: new Set(),
  selectionDeletePrompt: null,
  editingTemplateId: null,
  aiCards: [],
  aiCsvCards: [],
  aiImageCards: [],
  aiCsvFileCount: 0,
  aiLoadedText: "",
  aiImportFileNames: [],
  aiImportWarnings: [],
  aiReviewedConflictKeys: new Set(),
  aiFileReadPending: false,
  aiFileReadRequestId: 0,
  aiGeneratePending: false,
  aiGenerateRequestId: 0,
  aiReturnAfterCelebration: false,
  calendarYear: initialCalendarDate.getFullYear(),
  calendarMonth: initialCalendarDate.getMonth()
};

const els = {
  openFormButton: document.querySelector("#openFormButton"),
  moreActions: document.querySelector("#moreActions"),
  openAiImportButton: document.querySelector("#openAiImportButton"),
  aiImportDialog: document.querySelector("#aiImportDialog"),
  aiImportForm: document.querySelector("#aiImportForm"),
  closeAiImportButton: document.querySelector("#closeAiImportButton"),
  clearAiImportButton: document.querySelector("#clearAiImportButton"),
  aiTarget: document.querySelector("#aiTarget"),
  aiCharCount: document.querySelector("#aiCharCount"),
  aiMemoInput: document.querySelector("#aiMemoInput"),
  selectAiMemoFileButton: document.querySelector("#selectAiMemoFileButton"),
  aiMemoFileInput: document.querySelector("#aiMemoFileInput"),
  aiMemoFileName: document.querySelector("#aiMemoFileName"),
  aiImportNotice: document.querySelector("#aiImportNotice"),
  aiPrivacySummary: document.querySelector("#aiPrivacySummary"),
  aiRedactedPreview: document.querySelector("#aiRedactedPreview"),
  aiConnectionStatus: document.querySelector("#aiConnectionStatus"),
  aiImportError: document.querySelector("#aiImportError"),
  aiResultStatus: document.querySelector("#aiResultStatus"),
  aiResultList: document.querySelector("#aiResultList"),
  generateAiCardsButton: document.querySelector("#generateAiCardsButton"),
  closeFormButton: document.querySelector("#closeFormButton"),
  deleteEntryButton: document.querySelector("#deleteEntryButton"),
  signOutButton: document.querySelector("#signOutButton"),
  signInButton: document.querySelector("#signInButton"),
  signUpButton: document.querySelector("#signUpButton"),
  refreshButton: document.querySelector("#refreshButton"),
  importLocalButton: document.querySelector("#importLocalButton"),
  exportBackupButton: document.querySelector("#exportBackupButton"),
  importBackupButton: document.querySelector("#importBackupButton"),
  importBackupInput: document.querySelector("#importBackupInput"),
  authForm: document.querySelector("#authForm"),
  authPanel: document.querySelector("#authPanel"),
  accountPanel: document.querySelector("#accountPanel"),
  localPanel: document.querySelector("#localPanel"),
  appContent: document.querySelector("#appContent"),
  dailyQuote: document.querySelector("#dailyQuote"),
  authEmailInput: document.querySelector("#authEmailInput"),
  authPasswordInput: document.querySelector("#authPasswordInput"),
  authMessage: document.querySelector("#authMessage"),
  userEmailLabel: document.querySelector("#userEmailLabel"),
  syncStatus: document.querySelector("#syncStatus"),
  entryDialog: document.querySelector("#entryDialog"),
  entryForm: document.querySelector("#entryForm"),
  entryFormTitle: document.querySelector("#entryFormTitle"),
  entryImportConflictNotice: document.querySelector("#entryImportConflictNotice"),
  saveEntryButton: document.querySelector("#saveEntryButton"),
  companyDetailDialog: document.querySelector("#companyDetailDialog"),
  companyDetailForm: document.querySelector("#companyDetailForm"),
  closeDetailButton: document.querySelector("#closeDetailButton"),
  detailCompanyTitle: document.querySelector("#detailCompanyTitle"),
  detailCompanyMeta: document.querySelector("#detailCompanyMeta"),
  detailTabs: document.querySelectorAll("[data-detail-tab]"),
  detailEsModeButtons: document.querySelectorAll("[data-es-mode]"),
  detailPanels: document.querySelectorAll("[data-detail-panel]"),
  detailTabPanels: document.querySelector("#detailTabPanels"),
  detailInfoSummary: document.querySelector("#detailInfoSummary"),
  detailEsList: document.querySelector("#detailEsList"),
  addEsItemButton: document.querySelector("#addEsItemButton"),
  detailTemplateSelect: document.querySelector("#detailTemplateSelect"),
  insertTemplateButton: document.querySelector("#insertTemplateButton"),
  copyTemplateButton: document.querySelector("#copyTemplateButton"),
  detailEsSearchInput: document.querySelector("#detailEsSearchInput"),
  detailTasks: document.querySelector("#detailTasks"),
  detailInterviewNotesInput: document.querySelector("#detailInterviewNotesInput"),
  detailMemoInput: document.querySelector("#detailMemoInput"),
  openBasicEditButton: document.querySelector("#openBasicEditButton"),
  saveDetailButton: document.querySelector("#saveDetailButton"),
  saveConflictDialog: document.querySelector("#saveConflictDialog"),
  saveConflictForm: document.querySelector("#saveConflictForm"),
  saveConflictList: document.querySelector("#saveConflictList"),
  closeConflictButton: document.querySelector("#closeConflictButton"),
  cancelConflictButton: document.querySelector("#cancelConflictButton"),
  resolveConflictButton: document.querySelector("#resolveConflictButton"),
  templateDialog: document.querySelector("#templateDialog"),
  templateDialogTitle: document.querySelector("#templateDialogTitle"),
  templateForm: document.querySelector("#templateForm"),
  templateKindInput: document.querySelector("#templateKindInput"),
  templateTitleInput: document.querySelector("#templateTitleInput"),
  templateBodyInput: document.querySelector("#templateBodyInput"),
  templateBodyCount: document.querySelector("#templateBodyCount"),
  resetTemplateButton: document.querySelector("#resetTemplateButton"),
  saveTemplateButton: document.querySelector("#saveTemplateButton"),
  templateList: document.querySelector("#templateList"),
  emptyTrashButton: document.querySelector("#emptyTrashButton"),
  bulkIconControls: document.querySelector("#bulkIconControls"),
  bulkIconButton: document.querySelector("#bulkIconButton"),
  bulkIconAiOption: document.querySelector("#bulkIconAiOption"),
  bulkIconAi: document.querySelector("#bulkIconAi"),
  cancelBulkIconButton: document.querySelector("#cancelBulkIconButton"),
  bulkIconStatus: document.querySelector("#bulkIconStatus"),
  companyList: document.querySelector("#companyList"),
  companyResultCount: document.querySelector("#companyResultCount"),
  companySortInput: document.querySelector("#companySortInput"),
  companySortNote: document.querySelector("#companySortNote"),
  restoreCompanySort: document.querySelector("#restoreCompanySort"),
  statusFilterInput: document.querySelector("#statusFilterInput"),
  toggleFilters: document.querySelector("#toggleFilters"),
  companyFilters: document.querySelector("#companyFilters"),
  listNotice: document.querySelector("#listNotice"),
  activeCompanyFilters: document.querySelector("#activeCompanyFilters"),
  searchNamesOnly: document.querySelector("#searchNamesOnly"),
  otherCompanyMatches: document.querySelector("#otherCompanyMatches"),
  clearListNotice: document.querySelector("#clearListNotice"),
  agendaDate: document.querySelector("#agendaDate"),
  agendaButtons: document.querySelectorAll("[data-agenda]"),
  agendaList: document.querySelector("#agendaList"),
  agendaMore: document.querySelector("#agendaMore"),
  calendarDayList: document.querySelector("#calendarDayList"),
  calendarGrid: document.querySelector("#calendarGrid"),
  calendarMonthLabel: document.querySelector("#calendarMonthLabel"),
  prevCalendarButton: document.querySelector("#prevCalendarButton"),
  nextCalendarButton: document.querySelector("#nextCalendarButton"),
  todayCalendarButton: document.querySelector("#todayCalendarButton"),
  companySearchInput: document.querySelector("#companySearchInput"),
  deadlineFilterInput: document.querySelector("#deadlineFilterInput"),
  priorityFilterInput: document.querySelector("#priorityFilterInput"),
  trackTypeInput: document.querySelector("#trackTypeInput"),
  trackTypeHint: document.querySelector("#trackTypeHint"),
  clearFiltersButton: document.querySelector("#clearFiltersButton"),
  toggleArchive: document.querySelector("#toggleArchive"),
  selectCompanies: document.querySelector("#selectCompanies"),
  archiveSelectionBar: document.querySelector("#archiveSelectionBar"),
  selectVisibleCompanies: document.querySelector("#selectVisibleCompanies"),
  cancelCompanySelection: document.querySelector("#cancelCompanySelection"),
  moveSelectedCompanies: document.querySelector("#moveSelectedCompanies"),
  archiveCompany: document.querySelector("#archiveCompany"),
  archiveRejected: document.querySelector("#archiveRejected"),
  archiveDialog: document.querySelector("#archiveDialog"),
  filterButtons: document.querySelectorAll(".filter-button"),
  viewModeButtons: document.querySelectorAll(".view-button"),
  mascot: document.querySelector("#mascot"),
  mascotBubble: document.querySelector("#mascotBubble"),
  celebrationOverlay: document.querySelector("#celebrationOverlay"),
  celebrationConfetti: document.querySelector("#celebrationConfetti"),
  celebrationEyebrow: document.querySelector("#celebrationEyebrow"),
  celebrationTitle: document.querySelector("#celebrationTitle"),
  celebrationMessage: document.querySelector("#celebrationMessage"),
  closeCelebrationButton: document.querySelector("#closeCelebrationButton"),
  mascotHelpPanel: document.querySelector("#mascotHelpPanel"),
  closeMascotHelpButton: document.querySelector("#closeMascotHelpButton"),
  mascotOrganize: document.querySelector("#mascotOrganize"),
  mascotAgenda: document.querySelector("#mascotAgenda"),
  mascotDay: document.querySelector("#mascotDay"),
  deleteBranchButton: document.querySelector("#deleteBranchButton"),
  deleteSelectionDialog: document.querySelector("#deleteSelectionDialog"),
  deleteSelectionTarget: document.querySelector("#deleteSelectionTarget"),
  deleteSelectionNote: document.querySelector("#deleteSelectionNote"),
  cancelDeleteSelectionButton: document.querySelector("#cancelDeleteSelectionButton"),
  addBranchDialog: document.querySelector("#addBranchDialog"),
  addBranchTitle: document.querySelector("#addBranchTitle"),
  addBranchChoices: document.querySelector("#addBranchChoices"),
  detailBranchNavigation: document.querySelector("#detailBranchNavigation"),
  legacySummerControls: document.querySelector("#legacySummerControls"),
  moveLegacySummerButton: document.querySelector("#moveLegacySummerButton"),
  legacySummerStatus: document.querySelector("#legacySummerStatus"),
  toast: document.querySelector("#toast")
};

const mascotState = {
  x: 28,
  y: 140,

  bubbleTimer: null,
  celebrationTimer: null,
  isDragging: false,
  didDrag: false,
  dragGripX: 0,
  dragGripY: 0,
  dragOffsetX: 0,
  dragOffsetY: 0,
  dragStartX: 0,
  dragStartY: 0,
  hasCustomPosition: false
};

const esDragState = {
  card: null,
  placeholder: null,
  pointerId: null,
  startX: 0,
  startY: 0,
  dragOffsetX: 0,
  dragOffsetY: 0,
  longPressTimer: null,
  isDragging: false
};

const arrangeCompanies = window.SHUKATSU_ARRANGE.mount({
  list: els.companyList,
  start: document.querySelector("#arrangeCompanies"),
  bar: document.querySelector("#arrangeBar"),
  save: saveCompanyPlacement,
  onEnd() {
    if (state.companyRefreshPending) render();
    renderCompanySortNote();
    void refreshCompanyLayout();
  }
});
const hideCompanyIconTooltip = bindCompanyIconTooltip(els.companyList, document.querySelector("#companyIconTooltip"));

const layoutNotice = document.querySelector("#companyLayoutNotice");
const companyLayoutSync = window.SHUKATSU_LAYOUT.createStore({
  storage: localStorage,
  read: readCloudCompanyLayout,
  put: putCloudCompanyLayout,
  token: createId,
  busy: () => arrangeCompanies.busy,
  apply: applyCloudCompanyLayout,
  status: renderCompanyLayoutStatus
});

const templateDragState = {
  card: null,
  placeholder: null,
  pointerId: null,
  startX: 0,
  startY: 0,
  dragOffsetX: 0,
  dragOffsetY: 0,
  longPressTimer: null,
  isDragging: false
};

const detailSwipeState = {
  pointerId: null,
  startX: 0,
  startY: 0
};

const scratchpad = window.SHUKATSU_SCRATCHPAD?.mount();
const labRoom = window.SHUKATSU_LAB_ROOM?.mount({
  client: supabaseClient,
  entries: () => state.entries,
  simpleStatus,
  shareSource(selectedOnly) {
    if (state.loading || state.cloudLoadError || state.pendingStatusChanges.size) return null;
    if (!selectedOnly) return { entries: activeEntries() };
    const selection = state.archiveSelection;
    if (!selection?.keys.size || archiveUnavailable()) return null;
    const groups = archiveTargets("", selection.keys);
    const visible = new Set(selection.buttons.map(button => button.dataset.selectCompany));
    return {
      entries: groups.flatMap(group => group.entries),
      hiddenCount: groups.filter(group => !visible.has(group.key)).length
    };
  },
  finishSelection: endArchiveSelection
});
state.personalSync = window.SHUKATSU_PERSONAL_SYNC?.createStore({
  storage: () => window.localStorage,
  db: supabaseClient && window.SHUKATSU_PERSONAL_DB?.create(supabaseClient),
  quick: window.SHUKATSU_QUICK,
  drafts: window.SHUKATSU_ES_DRAFTS,
  usage: window.SHUKATSU_USAGE,
  onUsage(received) {
    if (els.moreActions.open) updateCompanyUsageControls();
    if (!received || state.loading || state.companyOrderOwner !== companyOrderOwner()) return;
    companyQuick?.sync();
    if (state.companyUsageScores) {
      state.companyUsagePending = true;
      if (!state.archiveSelection && !els.companyList.matches(":hover")) refreshUsageOrder();
    }
  },
  onQuick: () => companyQuick?.refresh()
});
const companyArchive = window.SHUKATSU_ARCHIVE.createStore({
  storage: () => window.localStorage,
  client: () => supabaseClient,
  onChange() {
    if (arrangeCompanies.editing) state.companyRefreshPending = true;
    else if (!state.loading) render();
  }
});
const companyPins = window.SHUKATSU_PINS.createStore({
  storage: () => window.localStorage,
  keyOf: (entry) => window.SHUKATSU_GROUPS.key(entry) || entry.id,
  read: readCloudCompanyPins,
  seed: seedCloudCompanyPins,
  write: writeCloudCompanyPin,
  onChange() {
    if (arrangeCompanies.editing) state.companyRefreshPending = true;
    else if (!state.loading && state.session) renderCompanyList();
  },
  onError: (error) => showToast(["42P01", "PGRST205"].includes(error?.code)
    ? "ピンの端末間同期にはSupabaseのSQL更新が必要です。今のピンはこの端末に残っています。"
    : "ピンを同期できませんでした。接続を確認して、もう一度お試しください。")
});

window.CareerAI?.configure(() => state.session);
const privacySettings = window.SHUKATSU_PRIVACY?.mount({
  client: supabaseClient, personal: state.personalSync, notify: showToast,
  async syncForLogout() {
    window.SHUKATSU_ES_DRAFTS?.entry.flush();
    window.SHUKATSU_ES_DRAFTS?.detail.flush();
    await Promise.all([state.personalSync?.refresh(), companyArchive.refresh(), refreshCompanyLayout(), refreshCompanyPins()]);
  },
  canClear(owner) {
    return owner === companyOrderOwner() && !state.loading && !state.cloudLoadError
      && !state.entrySavePending && !state.detailSavePending && !state.pendingEntryConflict
      && !state.pendingStatusChanges.size && !state.pendingSelectionChanges.size && !state.archiveSaving
      && !state.bulkIcons?.running && !arrangeCompanies.busy && companyLayoutSync.canClear(owner)
      && layoutNotice.hidden && companyArchive.mode === "cloud" && !companyArchive.busy && scratchpad?.canClear();
  }
});
window.addEventListener("shukatsu-ai-privacy", renderBulkIcons);
window.receiveImageCards = cards => {
  if (state.aiGeneratePending || state.aiFileReadPending) throw Error("ほかの読み込みが終わるまでお待ちください。");
  const incoming = localAi.sanitizeCards(cards);
  if (!incoming.length) throw Error("有効な企業名が見つかりませんでした。");
  state.aiImageCards = consolidateAiImportCards([...state.aiImageCards, ...incoming]);
  state.aiCards = consolidateAiImportCards([...state.aiCards, ...incoming]);
  setAiConnectionStatus("画像を解析済み", "connected");
  setAiImportNotice("画像から読み取りました。似た漢字や小さな文字を読み違えることがあります。会社名、日時、選考結果を確認し、必要なカードを開いて保存してください。");
  if (!els.aiImportDialog.open) openAiImportDialog({focusResults:true});
  else {
    setAiImportError("");
    renderAiCards();
    els.aiResultList.querySelector("[data-ai-card-index]:not(:disabled)")?.focus();
  }
};

bindEvents();
init();

function bindEvents() {
  document.querySelector("#operationUndoButton").addEventListener("click", () => void runOperationUndo());
  document.querySelector("#operationUndoDismiss").addEventListener("click", clearOperationUndo);
  bindCompanyUsageControls();
  bindCompanyQuick();
  document.addEventListener("click", handleMypageVisit);
  document.addEventListener("auxclick", handleMypageVisit);
  window.addEventListener("focus", refreshUsageOrder);
  document.addEventListener("visibilitychange", refreshUsageOrder);
  els.companyDetailDialog.addEventListener("close", refreshUsageOrder);
  els.companyList.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse" && !event.buttons) refreshUsageOrder();
  });
  document.addEventListener("click", event => {
    if (!els.moreActions.contains(event.target)) els.moreActions.open = false;
  });
  els.moreActions.addEventListener("keydown", event => {
    if (event.key === "Escape" && els.moreActions.open) {
      event.preventDefault();
      event.stopPropagation();
      els.moreActions.open = false;
      els.moreActions.querySelector("summary").focus();
    }
  });
  layoutNotice.addEventListener("click", event => {
    const action = event.target.closest("[data-layout]")?.dataset.layout;
    if (action === "retry") void refreshCompanyLayout();
    else if (action) void companyLayoutSync.choose(action);
  });
  window.addEventListener("storage", event => {
    state.personalSync?.storageChanged(event.key);
    const owner = companyOrderOwner();
    if (owner && (event.key === null || event.key === companyArchive.storageKey(owner))) {
      if (companyArchive.mode === "cloud") void companyArchive.refresh();
      else companyArchive.reloadLocal();
    }
    if (owner && event.key === window.SHUKATSU_USAGE.storageKey(owner)) {
      if (state.companyUsageScores) state.companyUsagePending = true;
      if (els.moreActions.open) updateCompanyUsageControls();
    }
    if (owner && (event.key === null || event.key === companyViewSortKey(owner)) && !arrangeCompanies.busy) {
      state.companyViewSort = readCompanyViewSort(owner);
      els.companySortInput.value = state.companyViewSort || state.companySort;
      renderCompanyList();
    }
    if (event.key === null || event.key === window.SHUKATSU_ORDER.storageKey(companyOrderOwner())) {
      if (state.mode === "cloud") companyLayoutSync.storageChanged();
      else {
        loadCompanyOrder();
        renderCompanyList();
      }
    }
    if (event.key === null || event.key.startsWith(companyPinStoragePrefix)) {
      if (state.mode === "cloud") void refreshCompanyPins();
      else renderCompanyList();
    }
  });
  const refreshDashboard = () => {
    refreshLocalDate();
    void state.personalSync?.refresh();
    void refreshCompanyPins();
    void refreshCompanyLayout();
    if (!arrangeCompanies.busy && !state.loading && !state.archivePrompt) void companyArchive.refresh();
  };
  window.addEventListener("focus", refreshDashboard);
  window.addEventListener("online", refreshDashboard);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshDashboard();
    else if (state.session) {
      // Commit the last keystrokes before the browser suspends timers.
      window.SHUKATSU_ES_DRAFTS?.entry.flush();
      window.SHUKATSU_ES_DRAFTS?.detail.flush();
      void state.personalSync?.refresh(false);
    }
  });
  window.setInterval(() => {
    if (document.visibilityState === "visible") refreshDashboard();
  }, 15000);
  document.querySelector("#closeAddBranchButton").addEventListener("click", () => els.addBranchDialog.close());
  els.moveLegacySummerButton.addEventListener("click", handleSummerMigration);
  els.bulkIconButton.addEventListener("click", handleBulkIcons);
  els.cancelBulkIconButton.addEventListener("click", () => {
    state.bulkIcons?.controller.abort();
    renderBulkIcons();
  });
  state.iconPicker = window.SHUKATSU_ICONS?.createPicker({
    form: els.entryForm,
    panel: document.querySelector("#companyIconCandidates"),
    queryInput: document.querySelector("#companyIconQuery"),
    summary: document.querySelector("#companyIconSummary"),
    aiPanel: document.querySelector("#companyIconAi"),
    getSuggestAliases: iconAliasSearch,
    button: document.querySelector("#findCompanyIconButton")
  });
  document.querySelector("#openAiImage").addEventListener("click", () => {
    if (!state.aiGeneratePending && !state.aiFileReadPending) window.AiImage.open();
  });
  els.aiTarget.addEventListener("change", updateAiInput);
  els.openAiImportButton.addEventListener("click", () => openAiImportDialog());
  els.closeAiImportButton.addEventListener("click", () => closeAiImportDialog(false));
  els.clearAiImportButton.addEventListener("click", clearAiImportData);
  els.aiImportDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeAiImportDialog(false);
  });
  els.aiImportForm.addEventListener("submit", handleAiGenerate);
  els.aiMemoInput.addEventListener("input", updateAiInput);
  els.selectAiMemoFileButton.addEventListener("click", () => {
    els.aiMemoFileInput.value = "";
    els.aiMemoFileInput.click();
  });
  els.aiMemoFileInput.addEventListener("change", handleAiMemoFile);
  els.aiResultList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-ai-card-index]");
    if (button) openAiCardDraft(Number(button.dataset.aiCardIndex));
  });

  els.openFormButton.addEventListener("click", () => {
    if (state.mode === "cloud" && !state.session) {
      showToast("ログインすると追加できます。");
      return;
    }

    openEntryDialog();
  });

  els.closeFormButton.addEventListener("click", closeEntryFormDialog);
  els.entryDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeEntryFormDialog();
  });

  els.deleteBranchButton.addEventListener("click", () => { if (state.detailEditingId) void handleDeleteEntry(state.detailEditingId); });
  els.cancelDeleteSelectionButton.addEventListener("click", () => finishSelectionDeletePrompt(false));
  document.querySelector("#confirmDeleteSelectionButton").addEventListener("click", () => finishSelectionDeletePrompt(true));
  els.deleteSelectionDialog.addEventListener("cancel", event => { event.preventDefault(); finishSelectionDeletePrompt(false); });
  els.deleteSelectionDialog.addEventListener("close", () => { if (state.selectionDeletePrompt) finishSelectionDeletePrompt(false); });
  els.deleteEntryButton.addEventListener("click", () => {
    if (state.editingId) handleDeleteEntry(state.editingId);
  });
  els.entryForm.addEventListener("submit", handleEntrySubmit);
  els.entryForm.addEventListener("invalid", event => {
    const section = event.target.closest("details");
    if (section) section.open = true;
  }, true);
  window.addEventListener("beforeunload", event => {
    if (hasUnsavedSelectionDetails(state.detailEditingId) || hasUnsavedEntryForm()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  els.entryImportConflictNotice.addEventListener("click", handleImportConflictValueChoice);
  els.authForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!els.signInButton.disabled) void handleSignIn();
  });
  els.signUpButton.addEventListener("click", handleSignUp);
  els.signOutButton.addEventListener("click", handleSignOut);
  els.refreshButton.addEventListener("click", loadCloudData);
  els.importLocalButton.addEventListener("click", handleImportLocalEntries);
  els.exportBackupButton.addEventListener("click", handleExportBackup);
  els.importBackupButton.addEventListener("click", () => els.importBackupInput.click());
  els.importBackupInput.addEventListener("change", handleImportBackup);
  els.mascot.addEventListener("click", () => {
    if (mascotState.didDrag) {
      mascotState.didDrag = false;
      return;
    }
    if (els.mascotHelpPanel.hidden) openMascotHelp();
    else closeMascotHelp();
  });
  els.closeMascotHelpButton.addEventListener("click", closeMascotHelp);
  els.mascotOrganize.addEventListener("click", () => {
    closeMascotHelp();
    openAiImportDialog();
  });
  els.mascotHelpPanel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMascotHelp();
  });
  els.mascotAgenda.addEventListener("click", (event) => {
    const item = event.target.closest("[data-agenda-entry]");
    if (!item) return;
    closeMascotHelp();
    openCompanyDetail(item.dataset.agendaEntry);
    setDetailTab("basic");
  });
  els.detailMemoInput.addEventListener("input", renderDetailTasks);
  els.detailTasks.addEventListener("change", (event) => {
    const check = event.target.closest("[data-task-line]");
    if (!check) return;
    const index = Number(check.dataset.taskLine);
    els.detailMemoInput.value = SHUKATSU_ORGANIZER.toggleTask(els.detailMemoInput.value, index, check.checked);
    renderDetailTasks();
    els.detailTasks.querySelector(`[data-task-line="${index}"]`)?.focus({ preventScroll: true });
  });
  els.closeCelebrationButton.addEventListener("click", closeCelebration);
  els.celebrationOverlay.addEventListener("click", (event) => {
    if (event.target === els.celebrationOverlay) closeCelebration();
  });
  els.closeDetailButton.addEventListener("click", () => closeCompanyDetail());
  els.companyDetailDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeCompanyDetail();
  });
  els.companyDetailForm.addEventListener("submit", handleDetailSubmit);
  els.detailTabs.forEach((tab) => {
    tab.addEventListener("click", () => setDetailTab(tab.dataset.detailTab));
    tab.addEventListener("keydown", handleDetailTabKeydown);
  });
  els.detailEsModeButtons.forEach((button) => {
    button.addEventListener("click", () => setDetailEsMode(button.dataset.esMode));
  });
  els.detailTabPanels.addEventListener("pointerdown", handleDetailSwipePointerDown);
  els.detailTabPanels.addEventListener("pointerup", handleDetailSwipePointerUp);
  els.detailTabPanels.addEventListener("pointercancel", resetDetailSwipe);
  els.addEsItemButton.addEventListener("click", () => addDetailEsItem());
  els.insertTemplateButton.addEventListener("click", insertSelectedTemplateIntoDetail);
  els.copyTemplateButton.addEventListener("click", copySelectedTemplate);
  els.openBasicEditButton.addEventListener("click", handleOpenBasicEditFromDetail);
  els.saveConflictForm.addEventListener("submit", handleConflictSubmit);
  els.closeConflictButton.addEventListener("click", cancelEntryConflict);
  els.cancelConflictButton.addEventListener("click", cancelEntryConflict);
  els.saveConflictDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    cancelEntryConflict();
  });
  els.detailEsList.addEventListener("input", handleDetailEsInput);
  els.detailEsList.addEventListener("click", (event) => {
    const variantTab = event.target.closest("[data-es-variant-tab]");
    if (variantTab) {
      selectEsVariant(variantTab.closest(".es-editor-card"), variantTab.dataset.esVariantTab);
      return;
    }

    const addVariantButton = event.target.closest("[data-es-add-variant]");
    if (addVariantButton) {
      addEsVariant(addVariantButton.closest(".es-editor-card"));
      return;
    }

    const deleteVariantButton = event.target.closest("[data-es-delete-variant]");
    if (deleteVariantButton) {
      deleteEsVariant(deleteVariantButton.closest(".es-editor-card"));
      return;
    }

    const insertCardTemplateButton = event.target.closest("[data-es-insert-template]");
    if (insertCardTemplateButton) {
      insertTemplateIntoEsVariant(insertCardTemplateButton.closest("[data-es-variant-id]"));
      return;
    }

    const copyCardTemplateButton = event.target.closest("[data-es-copy-template]");
    if (copyCardTemplateButton) {
      copyTemplateFromEsVariant(copyCardTemplateButton.closest("[data-es-variant-id]"));
      return;
    }

    const copyAnswerButton = event.target.closest("[data-es-copy-answer]");
    if (copyAnswerButton) {
      copyEsAnswer(copyAnswerButton.closest("[data-es-read-answer]"));
      return;
    }

    const editCardButton = event.target.closest("[data-es-edit-card]");
    if (editCardButton) {
      const card = editCardButton.closest(".es-editor-card");
      setDetailEsMode("edit");
      setEsCardExpanded(card, true);
      card?.querySelector("[data-es-question], [data-es-answer]")?.focus();
      return;
    }

    const toggleButton = event.target.closest("[data-es-toggle]");
    if (toggleButton) {
      if (state.detailEsMode === "read") return;
      toggleEsCard(toggleButton.closest(".es-editor-card"));
      return;
    }

    const deleteButton = event.target.closest("[data-es-delete]");
    if (!deleteButton) return;
    const card = deleteButton.closest(".es-editor-card");
    card?.remove();
    ensureDetailHasEsItem();
    updateDetailEsCharCounts();
  });
  els.detailEsList.addEventListener("pointerdown", handleEsReorderPointerDown);
  els.detailEsList.addEventListener("pointermove", handleEsReorderPointerMove);
  els.detailEsList.addEventListener("pointerup", finishEsReorder);
  els.detailEsList.addEventListener("pointercancel", cancelEsReorder);
  els.detailEsSearchInput.addEventListener("input", filterDetailEsCards);
  els.companyList.addEventListener("change", (event) => {
    if (event.target.matches("[data-company-status]")) void handleCompanyStatusChange(event.target);
  });
  document.querySelector("#openTemplateButton").addEventListener("click", openTemplateEditor);
  document.querySelector("#closeTemplateButton").addEventListener("click", () => els.templateDialog.close());
  els.templateForm.addEventListener("submit", handleTemplateSubmit);
  els.templateBodyInput.addEventListener("input", updateTemplateBodyCount);
  els.resetTemplateButton.addEventListener("click", resetTemplateForm);
  els.templateList.addEventListener("pointerdown", handleTemplateReorderPointerDown);
  els.templateList.addEventListener("pointermove", handleTemplateReorderPointerMove);
  els.templateList.addEventListener("pointerup", finishTemplateReorder);
  els.templateList.addEventListener("pointercancel", cancelTemplateReorder);
  els.prevCalendarButton.addEventListener("click", () => moveCalendarMonth(-1));
  els.nextCalendarButton.addEventListener("click", () => moveCalendarMonth(1));
  els.todayCalendarButton.addEventListener("click", resetCalendarMonth);
  bindCalendarMonthPicker();
  els.calendarGrid.addEventListener("keydown", handleCalendarKeydown);
  els.calendarGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-calendar-day]");
    if (!button) return;
    const date = button.dataset.calendarDay;
    state.selectedDay = state.selectedDay === date ? "" : date;
    renderCalendarDay(undefined, date);
    if (state.selectedDay) els.calendarDayList.scrollIntoView({ block: "nearest" });
  });
  els.agendaButtons.forEach(button => button.addEventListener("click", () => {
    state.actionScope = button.dataset.agenda;
    state.agendaExpanded = false;
    renderAgenda();
  }));
  els.agendaMore.addEventListener("click", () => {
    state.agendaExpanded = !state.agendaExpanded;
    renderAgenda();
    if (!state.agendaExpanded) els.agendaMore.scrollIntoView({ block: "nearest" });
  });
  els.toggleFilters.addEventListener("click", () => {
    const expanded = els.companyFilters.classList.toggle("expanded");
    els.toggleFilters.setAttribute("aria-expanded", String(expanded));
  });
  els.statusFilterInput.addEventListener("change", () => {
    state.statusFilter = els.statusFilterInput.value;
    renderCompanyList();
  });
  els.companySortInput.addEventListener("change", () => selectCompanySort(els.companySortInput.value));
  els.restoreCompanySort.addEventListener("click", () => {
    setCompanyViewSort("");
    renderCompanyList();
    els.companySortInput.focus({ preventScroll: true });
  });
  els.clearListNotice.addEventListener("click", event => {
    clearCompanyFilters();
    if (!event.detail) els.companySearchInput.focus();
  });
  els.activeCompanyFilters.addEventListener("click", event => {
    const button = event.target.closest("[data-clear-filter]");
    if (!button) return;
    clearCompanyFilter(button.dataset.clearFilter);
    if (!event.detail) {
      const next = els.activeCompanyFilters.querySelector("button") || els.companySearchInput;
      next.focus();
    }
  });
  els.searchNamesOnly.addEventListener("click", () => {
    state.searchNamesOnly = !state.searchNamesOnly;
    renderCompanyList();
  });
  els.otherCompanyMatches.addEventListener("click", () => {
    if (state.archiveSelection || state.filter === trashFilterValue) return;
    state.archiveView = !state.archiveView;
    renderCompanyList();
    els.toggleArchive.focus({ preventScroll: true });
  });
  els.companySearchInput.addEventListener("input", () => {
    state.searchQuery = els.companySearchInput.value.trim();
    if (!state.searchQuery) state.searchNamesOnly = false;
    // IMEs can emit several input events between paints. Use only the latest query.
    if (!state.searchFrame) state.searchFrame = requestAnimationFrame(() => {
      state.searchFrame = 0;
      renderCompanyList();
    });
  });
  els.deadlineFilterInput.addEventListener("change", () => {
    state.deadlineFilter = els.deadlineFilterInput.value;
    renderCompanyList();
  });
  els.priorityFilterInput.addEventListener("change", () => {
    state.priorityFilter = els.priorityFilterInput.value;
    renderCompanyList();
  });
  els.trackTypeInput.addEventListener("change", updateTrackTypeHint);
  bindEntrySchedule();
  els.clearFiltersButton.addEventListener("click", clearCompanyFilters);
  bindArchiveSelection();
  els.toggleArchive.addEventListener("click", () => {
    state.archiveView = !state.archiveView;
    clearCompanyFilters();
  });
  els.archiveCompany.addEventListener("click", () => requestCompanyArchive(state.detailEditingId));
  els.archiveRejected.addEventListener("click", () => requestCompanyArchive());
  document.querySelector("#confirmArchive").addEventListener("click", confirmCompanyArchive);
  document.querySelector("#cancelArchive").addEventListener("click", () => els.archiveDialog.close());
  els.archiveDialog.addEventListener("close", () => {
    state.archivePrompt = null;
    document.querySelector("#archiveTargets").replaceChildren();
  });
  els.emptyTrashButton.addEventListener("click", handleEmptyTrash);

  els.filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      renderCompanyList();
    });
  });

  els.viewModeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setCompanyViewMode(button.dataset.viewMode);
    });
  });

  document.addEventListener("click", (event) => {
    const pinButton = event.target.closest("[data-pin-company]");
    if (pinButton) { toggleCompanyPin(pinButton.dataset.pinCompany); return; }
    const copyIdButton = event.target.closest("[data-copy-mypage-id]");
    if (copyIdButton) { void copyCompanyMypageId(copyIdButton.dataset.copyMypageId, copyIdButton); return; }
    const switchBranch = event.target.closest("[data-switch-branch]");
    if (switchBranch) { void switchCompanyBranch(switchBranch.dataset.switchBranch); return; }
    const addBranch = event.target.closest("[data-add-company-track]");
    if (addBranch) { void openBranchChooser(addBranch.dataset.addCompanyTrack); return; }
    const restoreBranch = event.target.closest("[data-restore-company-branch]");
    if (restoreBranch) { void restoreCompanyBranch(restoreBranch.dataset.restoreCompanyBranch); return; }
    const newBranch = event.target.closest("[data-new-company-track]");
    if (newBranch) { createCompanyBranch(newBranch.dataset.sourceId, newBranch.dataset.newCompanyTrack); return; }
    const detailButton = event.target.closest("[data-detail-id]");
    if (detailButton) {
      if (detailButton.classList.contains("schedule-item")) state.detailTab = "basic";
      openCompanyDetail(detailButton.dataset.detailId);
      return;
    }
    if (event.target.closest("[data-create-company]")) {
      els.openFormButton.click();
      return;
    }

    const templateToggleButton = event.target.closest("[data-template-toggle]");
    if (templateToggleButton) {
      toggleTemplateCard(templateToggleButton.closest("[data-template-card]"));
      return;
    }

    const templateEditButton = event.target.closest("[data-template-edit-id]");
    if (templateEditButton) {
      handleEditTemplate(templateEditButton.dataset.templateEditId);
      return;
    }

    const templateCopyButton = event.target.closest("[data-template-copy-id]");
    if (templateCopyButton) {
      copyTemplateById(templateCopyButton.dataset.templateCopyId);
      return;
    }

    const templateDeleteButton = event.target.closest("[data-template-delete-id]");
    if (templateDeleteButton) {
      handleDeleteTemplate(templateDeleteButton.dataset.templateDeleteId);
      return;
    }

    const editButton = event.target.closest("[data-edit-id]");
    if (editButton) {
      handleEditEntry(editButton.dataset.editId);
      return;
    }

    const restoreButton = event.target.closest("[data-restore-id]");
    if (restoreButton) {
      handleRestoreEntry(restoreButton.dataset.restoreId);
      return;
    }

    const permanentDeleteButton = event.target.closest("[data-permanent-delete-id]");
    if (permanentDeleteButton) {
      handlePermanentDeleteEntry(permanentDeleteButton.dataset.permanentDeleteId);
      return;
    }

    const button = event.target.closest("[data-delete-id]");
    if (!button) return;
    handleDeleteEntry(button.dataset.deleteId);
  });
}

function ensureMascotDom() {
  if (!document.querySelector("#mascot")) {
    const mascot = document.createElement("button");
    mascot.className = "mascot";
    mascot.id = "mascot";
    mascot.type = "button";
    mascot.setAttribute("data-mascot-motion", "");
    mascot.setAttribute("aria-label", "締切とやることを確認");
    mascot.setAttribute("aria-controls", "mascotHelpPanel");
    mascot.setAttribute("aria-expanded", "false");
    mascot.innerHTML = `
      <span class="mascot-fallback" aria-hidden="true">祝</span>
      <img src="${getMascotImageSrc()}" alt="" decoding="async" draggable="false" />
      <span class="mascot-bubble" id="mascotBubble">今日もいける！</span>
      <span class="mascot-caption" aria-hidden="true">やること</span>
    `;
    document.body.append(mascot);
  }

  if (!document.querySelector("#celebrationOverlay")) {
    const overlay = document.createElement("div");
    overlay.className = "celebration-overlay";
    overlay.id = "celebrationOverlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="celebration-confetti" id="celebrationConfetti" aria-hidden="true"></div>
      <section class="celebration-card" role="dialog" aria-modal="true" aria-labelledby="celebrationTitle">
        <span class="celebration-character-fallback" aria-hidden="true">祝</span>
        <div class="celebration-art" data-mascot-motion aria-hidden="true">
          <img class="celebration-character" src="${getMascotImageSrc()}" alt="" decoding="async" draggable="false" />
        </div>
        <p class="eyebrow" id="celebrationEyebrow">Congratulations</p>
        <h2 id="celebrationTitle">おめでとう！</h2>
        <p id="celebrationMessage">ここまでの積み重ね、ちゃんと届いた。</p>
        <button class="primary-button" id="closeCelebrationButton" type="button">よし、次へ</button>
      </section>
    `;
    document.body.append(overlay);
  }
}

async function init() {
  initMascot();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    });
  }

  if (!hasCloudConfig) {
    state.entries = loadLocalEntries();
    state.templates = loadLocalTemplates();
    state.loading = false;
    render();
    return;
  }

  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    setAuthMessage(error.message);
  }

  state.session = data?.session || null;
  supabaseClient.auth.onAuthStateChange((event, session) => {
    const previousUserId = state.session?.user?.id || "";
    const nextUserId = session?.user?.id || "";
    state.session = session;
    // getSession() already starts the initial load below. A different account still needs a reset.
    if (event === "INITIAL_SESSION" && previousUserId === nextUserId) return;
    if (previousUserId !== nextUserId) {
      clearUserScopedUiState({ loading: Boolean(session) });
      render();
    }
    if (session) {
      const scope = captureUserScope();
      window.setTimeout(() => {
        if (isCurrentUserScope(scope)) void loadCloudData();
      }, 0);
    } else {
      state.entries = [];
      state.templates = [];
      state.loading = false;
      render();
    }
  });

  if (state.session) {
    await loadCloudData();
  } else {
    state.entries = [];
    state.templates = [];
    state.loading = false;
    render();
  }
}

function clearUserScopedUiState(options = {}) {
  state.companyCards = null;
  state.renderedCards = null;
  clearOperationUndo();
  endArchiveSelection();
  state.archiveView = false;
  state.archiveSaving = false;
  state.archivePrompt = null;
  if (els.archiveDialog.open) els.archiveDialog.close();
  companyArchive.setScope(companyOrderOwner());
  companyLayoutSync.setScope(null);
  companyPins.setScope(null);
  scratchpad?.setScope(null);
  if (els.moreActions) els.moreActions.open = false;
  state.bulkIcons?.controller.abort();
  state.bulkIcons = null;
  if (els.bulkIconAi) els.bulkIconAi.checked = true;
  globalThis.window?.SHUKATSU_ICONS?.resetAiCache?.();
  state.summerMigration = null;
  state.pendingStatusChanges = new Set();
  state.pendingSelectionChanges = new Set();
  finishSelectionDeletePrompt(false);
  if (els.addBranchDialog.open) els.addBranchDialog.close();
  state.userScopeVersion += 1;
  state.entries = [];
  state.templates = [];
  state.loading = Boolean(options.loading);
  state.cloudLoadError = "";
  state.entrySavePending = false;
  state.detailSavePending = false;
  state.trashDeletePending = false;
  resetCompanyFilters();
  loadCompanyOrder();
  state.actionScope = "";
  state.agendaExpanded = false;
  state.selectedDay = "";
  els.companyFilters.classList.remove("expanded");
  els.toggleFilters.setAttribute("aria-expanded", "false");
  els.authForm.reset();
  clearAiImportData();
  closeAiImportDialog(false);
  globalThis.CareerAI?.reset();
  globalThis.AiImage?.reset();
  els.mascotAgenda.textContent = "";
  els.mascotHelpPanel.hidden = true;
  els.mascot.setAttribute("aria-expanded", "false");
  els.aiTarget.length = 1;
  resetEntryForm();
  resetTemplateForm();
  if (els.templateDialog.open) els.templateDialog.close();
  if (els.entryDialog.open) els.entryDialog.close();
  if (els.companyDetailDialog.open) closeCompanyDetail({ allowDiscard: true });
  state.personalSync?.setScope(companyOrderOwner());
  if (state.pendingEntryConflict) finishEntryConflict(null);
  if (!els.celebrationOverlay.hidden) closeCelebration();
}

function captureUserScope() {
  return {
    version: state.userScopeVersion,
    userId: state.session?.user?.id || ""
  };
}

function isCurrentUserScope(scope) {
  return Boolean(scope)
    && scope.version === state.userScopeVersion
    && scope.userId === (state.session?.user?.id || "");
}

async function handleSignIn() {
  const credentials = getAuthCredentials();
  if (!credentials) return;

  setAuthBusy(true);
  highlightSignInButton(false);
  setAuthMessage("ログイン中です...");
  const { error } = await supabaseClient.auth.signInWithPassword(credentials);
  setAuthBusy(false);

  if (error) {
    setAuthMessage(error.message);
    return;
  }

  els.authPasswordInput.value = "";
  setAuthMessage("");
  showToast("ログインしました。");
}

async function handleSignUp() {
  const credentials = getAuthCredentials(8);
  if (!credentials) return;

  setAuthBusy(true);
  highlightSignInButton(false);
  setAuthMessage("登録中です...");
  const { data, error } = await supabaseClient.auth.signUp(credentials);
  setAuthBusy(false);

  if (error) {
    setAuthMessage(error.message);
    return;
  }

  els.authPasswordInput.value = "";
  if (data.session) {
    setAuthMessage("");
    showToast("登録しました。");
    return;
  }

  highlightSignInButton(true);
  setAuthMessage("確認メールを送りました。メールのリンクを押したあと、この画面で「確認後にログイン」を押してください。");
}

async function handleSignOut() {
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    showToast(error.message);
    return;
  }
  els.authForm.reset();
  highlightSignInButton(false);
  showToast("ログアウトしました。");
}

function updateAiInput() {
  if (state.aiGeneratePending) {
    state.aiGenerateRequestId += 1;
    state.aiGeneratePending = false;
  }
  state.aiReviewedConflictKeys.clear();
  state.aiCards = state.aiImageCards.slice();
  renderAiCards();
  setAiImportError("");
  setAiConnectionStatus("送信前", "");
  updateAiPrivacyPreview();
  updateAiGenerateButton();
}

function refreshAiTargets() {
  const selected = els.aiTarget.value;
  const entries = activeEntries().sort(compareCompanyNames);
  els.aiTarget.length = 1;
  for (const entry of entries) els.aiTarget.add(new Option(selectionLabel(entry), entry.id));
  if (entries.some(entry => entry.id === selected)) els.aiTarget.value = selected;
  els.aiTarget.closest("label").hidden = !entries.length;
}

function selectedAiTarget() {
  const id = els.aiTarget.value;
  return id ? state.entries.find(entry => entry.id === id && !isTrashed(entry)) : null;
}

function openAiImportDialog(options = {}) {
  globalThis.CareerAI?.refresh();
  refreshAiTargets();
  updateAiGenerateButton();
  updateAiPrivacyPreview();
  renderAiCards();
  setAiImportError("");

  if (typeof els.aiImportDialog.showModal === "function") {
    els.aiImportDialog.showModal();
  } else {
    els.aiImportDialog.setAttribute("open", "");
  }
  const nextResultButton = options.focusResults
    ? els.aiResultList.querySelector("[data-ai-card-index]:not(:disabled)")
    : null;
  (nextResultButton || els.aiMemoInput).focus();
}

function closeAiImportDialog(clearAll = false) {
  if (clearAll) clearAiImportData();
  if (els.aiImportDialog.open) els.aiImportDialog.close();
}

function clearAiImportData() {
  state.aiGenerateRequestId += 1;
  state.aiFileReadRequestId += 1;
  state.aiGeneratePending = false;
  state.aiFileReadPending = false;
  state.aiReturnAfterCelebration = false;
  els.aiMemoInput.value = "";
  els.aiTarget.value = "";
  els.aiMemoFileInput.value = "";
  els.aiMemoFileName.textContent = "ファイル未選択";
  state.aiCards = [];
  state.aiCsvCards = [];
  state.aiImageCards = [];
  state.aiCsvFileCount = 0;
  state.aiLoadedText = "";
  state.aiImportFileNames = [];
  state.aiImportWarnings = [];
  state.aiReviewedConflictKeys.clear();
  setAiImportError("");
  setAiImportNotice("");
  setAiConnectionStatus("送信前", "");
  updateAiGenerateButton();
  updateAiPrivacyPreview();
  renderAiCards();
}

function csvImportCardsWithConflicts(imported) {
  const conflictsByIdentity = new Map();
  imported.mergeConflicts.forEach((conflict) => {
    if (conflict.field === "logoUrl") return;
    const key = aiImportIdentityKey(conflict);
    if (!conflictsByIdentity.has(key)) conflictsByIdentity.set(key, []);
    conflictsByIdentity.get(key).push({
      field: conflict.field,
      existingValue: conflict.existingValue,
      incomingValue: conflict.incomingValue,
      rowNumber: conflict.rowNumber
    });
  });
  return imported.cards.map((card) => {
    const conflictDetails = mergeImportConflictDetails(
      conflictsByIdentity.get(aiImportIdentityKey(card)) || []
    );
    return {
      ...card,
      // CSV is untrusted input. Never turn an imported image URL into an
      // automatic request; users can add a logo URL themselves later.
      logoUrl: "",
      _importConflicts: Array.from(new Set(conflictDetails.map((detail) => detail.field))),
      _importConflictDetails: conflictDetails
    };
  });
}

function csvImportWarningMessages(imported) {
  const warnings = [];
  const ignoredLogoUrlCount = imported.cards.filter((card) => (
    typeof card?.logoUrl === "string" && card.logoUrl.trim()
  )).length + imported.mergeConflicts.filter((conflict) => conflict.field === "logoUrl").length;
  if (ignoredLogoUrlCount) {
    warnings.push(`CSVの企業アイコン画像URL${ignoredLogoUrlCount}件は、自動アクセス防止のため取り込みませんでした。`);
  }
  if (imported.duplicateRows.length) {
    warnings.push(`CSV内の同じ企業・種類${imported.duplicateRows.length}行を1枚にまとめました。`);
  }
  const reviewableMergeConflictCount = imported.mergeConflicts.filter((conflict) => conflict.field !== "logoUrl").length;
  if (reviewableMergeConflictCount) {
    warnings.push(`CSV内で値が異なる項目${reviewableMergeConflictCount}件は、先の行を保持して要確認にしました。`);
  }
  if (imported.ignoredSensitiveColumns.length) {
    warnings.push(`安全のためパスワード関連の列${imported.ignoredSensitiveColumns.length}個を取り込みませんでした。`);
  }
  const maskedSecretFieldCount = (imported.maskedSecretValues || []).reduce((sum, item) => sum + item.fields.length, 0);
  if (maskedSecretFieldCount) {
    warnings.push(`メモなどに含まれていたパスワード・認証情報${maskedSecretFieldCount}項目を伏せ字にしました。`);
  }
  if (imported.ignoredColumns.length) {
    warnings.push(`カード項目に対応しない列${imported.ignoredColumns.length}個を読み飛ばしました。`);
  }
  const missingCompanyRows = imported.skippedRows.filter((row) => row.reason === "missing-company-name").length;
  const unknownTrackRows = imported.skippedRows.filter((row) => row.reason === "unrecognized-track").length;
  if (missingCompanyRows) warnings.push(`企業名がないCSV行${missingCompanyRows}件を読み飛ばしました。`);
  if (unknownTrackRows) warnings.push(`選考区分を判定できないCSV行${unknownTrackRows}件を読み飛ばしました。`);
  const unsafeUrlCount = imported.ignoredUnsafeUrls.reduce((sum, item) => sum + item.fields.length, 0);
  if (unsafeUrlCount) warnings.push(`安全なWeb URLとして確認できない値${unsafeUrlCount}件を取り込みませんでした。`);
  const invalidStatusCount = imported.invalidValues.reduce((sum, item) => (
    sum + item.fields.filter((field) => field === "status").length
  ), 0);
  const invalidScheduleCount = imported.invalidValues.reduce((sum, item) => (
    sum + item.fields.filter((field) => field !== "status").length
  ), 0);
  if (invalidScheduleCount) warnings.push(`日付・日数として読めない値${invalidScheduleCount}件を空欄にして要確認にしました。`);
  if (invalidStatusCount) warnings.push(`状態として判定できない値${invalidStatusCount}件を「気になる」にして要確認にしました。`);
  return warnings;
}

function preserveManualMemoText(currentText, loadedFileText) {
  const current = String(currentText || "");
  const loaded = String(loadedFileText || "");
  if (!loaded) return current;
  if (current === loaded) return "";
  const loadedIndex = current.indexOf(loaded);
  if (loadedIndex < 0) return current;
  const before = current.slice(0, loadedIndex);
  const after = current.slice(loadedIndex + loaded.length);
  const beforeIsBoundary = !before
    || /(?:[ \t]*\r?\n)+$/u.test(before)
    || /(?:^|\r?\n)[ \t]*---[ \t]*\r?\n[ \t]*$/u.test(before);
  const afterIsBoundary = !after
    || /^(?:[ \t]*\r?\n)+/u.test(after)
    || /^[ \t]*\r?\n?[ \t]*---[ \t]*(?:\r?\n|$)/u.test(after);
  if (!beforeIsBoundary || !afterIsBoundary) return current;
  return `${before}\n${after}`
    .replace(/^(?:\s*---\s*)+/u, "")
    .replace(/(?:\s*---\s*)+$/u, "")
    .trim();
}

function mergeLocalMemoIdsIntoCards(cards, extracted = {}) {
  const merged = (Array.isArray(cards) ? cards : []).map((card) => ({
    ...card,
    _importConflicts: Array.isArray(card?._importConflicts) ? [...card._importConflicts] : [],
    _importConflictDetails: Array.isArray(card?._importConflictDetails) ? [...card._importConflictDetails] : []
  }));
  const records = Array.isArray(extracted.records) ? extracted.records : [];
  const companyKey = (value) => String(value || "").normalize("NFKC").toLowerCase().replace(/[\s　]+/gu, "").trim();
  let resolvedCount = 0;
  let addedCount = 0;
  let conflictCount = 0;
  let unresolvedCount = Number.isSafeInteger(extracted.unresolvedCount) ? extracted.unresolvedCount : 0;

  records.forEach((record) => {
    const key = companyKey(record?.companyName);
    const mypageId = String(record?.mypageId || "").trim();
    if (!key || !mypageId) {
      unresolvedCount += 1;
      return;
    }
    const companyMatches = merged
      .map((card, index) => ({ card, index }))
      .filter(({ card }) => companyKey(card.companyName) === key);
    const matches = record.trackType
      ? companyMatches.filter(({ card }) => card.trackType === record.trackType)
      : companyMatches;
    if (matches.length !== 1) {
      unresolvedCount += 1;
      return;
    }

    const target = matches[0].card;
    const currentId = String(target.mypageId || "").trim();
    resolvedCount += 1;
    if (!currentId) {
      target.mypageId = mypageId;
      addedCount += 1;
      return;
    }
    if (currentId.normalize("NFKC") === mypageId.normalize("NFKC")) return;
    target._importConflicts = Array.from(new Set([...target._importConflicts, "mypageId"]));
    target._importConflictDetails = mergeImportConflictDetails(target._importConflictDetails, [{
      field: "mypageId",
      existingValue: currentId,
      incomingValue: mypageId
    }]);
    conflictCount += 1;
  });

  return { cards: merged, resolvedCount, addedCount, conflictCount, unresolvedCount };
}

async function handleAiMemoFile(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  const fileReadRequestId = ++state.aiFileReadRequestId;
  state.aiFileReadPending = true;
  updateAiGenerateButton();
  const previousMemo = els.aiMemoInput.value;
  const previousFileName = els.aiMemoFileName.textContent;
  const previousCsvCards = state.aiCsvCards;
  const previousCsvFileCount = state.aiCsvFileCount;
  const previousAiCards = state.aiCards;
  const previousLoadedText = state.aiLoadedText;
  const previousImportFileNames = state.aiImportFileNames;
  const previousWarnings = state.aiImportWarnings;
  state.aiCards = [];
  els.aiMemoFileName.textContent = `選択した${files.length}件を安全に読み込み中...`;
  renderAiCards();
  const allowedExtensions = new Set([".txt", ".md", ".csv"]);
  const allowedMimeTypes = new Set([
    "", "text/plain", "text/markdown", "text/x-markdown", "text/csv", "application/csv",
    "application/vnd.ms-excel", "application/octet-stream"
  ]);

  try {
    if (!localAi?.decodeMemoBytes || !localCsv?.importCsv) {
      throw new Error("安全なファイル読込処理を読み込めませんでした。画面を再読み込みしてください。");
    }
    if (files.length > 20) throw new Error("一度に選べるファイルは20個までです。");
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > 2 * 1024 * 1024) throw new Error("選んだファイルの合計を2MB以下にしてください。");

    const textParts = [];
    const csvCards = [];
    const warnings = [];
    const encodingWarnings = [];
    let csvFileCount = 0;
    let textFileCount = 0;
    let csvDataRows = 0;

    for (const file of files) {
      const extension = file.name.toLowerCase().match(/\.[^.]+$/u)?.[0] || "";
      const mimeType = String(file.type || "").toLowerCase();
      if (!allowedExtensions.has(extension) || !allowedMimeTypes.has(mimeType)) {
        throw new Error("TXT・Markdown・CSVだけを選んでください。ファイル名だけを変更した形式は読み込めません。");
      }
      if (file.size > 512 * 1024) {
        throw new Error(`${file.name} が大きすぎます。1ファイル512KB以下にしてください。`);
      }

      const decoded = localAi.decodeMemoBytes(await file.arrayBuffer());
      if (fileReadRequestId !== state.aiFileReadRequestId) return;
      if (decoded.encoding !== "utf-8") encodingWarnings.push(decoded.warning.replace(/。$/u, ""));
      const csvMimeType = new Set(["text/csv", "application/csv", "application/vnd.ms-excel"]);
      const shouldUseCsvParser = extension === ".csv"
        || csvMimeType.has(mimeType)
        || localCsv.looksLikeCsv(decoded.text);
      if (shouldUseCsvParser) {
        const imported = localCsv.importCsv(decoded.text, {
          maxInputChars: 600000,
          maxRows: 501,
          maxColumns: 80,
          maxFieldChars: 12000
        });
        csvFileCount += 1;
        csvDataRows += imported.dataRowCount;
        csvCards.push(...csvImportCardsWithConflicts(imported));
        warnings.push(...csvImportWarningMessages(imported));
      } else {
        textFileCount += 1;
        if (decoded.text.trim()) textParts.push(decoded.text.trim());
      }
    }

    if (fileReadRequestId !== state.aiFileReadRequestId) return;
    const selectedText = textParts.join("\n\n---\n\n");
    const manualText = preserveManualMemoText(previousMemo, previousLoadedText);
    const removedPreviousFileText = !textParts.length
      && Boolean(previousLoadedText)
      && previousMemo.includes(previousLoadedText)
      && !manualText.includes(previousLoadedText);
    const retainedEditedFileText = !textParts.length && Boolean(previousLoadedText) && !removedPreviousFileText;
    const text = textParts.length
      ? [selectedText, manualText].filter(Boolean).join("\n\n---\n\n")
      : manualText;
    if (removedPreviousFileText) warnings.push("前回ファイルから読み込んだTXTは今回の取込対象から外しました。");
    if (retainedEditedFileText) warnings.push("編集された前回TXTは、手入力メモとして残しました。");
    const maxLength = localAi.maxMemoChars || 12000;
    if (countAiCharacters(text) > maxLength) {
      throw new Error(`TXTの合計は${maxLength.toLocaleString("ja-JP")}文字以内にしてください。内容を分けてお試しください。`);
    }
    const analysis = localAi.deriveMemoBlocks(text);
    const candidateCount = countAiCandidateSections(analysis);
    if (!els.aiTarget.value && candidateCount > (localAi.maxCards || 12)) {
      throw new Error(`TXT内の会社・選考候補が${candidateCount}件あります。AIで一度に整理できるのは${localAi.maxCards || 12}件までです。`);
    }
    const mergedCsvCards = consolidateAiImportCards(csvCards);
    if (mergedCsvCards.length > 200) throw new Error("CSVから作れるカードは一度に200件までです。CSVを分けてください。");

    els.aiMemoInput.value = text;
    state.aiGenerateRequestId += 1;
    state.aiGeneratePending = false;
    state.aiCards = state.aiImageCards.slice();
    state.aiCsvCards = mergedCsvCards;
    state.aiCsvFileCount = csvFileCount;
    state.aiLoadedText = textParts.length ? selectedText : "";
    state.aiImportFileNames = files.map((file) => file.name);
    state.aiImportWarnings = Array.from(new Set(warnings));
    state.aiReviewedConflictKeys.clear();
    const details = [
      textFileCount ? `TXT ${textFileCount}件` : "",
      csvFileCount ? `CSV ${csvFileCount}件・${csvDataRows}行から${mergedCsvCards.length}カード` : "",
      !textFileCount && text ? "貼り付けメモあり" : "",
      encodingWarnings.length ? "文字コードを自動判定" : ""
    ].filter(Boolean);
    const visibleNames = state.aiImportFileNames.slice(0, 4).join("、");
    const hiddenNameCount = Math.max(0, state.aiImportFileNames.length - 4);
    els.aiMemoFileName.textContent = `${visibleNames}${hiddenNameCount ? `、ほか${hiddenNameCount}件` : ""}${details.length ? `（${details.join("・")}）` : ""}`;
    setAiImportError("");
    const noticeParts = [];
    if (csvFileCount) noticeParts.push("CSVは端末内だけで解析し、AIへ送信しません。");
    noticeParts.push(...state.aiImportWarnings);
    setAiImportNotice(noticeParts.join(" "));
    setAiConnectionStatus(text ? "TXTは送信前です" : "CSVは端末内で準備完了", "connected");
    updateAiPrivacyPreview();
    updateAiGenerateButton();
    renderAiCards();
  } catch (error) {
    if (fileReadRequestId !== state.aiFileReadRequestId) return;
    els.aiMemoInput.value = previousMemo;
    els.aiMemoFileName.textContent = previousFileName;
    state.aiCsvCards = previousCsvCards;
    state.aiCsvFileCount = previousCsvFileCount;
    state.aiCards = previousAiCards;
    state.aiLoadedText = previousLoadedText;
    state.aiImportFileNames = previousImportFileNames;
    state.aiImportWarnings = previousWarnings;
    event.target.value = "";
    setAiImportError(error?.message || "ファイルを読み込めませんでした。CSVまたはTXTとして保存し直してください。");
    updateAiPrivacyPreview();
  } finally {
    if (fileReadRequestId === state.aiFileReadRequestId) {
      state.aiFileReadPending = false;
      updateAiGenerateButton();
    }
  }
}

function countAiCharacters(value) {
  return typeof localAi?.countCharacters === "function"
    ? localAi.countCharacters(value)
    : Array.from(String(value || "")).length;
}

function countAiCandidateSections(analysis) {
  if (typeof localAi?.countMemoCardCandidates === "function") {
    return localAi.countMemoCardCandidates(analysis);
  }
  const blocks = Array.isArray(analysis?.blocks) ? analysis.blocks : [];
  const identities = new Set();
  let unidentifiedCount = 0;

  blocks.forEach((block) => {
    const company = extractAiBlockCompany(block);
    if (!company) {
      unidentifiedCount += 1;
      return;
    }
    identities.add(`${normalizeAiCompanyKey(company)}\u0000${detectAiBlockTrack(block?.text)}`);
  });

  return identities.size + unidentifiedCount;
}

function extractAiBlockCompany(block) {
  const lines = String(block?.text || "").split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "";

  if (block?.reason === "table-row") {
    const tableLines = lines.filter((line) => line.includes("\t"));
    const header = tableLines[0]?.split("\t").map((cell) => cell.trim()) || [];
    const companyIndex = header.findIndex((cell) => /^(?:会社名|企業名|社名)$/u.test(cell.normalize("NFKC")));
    const row = tableLines[1]?.split("\t").map((cell) => cell.trim()) || [];
    if (companyIndex >= 0 && row[companyIndex]) return stripAiTrackSuffix(row[companyIndex]);
  }

  const explicit = lines.find((line) => /^\s*(?:会社名|企業名|社名|company)\s*[：:]/iu.test(line));
  if (explicit) {
    return stripAiTrackSuffix(explicit.replace(/^\s*(?:会社名|企業名|社名|company)\s*[：:]\s*/iu, ""));
  }

  const headingPatterns = {
    "markdown-heading": /^#{1,6}\s+/u,
    "decorated-heading": /^(?:\d+(?:[.)、])?\s*)?(?:[■◆●]|[【\[])/u,
    "company-name-line": /(?:株式会社|有限会社|合同会社|合資会社|\((?:株|有)\)|ホールディングス|銀行|証券|生命|損保|商事|Inc\.?|Ltd\.?|Corp\.?)/iu
  };
  const headingPattern = headingPatterns[block?.reason];
  if (!headingPattern) return "";
  const headingLine = lines.find((line) => headingPattern.test(line.normalize("NFKC")));
  if (!headingLine) return "";

  const heading = headingLine
    .normalize("NFKC")
    .replace(/^#{1,6}\s+/u, "")
    .replace(/^(?:\d+(?:[.)、])?\s*)?[■◆●]\s*/u, "")
    .replace(/^(?:\d+(?:[.)、])?\s*)?[【\[](.+)[】\]]$/u, "$1")
    .trim();
  return stripAiTrackSuffix(heading);
}

function stripAiTrackSuffix(value) {
  return String(value || "")
    .trim()
    .replace(/\s*[（(【\[]\s*(?:(?:夏(?:季)?|秋(?:季)?|冬(?:季)?|サマー|オータム|ウィンター|summer|autumn|fall|winter)?\s*(?:の\s*)?(?:インターン|intern(?:ship)?)|早期選考|本選考|説明会|面談|OB\s*\/\s*OG訪問)\s*[）)】\]]\s*$/iu, "")
    .replace(/\s*[-‐–—|｜/：:]\s*(?:(?:夏(?:季)?|秋(?:季)?|冬(?:季)?|サマー|オータム|ウィンター|summer|autumn|fall|winter)?\s*(?:の\s*)?(?:インターン|intern(?:ship)?)|早期選考|本選考|説明会|面談|OB\s*\/\s*OG訪問)\s*$/iu, "")
    .trim();
}

function normalizeAiCompanyKey(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("ja").replace(/[\s　]+/gu, "").trim();
}

function detectAiBlockTrack(value) {
  const text = String(value || "").normalize("NFKC");
  if (/OB\s*\/\s*OG訪問/iu.test(text)) return "OB/OG訪問";
  if (/早期選考/u.test(text)) return "早期選考";
  if (/(?:夏(?:季)?|サマー|summer)\s*(?:の)?\s*(?:インターン|intern)/iu.test(text)) return "夏インターン";
  if (/(?:秋(?:季)?|オータム|autumn|fall)\s*(?:の)?\s*(?:インターン|intern)/iu.test(text)) return "秋インターン";
  if (/(?:冬(?:季)?|ウィンター|winter)\s*(?:の)?\s*(?:インターン|intern)/iu.test(text)) return "冬インターン";
  if (/インターン/u.test(text)) return "インターン";
  if (/説明会/u.test(text)) return "説明会";
  if (/面談/u.test(text)) return "面談";
  return "本選考";
}

function updateAiPrivacyPreview() {
  if (!localAi) {
    els.aiPrivacySummary.textContent = "安全処理を読み込めませんでした。画面を再読み込みしてください。";
    els.aiRedactedPreview.textContent = "安全処理を読み込めませんでした。";
    return;
  }

  const source = els.aiMemoInput.value;
  const target = selectedAiTarget();
  const prepared = SHUKATSU_ORGANIZER.forTarget(source.trim(), target);
  const csv = source.trim() && localCsv?.looksLikeCsv(source);
  const count = countAiCharacters(prepared);
  els.aiCharCount.textContent = csv ? "CSV・端末内" : `${count.toLocaleString("ja-JP")} / ${localAi.maxMemoChars.toLocaleString("ja-JP")}字`;
  els.aiCharCount.classList.toggle("over-limit", !csv && count > localAi.maxMemoChars);
  if (csv) {
    els.aiPrivacySummary.textContent = "CSV形式を検出しました。内容はAIへ送らず、端末内だけで解析します。";
    els.aiRedactedPreview.textContent = "CSVのセル内容は安全のためここには表示しません。";
    return;
  }

  const result = localAi.redactSensitiveMemo(prepared);
  const csvSummary = state.aiCsvCards.length
    ? ` CSVの${state.aiCsvCards.length}カード分はAIへ送らず、端末内で統合します。`
    : "";
  const textSummary = source.trim()
    ? localAi.privacySummary(result)
    : "文章を入れると伏せ字を確認できます。CSVは端末内だけで解析します。";
  els.aiPrivacySummary.textContent = `${textSummary}${csvSummary}`;
  els.aiRedactedPreview.textContent = result.text.trim() || (state.aiCsvCards.length
    ? "TXTはありません。CSVはAIへ送信しません。"
    : "まだ文章がありません。");
}

async function handleAiGenerate(event) {
  event.preventDefault();
  if (state.aiGeneratePending || state.aiFileReadPending) return;
  if (!localAi || !localCsv) {
    setAiImportError("安全処理を読み込めませんでした。画面を再読み込みしてください。");
    return;
  }

  let source = els.aiMemoInput.value.trim();
  if (source && localCsv.looksLikeCsv(source)) {
    try {
      const imported = localCsv.importCsv(source, {
        maxInputChars: 600000,
        maxRows: 501,
        maxColumns: 80,
        maxFieldChars: 12000
      });
      const importedCards = csvImportCardsWithConflicts(imported);
      const importWarnings = csvImportWarningMessages(imported);
      if (!importedCards.length) {
        throw new Error(["企業名と選考区分を確認できる行がありません。", ...importWarnings].join(" "));
      }
      state.aiCsvCards = consolidateAiImportCards([
        ...state.aiCsvCards,
        ...importedCards
      ]);
      state.aiCsvFileCount += 1;
      state.aiImportWarnings = Array.from(new Set([
        ...state.aiImportWarnings,
        ...importWarnings
      ]));
      els.aiMemoInput.value = "";
      state.aiLoadedText = "";
      source = "";
      setAiImportNotice([
        "貼り付けたCSVは端末内だけで解析し、AIへ送信しません。",
        ...state.aiImportWarnings
      ].join(" "));
      updateAiPrivacyPreview();
      updateAiGenerateButton();
    } catch (error) {
      setAiImportError(`貼り付けた内容はCSVとして検出しましたが、安全に読み込めませんでした。${error.message}`);
      return;
    }
  }

  const hasCsvCards = state.aiCsvCards.length > 0;
  if (!source && !hasCsvCards) {
    setAiImportError("TXT・CSVを選ぶか、メモを貼り付けてください。");
    els.aiMemoInput.focus();
    return;
  }

  const target = source && els.aiTarget?.value ? selectedAiTarget() : null;
  if (source && els.aiTarget?.value && !target) {
    setAiImportError("整理先が見つかりません。選考を選び直してください。");
    refreshAiTargets();
    updateAiPrivacyPreview();
    return;
  }
  let redactedText = "";
  let localMemoCredentials = { records: [], unresolvedCount: 0, detectedCount: 0 };
  if (source) {
    const accessToken = state.session?.access_token;
    if (!accessToken) {
      setAiImportError("文章をAIで整理するにはログインしてください。CSVだけならログイン前でも端末内でカード案を確認できます。");
      return;
    }
    const prepared = target ? SHUKATSU_ORGANIZER.forTarget(source, target) : source;
    if (countAiCharacters(prepared) > localAi.maxMemoChars) {
      setAiImportError(`企業名を含め${localAi.maxMemoChars.toLocaleString("ja-JP")}文字以内にしてください。内容を分けてお試しください。`);
      return;
    }

    let normalizedSource;
    try {
      normalizedSource = localAi.normalizeMemoText(source);
    } catch (error) {
      setAiImportError(error.message);
      return;
    }

    const analysis = localAi.deriveMemoBlocks(normalizedSource);
    const candidateCount = countAiCandidateSections(analysis);
    if (!target && candidateCount > localAi.maxCards) {
      setAiImportError(`TXT内の会社・選考候補が${candidateCount}件あります。一度にAIで整理できるのは${localAi.maxCards}件までです。`);
      return;
    }

    if (typeof localAi.extractLocalCredentialRecords === "function") {
      localMemoCredentials = localAi.extractLocalCredentialRecords(analysis);
    }

    const redacted = localAi.redactSensitiveMemo(target ? SHUKATSU_ORGANIZER.forTarget(normalizedSource, target) : normalizedSource);
    if (!redacted.text.trim()) {
      setAiImportError("個人情報を隠すと整理できる文章が残りませんでした。企業名や締切などだけにしてお試しください。");
      return;
    }
    redactedText = redacted.text;
  }

  const requestId = ++state.aiGenerateRequestId;
  state.aiGeneratePending = true;
  state.aiCards = [];
  updateAiGenerateButton();
  renderAiCards();
  setAiImportError("");
  setAiConnectionStatus(source ? "企業ごとに整理中…" : "CSVを端末内で整理中...", "checking");

  try {
    const aiCards = source
      ? await localAi.generateCards(redactedText, { accessToken: state.session.access_token })
      : [];
    if (requestId !== state.aiGenerateRequestId) return;
    const reviewedCards = target ? SHUKATSU_ORGANIZER.checkTarget(aiCards, target, state.entries) : aiCards;
    const consolidatedCards = consolidateAiImportCards([...state.aiCsvCards, ...(state.aiImageCards || []), ...reviewedCards]);
    const localIdMerge = mergeLocalMemoIdsIntoCards(consolidatedCards, localMemoCredentials);
    state.aiCards = localIdMerge.cards;
    if (source && localMemoCredentials.detectedCount) {
      const credentialNotices = [
        localIdMerge.addedCount ? `TXT内のマイページID ${localIdMerge.addedCount}件を端末内だけでカード案へ追加しました。` : "",
        localIdMerge.conflictCount ? `IDが異なる${localIdMerge.conflictCount}件は自動上書きせず要確認にしました。` : "",
        localIdMerge.unresolvedCount ? `会社を安全に特定できないID ${localIdMerge.unresolvedCount}件は自動追加しませんでした。` : ""
      ].filter(Boolean);
      setAiImportNotice([...state.aiImportWarnings, ...credentialNotices].join(" "));
    }
    if (state.aiCards.length) {
      setAiConnectionStatus(source ? "接続OK" : "端末内で解析済み", "connected");
      showToast(`${state.aiCards.length}件のカード案を作りました。`);
    } else {
      setAiImportError("企業名を含むカード案を作れませんでした。CSVの企業名列やTXTの会社名を確認してください。");
    }
  } catch (error) {
    if (requestId !== state.aiGenerateRequestId) return;
    state.aiCards = (state.aiImageCards || []).slice();
    setAiConnectionStatus("整理できませんでした", "error");
    setAiImportError(error.message);
  } finally {
    if (requestId === state.aiGenerateRequestId) {
      state.aiGeneratePending = false;
      updateAiGenerateButton();
      renderAiCards();
      if (els.aiImportDialog?.open && state.aiCards.length) {
        els.aiResultList.focus({ preventScroll: true });
        els.aiResultList.scrollIntoView({ block: "start" });
      }
    }
  }
}

function updateAiGenerateButton() {
  const busy = state.aiGeneratePending || state.aiFileReadPending;
  const pastedCsv = Boolean(els.aiMemoInput.value.trim() && localCsv?.looksLikeCsv(els.aiMemoInput.value));
  els.generateAiCardsButton.disabled = busy || (!els.aiMemoInput.value.trim() && !state.aiCsvCards.length);
  els.selectAiMemoFileButton.disabled = busy;
  const imageButton = globalThis.document?.querySelector?.("#openAiImage");
  if (imageButton) imageButton.disabled = busy;
  els.aiMemoInput.readOnly = busy;
  els.aiTarget.disabled = busy || pastedCsv;
  els.aiImportForm.setAttribute("aria-busy", String(busy));
  if (state.aiFileReadPending) {
    els.generateAiCardsButton.textContent = "ファイルを安全に読込中...";
  } else if (state.aiGeneratePending) {
    els.generateAiCardsButton.textContent = "情報を統合中...";
  } else if (pastedCsv && state.aiCsvCards.length) {
    els.generateAiCardsButton.textContent = "貼り付けCSVと選択済みCSVを統合する";
  } else if (pastedCsv) {
    els.generateAiCardsButton.textContent = "貼り付けCSVからカード案を作る";
  } else if (state.aiCsvCards.length && els.aiMemoInput.value.trim()) {
    els.generateAiCardsButton.textContent = "CSVとTXTを統合する";
  } else if (state.aiCsvCards.length) {
    els.generateAiCardsButton.textContent = "CSVからカード案を作る";
  } else {
    els.generateAiCardsButton.textContent = "整理して確認する";
  }
}

function setAiConnectionStatus(message, tone) {
  els.aiConnectionStatus.textContent = message;
  els.aiConnectionStatus.classList.toggle("connected", tone === "connected");
  els.aiConnectionStatus.classList.toggle("error", tone === "error");
  els.aiConnectionStatus.classList.toggle("checking", tone === "checking");
}

function setAiImportError(message) {
  els.aiImportError.textContent = message;
  els.aiImportError.hidden = !message;
}

function setAiImportNotice(message) {
  if (!els.aiImportNotice) return;
  els.aiImportNotice.textContent = message;
  els.aiImportNotice.hidden = !message;
}

const importFieldLabels = {
  industry: "業種",
  mypageId: "マイページID",
  officialUrl: "企業公式サイト",
  logoUrl: "企業アイコン",
  status: "現在の状況",
  deadline: "締切日",
  eventDate: "次の予定日",
  eventType: "予定の内容",
  priority: "志望度",
  mypageUrl: "企業マイページ",
  esItems: "ES",
  interviewNotes: "面接対策メモ",
  memo: "その他メモ"
};

function aiImportIdentityKey(entry) {
  if (typeof localCsv?.cardIdentityKey === "function") return localCsv.cardIdentityKey(entry);
  const company = String(entry?.companyName || "").normalize("NFKC").toLowerCase().replace(/[\s　]+/gu, "").trim();
  return company ? `${company}\u0000${entry?.trackType || "本選考"}` : "";
}

function consolidateAiImportCards(cards) {
  const mergedCards = [];
  const indexes = new Map();

  (Array.isArray(cards) ? cards : []).forEach((rawCard) => {
    if (!rawCard || typeof rawCard !== "object") return;
    const safeRawCard = {
      ...rawCard,
      logoUrl: "",
      _importConflicts: Array.isArray(rawCard._importConflicts)
        ? rawCard._importConflicts.filter((field) => field !== "logoUrl")
        : [],
      _importConflictDetails: Array.isArray(rawCard._importConflictDetails)
        ? rawCard._importConflictDetails.filter((detail) => detail?.field !== "logoUrl")
        : []
    };
    const key = aiImportIdentityKey(safeRawCard);
    if (!key) return;
    if (!indexes.has(key)) {
      const normalized = normalizeEntry(safeRawCard);
      normalized.esItems = normalizeEsItems(safeRawCard.esItems, safeRawCard.esContent);
      normalized.esContent = esItemsToLegacyText(normalized.esItems);
      normalized._importConflicts = [...safeRawCard._importConflicts];
      normalized._importConflictDetails = mergeImportConflictDetails(safeRawCard._importConflictDetails);
      indexes.set(key, mergedCards.length);
      mergedCards.push(normalized);
      return;
    }

    const index = indexes.get(key);
    const result = mergeImportedEntry(mergedCards[index], safeRawCard);
    result.entry._importConflicts = Array.from(new Set([
      ...(mergedCards[index]._importConflicts || []),
      ...safeRawCard._importConflicts,
      ...result.conflicts
    ]));
    result.entry._importConflictDetails = mergeImportConflictDetails(
      mergedCards[index]._importConflictDetails,
      safeRawCard._importConflictDetails,
      result.conflictDetails
    );
    mergedCards[index] = result.entry;
  });

  return mergedCards;
}

function mergeImportedEntry(existingEntry, incomingEntry, options = {}) {
  const merged = normalizeEntry(existingEntry);
  const addedFields = [];
  const conflicts = [];
  const conflictDetails = [];
  const hadExistingEventDate = Boolean(String(existingEntry?.eventDate || "").trim());
  const hasIncomingEventDate = Boolean(String(incomingEntry?.eventDate || "").trim());
  const scalarFields = [
    "industry", "mypageId", "officialUrl", "logoUrl", "deadline", "eventDate", "mypageUrl"
  ];

  scalarFields.forEach((field) => {
    mergeImportedScalar(merged, incomingEntry, field, addedFields, conflicts, conflictDetails);
  });
  mergeImportedScalar(merged, incomingEntry, "eventType", addedFields, conflicts, conflictDetails, {
    incomingMissing: (value) => !value || !hasIncomingEventDate,
    existingMissing: (value) => !value || !hadExistingEventDate
  });
  if (incomingEntry?.eventTime || incomingEntry?.additionalEvents?.length) {
    const incoming = entryEvents(incomingEntry);
    const known = entryEvents(merged);
    for (const event of incoming) {
      if (known.some(row => row.date === event.date && row.type === event.type && row.time === event.time)) continue;
      if (event.date === merged.eventDate && event.type === merged.eventType && !merged.eventTime) {
        merged.eventTime = event.time;
      } else {
        merged.additionalEvents.push(event);
      }
      known.push(event);
      addedFields.push("additionalEvents");
    }
  }

  mergeImportedScalar(merged, incomingEntry, "status", addedFields, conflicts, conflictDetails, {
    incomingMissing: (value) => !value || value === "気になる",
    existingMissing: (value) => !value || value === "気になる"
  });
  mergeImportedScalar(merged, incomingEntry, "priority", addedFields, conflicts, conflictDetails, {
    incomingMissing: (value) => !value || value === "未定",
    existingMissing: (value) => !value || value === "未定"
  });

  const esMerge = mergeImportedEsItems(merged, incomingEntry);
  if (esMerge.addedCount) {
    merged.esItems = esMerge.items;
    merged.esContent = esItemsToLegacyText(esMerge.items);
    addedFields.push("esItems");
  }

  const textLimit = Number.isFinite(options.textLimit) ? options.textLimit : 6000;
  for (const field of ["interviewNotes", "memo"]) {
    const textMerge = mergeImportedText(merged[field], incomingEntry?.[field], textLimit);
    if (textMerge.addedCount) {
      merged[field] = textMerge.value;
      addedFields.push(field);
    }
    if (textMerge.truncated) {
      conflicts.push(field);
      conflictDetails.push({
        field,
        existingValue: merged[field],
        incomingValue: String(incomingEntry?.[field] || "").trim()
      });
    }
  }

  return {
    entry: normalizeEntry(merged),
    addedFields: Array.from(new Set(addedFields)),
    conflicts: Array.from(new Set(conflicts)),
    conflictDetails,
    hasChanges: addedFields.length > 0
  };
}

function mergeImportedScalar(target, source, field, addedFields, conflicts, conflictDetails, options = {}) {
  const incoming = String(source?.[field] ?? "").trim();
  const existing = String(target?.[field] ?? "").trim();
  const incomingMissing = options.incomingMissing || ((value) => !value);
  const existingMissing = options.existingMissing || ((value) => !value);
  if (incomingMissing(incoming)) return;
  if (existingMissing(existing)) {
    target[field] = incoming;
    addedFields.push(field);
    return;
  }
  if (normalizeAiImportText(existing) !== normalizeAiImportText(incoming)) {
    conflicts.push(field);
    conflictDetails.push({ field, existingValue: existing, incomingValue: incoming });
  }
}

function mergeImportedText(existingValue, incomingValue, maxCharacters) {
  const existing = String(existingValue || "").trim();
  const incomingLines = String(incomingValue || "")
    .replace(/\r\n?/gu, "\n")
    .split(/\n+/u)
    .map((line) => line.trim())
    .filter(Boolean);
  const seen = new Set(existing.split(/\n+/u).map(normalizeAiImportText).filter(Boolean));
  // Re-importing the same message must not put completed tasks back on the list.
  for (const line of Array.from(seen)) {
    if (line.startsWith("【完了】")) seen.add(line.replace("【完了】", "【次にやること】"));
    if (line.startsWith("【提出済み】")) seen.add(line.replace("【提出済み】", "【未提出書類】"));
  }
  const additions = [];
  let value = existing;
  let truncated = false;

  incomingLines.forEach((line) => {
    const key = normalizeAiImportText(line);
    if (!key || seen.has(key)) return;
    const candidate = [value, line].filter(Boolean).join("\n");
    if (Array.from(candidate).length > maxCharacters) {
      truncated = true;
      return;
    }
    seen.add(key);
    additions.push(line);
    value = candidate;
  });

  return { value, addedCount: additions.length, truncated };
}

function mergeImportedEsItems(existingEntry, incomingEntry) {
  const merged = normalizeEsItems(existingEntry?.esItems, existingEntry?.esContent)
    .map((item) => cloneEntryFieldValue(item));
  const incoming = normalizeEsItems(incomingEntry?.esItems, incomingEntry?.esContent);
  const indexes = new Map();
  merged.forEach((item, index) => indexes.set(normalizeAiImportText(item.question) || "__questionless__", index));
  let addedCount = 0;

  incoming.forEach((item) => {
    const key = normalizeAiImportText(item.question) || "__questionless__";
    if (!indexes.has(key)) {
      indexes.set(key, merged.length);
      merged.push(cloneEntryFieldValue(item));
      addedCount += 1;
      return;
    }

    const target = merged[indexes.get(key)];
    const variantKeys = new Set(target.variants.map((variant) => (
      `${normalizeAiImportText(variant.label)}\u0000${normalizeAiImportText(variant.answer)}`
    )));
    item.variants.forEach((variant) => {
      const variantKey = `${normalizeAiImportText(variant.label)}\u0000${normalizeAiImportText(variant.answer)}`;
      if (variantKeys.has(variantKey)) return;
      variantKeys.add(variantKey);
      target.variants.push(cloneEntryFieldValue(variant));
      addedCount += 1;
    });
  });

  return { items: merged, addedCount };
}

function normalizeAiImportText(value) {
  return String(value || "").normalize("NFKC").toLowerCase().replace(/[\s　]+/gu, "").trim();
}

function importConflictValueKey(value) {
  if (value == null) return "";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value).normalize("NFKC").trim();
}

function mergeImportConflictDetails(...groups) {
  const details = [];
  const seen = new Set();
  groups.flatMap((group) => (Array.isArray(group) ? group : [])).forEach((detail) => {
    const field = String(detail?.field || "").trim();
    if (!field) return;
    const normalized = {
      field,
      existingValue: detail.existingValue ?? "",
      incomingValue: detail.incomingValue ?? "",
      ...(Number.isFinite(detail.rowNumber) ? { rowNumber: detail.rowNumber } : {})
    };
    const signature = [
      field,
      importConflictValueKey(normalized.existingValue),
      importConflictValueKey(normalized.incomingValue)
    ].join("\u0000");
    if (seen.has(signature)) return;
    seen.add(signature);
    details.push(normalized);
  });
  return details;
}

function aiConflictReviewKey(card, conflicts = [], conflictDetails = [], existingEntry = null) {
  const identity = aiImportIdentityKey(card);
  const fields = Array.from(new Set([
    ...(Array.isArray(conflicts) ? conflicts : []),
    ...mergeImportConflictDetails(conflictDetails).map((detail) => detail.field)
  ].filter(Boolean))).sort();
  if (!identity || !fields.length) return "";
  const details = mergeImportConflictDetails(conflictDetails);
  const importedValues = fields.map((field) => ({
    field,
    cardValue: importConflictValueKey(card?.[field]),
    existingValue: importConflictValueKey(existingEntry?.[field]),
    alternatives: details
      .filter((detail) => detail.field === field)
      .map((detail) => importConflictValueKey(detail.incomingValue))
      .sort()
  }));
  return `${identity}\u0001${JSON.stringify(importedValues)}`;
}

function buildAiImportPlan(card) {
  const key = aiImportIdentityKey(card);
  const matches = key ? state.entries.filter((entry) => aiImportIdentityKey(entry) === key) : [];
  const internalConflicts = Array.isArray(card?._importConflicts) ? card._importConflicts : [];
  const internalConflictDetails = mergeImportConflictDetails(card?._importConflictDetails);
  if (matches.length > 1) {
    return {
      kind: "ambiguous",
      card,
      conflicts: internalConflicts,
      conflictDetails: internalConflictDetails
    };
  }
  if (matches.length === 1 && isTrashed(matches[0])) {
    return {
      kind: "trashed",
      card,
      existing: matches[0],
      conflicts: internalConflicts,
      conflictDetails: internalConflictDetails
    };
  }
  if (matches.length === 1) {
    const merge = mergeImportedEntry(matches[0], card);
    const conflicts = Array.from(new Set([...internalConflicts, ...merge.conflicts]));
    const conflictDetails = mergeImportConflictDetails(internalConflictDetails, merge.conflictDetails);
    const reviewKey = aiConflictReviewKey(card, conflicts, internalConflictDetails, matches[0]);
    const conflictsReviewed = Boolean(reviewKey && state.aiReviewedConflictKeys?.has?.(reviewKey));
    return {
      kind: merge.hasChanges ? "existing" : conflicts.length && !conflictsReviewed ? "conflict" : "unchanged",
      card,
      existing: matches[0],
      merged: merge.entry,
      addedFields: merge.addedFields,
      conflicts: conflictsReviewed ? [] : conflicts,
      conflictDetails: conflictsReviewed ? [] : conflictDetails,
      reviewKey,
      conflictsReviewed
    };
  }
  return {
    kind: "new",
    card,
    conflicts: internalConflicts,
    conflictDetails: internalConflictDetails,
    reviewKey: aiConflictReviewKey(card, internalConflicts, internalConflictDetails),
    addedFields: []
  };
}

function renderAiCards() {
  if (state.aiGeneratePending) {
    els.aiResultStatus.textContent = "情報を整理しています。";
    els.aiResultList.innerHTML = '<div class="ai-loading-card"><span aria-hidden="true"></span><strong>メモを企業ごとに整理しています</strong><p>通常は数秒から数十秒ほどかかります。</p></div>';
    return;
  }
  if (!state.aiCards.length) {
    els.aiResultStatus.textContent = "";
    els.aiResultList.textContent = "";
    return;
  }

  const plans = state.aiCards.map(buildAiImportPlan);
  const newCount = plans.filter((plan) => plan.kind === "new").length;
  const updateCount = plans.filter((plan) => plan.kind === "existing").length;
  const unchangedCount = plans.filter((plan) => plan.kind === "unchanged").length;
  const conflictCount = plans.filter((plan) => plan.kind === "conflict").length;
  const trashCount = plans.filter((plan) => plan.kind === "trashed").length;
  const ambiguousCount = plans.filter((plan) => plan.kind === "ambiguous").length;
  const summary = [
    newCount ? `新規 ${newCount}件` : "",
    updateCount ? `既存へ追加 ${updateCount}件` : "",
    conflictCount ? `値の違いを確認 ${conflictCount}件` : "",
    unchangedCount ? `追加なし ${unchangedCount}件` : "",
    trashCount ? `ゴミ箱に一致 ${trashCount}件` : "",
    ambiguousCount ? `重複あり ${ambiguousCount}件` : ""
  ].filter(Boolean).join("・");
  els.aiResultStatus.textContent = `${state.aiCards.length}件のカード案。${summary || "内容を確認してください。"}`;

  const pending = newCount + updateCount + conflictCount;
  els.aiResultList.innerHTML = `
    <div class="ai-result-heading">
      <div><strong>${state.aiCards.length}件のカード案</strong><span>${escapeHtml(summary || "入力画面で内容を確認できます。")}</span></div>
      <span class="ai-review-badge">${pending ? "確認待ち" : unchangedCount === state.aiCards.length ? "登録済み" : "要確認"}</span>
    </div>
    ${state.aiCards.map((card, index) => aiCardMarkup(card, index, plans[index])).join("")}
  `;
}

function aiCardMarkup(card, index, plan = buildAiImportPlan(card)) {
  const meta = [
    card.trackType,
    simpleStatus(card.status),
    card.deadline ? `締切 ${formatDate(card.deadline)}` : "",
    card.eventDate ? `${card.eventType || "予定"} ${formatDate(card.eventDate)}` : "",
    card.priority && card.priority !== "未定" ? `志望度 ${card.priority}` : ""
  ].filter(Boolean);
  const esItems = Array.isArray(card.esItems) ? card.esItems : [];
  const { sections, other } = SHUKATSU_ORGANIZER.splitMemo(card.memo);
  const notes = [esItems.length ? "" : card.esContent, other].filter(Boolean).join("\n");
  const summaryRows = sections.map(({ label, text }) =>
    `<div><dt>${label}</dt><dd>${escapeHtml(text)}</dd></div>`).join("");
  const esPreview = esItems.length
    ? `<div class="ai-es-preview"><strong>ES ${esItems.length}問に分割</strong><ul>${esItems.map((item, itemIndex) => {
        const question = String(item.question || "").trim() || `質問 ${itemIndex + 1}`;
        return `<li>${escapeHtml(question)}</li>`;
      }).join("")}</ul></div>`
    : "";
  const planLabels = {
    new: plan.conflicts?.length ? "要確認・新規" : "新規カード",
    existing: "既存カードに追加",
    conflict: "既存値と相違あり",
    unchanged: "登録済み・追加なし",
    trashed: "ゴミ箱に登録済み",
    ambiguous: "重複カードあり"
  };
  const buttonLabels = {
    new: "入力画面で確認",
    existing: "追加内容を確認",
    conflict: "違いを見ながら編集",
    unchanged: "追加情報なし",
    trashed: "先にゴミ箱から復元",
    ambiguous: "先に重複を整理"
  };
  const addedLabels = (plan.addedFields || []).map((field) => importFieldLabels[field]).filter(Boolean);
  const conflictLabels = Array.from(new Set((plan.conflicts || []).map((field) => importFieldLabels[field] || "CSV内の異なる値")));
  const conflictDetailMarkup = importConflictDetailsMarkup(plan.conflictDetails);
  const disabled = ["unchanged", "trashed", "ambiguous"].includes(plan.kind);

  return `
    <article class="ai-result-card ai-result-${escapeAttribute(plan.kind)}">
      <div class="ai-result-card-main">
        <div class="ai-result-card-title">
          <strong>${escapeHtml(card.companyName)}</strong>
          <span class="ai-import-plan-badge ${escapeAttribute(plan.kind)}">${escapeHtml(planLabels[plan.kind] || "要確認")}</span>
        </div>
        <div class="ai-result-meta">${meta.map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div>
        ${addedLabels.length ? `<p class="ai-import-diff">追加する項目: ${escapeHtml(addedLabels.join("・"))}</p>` : ""}
        ${conflictLabels.length ? `<p class="ai-import-conflict">先に見つかった値を保持・要確認: ${escapeHtml(conflictLabels.join("・"))}</p>` : ""}
        ${conflictDetailMarkup}
        ${summaryRows ? `<dl class="organizer-summary">${summaryRows}</dl>` : ""}
        ${esPreview}
        ${card.interviewNotes ? `<details class="organizer-interview"><summary>面接対策メモ</summary><p>${escapeHtml(card.interviewNotes)}</p></details>` : ""}
        ${notes ? `<p>${escapeHtml(notes.slice(0, 260))}${notes.length > 260 ? "…" : ""}</p>` : (esItems.length || summaryRows || card.interviewNotes) ? "" : '<p class="ai-empty-note">メモ欄は空です。</p>'}
      </div>
      <button class="primary-button" data-ai-card-index="${index}" type="button" aria-label="${escapeAttribute(`${card.companyName}の${buttonLabels[plan.kind] || "入力画面で確認"}`)}" ${disabled ? "disabled" : ""}>${escapeHtml(buttonLabels[plan.kind] || "入力画面で確認")}</button>
    </article>
  `;
}

function importConflictDetailsMarkup(details, options = {}) {
  if (!Array.isArray(details) || !details.length) return "";
  const sensitiveFields = new Set(["mypageId", "officialUrl", "logoUrl", "mypageUrl"]);
  const editableFields = new Set([
    "mypageId", "officialUrl", "logoUrl", "status", "deadline", "eventDate", "eventType",
    "priority", "mypageUrl", "interviewNotes", "memo"
  ]);
  const items = details.map((detail, index) => {
    const label = importFieldLabels[detail.field] || detail.field;
    if (!options.embedded && sensitiveFields.has(detail.field)) {
      return `<li><strong>${escapeHtml(label)}</strong>: 値は確認画面の中だけで表示します。</li>`;
    }
    const existingValue = String(detail.existingValue || "未入力");
    const incomingValue = String(detail.incomingValue || "未入力");
    const action = options.embedded && editableFields.has(detail.field)
      ? `<button class="secondary-button import-conflict-use-button" type="button" data-import-conflict-index="${index}">取込値を使用</button>`
      : "";
    return `<li><span><strong>${escapeHtml(label)}</strong>: 現在「${escapeHtml(existingValue.slice(0, 180))}${existingValue.length > 180 ? "…" : ""}」／取込「${escapeHtml(incomingValue.slice(0, 180))}${incomingValue.length > 180 ? "…" : ""}」</span>${action}</li>`;
  }).join("");
  const guidance = options.embedded
    ? "現在の入力欄の値を維持する項目はそのままにし、変更したい項目だけ「取込値を使用」を押してから保存してください。"
    : "値は自動上書きしていません。確認画面で項目ごとに選べます。";
  const content = `<strong>${escapeHtml(guidance)}</strong><ul>${items}</ul>`;
  return options.embedded ? content : `<div class="ai-import-conflict-list">${content}</div>`;
}

function handleImportConflictValueChoice(event) {
  const button = event.target.closest("[data-import-conflict-index]");
  if (!button) return;
  const index = Number(button.dataset.importConflictIndex);
  const detail = state.entryImportConflictDetails[index];
  const field = detail?.field;
  const input = field ? els.entryForm.elements.namedItem(field) : null;
  if (!input || typeof input.value === "undefined") return;
  input.value = String(detail.incomingValue ?? "");
  if (input.closest?.("details")) input.closest("details").open = true;
  state.entryImportValueApplied = true;
  if (field === "trackType") updateTrackTypeHint();
  updateEntrySaveButton();
  input.focus();
  showToast(`${importFieldLabels[field] || "項目"}に取込値を反映しました。保存するまで確定しません。`);
}

function openAiCardDraft(index) {
  if (state.aiFileReadPending || state.aiGeneratePending) return;
  const card = state.aiCards[index];
  if (!card) return;
  const plan = buildAiImportPlan(card);
  if (plan.kind === "unchanged") {
    showToast("このカードに追加できる新情報はありません。");
    return;
  }
  if (plan.kind === "trashed") {
    showToast("同じカードがゴミ箱にあります。先に復元してください。");
    return;
  }
  if (plan.kind === "ambiguous") {
    showToast("同じ企業・種類のカードが複数あります。先に重複を整理してください。");
    return;
  }

  if (plan.kind === "conflict") {
    closeAiImportDialog(false);
    openEntryDialog(plan.existing, {
      isAiConflict: true,
      conflictDetails: plan.conflictDetails,
      importReviewKey: plan.reviewKey
    });
    return;
  }

  if (plan.kind === "existing") {
    closeAiImportDialog(false);
    openEntryDialog(plan.existing, {
      draft: plan.merged,
      isAiMerge: true,
      conflictDetails: plan.conflictDetails,
      importReviewKey: plan.reviewKey
    });
    return;
  }

  const now = new Date().toISOString();
  const draft = normalizeEntry({
    ...card,
    id: createId(),
    esItems: normalizeEsItems(card.esItems, card.esContent),
    createdAt: now,
    updatedAt: now,
    sortOrder: nextCompanySortOrder()
  });

  closeAiImportDialog(false);
  openEntryDialog(null, {
    draft,
    isAiDraft: true,
    conflictDetails: plan.conflictDetails,
    importReviewKey: plan.reviewKey
  });
}

async function handleEntrySubmit(event) {
  event.preventDefault();
  if (state.entrySavePending) return;

  const formData = new FormData(els.entryForm);
  const existingEntry = state.editingId
    ? state.entries.find((entry) => entry.id === state.editingId)
    : null;
  const baseEntry = existingEntry ? state.editingBaseEntry || existingEntry : null;
  const draftEntry = state.entryDraft;
  const sourceEntry = draftEntry || baseEntry;
  const sourceEsText = sourceEntry ? entryEsText(sourceEntry) : "";
  const esContent = els.entryForm.elements?.esContent?.readOnly
    ? sourceEsText
    : String(formData.get("esContent")).trim();
  const selectedStatus = String(formData.get("status"));
  // A date-only edit must not flatten a legacy status such as 一次面接 into 選考中.
  const preserveStatus = baseEntry && !draftEntry && selectedStatus === els.entryForm.dataset?.initialStatus;
  const requestedLogoUrl = String(formData.get("logoUrl") || "").trim();
  const eventDate = formData.get("eventDate") ?? sourceEntry?.eventDate ?? "";
  const eventTime = formData.get("eventTime") ?? sourceEntry?.eventTime ?? "";
  const additionalEvents = typeof formData.getAll === "function" ? readAdditionalEvents(formData) : sourceEntry?.additionalEvents || [];
  if (eventTime && !eventDate) {
    showToast("開始時刻に対応する予定日を入力してください。");
    els.entryForm.elements.eventDate.focus();
    return;
  }
  const previousLogoUrl = String(sourceEntry?.logoUrl || "").trim();
  if (requestedLogoUrl && requestedLogoUrl !== previousLogoUrl && !normalizeExternalImageUrl(requestedLogoUrl)) {
    showToast("企業アイコンは、公開HTTPSの画像URL（クエリ・#・ログイン情報なし）を入力してください。");
    return;
  }
  const entry = normalizeEntry({
    id: baseEntry?.id || draftEntry?.id || createId(),
    companyName: String(formData.get("companyName")).trim(),
    industry: sourceEntry?.industry || "",
    trackType: String(formData.get("trackType")),
    status: preserveStatus ? baseEntry.status : selectedStatus,
    deadline: String(formData.get("deadline")),
    eventDate, eventTime, additionalEvents,
    eventType: formData.get("eventType") ?? sourceEntry?.eventType ?? "",
    priority: String(formData.get("priority")),
    mypageId: String(formData.get("mypageId")).trim(),
    officialUrl: String(formData.get("officialUrl")).trim(),
    logoUrl: requestedLogoUrl,
    mypageUrl: String(formData.get("mypageUrl")).trim(),
    esContent,
    esItems: sourceEntry?.esItems?.length && esContent === sourceEsText
      ? sourceEntry.esItems
      : normalizeEsItems([], esContent),
    interviewNotes: String(formData.get("interviewNotes") ?? sourceEntry?.interviewNotes ?? "").trim(),
    memo: String(formData.get("memo")).trim(),
    createdAt: sourceEntry?.createdAt || new Date().toISOString(),
    updatedAt: baseEntry?.updatedAt || new Date().toISOString(),
    sortOrder: Number.isFinite(sourceEntry?.sortOrder) ? sourceEntry.sortOrder : nextCompanySortOrder(),
    deletedAt: baseEntry?.deletedAt || ""
  });

  if (!entry.companyName) {
    showToast("企業名を入力してください。");
    return;
  }

  const entryKey = aiImportIdentityKey(entry);
  const baseKey = existingEntry ? aiImportIdentityKey(existingEntry) : "";
  if (!existingEntry || entryKey !== baseKey) {
    const duplicate = state.entries.find((candidate) => (
      candidate.id !== existingEntry?.id && aiImportIdentityKey(candidate) === entryKey
    ));
    if (duplicate) {
      showToast(isTrashed(duplicate)
        ? "同じ企業・種類のカードがゴミ箱にあります。先に復元してください。"
        : "同じ企業・種類のカードは登録済みです。既存カードを編集してください。");
      return;
    }
  }

  const celebration = getEntryCelebration(entry, baseEntry);
  const draftKind = state.entryDraftKind;
  const importReviewKey = state.entryImportReviewKey;
  const handoffTrack = draftKind === "handoff" ? draftEntry?.trackType || "" : "";
  const saveScope = state.mode === "cloud" ? captureUserScope() : null;
  state.entrySavePending = true;
  updateEntrySaveButton();

  try {
    let savedEntry = entry;

    if (state.mode === "cloud") {
      if (!state.session) {
        showToast("ログインすると保存できます。");
        return;
      }

      const saved = existingEntry ? await updateCloudEntry(entry, baseEntry) : await createCloudEntry(entry);
      if (!saved) return;
      savedEntry = saved;
      if (existingEntry) {
        state.entries = state.entries.map((item) => (item.id === saved.id ? saved : item));
      } else {
        state.entries = [saved, ...state.entries];
      }
    } else {
      savedEntry = normalizeEntry({ ...entry, updatedAt: new Date().toISOString() });
      const nextEntries = existingEntry
        ? state.entries.map((item) => (item.id === savedEntry.id ? savedEntry : item))
        : [savedEntry, ...state.entries];
      if (!saveLocalEntries(nextEntries)) return;
      state.entries = nextEntries;
    }

    if (importReviewKey && ["ai", "ai-merge", "ai-conflict"].includes(draftKind)) {
      state.aiReviewedConflictKeys.add(importReviewKey);
      const importedCard = state.aiCards.find((card) => aiImportIdentityKey(card) === aiImportIdentityKey(savedEntry));
      const postSaveReviewKey = importedCard ? buildAiImportPlan(importedCard).reviewKey : "";
      if (postSaveReviewKey) state.aiReviewedConflictKeys.add(postSaveReviewKey);
    }
    globalThis.window?.SHUKATSU_ES_DRAFTS?.entry.stop({ saved: true });
    resetEntryForm();
    els.entryDialog.close();
    if (!existingEntry && state.archiveView) {
      state.archiveView = false;
      resetCompanyFilters();
    }
    render();
    const returnToImport = ["ai", "ai-merge", "ai-conflict"].includes(draftKind) && state.aiCards.length;
    if (returnToImport && celebration) {
      state.aiReturnAfterCelebration = true;
    } else if (returnToImport) {
      openAiImportDialog({ focusResults: true });
    }
    if (draftKind === "branch") openCompanyDetail(savedEntry.id);
    if (celebration) {
      showCelebration(savedEntry, celebration);
    } else if (handoffTrack) {
      showToast(`${handoffTrack}として新しく引き継ぎました。`);
    } else if (draftKind === "ai-merge") {
      showToast("新情報を既存カードに追加しました。");
    } else if (draftKind === "ai-conflict") {
      showToast("違いを確認して既存カードを更新しました。");
    } else if (draftKind === "ai") {
      showToast("取込カード案を保存しました。");
    } else {
      showToast(existingEntry ? "更新しました。" : "保存しました。");
    }
  } finally {
    if (!saveScope || isCurrentUserScope(saveScope)) {
      state.entrySavePending = false;
      updateEntrySaveButton();
    }
  }
}

function handleEditEntry(id) {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) {
    showToast("編集するデータが見つかりません。");
    return;
  }

  openEntryDialog(entry);
}

function selectionLabel(entry) {
  return `${entry.companyName} ／ ${entry.trackType === "インターン" ? "未分類インターン" : entry.trackType}`;
}

function confirmSelectionDelete(entry) {
  if (state.selectionDeletePrompt) return Promise.resolve(false);
  els.deleteSelectionTarget.textContent = selectionLabel(entry);
  const otherBranches = window.SHUKATSU_GROUPS.branches(state.entries, entry).filter(item => item.id !== entry.id);
  els.deleteSelectionNote.textContent = otherBranches.length
    ? `この選考だけをゴミ箱へ移します。${otherBranches.map(item => item.trackType).join("・")}のES・メモ・進捗はそのまま残ります。`
    : "この企業で最後の選考のため、企業カードも一覧から非表示になります。保存済みの情報はゴミ箱に残ります。";
  return new Promise(resolve => {
    state.selectionDeletePrompt = { resolve };
    els.deleteSelectionDialog.showModal();
    els.cancelDeleteSelectionButton.focus();
  });
}

function finishSelectionDeletePrompt(confirmed = false) {
  const prompt = state.selectionDeletePrompt;
  state.selectionDeletePrompt = null;
  if (els.deleteSelectionDialog.open) els.deleteSelectionDialog.close();
  prompt?.resolve(confirmed);
}

function hasUnsavedSelectionDetails(id) {
  if (!els.companyDetailDialog.open || state.detailEditingId !== id || !state.detailBaseEntry) return false;
  return JSON.stringify(collectDetailEsItems()) !== JSON.stringify(state.detailBaseEntry.esItems)
    || els.detailMemoInput.value.trim() !== state.detailBaseEntry.memo
    || (els.detailInterviewNotesInput?.value ?? "").trim() !== (state.detailBaseEntry.interviewNotes ?? "");
}

function updateSelectionDeleteControls() {
  const detail = state.entries.find(item => item.id === state.detailEditingId);
  els.deleteBranchButton.hidden = !detail || isTrashed(detail);
  els.deleteBranchButton.textContent = detail ? `${detail.trackType === "インターン" ? "未分類インターン" : detail.trackType}を削除` : "この選考を削除";
  els.deleteBranchButton.disabled = state.pendingSelectionChanges.has(state.detailEditingId);
  els.deleteEntryButton.disabled = state.pendingSelectionChanges.has(state.editingId);
}

async function handleDeleteEntry(id) {
  const entry = state.entries.find(item => item.id === id && !isTrashed(item));
  if (!entry || state.pendingSelectionChanges.has(id)) return;
  if (state.entrySavePending || state.detailSavePending || state.pendingStatusChanges.has(id)) {
    showToast("保存が終わってから、もう一度お試しください。");
    return;
  }
  if (hasUnsavedSelectionDetails(id)) {
    showToast("編集中のES・メモを残すため、先に「詳細を保存」を押してください。");
    return;
  }
  if (!canUseCloudTrash()) return;
  const scope = captureUserScope();
  if (!await confirmSelectionDelete(entry) || !isCurrentUserScope(scope)) return;
  if (state.entries.find(item => item.id === id) !== entry) {
    showToast("この選考が更新されています。内容を確認してから、もう一度削除してください。");
    return;
  }
  if (!await setSelectionTrashed(entry, true, scope)) return;
  if (state.editingId === id) { resetEntryForm(); els.entryDialog.close(); }
  if (state.detailEditingId === id) closeCompanyDetail({ allowDiscard: true });
  showToast(`「${selectionLabel(entry)}」だけをゴミ箱に移しました。ゴミ箱から復元できます。`);
}

async function handleRestoreEntry(id) {
  const entry = state.entries.find(item => item.id === id && isTrashed(item));
  if (!entry) return false;
  const scope = captureUserScope();
  if (!await setSelectionTrashed(entry, false, scope)) return false;
  showToast(`「${selectionLabel(entry)}」を復元しました。`);
  return true;
}

async function setSelectionTrashed(entry, trashed, scope) {
  const pending = state.pendingSelectionChanges;
  if (!isCurrentUserScope(scope) || pending.has(entry.id) || state.entries.find(item => item.id === entry.id) !== entry
    || isTrashed(entry) === trashed || !canUseCloudTrash()) return false;
  pending.add(entry.id);
  updateSelectionDeleteControls();
  try {
    const deletedAt = trashed ? new Date().toISOString() : "";
    let saved;
    if (state.mode === "cloud") {
      if (!scope.userId || !entry.updatedAt) {
        showToast("同期更新してから、もう一度お試しください。");
        return false;
      }
      // Update only the selected row's trash flag. Never resend ES, notes or sibling selections.
      const { data, error } = await supabaseClient.from("entries")
        .update({ deleted_at: deletedAt || null })
        .eq("id", entry.id).eq("user_id", scope.userId).eq("updated_at", entry.updatedAt).select("*");
      if (!isCurrentUserScope(scope)) return false;
      if (error) throw error;
      if (data?.length !== 1 || data[0].id !== entry.id) {
        showToast("別の更新があったため変更していません。同期更新して、内容を確認してください。");
        return false;
      }
      saved = fromDbEntry(data[0]);
    } else {
      saved = { ...entry, deletedAt, updatedAt: new Date().toISOString() };
      const next = state.entries.map(item => item === entry ? saved : item);
      if (!saveLocalEntries(next)) return false;
    }
    if (state.entries.find(item => item.id === entry.id) !== entry) {
      showToast("途中で画面のデータが更新されました。同期更新して結果を確認してください。");
      return false;
    }
    state.entries = state.entries.map(item => item === entry ? saved : item);
    return true;
  } catch {
    if (isCurrentUserScope(scope)) showToast("変更を保存できませんでした。接続を確認して、もう一度お試しください。");
    return false;
  } finally {
    pending.delete(entry.id);
    if (isCurrentUserScope(scope)) { render(); updateSelectionDeleteControls(); }
  }
}

async function restoreCompanyBranch(id) {
  const scope = captureUserScope();
  if (await handleRestoreEntry(id) && isCurrentUserScope(scope)) {
    els.addBranchDialog.close();
    openCompanyDetail(id);
  }
}

async function handlePermanentDeleteEntry(id) {
  if (state.trashDeletePending) return;

  const entryToDelete = state.entries.find((entry) => entry.id === id);
  if (!entryToDelete) {
    showToast("完全削除する企業が見つかりません。");
    return;
  }

  if (!isTrashed(entryToDelete)) {
    showToast("ゴミ箱にない企業は完全削除できません。");
    return;
  }

  const confirmation = window.prompt(
    `「${selectionLabel(entryToDelete)}」を完全に削除します。\nこの選考の企業情報・ES・メモは復元できなくなります。\n続けるには「完全削除」と入力してください。`
  );
  if (confirmation === null) return;
  if (confirmation.trim() !== "完全削除") {
    showToast("確認文字が一致しないため、削除しませんでした。");
    return;
  }

  if (!canUseCloudTrash()) return;

  const deleteScope = state.mode === "cloud" ? captureUserScope() : null;
  state.trashDeletePending = true;
  renderCompanyList();
  try {
    if (state.mode === "cloud") {
      const { data, error } = await supabaseClient
        .from("entries")
        .delete()
        .eq("id", id)
        .not("deleted_at", "is", null)
        .select("id");
      if (!isCurrentUserScope(deleteScope)) return;
      if (error) {
        showToast(error.message);
        return;
      }
      if (!Array.isArray(data) || data.length !== 1) {
        await loadCloudData();
        showToast("別の端末で状態が変わったため、最新のゴミ箱を読み込みました。");
        return;
      }
    } else {
      const nextEntries = state.entries.filter((entry) => entry.id !== id);
      if (!saveLocalEntries(nextEntries)) return;
    }

    state.entries = state.entries.filter((entry) => entry.id !== id);
    render();
    showToast(`「${selectionLabel(entryToDelete)}」を完全に削除しました。`);
  } finally {
    if (!deleteScope || isCurrentUserScope(deleteScope)) {
      state.trashDeletePending = false;
      renderCompanyList();
    }
  }
}

async function handleEmptyTrash() {
  if (state.trashDeletePending) return;

  const entriesToDelete = trashedEntries();
  if (entriesToDelete.length === 0) {
    showToast("ゴミ箱は空です。");
    return;
  }

  const expectedText = `${entriesToDelete.length}件を完全削除`;
  const confirmation = window.prompt(
    `ゴミ箱にある選考 ${entriesToDelete.length}件をすべて完全に削除します。\n企業情報・ES・メモは復元できなくなります。\n続けるには「${expectedText}」と入力してください。`
  );
  if (confirmation === null) return;
  if (confirmation.trim() !== expectedText) {
    showToast("確認文字が一致しないため、削除しませんでした。");
    return;
  }

  if (!canUseCloudTrash()) return;

  const idsToDelete = entriesToDelete.map((entry) => entry.id);
  const deleteScope = state.mode === "cloud" ? captureUserScope() : null;
  state.trashDeletePending = true;
  renderCompanyList();
  try {
    if (state.mode === "cloud") {
      const { data, error } = await supabaseClient
        .from("entries")
        .delete()
        .in("id", idsToDelete)
        .not("deleted_at", "is", null)
        .select("id");
      if (!isCurrentUserScope(deleteScope)) return;
      if (error) {
        showToast(error.message);
        return;
      }
      if (!Array.isArray(data) || data.length !== idsToDelete.length) {
        await loadCloudData();
        showToast("別の端末で状態が変わったため、最新のゴミ箱を読み込みました。");
        return;
      }
    } else {
      const deletedIds = new Set(idsToDelete);
      const nextEntries = state.entries.filter((entry) => !deletedIds.has(entry.id));
      if (!saveLocalEntries(nextEntries)) return;
    }

    const deletedIds = new Set(idsToDelete);
    state.entries = state.entries.filter((entry) => !deletedIds.has(entry.id));
    render();
    showToast(`ゴミ箱の選考 ${idsToDelete.length}件を完全に削除しました。`);
  } finally {
    if (!deleteScope || isCurrentUserScope(deleteScope)) {
      state.trashDeletePending = false;
      renderCompanyList();
    }
  }
}

function openCompanyDetail(id) {
  const entry = state.entries.find((item) => item.id === id);
  if (!entry) {
    showToast("詳細を開くデータが見つかりません。");
    return;
  }

  recordCompanyQuick(id);
  const values = normalizeEntry(entry);
  state.detailEditingId = values.id;
  state.detailBaseEntry = values;
  els.detailCompanyTitle.textContent = values.companyName || "企業詳細";
  els.detailCompanyMeta.textContent = [
    values.trackType,
    simpleStatus(values.status),
    values.priority && values.priority !== "未定" ? `志望度 ${values.priority}` : ""
  ].filter(Boolean).join(" ・ ");
  els.detailMemoInput.value = values.memo;
  els.detailInterviewNotesInput.value = values.interviewNotes;
  document.querySelector("#detailInterviewField").open = Boolean(values.interviewNotes?.trim());
  renderDetailTasks();
  els.detailEsSearchInput.value = "";
  state.detailEsMode = values.esItems.length > 0 ? "read" : "edit";
  renderDetailInfoSummary(values);
  renderDetailBranches(values);
  renderDetailEsItems(values.esItems.length > 0 ? values.esItems : [createEsItem()]);
  renderTemplateOptions();
  setDetailTab(state.detailTab);
  globalThis.window?.SHUKATSU_ES_DRAFTS?.detail.start({
    owner: companyOrderOwner(), target: "detail:" + values.id, revision: values.updatedAt,
    sync: state.personalSync?.forDraft(),
    form: els.companyDetailForm, capture: captureDetailDraft, restore: restoreDetailDraft
  });

  if (typeof els.companyDetailDialog.showModal === "function") {
    els.companyDetailDialog.showModal();
  } else {
    els.companyDetailDialog.setAttribute("open", "");
  }
}

function closeCompanyDetail(options = {}) {
  const allowDiscard = options.allowDiscard === true;
  const afterSave = options.afterSave === true;
  if (state.detailSavePending && !afterSave) {
    showToast("保存が終わってから閉じてください。");
    return false;
  }
  if (!allowDiscard && !afterSave && hasUnsavedSelectionDetails(state.detailEditingId)) {
    const saved = globalThis.window?.SHUKATSU_ES_DRAFTS?.detail.flush();
    if (!window.confirm(saved ? "ES・メモは下書きに保存しました。編集を閉じますか？"
      : "現在の入力は下書きに保存できていません。変更を破棄して閉じますか？")) return false;
  }
  globalThis.window?.SHUKATSU_ES_DRAFTS?.detail.stop({ saved: afterSave });
  state.detailEditingId = null;
  state.detailBaseEntry = null;
  els.companyDetailForm.reset();
  els.detailEsSearchInput.value = "";
  els.detailEsList.textContent = "";
  els.detailInfoSummary.textContent = "";
  els.detailTasks.textContent = "";
  els.companyDetailDialog.close();
  return true;
}

function setDetailTab(tabName) {
  const nextTab = detailTabs.includes(tabName) ? tabName : "basic";
  state.detailTab = nextTab;

  els.detailTabs.forEach((tab) => {
    const active = tab.dataset.detailTab === nextTab;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });

  els.detailPanels.forEach((panel) => {
    const active = panel.dataset.detailPanel === nextTab;
    panel.classList.toggle("active", active);
    panel.hidden = !active;
  });
}

function handleDetailTabKeydown(event) {
  const index = detailTabs.indexOf(event.currentTarget.dataset.detailTab);
  if (index < 0) return;
  let nextIndex;
  if (event.key === "ArrowRight") nextIndex = (index + 1) % detailTabs.length;
  else if (event.key === "ArrowLeft") nextIndex = (index - 1 + detailTabs.length) % detailTabs.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = detailTabs.length - 1;
  else return;
  event.preventDefault();
  const nextTab = detailTabs[nextIndex];
  setDetailTab(nextTab);
  els.detailTabs[nextIndex].focus();
}

function setDetailEsMode(mode) {
  const nextMode = detailEsModes.includes(mode) ? mode : "read";
  state.detailEsMode = nextMode;

  els.detailEsModeButtons.forEach((button) => {
    const active = button.dataset.esMode === nextMode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  els.detailEsList.classList.toggle("read-mode", nextMode === "read");
  els.detailEsList.classList.toggle("edit-mode", nextMode === "edit");
}

function renderDetailInfoSummary(entry) {
  const officialUrl = normalizeExternalUrl(entry.officialUrl);
  const mypageUrl = normalizeExternalUrl(entry.mypageUrl);
  const items = [
    ["ステータス", simpleStatus(entry.status)],
    ["種類", entry.trackType],
    ["志望度", entry.priority === "未定" ? "未設定" : entry.priority],
    ["締切", entry.deadline ? formatDate(entry.deadline) : "未設定"],
    ...(!entry.eventDate && !entry.additionalEvents?.length ? [["予定", "未設定"]] : [])
  ];

  els.detailInfoSummary.innerHTML = [
    ...items.map(([label, value]) => detailInfoItem(label, value)),
    entry.eventDate || entry.additionalEvents?.length ? scheduleSummaryMarkup(entry) : "",
    detailMypageIdMarkup(entry),
    officialUrl ? detailInfoLink("企業公式サイト", officialUrl, "公式サイトを開く") : detailInfoItem("企業公式サイト", "未登録"),
    mypageUrl ? detailInfoLink("企業マイページ", mypageUrl, "マイページを開く", isTrashed(entry) ? "" : entry.id) : detailInfoItem("企業マイページ", "未登録")
  ].join("");
}

function scheduleSummaryMarkup(entry) {
  const events = entryEvents(entry).sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  return `<div class="detail-info-item event-summary"><span>予定（${events.length}件）</span>${events.map(event =>
    `<strong>${escapeHtml(event.date.replaceAll("-", "/"))}　${escapeHtml(event.time || "時刻未定")}　${escapeHtml(event.type || "予定")}</strong>`
  ).join("")}</div>`;
}

function detailInfoItem(label, value) {
  return `
    <div class="detail-info-item">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
    </div>
  `;
}

function detailMypageIdMarkup(entry) {
  if (!entry.mypageId?.trim() || isTrashed(entry)) return detailInfoItem("マイページID", entry.mypageId || "未登録");
  return `
    <div class="detail-info-item">
      <div class="detail-id-heading">
        <span>マイページID</span>
        <button type="button" class="secondary-button small-button detail-copy-id" data-copy-mypage-id="${escapeAttribute(entry.id)}" aria-live="polite">コピー</button>
      </div>
      <strong>${escapeHtml(entry.mypageId)}</strong>
    </div>
  `;
}

function detailInfoLink(label, url, text, mypageEntryId = "") {
  const visit = mypageEntryId ? ` data-visit-mypage="${escapeAttribute(mypageEntryId)}"` : "";
  return `
    <div class="detail-info-item">
      <span>${escapeHtml(label)}</span>
      <a class="detail-info-link"${visit} href="${escapeAttribute(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>
    </div>
  `;
}

function normalizeCompanyName(value) {
  return String(value || "").replace(/[\s　]+/g, "").toLowerCase();
}

function handleDetailSwipePointerDown(event) {
  if (event.pointerType === "mouse") return;
  if (event.target.closest("input, textarea, select, button, a")) return;

  detailSwipeState.pointerId = event.pointerId;
  detailSwipeState.startX = event.clientX;
  detailSwipeState.startY = event.clientY;
  capturePointer(els.detailTabPanels, event.pointerId);
}

function handleDetailSwipePointerUp(event) {
  if (detailSwipeState.pointerId !== event.pointerId) return;

  const deltaX = event.clientX - detailSwipeState.startX;
  const deltaY = event.clientY - detailSwipeState.startY;
  const isHorizontalSwipe = Math.abs(deltaX) > 56 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4;

  if (isHorizontalSwipe) {
    setDetailTab(deltaX < 0 ? "es" : "basic");
  }

  resetDetailSwipe(event);
}

function resetDetailSwipe(event) {
  releasePointer(els.detailTabPanels, detailSwipeState.pointerId);
  detailSwipeState.pointerId = null;
  detailSwipeState.startX = 0;
  detailSwipeState.startY = 0;
  event?.preventDefault?.();
}

function renderDetailEsItems(items) {
  els.detailEsList.innerHTML = items.map(esEditorCard).join("");
  updateDetailEsCharCounts();
  filterDetailEsCards();
  setDetailEsMode(state.detailEsMode);
}

function esEditorCard(item) {
  const value = normalizeEsItem(item);
  const title = esItemTitle(value);
  const activeVariant = getActiveEsVariant(value);
  const activeVariantId = activeVariant?.id || value.variants[0]?.id || "";
  const templateOptions = templateOptionsMarkup();
  const tabs = value.variants
    .map((variant, index) => {
      const active = variant.id === activeVariantId;
      return `
        <button class="es-variant-tab ${active ? "active" : ""}" data-es-variant-tab="${escapeAttribute(variant.id)}" type="button">
          ${escapeHtml(esVariantUiTitle(variant, index, value.variants.length))}
        </button>
      `;
    })
    .join("");
  const panes = value.variants
    .map((variant) => {
      const active = variant.id === activeVariantId;
      return `
        <div class="es-variant-pane" data-es-variant-id="${escapeAttribute(variant.id)}" ${active ? "" : "hidden"}>
          <label>
            回答の見出し
            <input data-es-variant-label value="${escapeAttribute(variant.label)}" placeholder="例: 400字 / 600字 / 一次面接用" />
          </label>
          <div class="es-template-tools">
            <label>
              保存した型をこの回答に使う
              <select data-es-template-select ${state.templates.length === 0 ? "disabled" : ""}>
                ${templateOptions}
              </select>
            </label>
            <div class="es-template-actions">
              <button class="secondary-button small-button" data-es-insert-template type="button" ${state.templates.length === 0 ? "disabled" : ""}>この回答に入れる</button>
              <button class="secondary-button small-button" data-es-copy-template type="button" ${state.templates.length === 0 ? "disabled" : ""}>コピー</button>
            </div>
          </div>
          <label>
            回答
            <textarea class="es-answer-input" data-es-answer rows="9" placeholder="回答をここに書く">${escapeHtml(variant.answer)}</textarea>
            <span class="char-count" data-es-count>${escapeHtml(esDraftCountText(value.question, variant))}</span>
          </label>
          <p class="es-local-check" data-es-local-check role="status" aria-live="polite"></p>
        </div>
      `;
    })
    .join("");

  return `
    <article class="es-editor-card" data-es-id="${escapeAttribute(value.id)}" data-active-variant-id="${escapeAttribute(activeVariantId)}">
      <div class="es-card-heading">
        <div class="es-card-title">
          <button class="es-drag-handle" data-es-drag-handle type="button" aria-label="長押ししてES質問を並べ替え">並べ替え</button>
          <button class="es-title-button" data-es-toggle type="button" aria-expanded="false">
            <strong data-es-title>${escapeHtml(title)}</strong>
          </button>
        </div>
        <button class="delete-button" data-es-delete type="button">削除</button>
      </div>
      ${esReadBlock(value)}
      <div class="es-card-body" data-es-body hidden>
        <label>
          質問
          <input class="es-question-input" data-es-question value="${escapeAttribute(value.question)}" placeholder="例: 学生時代に力を入れたことを教えてください。" />
        </label>
        <div class="es-variant-toolbar">
          <div class="es-variant-tabs" data-es-variant-tabs>${tabs}</div>
          <button class="secondary-button small-button" data-es-add-variant type="button">＋ 字数別回答</button>
        </div>
        <div class="es-variant-panes">${panes}</div>
        <button class="delete-button subtle-delete" data-es-delete-variant type="button">この回答だけ削除</button>
      </div>
    </article>
  `;
}

function esReadBlock(item) {
  const answers = item.variants
    .map((variant) => {
      const answer = variant.answer.trim();
      const empty = !answer;
      return `
        <section class="es-read-answer" data-es-read-answer>
          <div class="es-read-answer-heading">
            <span class="char-count">${escapeHtml(esDraftCountText(item.question, variant))}</span>
          </div>
          <p class="${empty ? "empty-answer" : ""}" data-es-read-answer-text>${escapeHtml(answer || "回答未入力")}</p>
          <button class="secondary-button small-button" data-es-copy-answer type="button" ${empty ? "disabled" : ""}>回答をコピー</button>
        </section>
      `;
    })
    .join("");

  return `
    <div class="es-read-card" data-es-read>
      <div class="es-read-answers">${answers}</div>
      <button class="edit-button es-read-edit-button" data-es-edit-card type="button">この質問を編集</button>
    </div>
  `;
}

function addDetailEsItem(item = createEsItem()) {
  setDetailEsMode("edit");
  els.detailEsList.insertAdjacentHTML("beforeend", esEditorCard(item));
  updateDetailEsCharCounts();
  const lastCard = els.detailEsList.querySelector(".es-editor-card:last-child");
  setEsCardExpanded(lastCard, true);
  lastCard?.querySelector("[data-es-question]")?.focus();
}

function ensureDetailHasEsItem() {
  if (!els.detailEsList.querySelector(".es-editor-card")) {
    addDetailEsItem();
  }
}

function collectDetailEsItems() {
  return Array.from(els.detailEsList.querySelectorAll(".es-editor-card"))
    .map(collectEsItemFromCard)
    .filter((item) => item.question || item.variants.some((variant) => variant.label || variant.answer));
}

// Preserve text and empty variants while editing. The final save still uses
// the normal validation and normalization path.
function captureDetailDraft() {
  const items = Array.from(els.detailEsList.querySelectorAll(".es-editor-card"), card => ({
    id: card.dataset.esId,
    question: card.querySelector("[data-es-question]")?.value || "",
    activeVariantId: card.dataset.activeVariantId,
    variants: Array.from(card.querySelectorAll("[data-es-variant-id]"), pane => ({
      id: pane.dataset.esVariantId,
      label: pane.querySelector("[data-es-variant-label]")?.value || "",
      answer: pane.querySelector("[data-es-answer]")?.value || ""
    }))
  }));
  return { items, memo: els.detailMemoInput.value, interviewNotes: els.detailInterviewNotesInput.value };
}

function restoreDetailDraft(data) {
  if (!Array.isArray(data.items)) throw new Error("Invalid draft");
  const items = data.items.slice(0, 200).map(item => ({
    ...item,
    variants: (Array.isArray(item.variants) ? item.variants : []).slice(0, 20).map(variant => ({
      ...variant, label: variant.label || "下書き"
    }))
  }));
  state.detailEsMode = "edit";
  renderDetailEsItems(items.length ? items : [createEsItem()]);
  Array.from(els.detailEsList.querySelectorAll(".es-editor-card")).forEach((card, index) => {
    const item = data.items[index];
    if (!item) return;
    const question = card.querySelector("[data-es-question]");
    if (question) question.value = item.question || "";
    Array.from(card.querySelectorAll("[data-es-variant-id]")).forEach((pane, variantIndex) => {
      const variant = item.variants?.[variantIndex];
      if (!variant) return;
      const label = pane.querySelector("[data-es-variant-label]");
      const answer = pane.querySelector("[data-es-answer]");
      if (label) label.value = variant.label || "";
      if (answer) answer.value = variant.answer || "";
    });
    setEsCardExpanded(card, true);
    updateEsCardSummary(card);
  });
  els.detailMemoInput.value = data.memo || "";
  els.detailInterviewNotesInput.value = data.interviewNotes || "";
  document.querySelector("#detailInterviewField").open = Boolean(data.interviewNotes);
  renderDetailTasks();
  updateDetailEsCharCounts();
  if (data.items.some(item => item.question || item.variants?.some(variant => variant.label || variant.answer))) setDetailTab("es");
  else setDetailTab("basic");
}

function collectEsItemFromCard(card) {
  const variants = Array.from(card.querySelectorAll("[data-es-variant-id]"))
    .map((pane) => ({
      id: pane.dataset.esVariantId || createId(),
      label: pane.querySelector("[data-es-variant-label]")?.value.trim() || "",
      answer: pane.querySelector("[data-es-answer]")?.value.trim() || ""
    }));
  // Keep the empty variant's ID for a question with no answer yet.
  // normalizeEsVariants drops unused empty variants when there are other answers.

  const normalized = normalizeEsItem({
    id: card.dataset.esId || createId(),
    question: card.querySelector("[data-es-question]")?.value.trim() || "",
    variants,
    activeVariantId: card.dataset.activeVariantId || variants[0]?.id || ""
  });
  return normalized;
}

function toggleEsCard(card) {
  if (!card) return;
  const body = card.querySelector("[data-es-body]");
  setEsCardExpanded(card, body?.hidden);
}

function setEsCardExpanded(card, expanded) {
  if (!card) return;
  const body = card.querySelector("[data-es-body]");
  const toggle = card.querySelector("[data-es-toggle]");
  if (!body || !toggle) return;
  body.hidden = !expanded;
  toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
  card.classList.toggle("is-open", expanded);
}

function selectEsVariant(card, variantId) {
  if (!card || !variantId) return;
  card.dataset.activeVariantId = variantId;
  card.querySelectorAll("[data-es-variant-tab]").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.esVariantTab === variantId);
  });
  card.querySelectorAll("[data-es-variant-id]").forEach((pane) => {
    pane.hidden = pane.dataset.esVariantId !== variantId;
  });
  updateEsCardSummary(card);
}

function addEsVariant(card) {
  if (!card) return;
  const item = collectEsItemFromCard(card);
  if (item.variants.length >= 20) {
    showToast("回答は1つの質問につき20件までです。不要な回答を整理してから追加してください。");
    return;
  }
  const variant = createEsVariant(`${item.variants.length + 1}案`, "");
  item.variants.push(variant);
  item.activeVariantId = variant.id;
  replaceEsCard(card, item, true);
  const replacement = els.detailEsList.querySelector(`[data-es-id="${cssEscape(item.id)}"]`);
  replacement?.querySelector(`[data-es-variant-id="${cssEscape(variant.id)}"] [data-es-variant-label]`)?.focus();
}

function deleteEsVariant(card) {
  if (!card) return;
  const item = collectEsItemFromCard(card);
  if (item.variants.length <= 1) {
    showToast("回答は最低1つ残します。");
    return;
  }

  item.variants = item.variants.filter((variant) => variant.id !== card.dataset.activeVariantId);
  item.activeVariantId = item.variants[0]?.id || "";
  replaceEsCard(card, item, true);
  showToast("この回答だけ削除しました。");
}

function replaceEsCard(card, item, expanded) {
  const html = esEditorCard(item);
  card.insertAdjacentHTML("afterend", html);
  const replacement = card.nextElementSibling;
  card.remove();
  setEsCardExpanded(replacement, expanded);
  updateDetailEsCharCounts();
  filterDetailEsCards();
  setDetailEsMode(state.detailEsMode);
}

function handleDetailEsInput(event) {
  const card = event.target.closest(".es-editor-card");
  updateDetailEsCharCounts();
  if (card) updateEsCardSummary(card);
  filterDetailEsCards();
}

function updateEsCardSummary(card) {
  if (!card) return;
  const item = collectEsItemFromCard(card);
  const title = card.querySelector("[data-es-title]");
  if (title) title.textContent = esItemTitle(item);
  card.querySelectorAll("[data-es-variant-tab]").forEach((tab, index) => {
    const variant = item.variants.find((candidate) => candidate.id === tab.dataset.esVariantTab);
    if (variant) tab.textContent = esVariantUiTitle(variant, index, item.variants.length);
  });
  const readBlock = card.querySelector("[data-es-read]");
  if (readBlock) readBlock.outerHTML = esReadBlock(item);
}

function filterDetailEsCards() {
  const query = normalizeSearchText(els.detailEsSearchInput.value);
  els.detailEsList.querySelectorAll(".es-editor-card").forEach((card) => {
    if (!query) {
      card.hidden = false;
      return;
    }
    const item = collectEsItemFromCard(card);
    const haystack = normalizeSearchText([
      item.question,
      ...item.variants.flatMap((variant) => [variant.label, variant.answer, `${countCharacters(variant.answer)}字`])
    ].join(" "));
    card.hidden = !haystack.includes(query);
  });
}

function handleEsReorderPointerDown(event) {
  const handle = event.target.closest("[data-es-drag-handle]");
  if (!handle) return;

  const card = handle.closest(".es-editor-card");
  if (!card) return;

  cancelEsReorder();
  esDragState.card = card;
  esDragState.pointerId = event.pointerId;
  esDragState.startX = event.clientX;
  esDragState.startY = event.clientY;
  esDragState.longPressTimer = window.setTimeout(startEsReorder, event.pointerType === "mouse" ? 160 : 320);
  card.classList.add("is-reorder-pending");
  capturePointer(els.detailEsList, event.pointerId);
  event.preventDefault();
}

function handleEsReorderPointerMove(event) {
  if (!esDragState.card || esDragState.pointerId !== event.pointerId) return;

  const moved = Math.hypot(event.clientX - esDragState.startX, event.clientY - esDragState.startY);
  if (!esDragState.isDragging && moved > 24) {
    cancelEsReorder(event);
    return;
  }

  if (!esDragState.isDragging) return;

  updateFloatingReorder(esDragState, event);
  const nextCard = findCardAfterPointer(els.detailEsList, ".es-editor-card:not(.is-reordering)", esDragState.card, event.clientY);
  moveReorderCard(els.detailEsList, ".es-editor-card", esDragState.card, nextCard, esDragState.placeholder);
  event.preventDefault();
}

function moveReorderCard(container, selector, activeCard, nextCard, placeholder = null) {
  const movingNode = placeholder || activeCard;
  if (!activeCard || !movingNode || isSameInsertionPoint(container, selector, activeCard, movingNode, nextCard)) return false;

  if (nextCard) {
    container.insertBefore(movingNode, nextCard);
  } else {
    container.appendChild(movingNode);
  }
  return true;
}

function isSameInsertionPoint(container, selector, activeCard, movingNode, nextCard) {
  const cards = Array.from(container.children)
    .filter((card) => card === movingNode || (card.matches?.(selector) && card !== activeCard && !card.hidden));
  const currentIndex = cards.indexOf(movingNode);
  if (currentIndex === -1) return false;

  let targetIndex = nextCard ? cards.indexOf(nextCard) : cards.length;
  if (targetIndex === -1) return false;
  if (targetIndex > currentIndex) targetIndex -= 1;
  return targetIndex === currentIndex;
}

function startEsReorder() {
  if (!esDragState.card) return;

  esDragState.isDragging = true;
  esDragState.card.classList.remove("is-reorder-pending");
  esDragState.card.classList.add("is-reordering");
  els.detailEsList.classList.add("is-reordering-list");
  beginFloatingReorder(esDragState, els.detailEsList);
}

function finishEsReorder(event) {
  if (!esDragState.card || esDragState.pointerId !== event.pointerId) return;

  const wasDragging = esDragState.isDragging;
  resetEsReorderState(event.pointerId, wasDragging);
  if (wasDragging) showToast("ESの順番を入れ替えました。");
}

function cancelEsReorder(event = null) {
  if (!esDragState.card) return;
  resetEsReorderState(event?.pointerId);
}

function resetEsReorderState(pointerId = null, commit = false) {
  window.clearTimeout(esDragState.longPressTimer);
  finishFloatingReorder(esDragState, els.detailEsList, commit);
  esDragState.card?.classList.remove("is-reorder-pending", "is-reordering");
  els.detailEsList.classList.remove("is-reordering-list");
  releasePointer(els.detailEsList, pointerId);
  esDragState.card = null;
  esDragState.placeholder = null;
  esDragState.pointerId = null;
  esDragState.startX = 0;
  esDragState.startY = 0;
  esDragState.dragOffsetX = 0;
  esDragState.dragOffsetY = 0;
  esDragState.longPressTimer = null;
  esDragState.isDragging = false;
}

function handleTemplateReorderPointerDown(event) {
  const handle = event.target.closest("[data-template-reorder-handle]");
  if (!handle) return;

  const card = handle.closest("[data-template-card]");
  if (!card) return;

  cancelTemplateReorder();
  templateDragState.card = card;
  templateDragState.pointerId = event.pointerId;
  templateDragState.startX = event.clientX;
  templateDragState.startY = event.clientY;
  templateDragState.longPressTimer = window.setTimeout(startTemplateReorder, event.pointerType === "mouse" ? 140 : 300);
  card.classList.add("is-reorder-pending");
  capturePointer(els.templateList, event.pointerId);
  event.preventDefault();
}

function handleTemplateReorderPointerMove(event) {
  if (!templateDragState.card || templateDragState.pointerId !== event.pointerId) return;

  const moved = Math.hypot(event.clientX - templateDragState.startX, event.clientY - templateDragState.startY);
  if (!templateDragState.isDragging && moved > 24) {
    cancelTemplateReorder(event);
    return;
  }

  if (!templateDragState.isDragging) return;

  updateFloatingReorder(templateDragState, event);
  const nextCard = findCardAfterPointer(els.templateList, "[data-template-card]:not(.is-reordering)", templateDragState.card, event.clientY);
  moveReorderCard(els.templateList, "[data-template-card]", templateDragState.card, nextCard, templateDragState.placeholder);
  event.preventDefault();
}

function startTemplateReorder() {
  if (!templateDragState.card) return;

  templateDragState.isDragging = true;
  templateDragState.card.classList.remove("is-reorder-pending");
  templateDragState.card.classList.add("is-reordering");
  els.templateList.classList.add("is-reordering-list");
  beginFloatingReorder(templateDragState, els.templateList);
}

async function finishTemplateReorder(event) {
  if (!templateDragState.card || templateDragState.pointerId !== event.pointerId) return;

  const wasDragging = templateDragState.isDragging;
  resetTemplateReorderState(event.pointerId, wasDragging);
  if (wasDragging) {
    await persistTemplateOrderFromDom();
    showToast("型の順番を入れ替えました。");
  }
}

function cancelTemplateReorder(event = null) {
  if (!templateDragState.card) return;
  resetTemplateReorderState(event?.pointerId);
}

function resetTemplateReorderState(pointerId = null, commit = false) {
  window.clearTimeout(templateDragState.longPressTimer);
  finishFloatingReorder(templateDragState, els.templateList, commit);
  templateDragState.card?.classList.remove("is-reorder-pending", "is-reordering");
  els.templateList.classList.remove("is-reordering-list");
  releasePointer(els.templateList, pointerId);
  templateDragState.card = null;
  templateDragState.placeholder = null;
  templateDragState.pointerId = null;
  templateDragState.startX = 0;
  templateDragState.startY = 0;
  templateDragState.dragOffsetX = 0;
  templateDragState.dragOffsetY = 0;
  templateDragState.longPressTimer = null;
  templateDragState.isDragging = false;
}

function findCardAfterPointer(container, selector, activeCard, pointerY) {
  const cards = Array.from(container.querySelectorAll(selector))
    .filter((card) => card !== activeCard && !card.hidden)
    .map((card) => ({ card, rect: card.getBoundingClientRect() }))
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);

  return cards.reduce(
    (closest, item) => {
      const offset = pointerY - item.rect.top - item.rect.height / 2;
      return offset < 0 && offset > closest.offset ? { offset, card: item.card } : closest;
    },
    { offset: Number.NEGATIVE_INFINITY, card: null }
  ).card;
}

function beginFloatingReorder(dragState, container) {
  if (!dragState.card || dragState.placeholder) return;

  const rect = dragState.card.getBoundingClientRect();
  const placeholder = document.createElement("div");
  placeholder.className = "reorder-placeholder";
  placeholder.style.height = `${rect.height}px`;
  placeholder.style.minHeight = `${rect.height}px`;
  container.insertBefore(placeholder, dragState.card);

  dragState.placeholder = placeholder;
  dragState.dragOffsetX = dragState.startX - rect.left;
  dragState.dragOffsetY = dragState.startY - rect.top;

  dragState.card.classList.add("is-floating-reorder");
  dragState.card.style.position = "fixed";
  dragState.card.style.left = "0";
  dragState.card.style.top = "0";
  dragState.card.style.width = `${rect.width}px`;
  dragState.card.style.height = `${rect.height}px`;
  dragState.card.style.zIndex = "1000";
  dragState.card.style.pointerEvents = "none";
  dragState.card.style.transition = "box-shadow 160ms ease, opacity 160ms ease";
  updateFloatingReorder(dragState, { clientX: dragState.startX, clientY: dragState.startY });
  document.body.classList.add("is-reordering-active");
}

function updateFloatingReorder(dragState, event) {
  if (!dragState.card) return;
  const x = event.clientX - dragState.dragOffsetX;
  const y = event.clientY - dragState.dragOffsetY;
  dragState.card.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.03)`;
}

function finishFloatingReorder(dragState, container, commit) {
  const card = dragState.card;
  const placeholder = dragState.placeholder;
  if (!card) return;

  if (commit && placeholder?.parentNode === container) {
    container.insertBefore(card, placeholder);
  }
  placeholder?.remove();

  card.classList.remove("is-floating-reorder");
  card.style.position = "";
  card.style.left = "";
  card.style.top = "";
  card.style.width = "";
  card.style.height = "";
  card.style.zIndex = "";
  card.style.pointerEvents = "";
  card.style.transition = "";
  card.style.transform = "";
  document.body.classList.remove("is-reordering-active");
}

function capturePointer(element, pointerId) {
  try {
    element.setPointerCapture?.(pointerId);
  } catch {
    // Some browsers refuse capture if the pointer already ended. Reordering still works without it.
  }
}

function releasePointer(element, pointerId) {
  if (pointerId === null || pointerId === undefined) return;
  try {
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
  } catch {
    // Ignore stale pointer ids.
  }
}

function companyOrderOwner() {
  if (state.mode === "local") return "local";
  return state.session?.user?.id ? `cloud:${state.session.user.id}` : "";
}

function bindCompanyQuick() {
  const quick = window.SHUKATSU_QUICK;
  if (!quick) return;
  companyQuick = quick.mount({
    root: document.querySelector("#companyQuick"),
    syncStore: state.personalSync,
    storage: localStorage,
    context: () => ({
      owner: companyOrderOwner(),
      blocked: state.loading || state.archiveView || state.filter === trashFilterValue || Boolean(state.archiveSelection),
      get learning() { return window.SHUKATSU_USAGE.enabled(localStorage, companyOrderOwner()); },
      usageKey: window.SHUKATSU_USAGE.storageKey(companyOrderOwner()),
      entries: state.entries,
      archived: state.archive.ids,
      companyKey: entry => window.SHUKATSU_GROUPS.key(entry) || entry.id,
      filters: state
    }),
    apply: applyCompanyQuickFilters,
    open: openCompanyDetail,
    notify: showToast
  });
}

function applyCompanyQuickFilters(filters) {
  if (state.archiveView || state.filter === trashFilterValue || state.archiveSelection) return;
  const validOption = (select, value) => Array.from(select.options).some(option => option.value === value);
  const filter = Array.from(els.filterButtons).some(button => button.dataset.filter === filters.filter)
    && filters.filter !== trashFilterValue ? filters.filter : "all";
  state.filter = filter;
  for (const key of ["statusFilter", "deadlineFilter", "priorityFilter"]) {
    const control = els[key + "Input"];
    state[key] = validOption(control, filters[key]) ? filters[key] : "all";
    control.value = state[key];
  }
  state.searchQuery = String(filters.searchQuery || "").slice(0, 200);
  state.searchNamesOnly = Boolean(state.searchQuery && filters.searchNamesOnly);
  els.companySearchInput.value = state.searchQuery;
  renderCompanyList();
}

function recordCompanyQuick(id) {
  const owner = companyOrderOwner();
  if (!owner || owner !== state.companyOrderOwner || state.archiveView || state.filter === trashFilterValue || state.archiveSelection) return;
  if (!window.SHUKATSU_USAGE.enabled(localStorage, owner)) return;
  const entry = state.entries.find(item => item.id === id);
  if (!entry || isTrashed(entry) || state.archive.ids.has(id)) return;
  const quick = window.SHUKATSU_QUICK;
  if (!quick || state.personalSync?.quickConflict()) return;
  const before = quick.read(localStorage, owner);
  if (quick.record(localStorage, owner, id)) {
    state.personalSync?.quickChanged(before, quick.read(localStorage, owner), id);
    companyQuick?.refresh();
  } else if (before.recent[0] === id && owner.startsWith("cloud:")) {
    // The first recent item on this device may have moved on another device.
    state.personalSync?.quickChanged(before, before, id);
  }
}

function recordCompanyUsage(id, kind) {
  const owner = companyOrderOwner();
  if (!owner || owner !== state.companyOrderOwner || !state.entries.some(entry => entry.id === id && !isTrashed(entry))) return;
  recordCompanyQuick(id);
  if (!window.SHUKATSU_USAGE.record(localStorage, owner, id, kind)) return;
  state.personalSync?.usageChanged();
  // Keep the next shortcut under the pointer while the user copies an ID and opens the link.
  if (state.companyViewSort === "frequent" || state.companyViewSort === "smart") state.companyUsagePending = true;
}

function getCompanyUsageScores() {
  const totals = new Map();
  const owner = companyOrderOwner();
  if (!owner || owner !== state.companyOrderOwner) return totals;
  const scores = window.SHUKATSU_USAGE.scores(localStorage, owner);
  if (!scores.size) return totals;
  for (const entry of state.entries) {
    const score = scores.get(entry.id);
    if (!score || isTrashed(entry)) continue;
    const key = window.SHUKATSU_GROUPS.key(entry) || `id:${entry.id}`;
    totals.set(key, (totals.get(key) || 0) + score);
  }
  return totals;
}

function refreshUsageOrder() {
  if (!state.companyUsagePending || document.hidden || els.companyDetailDialog.open || arrangeCompanies.busy) return;
  if (state.companyOrderOwner !== companyOrderOwner()) return;
  state.companyUsagePending = false;
  if (state.companyViewSort !== "frequent" && state.companyViewSort !== "smart") return;
  state.companyUsageScores = getCompanyUsageScores();
  renderCompanySortNote();
  if (!state.companyUsageGroups?.length) return;

  // Only the ranking changed. Reuse the filtered cards, icons and keyboard focus.
  const list = els.companyList;
  const groups = rankCompanyGroups(state.companyUsageGroups).sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const cards = new Map(Array.from(list.children, card => [card.dataset.companyId, card]));
  const ordered = groups.map(group => cards.get(group.entries[0].id));
  if (ordered.length !== list.children.length || ordered.includes(undefined)) return renderCompanyList();
  const focused = document.activeElement;
  hideCompanyIconTooltip();
  ordered.forEach((card, index) => {
    const current = list.children[index];
    if (card !== current) list.insertBefore(card, current);
  });
  if (list.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

function updateCompanyUsageControls() {
  const owner = companyOrderOwner();
  document.querySelector("#companyUsageControls").hidden = !owner;
  document.querySelector("#companyUsageEnabled").checked = window.SHUKATSU_USAGE.enabled(localStorage, owner);
  const syncState = state.personalSync?.status("usage");
  document.querySelector("#companyUsageSync").textContent = ({
    pending: "利用頻度を同期中です。",
    offline: "この端末に保存しました。接続後に同期を再試行します。",
    synced: "利用頻度と学習設定は同じアカウントの端末間で同期されます。"
  })[syncState] || "利用頻度はこのブラウザーだけに保存されます。";
}

function bindCompanyUsageControls() {
  const usage = window.SHUKATSU_USAGE;
  els.moreActions.addEventListener("toggle", () => {
    if (els.moreActions.open) updateCompanyUsageControls();
  });
  document.querySelector("#companyUsageEnabled").addEventListener("change", event => {
    const enabled = event.target.checked;
    if (!usage.setEnabled(localStorage, companyOrderOwner(), enabled)) {
      updateCompanyUsageControls();
      return showToast("学習の設定を保存できませんでした。");
    }
    state.personalSync?.usageChanged();
    companyQuick?.refresh();
    if (state.companyUsageScores) renderCompanyList();
    showToast(enabled ? "よく使う企業の学習を再開しました。" : "学習と並び順への反映を停止しました。");
  });
  document.querySelector("#resetCompanyUsage").addEventListener("click", () => {
    const owner = companyOrderOwner();
    const target = owner.startsWith("cloud:") ? "同じアカウントの全端末" : "このブラウザー";
    if (!owner || !window.confirm(target + "で学習した利用頻度を消しますか？ 企業情報や手動の配置は変わりません。")) return;
    if (!usage.reset(localStorage, owner)) return showToast("利用頻度を消去できませんでした。");
    state.personalSync?.usageChanged();
    if (state.companyUsageScores) renderCompanyList();
    showToast("利用頻度をリセットしました。");
  });
}

// A local view can temporarily override the synced layout. Its sort key
// never goes into company_layouts or replaces the user's manual order.
function companyViewSortKey(owner) {
  return "shukatsu-tracker-company-sort-view:" + encodeURIComponent(owner);
}

function readCompanyViewSort(owner) {
  if (!owner) return "";
  try {
    const mode = localStorage.getItem(companyViewSortKey(owner));
    return window.SHUKATSU_SORT.isExtra(mode) ? mode : "";
  } catch { return ""; }
}

function setCompanyViewSort(mode) {
  const owner = companyOrderOwner();
  if (!owner || owner !== state.companyOrderOwner) return;
  els.companySortInput.value = mode || state.companySort;
  if (state.companyViewSort === mode) return;
  state.companyViewSort = mode;
  try {
    const key = companyViewSortKey(owner);
    if (mode) localStorage.setItem(key, mode);
    else localStorage.removeItem(key);
  } catch {
    showToast("表示順をこのブラウザーに保存できませんでした。");
  }
}

function selectCompanySort(mode) {
  if (window.SHUKATSU_SORT.isExtra(mode)) setCompanyViewSort(mode);
  else if (mode === state.companySort) setCompanyViewSort("");
  else setCompanyOrder(mode, state.companyOrderIds);
  renderCompanyList();
}

function loadCompanyOrder() {
  const owner = companyOrderOwner();
  const { sort, ids } = window.SHUKATSU_ORDER.read(localStorage, owner);
  state.companyOrderOwner = owner;
  state.companySort = sort;
  state.companyViewSort = readCompanyViewSort(owner);
  els.companySortInput.value = state.companyViewSort || sort;
  state.companyOrderIds = ids;
  if (state.mode === "cloud") companyLayoutSync.setScope(state.session?.user?.id, state.userScopeVersion);
}

function setCompanyOrder(sort, ids, viewSort = "") {
  const owner = companyOrderOwner();
  if (!owner || owner !== state.companyOrderOwner || !window.SHUKATSU_ORDER.isLayoutSort(sort)) return false;
  state.companySort = sort;
  setCompanyViewSort(viewSort);
  state.companyOrderIds = ids;
  if (state.mode === "cloud") {
    void companyLayoutSync.change({ sort, ids });
  } else if (!window.SHUKATSU_ORDER.write(localStorage, owner, { sort, ids })) {
    showToast("並び順を保存できませんでした。再読み込みすると元に戻ります。");
  }
  return true;
}

function applyCloudCompanyLayout({ sort, ids }) {
  if (state.mode !== "cloud" || !state.session || companyOrderOwner() !== state.companyOrderOwner) return;
  if (sort === state.companySort && ids.length === state.companyOrderIds.length &&
      ids.every((id, i) => id === state.companyOrderIds[i])) return;
  state.companySort = sort;
  els.companySortInput.value = state.companyViewSort || sort;
  state.companyOrderIds = ids;
  renderCompanyList();
}

function renderCompanyLayoutStatus(status, error, cacheSaved) {
  const conflict = status === "conflict";
  layoutNotice.hidden = !conflict && status !== "error";
  if (layoutNotice.hidden) return;
  const missing = ["42P01", "PGRST205"].includes(error?.code);
  layoutNotice.querySelector("span").textContent = conflict
    ? "別の端末にも異なる配置があります。どちらの配置を全端末で使いますか？"
    : cacheSaved === false ? "カードの配置を保存できませんでした。画面を閉じる前に再試行してください。"
    : missing ? "カード配置の同期には、Supabaseで最新の supabase-schema.sql を実行してください。"
    : "カードの配置を同期できませんでした。接続が戻ると自動で再試行します。";
  for (const button of layoutNotice.querySelectorAll("button")) {
    button.hidden = (button.dataset.layout === "retry") === conflict;
  }
}

function refreshCompanyLayout() {
  if (state.mode !== "cloud" || !state.session?.user?.id) return;
  if (companyOrderOwner() !== state.companyOrderOwner) loadCompanyOrder();
  return companyLayoutSync.refresh();
}

async function readCloudCompanyLayout(owner) {
  const { data, error } = await supabaseClient.from("company_layouts")
    .select("entry_ids,sort_mode,revision").eq("user_id", owner).maybeSingle();
  if (error) throw error;
  return data ? { sort: data.sort_mode, ids: data.entry_ids, revision: data.revision } : null;
}

async function putCloudCompanyLayout(owner, value, previous) {
  const row = { entry_ids: value.ids, sort_mode: value.sort, revision: value.revision };
  const table = supabaseClient.from("company_layouts");
  // Conditional writes prevent a stale phone or an offline retry from
  // overwriting an arrangement that was already saved on another device.
  const query = previous
    ? table.update(row).eq("user_id", owner).eq("revision", previous)
    : table.insert({ ...row, user_id: owner });
  const { data, error } = await query.select("revision");
  if (!previous && error?.code === "23505") return false;
  if (error) throw error;
  return data?.[0]?.revision === value.revision;
}

function rankCompanyGroups(groups) {
  const end = new Date(`${state.todayKey}T00:00:00`);
  end.setDate(end.getDate() + 7);
  return window.SHUKATSU_SORT.rankGroups(groups, state.companyViewSort, {
    today: state.todayKey, weekEnd: toDateInputValue(end),
    usage: state.companyUsageScores,
    priorityScore, simpleStatus, compareCompanyNames, collator: companyNameCollator
  });
}

// Preserve the slots of hidden companies when a filtered list is dragged.
function orderedCompanyGroups() {
  const entries = activeEntries();
  if (state.companyViewSort) return rankCompanyGroups(window.SHUKATSU_GROUPS.group(entries));
  const groups = window.SHUKATSU_GROUPS.group(entries.sort(sortCompanyEntries));
  return state.companySort === "manual" ? window.SHUKATSU_ORDER.orderGroups(groups, state.companyOrderIds) : groups;
}

function saveCompanyPlacement(visibleIds) {
  const owner = companyOrderOwner();
  const previous = { sort: state.companySort, ids: state.companyOrderIds, viewSort: state.companyViewSort };
  const groups = orderedCompanyGroups();
  const byId = new Map();
  for (const group of groups) {
    for (const entry of group.entries) byId.set(entry.id, group.key);
  }
  const keys = visibleIds.map(id => byId.get(id));
  if (keys.includes(undefined) || new Set(keys).size !== keys.length) return null;
  const ids = window.SHUKATSU_ORDER.mergeOrder(groups, keys);
  if (!setCompanyOrder("manual", ids)) return null;
  return () => owner === companyOrderOwner() && setCompanyOrder(previous.sort, previous.ids, previous.viewSort);
}

async function persistTemplateOrderFromDom() {
  const visibleIds = Array.from(els.templateList.querySelectorAll("[data-template-card]")).map((card) => card.dataset.templateId);
  if (visibleIds.length === 0) return;

  const rank = new Map(visibleIds.map((id, index) => [id, index]));
  const nextTemplates = state.templates.map((template) => ({
    ...template,
    sortOrder: rank.has(template.id) ? rank.get(template.id) : template.sortOrder
  }));

  if (state.mode === "local") {
    if (!saveLocalTemplates(nextTemplates)) return;
    state.templates = nextTemplates;
    return;
  }

  state.templates = nextTemplates;

  if (state.mode === "cloud" && state.session && state.cloudTemplateSortOrderAvailable) {
    await saveCloudTemplateOrder();
  }
}

async function saveCloudTemplateOrder() {
  const scope = captureUserScope();
  const results = await Promise.all(
    state.templates.map((template) => supabaseClient.from("es_templates").update({ sort_order: template.sortOrder }).eq("id", template.id))
  );
  if (!isCurrentUserScope(scope)) return;
  const error = results.find((result) => result.error)?.error;
  if (!error) return;

  state.cloudTemplateSortOrderAvailable = false;
  showToast("SupabaseのSQLを更新すると、型の並び順も端末間で保存できます。");
}

async function handleDetailSubmit(event) {
  event.preventDefault();
  if (state.detailSavePending) return;
  const existingEntry = state.entries.find((entry) => entry.id === state.detailEditingId);
  const baseEntry = state.detailBaseEntry || existingEntry;
  if (!existingEntry || !baseEntry) {
    showToast("保存する企業が見つかりません。");
    return;
  }

  const esItems = collectDetailEsItems();
  const entry = normalizeEntry({
    ...baseEntry,
    esItems,
    esContent: esItemsToLegacyText(esItems),
    interviewNotes: els.detailInterviewNotesInput?.value.trim() ?? baseEntry.interviewNotes,
    memo: els.detailMemoInput.value.trim()
  });

  const saveScope = state.mode === "cloud" ? captureUserScope() : null;
  state.detailSavePending = true;
  updateDetailSaveButton();
  try {
    if (state.mode === "cloud") {
      if (!state.session) {
        showToast("ログインすると保存できます。");
        return;
      }

      const saved = await updateCloudEntry(entry, baseEntry);
      if (!saved) return;
      state.entries = state.entries.map((item) => (item.id === saved.id ? saved : item));
    } else {
      const localEntry = normalizeEntry({ ...entry, updatedAt: new Date().toISOString() });
      const nextEntries = state.entries.map((item) => (item.id === localEntry.id ? localEntry : item));
      if (!saveLocalEntries(nextEntries)) return;
      state.entries = nextEntries;
    }

    closeCompanyDetail({ afterSave: true });
    render();
    showToast("詳細を保存しました。");
    return true;
  } finally {
    if (!saveScope || isCurrentUserScope(saveScope)) {
      state.detailSavePending = false;
      updateDetailSaveButton();
    }
  }
}

function updateDetailSaveButton() {
  els.saveDetailButton.disabled = state.detailSavePending;
  els.saveDetailButton.textContent = state.detailSavePending ? "安全に保存中..." : "詳細を保存";
  if (state.detailEditingId) updateArchiveAction();
}

async function handleOpenBasicEditFromDetail() {
  const id = state.detailEditingId;
  if (!await prepareBranchNavigation()) return;
  const entry = state.entries.find((item) => item.id === id);
  if (entry) openEntryDialog(entry);
}

function esDraftCountText(question, variant) {
  const result = localAi?.checkEsDraft?.({ question, ...variant });
  if (!result?.limit) return formatCharCount(variant.answer);
  const remaining = result.limit - result.count;
  return `${result.count.toLocaleString("ja-JP")} / ${result.limit.toLocaleString("ja-JP")}文字（目安・${remaining < 0 ? `${-remaining}文字超過` : `あと${remaining}文字`}）`;
}

function updateDetailEsCharCounts() {
  els.detailEsList.querySelectorAll(".es-editor-card").forEach((card) => {
    card.querySelectorAll("[data-es-variant-id]").forEach((pane) => {
      const answer = pane.querySelector("[data-es-answer]");
      const count = pane.querySelector("[data-es-count]");
      const question = card.querySelector("[data-es-question]")?.value || "";
      const label = pane.querySelector("[data-es-variant-label]")?.value || "";
      if (count) {
        count.textContent = esDraftCountText(question, { label, answer: answer?.value || "" });
        const check = localAi?.checkEsDraft?.({ question, label, answer: answer?.value || "" });
        count.classList.toggle("es-over-limit", Boolean(check?.limit && check.count > check.limit));
        const localCheck = pane.querySelector("[data-es-local-check]");
        if (localCheck) {
          localCheck.textContent = check?.issues?.length ? `確認ポイント　${check.issues.join("　")}` : "字数・未入力・仮の文言を確認済み。";
          localCheck.classList.toggle("has-issues", Boolean(check?.issues?.length));
        }
      }
    });
    updateEsCardSummary(card);
  });
}

function insertSelectedTemplateIntoDetail() {
  const template = state.templates.find((item) => item.id === els.detailTemplateSelect.value);
  if (!template) {
    showToast("使う型を選んでください。");
    return;
  }

  let card = document.activeElement?.closest?.(".es-editor-card");
  if (!card) card = els.detailEsList.querySelector(".es-editor-card:last-child");
  if (!card) {
    addDetailEsItem();
    card = els.detailEsList.querySelector(".es-editor-card:last-child");
  }

  setEsCardExpanded(card, true);
  let answer = card.querySelector(`[data-es-variant-id="${cssEscape(card.dataset.activeVariantId)}"] [data-es-answer]`);
  if (!answer) answer = card.querySelector("[data-es-answer]");
  const current = answer.value.trimEnd();
  answer.value = current ? `${current}\n\n${template.body}` : template.body;
  answer.focus();
  updateDetailEsCharCounts();
  showToast("型を回答に入れました。");
}

function insertTemplateIntoEsVariant(pane) {
  if (!pane) return;
  const template = getTemplateFromVariantPane(pane);
  if (!template) {
    showToast("この回答に入れる型を選んでください。");
    return;
  }

  const answer = pane.querySelector("[data-es-answer]");
  if (!answer) return;
  const current = answer.value.trimEnd();
  answer.value = current ? `${current}\n\n${template.body}` : template.body;
  answer.focus();
  updateDetailEsCharCounts();
  updateEsCardSummary(pane.closest(".es-editor-card"));
  showToast("この回答に型を入れました。");
}

async function copyTemplateFromEsVariant(pane) {
  if (!pane) return;
  const template = getTemplateFromVariantPane(pane);
  if (!template) {
    showToast("コピーする型を選んでください。");
    return;
  }
  const copied = await copyTextToClipboard(template.body);
  showToast(copied ? "型をコピーしました。この回答欄に貼り付けできます。" : "コピーできませんでした。");
}

async function copyEsAnswer(answerBlock) {
  const text = answerBlock?.querySelector("[data-es-read-answer-text]")?.textContent.trim() || "";
  if (!text || text === "回答未入力") {
    showToast("コピーする回答がありません。");
    return;
  }

  const copied = await copyTextToClipboard(text);
  showToast(copied ? "ES回答をコピーしました。" : "コピーできませんでした。本文を選択してコピーしてください。");
}

function getTemplateFromVariantPane(pane) {
  const templateId = pane.querySelector("[data-es-template-select]")?.value;
  return state.templates.find((item) => item.id === templateId) || null;
}

async function copySelectedTemplate() {
  const template = state.templates.find((item) => item.id === els.detailTemplateSelect.value);
  if (!template) {
    showToast("コピーする型を選んでください。");
    return;
  }
  const copied = await copyTextToClipboard(template.body);
  showToast(copied ? "型をコピーしました。回答欄に貼り付けできます。" : "コピーできませんでした。本文を選択してコピーしてください。");
}

async function copyTemplateById(templateId) {
  const template = state.templates.find((item) => item.id === templateId);
  if (!template) return;
  const copied = await copyTextToClipboard(template.body);
  showToast(copied ? "型をコピーしました。" : "コピーできませんでした。本文を選択してコピーしてください。");
}

async function handleTemplateSubmit(event) {
  event.preventDefault();
  const existingTemplate = state.editingTemplateId
    ? state.templates.find((template) => template.id === state.editingTemplateId)
    : null;
  const template = normalizeTemplate({
    id: existingTemplate?.id || createId(),
    kind: els.templateKindInput.value,
    title: els.templateTitleInput.value.trim(),
    body: els.templateBodyInput.value.trim(),
    createdAt: existingTemplate?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sortOrder: Number.isFinite(existingTemplate?.sortOrder) ? existingTemplate.sortOrder : nextTemplateSortOrder()
  });

  if (!template.title || !template.body) {
    showToast("タイトルと本文を入力してください。");
    return;
  }

  if (state.mode === "cloud") {
    if (!state.session) {
      showToast("ログインすると保存できます。");
      return;
    }

    const savedResult = existingTemplate ? await updateCloudTemplate(template) : await createCloudTemplate(template);
    if (!savedResult) return;
    const saved = normalizeTemplate({
      ...savedResult,
      sortOrder: Number.isFinite(savedResult.sortOrder) ? savedResult.sortOrder : template.sortOrder
    });
    if (existingTemplate) {
      state.templates = state.templates.map((item) => (item.id === saved.id ? saved : item));
    } else {
      state.templates.unshift(saved);
    }
  } else {
    const nextTemplates = existingTemplate
      ? state.templates.map((item) => (item.id === template.id ? template : item))
      : [template, ...state.templates];
    if (!saveLocalTemplates(nextTemplates)) return;
    state.templates = nextTemplates;
  }

  resetTemplateForm();
  els.templateDialog.close();
  renderTemplateList();
  renderTemplateOptions();
  showToast(existingTemplate ? "型を更新しました。" : "型を保存しました。");
}

function openTemplateEditor() {
  els.templateDialogTitle.textContent = state.editingTemplateId ? "ESの型を編集" : "ESの型を追加";
  if (!els.templateDialog.open) els.templateDialog.showModal();
  els.templateTitleInput.focus();
}

function handleEditTemplate(id) {
  const template = state.templates.find((item) => item.id === id);
  if (!template) return;

  state.editingTemplateId = template.id;
  els.templateKindInput.value = template.kind;
  els.templateTitleInput.value = template.title;
  els.templateBodyInput.value = template.body;
  els.saveTemplateButton.textContent = "型を更新";
  updateTemplateBodyCount();
  openTemplateEditor();
}

async function handleDeleteTemplate(id) {
  const shouldDelete = window.confirm("この型を削除しますか？");
  if (!shouldDelete) return;

  if (state.mode === "cloud") {
    const scope = captureUserScope();
    const { error } = await supabaseClient.from("es_templates").delete().eq("id", id);
    if (!isCurrentUserScope(scope)) return;
    if (error) {
      showToast(error.message);
      return;
    }
  }

  const nextTemplates = state.templates.filter((template) => template.id !== id);
  if (state.mode === "local" && !saveLocalTemplates(nextTemplates)) return;
  state.templates = nextTemplates;
  if (state.editingTemplateId === id) resetTemplateForm();
  renderTemplateList();
  renderTemplateOptions();
  showToast("型を削除しました。");
}

function resetTemplateForm() {
  state.editingTemplateId = null;
  els.templateForm.reset();
  els.templateDialogTitle.textContent = "ESの型を追加";
  els.saveTemplateButton.textContent = "型を保存";
  updateTemplateBodyCount();
}

function updateTemplateBodyCount() {
  els.templateBodyCount.textContent = formatCharCount(els.templateBodyInput.value);
}

function handleExportBackup() {
  const backup = {
    app: "shukatsu-tracker",
    version: 3,
    exportedAt: new Date().toISOString(),
    mode: state.mode,
    entries: state.entries.map(normalizeEntry),
    templates: state.templates.map(normalizeTemplate)
  };
  const date = new Date();
  const filename = `shukatsu-backup-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}.json`;
  downloadTextFile(filename, JSON.stringify(backup, null, 2), "application/json");
  showToast(state.cloudLoadError ? "同期に失敗したため、取得できたデータだけを書き出しました。" : "バックアップを書き出しました。");
}

async function handleImportBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    showToast("バックアップファイルは10MB以下にしてください。");
    return;
  }
  const importScope = state.mode === "cloud" ? captureUserScope() : null;

  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    showToast("バックアップファイルを読めませんでした。");
    return;
  }
  if (importScope && !isCurrentUserScope(importScope)) return;

  if (!isValidBackup(backup)) {
    showToast("就活管理のバックアップファイルではありません。");
    return;
  }

  const ignoredLogoUrlCount = backup.entries.filter((entry) => (
    typeof entry.logoUrl === "string" && entry.logoUrl.trim()
  )).length;
  let entries;
  let templates;
  try {
    entries = backup.entries.map((entry) => normalizeEntry({
      ...entry,
      id: normalizeImportedRecordId(entry.id),
      // A backup can come from another person or an older import. Requiring
      // the user to add the image again prevents an automatic tracking GET.
      logoUrl: ""
    }));
    templates = backup.templates.map((template) => normalizeTemplate({
      ...template,
      id: normalizeImportedRecordId(template.id)
    }));
  } catch {
    showToast("バックアップ内のデータ形式が壊れているため、復元しませんでした。");
    return;
  }
  if (entries.some((entry) => !entry.companyName)) {
    showToast("企業名を確認できないカードがあるため、復元しませんでした。");
    return;
  }
  const entryRestorePlan = prepareBackupEntryRestore(state.entries, entries);
  if (entryRestorePlan.blockingIssues.length) {
    showToast(`既存カードへ安全に統合できない長いメモが${entryRestorePlan.blockingIssues.length}件あるため、復元を中止しました。先にバックアップ内のメモを分けてください。`);
    return;
  }
  const templateRestorePlan = prepareBackupTemplateRestore(state.templates, templates);
  const activeEntryCount = entries.filter((entry) => !isTrashed(entry)).length;
  const trashedEntryCount = entries.filter(isTrashed).length;
  const logoNotice = ignoredLogoUrlCount
    ? `\n企業アイコン画像URL ${ignoredLogoUrlCount}件は、安全のため除外します。`
    : "";
  const shouldImport = window.confirm(
    `バックアップを復元しますか？\n企業 ${activeEntryCount}件、ゴミ箱 ${trashedEntryCount}件、ESの型 ${templates.length}件を読み込みます。\n同じ企業・種類のカードは既存内容を残し、空欄と新しいメモだけを追加します。${logoNotice}`
  );
  if (!shouldImport) return;

  if (state.mode === "cloud") {
    if (!state.session) {
      showToast("ログインすると復元できます。");
      return;
    }
    const scope = importScope || captureUserScope();

    if (!state.cloudDeletedAtAvailable && entries.some(isTrashed)) {
      showToast("ゴミ箱入りデータを復元するにはSupabaseのSQL更新が必要です。");
      return;
    }

    const [entryProbe, templateProbe, entrySortProbe, templateSortProbe] = await Promise.all([
      supabaseClient.from("entries").select("id").limit(1),
      supabaseClient.from("es_templates").select("id").limit(1),
      supabaseClient.from("entries").select("sort_order").limit(1),
      supabaseClient.from("es_templates").select("sort_order").limit(1)
    ]);
    if (!isCurrentUserScope(scope)) return;
    if (entryProbe.error || templateProbe.error) {
      showToast("復元先を確認できませんでした。SupabaseのSQLを更新してから再実行してください。");
      return;
    }
    state.cloudSortOrderAvailable = !entrySortProbe.error;
    state.cloudTemplateSortOrderAvailable = !templateSortProbe.error;
    const entryPayload = entryRestorePlan.upserts.map((entry) => toDbEntry(entry, {
      includeSortOrder: !entrySortProbe.error
    }));
    const templatePayload = templateRestorePlan.upserts.map((template) => toDbTemplate(template, {
      includeSortOrder: !templateSortProbe.error
    }));
    if (entryPayload.length > 0) {
      const { error } = await supabaseClient.from("entries").upsert(entryPayload, { onConflict: "id" });
      if (!isCurrentUserScope(scope)) return;
      if (error) {
        showToast(cloudEntryErrorMessage(error));
        return;
      }
    }
    if (templatePayload.length > 0) {
      const { error } = await supabaseClient.from("es_templates").upsert(templatePayload, { onConflict: "id" });
      if (!isCurrentUserScope(scope)) return;
      if (error) {
        await loadCloudData();
        if (!isCurrentUserScope(scope)) return;
        showToast(`企業カードは復元しましたが、ESの型は復元できませんでした: ${error.message}`);
        return;
      }
    }
    await loadCloudData();
    if (!isCurrentUserScope(scope)) return;
  } else {
    const previousEntries = state.entries;
    const previousTemplates = state.templates;
    const previousEntriesRaw = localStorage.getItem(storageKey);
    const previousTemplatesRaw = localStorage.getItem(templateStorageKey);
    const nextEntries = entryRestorePlan.entries;
    const nextTemplates = templateRestorePlan.templates;
    if (!saveLocalEntries(nextEntries)) return;
    if (!saveLocalTemplates(nextTemplates)) {
      const entriesRolledBack = restoreLocalCollectionSnapshot(
        storageKey,
        storagePendingKey,
        storageBackupKey,
        previousEntriesRaw
      );
      const templatesRolledBack = restoreLocalCollectionSnapshot(
        templateStorageKey,
        templateStoragePendingKey,
        templateStorageBackupKey,
        previousTemplatesRaw
      );
      state.entries = previousEntries;
      state.templates = previousTemplates;
      render();
      showToast(entriesRolledBack && templatesRolledBack
        ? "復元を完了できなかったため、直前のデータへ戻しました。"
        : "復元に失敗しました。画面上の直前データをバックアップとして書き出してください。");
      return;
    }
    state.entries = nextEntries;
    state.templates = nextTemplates;
    render();
  }

  showToast(
    state.mode === "cloud" && (!state.cloudSortOrderAvailable || !state.cloudTemplateSortOrderAvailable)
      ? "バックアップを復元しました。並び順も戻すにはSupabaseのSQLを更新してください。"
      : "バックアップを復元しました。"
  );
}

function isValidBackup(value) {
  return Boolean(
    isPlainRecord(value) &&
    value.app === "shukatsu-tracker" &&
    Number.isInteger(value.version) &&
    value.version >= 1 &&
    value.version <= 3 &&
    Array.isArray(value.entries) &&
    value.entries.length <= 5_000 &&
    value.entries.every(isValidBackupEntryRecord) &&
    Array.isArray(value.templates) &&
    value.templates.length <= 1_000 &&
    value.templates.every(isValidBackupTemplateRecord)
  );
}

function isValidBackupEntryRecord(value) {
  if (!isPlainRecord(value) || typeof value.companyName !== "string" || !value.companyName.trim()) return false;
  const textFields = [
    "id", "companyName", "industry", "mypageId", "officialUrl", "logoUrl", "trackType", "status",
    "deadline", "eventDate", "eventType", "priority", "mypageUrl", "esContent", "interviewNotes", "memo",
    "createdAt", "updatedAt", "deletedAt"
  ];
  if (!textFields.every((field) => !Object.hasOwn(value, field) || typeof value[field] === "string")) return false;
  if (!isValidBackupSortOrder(value)) return false;
  if (Object.hasOwn(value, "eventTime") && (typeof value.eventTime !== "string" || (value.eventTime && (!value.eventDate || !normalizeEventTime(value.eventTime))))) return false;
  if (Object.hasOwn(value, "additionalEvents") && (!Array.isArray(value.additionalEvents)
    || !value.additionalEvents.every(item => isPlainRecord(item) && normalizeStoredDate(item.date) === item.date && item.date
      && typeof item.type === "string" && typeof item.time === "string" && (!item.time || normalizeEventTime(item.time))))) return false;
  if (Object.hasOwn(value, "esItems") && (
    !Array.isArray(value.esItems) ||
    value.esItems.length > 200 ||
    !value.esItems.every(isValidBackupEsItemRecord)
  )) return false;
  return true;
}

function isValidBackupEsItemRecord(value) {
  if (!isPlainRecord(value)) return false;
  for (const field of ["id", "question", "answer", "activeVariantId"]) {
    if (Object.hasOwn(value, field) && typeof value[field] !== "string") return false;
  }
  if (Object.hasOwn(value, "variants") && (
    !Array.isArray(value.variants) ||
    value.variants.length > 20 ||
    !value.variants.every((variant) => (
      isPlainRecord(variant) &&
      ["id", "label", "answer"].every((field) => (
        !Object.hasOwn(variant, field) || typeof variant[field] === "string"
      ))
    ))
  )) return false;
  return true;
}

function isValidBackupTemplateRecord(value) {
  if (!isPlainRecord(value)) return false;
  for (const field of ["id", "kind", "title", "body", "createdAt", "updatedAt"]) {
    if (Object.hasOwn(value, field) && typeof value[field] !== "string") return false;
  }
  return isValidBackupSortOrder(value);
}

function isValidBackupSortOrder(value) {
  return !Object.hasOwn(value, "sortOrder") || value.sortOrder === null || (
    typeof value.sortOrder === "number" && Number.isFinite(value.sortOrder)
  );
}

function mergeById(currentItems, importedItems) {
  const merged = new Map(currentItems.map((item) => [item.id, item]));
  importedItems.forEach((item) => merged.set(item.id, item));
  return Array.from(merged.values());
}

function downloadTextFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function handleImportLocalEntries() {
  let localEntries;
  let localSnapshot;
  try {
    localSnapshot = [storageKey, storagePendingKey, storageBackupKey].map((key) => localStorage.getItem(key));
    localEntries = readSavedLocalEntries();
  } catch {
    showToast("端末データを確認できないため、移行を中止しました。企業データは端末に残っています。");
    return;
  }
  if (localEntries.length === 0 || !state.session) return;

  if (!state.cloudDeletedAtAvailable && localEntries.some(isTrashed)) {
    showToast("ゴミ箱入りデータを移すにはSupabaseのSQL更新が必要です。");
    return;
  }

  const shouldImport = window.confirm(
    `この端末の企業データ${localEntries.length}件をクラウドへ移しますか？\n`
    + "同じ企業・種類のカードは既存内容を残し、空欄と新しいメモだけを追加します。企業アイコン画像URLは移しません。ESの型は対象外です。"
  );
  if (!shouldImport) return;

  const scope = captureUserScope();
  const restorePlan = prepareBackupEntryRestore(state.entries, localEntries);
  if (restorePlan.blockingIssues.length) {
    showToast(`既存カードへ安全に統合できない長いメモが${restorePlan.blockingIssues.length}件あるため、移行を中止しました。企業データは端末に残っています。先にバックアップを書き出してください。`);
    return;
  }
  const payload = restorePlan.upserts.map((entry) => toDbEntry(entry));
  if (payload.length > 0) {
    try {
      const { error } = await supabaseClient.from("entries").upsert(payload, { onConflict: "id" });
      if (!isCurrentUserScope(scope)) return;
      if (error) {
        showToast(cloudEntryErrorMessage(error));
        return;
      }
    } catch (error) {
      if (!isCurrentUserScope(scope)) return;
      showToast(cloudEntryErrorMessage(error));
      return;
    }
  }

  let localDataUnchanged = false;
  try {
    const currentSnapshot = [storageKey, storagePendingKey, storageBackupKey].map((key) => localStorage.getItem(key));
    localDataUnchanged = localSnapshot.every((value, index) => value === currentSnapshot[index]);
    if (localDataUnchanged) {
      [storageKey, storagePendingKey, storageBackupKey].forEach((key, index) => {
        if (localStorage.getItem(key) !== localSnapshot[index]) {
          localDataUnchanged = false;
          return;
        }
        localStorage.removeItem(key);
      });
    }
  } catch {
    localDataUnchanged = false;
  }
  await loadCloudData();
  if (!isCurrentUserScope(scope)) return;
  showToast(localDataUnchanged
    ? "企業データをクラウドへ移しました。"
    : "企業データをクラウドへ移しましたが、移行中に端末データが更新されたため端末にも残しています。");
}

async function loadCloudData() {
  if (!state.session) return;
  const scope = captureUserScope();
  const requestId = ++state.cloudRequestId;
  const isCurrent = () => isCurrentUserScope(scope) && state.cloudRequestId === requestId;
  state.loading = true;
  companyArchive.setScope(companyOrderOwner());
  state.personalSync?.setScope(companyOrderOwner());
  void state.personalSync?.refresh();
  renderMode();
  try {
    const [entries, templates] = await Promise.all([
      supabaseClient.from("entries").select("*").order("created_at", { ascending: false }),
      supabaseClient.from("es_templates").select("*").order("updated_at", { ascending: false }),
      companyArchive.refresh()
    ]);
    if (!isCurrent()) return;
    // A full row already proves that the trash column exists, including when its value is null.
    if (!entries.error && entries.data?.[0] && Object.hasOwn(entries.data[0], "deleted_at")) {
      state.cloudDeletedAtAvailable = true;
    } else {
      await refreshCloudEntryColumnSupport(scope, requestId);
      if (!isCurrent()) return;
    }
    // A failed read must never replace an already displayed collection with an empty one.
    const failed = [];
    if (entries.error) failed.push("企業データ");
    else state.entries = entries.data.map(fromDbEntry);
    if (templates.error) failed.push("ESの型");
    else state.templates = templates.data.map(fromDbTemplate);
    state.cloudLoadError = failed.length ? `${failed.join("・")}を取得できませんでした。` : "";
    void refreshCompanyPins();
    void refreshCompanyLayout();
  } catch {
    if (isCurrent()) state.cloudLoadError = "クラウドからデータを取得できませんでした。";
  } finally {
    if (isCurrent()) {
      state.loading = false;
      render();
    }
  }
}

async function refreshCloudEntryColumnSupport(scope = captureUserScope(), requestId = state.cloudRequestId) {
  if (!state.session) return;

  const { error } = await supabaseClient.from("entries").select("id, deleted_at").limit(1);
  if (!isCurrentUserScope(scope) || requestId !== state.cloudRequestId) return;
  state.cloudDeletedAtAvailable = !error;

  if (error && ["42703", "PGRST204"].includes(error.code) && !state.cloudDeletedAtWarningShown) {
    state.cloudDeletedAtWarningShown = true;
    showToast("SupabaseのSQLを更新すると、ゴミ箱と復元が使えます。");
  }
}

function canUseCloudTrash() {
  if (state.mode !== "cloud") return true;
  if (state.cloudDeletedAtAvailable) return true;

  showToast("SupabaseのSQLを更新するとゴミ箱が使えます。データ保護のため削除しません。");
  return false;
}

function mergeBackupEntries(currentItems, importedItems, blockingIssues = []) {
  const merged = (Array.isArray(currentItems) ? currentItems : []).map(normalizeEntry);
  const indexesById = new Map();
  const indexesByIdentity = new Map();

  const remember = (entry, index) => {
    indexesById.set(entry.id, index);
    const identity = aiImportIdentityKey(entry);
    if (identity && !indexesByIdentity.has(identity)) indexesByIdentity.set(identity, index);
  };
  merged.forEach(remember);

  (Array.isArray(importedItems) ? importedItems : []).forEach((rawEntry) => {
    const incoming = normalizeEntry({ ...rawEntry, logoUrl: "" });
    if (!incoming.companyName) return;
    const identity = aiImportIdentityKey(incoming);
    const identityIndex = identity ? indexesByIdentity.get(identity) : undefined;
    const idIndex = indexesById.get(incoming.id);
    const targetIndex = identityIndex ?? idIndex;

    if (targetIndex !== undefined) {
      const result = mergeImportedEntry(merged[targetIndex], incoming, { textLimit: 100_000 });
      for (const field of ["interviewNotes", "memo"]) {
        if (result.conflicts.includes(field)) {
          blockingIssues.push({ entryId: merged[targetIndex].id, field });
        }
      }
      const nextEntry = result.entry;
      if (!Number.isFinite(nextEntry.sortOrder) && Number.isFinite(incoming.sortOrder)) {
        nextEntry.sortOrder = incoming.sortOrder;
      }
      merged[targetIndex] = normalizeEntry(nextEntry);
      remember(merged[targetIndex], targetIndex);
      return;
    }

    const index = merged.length;
    merged.push(incoming);
    remember(incoming, index);
  });

  return merged;
}

function prepareBackupEntryRestore(currentItems, importedItems) {
  const current = (Array.isArray(currentItems) ? currentItems : []).map(normalizeEntry);
  const blockingIssues = [];
  const entries = mergeBackupEntries(current, importedItems, blockingIssues);
  const currentById = new Map(current.map((entry) => [entry.id, entry]));
  const upserts = entries.filter((entry) => {
    const previous = currentById.get(entry.id);
    return !previous || JSON.stringify(previous) !== JSON.stringify(entry);
  });
  return { entries, upserts, blockingIssues };
}

function prepareBackupTemplateRestore(currentItems, importedItems) {
  const templates = (Array.isArray(currentItems) ? currentItems : []).map(normalizeTemplate);
  const indexesById = new Map(templates.map((template, index) => [template.id, index]));

  (Array.isArray(importedItems) ? importedItems : []).forEach((rawTemplate) => {
    const incoming = normalizeTemplate(rawTemplate);
    if (!incoming.title && !incoming.body) return;
    const index = indexesById.get(incoming.id);
    if (index === undefined) {
      indexesById.set(incoming.id, templates.length);
      templates.push(incoming);
      return;
    }

    const existing = templates[index];
    templates[index] = normalizeTemplate({
      ...existing,
      kind: existing.kind || incoming.kind,
      title: existing.title || incoming.title,
      body: existing.body || incoming.body,
      sortOrder: Number.isFinite(existing.sortOrder) ? existing.sortOrder : incoming.sortOrder
    });
  });

  const currentById = new Map(
    (Array.isArray(currentItems) ? currentItems : []).map(normalizeTemplate).map((template) => [template.id, template])
  );
  const upserts = templates.filter((template) => {
    const previous = currentById.get(template.id);
    return !previous || JSON.stringify(previous) !== JSON.stringify(template);
  });
  return { templates, upserts };
}

function normalizeImportedRecordId(value) {
  const id = typeof value === "string" ? value.trim() : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(id)
    ? id
    : createId();
}

function cloudEntryErrorMessage(error) {
  const errorContext = [error?.constraint, error?.message, error?.details, error?.hint]
    .filter(Boolean)
    .join(" ");
  const isDuplicate = error?.code === "23505"
    && /entries_user_company_track_unique_idx/iu.test(errorContext);
  return isDuplicate
    ? "同じ企業・種類のカードは別の端末ですでに登録されました。同期更新して既存カードへ追記してください。"
    : error?.message || "クラウドへ保存できませんでした。";
}

async function createCloudEntry(entry, scope = captureUserScope()) {
  const { data, error } = await supabaseClient.from("entries").insert(toDbEntry(entry)).select("*").single();
  if (!isCurrentUserScope(scope)) return null;
  if (error) {
    showToast(cloudEntryErrorMessage(error));
    return null;
  }
  return fromDbEntry(data);
}

async function updateCloudEntry(entry, baseEntry = entry, retryCount = 0, scope = captureUserScope()) {
  const draft = normalizeEntry(entry);
  const base = normalizeEntry(baseEntry || entry);
  const { id, user_id, created_at, ...changes } = toDbEntry(draft);
  let request = supabaseClient.from("entries").update(changes).eq("id", id);
  if (base.updatedAt) request = request.eq("updated_at", base.updatedAt);
  const { data, error } = await request.select("*");
  if (!isCurrentUserScope(scope)) return null;
  if (error) {
    showToast(cloudEntryErrorMessage(error));
    return null;
  }

  if (Array.isArray(data) && data.length === 1) return fromDbEntry(data[0]);
  if (retryCount >= 2) {
    showToast("別の端末で更新が続いています。最新状態を確認してから、もう一度保存してください。");
    return null;
  }

  const latest = await fetchCloudEntry(id, scope);
  if (!isCurrentUserScope(scope)) return null;
  if (!latest) {
    showToast("クラウド上の企業データを確認できませんでした。同期更新してからやり直してください。");
    return null;
  }

  const merge = mergeEntryVersions(base, draft, latest);
  if (merge.conflicts.length === 0) {
    return updateCloudEntry(merge.entry, latest, retryCount + 1, scope);
  }

  return requestEntryConflictResolution({ ...merge, draft, latest, scope });
}

async function fetchCloudEntry(id, scope = captureUserScope()) {
  const { data, error } = await supabaseClient.from("entries").select("*").eq("id", id).limit(1);
  if (!isCurrentUserScope(scope)) return null;
  if (error || !Array.isArray(data) || data.length !== 1) return null;
  return fromDbEntry(data[0]);
}

function mergeEntryVersions(baseEntry, draftEntry, latestEntry) {
  const base = normalizeEntry(baseEntry);
  const draft = normalizeEntry(draftEntry);
  const latest = normalizeEntry(latestEntry);
  const merged = normalizeEntry({ ...latest });
  const conflicts = [];

  entryMergeFields.forEach((field) => {
    const baseValue = entryFieldValue(base, field);
    const draftValue = entryFieldValue(draft, field);
    const latestValue = entryFieldValue(latest, field);
    const draftChanged = !entryFieldEquals(field, draftValue, baseValue);
    const latestChanged = !entryFieldEquals(field, latestValue, baseValue);

    if (draftChanged && latestChanged && !entryFieldEquals(field, draftValue, latestValue)) {
      conflicts.push(field);
      return;
    }

    if (draftChanged) copyEntryField(merged, draft, field);
  });

  merged.esItems = normalizeEsItems(merged.esItems, merged.esContent);
  merged.esContent = esItemsToLegacyText(merged.esItems);
  merged.updatedAt = latest.updatedAt;
  merged.createdAt = latest.createdAt;
  merged.sortOrder = latest.sortOrder;
  return { entry: normalizeEntry(merged), conflicts };
}

// Treat each date, time and type as one edit when two devices save at once.
function entryFieldValue(entry, field) {
  if (field.type !== "schedule") return entry[field.key];
  const { eventDate, eventTime, eventType, additionalEvents } = entry;
  return { eventDate, eventTime, eventType, additionalEvents };
}

function copyEntryField(target, source, field) {
  const value = cloneEntryFieldValue(entryFieldValue(source, field));
  if (field.type === "schedule") Object.assign(target, value);
  else target[field.key] = value;
}

function entryFieldEquals(field, left, right) {
  if (field.type === "schedule") return JSON.stringify(left) === JSON.stringify(right);
  if (field.type === "es") {
    return JSON.stringify(normalizeEsItems(left)) === JSON.stringify(normalizeEsItems(right));
  }
  return String(left || "") === String(right || "");
}

function cloneEntryFieldValue(value) {
  if (!value || typeof value !== "object") return value;
  return JSON.parse(JSON.stringify(value));
}

function requestEntryConflictResolution(conflict) {
  if (state.pendingEntryConflict) {
    showToast("先に表示中の保存確認を完了してください。");
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    state.pendingEntryConflict = { ...conflict, resolve, saving: false };
    renderEntryConflictDialog();
    if (typeof els.saveConflictDialog.showModal === "function") {
      els.saveConflictDialog.showModal();
    } else {
      els.saveConflictDialog.setAttribute("open", "");
    }
  });
}

function renderEntryConflictDialog() {
  const pending = state.pendingEntryConflict;
  if (!pending) return;

  els.saveConflictList.innerHTML = pending.conflicts.map((field, index) => `
    <article class="conflict-item">
      <h3>${escapeHtml(field.label)}</h3>
      ${conflictChoiceMarkup(field, index, "draft", "この端末の編集", entryFieldValue(pending.draft, field), true)}
      ${conflictChoiceMarkup(field, index, "latest", "クラウドの最新", entryFieldValue(pending.latest, field), false)}
    </article>
  `).join("");
}

function conflictChoiceMarkup(field, index, value, title, content, checked) {
  return `
    <label class="conflict-choice">
      <input type="radio" name="entry-conflict-${index}" value="${value}" ${checked ? "checked" : ""}>
      <span>
        <strong>${escapeHtml(title)}</strong>
        <small>${escapeHtml(conflictValuePreview(field, content))}</small>
      </span>
    </label>
  `;
}

function conflictValuePreview(field, value) {
  if (field.type === "schedule") return entryEvents(value).map(row => [row.date, row.time, row.type].filter(Boolean).join(" ")).join(" ／ ") || "予定なし";
  if (field.type === "trash") return value ? "ゴミ箱に入っている" : "通常の一覧に表示";
  if (field.type === "es") {
    const items = normalizeEsItems(value);
    const answers = items.reduce((sum, item) => sum + item.variants.length, 0);
    const characters = items.reduce(
      (sum, item) => sum + item.variants.reduce((total, variant) => total + countCharacters(variant.answer), 0),
      0
    );
    return items.length > 0 ? `${items.length}問・回答${answers}件・合計${characters}字` : "未入力";
  }

  const text = String(value || "").trim();
  if (!text) return "未入力";
  return text.length > 180 ? `${text.slice(0, 180)}...` : text;
}

async function handleConflictSubmit(event) {
  event.preventDefault();
  const pending = state.pendingEntryConflict;
  if (!pending || pending.saving) return;

  pending.saving = true;
  els.resolveConflictButton.disabled = true;
  els.closeConflictButton.disabled = true;
  els.cancelConflictButton.disabled = true;
  els.resolveConflictButton.textContent = "安全に保存中...";

  const resolved = normalizeEntry({ ...pending.entry });
  pending.conflicts.forEach((field, index) => {
    const control = els.saveConflictForm.elements.namedItem(`entry-conflict-${index}`);
    const source = control?.value === "latest" ? pending.latest : pending.draft;
    copyEntryField(resolved, source, field);
  });
  resolved.esItems = normalizeEsItems(resolved.esItems, resolved.esContent);
  resolved.esContent = esItemsToLegacyText(resolved.esItems);

  const { id, user_id, created_at, ...changes } = toDbEntry(resolved);
  const { data, error } = await supabaseClient
    .from("entries")
    .update(changes)
    .eq("id", id)
    .eq("updated_at", pending.latest.updatedAt)
    .select("*");

  if (!isCurrentUserScope(pending.scope) || state.pendingEntryConflict !== pending) return;

  if (error) {
    pending.saving = false;
    els.resolveConflictButton.disabled = false;
    els.closeConflictButton.disabled = false;
    els.cancelConflictButton.disabled = false;
    els.resolveConflictButton.textContent = "選んだ内容で安全に保存";
    showToast(cloudEntryErrorMessage(error));
    return;
  }

  if (!Array.isArray(data) || data.length !== 1) {
    showToast("確認中に別の更新が入りました。編集内容は残っているので、もう一度保存してください。");
    finishEntryConflict(null);
    return;
  }

  finishEntryConflict(fromDbEntry(data[0]));
}

function cancelEntryConflict() {
  if (state.pendingEntryConflict?.saving) return;
  finishEntryConflict(null);
}

function finishEntryConflict(result) {
  const pending = state.pendingEntryConflict;
  if (!pending) return;
  state.pendingEntryConflict = null;
  els.resolveConflictButton.disabled = false;
  els.closeConflictButton.disabled = false;
  els.cancelConflictButton.disabled = false;
  els.resolveConflictButton.textContent = "選んだ内容で安全に保存";
  els.saveConflictForm.reset();
  els.saveConflictList.textContent = "";
  if (els.saveConflictDialog.open) els.saveConflictDialog.close();
  pending.resolve(result);
}

async function createCloudTemplate(template, scope = captureUserScope()) {
  const { data, error } = await supabaseClient.from("es_templates").insert(toDbTemplate(template)).select("*").single();
  if (!isCurrentUserScope(scope)) return null;
  if (error) {
    showToast(error.message);
    return null;
  }
  return fromDbTemplate(data);
}

async function updateCloudTemplate(template, scope = captureUserScope()) {
  const { id, user_id, created_at, ...changes } = toDbTemplate(template);
  const { data, error } = await supabaseClient.from("es_templates").update(changes).eq("id", id).select("*").single();
  if (!isCurrentUserScope(scope)) return null;
  if (error) {
    showToast(error.message);
    return null;
  }
  return fromDbTemplate(data);
}

function render() {
  companyArchive.setScope(companyOrderOwner());
  state.archive = collectCompanyArchive(state.entries, companyArchive);
  state.companyRefreshPending = false;
  renderMode();
  if (els.aiImportDialog.open) {
    // The import dialog can open before the first cloud read completes.
    refreshAiTargets();
    updateAiPrivacyPreview();
    if (!state.aiGeneratePending && !state.aiFileReadPending) renderAiCards();
  }
  renderDailyQuote();
  const schedule = scheduleItems(state.entries);
  renderAgenda(schedule);
  renderMascotAgenda(schedule);
  renderBulkIcons();
  renderSummerMigration();
  renderCompanyList();
  renderTemplateList();
  renderTemplateOptions();
  renderCalendar(schedule);
}

function renderDailyQuote() {
  const today = new Date();
  const quote = getQuoteForDate(today);
  const noteMarkup = quote.note ? `<span class="quote-note">（${escapeHtml(quote.note)}）</span>` : "";
  els.dailyQuote.innerHTML = `
    <div>
      <p class="eyebrow">Today's Quote</p>
      <h2>今日の偉人の格言</h2>
    </div>
    <figure>
      <blockquote>「${escapeHtml(quote.message)}」</blockquote>
      <figcaption><span>${formatQuoteDate(today)}</span> ・ <cite>${escapeHtml(quote.author)}</cite>${noteMarkup}</figcaption>
    </figure>
  `;
}

function renderMode() {
  privacySettings?.setScope(state.mode === "cloud" ? state.session?.user?.id : null);
  labRoom?.setScope(state.mode === "cloud" ? state.session?.user?.id : null);
  scratchpad?.setScope(state.mode === "local" ? "local" : state.session?.user?.id ? `user:${state.session.user.id}` : null);
  const waitingForLogin = state.mode === "cloud" && !state.session;
  els.authPanel.hidden = !waitingForLogin;
  els.accountPanel.hidden = state.mode !== "cloud" || !state.session;
  els.localPanel.hidden = state.mode !== "local";
  els.appContent.hidden = waitingForLogin;
  const scene = document.getElementById(waitingForLogin ? "loginIntro" : "agendaScene");
  if (scene && els.mascot.parentElement !== scene) scene.append(els.mascot);
  els.openFormButton.disabled = waitingForLogin || state.loading;
  els.exportBackupButton.disabled = waitingForLogin || state.loading;
  els.exportBackupButton.textContent = state.cloudLoadError ? "取得済みのデータだけをバックアップ" : "バックアップ";
  els.importBackupButton.disabled = waitingForLogin || state.loading || Boolean(state.cloudLoadError);
  els.importLocalButton.disabled = state.loading || Boolean(state.cloudLoadError);
  els.refreshButton.disabled = state.loading;
  const syncNotice = document.querySelector("#syncNotice");
  const localFallback = state.mode === "local" && appConfig.supabaseUrl && appConfig.supabaseAnonKey;
  syncNotice.textContent = localFallback
    ? "クラウドに接続できず、端末保存に切り替わりました。ここでの変更はこのブラウザにだけ保存されます。同期するには接続を確認して再読み込みしてください。"
    : state.cloudLoadError ? `${state.cloudLoadError} 表示が最新でない可能性があります。バックアップや復元を行う前に、接続を確認して「⋯」から「同期更新」を押してください。` : "";
  syncNotice.hidden = !syncNotice.textContent;
  els.signOutButton.hidden = state.mode !== "cloud" || !state.session;
  els.importLocalButton.hidden = state.mode !== "cloud" || !state.session || readSavedLocalEntries().length === 0;

  if (state.mode === "local") {
    els.syncStatus.textContent = "端末保存";
    els.syncStatus.className = "sync-pill local";
  } else if (state.session) {
    els.syncStatus.textContent = state.loading ? "同期中" : state.cloudLoadError ? "同期失敗" : "クラウド同期";
    els.syncStatus.className = state.cloudLoadError ? "sync-pill local" : "sync-pill cloud";
    els.userEmailLabel.textContent = state.session.user.email || "ログイン中";
  } else {
    els.syncStatus.textContent = "ログイン待ち";
    els.syncStatus.className = "sync-pill";
    els.userEmailLabel.textContent = "";
  }
}

// Keep a company together even when the user is filtering by one track.
// A newly added selection should bring the company and its dates back into view.
function collectCompanyArchive(entries, store) {
  const model = window.SHUKATSU_GROUPS;
  const ids = new Set(), rejected = [];
  let count = 0;
  for (const group of model.group(entries.filter(entry => !isTrashed(entry)))) {
    if (group.entries.every(entry => store.has(entry.id))) {
      count++;
      for (const entry of group.entries) ids.add(entry.id);
    } else if (model.resultSummary(group.entries)?.kind === "rejected") {
      rejected.push(group);
    }
  }
  return { ids, count, rejected };
}

function archiveStorageNote() {
  if (companyArchive.mode === "cloud") return "アーカイブは同じアカウントの端末間で同期されます。";
  if (companyArchive.mode === "error") return "アーカイブを同期できません。接続を確認し、同期更新してください。";
  if (companyArchive.mode === "pending") return "アーカイブを確認中です。";
  return "アーカイブの状態はこのブラウザーだけに保存されます。";
}

function archiveUnavailable() {
  return state.loading || state.archiveSaving || Boolean(state.cloudLoadError)
    || companyArchive.mode === "pending" || companyArchive.mode === "error";
}

function updateArchiveAction() {
  const id = state.detailEditingId;
  const archived = state.archive.ids.has(id);
  const button = els.archiveCompany;
  button.hidden = !state.entries.some(entry => entry.id === id && !isTrashed(entry));
  button.disabled = archiveUnavailable() || state.detailSavePending;
  button.textContent = archived ? "企業一覧に戻す" : "企業をアーカイブ";
  button.title = archiveStorageNote();
}

function renderArchiveControls() {
  const viewing = state.archiveView;
  const toggle = els.toggleArchive;
  document.querySelector("#companyListTitle").textContent = viewing ? "アーカイブ" : "企業一覧";
  toggle.querySelector("span").textContent = viewing ? "企業一覧に戻る" : "アーカイブ";
  toggle.title = viewing ? "通常の企業一覧に戻る" : "使わなくなった企業をまとめて保管";
  const badge = document.querySelector("#archiveCount");
  badge.hidden = viewing;
  badge.textContent = state.archive.count;
  document.querySelector(".trash-filter-button").hidden = viewing;
  document.querySelector("#archiveTools").hidden = !viewing;
  document.querySelector("#archiveStorageNote").textContent = archiveStorageNote();
  const count = state.archive.rejected.length;
  els.archiveRejected.hidden = !viewing || !count || Boolean(state.archiveSelection);
  els.archiveRejected.disabled = archiveUnavailable() || state.pendingStatusChanges.size > 0;
  els.archiveRejected.textContent = `全選考不採用の${count}社をまとめて移す`;
  els.selectCompanies.disabled = state.archiveSaving || (!state.archiveSelection && archiveUnavailable());
  if (state.archiveSelection) updateArchiveSelectionBar();
  if (state.detailEditingId) updateArchiveAction();
}

function bindArchiveSelection() {
  const cancel = () => {
    if (state.archiveSaving) return;
    endArchiveSelection();
    const focusTarget = els.selectCompanies.hidden ? els.companySearchInput : els.selectCompanies;
    focusTarget.focus({ preventScroll: true });
  };
  els.selectCompanies.addEventListener("click", event => {
    if (state.archiveSelection) return cancel();
    if (archiveUnavailable() || state.filter === trashFilterValue) return;
    state.archiveSelection = { view: state.archiveView, keys: new Set(), buttons: [] };
    els.selectCompanies.setAttribute("aria-pressed", "true");
    els.companyList.classList.add("is-selecting");
    els.archiveSelectionBar.hidden = false;
    renderCompanyList();
    if (!event.detail) state.archiveSelection.buttons[0]?.focus();
  });
  els.cancelCompanySelection.addEventListener("click", cancel);
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !state.archiveSelection || event.isComposing || event.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (event.target === els.companySearchInput && els.companySearchInput.value) return;
    event.preventDefault();
    cancel();
  });
  els.companyList.addEventListener("click", event => {
    const selection = state.archiveSelection;
    const button = event.target.closest("[data-select-company]");
    if (!selection || !button || state.archiveSaving) return;
    const key = button.dataset.selectCompany;
    setCompanySelected(button, !selection.keys.has(key));
    updateArchiveSelectionBar();
  });
  els.selectVisibleCompanies.addEventListener("click", () => {
    const selection = state.archiveSelection;
    if (!selection || state.archiveSaving) return;
    const select = selection.buttons.some(button => !selection.keys.has(button.dataset.selectCompany));
    for (const button of selection.buttons) setCompanySelected(button, select);
    updateArchiveSelectionBar();
  });
  els.moveSelectedCompanies.addEventListener("click", () => {
    if (state.archiveSelection?.keys.size) requestCompanyArchive("", new Set(state.archiveSelection.keys));
  });
}

function setCompanySelected(button, selected) {
  const { keys } = state.archiveSelection;
  if (selected) keys.add(button.dataset.selectCompany);
  else keys.delete(button.dataset.selectCompany);
  button.setAttribute("aria-pressed", String(selected));
}

function updateArchiveSelectionBar() {
  const { keys, buttons, view } = state.archiveSelection;
  const selectedHere = buttons.filter(button => keys.has(button.dataset.selectCompany)).length;
  const hidden = keys.size - selectedHere;
  document.querySelector("#selectedCompanyCount").textContent = `${keys.size}社選択中`;
  document.querySelector("#hiddenCompanyCount").textContent = hidden ? `うち表示外 ${hidden}社` : "";
  els.selectVisibleCompanies.textContent = buttons.length && selectedHere === buttons.length ? "表示中を解除" : "表示中を全選択";
  els.selectVisibleCompanies.disabled = state.archiveSaving || !buttons.length;
  els.cancelCompanySelection.disabled = state.archiveSaving;
  els.moveSelectedCompanies.disabled = !keys.size || archiveUnavailable();
  const share = document.querySelector("#shareSelectedCompanies");
  if (share) share.disabled = els.moveSelectedCompanies.disabled;
  els.moveSelectedCompanies.querySelector("span").textContent = state.archiveSaving ? "保存中…" : view ? "企業一覧に戻す" : "アーカイブに移す";
}

function renderArchiveSelection(groups) {
  const selection = state.archiveSelection;
  // Selections survive search and sort, but never follow a company to another collection.
  if (selection.keys.size) selection.keys = new Set(archiveTargets("", selection.keys).map(group => group.key));
  selection.buttons = groups.map((group, index) => {
    const card = els.companyList.children[index];
    let button = card.querySelector("[data-select-company]");
    if (!button) {
      // Keep the existing layout and loaded icons. A single native button
      // handles taps, Space and Enter instead of the card's normal actions.
      for (const child of card.children) child.inert = true;
      button = document.createElement("button");
      button.type = "button";
      button.className = "company-select";
      card.append(button);
    }
    button.dataset.selectCompany = group.key;
    button.setAttribute("aria-label", group.companyName + "を選択");
    button.setAttribute("aria-pressed", String(selection.keys.has(group.key)));
    return button;
  });
  updateArchiveSelectionBar();
}

function endArchiveSelection() {
  if (!state.archiveSelection) return;
  const { buttons } = state.archiveSelection;
  state.archiveSelection = null;
  hideCompanyIconTooltip();
  els.archiveSelectionBar.hidden = true;
  els.selectCompanies.setAttribute("aria-pressed", "false");
  els.companyList.classList.remove("is-selecting");
  for (const button of buttons) {
    const card = button.parentElement;
    button.remove();
    for (const child of card.children) child.inert = false;
  }
  els.selectCompanies.hidden = !buttons.length;
  arrangeCompanies.start.hidden = state.archiveView || buttons.length < 2;
  companyQuick?.sync();
  renderArchiveControls();
}

function archiveTargets(id, keys) {
  if (!id && !keys) return state.archive.rejected;
  const groups = window.SHUKATSU_GROUPS.group(activeEntries());
  if (keys) return groups.filter(group => keys.has(group.key) && state.archive.ids.has(group.entries[0].id) === state.archiveView);
  return groups.filter(group => group.entries.some(entry => entry.id === id));
}

function requestCompanyArchive(id = "", keys = null) {
  if (archiveUnavailable() || state.archivePrompt || (!id && !keys && !state.archiveView)) return;
  const groups = archiveTargets(id, keys);
  if (!groups.length) return;
  const moving = keys ? !state.archiveView : !id || !state.archive.ids.has(id);
  const action = moving ? "アーカイブに移す" : "企業一覧に戻す";
  const targets = document.querySelector("#archiveTargets");
  const visible = keys && new Set(state.archiveSelection.buttons.map(button => button.dataset.selectCompany));
  let hiddenCount = 0;
  targets.innerHTML = groups.map(group => {
    const tracks = group.entries.map(entry => `${entry.trackType}（${simpleStatus(entry.status)}）`);
    const hidden = visible && !visible.has(group.key);
    if (hidden) hiddenCount++;
    return `<li>${escapeHtml(group.companyName)}${hidden ? '<span class="outside-filter">表示外</span>' : ""}<small>${escapeHtml(tracks.join(" ・ "))}</small></li>`;
  }).join("");
  document.querySelector("#archiveTitle").textContent = keys ? `選択した${groups.length}社を${action}`
    : id ? action : `全選考不採用の${groups.length}社を移す`;
  const hiddenNote = hiddenCount ? `現在の絞り込みで表示されていない${hiddenCount}社も含みます。` : "";
  document.querySelector("#archiveDescription").textContent = hiddenNote + (moving
    ? "以下の企業の全選考を一覧・締切・カレンダーから外します。ESやメモ、選考結果は残り、いつでも戻せます。"
    : "以下の企業の全選考を一覧に戻し、締切や予定を再表示します。");
  const save = id && hasUnsavedSelectionDetails(id) ? "編集中のES・メモも保存します。" : "";
  document.querySelector("#archiveSaveNote").textContent = save + archiveStorageNote();
  document.querySelector("#confirmArchive").textContent = action;
  state.archivePrompt = { id, keys, moving, groups, scope: captureUserScope() };
  els.archiveDialog.showModal();
  document.querySelector("#cancelArchive").focus();
}

async function confirmCompanyArchive() {
  const prompt = state.archivePrompt;
  if (!prompt || state.archiveSaving) return;
  const { id, keys, moving, groups, scope } = prompt;
  state.archivePrompt = null;
  els.archiveDialog.close();
  if (!isCurrentUserScope(scope) || archiveUnavailable()) return;
  state.archiveSaving = true;
  renderArchiveControls();
  try {
    if (id && (state.detailEditingId !== id || !await prepareBranchNavigation())) return;
    if (companyArchive.busy) await companyArchive.refresh();
    if (!isCurrentUserScope(scope)) return;
    // Do not silently expand a confirmed batch if a new branch or result arrived.
    const signature = list => JSON.stringify(list.flatMap(group =>
      group.entries.map(entry => [group.key, entry.id, entry.trackType, entry.status])));
    const ids = groups.flatMap(group => group.entries.map(entry => entry.id));
    if (signature(groups) !== signature(archiveTargets(id, keys)) || ids.some(key =>
      state.pendingStatusChanges.has(key) || state.pendingSelectionChanges.has(key) || state.archive.ids.has(key) === moving)) {
      showToast("選考に変更がありました。移動する企業をもう一度確認してください。");
      return;
    }
    const saved = await companyArchive.set(ids, moving);
    if (!isCurrentUserScope(scope)) return;
    if (!saved) return showToast("アーカイブを保存できませんでした。しばらくしてからもう一度お試しください。");
    if (keys) endArchiveSelection();
    const target = id ? groups[0].companyName : `${groups.length}社`;
    offerOperationUndo(target + (moving ? "をアーカイブに移しました。" : "を企業一覧に戻しました。"), scope,
      () => undoArchiveOperation(ids, moving, scope));
    els.toggleArchive.focus({ preventScroll: true });
  } finally {
    if (isCurrentUserScope(scope)) {
      state.archiveSaving = false;
      renderArchiveControls();
    }
  }
}

function updateCompanyFilterButtons(candidates) {
  // Count each company just once per track without grouping the same rows for every button.
  const model = window.SHUKATSU_GROUPS;
  const totals = new Map([["all", new Set()]]);
  let trash = 0;
  for (const entry of candidates) {
    if (isTrashed(entry)) { trash++; continue; }
    if (state.archive.ids.has(entry.id) !== state.archiveView) continue;
    const key = model.key(entry) || "id:" + entry.id;
    totals.get("all").add(key);
    if (!totals.has(entry.trackType)) totals.set(entry.trackType, new Set());
    totals.get(entry.trackType).add(key);
  }
  els.filterButtons.forEach(button => {
    const filter = button.dataset.filter;
    const selected = filter === state.filter;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
    const count = filter === trashFilterValue ? trash : totals.get(filter)?.size || 0;
    const badge = button.querySelector("[data-filter-count]");
    if (badge.textContent !== String(count)) badge.textContent = count;
  });
}

function countEntriesForListFilter(filter, candidates = state.entries.filter(entry => matchesSearchQuery(entry)).filter(matchesDeadlineFilter).filter(matchesPriorityFilter), archiveView = state.archiveView) {
  const entries = candidates.filter(entry => matchesStandaloneListFilter(entry, filter, archiveView));
  return filter === trashFilterValue ? entries.length : window.SHUKATSU_GROUPS.group(entries).length;
}

// Company-wide decisions are based on every live track, before search, track or date filters.
function companyResultIds(entries, filter) {
  if (filter !== "offer" && filter !== "rejected") return null;
  const model = window.SHUKATSU_GROUPS;
  const ids = new Set();
  for (const group of model.group(entries)) {
    const live = group.entries.filter(entry => !entry.deletedAt);
    if (model.resultSummary(live)?.kind === filter) {
      for (const entry of live) ids.add(entry.id);
    }
  }
  return ids;
}

function matchesStatusFilter(entry) {
  if (state.statusFilter === "all") return true;
  if (state.statusFilter === "active") return isActive(entry);
  if (state.statusFilter === "finished") return isFinished(entry);
  return simpleStatus(entry.status) === state.statusFilter;
}

function renderCompanySortNote() {
  const note = els.companySortNote;
  const mode = state.companyViewSort;
  note.hidden = !mode || state.filter === trashFilterValue;
  if (note.hidden) return;
  const options = els.companySortInput.options;
  let hint = els.companySortInput.selectedOptions[0].dataset.hint;
  if (mode === "frequent" && !state.companyUsageScores?.size) {
    hint = window.SHUKATSU_USAGE.enabled(localStorage, companyOrderOwner())
      ? "IDのコピーやマイページを開く操作から学習します。利用前はおすすめ順です。"
      : "学習を停止中のため、おすすめ順で表示しています。上部の「⋯」から再開できます。";
  }
  note.querySelector("span").textContent = hint;
  note.querySelector("small").hidden = state.mode !== "cloud";
  const base = Array.from(options).find(option => option.value === state.companySort);
  els.restoreCompanySort.textContent = base.textContent + "に戻す";
}

function clearCompanyFilter(key) {
  if (key === "filter") state.filter = "all";
  else if (["statusFilter", "deadlineFilter", "priorityFilter"].includes(key)) {
    state[key] = "all";
    els[key + "Input"].value = "all";
  }
  renderCompanyList();
}

function renderFilterSummary(isTrashView, count, candidates) {
  companyQuick?.sync();
  els.selectCompanies.hidden = isTrashView || (!count && !state.archiveSelection);
  renderArchiveControls();
  const labels = [];
  if (state.filter !== "all") labels.push(["filter", isTrashView ? "ゴミ箱" : state.filter === "インターン" ? "未分類インターン" : state.filter]);
  if (!isTrashView && state.statusFilter !== "all") labels.push(["statusFilter", els.statusFilterInput.selectedOptions[0].textContent]);
  if (state.deadlineFilter !== "all") labels.push(["deadlineFilter", `締切 ${els.deadlineFilterInput.selectedOptions[0].textContent}`]);
  if (state.priorityFilter !== "all") labels.push(["priorityFilter", `志望度 ${els.priorityFilterInput.selectedOptions[0].textContent}`]);
  els.companyResultCount.textContent = isTrashView ? `ゴミ箱 ${count}件` : `${count}社`;
  els.toggleFilters.querySelector("span").textContent = labels.length ? `絞り込み ${labels.length}` : "絞り込み";
  els.toggleFilters.classList.toggle("has-filter", labels.length > 0);
  els.statusFilterInput.disabled = isTrashView;
  els.companySortInput.disabled = isTrashView;
  renderCompanySortNote();
  const filtered = labels.length > 0 || Boolean(state.searchQuery);
  els.clearFiltersButton.disabled = !filtered;
  els.listNotice.hidden = !filtered;
  els.activeCompanyFilters.innerHTML = labels.map(([key, label]) =>
    `<button type="button" data-clear-filter="${key}" aria-label="${escapeAttribute(label)}を解除">${escapeHtml(label)}<span aria-hidden="true">×</span></button>`
  ).join("");
  els.searchNamesOnly.hidden = !state.searchQuery;
  els.searchNamesOnly.setAttribute("aria-pressed", String(state.searchNamesOnly));
  els.clearListNotice.textContent = labels.length ? "すべて解除" : "検索を解除";
  els.clearListNotice.hidden = !state.searchQuery && labels.length === 1;
  // The candidates already include keyword, status, priority and deadline matches.
  const otherCount = state.searchQuery && !isTrashView
    ? countEntriesForListFilter(state.filter, candidates, !state.archiveView) : 0;
  els.otherCompanyMatches.hidden = !otherCount;
  els.otherCompanyMatches.textContent = otherCount
    ? `${state.archiveView ? "企業一覧" : "アーカイブ"}の${otherCount}社を見る` : "";
}

function matchesStandaloneListFilter(entry, filter, archiveView = state.archiveView) {
  if (filter === trashFilterValue) return isTrashed(entry);
  if (isTrashed(entry)) return false;
  if (Boolean(state.archive?.ids.has(entry.id)) !== Boolean(archiveView)) return false;
  if (filter === "all") return true;
  if (filter === "active") return isActive(entry);
  if (filter === "finished") return isFinished(entry);
  return entry.trackType === filter;
}

function sendIconAliases(names, signal) {
  return window.CareerAI.send({ task: "icon-aliases", names }, { signal });
}

function iconAliasSearch() {
  if (state.mode !== "cloud" || !state.session?.access_token || !window.CareerAI?.send
    || !window.SHUKATSU_AI_PRIVACY?.enabled()) return null;
  return sendIconAliases;
}

function renderBulkIcons() {
  const job = state.bulkIcons;
  const count = state.entries.filter(window.SHUKATSU_ICONS.needsIcon).length;
  const running = Boolean(job?.running);
  if (els.moreActions) els.moreActions.dataset.busy = String(running);
  els.bulkIconControls.hidden = (!count && !job) || (state.mode === "cloud" && !state.session);
  els.bulkIconButton.disabled = running || !count || state.loading;
  els.bulkIconAiOption.hidden = !iconAliasSearch() || !count;
  els.bulkIconAi.disabled = running;
  els.bulkIconButton.textContent = running ? "アイコンを一括設定中…" : `未設定アイコンを一括設定（${count}件）`;
  els.cancelBulkIconButton.hidden = !running;
  els.cancelBulkIconButton.disabled = Boolean(job?.controller.signal.aborted);
  els.cancelBulkIconButton.textContent = job?.controller.signal.aborted ? "停止中…" : "途中で止める";
  const p = job?.progress;
  const stage = p?.aiSearching ? "Qwenで再検索中" + (p.currentName ? "・" + p.currentName : "…")
    : p ? p.completed + " / " + p.total + "件" + (p.currentName ? "・" + p.currentName + "を確認中" : "") : "";
  const aiStatus = p?.aiCalls ? " AI利用 " + p.aiCalls + "回" + (Number.isInteger(p.remainingToday) ? "（本日残り" + p.remainingToday + "回）" : "") + "。" : "";
  els.bulkIconStatus.textContent = p
    ? `${running ? stage : p.stopped ? "停止しました" : "一括設定が完了しました"}。設定 ${p.saved}件・候補なし／要確認 ${p.missing}件・変更済み ${p.skipped}件・失敗 ${p.failed}件。${aiStatus}${p.reason || (!running && p.missing ? "見つからない企業は、企業の編集で公式サイトURLを追加できます。" : "")}`
    : "結果済みを含む全企業が対象です。見つかった分から自動保存します。";
}

async function saveBulkIcon(entry, url, scope) {
  if (!isCurrentUserScope(scope) || !window.SHUKATSU_ICONS.needsIcon(entry)
    || state.entries.find((item) => item.id === entry.id) !== entry) return "skipped";
  let saved;
  if (state.mode === "cloud") {
    if (!state.session || !entry.updatedAt) return "skipped";
    const { data, error } = await supabaseClient.from("entries")
      .update({ logo_url: url }).eq("id", entry.id).eq("user_id", scope.userId)
      .eq("updated_at", entry.updatedAt).select("*");
    if (!isCurrentUserScope(scope)) return "skipped";
    if (error) throw Object.assign(new Error("保存できなかったため停止しました。接続を確認して再度お試しください。"), { stopBatch: true });
    if (data?.length !== 1) return "skipped";
    saved = fromDbEntry(data[0]);
  } else {
    saved = { ...entry, logoUrl: url, updatedAt: new Date().toISOString() };
    const next = state.entries.map((item) => item === entry ? saved : item);
    if (!saveLocalEntries(next)) throw Object.assign(new Error("端末に保存できなかったため停止しました。"), { stopBatch: true });
  }
  // A newer local edit must not be replaced by a response already in flight.
  state.entries = state.entries.map((item) => item === entry ? saved : item);
  renderCompanyList();
  return "saved";
}

async function handleBulkIcons() {
  if (state.bulkIcons?.running || state.loading || (state.mode === "cloud" && !state.session)) return;
  const scope = captureUserScope();
  const suggestAliases = els.bulkIconAi.checked ? iconAliasSearch() : null;
  const job = { controller: new AbortController(), running: true, progress: null };
  state.bulkIcons = job;
  renderBulkIcons();
  try {
    await window.SHUKATSU_ICONS.fillMissingIcons({
      entries: state.entries, signal: job.controller.signal,
      suggestAliases,
      getEntry: (id) => isCurrentUserScope(scope) ? state.entries.find((item) => item.id === id) : null,
      save: (entry, url) => saveBulkIcon(entry, url, scope),
      onProgress: (progress) => {
        if (state.bulkIcons !== job || !isCurrentUserScope(scope)) return;
        job.progress = progress;
        renderBulkIcons();
      }
    });
  } catch (error) {
    if (isCurrentUserScope(scope)) showToast("一括設定を停止しました。保存済みのアイコンは残っています。");
  } finally {
    job.running = false;
    if (state.bulkIcons === job && isCurrentUserScope(scope)) {
      els.bulkIconAi.checked = true;
      renderBulkIcons();
    }
  }
}

function renderCompanyList() {
  if (state.searchFrame) {
    cancelAnimationFrame(state.searchFrame);
    state.searchFrame = 0;
  }
  hideCompanyIconTooltip();
  arrangeCompanies.end();
  if (state.companyOrderOwner !== companyOrderOwner()) loadCompanyOrder();
  state.companyUsagePending = false;
  state.companyUsageGroups = null;
  state.companyUsageScores = state.companyViewSort === "frequent" || state.companyViewSort === "smart" ? getCompanyUsageScores() : null;
  const isTrashView = state.filter === trashFilterValue;
  if (state.archiveSelection && (isTrashView || state.archiveSelection.view !== state.archiveView)) endArchiveSelection();
  const trashEntries = isTrashView ? trashedEntries() : [];
  updateCompanyViewClasses(isTrashView);
  const words = state.searchQuery ? companySearchWords(state.searchQuery) : [];
  // Evaluate large ES answers only once per selection, including for the counts.
  const resultIds = companyResultIds(state.entries, state.statusFilter);
  const candidates = state.entries.filter(entry => (isTrashed(entry) || (resultIds ? resultIds.has(entry.id) : matchesStatusFilter(entry)))
    && matchesDeadlineFilter(entry) && matchesPriorityFilter(entry) && matchesSearchQuery(entry, words));
  const entries = candidates.filter(matchesListFilter);
  if (isTrashView) entries.sort(sortTrashedEntries);
  else if (!state.companyViewSort) entries.sort(sortCompanyEntries);
  updateCompanyViewButtons();
  updateCompanyFilterButtons(candidates);
  const visibleGroups = isTrashView ? null : window.SHUKATSU_GROUPS.group(entries);
  const count = isTrashView ? entries.length : visibleGroups.length;
  renderFilterSummary(isTrashView, count, candidates);
  arrangeCompanies.start.hidden = isTrashView || state.archiveView || Boolean(state.archiveSelection) || count < 2;
  els.companyList.classList.toggle("trash-view", isTrashView);
  // Do not offer a bulk deletion of hidden records when the trash is filtered.
  els.emptyTrashButton.hidden = !isTrashView || !entries.length || entries.length !== trashEntries.length;
  els.emptyTrashButton.disabled = state.trashDeletePending;
  els.emptyTrashButton.textContent = state.trashDeletePending
    ? "完全削除中..."
    : `ゴミ箱を空にする (${trashEntries.length})`;

  if (entries.length === 0) {
    if (state.archiveSelection) renderArchiveSelection([]);
    if (state.loading) {
      els.companyList.innerHTML = emptyState("企業データを読み込んでいます…");
    } else if (state.cloudLoadError && !state.entries.length) {
      els.companyList.innerHTML = emptyState("データの読み込みに失敗しました。同期更新をお試しください。");
    } else if (isTrashView && !trashEntries.length) {
      els.companyList.innerHTML = emptyState("ゴミ箱は空です。削除した選考はここから復元できます。");
    } else if (state.archiveView && !state.archive.count) {
      els.companyList.innerHTML = emptyState("アーカイブは空です。企業一覧の「複数選択」や企業詳細から移せます。");
    } else if (!state.archiveView && state.archive?.count && els.listNotice.hidden) {
      els.companyList.innerHTML = emptyState("すべての企業がアーカイブにあります。上の「アーカイブ」から確認できます。");
    } else if (!isTrashView && !activeEntries().length && els.listNotice.hidden) {
      els.companyList.innerHTML = `<div class="empty-state onboarding"><strong>最初の企業を登録しましょう</strong>
        <p>企業名だけで始められます。締切日や面接日を入れると、予定にも表示されます。</p>
        <button class="primary-button" type="button" data-create-company>＋ 企業を追加</button></div>`;
    } else {
      const collection = isTrashView ? "ゴミ箱" : state.archiveView ? "アーカイブ" : "企業一覧";
      const hint = !state.archiveSelection && !els.otherCompanyMatches.hidden
        ? "上のリンクから同じ条件で検索した結果を確認できます。"
        : state.searchNamesOnly ? "「企業名のみ」を外すとESやメモも検索できます。" : "検索語や絞り込み条件を変えてみてください。";
      els.companyList.innerHTML = emptyState(`${collection}には条件に合う選考がありません。${hint}`);
    }
    return;
  }

  if (isTrashView) {
    els.companyList.innerHTML = entries
      .map((entry) => {
        const officialUrl = normalizeExternalUrl(entry.officialUrl);
        const mypageUrl = normalizeExternalUrl(entry.mypageUrl);
        return `
          <article class="company-card trash-card" data-company-card data-company-id="${escapeAttribute(entry.id)}">
            <div class="company-title-row">
              <div class="company-identity">
                ${companyIconMarkup(entry)}
                <div>
                  <strong>${escapeHtml(entry.companyName)}</strong>
                  <div class="meta-row">
                    ${trackTag(entry.trackType)}
                    ${statusTag(entry.status)}
                  </div>
                </div>
              </div>
              <div class="card-actions">
                <button class="restore-button" data-restore-id="${escapeAttribute(entry.id)}" type="button" ${state.trashDeletePending ? "disabled" : ""}>復元</button>
                <button class="delete-button" data-permanent-delete-id="${escapeAttribute(entry.id)}" type="button" ${state.trashDeletePending ? "disabled" : ""}>完全削除</button>
              </div>
            </div>
            <div class="meta-row">
              <span>ゴミ箱へ移動 ${formatDateTime(entry.deletedAt)}</span>
              ${entry.deadline ? `<span>${formatDate(entry.deadline)} 締切</span>` : ""}
              ${entry.eventDate ? `<span>${formatDate(entry.eventDate)} 予定</span>` : ""}
            </div>
            ${entry.mypageId ? `<div class="credential-line"><strong>マイページID</strong><span>${escapeHtml(entry.mypageId)}</span></div>` : ""}
            ${officialUrl ? `<a class="mypage-link" href="${escapeAttribute(officialUrl)}" target="_blank" rel="noopener noreferrer">企業公式サイトを開く</a>` : ""}
            ${mypageUrl ? `<a class="mypage-link" href="${escapeAttribute(mypageUrl)}" target="_blank" rel="noopener noreferrer">企業マイページを開く</a>` : ""}
          </article>
        `;
      })
      .join("");
    return;
  }

  renderCompanyGroups(entries, visibleGroups);
}

function branchDatesMarkup(entry) {
  if (isFinished(entry)) return "";
  const items = scheduleItems([entry]);
  const next = items.filter(item => item.date >= state.todayKey || item.kind === "deadline");
  const visible = next.length ? next.slice(0, 2) : items.slice(-1);
  const dates = visible.map(({ date, time, label, kind }) => {
    const days = daysUntil(date);
    const relative = days === 0 ? "今日" : days === 1 ? "明日" : formatDate(date);
    const tone = days < 0 ? "past" : kind === "deadline" && days <= 3 ? "urgent" : "";
    const suffix = days < 0 && kind === "deadline" ? "超過" : "";
    const icon = kind === "deadline"
      ? '<path d="M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0"/>'
      : '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4m8-4v4M4 10h16"/>';
    return `<time class="${tone}" datetime="${date}${time ? "T" + time : ""}"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${relative} ${time ? time + " " : ""}${escapeHtml(label)}${suffix}</time>`;
  });
  if (next.length > visible.length) dates.push(`<span>ほか${next.length - visible.length}件</span>`);
  return dates.length ? `<span class="branch-dates">${dates.join("")}</span>` : "";
}

function companyResultBadge(result) {
  if (!result) return "";
  const symbol = result.kind === "offer"
    ? '<path d="m3 6 4.5 4L12 3l4.5 7L21 6l-2 11H5ZM6 21h12"/>'
    : result.kind === "internship-success"
      ? '<circle cx="12" cy="12" r="9"/><path d="m7.8 12 3 3 5.8-6"/>'
      : result.kind === "withdrawn"
        ? '<path d="M9 5 3 11l6 6m-6-6h12q6 0 6 7"/>'
        : '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>';
  return `<div class="company-result"><span><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${symbol}</svg>${escapeHtml(result.label)}</span></div>`;
}

function renderCompanyGroups(visibleEntries, groups = window.SHUKATSU_GROUPS.group(visibleEntries)) {
  const model = window.SHUKATSU_GROUPS;
  // Records are replaced on edits. A search or a sort leaves their identities intact.
  const cache = state.companyCards ??= new WeakMap();
  const byCompany = new Map(model.group(state.entries).map(group => [group.key, group.entries]));
  if (state.companyViewSort) {
    groups = rankCompanyGroups(groups);
  } else if (state.companySort === "manual") {
    const visible = new Map(groups.map(group => [group.key, group]));
    groups = orderedCompanyGroups().map(group => visible.get(group.key)).filter(Boolean);
  }
  for (const group of groups) group.pinned = isCompanyPinned(group.entries[0]);
  groups.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  if (state.companyUsageScores) state.companyUsageGroups = groups;
  const iconsOnly = state.companyViewMode === "icon";
  const visibleIds = iconsOnly ? null : new Set(visibleEntries.map((entry) => entry.id));
  const renderCard = group => {
    const source = group.entries[0];
    const related = byCompany.get(group.key);
    if (iconsOnly) {
      const icon = related?.find(entry => !entry.deletedAt && entry.logoUrl) || source;
      const name = escapeAttribute(source.companyName);
      return `<article class="company-card company-group-card${group.pinned ? " is-pinned" : ""}" data-company-card data-company-id="${escapeAttribute(source.id)}">
        <div class="company-group-heading">
          <button class="company-group-open" data-detail-id="${escapeAttribute(source.id)}" type="button" aria-label="${name}の詳細">
            ${companyIconMarkup(icon)}<span><strong>${escapeHtml(source.companyName)}</strong></span>
          </button>
        </div>
      </article>`;
    }
    const branches = model.branches(related, source);
    const icon = branches.find((entry) => entry.logoUrl) || source;
    const available = [...model.availableTracks(related, source), ...model.restorableBranches(related, source)];
    const result = model.resultSummary(branches);
    return `<article class="company-card company-group-card${group.pinned ? " is-pinned" : ""}" data-company-card${result ? ` data-result="${escapeAttribute(result.kind)}"` : ""} data-company-id="${escapeAttribute(source.id)}">
      <div class="company-group-heading">
        <button class="company-group-open" data-detail-id="${escapeAttribute(source.id)}" type="button" title="${escapeAttribute(source.companyName)}の詳細">
          ${companyIconMarkup(icon)}<span><strong>${escapeHtml(source.companyName)}</strong></span>
        </button>
        <button class="company-add-branch" data-add-company-track="${escapeAttribute(source.id)}" type="button" aria-label="${escapeAttribute(source.companyName)}に選考を追加" title="${available.length ? "選考を追加" : "すべての選考を追加済み"}" ${available.length ? "" : "disabled"}><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg></button>
      </div>
      <div class="company-branches" role="group" aria-label="${escapeAttribute(source.companyName)}の選考">
        ${companyResultBadge(result)}
        ${branches.map((entry) => `<div class="company-branch ${group.entries.length < branches.length && visibleIds.has(entry.id) ? "is-filter-match" : ""}">
          <button class="company-branch-detail" data-detail-id="${escapeAttribute(entry.id)}" type="button" aria-label="${escapeAttribute(entry.companyName)}・${escapeAttribute(entry.trackType)}の詳細">
            <span class="branch-main">${trackTag(entry.trackType)}
              ${entry.priority && entry.priority !== "未定" ? `<span class="branch-priority${entry.priority === "最優先" ? " top" : ""}">${entry.priority === "最優先" ? "★ 最優先" : "志望度 " + escapeHtml(entry.priority)}</span>` : ""}
            </span>
            ${entry.deadline || entry.eventDate ? branchDatesMarkup(entry) : ""}
          </button>
          ${companyStatusPicker(entry)}
        </div>`).join("")}
      </div>
      <div class="company-card-actions">
        ${companyMypageLinks(branches)}
        <button class="company-pin-button" data-pin-company="${escapeAttribute(source.id)}" type="button" aria-pressed="${group.pinned}" aria-label="${escapeAttribute(source.companyName)}${group.pinned ? "の固定を解除" : "を先頭に固定"}" title="${group.pinned ? "固定を解除" : "先頭に固定"}">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="pin-head" d="M8 3h8l-1 7 3 3v2H6v-2l3-3-1-7Z"/><path d="M12 15v7"/></svg>
        </button>
      </div>
    </article>`;
  };
  updateCompanyCards(els.companyList, groups.map(group => {
    const source = group.entries[0];
    const pinPending = !iconsOnly && state.mode === "cloud" && companyPins.isPending(model.key(source) || source.id);
    const related = byCompany.get(group.key);
    const cached = cache.get(source);
    const complete = related.length === group.entries.length;
    const canReuse = complete && !state.pendingStatusChanges?.size && !state.pendingSelectionChanges?.size;
    if (canReuse && cached && cached.pinned === group.pinned && cached.iconsOnly === iconsOnly
      && cached.today === state.todayKey && cached.archive === state.archiveView
      && cached.related.length === related.length && related.every((entry, i) => cached.related[i] === entry)) {
      return { id: source.id, html: cached.html, pinPending, cached };
    }
    const html = renderCard(group);
    if (!canReuse) return { id: source.id, html, pinPending };
    const next = { related, pinned: group.pinned, iconsOnly, today: state.todayKey, archive: state.archiveView, html };
    cache.set(source, next);
    return { id: source.id, html, pinPending, cached: next };
  }));
  if (state.archiveSelection) renderArchiveSelection(groups);
}

// Keep the longest run of cards that are already in the right relative order.
// For example, moving the first card to the end should only move one DOM node.
function stableCompanyCards(rows) {
  const tails = [];
  for (const row of rows) {
    if (row.position === undefined) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (tails[mid].position < row.position) lo = mid + 1;
      else hi = mid;
    }
    row.previous = tails[lo - 1];
    tails[lo] = row;
  }
  const stable = new Set();
  for (let row = tails.at(-1); row; row = row.previous) stable.add(row.card);
  return stable;
}

function updateCompanyCards(list, rows) {
  // Compare the original markup, not the live DOM (which may already show a fallback logo).
  // The weak keys also release filtered cards and their markup on sign-out.
  const rendered = state.renderedCards ??= new WeakMap();
  const previous = new Map(Array.from(list.children, (card, position) => [card.dataset.companyId, { card, position }]));
  const fresh = [];
  for (const row of rows) {
    const item = previous.get(row.id);
    if (item && rendered.get(item.card)?.html === row.html) {
      row.card = item.card;
      row.position = item.position;
      previous.delete(row.id);
    } else if (!state.archiveSelection && row.cached?.node && !row.cached.node.parentNode
      && rendered.get(row.cached.node)?.html === row.html && !row.cached.node.querySelector("[data-select-company]")) {
      // Reuse cards temporarily removed by filtering, including their decoded icons.
      row.card = row.cached.node;
    } else {
      fresh.push(row);
    }
  }
  if (fresh.length === rows.length) {
    list.innerHTML = rows.map(row => row.html).join("");
    rows.forEach((row, index) => { row.card = list.children[index]; });
  } else {
    for (const { card } of previous.values()) card.remove();
    if (fresh.length) {
      const template = list.ownerDocument.createElement("template");
      template.innerHTML = fresh.map(row => row.html).join("");
      fresh.forEach((row, index) => { row.card = template.content.children[index]; });
    }
    const stable = stableCompanyCards(rows);
    let next = null;
    for (let i = rows.length - 1; i >= 0; i--) {
      const { card } = rows[i];
      if (!stable.has(card)) {
        if (card.parentNode === list && list.moveBefore) list.moveBefore(card, next);
        else list.insertBefore(card, next);
      }
      next = card;
    }
  }
  for (const { card, html, pinPending, cached } of rows) {
    if (cached) cached.node = state.archiveSelection ? null : card;
    const old = rendered.get(card);
    if (Boolean(old?.pinPending) !== pinPending) card.querySelector("[data-pin-company]").disabled = pinPending;
    if (!old || old.pinPending !== pinPending) rendered.set(card, { html, pinPending });
  }
}

function companyIconTooltipMarkup(source) {
  const branches = window.SHUKATSU_GROUPS.branches(state.entries, source);
  if (!branches.length) return "";
  return `<strong>${escapeHtml(source.companyName)}</strong>${branches.map(entry => {
    const label = entry.status === "採用" && ["本選考", "早期選考"].includes(entry.trackType)
      ? "採用（内定）" : entry.status;
    return `<div>${trackTag(entry.trackType)} ${statusTag(entry.status, label)}</div>`;
  }).join("")}`;
}

function positionCompanyIconTooltip(button, tooltip) {
  const rect = button.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const { width, height } = tooltip.getBoundingClientRect();
  const center = rect.left + rect.width / 2;
  const margin = 10, gap = 9;
  const above = rect.top >= height + gap + margin || rect.top > clientHeight - rect.bottom;
  const left = Math.max(margin, Math.min(center - width / 2, clientWidth - width - margin));
  const top = above ? rect.top - height - gap : rect.bottom + gap;
  tooltip.dataset.side = above ? "above" : "below";
  tooltip.style.setProperty("--tip-anchor", `${center - left}px`);
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${Math.max(margin, Math.min(top, clientHeight - height - margin))}px`;
}

function bindCompanyIconTooltip(list, tooltip) {
  // One shared preview, built only after the pointer settles on an icon.
  let current = null, timer = null;
  function hide() {
    if (!current) return;
    window.clearTimeout(timer);
    current.removeAttribute("aria-describedby");
    current = null;
    tooltip.hidden = true;
    tooltip.textContent = "";
  }
  function show() {
    if (!current || !list.contains(current) || arrangeCompanies.busy) return hide();
    const id = current.dataset.detailId || current.closest("[data-company-card]")?.dataset.companyId;
    const source = state.entries.find(entry => entry.id === id && !entry.deletedAt);
    if (!source) return hide();
    tooltip.innerHTML = companyIconTooltipMarkup(source);
    tooltip.hidden = false;
    positionCompanyIconTooltip(current, tooltip);
    current.setAttribute("aria-describedby", tooltip.id);
  }
  function enter(event) {
    if (!list.classList.contains("icon-view") || arrangeCompanies.busy || event.buttons || event.pointerType === "touch") return;
    const button = event.target.closest(".company-group-open[data-detail-id], [data-select-company]");
    const focus = event.type === "focusin";
    if (!button || (focus && !button.matches(":focus-visible")) || (button === current && !focus)) return;
    hide();
    current = button;
    if (focus) show();
    else timer = window.setTimeout(show, 120);
  }
  function leave(event) {
    if (current?.contains(event.target) && !current.contains(event.relatedTarget)) hide();
  }
  list.addEventListener("pointerover", enter);
  list.addEventListener("pointerout", leave);
  list.addEventListener("focusin", enter);
  list.addEventListener("focusout", leave);
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
  window.addEventListener("blur", hide);
  window.addEventListener("resize", hide);
  window.addEventListener("scroll", hide, { passive: true });
  return hide;
}

function companyPinStorageKey(entry) {
  const owner = state.mode === "local" ? "local" : state.session?.user?.id;
  if (!owner || !entry) return null;
  return companyPinStoragePrefix + JSON.stringify([owner, window.SHUKATSU_GROUPS.key(entry) || entry.id]);
}

function isCompanyPinned(entry) {
  const key = companyPinStorageKey(entry);
  if (!key) return false;
  if (state.mode === "cloud") return companyPins.isPinned(window.SHUKATSU_GROUPS.key(entry) || entry.id);
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

async function toggleCompanyPin(id) {
  const entry = state.entries.find(item => item.id === id && !isTrashed(item));
  const key = companyPinStorageKey(entry);
  if (!key) return;
  const scope = captureUserScope();
  let pinned;
  if (state.mode === "cloud") {
    companyPins.setScope(scope.userId, scope.version);
    if (!await companyPins.toggle(window.SHUKATSU_GROUPS.key(entry) || entry.id, state.entries)
      || !isCurrentUserScope(scope)) return;
    pinned = isCompanyPinned(entry);
  } else {
    try {
      pinned = localStorage.getItem(key) !== "1";
      if (pinned) localStorage.setItem(key, "1");
      else localStorage.removeItem(key);
    } catch {
      showToast("固定を保存できませんでした。もう一度お試しください。");
      return;
    }
  }
  // In cloud mode the pin store already notified the list when the write finished.
  if (state.mode === "local") renderCompanyList();
  [...els.companyList.querySelectorAll("[data-pin-company]")].find(button => button.dataset.pinCompany === id)?.focus({ preventScroll: true });
  showToast(pinned ? "先頭に固定しました。" : "固定を解除しました。");
}

async function refreshCompanyPins() {
  if (state.mode !== "cloud" || !state.session) return false;
  const scope = captureUserScope();
  companyPins.setScope(scope.userId, scope.version);
  return companyPins.refresh(state.entries);
}

async function readCloudCompanyPins(owner) {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseClient.from("company_pins")
      .select("company_key,pinned").eq("user_id", owner).order("company_key")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

async function seedCloudCompanyPins(rows) {
  const { error } = await supabaseClient.from("company_pins")
    .upsert(rows, { onConflict: "user_id,company_key", ignoreDuplicates: true });
  if (error) throw error;
}

async function writeCloudCompanyPin(row) {
  const { data, error } = await supabaseClient.from("company_pins")
    .upsert(row, { onConflict: "user_id,company_key" }).select("company_key,pinned").single();
  if (error) throw error;
  return data;
}

function handleMypageVisit(event) {
  const button = event.type === "auxclick" ? 1 : 0;
  if (event.defaultPrevented || event.button !== button) return;
  const link = event.target.closest("[data-visit-mypage]");
  if (link) recordCompanyUsage(link.dataset.visitMypage, "visit");
}

async function copyCompanyMypageId(id, button) {
  const entry = state.entries.find(item => item.id === id && !isTrashed(item));
  if (!entry?.mypageId?.trim()) return;
  const scope = captureUserScope();
  const copied = await copyTextToClipboard(entry.mypageId);
  if (!isCurrentUserScope(scope)) return;
  if (copied) recordCompanyUsage(id, "copy");
  if (button?.classList.contains("detail-copy-id")) {
    button.textContent = copied ? "コピー済み" : "再試行";
    window.setTimeout(() => { button.textContent = "コピー"; }, 1800);
  } else {
    showToast(copied ? "マイページIDをコピーしました。" : "コピーできませんでした。企業詳細からIDを選択してコピーしてください。");
  }
}

function companyMypageLinks(branches) {
  const destinations = new Map();
  const credentials = new Map();
  for (const entry of branches) {
    const url = normalizeExternalUrl(entry.mypageUrl);
    if (url) {
      if (!destinations.has(url)) destinations.set(url, { id: entry.id, companyName: entry.companyName, tracks: [] });
      const tracks = destinations.get(url).tracks;
      if (!tracks.includes(entry.trackType)) tracks.push(entry.trackType);
    }
    if (entry.mypageId?.trim()) {
      if (!credentials.has(entry.mypageId)) credentials.set(entry.mypageId, { id: entry.id, companyName: entry.companyName, tracks: [] });
      const tracks = credentials.get(entry.mypageId).tracks;
      if (!tracks.includes(entry.trackType)) tracks.push(entry.trackType);
    }
  }
  if (!destinations.size && !credentials.size) return "";
  const shortTracks = new Map([["夏インターン", "夏"], ["秋インターン", "秋"], ["冬インターン", "冬"], ["早期選考", "早期"], ["本選考", "本選考"]]);
  const shorten = tracks => tracks.map(track => shortTracks.get(track) || track).join("・");
  const links = [...destinations].map(([url, destination]) => {
    const label = destinations.size === 1 ? "マイページ" : shorten(destination.tracks);
    const description = `${destination.companyName}・${destination.tracks.join("・")}のマイページを開く（新しいタブ）`;
    return `<a class="company-mypage-shortcut" data-visit-mypage="${escapeAttribute(destination.id)}" href="${escapeAttribute(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeAttribute(description)}" title="${escapeAttribute(description)}">${escapeHtml(label)}<span aria-hidden="true">↗</span></a>`;
  }).join("");
  const copies = [...credentials.values()].map(credential => {
    const label = credentials.size === 1 ? "ID" : shorten(credential.tracks) + "ID";
    const description = `${credential.companyName}・${credential.tracks.join("・")}のマイページIDをコピー`;
    return `<button class="company-copy-id" data-copy-mypage-id="${escapeAttribute(credential.id)}" type="button" aria-label="${escapeAttribute(description)}" title="${escapeAttribute(description)}">${escapeHtml(label)}</button>`;
  }).join("");
  return `<div class="company-mypage-links">${destinations.size > 1 ? '<span class="company-mypage-caption">マイページ</span>' : ""}${links}${copies}</div>`;
}

function companyStatusPicker(entry) {
  const pending = state.pendingStatusChanges.has(entry.id);
  return `<label class="company-status-control" aria-busy="${pending}">
    <span aria-hidden="true">${statusTag(entry.status)}</span>
    <select data-company-status="${escapeAttribute(entry.id)}" aria-label="${escapeAttribute(entry.companyName)}・${escapeAttribute(entry.trackType)}の進捗" title="進捗を変更" ${pending ? "disabled" : ""}>
      ${simpleStatuses.map((status) => {
        const selected = status === simpleStatus(entry.status);
        let label = status;
        if (status === "採用" && ["本選考", "早期選考"].includes(entry.trackType)) label = "採用（内定）";
        return `<option value="${escapeAttribute(status)}" ${selected ? "selected" : ""}>${escapeHtml(label)}</option>`;
      }).join("")}
    </select>
  </label>`;
}

async function handleCompanyStatusChange(control) {
  const id = control.dataset.companyStatus;
  const status = control.value;
  const entry = state.entries.find((item) => item.id === id && !isTrashed(item));
  if (!entry || state.pendingStatusChanges.has(id)) return;
  if (!simpleStatuses.includes(status) || status === simpleStatus(entry.status)) {
    control.value = simpleStatus(entry.status);
    return;
  }

  const scope = captureUserScope();
  const pending = state.pendingStatusChanges;
  const wasFocused = document.activeElement === control;
  pending.add(id);
  control.disabled = true;
  control.closest(".company-status-control")?.setAttribute("aria-busy", "true");
  try {
    let saved;
    if (state.mode === "cloud") {
      if (!scope.userId || !entry.updatedAt) {
        showToast("同期更新してから、もう一度変更してください。");
        return;
      }
      const { data, error } = await supabaseClient.from("entries")
        .update({ status }).eq("id", id).eq("user_id", scope.userId)
        .eq("updated_at", entry.updatedAt).select("*");
      if (!isCurrentUserScope(scope)) return;
      if (error) throw error;
      if (data?.length !== 1) {
        const latest = await fetchCloudEntry(id, scope);
        if (!isCurrentUserScope(scope)) return;
        if (latest) state.entries = state.entries.map((item) => item === entry ? latest : item);
        showToast("別の更新があったため保存していません。最新の進捗を確認して、もう一度選んでください。");
        return;
      }
      saved = fromDbEntry(data[0]);
    } else {
      saved = { ...entry, status, updatedAt: new Date().toISOString() };
      const next = state.entries.map((item) => item === entry ? saved : item);
      if (!saveLocalEntries(next)) return;
    }
    // Do not replace an edit or refresh that completed while this request was in flight.
    state.entries = state.entries.map((item) => item === entry ? saved : item);
    if (state.entries.includes(saved)) {
      recordCompanyQuick(id);
      offerOperationUndo(`${entry.companyName}（${entry.trackType}）を「${status}」に変更しました。`, scope,
        () => undoStatusOperation(entry, saved, scope));
    }
  } catch {
    if (isCurrentUserScope(scope)) showToast("進捗を保存できませんでした。接続を確認して、もう一度お試しください。");
  } finally {
    pending.delete(id);
    if (isCurrentUserScope(scope)) {
      const restoreFocus = document.activeElement === control || (wasFocused && document.activeElement === document.body);
      // The select was changed in place. Discard it even if saving failed and the model stayed the same.
      state.renderedCards?.delete(control.closest("[data-company-card]"));
      render();
      if (restoreFocus) Array.from(els.companyList.querySelectorAll("[data-company-status]"))
        .find((item) => item.dataset.companyStatus === id)?.focus({ preventScroll: true });
    }
  }
}

function renderDetailBranches(entry) {
  updateArchiveAction();
  const model = window.SHUKATSU_GROUPS;
  els.detailBranchNavigation.innerHTML = model.branches(state.entries, entry).map((branch) =>
    `<button class="secondary-button small-button" data-switch-branch="${escapeAttribute(branch.id)}" aria-pressed="${branch.id === entry.id}" type="button">${escapeHtml(branch.trackType === "インターン" ? "未分類インターン" : branch.trackType)}</button>`
  ).join("") + `<button class="secondary-button small-button" data-add-company-track="${escapeAttribute(entry.id)}" type="button" ${(model.availableTracks(state.entries, entry).length || model.restorableBranches(state.entries, entry).length) ? "" : "disabled"}>＋選考を追加</button>`;
  updateSelectionDeleteControls();
}

async function prepareBranchNavigation() {
  if (state.detailSavePending) return false;
  if (!els.companyDetailDialog.open) return true;
  const scope = captureUserScope();
  const base = state.detailBaseEntry;
  const esItems = collectDetailEsItems();
  const changed = base && (JSON.stringify(esItems) !== JSON.stringify(base.esItems)
    || els.detailMemoInput.value.trim() !== base.memo
    || (els.detailInterviewNotesInput?.value ?? "").trim() !== (base.interviewNotes ?? ""));
  if (changed) return Boolean(await handleDetailSubmit({ preventDefault() {} })) && isCurrentUserScope(scope);
  closeCompanyDetail();
  return isCurrentUserScope(scope);
}

async function switchCompanyBranch(id) {
  if (id === state.detailEditingId) return;
  if (!await prepareBranchNavigation()) return;
  if (state.entries.some((entry) => entry.id === id && !isTrashed(entry))) openCompanyDetail(id);
}

async function openBranchChooser(id) {
  if (!await prepareBranchNavigation()) return;
  const entry = state.entries.find((item) => item.id === id && !isTrashed(item));
  if (!entry) return;
  const available = window.SHUKATSU_GROUPS.availableTracks(state.entries, entry);
  els.addBranchTitle.textContent = `${entry.companyName}に選考を追加`;
  const restorable = window.SHUKATSU_GROUPS.restorableBranches(state.entries, entry);
  els.addBranchChoices.innerHTML = window.SHUKATSU_GROUPS.tracks.map(track => {
    const trashed = restorable.find(item => item.trackType === track);
    if (trashed) return `<button class="secondary-button" data-restore-company-branch="${escapeAttribute(trashed.id)}" type="button">${escapeHtml(track)}を復元</button>`;
    return `<button class="secondary-button" data-new-company-track="${escapeAttribute(track)}" data-source-id="${escapeAttribute(id)}" type="button" ${available.includes(track) ? "" : "disabled"}>${escapeHtml(track)}${available.includes(track) ? "" : "（登録済み）"}</button>`;
  }).join("");
  els.addBranchDialog.showModal();
}

function createCompanyBranch(id, track) {
  const source = state.entries.find((entry) => entry.id === id && !isTrashed(entry));
  if (!source || !window.SHUKATSU_GROUPS.availableTracks(state.entries, source).includes(track)) return;
  const draft = window.SHUKATSU_GROUPS.branchDraft(source, track, createId(), new Date().toISOString());
  els.addBranchDialog.close();
  openEntryDialog(null, { draft, isBranch: true });
}

function renderSummerMigration() {
  const count = activeEntries().filter((entry) => entry.trackType === "インターン").length;
  const job = state.summerMigration;
  els.legacySummerControls.hidden = (!count && !job) || (state.mode === "cloud" && !state.session);
  els.moveLegacySummerButton.hidden = !count && !job?.running;
  els.moveLegacySummerButton.disabled = Boolean(job?.running || state.loading || !count);
  els.moveLegacySummerButton.textContent = job?.running ? "夏インターンへ移動中…" : `未分類${count}件を夏インターンへまとめる`;
  els.legacySummerStatus.textContent = job
    ? `${job.running ? "移動中" : "移動結果"}：${job.saved}件を夏インターンに変更。${job.skipped}件は変更済み・重複のためスキップ。${job.error || ""}`
    : "ES・メモ・進捗をそのまま残し、企業内の夏インターンへ一括で移します。";
}

async function handleSummerMigration() {
  if (state.summerMigration?.running || state.loading || (state.mode === "cloud" && !state.session)) return;
  const scope = captureUserScope();
  const job = { running: true, saved: 0, skipped: 0, error: "" };
  state.summerMigration = job;
  const ids = activeEntries().filter((entry) => entry.trackType === "インターン").map((entry) => entry.id);
  renderSummerMigration();
  try {
    for (const id of ids) {
      if (!isCurrentUserScope(scope)) return;
      const entry = state.entries.find((item) => item.id === id);
      if (!window.SHUKATSU_GROUPS.canMoveToSummer(state.entries, entry)) { job.skipped++; continue; }
      let saved = { ...entry, trackType: "夏インターン", updatedAt: new Date().toISOString() };
      if (state.mode === "cloud") {
        if (!entry.updatedAt) { job.skipped++; continue; }
        const { data, error } = await supabaseClient.from("entries").update({ track_type: "夏インターン" })
          .eq("id", id).eq("user_id", scope.userId).eq("track_type", "インターン").eq("updated_at", entry.updatedAt).select("*");
        if (!isCurrentUserScope(scope)) return;
        if (error?.code === "23505") { job.skipped++; continue; }
        if (error) throw new Error("保存できなかったため停止しました。同期更新して再実行できます。");
        if (data?.length !== 1) { job.skipped++; continue; }
        saved = fromDbEntry(data[0]);
      }
      const next = state.entries.map((item) => item === entry ? saved : item);
      if (state.mode === "local" && !saveLocalEntries(next)) throw new Error("端末に保存できなかったため停止しました。");
      state.entries = next;
      job.saved++;
      renderCompanyList();
    }
  } catch (error) {
    job.error = error.message;
  } finally {
    job.running = false;
    if (state.summerMigration === job && isCurrentUserScope(scope)) render();
  }
}

function setCompanyViewMode(viewMode) {
  const nextMode = companyViewModes.includes(viewMode) ? viewMode : "normal";
  if (nextMode === state.companyViewMode) return;
  const rebuild = nextMode === "icon" || state.companyViewMode === "icon";
  arrangeCompanies.end();
  state.companyViewMode = nextMode;
  localStorage.setItem(companyViewModeStorageKey, state.companyViewMode);
  updateCompanyViewButtons();
  if (rebuild) renderCompanyList();
  else updateCompanyViewClasses(state.filter === trashFilterValue);
}

function updateCompanyViewClasses(isTrashView) {
  for (const [mode, className] of [["medium", "medium-view"], ["compact", "compact-view"],
    ["ultra-compact", "ultra-compact-view"], ["icon", "icon-view"]]) {
    els.companyList.classList.toggle(className, !isTrashView && state.companyViewMode === mode);
  }
}

function updateCompanyViewButtons() {
  els.viewModeButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.viewMode === state.companyViewMode);
    button.setAttribute("aria-pressed", String(button.dataset.viewMode === state.companyViewMode));
  });
}

function renderTemplateList() {
  if (state.templates.length === 0) {
    els.templateList.innerHTML = emptyState("まだ型がありません。ガクチカ、自己PR、志望動機などを保存しておくと使い回せます。");
    return;
  }

  els.templateList.innerHTML = [...state.templates].sort(sortTemplates)
    .map((template) => {
      return `
        <article class="template-card" data-template-card data-template-id="${escapeAttribute(template.id)}">
          <div class="template-card-heading">
            <button class="template-title-button" data-template-toggle type="button" aria-expanded="false">
              <span class="tag">${escapeHtml(template.kind)}</span>
              <strong>${escapeHtml(template.title)}</strong>
              <span class="template-title-meta">${formatCharCount(template.body)}</span>
            </button>
            <div class="template-card-actions">
              <button class="reorder-button" data-template-reorder-handle type="button">並べ替え</button>
              <button class="detail-button" data-template-copy-id="${escapeAttribute(template.id)}" type="button">コピー</button>
              <button class="edit-button" data-template-edit-id="${escapeAttribute(template.id)}" type="button">編集</button>
              <button class="delete-button" data-template-delete-id="${escapeAttribute(template.id)}" type="button">削除</button>
            </div>
          </div>
          <div class="template-card-body" data-template-body hidden>
            <p>${escapeHtml(template.body)}</p>
          </div>
        </article>
      `;
    })
    .join("");
}

function toggleTemplateCard(card) {
  if (!card) return;
  const body = card.querySelector("[data-template-body]");
  const toggle = card.querySelector("[data-template-toggle]");
  if (!body || !toggle) return;
  const expanded = body.hidden;
  body.hidden = !expanded;
  toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
  card.classList.toggle("is-open", expanded);
}

function templateOptionsMarkup() {
  const templates = [...state.templates].sort(sortTemplates);
  if (templates.length === 0) return '<option value="">先に下の「ES・ガクチカの型」で保存</option>';
  return [
    '<option value="">型を選択</option>',
    ...templates.map((template) =>
      `<option value="${escapeAttribute(template.id)}">${escapeHtml(template.kind)}：${escapeHtml(template.title)}</option>`
    )
  ].join("");
}

function renderTemplateOptions() {
  const selected = els.detailTemplateSelect.value;
  els.detailTemplateSelect.innerHTML = templateOptionsMarkup();
  if (state.templates.some((template) => template.id === selected)) {
    els.detailTemplateSelect.value = selected;
  }
}

function refreshLocalDate(now = new Date()) {
  const today = toDateInputValue(now);
  if (today === state.todayKey) return;
  const previousMonth = state.todayKey.slice(0, 7);
  const displayed = toDateInputValue(new Date(state.calendarYear, state.calendarMonth, 1));
  if (displayed.startsWith(previousMonth) && (!state.selectedDay || state.selectedDay === state.todayKey)) {
    state.calendarYear = now.getFullYear();
    state.calendarMonth = now.getMonth();
    state.selectedDay = "";
  }
  state.todayKey = today;
  state.actionScope = "";
  state.agendaExpanded = false;
  const schedule = scheduleItems(state.entries);
  renderDailyQuote();
  renderAgenda(schedule);
  renderMascotAgenda(schedule);
  renderCalendar(schedule);
  renderCompanyList();
}

function entryEvents(entry) {
  const rows = entry.additionalEvents || [];
  return entry.eventDate
    ? [{ date: entry.eventDate, time: entry.eventTime || "", type: entry.eventType || "" }, ...rows]
    : rows;
}

// A selection can have a deadline and several appointments on the same day.
function scheduleItems(entries) {
  const items = [];
  for (const entry of entries) {
    if (isTrashed(entry) || state.archive?.ids.has(entry.id)) continue;
    const events = entryEvents(entry);
    if (entry.deadline && !events.some(row => row.type === "ES締切" && row.date === entry.deadline)) {
      items.push({ entry, date: entry.deadline, kind: "deadline", label: "締切" });
    }
    for (const { date, time, type } of events) {
      items.push({ entry, date, time, kind: type === "ES締切" ? "deadline" : "event", label: type || "予定" });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date)
    || (a.time || "").localeCompare(b.time || "")
    || a.kind.localeCompare(b.kind)
    || priorityScore(a.entry.priority) - priorityScore(b.entry.priority)
    || compareCompanyNames(a.entry, b.entry));
}

function agendaGroups(items, today) {
  const lastDay = new Date(`${today}T00:00:00`);
  lastDay.setDate(lastDay.getDate() + 7);
  const end = toDateInputValue(lastDay);
  const groups = { today: [], week: [], overdue: [] };
  for (const item of items) {
    if (!isActive(item.entry)) continue;
    if (item.date === today) groups.today.push(item);
    if (item.date >= today && item.date <= end) groups.week.push(item);
    if (item.kind === "deadline" && item.date < today) groups.overdue.push(item);
  }
  groups.overdue.sort((a, b) => b.date.localeCompare(a.date));
  return groups;
}

function scheduleItemMarkup({ entry, date, time, label, kind }, inCalendar = false) {
  const track = entry.trackType === "インターン" ? "未分類インターン" : entry.trackType;
  const meta = inCalendar && isFinished(entry) ? `${track} ・ ${simpleStatus(entry.status)}` : track;
  const dateText = date === state.todayKey ? "今日" : formatDate(date);
  return `<button class="schedule-item" type="button" data-detail-id="${escapeAttribute(entry.id)}">
    <span class="schedule-date ${kind}"><time datetime="${date}">${dateText}</time><span>${escapeHtml(label)}</span></span>
    <span class="schedule-company"><strong>${time ? `<time class="schedule-clock" datetime="${date}T${time}">${time}</time>` : ""}${escapeHtml(entry.companyName)}</strong><span>${escapeHtml(meta)}</span></span>
    <span aria-hidden="true">›</span>
  </button>`;
}

function renderAgenda(schedule = scheduleItems(state.entries)) {
  const groups = agendaGroups(schedule, state.todayKey);
  const scope = state.actionScope || (groups.today.length ? "today" : "week");
  const items = groups[scope];
  els.agendaDate.textContent = new Date(`${state.todayKey}T00:00:00`).toLocaleDateString("ja-JP", {
    month: "long", day: "numeric", weekday: "short"
  });
  els.agendaButtons.forEach(button => {
    const key = button.dataset.agenda;
    button.querySelector("strong").textContent = groups[key].length;
    button.setAttribute("aria-pressed", String(key === scope));
    button.classList.toggle("attention", key === "overdue" && groups[key].length > 0);
  });
  const preview = 3;
  if (items.length <= preview) state.agendaExpanded = false;
  const visible = state.agendaExpanded ? items : items.slice(0, preview);
  const empty = {
    today: "今日の締切・予定はありません。",
    week: "7日以内の締切・予定はありません。",
    overdue: "期限を過ぎた締切はありません。"
  };
  const hint = scope === "overdue" && items.length ? '<p class="agenda-note">提出済みの場合は、基本情報から締切を更新できます。</p>' : "";
  els.agendaList.innerHTML = items.length
    ? hint + visible.map(item => scheduleItemMarkup(item)).join("")
    : `<p class="agenda-note">${state.loading ? "読み込み中…" : empty[scope]}</p>`;
  els.agendaMore.hidden = items.length <= preview;
  els.agendaMore.setAttribute("aria-expanded", String(state.agendaExpanded));
  els.agendaMore.textContent = els.agendaMore.hidden ? "" : state.agendaExpanded ? "折りたたむ" : `残り${items.length - preview}件を表示`;
}

function handleCalendarKeydown(event) {
  const date = event.target.dataset.calendarDay;
  if (!date || event.altKey || event.metaKey || event.ctrlKey) return;
  const target = new Date(`${date}T00:00:00`);
  const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -target.getDay(), End: 6 - target.getDay() };
  if (!Object.hasOwn(offsets, event.key)) return;
  event.preventDefault();
  target.setDate(target.getDate() + offsets[event.key]);
  if (target.getFullYear() < 1 || target.getFullYear() > 9999) return;
  const next = String(target.getFullYear()).padStart(4, "0") + "-"
    + String(target.getMonth() + 1).padStart(2, "0") + "-" + String(target.getDate()).padStart(2, "0");
  if (state.calendarMonth !== target.getMonth()) {
    state.calendarMonth = target.getMonth();
    state.calendarYear = target.getFullYear();
    state.selectedDay = "";
    renderCalendar();
  }
  const button = els.calendarGrid.querySelector(`[data-calendar-day="${next}"]`);
  els.calendarGrid.querySelector('[tabindex="0"]').tabIndex = -1;
  button.tabIndex = 0;
  button.focus();
}

function renderCalendar(schedule = scheduleItems(state.entries)) {
  const { calendarYear: year, calendarMonth: month, todayKey } = state;
  const firstDay = calendarDate(year, month, 1).getDay();
  const daysInMonth = calendarDate(year, month + 1, 0).getDate();
  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const byDate = new Map();
  for (const item of schedule) {
    if (!byDate.has(item.date)) byDate.set(item.date, []);
    byDate.get(item.date).push(item);
  }
  els.calendarMonthLabel.textContent = `${String(year).padStart(4, "0")}年${month + 1}月`;
  const cells = weekdays.map(day => `<div class="calendar-weekday">${day}</div>`);
  for (let blank = 0; blank < firstDay; blank++) cells.push('<div class="calendar-cell"></div>');
  for (let day = 1; day <= daysInMonth; day++) {
    const dateKey = String(year).padStart(4, "0") + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    const items = byDate.get(dateKey) || [];
    const deadlines = items.filter(item => item.kind === "deadline").length;
    const events = items.length - deadlines;
    const label = `${month + 1}月${day}日　締切${deadlines}件　予定${events}件`;
    const badges = (deadlines ? `<span class="deadline">${deadlines}</span>` : "")
      + (events ? `<span class="event">${events}</span>` : "");
    cells.push(`<button type="button" class="calendar-cell${dateKey === todayKey ? " today" : ""}"
      data-calendar-day="${dateKey}" aria-label="${label}" aria-controls="calendarDayList"
      ${dateKey === todayKey ? 'aria-current="date"' : ""}>
      <span class="calendar-date">${day}</span><span class="calendar-counts">${badges}</span>
    </button>`);
  }
  els.calendarGrid.innerHTML = cells.join("");
  renderCalendarDay(byDate.get(state.selectedDay) || []);
}

function renderCalendarDay(items, focusDate = state.selectedDay) {
  const date = state.selectedDay;
  labRoom?.setDay(date);
  const buttons = els.calendarGrid.querySelectorAll("[data-calendar-day]");
  const focusKey = focusDate || (state.todayKey.slice(0, 7) === buttons[0].dataset.calendarDay.slice(0, 7)
    ? state.todayKey : buttons[0].dataset.calendarDay);
  buttons.forEach(button => {
    button.setAttribute("aria-pressed", String(date === button.dataset.calendarDay));
    button.tabIndex = button.dataset.calendarDay === focusKey ? 0 : -1;
  });
  els.calendarDayList.hidden = !date;
  if (!date) {
    els.calendarDayList.textContent = "";
    return;
  }
  const rows = items || scheduleItems(state.entries).filter(item => item.date === date);
  const label = new Date(`${date}T00:00:00`).toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" });
  els.calendarDayList.innerHTML = `<h3>${label}の予定　${rows.length}件</h3>`
    + (rows.length ? rows.map(item => scheduleItemMarkup(item, true)).join("") : '<p class="agenda-note">この日の締切・予定はありません。</p>');
}

// Date's multi-argument constructor treats years 0–99 as 1900–1999.
function calendarDate(year, month, day) {
  const date = new Date(2000, 0, 1);
  date.setFullYear(year, month, day);
  return date;
}

function bindCalendarMonthPicker() {
  const toggle = document.querySelector("#calendarMonthToggle");
  const form = document.querySelector("#calendarMonthPicker");
  const year = document.querySelector("#calendarYearInput");
  const month = document.querySelector("#calendarMonthInput");
  const close = document.querySelector("#calendarMonthPickerClose");
  if (!toggle || !form || !year || !month || !close) return;
  function setOpen(open, returnFocus = false) {
    form.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      year.value = String(state.calendarYear).padStart(4, "0");
      year.setCustomValidity("");
      month.value = String(state.calendarMonth + 1);
      year.focus();
      year.select();
    } else if (returnFocus) toggle.focus();
  }
  toggle.addEventListener("click", () => setOpen(form.hidden));
  close.addEventListener("click", () => setOpen(false, true));
  form.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); setOpen(false, true); }
  });
  year.addEventListener("input", () => year.setCustomValidity(""));
  form.addEventListener("submit", event => {
    event.preventDefault();
    const raw = year.value.trim(), targetYear = Number(raw), targetMonth = Number(month.value);
    if (!/^\d{4}$/u.test(raw) || targetYear < 1 || !Number.isInteger(targetMonth) || targetMonth < 1 || targetMonth > 12) {
      year.setCustomValidity("西暦を0001〜9999の4桁で入力してください。");
      year.reportValidity();
      return;
    }
    state.calendarYear = targetYear;
    state.calendarMonth = targetMonth - 1;
    state.selectedDay = "";
    renderCalendar();
    setOpen(false, true);
  });
}

function moveCalendarMonth(delta) {
  const nextMonth = calendarDate(state.calendarYear, state.calendarMonth + delta, 1);
  if (nextMonth.getFullYear() < 1 || nextMonth.getFullYear() > 9999) return;
  state.calendarYear = nextMonth.getFullYear();
  state.calendarMonth = nextMonth.getMonth();
  state.selectedDay = "";
  renderCalendar();
}

function resetCalendarMonth() {
  const today = new Date();
  state.calendarYear = today.getFullYear();
  state.calendarMonth = today.getMonth();
  state.selectedDay = toDateInputValue(today);
  renderCalendar();
}

function openEntryDialog(entry = null, options = {}) {
  const draft = options.draft ? normalizeEntry(options.draft) : null;
  const conflictDetails = mergeImportConflictDetails(options.conflictDetails);
  state.editingId = entry?.id || null;
  state.editingBaseEntry = entry ? normalizeEntry(entry) : null;
  state.entryDraft = draft;
  state.entryImportConflictDetails = conflictDetails;
  state.entryImportReviewKey = String(options.importReviewKey || "");
  state.entryImportValueApplied = false;
  state.entryDraftKind = options.isAiMerge
    ? "ai-merge"
    : options.isAiConflict
      ? "ai-conflict"
    : options.isHandoff
      ? "handoff"
      : options.isAiDraft
        ? "ai"
        : draft
          ? "draft"
          : null;
  els.entryFormTitle.textContent = options.isAiMerge
    ? "新情報を既存カードに追加"
    : options.isAiConflict
      ? "取込内容との違いを確認"
    : entry
      ? "企業・選考を編集"
    : options.isHandoff
      ? "次の選考へ引き継ぐ"
      : options.isAiDraft
        ? "取込カード案を確認"
      : "企業・選考を追加";
  els.deleteEntryButton.hidden = !entry || options.isAiMerge || options.isAiConflict;
  fillEntryForm(options.isAiMerge ? draft : entry || draft);
  els.entryForm.elements.companyName.readOnly = Boolean(options.isBranch);
  state.entryFormSnapshot = entryFormSnapshot();
  if (options.isBranch) {
    state.entryDraftKind = "branch";
    els.entryFormTitle.textContent = `${draft.companyName} / ${draft.trackType}を追加`;
  }
  const conflictMarkup = importConflictDetailsMarkup(conflictDetails, { embedded: true });
  els.entryImportConflictNotice.innerHTML = conflictMarkup;
  els.entryImportConflictNotice.hidden = !conflictMarkup;
  updateTrackTypeHint();
  updateEntrySaveButton();
  updateSelectionDeleteControls();

  if (!state.entryDraftKind) {
    globalThis.window?.SHUKATSU_ES_DRAFTS?.entry.start({
      owner: companyOrderOwner(), target: entry ? "entry:" + entry.id : "entry:new",
      sync: state.personalSync?.forDraft(),
      revision: entry?.updatedAt || "", form: els.entryForm,
      capture: captureEntryDraft, restore: restoreEntryDraft
    });
  }

  if (typeof els.entryDialog.showModal === "function") {
    els.entryDialog.showModal();
  } else {
    els.entryDialog.setAttribute("open", "");
  }
}

function readAdditionalEvents(data) {
  const types = data.getAll("additionalType"), times = data.getAll("additionalTime");
  return data.getAll("additionalDate").map((date, i) => ({ date, time: times[i], type: types[i] }));
}

function addEventRow(value = {}) {
  const row = document.querySelector("#entrySchedule .event-row").cloneNode(true);
  for (const [key, control] of [["date", "Date"], ["time", "Time"], ["type", "Type"]]) {
    const input = row.querySelector(`[name="event${control}"]`);
    input.removeAttribute("id");
    input.name = "additional" + control;
    input.value = typeof value[key] === "string" ? value[key] : "";
    input.required = key === "date";
  }
  const remove = row.querySelector("button");
  remove.title = "この予定を削除";
  remove.setAttribute("aria-label", "この予定を削除");
  document.querySelector("#additionalEvents").append(row);
  return row;
}

function fillAdditionalEvents(rows) {
  document.querySelector("#additionalEvents").replaceChildren();
  if (Array.isArray(rows)) rows.forEach(row => addEventRow(row || {}));
}

function bindEntrySchedule() {
  const schedule = document.querySelector("#entrySchedule");
  const add = document.querySelector("#addEventRow");
  add.addEventListener("click", () => {
    addEventRow().querySelector("input").focus();
  });
  schedule.addEventListener("click", event => {
    const button = event.target.closest(".event-remove");
    if (!button) return;
    const row = button.closest(".event-row");
    if (row.parentElement === schedule) {
      for (const field of row.querySelectorAll("input,select")) field.value = "";
    } else {
      row.remove();
      add.focus({ preventScroll: true });
    }
    schedule.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function captureEntryDraft() {
  const fields = ["esContent", "interviewNotes", "memo"];
  if (!state.editingId) fields.push("companyName", "trackType", "status", "deadline", "eventDate", "eventTime", "eventType", "priority");
  const values = Object.fromEntries(fields.map(name => {
    const field = els.entryForm.elements.namedItem(name);
    return [name, field && !field.readOnly ? field.value : null];
  }));
  if (!state.editingId) values.additionalEvents = readAdditionalEvents(new FormData(els.entryForm));
  return values;
}

function restoreEntryDraft(data) {
  const allowed = ["esContent", "interviewNotes", "memo"];
  if (!state.editingId) {
    allowed.push("companyName", "trackType", "status", "deadline", "eventDate", "eventTime", "eventType", "priority");
    fillAdditionalEvents(data.additionalEvents);
  }
  for (const name of allowed) {
    const field = els.entryForm.elements.namedItem(name);
    if (field && !field.readOnly && typeof data[name] === "string") field.value = data[name];
  }
  document.querySelector("#entryInterviewField").open = Boolean(data.interviewNotes);
  updateTrackTypeHint();
}

function fillEntryForm(entry) {
  state.iconPicker?.reset();
  const values = normalizeEntry(entry || {});
  setFormValue("companyName", entry ? values.companyName : "");
  setFormValue("mypageId", entry ? values.mypageId : "");
  setFormValue("officialUrl", entry ? values.officialUrl : "");
  setFormValue("logoUrl", entry ? values.logoUrl : "");
  setFormValue("mypageUrl", entry ? values.mypageUrl : "");
  setFormValue("trackType", values.trackType);
  setFormValue("status", simpleStatus(values.status));
  els.entryForm.dataset.initialStatus = simpleStatus(values.status);
  setFormValue("deadline", entry ? values.deadline : "");
  setFormValue("eventDate", values.eventDate);
  setFormValue("eventTime", values.eventTime || "");
  fillAdditionalEvents(values.additionalEvents);
  setFormValue("eventType", values.eventType);
  els.entryForm.querySelector(".entry-icons").open = Boolean(values.officialUrl || values.logoUrl);
  setFormValue("priority", values.priority === "未定" ? "" : values.priority);
  setFormValue("esContent", entry ? entryEsText(values) : "");
  const structured = hasStructuredEs(values.esItems);
  els.entryForm.elements.esContent.readOnly = structured;
  document.querySelector("#entryEsLabel").textContent = structured
    ? "ESプレビュー（設問・回答の編集は企業詳細の「具体的なES」から）"
    : "ES簡易メモ";
  setFormValue("interviewNotes", values.interviewNotes);
  document.querySelector("#entryInterviewField").open = Boolean(values.interviewNotes?.trim() || state.entryDraftKind?.startsWith("ai"));
  setFormValue("memo", entry ? values.memo : "");
  state.iconPicker?.schedule(normalizeExternalImageUrl(values.logoUrl));
}

function setFormValue(name, value) {
  const field = els.entryForm.elements.namedItem(name);
  if (field) field.value = value;
}

function resetEntryForm() {
  globalThis.window?.SHUKATSU_ES_DRAFTS?.entry.stop();
  state.entryFormSnapshot = null;
  state.iconPicker?.reset();
  state.editingId = null;
  state.editingBaseEntry = null;
  state.entryDraft = null;
  state.entryDraftKind = null;
  state.entryImportConflictDetails = [];
  state.entryImportReviewKey = "";
  state.entryImportValueApplied = false;
  els.entryImportConflictNotice.textContent = "";
  els.entryImportConflictNotice.hidden = true;
  els.entryForm.reset();
  els.entryForm.elements.companyName.readOnly = false;
  els.entryFormTitle.textContent = "企業・選考を追加";
  els.deleteEntryButton.hidden = true;
  updateEntrySaveButton();
  updateTrackTypeHint();
}

function entryFormSnapshot() {
  return JSON.stringify([...new FormData(els.entryForm)]);
}

function hasUnsavedEntryForm() {
  return els.entryDialog.open && state.entryFormSnapshot != null && state.entryFormSnapshot !== entryFormSnapshot();
}

function closeEntryFormDialog() {
  if (state.entrySavePending) return;
  if (hasUnsavedEntryForm()) {
    const saved = globalThis.window?.SHUKATSU_ES_DRAFTS?.entry.flush();
    const notice = state.editingId
      ? "下書きに残るのはES・メモだけです。日程やID・URLなどの変更を破棄して閉じますか？"
      : "ID・URLなど、下書き対象外の変更を破棄して閉じますか？";
    if (!window.confirm(saved ? notice
      : "現在の入力は下書きに保存されていません。変更を破棄して閉じますか？")) return;
  }
  const returnToImport = ["ai", "ai-merge", "ai-conflict"].includes(state.entryDraftKind) && state.aiCards.length;
  resetEntryForm();
  if (els.entryDialog.open) els.entryDialog.close();
  if (returnToImport) openAiImportDialog({ focusResults: true });
}

function updateEntrySaveButton() {
  els.saveEntryButton.disabled = state.entrySavePending;
  if (state.entrySavePending) {
    els.saveEntryButton.textContent = "安全に保存中...";
  } else if (state.entryDraftKind === "ai-merge") {
    els.saveEntryButton.textContent = state.entryImportValueApplied
      ? "選んだ内容で新情報を追加"
      : "新情報を追加（現在値は維持）";
  } else if (state.entryDraftKind === "ai-conflict") {
    els.saveEntryButton.textContent = state.entryImportValueApplied
      ? "選んだ内容で更新"
      : "現在値を維持して確認完了";
  } else if (state.editingId) {
    els.saveEntryButton.textContent = "更新";
  } else if (state.entryDraft) {
    els.saveEntryButton.textContent = state.entryDraftKind === "handoff" ? "引き継いで追加" : "確認して保存";
  } else {
    els.saveEntryButton.textContent = "保存";
  }
}

function updateTrackTypeHint() {
  const trackType = els.trackTypeInput.value;
  els.trackTypeHint.textContent = trackTypeHints[trackType] || "予定や接点の種類に合わせて選びます。";
}

function resetCompanyFilters() {
  state.filter = "all";
  state.searchQuery = "";
  state.searchNamesOnly = false;
  state.statusFilter = "all";
  state.deadlineFilter = "all";
  state.priorityFilter = "all";
  els.companySearchInput.value = "";
  els.statusFilterInput.value = "all";
  els.deadlineFilterInput.value = "all";
  els.priorityFilterInput.value = "all";
}

function clearCompanyFilters() {
  resetCompanyFilters();
  renderCompanyList();
}

function loadLocalEntries() {
  const savedEntries = readSavedLocalEntries();
  return savedEntries;
}

function readSavedLocalEntries() {
  return readLocalCollection(
    storageKey,
    storagePendingKey,
    storageBackupKey,
    normalizeEntry,
    "企業データ"
  );
}

function saveLocalEntries(entries) {
  return saveLocalCollection(
    storageKey,
    storagePendingKey,
    storageBackupKey,
    entries,
    normalizeEntry,
    "企業データ"
  );
}

function loadLocalTemplates() {
  return readLocalCollection(
    templateStorageKey,
    templateStoragePendingKey,
    templateStorageBackupKey,
    normalizeTemplate,
    "ESの型"
  );
}

function saveLocalTemplates(templates) {
  return saveLocalCollection(
    templateStorageKey,
    templateStoragePendingKey,
    templateStorageBackupKey,
    templates,
    normalizeTemplate,
    "ESの型"
  );
}

function readLocalCollection(primaryKey, pendingKey, backupKey, normalize, label) {
  const candidates = [primaryKey, pendingKey, backupKey];

  for (const key of candidates) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;

    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;

      if (key !== primaryKey) {
        try {
          localStorage.setItem(primaryKey, raw);
          localStorage.removeItem(pendingKey);
        } catch {
          // The recovered data is still usable in memory even when storage is full.
        }
        window.setTimeout(() => showToast(`${label}を直前の正常な状態から復元しました。`), 0);
      }

      return parsed.map(normalize);
    } catch {
      // Try the pending write, then the last known good copy.
    }
  }

  return [];
}

function saveLocalCollection(primaryKey, pendingKey, backupKey, items, normalize, label) {
  const normalized = items.map(normalize);
  const serialized = JSON.stringify(normalized);

  try {
    const verified = JSON.parse(serialized);
    if (!Array.isArray(verified) || verified.length !== normalized.length) {
      throw new Error("保存内容の検証に失敗しました。");
    }

    const previous = localStorage.getItem(primaryKey);
    localStorage.setItem(pendingKey, serialized);
    if (isValidLocalCollection(previous)) localStorage.setItem(backupKey, previous);
    localStorage.setItem(primaryKey, serialized);

    const written = localStorage.getItem(primaryKey);
    if (!isValidLocalCollection(written) || JSON.parse(written).length !== normalized.length) {
      throw new Error("保存後の検証に失敗しました。");
    }

    localStorage.removeItem(pendingKey);
    return true;
  } catch {
    showToast(`${label}を保存できませんでした。直前のデータは保護されています。`);
    return false;
  }
}

function isValidLocalCollection(raw) {
  if (!raw) return false;
  try {
    return Array.isArray(JSON.parse(raw));
  } catch {
    return false;
  }
}

function toDbEntry(entry, options = {}) {
  const values = normalizeEntry(entry);
  const payload = {
    id: values.id,
    user_id: state.session.user.id,
    company_name: values.companyName,
    industry: values.industry,
    mypage_id: values.mypageId,
    official_url: values.officialUrl,
    logo_url: values.logoUrl,
    track_type: values.trackType,
    status: values.status,
    deadline: values.deadline || null,
    event_date: values.eventDate || null,
    event_time: values.eventTime || null,
    additional_events: values.additionalEvents,
    event_type: values.eventType,
    priority: values.priority,
    mypage_url: values.mypageUrl,
    es_content: values.esContent,
    es_items: normalizeEsItems(values.esItems, values.esContent),
    interview_notes: values.interviewNotes,
    memo: values.memo,
    created_at: values.createdAt || new Date().toISOString()
  };

  if (options.includeSortOrder && Number.isFinite(values.sortOrder)) {
    payload.sort_order = values.sortOrder;
  }

  if (state.cloudDeletedAtAvailable) {
    payload.deleted_at = values.deletedAt || null;
  }

  return payload;
}

function fromDbEntry(row) {
  return normalizeEntry({
    id: row.id,
    companyName: row.company_name,
    industry: row.industry || "",
    mypageId: row.mypage_id || "",
    officialUrl: row.official_url || "",
    logoUrl: row.logo_url || "",
    trackType: row.track_type,
    status: row.status,
    deadline: row.deadline || "",
    eventDate: row.event_date || "",
    eventTime: row.event_time || "",
    additionalEvents: row.additional_events || [],
    eventType: row.event_type,
    priority: row.priority,
    mypageUrl: row.mypage_url || "",
    esContent: row.es_content || "",
    esItems: row.es_items || [],
    interviewNotes: row.interview_notes || "",
    memo: row.memo || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
    sortOrder: Number(row.sort_order),
    deletedAt: row.deleted_at || ""
  });
}

function isPlainRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function restoreLocalCollectionSnapshot(primaryKey, pendingKey, backupKey, rawSnapshot) {
  try {
    localStorage.removeItem(primaryKey);
    localStorage.removeItem(pendingKey);
    if (isValidLocalCollection(rawSnapshot)) {
      localStorage.setItem(primaryKey, rawSnapshot);
      localStorage.setItem(backupKey, rawSnapshot);
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeStoredText(value, maxCharacters, options = {}) {
  if (typeof value !== "string") return "";
  let text = value
    .replace(/\r\n?/gu, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, "")
    .replace(/[\u200B-\u200D\u2060\u202A-\u202E\u2066-\u2069]/gu, "")
    .normalize("NFC");
  if (options.singleLine) text = text.replace(/\s*\n\s*/gu, " ");
  return Array.from(text).slice(0, maxCharacters).join("").trim();
}

function normalizeStoredDate(value) {
  const text = normalizeStoredText(value, 10, { singleLine: true });
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/u);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? text
    : "";
}

function normalizeStoredTimestamp(value, fallback = "") {
  const text = normalizeStoredText(value, 64, { singleLine: true });
  return text && Number.isFinite(Date.parse(text)) ? text : fallback;
}

function normalizeEventTime(value) {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::00)?$/u.test(value)) return "";
  return value.slice(0, 5);
}

function normalizeEntry(entry = {}) {
  const source = isPlainRecord(entry) ? entry : {};
  const now = new Date().toISOString();
  const createdAt = normalizeStoredTimestamp(source.createdAt, now);
  const trackType = normalizeStoredText(source.trackType, 40, { singleLine: true });
  const status = normalizeStoredText(source.status, 40, { singleLine: true });
  const priority = normalizeStoredText(source.priority, 10, { singleLine: true });
  const eventType = normalizeStoredText(source.eventType, 40, { singleLine: true });
  const allowedEventTypes = new Set(["", "ES締切", "Webテスト", "面接", "説明会", "面談", "インターン", "その他"]);
  const additionalEvents = [];
  if (Array.isArray(source.additionalEvents)) for (const row of source.additionalEvents) {
    const date = normalizeStoredDate(row?.date);
    if (date) additionalEvents.push({ date, time: normalizeEventTime(row.time), type: allowedEventTypes.has(row.type) ? row.type : "" });
  }
  const date = normalizeStoredDate(source.eventDate);
  const first = date ? { date, time: normalizeEventTime(source.eventTime), type: eventType } : additionalEvents.shift();
  return {
    id: normalizeStoredText(source.id, 120, { singleLine: true }) || createId(),
    companyName: normalizeStoredText(source.companyName, 200, { singleLine: true }),
    industry: normalizeStoredText(source.industry, 200, { singleLine: true }),
    mypageId: normalizeStoredText(source.mypageId, 500, { singleLine: true }),
    officialUrl: normalizeExternalUrl(source.officialUrl),
    // Keep a valid web URL without loading it. Loading has a stricter policy
    // in companyLogoSources, so older/unsupported URLs are not destroyed when
    // an unrelated card is saved.
    logoUrl: normalizeExternalUrl(source.logoUrl),
    trackType: Object.hasOwn(trackTypeHints, trackType) ? trackType : "本選考",
    status: [...activeStatuses, ...finishedStatuses].includes(status) ? status : "気になる",
    deadline: normalizeStoredDate(source.deadline),
    eventDate: first?.date || "",
    eventTime: first?.time || "",
    eventType: allowedEventTypes.has(first?.type ?? eventType) ? first?.type ?? eventType : "",
    additionalEvents,
    priority: ["最優先", "高", "中", "低", "未定"].includes(priority) ? priority : "未定",
    mypageUrl: normalizeExternalUrl(source.mypageUrl),
    esContent: normalizeStoredText(source.esContent, 200_000),
    esItems: normalizeEsItems(source.esItems, source.esContent),
    interviewNotes: normalizeStoredText(source.interviewNotes, 100_000),
    memo: normalizeStoredText(source.memo, 100_000),
    createdAt,
    updatedAt: normalizeStoredTimestamp(source.updatedAt, createdAt),
    sortOrder: typeof source.sortOrder === "number" && Number.isFinite(source.sortOrder) ? source.sortOrder : Number.NaN,
    deletedAt: normalizeStoredTimestamp(source.deletedAt)
  };
}

function createEsItem(question = "", answer = "") {
  const safeQuestion = normalizeStoredText(question, 2_000);
  const safeAnswer = normalizeStoredText(answer, 200_000);
  const variant = createEsVariant("", safeAnswer);
  return {
    id: createId(),
    question: safeQuestion,
    answer: safeAnswer,
    variants: [variant],
    activeVariantId: variant.id
  };
}

function createEsVariant(label = "", answer = "") {
  return {
    id: createId(),
    label: normalizeStoredText(label, 200, { singleLine: true }),
    answer: normalizeStoredText(answer, 200_000)
  };
}

function normalizeEsItems(items, legacyContent = "") {
  const normalized = Array.isArray(items)
    ? items.slice(0, 200)
        .filter(isPlainRecord)
        .map(normalizeEsItem)
        .filter((item) => item.question.trim() || item.variants.some((variant) => variant.label.trim() || variant.answer.trim()))
    : [];

  if (normalized.length > 0) return normalized;

  const legacyAnswer = normalizeStoredText(legacyContent, 200_000);
  return legacyAnswer ? [createEsItem("", legacyAnswer)] : [];
}

function normalizeEsItem(item = {}) {
  const source = isPlainRecord(item) ? item : {};
  const variants = normalizeEsVariants(source.variants, source.answer);
  const requestedActiveId = normalizeStoredText(source.activeVariantId, 120, { singleLine: true });
  const activeVariantId = variants.some((variant) => variant.id === requestedActiveId)
    ? requestedActiveId
    : variants[0]?.id || "";
  const activeVariant = variants.find((variant) => variant.id === activeVariantId) || variants[0];

  return {
    id: normalizeStoredText(source.id, 120, { singleLine: true }) || createId(),
    question: normalizeStoredText(source.question, 2_000),
    answer: activeVariant?.answer || "",
    variants,
    activeVariantId
  };
}

function normalizeEsVariants(variants, legacyAnswer = "") {
  const candidates = Array.isArray(variants)
    ? variants.slice(0, 20)
        .filter(isPlainRecord)
        .map((variant) => ({
          id: normalizeStoredText(variant.id, 120, { singleLine: true }) || createId(),
          label: normalizeStoredText(variant.label, 200, { singleLine: true }),
          answer: normalizeStoredText(variant.answer, 200_000)
        }))
    : [];
  const normalized = candidates.filter((variant) => variant.label.trim() || variant.answer.trim());

  if (normalized.length > 0) return normalized;
  const safeLegacyAnswer = normalizeStoredText(legacyAnswer, 200_000);
  if (candidates.length > 0) {
    return [{ ...candidates[0], label: "", answer: safeLegacyAnswer }];
  }
  return [createEsVariant("", safeLegacyAnswer)];
}

function getActiveEsVariant(item) {
  return item.variants.find((variant) => variant.id === item.activeVariantId) || item.variants[0] || createEsVariant();
}

function esItemTitle(item) {
  const question = String(item.question || "").trim();
  if (question) return question;
  const answer = getActiveEsVariant(item).answer.trim();
  if (answer) return `${answer.slice(0, 32)}${answer.length > 32 ? "..." : ""}`;
  return "未入力のES質問";
}

function esVariantUiTitle(variant, index, total) {
  const label = String(variant.label || "").trim();
  const normalized = label.normalize("NFKC").replace(/\s+/gu, "");
  const countOnly = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:文字|字)(?:版|以内|以下)?$/u.test(normalized);
  if (label && !countOnly) return label;
  return total > 1 ? `回答${index + 1}` : "回答";
}

function esVariantTitle(variant) {
  const label = String(variant.label || "").trim();
  if (label) return label;
  const characters = countCharacters(variant.answer);
  return characters > 0 ? `${characters}字` : "未入力";
}

function normalizeTemplate(template = {}) {
  const source = isPlainRecord(template) ? template : {};
  const now = new Date().toISOString();
  const createdAt = normalizeStoredTimestamp(source.createdAt, now);
  return {
    id: normalizeStoredText(source.id, 120, { singleLine: true }) || createId(),
    kind: normalizeStoredText(source.kind, 120, { singleLine: true }) || "ガクチカ",
    title: normalizeStoredText(source.title, 500, { singleLine: true }),
    body: normalizeStoredText(source.body, 200_000),
    createdAt,
    updatedAt: normalizeStoredTimestamp(source.updatedAt, createdAt),
    sortOrder: typeof source.sortOrder === "number" && Number.isFinite(source.sortOrder) ? source.sortOrder : Number.NaN
  };
}

function toDbTemplate(template, options = {}) {
  const values = normalizeTemplate(template);
  const payload = {
    id: values.id,
    user_id: state.session.user.id,
    kind: values.kind,
    title: values.title,
    body: values.body,
    created_at: values.createdAt || new Date().toISOString(),
    updated_at: values.updatedAt || new Date().toISOString()
  };
  if (options.includeSortOrder && Number.isFinite(values.sortOrder)) {
    payload.sort_order = values.sortOrder;
  }
  return payload;
}

function fromDbTemplate(row) {
  return normalizeTemplate({
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sortOrder: Number(row.sort_order)
  });
}

function getAuthCredentials(minimumPasswordLength = 6) {
  const email = els.authEmailInput.value.trim();
  const password = els.authPasswordInput.value;

  if (!email || !password) {
    setAuthMessage("メールアドレスとパスワードを入力してください。");
    return null;
  }

  if (password.length < minimumPasswordLength) {
    setAuthMessage(`パスワードは${minimumPasswordLength}文字以上にしてください。`);
    return null;
  }

  return { email, password };
}

function setAuthBusy(isBusy) {
  els.signInButton.disabled = isBusy;
  els.signUpButton.disabled = isBusy;
}

function setAuthMessage(message) {
  els.authMessage.textContent = message;
}

function highlightSignInButton(shouldHighlight) {
  els.signInButton.classList.toggle("needs-attention", shouldHighlight);
  els.signInButton.textContent = shouldHighlight ? "確認後にログイン" : "ログイン";
}

function initMascot() {
  bindMascotImageFallbacks();
  bindMascotDrag();
  setMascotImage("normal");
  loadMascotPosition();
  applyMascotPosition();
  window.addEventListener("resize", () => {
    if (mascotState.hasCustomPosition) clampMascotPosition();
  });
  document.querySelector("#resetMascotButton").addEventListener("click", () => {
    mascotState.hasCustomPosition = false;
    try { localStorage.removeItem(mascotPositionKey); } catch { /* Keep the position for this session. */ }
    applyMascotPosition();
    els.moreActions.open = false;
    els.moreActions.querySelector("summary").focus();
  });
}

function bindMascotDrag() {
  els.mascot.addEventListener("pointerdown", handleMascotPointerDown);
  els.mascot.addEventListener("pointermove", handleMascotPointerMove);
  els.mascot.addEventListener("pointerup", handleMascotPointerUp);
  els.mascot.addEventListener("pointercancel", handleMascotPointerUp);
}

function handleMascotPointerDown(event) {
  if (event.pointerType === "mouse" && event.button !== 0) return;

  const rect = els.mascot.getBoundingClientRect();
  mascotState.isDragging = true;
  mascotState.didDrag = false;
  mascotState.dragGripX = (event.clientX - rect.left) / rect.width;
  mascotState.dragGripY = (event.clientY - rect.top) / rect.height;
  mascotState.dragStartX = event.clientX;
  mascotState.dragStartY = event.clientY;
  els.mascot.classList.add("is-dragging");
  els.mascot.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function handleMascotPointerMove(event) {
  if (!mascotState.isDragging) return;

  const distance = Math.hypot(event.clientX - mascotState.dragStartX, event.clientY - mascotState.dragStartY);
  if (!mascotState.didDrag && distance <= 4) return;
  if (!mascotState.didDrag) {
    // Keep the same point under the pointer as the larger portrait undocks.
    mascotState.didDrag = true;
    els.mascot.classList.remove("is-docked");
    const rect = els.mascot.getBoundingClientRect();
    mascotState.dragOffsetX = mascotState.dragGripX * rect.width;
    mascotState.dragOffsetY = mascotState.dragGripY * rect.height;
  }
  const bounds = getMascotBounds();
  mascotState.x = clampNumber(event.clientX - mascotState.dragOffsetX, bounds.minX, bounds.maxX);
  mascotState.y = clampNumber(event.clientY - mascotState.dragOffsetY, bounds.minY, bounds.maxY);
  mascotState.hasCustomPosition = true;
  applyMascotPosition();
  event.preventDefault();
}

function handleMascotPointerUp(event) {
  if (!mascotState.isDragging) return;

  mascotState.isDragging = false;
  els.mascot.classList.remove("is-dragging");
  if (els.mascot.hasPointerCapture?.(event.pointerId)) {
    els.mascot.releasePointerCapture(event.pointerId);
  }
  if (mascotState.didDrag) saveMascotPosition();
}

function setMascotImage() {
  const src = getMascotImageSrc();
  document.querySelectorAll(".mascot img, .celebration-character").forEach((image) => {
    image.hidden = false;
    if (image.getAttribute("src") !== src) image.src = src;
    image.closest(".mascot, .celebration-card")?.classList.remove("image-missing");
  });
}

function getMascotImageSrc(_mood = "normal") {
  const key = document.documentElement.dataset.outfit;
  return ["spring", "summer", "autumn", "winter", "skeleton", "cyberpunk", "quest", "clockwork", "candy"].includes(key)
    ? `./assets/buddy-${key}.png`
    : defaultMascotImage;
}

function playMascotMotion(action) {
  document.querySelectorAll("[data-mascot-motion]").forEach((host) => {
    host.dispatchEvent(new CustomEvent("mascot:motion", { detail: { action } }));
  });
}

function bindMascotImageFallbacks() {
  document.querySelectorAll(".mascot img, .celebration-character").forEach((image) => {
    image.addEventListener("error", () => {
      image.hidden = true;
      image.closest(".mascot, .celebration-card")?.classList.add("image-missing");
    });
  });
}



function clampMascotPosition() {
  const bounds = getMascotBounds();
  mascotState.x = Math.min(Math.max(mascotState.x, bounds.minX), bounds.maxX);
  mascotState.y = Math.min(Math.max(mascotState.y, bounds.minY), bounds.maxY);
  applyMascotPosition();
  if (mascotState.hasCustomPosition) saveMascotPosition();
}

function getMascotBounds() {
  const size = getMascotSize();
  return {
    minX: 10,
    minY: 74,
    maxX: Math.max(10, window.innerWidth - size.width - 18),
    maxY: Math.max(74, window.innerHeight - size.height - 72)
  };
}

function getMascotSize() {
  const rect = els.mascot.getBoundingClientRect();
  return {
    width: rect.width || 112,
    height: rect.height || 132
  };
}

function applyMascotPosition() {
  const floating = mascotState.hasCustomPosition;
  els.mascot.classList.toggle("is-docked", !floating);
  document.querySelector("#resetMascotButton").hidden = !floating;
  els.mascot.style.transform = floating ? `translate3d(${mascotState.x}px, ${mascotState.y}px, 0)` : "";
}

function loadMascotPosition() {
  try {
    const saved = JSON.parse(localStorage.getItem(mascotPositionKey) || "null");
    if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return false;

    const bounds = getMascotBounds();
    mascotState.x = clampNumber(saved.x, bounds.minX, bounds.maxX);
    mascotState.y = clampNumber(saved.y, bounds.minY, bounds.maxY);
    mascotState.hasCustomPosition = true;
    return true;
  } catch {
    return false;
  }
}

function saveMascotPosition() {
  try {
    localStorage.setItem(mascotPositionKey, JSON.stringify({ x: mascotState.x, y: mascotState.y }));
  } catch {
    // 保存できない環境でも、ドラッグ自体はその場で使えるようにする。
  }
}

function getEntryCelebration(entry, existingEntry) {
  if (!celebrationStatuses.includes(entry.status) && !rejectionStatuses.includes(entry.status)) return null;
  if (existingEntry && simpleStatus(existingEntry.status) === simpleStatus(entry.status)) return null;

  if (["落選", "不採用"].includes(entry.status)) {
    return {
      eyebrow: "Not the End",
      title: "なんて見る目のない企業なの！！",
      message: `${entry.companyName}はここで切り替え。もっと合う企業に、こっちから会いにいこう。`,
      bubble: "見る目ない！",
      mood: "angry",
      toast: `${entry.companyName}、見る目ない！`
    };
  }

  if (["内定", "採用"].includes(entry.status)) {
    return {
      title: "採用おめでとう！",
      message: `${entry.companyName}、本当におめでとう。ここまで積み上げた準備と粘り、ちゃんと届いた。`,
      bubble: "採用だー！",
      mood: "normal"
    };
  }

  if (entry.status === "インターン選考通過") {
    return {
      title: ["インターン", "選考通過！"],
      message: `${entry.companyName}のインターン選考通過、おめでとう。次もこの勢いでいこう。`,
      bubble: "通過！",
      mood: "normal"
    };
  }

  if (entry.status === "インターン参加決定") {
    return {
      title: ["インターン", "参加決定！"],
      message: `${entry.companyName}のインターン参加決定、おめでとう。ここから一気にチャンスを広げよう。`,
      bubble: "参加決定！",
      mood: "normal"
    };
  }

  if (["インターン", "夏インターン", "秋インターン", "冬インターン"].includes(entry.trackType)) {
    return {
      title: ["インターン", "選考通過！"],
      message: `${entry.companyName}のインターン選考通過、おめでとう。次もこの勢いでいこう。`,
      bubble: "通過！",
      mood: "normal"
    };
  }

  return {
    title: "選考通過おめでとう！",
    message: `${entry.companyName}の選考通過、おめでとう。次のステージに進んだ。`,
    bubble: "通過した！",
    mood: "normal"
  };
}

function showCelebration(entry, celebration) {
  setMascotImage(celebration.mood || "normal");
  els.celebrationEyebrow.textContent = celebration.eyebrow || "Congratulations";
  renderCelebrationTitle(celebration.title);
  els.celebrationMessage.textContent = celebration.message;
  createConfetti(celebration.mood);
  els.celebrationOverlay.classList.toggle("is-rejection", celebration.mood === "angry");
  els.celebrationOverlay.hidden = false;
  document.body.classList.add("is-celebrating");
  els.mascot.classList.add("is-celebrating");
  playMascotMotion(celebration.mood === "angry" ? "encourage" : "celebrate");
  showMascotBubble(celebration.bubble);


  window.clearTimeout(mascotState.celebrationTimer);
  mascotState.celebrationTimer = window.setTimeout(closeCelebration, 9000);
  showToast(celebration.toast || `${entry.companyName}、おめでとう！`);
}

function renderCelebrationTitle(title) {
  const lines = Array.isArray(title) ? title : [title];
  els.celebrationTitle.innerHTML = lines
    .map((line) => `<span class="celebration-title-line">${escapeHtml(line)}</span>`)
    .join("");
}

function closeCelebration() {
  els.celebrationOverlay.hidden = true;
  els.celebrationConfetti.textContent = "";
  els.celebrationOverlay.classList.remove("is-rejection");
  document.body.classList.remove("is-celebrating");
  els.mascot.classList.remove("is-celebrating");
  playMascotMotion("idle");
  window.clearTimeout(mascotState.celebrationTimer);
  setMascotImage("normal");
  if (state.aiReturnAfterCelebration && state.aiCards.length) {
    state.aiReturnAfterCelebration = false;
    openAiImportDialog({ focusResults: true });
  }
}

function createConfetti(mood = "normal") {
  const colors = mood === "angry"
    ? ["#ef4444", "#f97316", "#facc15", "#7f1d1d", "#ffffff"]
    : ["#facc15", "#fb7185", "#60a5fa", "#34d399", "#f97316", "#a78bfa", "#ffffff"];
  const fragment = document.createDocumentFragment();
  els.celebrationConfetti.textContent = "";

  for (let index = 0; index < 110; index += 1) {
    const piece = document.createElement("span");
    piece.style.setProperty("--x", `${Math.random() * 100}vw`);
    piece.style.setProperty("--y", `${-12 - Math.random() * 32}vh`);
    piece.style.setProperty("--fall", `${72 + Math.random() * 40}vh`);
    piece.style.setProperty("--drift", `${-90 + Math.random() * 180}px`);
    piece.style.setProperty("--spin", `${180 + Math.random() * 720}deg`);
    piece.style.animationDelay = `${Math.random() * 0.9}s`;
    piece.style.animationDuration = `${2.6 + Math.random() * 1.8}s`;
    piece.style.background = colors[index % colors.length];
    if (index % 9 === 0) piece.className = "spark";
    fragment.append(piece);
  }

  els.celebrationConfetti.append(fragment);
}

function showMascotBubble(message) {
  els.mascotBubble.textContent = message;
  els.mascot.classList.add("show-bubble");
  window.clearTimeout(mascotState.bubbleTimer);
  mascotState.bubbleTimer = window.setTimeout(() => {
    els.mascot.classList.remove("show-bubble");
  }, 2600);
}

// Offer the most recent reversible action. The callback checks the current
// account and the saved version before making any changes.
function offerOperationUndo(message, scope, undo) {
  if (!isCurrentUserScope(scope)) return;
  clearOperationUndo();
  const bar = document.querySelector("#operationUndo");
  document.querySelector("#operationUndoMessage").textContent = message;
  document.querySelector("#operationUndoButton").disabled = false;
  const current = { scope, undo };
  offerOperationUndo.current = current;
  bar.hidden = false;
  offerOperationUndo.timer = window.setTimeout(() => {
    if (offerOperationUndo.current === current && !current.busy) clearOperationUndo();
  }, 60000);
}

function clearOperationUndo() {
  window.clearTimeout(offerOperationUndo.timer);
  offerOperationUndo.current = null;
  document.querySelector("#operationUndo").hidden = true;
}

async function runOperationUndo() {
  const current = offerOperationUndo.current;
  if (!current || current.busy) return;
  if (!isCurrentUserScope(current.scope)) return clearOperationUndo();
  current.busy = true;
  document.querySelector("#operationUndoButton").disabled = true;
  try {
    const restored = await current.undo();
    if (restored && isCurrentUserScope(current.scope)) showToast("元に戻しました。");
  } catch {
    if (isCurrentUserScope(current.scope)) showToast("元に戻せませんでした。同期を確認してください。");
  } finally {
    if (offerOperationUndo.current === current) clearOperationUndo();
  }
}

async function undoStatusOperation(previous, saved, scope) {
  if (!isCurrentUserScope(scope)) return false;
  const entry = state.entries.find(item => item.id === saved.id && !isTrashed(item));
  if (!entry || entry.status !== saved.status || entry.updatedAt !== saved.updatedAt
    || state.pendingStatusChanges.has(entry.id) || state.pendingSelectionChanges.has(entry.id)) {
    showToast("選考に変更があるため元に戻せません。最新の進捗を確認してください。");
    return false;
  }
  const pending = state.pendingStatusChanges;
  pending.add(entry.id);
  try {
    let restored;
    if (state.mode === "cloud") {
      if (!scope.userId || !entry.updatedAt) return false;
      const { data, error } = await supabaseClient.from("entries").update({ status: previous.status })
        .eq("id", entry.id).eq("user_id", scope.userId).eq("updated_at", entry.updatedAt)
        .eq("status", entry.status).select("*");
      if (!isCurrentUserScope(scope)) return false;
      if (error) throw error;
      if (data?.length !== 1) {
        const latest = await fetchCloudEntry(entry.id, scope);
        if (!isCurrentUserScope(scope)) return false;
        if (latest) state.entries = state.entries.map(item => item === entry ? latest : item);
        showToast("別の更新があるため元に戻せません。同期後に進捗を確認してください。");
        return false;
      }
      restored = fromDbEntry(data[0]);
    } else {
      restored = { ...entry, status: previous.status, updatedAt: new Date().toISOString() };
      const next = state.entries.map(item => item === entry ? restored : item);
      if (!saveLocalEntries(next)) return false;
    }
    state.entries = state.entries.map(item => item === entry ? restored : item);
    return true;
  } finally {
    pending.delete(entry.id);
    if (isCurrentUserScope(scope)) render();
  }
}

async function undoArchiveOperation(ids, moving, scope) {
  if (!isCurrentUserScope(scope) || archiveUnavailable() || companyArchive.busy) return false;
  state.archiveSaving = true;
  renderArchiveControls();
  try {
    if (companyArchive.mode === "cloud" && !await companyArchive.refresh()) {
      if (isCurrentUserScope(scope)) showToast("アーカイブを同期できませんでした。");
      return false;
    }
    if (!isCurrentUserScope(scope)) return false;
    const liveIds = new Set(state.entries.filter(entry => !isTrashed(entry)).map(entry => entry.id));
    const valid = ids.every(id => liveIds.has(id)
      && companyArchive.has(id) === moving && !state.pendingStatusChanges.has(id)
      && !state.pendingSelectionChanges.has(id));
    if (!valid) {
      showToast("選考やアーカイブに変更があるため元に戻せません。最新の一覧を確認してください。");
      return false;
    }
    const saved = await companyArchive.set(ids, !moving);
    if (!isCurrentUserScope(scope)) return false;
    if (!saved) showToast("アーカイブを元に戻せませんでした。同期を確認してください。");
    return saved;
  } finally {
    if (isCurrentUserScope(scope)) {
      state.archiveSaving = false;
      renderArchiveControls();
    }
  }
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 3200);
}

function renderDetailTasks() {
  const { tasks } = SHUKATSU_ORGANIZER.splitMemo(els.detailMemoInput.value);
  els.detailTasks.hidden = !tasks.length;
  els.detailTasks.innerHTML = tasks.length ? `
    <strong>やること　${tasks.filter(item => item.done).length} / ${tasks.length} 完了</strong>
    ${tasks.map(({ index, label, text, done }) => `
      <label><input type="checkbox" data-task-line="${index}" ${done ? "checked" : ""}>
        <span><small>${label}</small> ${escapeHtml(text)}</span>
      </label>`).join("")}
    <span class="field-hint">チェックすると下のメモも変わります。「詳細を保存」で確定します。</span>
  ` : "";
}

function renderMascotAgenda(schedule) {
  const { today, week, overdue } = agendaGroups(schedule, state.todayKey);
  const caption = els.mascot.querySelector(".mascot-caption");
  const reminder = today.length ? `今日 ${today.length}件` : week.length ? `今週 ${week.length}件` : "やること";
  if (caption) caption.textContent = reminder;
  els.mascot.setAttribute("aria-label", `締切とやることを確認　${reminder}`);
  if (els.mascotHelpPanel.hidden) return;

  const actionCards = state.entries.filter(entry => isActive(entry) && !state.archive?.ids.has(entry.id)).map(entry => ({
    entry, tasks: SHUKATSU_ORGANIZER.splitMemo(entry.memo).tasks.filter(task => !task.done)
  })).filter(item => item.tasks.length);
  const row = (entry, label, text) => `
    <button class="organizer-row" type="button" data-agenda-entry="${escapeAttribute(entry.id)}">
      <span>${escapeHtml(label)}</span>
      <span><strong>${escapeHtml(entry.companyName)}</strong> ・ ${escapeHtml(entry.trackType)}
        ${text ? `<span class="organizer-task-text">${escapeHtml(text)}</span>` : ""}</span>
      <span aria-hidden="true">›</span>
    </button>`;
  const dates = items => items.map(({ entry, date, label }) =>
    row(entry, date === state.todayKey ? "今日" : formatDate(date), label)).join("");
  els.mascotDay.textContent = `${formatDate(state.todayKey)} からの予定`;
  els.mascotAgenda.innerHTML = `
    <strong>今日から7日先まで　${week.length}件</strong>
    ${week.length ? dates(week) : '<p>直近の締切・予定はありません。</p>'}
    ${overdue.length ? `<details><summary>期限が過ぎたもの　${overdue.length}件</summary>${dates(overdue)}</details>` : ""}
    <strong>メモに残っているやること</strong>
    ${actionCards.map(({entry, tasks}) => tasks.map(task =>
      row(entry, task.label === "未提出書類" ? "未提出" : "次に", task.text)).join("")).join("")
      || '<p>未提出の書類や次にやることを整理すると、ここに表示されます。</p>'}`;
  return today.length ? `今日は${today.length}件あるよ` : week.length ? "今週の予定を確認しよう" : "メモを整理しよう";
}

function openMascotHelp() {
  els.mascotHelpPanel.hidden = false;
  els.mascot.setAttribute("aria-expanded", "true");
  playMascotMotion("greet");
  showMascotBubble(renderMascotAgenda(scheduleItems(state.entries)));
  els.mascotHelpPanel.scrollTop = 0;
  els.mascotOrganize.focus({ preventScroll: true });
}

function closeMascotHelp() {
  els.mascotHelpPanel.hidden = true;
  els.mascot.setAttribute("aria-expanded", "false");
  els.mascot.focus({ preventScroll: true });
}

function priorityScore(priority) {
  const scores = { 最優先: 0, 高: 1, 中: 2, 低: 3, 未定: 4 };
  return scores[priority] ?? 4;
}

function companyNameSearchKey(normalizedText) {
  return normalizedText.replace(/[\s・]+/gu, "")
    .replace(/[ァ-ヶ]/gu, kana => String.fromCharCode(kana.charCodeAt(0) - 0x60));
}

function companySearchWords(query) {
  return normalizeSearchText(query).split(/\s+/u).map(word => ({ word, name: companyNameSearchKey(word) }));
}

function matchesSearchQuery(entry, words = companySearchWords(state.searchQuery)) {
  if (!state.searchQuery) return true;
  // Only names ignore kana and separators. Keep the original spellings for IDs and long text.
  const cache = state.searchTextByEntry ??= new WeakMap();
  let index = cache.get(entry);
  if (!index) {
    const rawName = normalizeSearchText(entry.companyName);
    index = { name: companyNameSearchKey(rawName), rawName };
    cache.set(entry, index);
  }
  const inName = ({ word, name }) => name ? index.name.includes(name) : index.rawName.includes(word);
  if (words.every(inName)) return true;
  if (state.searchNamesOnly) return false;
  // Saves replace the entry object. Reuse its normalized ES answers while the query changes.
  index.text ??= normalizeSearchText([
    entry.industry, entry.trackType, entry.status, simpleStatus(entry.status),
    entry.priority, entry.mypageId, entry.officialUrl, entry.logoUrl, entry.mypageUrl,
    entry.deadline, entry.eventDate, entry.eventTime, entry.eventType, entry.esContent,
    ...(entry.additionalEvents || []).flatMap(row => [row.date, row.time, row.type]),
    ...(entry.esItems || []).flatMap(item => [
      item.question, ...item.variants.flatMap(variant => [variant.label, variant.answer, `${countCharacters(variant.answer)}字`])
    ]),
    entry.interviewNotes, entry.memo
  ].join(" "));
  return words.every(term => inName(term) || index.text.includes(term.word));
}

function deadlineDates(entry) {
  const dates = entry.deadline ? [entry.deadline] : [];
  if (entry.eventType === "ES締切" && entry.eventDate && entry.eventDate !== entry.deadline) dates.push(entry.eventDate);
  for (const row of entry.additionalEvents || []) if (row.type === "ES締切" && !dates.includes(row.date)) dates.push(row.date);
  return dates;
}

function matchesDeadlineFilter(entry) {
  const filter = state.deadlineFilter;
  if (filter === "all") return true;
  const dates = deadlineDates(entry);
  if (filter === "none") return dates.length === 0;
  if (filter === "hasDeadline") return dates.length > 0;
  return dates.some(date => {
    const diff = daysUntil(date);
    if (filter === "overdue") return diff < 0;
    const max = { today: 0, within7: 7, within14: 14 }[filter];
    return diff >= 0 && diff <= max;
  });
}

function matchesPriorityFilter(entry) {
  return state.priorityFilter === "all" || entry.priority === state.priorityFilter;
}

function matchesListFilter(entry) {
  return matchesStandaloneListFilter(entry, state.filter);
}

function isActive(entry) {
  if (isTrashed(entry)) return false;
  return !["採用", "不採用", "辞退"].includes(simpleStatus(entry.status));
}

function isFinished(entry) {
  if (isTrashed(entry)) return false;
  return ["採用", "不採用", "辞退"].includes(simpleStatus(entry.status));
}

function activeEntries() {
  return state.entries.filter((entry) => !isTrashed(entry));
}

function trashedEntries() {
  return state.entries.filter(isTrashed);
}

function isTrashed(entry) {
  return Boolean(entry?.deletedAt);
}



function daysUntil(dateValue) {
  if (!dateValue) return Number.POSITIVE_INFINITY;
  const today = startOfDay(new Date());
  const target = startOfDay(new Date(`${dateValue}T00:00:00`));
  const diff = Math.round((target - today) / 86400000);
  return Number.isFinite(diff) ? diff : Number.POSITIVE_INFINITY;
}

function compareDeadlineDates(a, b) {
  const rank = date => !date ? 2 : date < state.todayKey ? 1 : 0;
  return rank(a) - rank(b) || (rank(a) === 1 ? -1 : 1) * (a || "").localeCompare(b || "");
}

function sortCompanyEntries(a, b) {
  if (state.companySort === "deadline") {
    // Future deadlines first, followed by past dates and entries without a deadline.
    const closest = entry => deadlineDates(entry).sort(compareDeadlineDates)[0];
    const order = compareDeadlineDates(closest(a), closest(b));
    if (order) return order;
  } else if (state.companySort === "priority") {
    const order = priorityScore(a.priority) - priorityScore(b.priority);
    if (order) return order;
  } else if (state.companySort === "updated") {
    const order = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    if (order) return order;
  }
  return compareCompanyNames(a, b);
}

function compareCompanyNames(a, b) {
  const aName = String(a.companyName || "").normalize("NFKC").trim();
  const bName = String(b.companyName || "").normalize("NFKC").trim();
  const nameOrder = companyNameCollator.compare(aName, bName);
  if (nameOrder !== 0) return nameOrder;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

function sortTrashedEntries(a, b) {
  return new Date(b.deletedAt || 0) - new Date(a.deletedAt || 0);
}

function nextCompanySortOrder() {
  const orders = activeEntries().map((entry) => entry.sortOrder).filter(Number.isFinite);
  return orders.length > 0 ? Math.max(...orders) + 1 : Number.NaN;
}

function sortTemplates(a, b) {
  const aOrder = Number.isFinite(a.sortOrder) ? a.sortOrder : Number.MAX_SAFE_INTEGER;
  const bOrder = Number.isFinite(b.sortOrder) ? b.sortOrder : Number.MAX_SAFE_INTEGER;
  if (aOrder !== bOrder) return aOrder - bOrder;

  return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
}

function nextTemplateSortOrder() {
  const orders = state.templates.map((template) => template.sortOrder).filter(Number.isFinite);
  return orders.length > 0 ? Math.max(...orders) + 1 : Number.NaN;
}

function buildDailyQuotes() {
  const quotes = {};
  let sequence = 0;

  quoteMonthDays.forEach((daysInMonth, monthIndex) => {
    const month = monthIndex + 1;
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      quotes[key] = quoteEntries[sequence] || {
        message: "今日の一歩を、未来の自分に渡そう。",
        author: "KEN AOKI",
        note: ""
      };
      sequence += 1;
    }
  });

  quotes["01-10"] = {
    message: "就活は団体戦",
    author: "KEN AOKI",
    note: ""
  };

  return quotes;
}

function getQuoteForDate(date) {
  return dailyQuotes[toMonthDayKey(date)] || dailyQuotes["01-01"];
}

function toMonthDayKey(date) {
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatQuoteDate(date) {
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function companyIconMarkup(entry) {
  const logoSources = companyLogoSources(entry);
  const logoImage = logoSources.length > 0
    ? `<img src="${escapeAttribute(logoSources[0])}" data-logo-index="0" data-logo-sources="${escapeAttribute(JSON.stringify(logoSources))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="useNextLogoSource(this)">`
    : "";

  return `
    <div class="company-icon" style="--company-color: ${companyColor(entry.companyName)}">
      ${logoImage}
      <span>${escapeHtml(companyIconText(entry.companyName))}</span>
    </div>
  `;
}

function useNextLogoSource(image) {
  let sources = [];
  try {
    sources = JSON.parse(image.dataset.logoSources || "[]");
  } catch {
    sources = [];
  }

  const nextIndex = Number(image.dataset.logoIndex || "0") + 1;
  if (nextIndex < sources.length) {
    image.dataset.logoIndex = String(nextIndex);
    image.src = sources[nextIndex];
    return;
  }

  image.remove();
}

function companyLogoSources(entry) {
  const manualLogo = normalizeExternalImageUrl(entry.logoUrl);
  if (!manualLogo) return [];
  const url = new URL(manualLogo);
  // A direct Commons file can also be requested through its file page redirect.
  // Keep the exact filename and never infer a different image or host.
  const direct = url.hostname === "upload.wikimedia.org" && !url.port
    ? url.pathname.match(/^\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/u) : null;
  if (!direct || direct[1] !== direct[2][0]) return [manualLogo];
  let filename;
  try { filename = decodeURIComponent(direct[3]); } catch { return [manualLogo]; }
  if (!/^[^/\\?#%:\u0000-\u001f]{1,240}\.(?:svg|png|webp|jpe?g)$/iu.test(filename)) return [manualLogo];
  return [manualLogo, "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(filename)];
}

function normalizeExternalUrl(value) {
  const rawValue = typeof value === "string" ? value.trim() : "";
  if (!rawValue) return "";

  try {
    const url = new URL(rawValue);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.href;
  } catch {
    return "";
  }
}

function normalizeExternalImageUrl(value) {
  const normalized = normalizeExternalUrl(value);
  if (!normalized) return "";
  const url = new URL(normalized);
  if (url.protocol !== "https:" || url.search || url.hash || !isPublicWebHostname(url.hostname)) return "";
  return url.href;
}

function isPublicWebHostname(hostname) {
  const domain = String(hostname || "").trim().toLowerCase().replace(/\.$/u, "");
  if (!domain || domain.includes(":") || !domain.includes(".")) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/u.test(domain)) return false;
  if (/(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid)$/u.test(domain)) return false;
  return /^[a-z0-9.-]+$/u.test(domain) && !domain.includes("..") && !domain.startsWith(".");
}

function companyIconText(companyName) {
  const cleaned = String(companyName)
    .replace(/^株式会社/, "")
    .replace(/^有限会社/, "")
    .replace(/^合同会社/, "")
    .replace(/^Inc\.?\s*/i, "")
    .replace(/^Co\.?\s*/i, "")
    .trim();
  const source = cleaned || companyName || "?";
  return Array.from(source).slice(0, 2).join("").toUpperCase();
}

function companyColor(companyName) {
  const text = String(companyName || "");
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) % 360;
  }
  return `hsl(${hash}, 72%, 42%)`;
}

function trackTag(trackType) {
  const label = trackType || "本選考";
  const className = trackTypeClassNames[label] || "event";
  return `<span class="track-badge ${className}">${escapeHtml(label === "インターン" ? "未分類インターン" : label)}</span>`;
}

function simpleStatus(status) {
  if (simpleStatuses.includes(status)) return status;
  if (["内定", "インターン選考通過", "インターン参加決定", "参加済み"].includes(status)) return "採用";
  if (status === "落選") return "不採用";
  if (status === "ES提出済み") return "応募済み";
  if (["Webテスト", "一次面接", "二次面接", "最終面接", "結果待ち", "選考通過"].includes(status)) return "選考中";
  return "気になる";
}

function statusTag(status, label) {
  if (status === "辞退") return '<span class="tag">辞退</span>';
  status = simpleStatus(status);
  const className = status === "不採用"
    ? "red"
    : status === "採用"
      ? "green"
      : status === "選考中"
        ? "yellow"
        : "";

  const text = label || status;
  const isMultiline = statusLabelParts(text).length > 1;
  return `<span class="tag ${className} ${isMultiline ? "multiline" : ""}">${statusLabelMarkup(text)}</span>`;
}

function statusLabelMarkup(status) {
  const parts = statusLabelParts(status);
  if (parts.length <= 1) return escapeHtml(status);

  return `<span class="status-label-multiline">${parts.map((part) => `<span>${escapeHtml(part)}</span>`).join("")}</span>`;
}

function statusLabelParts(status) {
  const partsByStatus = {
    "インターン選考通過": ["インターン", "選考通過"],
    "インターン参加決定": ["インターン", "参加決定"],
    "ES提出済み": ["ES", "提出済み"]
  };
  return Object.hasOwn(partsByStatus, status) ? partsByStatus[status] : [String(status || "")];
}

function esPreviewBlock(entry) {
  const items = normalizeEsItems(entry.esItems, entry.esContent);
  if (items.length === 0) return "";

  const first = items[0];
  const previewSource = first.question || getActiveEsVariant(first).answer;
  const preview = previewSource.length > 150 ? `${previewSource.slice(0, 150)}...` : previewSource;
  const totalPatterns = items.reduce((sum, item) => sum + item.variants.length, 0);
  const totalCharacters = items.reduce(
    (sum, item) => sum + item.variants.reduce((variantSum, variant) => variantSum + countCharacters(variant.answer), 0),
    0
  );

  return `
    <div class="note-block es-preview">
      <strong>ES ${items.length}問 / 回答 ${totalPatterns}パターン / 合計 ${totalCharacters}字</strong>
      <p>${escapeHtml(preview)}</p>
    </div>
  `;
}

function hasStructuredEs(items) {
  return items.length > 1 || items.some(item => item.question || item.variants.length > 1 || item.variants[0]?.label);
}

function entryEsText(entry) {
  const items = normalizeEsItems(entry.esItems, entry.esContent);
  if (hasStructuredEs(items)) return esItemsToLegacyText(items);
  return items[0]?.variants[0]?.answer || entry.esContent || "";
}

function esItemsToLegacyText(items) {
  return normalizeEsItems(items)
    .map((item) => {
      const answers = item.variants
        .map((variant) => [`【${esVariantTitle(variant)}】`, variant.answer].filter(Boolean).join("\n"))
        .join("\n\n");
      return [item.question ? `Q. ${item.question}` : "", answers].filter(Boolean).join("\n");
    })
    .join("\n\n");
}

function noteBlock(title, value) {
  const preview = value.length > 160 ? `${value.slice(0, 160)}...` : value;
  return `
    <div class="note-block">
      <strong>${escapeHtml(title)}</strong>
      <p>${escapeHtml(preview)}</p>
    </div>
  `;
}

function countCharacters(value) {
  return Array.from(String(value || "")).length;
}

function formatCharCount(value) {
  return `${countCharacters(value)}字`;
}

function emptyState(message) {
  return `<div class="empty-state">${message}</div>`;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function nextDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

function createId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (character) =>
    (Number(character) ^ (Math.random() * 16) >> (Number(character) / 4)).toString(16)
  );
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00`);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatDateTime(value) {
  if (!value) return "日時不明";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "日時不明";
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function clampNumber(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function normalizeSearchText(value) {
  return String(value || "").normalize("NFKC").trim().toLowerCase();
}

function cssEscape(value) {
  if (window.CSS?.escape) return CSS.escape(String(value || ""));
  return String(value || "").replaceAll('"', '\\"').replaceAll("\\", "\\\\");
}

async function copyTextToClipboard(text) {
  const value = String(text || "");
  if (!value) {
    showToast("コピーする文章がありません。");
    return false;
  }

  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }

    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    (document.querySelector("dialog[open]") || document.body).append(textarea);
    try {
      textarea.select();
      return document.execCommand("copy");
    } finally {
      textarea.remove();
    }
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}
