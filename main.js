const { app, BrowserWindow, ipcMain, shell, globalShortcut, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { promisify } = require('util');
const ical = require('node-ical');

const execFileAsync = promisify(execFile);

app.setName('PM');

const userDataPath = path.join(app.getPath('appData'), 'Cadence');
const legacyUserDataPath = path.join(app.getPath('appData'), 'Project Manager');
try {
  if (!fs.existsSync(userDataPath) && fs.existsSync(legacyUserDataPath)) {
    fs.renameSync(legacyUserDataPath, userDataPath);
  }
} catch (err) {
  console.warn('[PM] Failed to migrate user data:', err.message);
}
app.setPath('userData', userDataPath);

const DATA_FILE = path.join(userDataPath, 'data.json');

const DEFAULT_COLUMNS = [
  { id: 'todo', title: 'Todo', order: 0 },
  { id: 'doing', title: 'Doing', order: 1 },
  { id: 'done', title: 'Done', order: 2 },
];

const COLUMN_TITLES = Object.fromEntries(DEFAULT_COLUMNS.map(c => [c.id, c.title]));

const PROJECT_CATEGORIES = ['client', 'internal', 'personal'];

// プロジェクト未指定のタスクを入れる予約ボード（Inbox）。
// 通常のプロジェクトとは別扱いで、サイドバーやカテゴリには出さず All Tasks のみに現れる。
const INBOX_BOARD_ID = '__inbox__';

function isInboxBoard(board) {
  return board?.id === INBOX_BOARD_ID;
}

function createInboxBoard() {
  return {
    id: INBOX_BOARD_ID,
    name: 'Inbox',
    category: 'inbox',
    isInbox: true,
    order: -1,
    archived: false,
    columns: DEFAULT_COLUMNS.map(c => ({ ...c })),
    cards: [],
  };
}

function ensureInboxBoard(data) {
  if (!Array.isArray(data.boards)) data.boards = [];
  if (!data.boards.some(isInboxBoard)) {
    data.boards.push(createInboxBoard());
  }
}

function normalizeCategory(category) {
  return PROJECT_CATEGORIES.includes(category) ? category : 'personal';
}

function isBoardArchived(board) {
  return Boolean(board?.archived);
}

function getNonArchivedBoards(data) {
  return data.boards.filter(board => !isBoardArchived(board) && !isInboxBoard(board));
}

function ensureActiveBoard(data) {
  const active = data.boards.find(board => board.id === data.activeBoardId);
  if (active && !isBoardArchived(active)) return;
  const fallback = getNonArchivedBoards(data)[0];
  if (fallback) data.activeBoardId = fallback.id;
}

function renumberCategoryOrders(data, category) {
  data.boards
    .filter(b => normalizeCategory(b.category) === category && !isBoardArchived(b))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .forEach((board, index) => {
      board.order = index;
    });
}

function moveBoard(data, boardId, targetCategory, targetIndex) {
  const board = data.boards.find(b => b.id === boardId);
  if (!board) return data;

  const oldCategory = normalizeCategory(board.category);
  const newCategory = normalizeCategory(targetCategory);
  board.category = newCategory;

  const siblings = data.boards
    .filter(b => b.id !== boardId && normalizeCategory(b.category) === newCategory && !isBoardArchived(b))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const index = Math.max(0, Math.min(targetIndex, siblings.length));
  siblings.splice(index, 0, board);
  siblings.forEach((item, i) => {
    item.order = i;
  });

  if (oldCategory !== newCategory) {
    renumberCategoryOrders(data, oldCategory);
  }

  return data;
}

function normalizeCardCompletion(card) {
  if (card.columnId === 'done') {
    if (typeof card.completedAt !== 'string' || !card.completedAt) {
      card.completedAt = card.updatedAt || new Date().toISOString();
    }
    return;
  }
  card.completedAt = null;
}

function applyCardColumnChange(card, columnId) {
  if (columnId === 'done' && card.columnId !== 'done') {
    card.completedAt = new Date().toISOString();
  } else if (columnId !== 'done') {
    card.completedAt = null;
  }
  card.columnId = columnId;
}

function normalizeBoardColumns(board) {
  if (!Array.isArray(board.columns) || !board.columns.length) {
    board.columns = DEFAULT_COLUMNS.map(c => ({ ...c }));
    return;
  }
  board.columns.forEach(column => {
    if (COLUMN_TITLES[column.id]) {
      column.title = COLUMN_TITLES[column.id];
    }
  });
}

function normalizeData(data) {
  ensureInboxBoard(data);
  data.boards.forEach(board => {
    if (isInboxBoard(board)) {
      board.isInbox = true;
      board.name = board.name || 'Inbox';
      board.category = 'inbox';
      board.archived = false;
      delete board.archivedAt;
      normalizeBoardColumns(board);
      board.cards.forEach(normalizeCardCompletion);
      return;
    }
    board.category = normalizeCategory(board.category);
    board.archived = Boolean(board.archived);
    if (board.archived && !board.archivedAt) {
      board.archivedAt = new Date().toISOString();
    }
    if (!board.archived) {
      delete board.archivedAt;
    }
    normalizeBoardColumns(board);
    board.cards.forEach(normalizeCardCompletion);
  });

  ensureActiveBoard(data);

  let needsOrderMigration = data.boards.some(board => typeof board.order !== 'number');
  if (needsOrderMigration) {
    PROJECT_CATEGORIES.forEach(category => renumberCategoryOrders(data, category));
  }
  if (!Array.isArray(data.memos)) data.memos = [];
  if (data.boards.length) {
    const fallbackBoardId = data.activeBoardId || data.boards[0].id;
    data.memos.forEach(memo => {
      if (!memo.boardId || !data.boards.some(b => b.id === memo.boardId)) {
        memo.boardId = fallbackBoardId;
      }
    });
  }
  if (!data.activeBoardId && data.boards.length) {
    data.activeBoardId = data.boards[0].id;
  }
  if (!data.settings) data.settings = defaultSettings();
  if (typeof data.settings.calendarIcsUrl !== 'string') {
    data.settings.calendarIcsUrl = '';
  }
  if (!['macos', 'ics'].includes(data.settings.calendarSource)) {
    data.settings.calendarSource = data.settings.calendarIcsUrl.trim() ? 'ics' : 'macos';
  }
  if (process.platform !== 'darwin' && data.settings.calendarSource === 'macos') {
    data.settings.calendarSource = 'ics';
  }
  data.settings.calendarPrefs = normalizeCalendarPrefs(data.settings.calendarPrefs);
  if (!Array.isArray(data.routines)) data.routines = [];
  if (!data.routineChecks || typeof data.routineChecks !== 'object') {
    data.routineChecks = {};
  }
  data.routines.forEach((routine, index) => {
    if (typeof routine.order !== 'number') routine.order = index;
    if (typeof routine.title !== 'string' || !routine.title.trim()) {
      routine.title = 'ルーティン';
    } else {
      routine.title = routine.title.trim();
    }
  });
  data.routines.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  data.routines.forEach((routine, index) => {
    routine.order = index;
  });
  const routineIds = new Set(data.routines.map(routine => routine.id));
  Object.keys(data.routineChecks).forEach(dateKey => {
    if (!Array.isArray(data.routineChecks[dateKey])) {
      data.routineChecks[dateKey] = [];
      return;
    }
    data.routineChecks[dateKey] = data.routineChecks[dateKey].filter(id => routineIds.has(id));
  });
  if (!data.routineMemos || typeof data.routineMemos !== 'object') {
    data.routineMemos = {};
  }
  Object.keys(data.routineMemos).forEach(dateKey => {
    const dayMemos = data.routineMemos[dateKey];
    if (!dayMemos || typeof dayMemos !== 'object') {
      delete data.routineMemos[dateKey];
      return;
    }
    Object.keys(dayMemos).forEach(routineId => {
      if (!routineIds.has(routineId)) {
        delete dayMemos[routineId];
      } else {
        dayMemos[routineId] = String(dayMemos[routineId] ?? '');
      }
    });
    if (!Object.keys(dayMemos).length) {
      delete data.routineMemos[dateKey];
    }
  });
  return data;
}

const EVENT_HIGHLIGHT_COLOR = '#e74c3c';

function defaultCalendarPrefs() {
  return {
    hiddenCalendarIds: [],
    hiddenKeywords: [],
    highlightRules: [],
    hiddenEvents: [],
    highlightedEvents: [],
  };
}

function calendarEventKey(event) {
  return `${event.id}::${event.start}`;
}

function normalizeCalendarPrefs(prefs) {
  const base = defaultCalendarPrefs();
  if (!prefs || typeof prefs !== 'object') return base;

  base.hiddenCalendarIds = Array.isArray(prefs.hiddenCalendarIds)
    ? prefs.hiddenCalendarIds.map(String)
    : [];

  base.hiddenKeywords = Array.isArray(prefs.hiddenKeywords)
    ? prefs.hiddenKeywords.map(item => String(item).trim()).filter(Boolean)
    : [];

  base.highlightRules = Array.isArray(prefs.highlightRules)
    ? prefs.highlightRules
      .map(rule => ({
        keyword: String(rule?.keyword || '').trim(),
        color: EVENT_HIGHLIGHT_COLOR,
      }))
      .filter(rule => rule.keyword)
    : [];

  base.hiddenEvents = Array.isArray(prefs.hiddenEvents)
    ? prefs.hiddenEvents
      .map(item => ({
        id: String(item?.id || ''),
        start: String(item?.start || ''),
        title: String(item?.title || '(予定)').trim() || '(予定)',
      }))
      .filter(item => item.id && item.start)
    : [];

  base.highlightedEvents = Array.isArray(prefs.highlightedEvents)
    ? prefs.highlightedEvents
      .map(item => ({
        id: String(item?.id || ''),
        start: String(item?.start || ''),
        title: String(item?.title || '(予定)').trim() || '(予定)',
        color: EVENT_HIGHLIGHT_COLOR,
      }))
      .filter(item => item.id && item.start)
    : [];

  return base;
}

function normalizeHexColor(value) {
  const raw = String(value || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
  }
  return '';
}

function defaultSettings() {
  return {
    calendarSource: process.platform === 'darwin' ? 'macos' : 'ics',
    calendarIcsUrl: '',
    calendarPrefs: defaultCalendarPrefs(),
  };
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function defaultData() {
  return {
    boards: [
      {
        id: generateId(),
        name: 'メインプロジェクト',
        category: 'personal',
        columns: DEFAULT_COLUMNS.map(c => ({ ...c })),
        cards: [],
      },
      createInboxBoard(),
    ],
    activeBoardId: null,
    memos: [],
    routines: [],
    routineChecks: {},
    routineMemos: {},
    settings: defaultSettings(),
  };
}

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    const data = defaultData();
    data.activeBoardId = data.boards[0].id;
    saveData(data);
    return data;
  }
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    if (!data.boards?.length) {
      const fresh = defaultData();
      fresh.activeBoardId = fresh.boards[0].id;
      saveData(fresh);
      return fresh;
    }
    const needsMigration = !data.boards.some(isInboxBoard)
      || data.boards.some(b => !isInboxBoard(b) && !PROJECT_CATEGORIES.includes(b.category))
      || data.boards.some(b => !isInboxBoard(b) && typeof b.order !== 'number')
      || data.memos.some(m => !m.boardId || !data.boards.some(b => b.id === m.boardId))
      || !data.settings;
    normalizeData(data);
    if (needsMigration) saveData(data);
    return data;
  } catch {
    const data = defaultData();
    data.activeBoardId = data.boards[0].id;
    saveData(data);
    return data;
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

function getActiveBoard(data) {
  const board = data.boards.find(b => b.id === data.activeBoardId);
  if (board && !isBoardArchived(board)) return board;
  return getNonArchivedBoards(data)[0] || data.boards[0];
}

function getBoardById(data, boardId) {
  if (boardId) {
    return data.boards.find(b => b.id === boardId) || null;
  }
  return getActiveBoard(data);
}

function findCardBoard(data, cardId, boardId) {
  if (boardId) {
    const board = data.boards.find(b => b.id === boardId);
    return board ? { board, card: board.cards.find(c => c.id === cardId) } : { board: null, card: null };
  }
  for (const board of data.boards) {
    const card = board.cards.find(c => c.id === cardId);
    if (card) return { board, card };
  }
  return { board: null, card: null };
}

let mainWindow = null;

function createWindow() {
  const isMac = process.platform === 'darwin';
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    ...(isMac ? { titleBarStyle: 'hiddenInset' } : {}),
    backgroundColor: '#ffffff',
    show: false,
  });

  win.setTitle('Cadence');
  win.loadFile('index.html');
  win.once('ready-to-show', () => win.show());

  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  return win;
}

// グローバルショートカット（Ctrl+-）で開く、Spotlight 風のクイック追加小窓。
// メインウィンドウは前面に出さず、小窓だけが現れる。入力して Enter で Inbox に保存し閉じる。
let quickAddWindow = null;

function openQuickAddWindow() {
  if (quickAddWindow && !quickAddWindow.isDestroyed()) {
    quickAddWindow.show();
    quickAddWindow.focus();
    quickAddWindow.webContents.send('quick-add-shown');
    return;
  }

  const WIDTH = 580;
  const HEIGHT = 76;
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const area = display.workArea;
  const x = Math.round(area.x + (area.width - WIDTH) / 2);
  const y = Math.round(area.y + area.height * 0.2);

  quickAddWindow = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    x,
    y,
    frame: false,
    transparent: true,
    hasShadow: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  quickAddWindow.setAlwaysOnTop(true, 'floating');
  quickAddWindow.loadFile('quick-add.html');
  quickAddWindow.once('ready-to-show', () => {
    quickAddWindow.show();
    quickAddWindow.focus();
    quickAddWindow.webContents.send('quick-add-shown');
  });
  quickAddWindow.on('closed', () => {
    quickAddWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  const registered = globalShortcut.register('Control+-', openQuickAddWindow);
  if (!registered) {
    console.warn('[cadence] グローバルショートカット Control+- の登録に失敗しました');
  }
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

// ── データ全体 ──
ipcMain.handle('get-data', () => loadData());

ipcMain.handle('open-external', async (_, url) => {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol)) return false;
    await shell.openExternal(url);
    return true;
  } catch {
    return false;
  }
});

// ── ボード ──
ipcMain.handle('set-active-board', (_, boardId) => {
  const data = loadData();
  const board = data.boards.find(b => b.id === boardId);
  if (!board || isBoardArchived(board)) return data;
  data.activeBoardId = boardId;
  saveData(data);
  return data;
});

ipcMain.handle('add-board', (_, { name, category } = {}) => {
  const data = loadData();
  const normalizedCategory = normalizeCategory(category);
  const categoryBoards = data.boards.filter(
    b => normalizeCategory(b.category) === normalizedCategory && !isBoardArchived(b)
  );
  const maxOrder = categoryBoards.reduce((max, b) => Math.max(max, b.order ?? 0), -1);
  const board = {
    id: generateId(),
    name: name?.trim() || '新しいプロジェクト',
    category: normalizedCategory,
    order: maxOrder + 1,
    archived: false,
    columns: DEFAULT_COLUMNS.map(c => ({ ...c })),
    cards: [],
  };
  data.boards.push(board);
  data.activeBoardId = board.id;
  saveData(data);
  return data;
});

ipcMain.handle('update-board', (_, { id, name, category }) => {
  const data = loadData();
  const board = data.boards.find(b => b.id === id);
  if (!board) return data;
  if (name !== undefined && name.trim()) board.name = name.trim();
  if (category !== undefined) {
    const oldCategory = normalizeCategory(board.category);
    const newCategory = normalizeCategory(category);
    if (oldCategory !== newCategory) {
      board.category = newCategory;
      renumberCategoryOrders(data, oldCategory);
      const maxOrder = data.boards
        .filter(b => b.id !== board.id && normalizeCategory(b.category) === newCategory && !isBoardArchived(b))
        .reduce((max, b) => Math.max(max, b.order ?? 0), -1);
      board.order = maxOrder + 1;
    }
  }
  saveData(data);
  return data;
});

ipcMain.handle('move-board', (_, { id, category, order }) => {
  const data = loadData();
  moveBoard(data, id, category, order ?? 0);
  saveData(data);
  return data;
});

ipcMain.handle('delete-board', (_, id) => {
  const data = loadData();
  const target = data.boards.find(b => b.id === id);
  if (!target || isInboxBoard(target)) return data;
  const activeBoards = getNonArchivedBoards(data);
  if (!isBoardArchived(target) && activeBoards.length <= 1) return data;
  data.boards = data.boards.filter(b => b.id !== id);
  ensureActiveBoard(data);
  saveData(data);
  return data;
});

ipcMain.handle('set-board-archived', (_, { id, archived }) => {
  const data = loadData();
  const board = data.boards.find(b => b.id === id);
  if (!board || isInboxBoard(board)) return data;

  const nextArchived = Boolean(archived);
  if (nextArchived) {
    const remaining = getNonArchivedBoards(data).filter(b => b.id !== id);
    if (!remaining.length) return data;
    board.archived = true;
    board.archivedAt = new Date().toISOString();
  } else {
    board.archived = false;
    delete board.archivedAt;
    const categoryBoards = data.boards.filter(
      b => b.id !== board.id && normalizeCategory(b.category) === normalizeCategory(board.category) && !isBoardArchived(b)
    );
    board.order = categoryBoards.reduce((max, b) => Math.max(max, b.order ?? 0), -1) + 1;
  }

  ensureActiveBoard(data);
  saveData(data);
  return data;
});

// ── カード ──
ipcMain.handle('add-card', (_, { boardId, columnId, title, description, dueDate }) => {
  const data = loadData();
  if (boardId === INBOX_BOARD_ID) ensureInboxBoard(data);
  const board = getBoardById(data, boardId);
  if (!board) return data;
  const columnCards = board.cards.filter(c => c.columnId === columnId);
  const card = {
    id: generateId(),
    columnId,
    title: typeof title === 'string' ? title.trim() : '新しいタスク',
    description: description?.trim() || '',
    dueDate: dueDate || null,
    order: columnCards.length,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  board.cards.push(card);
  saveData(data);
  return data;
});

// クイック追加小窓：指定プロジェクト（無ければ Inbox）にタスクを1件追加して、
// メインウィンドウに更新を通知する。payload は文字列または { title, boardId }。
ipcMain.handle('quick-add-submit', (_, payload) => {
  const title = typeof payload === 'string' ? payload : payload?.title;
  const requestedBoardId = typeof payload === 'object' && payload ? payload.boardId : null;
  const text = typeof title === 'string' ? title.trim() : '';
  if (!text) return { ok: false };

  const data = loadData();
  ensureInboxBoard(data);
  const inbox = data.boards.find(isInboxBoard);

  let board = inbox;
  if (requestedBoardId && requestedBoardId !== INBOX_BOARD_ID) {
    const target = data.boards.find(
      b => b.id === requestedBoardId && !isInboxBoard(b) && !isBoardArchived(b)
    );
    if (target) board = target;
  }

  const columnCards = board.cards.filter(c => c.columnId === 'todo');
  board.cards.push({
    id: generateId(),
    columnId: 'todo',
    title: text,
    description: '',
    dueDate: null,
    order: columnCards.length,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  saveData(data);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('data-changed');
  }
  return { ok: true };
});

ipcMain.handle('quick-add-resize', (_, height) => {
  if (!quickAddWindow || quickAddWindow.isDestroyed()) return { ok: false };
  const h = Math.max(60, Math.min(Math.round(Number(height) || 0), 600));
  const b = quickAddWindow.getBounds();
  quickAddWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: h });
  return { ok: true };
});

ipcMain.handle('close-quick-add', (_, yieldFocus) => {
  // yieldFocus=true（Enter/Esc 等のキーボード操作で閉じる場合）は、小窓を閉じた拍子に
  // メインウィンドウが前面にせり出すのを防ぐため、アプリ全体を隠して直前に使っていた
  // アプリへフォーカスを返す。クリックで他アプリ/メインへ移った場合(blur)は false。
  if (quickAddWindow && !quickAddWindow.isDestroyed()) {
    quickAddWindow.close();
  }
  if (yieldFocus && process.platform === 'darwin') {
    app.hide();
  }
  return { ok: true };
});

ipcMain.handle('update-card', (_, { id, boardId, title, description, dueDate, columnId, order }) => {
  const data = loadData();
  const { board, card } = findCardBoard(data, id, boardId);
  if (!board || !card) return data;
  if (title !== undefined) card.title = title.trim() || card.title;
  if (description !== undefined) card.description = description;
  if (dueDate !== undefined) card.dueDate = dueDate || null;
  if (columnId !== undefined) applyCardColumnChange(card, columnId);
  if (order !== undefined) card.order = order;
  card.updatedAt = new Date().toISOString();
  saveData(data);
  return data;
});

ipcMain.handle('move-card', (_, { cardId, boardId, columnId, order }) => {
  const data = loadData();
  const { board, card } = findCardBoard(data, cardId, boardId);
  if (!board || !card) return data;

  const oldColumnId = card.columnId;
  const newColumnId = columnId;
  applyCardColumnChange(card, newColumnId);

  const siblings = board.cards
    .filter(c => c.id !== cardId && c.columnId === newColumnId)
    .sort((a, b) => a.order - b.order);

  const index = Math.max(0, Math.min(order ?? 0, siblings.length));
  siblings.splice(index, 0, card);
  siblings.forEach((item, i) => {
    item.order = i;
  });

  if (oldColumnId !== newColumnId) {
    board.cards
      .filter(c => c.columnId === oldColumnId)
      .sort((a, b) => a.order - b.order)
      .forEach((item, i) => {
        item.order = i;
      });
  }

  card.updatedAt = new Date().toISOString();
  saveData(data);
  return data;
});

ipcMain.handle('delete-card', (_, { id, boardId }) => {
  const data = loadData();
  const { board } = findCardBoard(data, id, boardId);
  if (!board) return data;
  board.cards = board.cards.filter(c => c.id !== id);
  saveData(data);
  return data;
});

// ── メモ ──
ipcMain.handle('add-memo', (_, { title, boardId } = {}) => {
  const data = loadData();
  const targetBoardId = boardId || data.activeBoardId || data.boards[0]?.id;
  const memo = {
    id: generateId(),
    boardId: targetBoardId,
    title: title?.trim() || '無題のメモ',
    content: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  data.memos.unshift(memo);
  saveData(data);
  return data;
});

ipcMain.handle('update-memo', (_, { id, title, content }) => {
  const data = loadData();
  const memo = data.memos.find(m => m.id === id);
  if (!memo) return data;
  if (title !== undefined) memo.title = title.trim() || memo.title;
  if (content !== undefined) memo.content = content;
  memo.updatedAt = new Date().toISOString();
  saveData(data);
  return data;
});

ipcMain.handle('delete-memo', (_, id) => {
  const data = loadData();
  data.memos = data.memos.filter(m => m.id !== id);
  saveData(data);
  return data;
});

// ── ルーティン ──
ipcMain.handle('add-routine', (_, { title } = {}) => {
  const data = loadData();
  const routine = {
    id: generateId(),
    title: String(title || '新しいルーティン').trim() || '新しいルーティン',
    order: data.routines.length,
    createdAt: new Date().toISOString(),
  };
  data.routines.push(routine);
  saveData(data);
  return data;
});

ipcMain.handle('update-routine', (_, { id, title }) => {
  const data = loadData();
  const routine = data.routines.find(item => item.id === id);
  if (!routine) return data;
  if (title !== undefined) {
    routine.title = String(title).trim() || routine.title;
  }
  saveData(data);
  return data;
});

ipcMain.handle('delete-routine', (_, id) => {
  const data = loadData();
  data.routines = data.routines.filter(item => item.id !== id);
  data.routines.forEach((routine, index) => {
    routine.order = index;
  });
  Object.keys(data.routineChecks).forEach(dateKey => {
    data.routineChecks[dateKey] = data.routineChecks[dateKey].filter(routineId => routineId !== id);
  });
  Object.keys(data.routineMemos || {}).forEach(dateKey => {
    if (data.routineMemos[dateKey]?.[id]) {
      delete data.routineMemos[dateKey][id];
    }
    if (data.routineMemos[dateKey] && !Object.keys(data.routineMemos[dateKey]).length) {
      delete data.routineMemos[dateKey];
    }
  });
  saveData(data);
  return data;
});

ipcMain.handle('move-routine', (_, { id, order }) => {
  const data = loadData();
  const routine = data.routines.find(item => item.id === id);
  if (!routine) return data;

  const siblings = data.routines
    .filter(item => item.id !== id)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const index = Math.max(0, Math.min(order ?? 0, siblings.length));
  siblings.splice(index, 0, routine);
  siblings.forEach((item, i) => {
    item.order = i;
  });

  saveData(data);
  return data;
});

ipcMain.handle('toggle-routine-check', (_, { id, date }) => {
  const data = loadData();
  const dateKey = String(date || '').trim();
  if (!dateKey || !data.routines.some(item => item.id === id)) return data;

  if (!Array.isArray(data.routineChecks[dateKey])) {
    data.routineChecks[dateKey] = [];
  }

  const checkedIds = data.routineChecks[dateKey];
  const index = checkedIds.indexOf(id);
  if (index === -1) checkedIds.push(id);
  else checkedIds.splice(index, 1);

  saveData(data);
  return data;
});

ipcMain.handle('update-routine-memo', (_, { id, date, memo }) => {
  const data = loadData();
  const dateKey = String(date || '').trim();
  if (!dateKey || !data.routines.some(item => item.id === id)) return data;

  if (!data.routineMemos || typeof data.routineMemos !== 'object') {
    data.routineMemos = {};
  }
  if (!data.routineMemos[dateKey] || typeof data.routineMemos[dateKey] !== 'object') {
    data.routineMemos[dateKey] = {};
  }

  const text = String(memo ?? '');
  if (text.trim()) {
    data.routineMemos[dateKey][id] = text;
  } else {
    delete data.routineMemos[dateKey][id];
    if (!Object.keys(data.routineMemos[dateKey]).length) {
      delete data.routineMemos[dateKey];
    }
  }

  saveData(data);
  return data;
});

// ── 設定・カレンダー ──
let calendarCache = { url: '', body: null, fetchedAt: 0 };
const CALENDAR_CACHE_MS = 5 * 60 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatLocalDateTime(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function isAllDayEvent(item) {
  if (item.datetype === 'date') return true;
  const start = item.start instanceof Date ? item.start : new Date(item.start);
  const end = item.end instanceof Date ? item.end : start;
  return start.getHours() === 0 && start.getMinutes() === 0
    && end.getHours() === 0 && end.getMinutes() === 0
    && (end - start) >= 24 * 60 * 60 * 1000 - 1;
}

async function fetchIcsBody(url) {
  let trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('webcal://')) {
    trimmed = `https://${trimmed.slice('webcal://'.length)}`;
  }

  const now = Date.now();
  if (calendarCache.url === trimmed && calendarCache.body && now - calendarCache.fetchedAt < CALENDAR_CACHE_MS) {
    return calendarCache.body;
  }

  const response = await fetch(trimmed);
  if (!response.ok) {
    throw new Error(`ICS の取得に失敗しました (${response.status})`);
  }

  const body = await response.text();
  calendarCache = { url: trimmed, body, fetchedAt: now };
  return body;
}

async function getCalendarEvents(icsUrl, startDate, endDate) {
  if (!icsUrl?.trim()) return [];

  const body = await fetchIcsBody(icsUrl);
  const parsed = ical.sync.parseICS(body);
  const rangeStart = new Date(`${startDate}T00:00:00`);
  const rangeEnd = new Date(`${endDate}T23:59:59`);
  const events = [];

  Object.values(parsed).forEach(item => {
    if (item.type !== 'VEVENT' || !item.start) return;

    const start = item.start instanceof Date ? item.start : new Date(item.start);
    const end = item.end instanceof Date ? item.end : start;
    if (end < rangeStart || start > rangeEnd) return;

    const allDay = isAllDayEvent(item);
    events.push({
      id: item.uid || `${item.summary || 'event'}-${start.toISOString()}`,
      title: item.summary || '(予定)',
      start: allDay
        ? `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`
        : formatLocalDateTime(start),
      end: allDay
        ? `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`
        : formatLocalDateTime(end),
      allDay,
      calendarId: 'ics',
      calendarTitle: 'ICS カレンダー',
      color: '#5fa8ff',
    });
  });

  events.sort((a, b) => a.start.localeCompare(b.start));
  return events;
}

const MAC_CALENDAR_BRIDGE = path.join(__dirname, 'native', 'fetch-calendar-events');
let macCalendarCache = { key: '', events: null, fetchedAt: 0 };
let macCalendarsCache = { items: null, fetchedAt: 0 };
const MAC_CALENDAR_CACHE_MS = 60 * 1000;
const MAC_CALENDARS_CACHE_MS = 5 * 60 * 1000;

async function runMacCalendarBridge(args) {
  await ensureMacCalendarBridge();

  let stdout = '';
  try {
    ({ stdout } = await execFileAsync(MAC_CALENDAR_BRIDGE, args, {
      maxBuffer: 10 * 1024 * 1024,
      timeout: 120000,
    }));
  } catch (err) {
    stdout = err.stdout?.toString?.() || err.stderr?.toString?.() || '';
    if (!stdout.trim()) {
      throw new Error(err.message || 'Mac カレンダーの取得に失敗しました');
    }
  }

  let parsed;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    throw new Error('Mac カレンダーからの応答を解析できませんでした');
  }

  if (parsed.error) {
    throw new Error(parsed.error);
  }

  return parsed;
}

async function ensureMacCalendarBridge() {
  if (process.platform !== 'darwin') {
    throw new Error('Mac カレンダー連携は macOS のみ利用できます');
  }
  if (!fs.existsSync(MAC_CALENDAR_BRIDGE)) {
    try {
      const { execFileSync } = require('child_process');
      execFileSync('bash', [path.join(__dirname, 'scripts', 'build-calendar-bridge.sh')], { stdio: 'pipe' });
    } catch {
      throw new Error('カレンダー連携バイナリが見つかりません。npm run build:calendar-bridge を実行してください');
    }
  }
  if (!fs.existsSync(MAC_CALENDAR_BRIDGE)) {
    throw new Error('カレンダー連携バイナリが見つかりません。npm run build:calendar-bridge を実行してください');
  }
}

async function getMacCalendarEvents(startDate, endDate) {
  const cacheKey = `${startDate}:${endDate}`;
  const now = Date.now();
  if (macCalendarCache.key === cacheKey && macCalendarCache.events && now - macCalendarCache.fetchedAt < MAC_CALENDAR_CACHE_MS) {
    return macCalendarCache.events;
  }

  const parsed = await runMacCalendarBridge([startDate, endDate]);
  const events = Array.isArray(parsed.events) ? parsed.events : [];
  macCalendarCache = { key: cacheKey, events, fetchedAt: now };
  return events;
}

async function getMacCalendars() {
  const now = Date.now();
  if (macCalendarsCache.items && now - macCalendarsCache.fetchedAt < MAC_CALENDARS_CACHE_MS) {
    return macCalendarsCache.items;
  }

  const parsed = await runMacCalendarBridge(['--list-calendars']);
  const calendars = Array.isArray(parsed.calendars) ? parsed.calendars : [];
  macCalendarsCache = { items: calendars, fetchedAt: now };
  return calendars;
}

function resolveEventDisplayColor(event, prefs) {
  const key = calendarEventKey(event);
  const highlighted = prefs.highlightedEvents.find(item => calendarEventKey(item) === key);
  if (highlighted?.color) return highlighted.color;

  const title = event.title.toLowerCase();
  for (const rule of prefs.highlightRules) {
    if (title.includes(rule.keyword.toLowerCase())) {
      return rule.color;
    }
  }
  return event.color || '#b794f6';
}

function applyCalendarPrefs(events, prefs) {
  const hiddenCalendarIds = new Set(prefs.hiddenCalendarIds);
  const hiddenKeywords = prefs.hiddenKeywords.map(keyword => keyword.toLowerCase());
  const hiddenEventKeys = new Set(prefs.hiddenEvents.map(calendarEventKey));

  return events
    .filter(event => {
      if (hiddenEventKeys.has(calendarEventKey(event))) return false;
      if (event.calendarId && hiddenCalendarIds.has(event.calendarId)) return false;
      const title = event.title.toLowerCase();
      return !hiddenKeywords.some(keyword => title.includes(keyword));
    })
    .map(event => ({
      ...event,
      displayColor: resolveEventDisplayColor(event, prefs),
    }));
}

async function getCalendarEventsForSettings(settings, startDate, endDate) {
  const source = settings?.calendarSource === 'ics' ? 'ics' : 'macos';
  const prefs = normalizeCalendarPrefs(settings?.calendarPrefs);
  let events = [];

  if (source === 'macos') {
    events = await getMacCalendarEvents(startDate, endDate);
  } else {
    events = await getCalendarEvents(settings.calendarIcsUrl, startDate, endDate);
  }

  return applyCalendarPrefs(events, prefs);
}

ipcMain.handle('update-settings', (_, settings = {}) => {
  const data = loadData();
  if (settings.calendarSource !== undefined) {
    data.settings.calendarSource = settings.calendarSource === 'ics' ? 'ics' : 'macos';
    macCalendarCache = { key: '', events: null, fetchedAt: 0 };
    macCalendarsCache = { items: null, fetchedAt: 0 };
  }
  if (settings.calendarIcsUrl !== undefined) {
    data.settings.calendarIcsUrl = String(settings.calendarIcsUrl).trim();
    calendarCache = { url: '', body: null, fetchedAt: 0 };
  }
  if (settings.calendarPrefs !== undefined) {
    data.settings.calendarPrefs = normalizeCalendarPrefs({
      ...data.settings.calendarPrefs,
      ...settings.calendarPrefs,
    });
    macCalendarCache = { key: '', events: null, fetchedAt: 0 };
  }
  saveData(data);
  return data;
});

ipcMain.handle('hide-calendar-event', (_, eventMeta = {}) => {
  const data = loadData();
  const prefs = normalizeCalendarPrefs(data.settings.calendarPrefs);
  const entry = {
    id: String(eventMeta.id || ''),
    start: String(eventMeta.start || ''),
    title: String(eventMeta.title || '(予定)').trim() || '(予定)',
  };
  if (!entry.id || !entry.start) return data;

  const key = calendarEventKey(entry);
  if (!prefs.hiddenEvents.some(item => calendarEventKey(item) === key)) {
    prefs.hiddenEvents.push(entry);
  }

  data.settings.calendarPrefs = prefs;
  saveData(data);
  return data;
});

ipcMain.handle('unhide-calendar-event', (_, eventMeta = {}) => {
  const data = loadData();
  const prefs = normalizeCalendarPrefs(data.settings.calendarPrefs);
  const key = calendarEventKey({
    id: String(eventMeta.id || ''),
    start: String(eventMeta.start || ''),
  });

  prefs.hiddenEvents = prefs.hiddenEvents.filter(item => calendarEventKey(item) !== key);
  data.settings.calendarPrefs = prefs;
  saveData(data);
  return data;
});

ipcMain.handle('set-calendar-event-highlight', (_, eventMeta = {}) => {
  const data = loadData();
  const prefs = normalizeCalendarPrefs(data.settings.calendarPrefs);
  const entry = {
    id: String(eventMeta.id || ''),
    start: String(eventMeta.start || ''),
    title: String(eventMeta.title || '(予定)').trim() || '(予定)',
    color: EVENT_HIGHLIGHT_COLOR,
  };
  if (!entry.id || !entry.start) return data;

  const key = calendarEventKey(entry);
  prefs.highlightedEvents = prefs.highlightedEvents.filter(item => calendarEventKey(item) !== key);
  if (eventMeta.color && String(eventMeta.color).trim()) {
    prefs.highlightedEvents.push(entry);
  }

  data.settings.calendarPrefs = prefs;
  saveData(data);
  return data;
});

ipcMain.handle('get-calendars', async () => {
  try {
    const data = loadData();
    if (data.settings.calendarSource !== 'macos' || process.platform !== 'darwin') {
      return { calendars: [], error: null };
    }
    const calendars = await getMacCalendars();
    return { calendars, error: null };
  } catch (err) {
    return { calendars: [], error: err.message || 'カレンダー一覧の取得に失敗しました' };
  }
});

ipcMain.handle('get-calendar-events', async (_, { startDate, endDate }) => {
  try {
    const data = loadData();
    const events = await getCalendarEventsForSettings(data.settings, startDate, endDate);
    return { events, error: null };
  } catch (err) {
    return { events: [], error: err.message || 'カレンダーの取得に失敗しました' };
  }
});
