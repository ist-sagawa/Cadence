let data = null;
let currentTab = 'tasks';
let weekAnchor = startOfWeek(new Date());
let activeMemoId = null;
let editingBoardId = null;
let defaultBoardCategory = 'client';
let dragCardId = null;
let dragWeekTask = null;
let dragBoardId = null;
let dragRoutineId = null;
let inlineEditingCardId = null;

const PROJECT_CATEGORIES = [
  { id: 'client', label: 'Client' },
  { id: 'internal', label: 'Internal' },
  { id: 'personal', label: 'Personal' },
];

const COLUMN_LABELS = { todo: 'Todo', doing: 'Doing', done: 'Done' };
const COLUMN_ORDER = { todo: 0, doing: 1, done: 2 };
const WEEKDAY_LABELS = ['月', '火', '水', '木', '金', '土', '日'];
const INBOX_BOARD_ID = '__inbox__';

const boardList = document.getElementById('boardList');
const allTasksNav = document.getElementById('allTasksNav');
const weekNav = document.getElementById('weekNav');
const routineNav = document.getElementById('routineNav');
const boardTitle = document.getElementById('boardTitle');
const boardCategoryBadge = document.getElementById('boardCategoryBadge');
const boardMeta = document.getElementById('boardMeta');
const kanban = document.getElementById('kanban');
const allTasksPanel = document.getElementById('allTasksPanel');
const allTasksList = document.getElementById('allTasksList');
const routinePanel = document.getElementById('routinePanel');
const routineList = document.getElementById('routineList');
const routineDateLabel = document.getElementById('routineDateLabel');
const routineProgressLabel = document.getElementById('routineProgressLabel');
const routineAddForm = document.getElementById('routineAddForm');
const routineAddInput = document.getElementById('routineAddInput');
const allTasksCategoryFilter = document.getElementById('allTasksCategoryFilter');
const allTasksStatusFilter = document.getElementById('allTasksStatusFilter');
const allTasksAddForm = document.getElementById('allTasksAddForm');
const allTasksAddInput = document.getElementById('allTasksAddInput');
const weekPanel = document.getElementById('weekPanel');
const weekGrid = document.getElementById('weekGrid');
const weekRangeLabel = document.getElementById('weekRangeLabel');
const weekCalendarStatus = document.getElementById('weekCalendarStatus');
const weekUnscheduledTasks = document.getElementById('weekUnscheduledTasks');
const weekUnscheduledCount = document.getElementById('weekUnscheduledCount');
const calendarModal = document.getElementById('calendarModal');
const calendarIcsInput = document.getElementById('calendarIcsInput');
const calendarSourceMac = document.getElementById('calendarSourceMac');
const calendarSourceIcs = document.getElementById('calendarSourceIcs');
const calendarIcsField = document.getElementById('calendarIcsField');
const calendarMacHint = document.getElementById('calendarMacHint');
const calendarFilterSection = document.getElementById('calendarFilterSection');
const calendarList = document.getElementById('calendarList');
const calendarHiddenKeywords = document.getElementById('calendarHiddenKeywords');
const calendarHighlightRules = document.getElementById('calendarHighlightRules');
const hiddenEventsList = document.getElementById('hiddenEventsList');
const highlightedEventsList = document.getElementById('highlightedEventsList');

const EVENT_HIGHLIGHT_COLOR = '#e74c3c';
const taskPanel = document.getElementById('taskPanel');
const taskActions = document.getElementById('taskActions');

let memoSaveTimer = null;
const memoEditorHost = document.getElementById('memoEditorHost');
const memoMeta = document.getElementById('memoMeta');

let vditor = null;
let vditorMemoId = null;
let vditorReady = false;
let vditorInitToken = 0;

function isImeComposing(e) {
  return e.isComposing || e.keyCode === 229;
}

function bindEnterWithImeGuard(element, handler) {
  let suppressEnter = false;
  element.addEventListener('compositionend', () => {
    suppressEnter = true;
    setTimeout(() => { suppressEnter = false; }, 150);
  });
  element.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    if (isImeComposing(e) || suppressEnter) {
      if (suppressEnter) suppressEnter = false;
      return;
    }
    e.preventDefault();
    handler(e);
  });
}

function bindMemoEditorImeGuard(element) {
  let suppressEnter = false;
  element.addEventListener('compositionend', () => {
    suppressEnter = true;
    setTimeout(() => { suppressEnter = false; }, 150);
  }, true);
  element.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (isImeComposing(e) || suppressEnter) {
      if (suppressEnter) suppressEnter = false;
      e.stopImmediatePropagation();
    }
  }, true);
}

const boardModal = document.getElementById('boardModal');
const boardModalTitle = document.getElementById('boardModalTitle');
const boardNameInput = document.getElementById('boardNameInput');
const boardCategorySelect = document.getElementById('boardCategorySelect');
const deleteBoardBtn = document.getElementById('deleteBoardBtn');
const archiveBoardBtn = document.getElementById('archiveBoardBtn');
const restoreBoardBtn = document.getElementById('restoreBoardBtn');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function toDateStr(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getWeekDayStrings(weekStart) {
  return Array.from({ length: 7 }, (_, i) => toDateStr(addDays(weekStart, i)));
}

function formatWeekRange(start, end) {
  return `${start.getFullYear()}/${start.getMonth() + 1}/${start.getDate()} – ${end.getMonth() + 1}/${end.getDate()}`;
}

function formatDayHeading(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function eventOccursOnDay(event, dayStr) {
  const startDay = event.start.slice(0, 10);
  const endDay = event.end.slice(0, 10);
  if (event.allDay) {
    return dayStr >= startDay && dayStr < endDay;
  }
  return dayStr === startDay;
}

function formatCalendarEventLabel(event) {
  if (event.allDay) return event.title;
  return `${event.start.slice(11, 16)} ${event.title}`;
}

function hexToRgba(hex, alpha) {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) return `rgba(183, 148, 246, ${alpha})`;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyWeekEventStyle(element, color) {
  const resolved = color || '#6366f1';
  element.style.background = hexToRgba(resolved, 0.1);
  element.style.borderColor = hexToRgba(resolved, 0.28);
  element.style.color = '#1a1d24';
}

function parseHighlightRulesText(text) {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.split(',')[0].trim())
    .filter(Boolean)
    .map(keyword => ({ keyword, color: EVENT_HIGHLIGHT_COLOR }));
}

function formatHighlightRulesText(rules = []) {
  return rules
    .map(rule => rule.keyword)
    .join('\n');
}

function parseHiddenKeywordsText(text) {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
}

function formatHiddenEventWhen(start) {
  if (!start) return '';
  if (start.length <= 10) return start.slice(5).replace('-', '/');
  return `${start.slice(5, 10).replace('-', '/')} ${start.slice(11, 16)}`;
}

function getCalendarPrefsFromModal() {
  const hiddenCalendarIds = [...calendarList.querySelectorAll('input[type="checkbox"][data-calendar-id]')]
    .filter(input => !input.checked)
    .map(input => input.dataset.calendarId);

  return {
    hiddenCalendarIds,
    hiddenKeywords: parseHiddenKeywordsText(calendarHiddenKeywords.value),
    highlightRules: parseHighlightRulesText(calendarHighlightRules.value),
    hiddenEvents: data.settings?.calendarPrefs?.hiddenEvents || [],
    highlightedEvents: data.settings?.calendarPrefs?.highlightedEvents || [],
  };
}

function getEventHighlightEntry(event) {
  const key = `${event.id}::${event.start}`;
  return (data.settings?.calendarPrefs?.highlightedEvents || [])
    .find(item => `${item.id}::${item.start}` === key);
}

function renderHiddenEventsList() {
  const hiddenEvents = data.settings?.calendarPrefs?.hiddenEvents || [];
  hiddenEventsList.innerHTML = '';

  if (!hiddenEvents.length) {
    hiddenEventsList.innerHTML = '<p class="field-hint">非表示の予定はありません。</p>';
    return;
  }

  hiddenEvents
    .slice()
    .sort((a, b) => b.start.localeCompare(a.start))
    .forEach(event => {
      const row = document.createElement('div');
      row.className = 'hidden-event-item';
      row.innerHTML = `
        <div class="hidden-event-main">
          <span class="hidden-event-title">${escapeHtml(event.title)}</span>
          <span class="hidden-event-meta">${escapeHtml(formatHiddenEventWhen(event.start))}</span>
        </div>
        <button class="ghost-btn hidden-event-restore" type="button">表示に戻す</button>
      `;
      row.querySelector('.hidden-event-restore').addEventListener('click', async () => {
        data = await window.api.unhideCalendarEvent({ id: event.id, start: event.start });
        renderHiddenEventsList();
        if (currentTab === 'week') renderWeekView();
      });
      hiddenEventsList.appendChild(row);
    });
}

function renderHighlightedEventsList() {
  const highlightedEvents = data.settings?.calendarPrefs?.highlightedEvents || [];
  highlightedEventsList.innerHTML = '';

  if (!highlightedEvents.length) {
    highlightedEventsList.innerHTML = '<p class="field-hint">色付きの予定はありません。</p>';
    return;
  }

  highlightedEvents
    .slice()
    .sort((a, b) => b.start.localeCompare(a.start))
    .forEach(event => {
      const row = document.createElement('div');
      row.className = 'hidden-event-item';
      row.innerHTML = `
        <div class="hidden-event-main">
          <span class="hidden-event-title">
            <span class="highlighted-event-swatch" style="background:${escapeHtml(event.color)}"></span>
            ${escapeHtml(event.title)}
          </span>
          <span class="hidden-event-meta">${escapeHtml(formatHiddenEventWhen(event.start))}</span>
        </div>
        <button class="ghost-btn hidden-event-restore" type="button">色を解除</button>
      `;
      row.querySelector('.hidden-event-restore').addEventListener('click', async () => {
        data = await window.api.setCalendarEventHighlight({
          id: event.id,
          start: event.start,
          title: event.title,
          color: '',
        });
        renderHighlightedEventsList();
        if (currentTab === 'week') renderWeekView();
      });
      highlightedEventsList.appendChild(row);
    });
}

async function hideWeekEvent(event) {
  data = await window.api.hideCalendarEvent({
    id: event.id,
    start: event.start,
    title: event.title,
  });
  if (currentTab === 'week') renderWeekView();
}

async function setWeekEventHighlight(event, color) {
  data = await window.api.setCalendarEventHighlight({
    id: event.id,
    start: event.start,
    title: event.title,
    color: color || '',
  });
  if (currentTab === 'week') renderWeekView();
}

function createWeekEventElement(event) {
  const highlightEntry = getEventHighlightEntry(event);
  const isHighlighted = Boolean(highlightEntry?.color);

  const item = document.createElement('div');
  item.className = `week-event-item${event.allDay ? ' is-all-day' : ''}${isHighlighted ? ' is-highlighted' : ''}`;

  const label = document.createElement('div');
  label.className = `week-event${event.allDay ? ' is-all-day' : ''}`;
  label.textContent = formatCalendarEventLabel(event);
  applyWeekEventStyle(label, event.displayColor || event.color);

  const actions = document.createElement('div');
  actions.className = 'week-event-actions';

  const highlightBtn = document.createElement('button');
  highlightBtn.type = 'button';
  highlightBtn.className = `week-event-color-btn${isHighlighted ? ' is-active' : ''}`;
  highlightBtn.style.setProperty('--swatch', EVENT_HIGHLIGHT_COLOR);
  highlightBtn.title = isHighlighted ? '強調を解除' : '赤で強調';
  highlightBtn.setAttribute('aria-label', isHighlighted ? '強調を解除' : '赤で強調');
  highlightBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await setWeekEventHighlight(event, isHighlighted ? '' : EVENT_HIGHLIGHT_COLOR);
  });

  const hideBtn = document.createElement('button');
  hideBtn.type = 'button';
  hideBtn.className = 'week-event-hide';
  hideBtn.title = 'この予定を非表示';
  hideBtn.setAttribute('aria-label', 'この予定を非表示');
  hideBtn.textContent = '×';
  hideBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    await hideWeekEvent(event);
  });

  actions.appendChild(highlightBtn);
  actions.appendChild(hideBtn);
  item.appendChild(label);
  item.appendChild(actions);
  return item;
}

async function renderCalendarList() {
  const useIcs = calendarSourceIcs.checked;
  calendarFilterSection.classList.toggle('hidden', useIcs);

  if (useIcs) return;

  calendarList.innerHTML = '<p class="field-hint">読み込み中…</p>';
  const { calendars, error } = await window.api.getCalendars();
  if (error) {
    calendarList.innerHTML = `<p class="field-hint is-error">${escapeHtml(error)}</p>`;
    return;
  }

  if (!calendars.length) {
    calendarList.innerHTML = '<p class="field-hint">表示できるカレンダーがありません。</p>';
    return;
  }

  const hiddenIds = new Set(data.settings?.calendarPrefs?.hiddenCalendarIds || []);
  calendarList.innerHTML = '';

  calendars.forEach(calendar => {
    const label = document.createElement('label');
    label.className = 'calendar-list-item';
    label.innerHTML = `
      <input type="checkbox" data-calendar-id="${escapeHtml(calendar.id)}" ${hiddenIds.has(calendar.id) ? '' : 'checked'} />
      <span class="calendar-color-dot" style="background:${escapeHtml(calendar.color)}"></span>
      <span class="calendar-list-title">${escapeHtml(calendar.title)}</span>
    `;
    calendarList.appendChild(label);
  });
}

function clearWeekTaskDropIndicators() {
  document.querySelectorAll('.week-tasks.drag-over').forEach(el => {
    el.classList.remove('drag-over');
  });
  document.querySelectorAll('.week-task.dragging').forEach(el => {
    el.classList.remove('dragging');
  });
}

async function setWeekTaskStatus(task, columnId) {
  if (!task || task.columnId === columnId) return;
  data = await window.api.updateCard({
    id: task.id,
    boardId: task.boardId,
    columnId,
  });
  renderWeekView();
}

function bindWeekTaskDropZone(container, dueDate) {
  container.ondragover = (e) => {
    if (!dragWeekTask) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearWeekTaskDropIndicators();
    container.classList.add('drag-over');
  };
  container.ondragleave = (e) => {
    if (!container.contains(e.relatedTarget)) {
      container.classList.remove('drag-over');
    }
  };
  container.ondrop = async (e) => {
    e.preventDefault();
    if (!dragWeekTask) return;

    const { cardId, boardId } = dragWeekTask;
    dragWeekTask = null;
    clearWeekTaskDropIndicators();

    const task = getAllTaskItems().find(item => item.id === cardId && item.boardId === boardId);
    if (!task) return;

    const nextDueDate = dueDate ?? null;
    if ((task.dueDate || null) === nextDueDate) return;

    data = await window.api.updateCard({
      id: cardId,
      boardId,
      dueDate: nextDueDate,
    });
    renderWeekView();
  };
}

function getTaskCompletedDay(task) {
  if (task.columnId !== 'done' || !task.completedAt) return null;
  return task.completedAt.slice(0, 10);
}

function createWeekCompletedTaskElement(task) {
  const el = document.createElement('div');
  el.className = 'week-task week-task-completed is-done';
  el.innerHTML = `
    <div class="week-task-body">
      <span class="week-task-title">${escapeHtml(task.title)}</span>
      <span class="week-task-meta">${escapeHtml(task.boardName)}</span>
    </div>
  `;

  el.querySelector('.week-task-body').addEventListener('click', async () => {
    data = await window.api.setActiveBoard(task.boardId);
    syncActiveMemo();
    setTab('tasks');
  });

  return el;
}

function fillWeekCompletedContainer(container, tasks, emptyText) {
  container.replaceChildren();

  if (!tasks.length) {
    const empty = document.createElement('p');
    empty.className = 'week-empty';
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }

  tasks.forEach(task => container.appendChild(createWeekCompletedTaskElement(task)));
}

function createWeekTaskElement(task) {
  const el = document.createElement('div');
  el.className = `week-task status-${task.columnId}`;
  el.draggable = true;
  el.dataset.cardId = task.id;
  el.dataset.boardId = task.boardId;
  el.innerHTML = `
    <div class="week-task-body">
      <span class="week-task-title">${escapeHtml(task.title)}</span>
      <span class="week-task-meta">${escapeHtml(task.boardName)}</span>
    </div>
    <button type="button" class="week-task-status status-badge column-${task.columnId}" title="Click to change status">
      ${COLUMN_LABELS[task.columnId] || task.columnId}
    </button>
  `;

  el.addEventListener('dragstart', (e) => {
    if (e.target.closest('.week-task-status')) {
      e.preventDefault();
      return;
    }
    dragWeekTask = { cardId: task.id, boardId: task.boardId };
    el.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
  });
  el.addEventListener('dragend', () => {
    dragWeekTask = null;
    clearWeekTaskDropIndicators();
  });

  el.querySelector('.week-task-body').addEventListener('click', async () => {
    data = await window.api.setActiveBoard(task.boardId);
    syncActiveMemo();
    setTab('tasks');
  });

  el.querySelector('.week-task-status').addEventListener('click', async (e) => {
    e.stopPropagation();
    const next = { todo: 'doing', doing: 'done', done: 'todo' };
    await setWeekTaskStatus(task, next[task.columnId] || 'todo');
  });

  return el;
}

function fillWeekTaskContainer(container, tasks, dueDate, emptyText) {
  container.replaceChildren();
  bindWeekTaskDropZone(container, dueDate);

  if (!tasks.length) {
    const empty = document.createElement('p');
    empty.className = 'week-empty';
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }

  tasks.forEach(task => container.appendChild(createWeekTaskElement(task)));
}

function sortWeekTasks(a, b) {
  const colDiff = (COLUMN_ORDER[a.columnId] ?? 9) - (COLUMN_ORDER[b.columnId] ?? 9);
  if (colDiff !== 0) return colDiff;
  return a.title.localeCompare(b.title, 'ja');
}

function getActiveBoard() {
  const board = data.boards.find(b => b.id === data.activeBoardId);
  if (board && !isBoardArchived(board)) return board;
  return getActiveBoards()[0] || null;
}

function getActiveBoards() {
  return data.boards.filter(board => !isBoardArchived(board) && board.id !== INBOX_BOARD_ID);
}

function isBoardArchived(board) {
  return Boolean(board?.archived);
}

function getArchivedBoards() {
  return data.boards
    .filter(board => isBoardArchived(board))
    .sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''));
}

function getBoardMemos() {
  const boardId = getActiveBoard()?.id;
  return data.memos.filter(m => m.boardId === boardId);
}

function categoryLabel(categoryId) {
  return PROJECT_CATEGORIES.find(c => c.id === categoryId)?.label || 'Personal';
}

function normalizeCategory(categoryId) {
  return PROJECT_CATEGORIES.some(c => c.id === categoryId) ? categoryId : 'personal';
}

function getBoardsByCategory(categoryId) {
  return data.boards
    .filter(b => !isBoardArchived(b) && normalizeCategory(b.category) === categoryId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function clearBoardDropIndicators() {
  document.querySelectorAll('.board-item.drop-before, .board-item.drop-after').forEach(el => {
    el.classList.remove('drop-before', 'drop-after');
  });
  document.querySelectorAll('.board-group-items.drag-over').forEach(el => {
    el.classList.remove('drag-over');
  });
}

function wouldOrderChange(items, itemId, targetIndex) {
  const ids = items.map(item => item.id);
  const from = ids.indexOf(itemId);
  if (from === -1) return true;
  const next = items.filter(item => item.id !== itemId);
  next.splice(targetIndex, 0, items[from]);
  return ids.join() !== next.map(item => item.id).join();
}

function getBoardDropIndex(itemsEl, clientY, excludeBoardId) {
  const items = [...itemsEl.querySelectorAll('.board-item')].filter(
    el => el.dataset.boardId !== excludeBoardId
  );
  if (!items.length) return 0;

  for (let i = 0; i < items.length; i++) {
    const rect = items[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) return i;
  }
  return items.length;
}

function updateBoardDropIndicator(itemsEl, clientY, excludeBoardId) {
  clearBoardDropIndicators();
  itemsEl.classList.add('drag-over');

  const items = [...itemsEl.querySelectorAll('.board-item')].filter(
    el => el.dataset.boardId !== excludeBoardId
  );
  if (!items.length) return;

  for (const item of items) {
    const rect = item.getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      item.classList.add('drop-before');
      return;
    }
  }
  items[items.length - 1].classList.add('drop-after');
}

function clearCardDropIndicators() {
  document.querySelectorAll('.card.drop-before, .card.drop-after').forEach(el => {
    el.classList.remove('drop-before', 'drop-after');
  });
  document.querySelectorAll('.column-body.drag-over').forEach(el => {
    el.classList.remove('drag-over');
  });
}

function getCardDropIndex(bodyEl, clientY, excludeCardId) {
  const items = [...bodyEl.querySelectorAll('.card')].filter(
    el => el.dataset.cardId !== excludeCardId
  );
  if (!items.length) return 0;

  for (let i = 0; i < items.length; i++) {
    const rect = items[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) return i;
  }
  return items.length;
}

function updateCardDropIndicator(bodyEl, clientY, excludeCardId) {
  clearCardDropIndicators();
  bodyEl.classList.add('drag-over');

  const items = [...bodyEl.querySelectorAll('.card')].filter(
    el => el.dataset.cardId !== excludeCardId
  );
  if (!items.length) return;

  for (const item of items) {
    const rect = item.getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      item.classList.add('drop-before');
      return;
    }
  }
  items[items.length - 1].classList.add('drop-after');
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function isTaskDone(taskOrCard) {
  return taskOrCard?.columnId === 'done';
}

function dueStatus(dueDate) {
  if (!dueDate) return 'none';
  const today = todayStr();
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return 'future';
}

function dueLabel(dueDate) {
  if (!dueDate) return '期限なし';
  const status = dueStatus(dueDate);
  const prefix = status === 'overdue' ? '期限切れ ' : status === 'today' ? '今日 ' : '';
  return prefix + formatDate(dueDate);
}

let activeDatePicker = null;

function closeActiveDatePicker() {
  if (activeDatePicker) {
    activeDatePicker.close();
    activeDatePicker = null;
  }
}

const CALENDAR_WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function getTodayParts() {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
}

function parseISODate(str) {
  if (!str) return null;
  const [y, m, d] = str.split('-').map(Number);
  if (!y || !m || !d) return null;
  return { y, m: m - 1, d };
}

function toISODate(y, monthIndex, day) {
  return `${y}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function buildMonthGrid(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function positionDatePickerPopover(trigger, popover) {
  const rect = trigger.getBoundingClientRect();
  const width = 248;
  popover.style.position = 'fixed';
  popover.style.top = `${rect.bottom + 6}px`;
  popover.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
  popover.style.width = `${width}px`;
}

function createDatePicker({ value = '', onChange } = {}) {
  let selectedDate = value || '';
  const initial = parseISODate(selectedDate) || getTodayParts();
  let viewYear = initial.y;
  let viewMonth = initial.m;

  const root = document.createElement('div');
  root.className = 'date-picker';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'date-picker-trigger';

  const popover = document.createElement('div');
  popover.className = 'date-picker-popover hidden';

  const notifyChange = () => {
    onChange?.(selectedDate || null);
  };

  const renderTrigger = () => {
    trigger.className = `date-picker-trigger due-badge ${dueStatus(selectedDate)}`;
    trigger.textContent = dueLabel(selectedDate);
  };

  const renderCalendar = () => {
    popover.innerHTML = `
      <div class="date-picker-header">
        <button class="date-picker-nav" type="button" data-nav="-1" aria-label="前の月">‹</button>
        <span class="date-picker-title">${viewYear}年 ${viewMonth + 1}月</span>
        <button class="date-picker-nav" type="button" data-nav="1" aria-label="次の月">›</button>
      </div>
      <div class="date-picker-weekdays">
        ${CALENDAR_WEEKDAYS.map(day => `<span>${day}</span>`).join('')}
      </div>
      <div class="date-picker-grid"></div>
      <button class="date-picker-clear" type="button">期限をクリア</button>
    `;

    const grid = popover.querySelector('.date-picker-grid');
    const today = getTodayParts();
    const selected = parseISODate(selectedDate);

    buildMonthGrid(viewYear, viewMonth).forEach(day => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'date-picker-day';
      if (!day) {
        cell.classList.add('is-empty');
        cell.disabled = true;
        cell.textContent = '';
      } else {
        cell.textContent = String(day);
        const iso = toISODate(viewYear, viewMonth, day);
        if (selected && selected.y === viewYear && selected.m === viewMonth && selected.d === day) {
          cell.classList.add('is-selected');
        }
        if (today.y === viewYear && today.m === viewMonth && today.d === day) {
          cell.classList.add('is-today');
        }
        cell.dataset.date = iso;
      }
      grid.appendChild(cell);
    });

    popover.querySelector('[data-nav="-1"]').addEventListener('click', (e) => {
      e.stopPropagation();
      viewMonth -= 1;
      if (viewMonth < 0) {
        viewMonth = 11;
        viewYear -= 1;
      }
      renderCalendar();
    });

    popover.querySelector('[data-nav="1"]').addEventListener('click', (e) => {
      e.stopPropagation();
      viewMonth += 1;
      if (viewMonth > 11) {
        viewMonth = 0;
        viewYear += 1;
      }
      renderCalendar();
    });

    popover.querySelector('.date-picker-clear').addEventListener('click', (e) => {
      e.stopPropagation();
      selectedDate = '';
      renderTrigger();
      close();
      notifyChange();
    });

    grid.querySelectorAll('.date-picker-day:not(.is-empty)').forEach(cell => {
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedDate = cell.dataset.date;
        renderTrigger();
        close();
        notifyChange();
      });
    });
  };

  const close = () => {
    popover.classList.add('hidden');
    if (popover.parentElement === document.body) {
      root.appendChild(popover);
    }
    if (activeDatePicker?.close === close) activeDatePicker = null;
  };

  const open = () => {
    closeActiveDatePicker();
    activeDatePicker = { close };
    document.body.appendChild(popover);
    positionDatePickerPopover(trigger, popover);
    popover.classList.remove('hidden');
    renderCalendar();
  };

  trigger.addEventListener('mousedown', (e) => e.preventDefault());
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (popover.classList.contains('hidden')) open();
    else close();
  });

  popover.addEventListener('mousedown', (e) => e.preventDefault());
  popover.addEventListener('click', (e) => e.stopPropagation());
  root.addEventListener('click', (e) => e.stopPropagation());

  root.appendChild(trigger);
  root.appendChild(popover);
  renderTrigger();

  return {
    root,
    getValue: () => selectedDate || null,
    close,
  };
}

function bindInlineTitleEdit(titleEl, item, onSaved) {
  titleEl.classList.add('is-editable');
  titleEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (titleEl.querySelector('input')) return;

    const input = document.createElement('input');
    input.className = 'inline-title-input';
    input.value = item.title;
    titleEl.textContent = '';
    titleEl.appendChild(input);
    input.focus();
    input.select();

    const save = async () => {
      const title = input.value.trim();
      if (!title) {
        onSaved(null);
        return;
      }
      await onSaved(title);
    };

    input.addEventListener('blur', save);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSaved(null);
        return;
      }
      if (e.key === 'Enter' && !isImeComposing(e)) {
        e.preventDefault();
        input.blur();
      }
    });
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function destroyVditor() {
  if (vditor) {
    try { vditor.destroy(); } catch {}
    vditor = null;
    vditorMemoId = null;
    vditorReady = false;
  }
  if (memoEditorHost) memoEditorHost.innerHTML = '';
}

function showMemoEmptyState(message) {
  const state = document.getElementById('memoEmptyState');
  destroyVditor();
  state.textContent = message;
  state.classList.remove('hidden');
  memoEditorHost.classList.add('hidden');
}

function hideMemoEmptyState() {
  document.getElementById('memoEmptyState').classList.add('hidden');
  memoEditorHost.classList.remove('hidden');
}

function getMemoContent() {
  if (!vditor || !vditorReady) return '';
  return vditor.getValue();
}

function openMemoLink(url) {
  if (!url) return;
  window.api.openExternal(url);
}

function bindMemoLinkClick() {
  memoEditorHost.addEventListener('click', (e) => {
    const anchor = e.target.closest('a');
    if (!anchor || !memoEditorHost.contains(anchor)) return;

    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#')) return;

    const expanded = anchor.closest('.vditor-ir__node--expand');
    if (expanded) return;

    e.preventDefault();
    e.stopPropagation();
    openMemoLink(href);
  });
}

function mountVditor(memo) {
  if (typeof Vditor === 'undefined') {
    showMemoEmptyState('エディタの読み込みに失敗しました。');
    return;
  }

  hideMemoEmptyState();
  const token = ++vditorInitToken;
  const content = memo?.content || '';
  const nextMemoId = memo?.id || null;

  if (vditor && vditorReady && vditorMemoId === nextMemoId) {
    return;
  }

  destroyVditor();

  vditor = new Vditor('memoEditorHost', {
    cdn: 'node_modules/vditor',
    mode: 'ir',
    lang: 'ja_JP',
    theme: 'classic',
    height: '100%',
    value: content,
    placeholder: 'Markdown で記入…',
    cache: { enable: false },
    counter: { enable: false },
    outline: { enable: false },
    resize: { enable: false },
    toolbar: [],
    link: {
      isOpen: true,
      click: (linkElement) => {
        const url = linkElement?.textContent?.trim();
        if (url) openMemoLink(url);
      },
    },
    preview: {
      markdown: {
        toc: false,
        gfmAutoLink: true,
      },
      theme: { current: 'light' },
    },
    input: async () => {
      if (!activeMemoId) {
        await ensureActiveMemo();
        vditorMemoId = activeMemoId;
      }
      scheduleMemoSave();
    },
    focus: async () => {
      if (!activeMemoId) {
        await ensureActiveMemo();
        vditorMemoId = activeMemoId;
      }
    },
    after: () => {
      if (token !== vditorInitToken) return;
      vditorReady = true;
      vditorMemoId = nextMemoId || activeMemoId;
    },
  });
}

function getAllTaskItems() {
  const items = [];
  data.boards.filter(board => !isBoardArchived(board)).forEach(board => {
    const inbox = board.id === INBOX_BOARD_ID;
    board.cards.forEach(card => {
      items.push({
        ...card,
        boardId: board.id,
        boardName: inbox ? 'Inbox' : board.name,
        boardCategory: inbox ? 'inbox' : normalizeCategory(board.category),
        isInbox: inbox,
      });
    });
  });
  return items;
}

function formatRoutineDateHeading(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${weekdays[d.getDay()]}）`;
}

function getRoutineChecksForDate(dateStr) {
  return new Set(data?.routineChecks?.[dateStr] || []);
}

function isRoutineChecked(routineId, dateStr = todayStr()) {
  return getRoutineChecksForDate(dateStr).has(routineId);
}

function getRoutineMemo(routineId, dateStr = todayStr()) {
  return data?.routineMemos?.[dateStr]?.[routineId] || '';
}

function bindRoutineMemoInput(textarea, routineId, dateStr) {
  let saveTimer = null;

  const saveMemo = async () => {
    clearTimeout(saveTimer);
    data = await window.api.updateRoutineMemo({
      id: routineId,
      date: dateStr,
      memo: textarea.value,
    });
  };

  textarea.addEventListener('input', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveMemo, 400);
  });
  textarea.addEventListener('blur', saveMemo);
}

function clearRoutineDropIndicators() {
  document.querySelectorAll('.routine-item.drop-before, .routine-item.drop-after').forEach(el => {
    el.classList.remove('drop-before', 'drop-after');
  });
  routineList.classList.remove('drag-over');
}

function getRoutineDropIndex(listEl, clientY, excludeRoutineId) {
  const items = [...listEl.querySelectorAll('.routine-item')].filter(
    el => el.dataset.routineId !== excludeRoutineId
  );
  if (!items.length) return 0;

  for (let i = 0; i < items.length; i++) {
    const rect = items[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) return i;
  }
  return items.length;
}

function updateRoutineDropIndicator(listEl, clientY, excludeRoutineId) {
  clearRoutineDropIndicators();
  listEl.classList.add('drag-over');

  const items = [...listEl.querySelectorAll('.routine-item')].filter(
    el => el.dataset.routineId !== excludeRoutineId
  );
  if (!items.length) return;

  for (const item of items) {
    const rect = item.getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      item.classList.add('drop-before');
      return;
    }
  }
  items[items.length - 1].classList.add('drop-after');
}

function bindRoutineListDnD() {
  if (routineList.dataset.dndBound) return;
  routineList.dataset.dndBound = '1';

  routineList.addEventListener('dragover', (e) => {
    if (!dragRoutineId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    updateRoutineDropIndicator(routineList, e.clientY, dragRoutineId);
  });

  routineList.addEventListener('dragleave', (e) => {
    if (!routineList.contains(e.relatedTarget)) {
      clearRoutineDropIndicators();
    }
  });

  routineList.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (!dragRoutineId) return;

    const routineId = dragRoutineId;
    const targetIndex = getRoutineDropIndex(routineList, e.clientY, routineId);
    dragRoutineId = null;
    clearRoutineDropIndicators();

    const routines = (data.routines || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!wouldOrderChange(routines, routineId, targetIndex)) return;

    data = await window.api.moveRoutine({ id: routineId, order: targetIndex });
    renderRoutineView();
  });
}

function renderRoutineHeader() {
  const today = todayStr();
  const routines = data.routines || [];
  const checkedCount = routines.filter(routine => isRoutineChecked(routine.id, today)).length;

  boardTitle.textContent = 'Routine';
  boardCategoryBadge.classList.add('hidden');
  boardMeta.textContent = 'プロジェクトとは独立した毎日のチェックリスト';
  routineDateLabel.textContent = formatRoutineDateHeading(today);
  routineProgressLabel.textContent = routines.length
    ? `今日 ${checkedCount} / ${routines.length} 完了`
    : 'ルーティンはまだありません';
}

function renderRoutineView() {
  renderRoutineHeader();

  const today = todayStr();
  const routines = (data.routines || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  routineList.innerHTML = '';

  if (!routines.length) {
    routineList.innerHTML = '<p class="panel-empty routine-empty">毎日取り組むことを追加してください。</p>';
    return;
  }

  routines.forEach(routine => {
    const checked = isRoutineChecked(routine.id, today);
    const item = document.createElement('article');
    item.className = `routine-item${checked ? ' is-checked' : ''}`;
    item.draggable = true;
    item.dataset.routineId = routine.id;

    item.addEventListener('dragstart', (e) => {
      if (e.target.closest('.routine-check, .routine-delete, .routine-memo, .inline-title-input')) {
        e.preventDefault();
        return;
      }
      dragRoutineId = routine.id;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', routine.id);
    });
    item.addEventListener('dragend', () => {
      dragRoutineId = null;
      item.classList.remove('dragging');
      clearRoutineDropIndicators();
    });

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'routine-check';
    checkbox.checked = checked;
    checkbox.addEventListener('change', async () => {
      data = await window.api.toggleRoutineCheck({ id: routine.id, date: today });
      renderRoutineView();
    });

    const title = document.createElement('div');
    title.className = 'routine-title is-editable';
    title.textContent = routine.title;
    bindInlineTitleEdit(title, routine, async (nextTitle) => {
      if (!nextTitle) {
        renderRoutineView();
        return;
      }
      data = await window.api.updateRoutine({ id: routine.id, title: nextTitle });
      renderRoutineView();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'routine-delete';
    deleteBtn.title = '削除';
    deleteBtn.textContent = '×';
    deleteBtn.addEventListener('click', async () => {
      data = await window.api.deleteRoutine(routine.id);
      renderRoutineView();
    });

    const memo = document.createElement('textarea');
    memo.className = 'routine-memo';
    memo.placeholder = 'やったことをメモ…';
    memo.rows = 2;
    memo.value = getRoutineMemo(routine.id, today);
    bindRoutineMemoInput(memo, routine.id, today);

    item.appendChild(checkbox);
    item.appendChild(title);
    item.appendChild(deleteBtn);
    item.appendChild(memo);
    routineList.appendChild(item);
  });
}

async function addRoutineFromInput() {
  const title = routineAddInput.value.trim();
  if (!title) return;
  data = await window.api.addRoutine({ title });
  routineAddInput.value = '';
  renderRoutineView();
  routineAddInput.focus();
}

async function addInboxTaskFromInput() {
  const title = allTasksAddInput.value.trim();
  if (!title) return;
  data = await window.api.addCard({
    boardId: INBOX_BOARD_ID,
    columnId: 'todo',
    title,
    dueDate: null,
  });
  allTasksAddInput.value = '';
  renderAllTasksView();
  allTasksAddInput.focus();
}

function setTab(tab) {
  currentTab = tab;
  const isAllTasks = tab === 'all-tasks';
  const isWeek = tab === 'week';
  const isRoutine = tab === 'routine';

  allTasksNav.classList.toggle('active', isAllTasks);
  weekNav.classList.toggle('active', isWeek);
  routineNav.classList.toggle('active', isRoutine);
  taskPanel.classList.toggle('hidden', tab !== 'tasks');
  weekPanel.classList.toggle('hidden', !isWeek);
  allTasksPanel.classList.toggle('hidden', !isAllTasks);
  routinePanel.classList.toggle('hidden', !isRoutine);
  taskActions.classList.toggle('hidden', tab !== 'tasks');

  if (isAllTasks || isWeek || isRoutine) {
    destroyVditor();
  }

  renderAll();
}

function syncActiveMemo() {
  const memos = getBoardMemos();
  activeMemoId = memos[0]?.id || null;
}

async function saveMemoDraft() {
  if (!activeMemoId && !(await ensureActiveMemo())) return;

  const content = getMemoContent();
  data = await window.api.updateMemo({
    id: activeMemoId,
    content,
  });
  vditorMemoId = activeMemoId;

  const memo = getBoardMemos().find(m => m.id === activeMemoId);
  if (memo) memoMeta.textContent = `保存済み · ${formatDateTime(memo.updatedAt)}`;
}

function scheduleMemoSave() {
  if (!getActiveBoard()) return;
  clearTimeout(memoSaveTimer);
  memoMeta.textContent = '保存中…';
  memoSaveTimer = setTimeout(() => {
    saveMemoDraft().catch(console.error);
  }, 600);
}

async function ensureActiveMemo() {
  syncActiveMemo();
  if (activeMemoId) return true;

  const board = getActiveBoard();
  if (!board) return false;

  data = await window.api.addMemo({ title: board.name, boardId: board.id });
  activeMemoId = getBoardMemos()[0]?.id || null;
  return !!activeMemoId;
}

function renderBoardList() {
  boardList.innerHTML = '';

  PROJECT_CATEGORIES.forEach(category => {
    const boards = getBoardsByCategory(category.id);

    const group = document.createElement('li');
    group.className = 'board-group';

    const header = document.createElement('div');
    header.className = `board-group-header category-${category.id}`;
    header.innerHTML = `<span class="board-group-label">${category.label}</span>`;

    const addBtn = document.createElement('button');
    addBtn.className = 'icon-btn board-group-add';
    addBtn.type = 'button';
    addBtn.title = `${category.label} にプロジェクト追加`;
    addBtn.textContent = '+';
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openBoardModal(null, category.id);
    });
    header.appendChild(addBtn);
    group.appendChild(header);

    const items = document.createElement('ul');
    items.className = 'board-group-items';
    items.dataset.categoryId = category.id;

    items.addEventListener('dragover', (e) => {
      if (!dragBoardId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      updateBoardDropIndicator(items, e.clientY, dragBoardId);
    });
    items.addEventListener('dragleave', (e) => {
      if (!items.contains(e.relatedTarget)) {
        items.classList.remove('drag-over');
        items.querySelectorAll('.board-item.drop-before, .board-item.drop-after').forEach(el => {
          el.classList.remove('drop-before', 'drop-after');
        });
      }
    });
    items.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (!dragBoardId) return;

      const boardId = dragBoardId;
      const targetCategory = category.id;
      const targetIndex = getBoardDropIndex(items, e.clientY, boardId);
      dragBoardId = null;
      clearBoardDropIndicators();

      const board = data.boards.find(b => b.id === boardId);
      if (!board) return;

      const targetBoards = getBoardsByCategory(targetCategory);
      if (!wouldOrderChange(targetBoards, boardId, targetIndex)) return;

      data = await window.api.moveBoard({
        id: boardId,
        category: targetCategory,
        order: targetIndex,
      });
      renderAll();
    });

    if (!boards.length) {
      const empty = document.createElement('li');
      empty.className = 'board-empty';
      empty.textContent = 'プロジェクトなし';
      items.appendChild(empty);
    } else {
      boards.forEach(board => {
        const li = document.createElement('li');
        li.className = 'board-item';
        li.draggable = true;
        li.dataset.boardId = board.id;
        li.textContent = board.name;
        li.classList.toggle('active', board.id === data.activeBoardId && currentTab === 'tasks');
        li.addEventListener('click', async () => {
          data = await window.api.setActiveBoard(board.id);
          syncActiveMemo();
          if (currentTab !== 'tasks') setTab('tasks');
          else renderAll();
        });
        li.addEventListener('dblclick', (e) => {
          e.stopPropagation();
          openBoardModal(board.id);
        });
        li.addEventListener('dragstart', (e) => {
          dragBoardId = board.id;
          li.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', board.id);
        });
        li.addEventListener('dragend', () => {
          dragBoardId = null;
          li.classList.remove('dragging');
          clearBoardDropIndicators();
        });
        items.appendChild(li);
      });
    }

    group.appendChild(items);
    boardList.appendChild(group);
  });

  const archivedBoards = getArchivedBoards();
  if (!archivedBoards.length) return;

  const group = document.createElement('li');
  group.className = 'board-group board-group-archived';

  const header = document.createElement('div');
  header.className = 'board-group-header';
  header.innerHTML = '<span class="board-group-label">Archived</span>';
  group.appendChild(header);

  const items = document.createElement('ul');
  items.className = 'board-group-items board-group-items-archived';

  archivedBoards.forEach(board => {
    const li = document.createElement('li');
    li.className = 'board-item is-archived';
    li.dataset.boardId = board.id;
    li.textContent = board.name;
    li.title = 'Click to restore or delete';
    li.addEventListener('click', () => openBoardModal(board.id));
    items.appendChild(li);
  });

  group.appendChild(items);
  boardList.appendChild(group);
}

function renderProjectHeader() {
  if (currentTab === 'all-tasks') {
    renderAllTasksHeader();
    return;
  }
  if (currentTab === 'week') {
    renderWeekHeader();
    return;
  }
  if (currentTab === 'routine') {
    renderRoutineHeader();
    return;
  }

  const board = getActiveBoard();
  if (!board) return;

  const category = normalizeCategory(board.category);
  boardTitle.textContent = board.name;
  boardCategoryBadge.textContent = categoryLabel(category);
  boardCategoryBadge.className = `category-badge category-${category}`;
  boardCategoryBadge.classList.remove('hidden');

  const total = board.cards.length;
  const done = board.cards.filter(c => c.columnId === 'done').length;
  const overdue = board.cards.filter(c => c.dueDate && dueStatus(c.dueDate) === 'overdue' && c.columnId !== 'done').length;
  boardMeta.textContent = `${done}/${total} 完了${overdue ? ` · 期限切れ ${overdue}件` : ''}`;
}

function renderAllTasksHeader() {
  const items = getAllTaskItems();
  const overdue = items.filter(c => c.dueDate && dueStatus(c.dueDate) === 'overdue' && c.columnId !== 'done').length;
  const open = items.filter(c => c.columnId !== 'done').length;

  boardTitle.textContent = 'All Tasks';
  boardCategoryBadge.classList.add('hidden');
  boardMeta.textContent = `${items.length} 件 · 未完了 ${open} 件${overdue ? ` · 期限切れ ${overdue} 件` : ''}`;
}

function renderWeekHeader() {
  const start = startOfWeek(weekAnchor);
  const end = addDays(start, 6);
  boardTitle.textContent = 'Week';
  boardCategoryBadge.classList.add('hidden');
  boardMeta.textContent = formatWeekRange(start, end);
}

async function renderWeekView() {
  renderWeekHeader();

  const weekStart = startOfWeek(weekAnchor);
  const weekEnd = addDays(weekStart, 6);
  const startStr = toDateStr(weekStart);
  const endStr = toDateStr(weekEnd);
  const today = todayStr();

  weekRangeLabel.textContent = formatWeekRange(weekStart, weekEnd);

  const unscheduledTasks = getAllTaskItems()
    .filter(item => !item.dueDate && item.columnId !== 'done')
    .sort(sortWeekTasks);

  weekUnscheduledCount.textContent = `${unscheduledTasks.length} 件`;
  fillWeekTaskContainer(weekUnscheduledTasks, unscheduledTasks, null, '期限なしのタスクはありません');

  weekGrid.innerHTML = '<p class="panel-empty week-loading">読み込み中…</p>';

  const { events, error } = await window.api.getCalendarEvents({
    startDate: startStr,
    endDate: endStr,
  });

  if (currentTab !== 'week') return;

  if (error) {
    weekCalendarStatus.textContent = error;
    weekCalendarStatus.classList.add('is-error');
  } else if (data.settings?.calendarSource === 'ics' && !data.settings?.calendarIcsUrl?.trim()) {
    weekCalendarStatus.textContent = 'ICS URL 未設定 — 「カレンダー連携」から URL を設定できます';
    weekCalendarStatus.classList.remove('is-error');
  } else if (!events.length) {
    weekCalendarStatus.textContent = data.settings?.calendarSource === 'ics'
      ? '連携済み — この週の予定はありません（別の週も確認してみてください）'
      : 'Mac カレンダー連携中 — この週の予定はありません';
    weekCalendarStatus.classList.remove('is-error');
  } else {
    const sourceLabel = data.settings?.calendarSource === 'ics' ? 'ICS' : 'Mac カレンダー';
    weekCalendarStatus.textContent = `${sourceLabel} — ${events.length} 件の予定を表示中`;
    weekCalendarStatus.classList.remove('is-error');
  }

  const tasks = getAllTaskItems()
    .filter(item => item.dueDate && item.dueDate >= startStr && item.dueDate <= endStr && item.columnId !== 'done')
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return sortWeekTasks(a, b);
    });

  const completedTasks = getAllTaskItems()
    .filter(item => {
      const completedDay = getTaskCompletedDay(item);
      return completedDay && completedDay >= startStr && completedDay <= endStr;
    })
    .sort((a, b) => {
      const dayDiff = getTaskCompletedDay(a).localeCompare(getTaskCompletedDay(b));
      if (dayDiff !== 0) return dayDiff;
      return a.title.localeCompare(b.title, 'ja');
    });

  weekGrid.innerHTML = '';
  const dayStrings = getWeekDayStrings(weekStart);

  dayStrings.forEach((dayStr, index) => {
    const col = document.createElement('section');
    col.className = 'week-day';
    if (dayStr === today) col.classList.add('is-today');

    const dayEvents = events.filter(event => eventOccursOnDay(event, dayStr));
    const dayTasks = tasks.filter(task => task.dueDate === dayStr);
    const dayCompletedTasks = completedTasks.filter(task => getTaskCompletedDay(task) === dayStr);

    col.innerHTML = `
      <header class="week-day-header">
        <span class="week-day-name">${WEEKDAY_LABELS[index]}</span>
        <span class="week-day-date">${formatDayHeading(dayStr)}</span>
      </header>
      <div class="week-section">
        <div class="week-section-label">予定</div>
        <div class="week-events"></div>
      </div>
      <div class="week-section">
        <div class="week-section-label">タスク</div>
        <div class="week-tasks" data-due-date="${dayStr}"></div>
      </div>
      <div class="week-section">
        <div class="week-section-label">Done</div>
        <div class="week-completed-tasks"></div>
      </div>
    `;

    const eventsEl = col.querySelector('.week-events');
    if (!dayEvents.length) {
      eventsEl.innerHTML = '<p class="week-empty">予定なし</p>';
    } else {
      dayEvents.forEach(event => {
        eventsEl.appendChild(createWeekEventElement(event));
      });
    }

    const tasksEl = col.querySelector('.week-tasks');
    fillWeekTaskContainer(tasksEl, dayTasks, dayStr, 'タスクなし');

    const completedEl = col.querySelector('.week-completed-tasks');
    fillWeekCompletedContainer(completedEl, dayCompletedTasks, 'None');

    weekGrid.appendChild(col);
  });
}

function syncCalendarModalUI() {
  const useIcs = calendarSourceIcs.checked;
  calendarIcsField.classList.toggle('hidden', !useIcs);
  calendarMacHint.classList.toggle('hidden', useIcs);
  calendarFilterSection.classList.toggle('hidden', useIcs);
}

async function openCalendarModal() {
  const useIcs = data.settings?.calendarSource === 'ics';
  calendarSourceMac.checked = !useIcs;
  calendarSourceIcs.checked = useIcs;
  calendarIcsInput.value = data.settings?.calendarIcsUrl || '';
  calendarHiddenKeywords.value = (data.settings?.calendarPrefs?.hiddenKeywords || []).join('\n');
  calendarHighlightRules.value = formatHighlightRulesText(data.settings?.calendarPrefs?.highlightRules || []);
  syncCalendarModalUI();
  calendarModal.classList.remove('hidden');
  renderHiddenEventsList();
  renderHighlightedEventsList();
  await renderCalendarList();
  (useIcs ? calendarIcsInput : calendarSourceMac).focus();
}

function closeCalendarModal() {
  calendarModal.classList.add('hidden');
}

async function saveCalendarModal() {
  const calendarSource = calendarSourceIcs.checked ? 'ics' : 'macos';
  data = await window.api.updateSettings({
    calendarSource,
    calendarIcsUrl: calendarIcsInput.value,
    calendarPrefs: getCalendarPrefsFromModal(),
  });
  closeCalendarModal();
  if (currentTab === 'week') renderWeekView();
}

function getFilterToggleValue(groupEl) {
  return groupEl?.querySelector('.filter-toggle.is-active')?.dataset.value || 'all';
}

function bindFilterToggleGroup(groupEl) {
  if (!groupEl || groupEl.dataset.bound) return;
  groupEl.dataset.bound = '1';
  groupEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-toggle');
    if (!btn || !groupEl.contains(btn)) return;
    groupEl.querySelectorAll('.filter-toggle').forEach(item => item.classList.remove('is-active'));
    btn.classList.add('is-active');
    renderAllTasksView();
  });
}

function renderAllTasksView() {
  renderAllTasksHeader();

  const categoryFilter = getFilterToggleValue(allTasksCategoryFilter);
  const statusFilter = getFilterToggleValue(allTasksStatusFilter);

  let items = getAllTaskItems().filter(item => {
    if (categoryFilter !== 'all' && item.boardCategory !== categoryFilter) return false;
    if (statusFilter !== 'all' && item.columnId !== statusFilter) return false;
    return true;
  });

  items.sort((a, b) => {
    const colDiff = (COLUMN_ORDER[a.columnId] ?? 9) - (COLUMN_ORDER[b.columnId] ?? 9);
    if (colDiff !== 0) return colDiff;
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return a.boardName.localeCompare(b.boardName, 'ja');
  });

  allTasksList.innerHTML = '';

  if (!items.length) {
    allTasksList.innerHTML = '<p class="panel-empty">該当するタスクがありません。</p>';
    return;
  }

  items.forEach(item => {
    const projectHtml = item.isInbox
      ? `<span class="category-badge category-inbox">Inbox</span>`
      : `<span class="category-badge category-${item.boardCategory}">${categoryLabel(item.boardCategory)}</span>
        <span class="all-task-board-name">${escapeHtml(item.boardName)}</span>`;
    const row = document.createElement('article');
    row.className = `all-task-row${isTaskDone(item) ? ' is-done' : ''}`;
    row.innerHTML = `
      <input type="checkbox" class="all-task-check" ${isTaskDone(item) ? 'checked' : ''} aria-label="Mark as done" />
      <div class="all-task-main">
        <div class="all-task-title">${escapeHtml(item.title)}</div>
      </div>
      <div class="all-task-project">
        ${projectHtml}
      </div>
      <button class="status-badge column-${item.columnId}" type="button" data-status="${item.columnId}">
        ${COLUMN_LABELS[item.columnId] || item.columnId}
      </button>
      <div class="all-task-due"></div>
    `;

    row.querySelector('.all-task-check').addEventListener('change', async (e) => {
      const columnId = e.target.checked ? 'done' : 'todo';
      data = await window.api.updateCard({
        id: item.id,
        boardId: item.boardId,
        columnId,
      });
      renderAllTasksView();
    });

    bindInlineTitleEdit(row.querySelector('.all-task-title'), item, async (title) => {
      if (!title) {
        renderAllTasksView();
        return;
      }
      data = await window.api.updateCard({
        id: item.id,
        boardId: item.boardId,
        title,
      });
      renderAllTasksView();
    });

    const dueEl = row.querySelector('.all-task-due');
    if (!isTaskDone(item)) {
      const duePicker = createDatePicker({
        value: item.dueDate || '',
        onChange: async (dueDate) => {
          data = await window.api.updateCard({
            id: item.id,
            boardId: item.boardId,
            dueDate,
          });
          renderAllTasksView();
        },
      });
      dueEl.appendChild(duePicker.root);
    }

    row.querySelector('.status-badge').addEventListener('click', async (e) => {
      e.stopPropagation();
      const next = { todo: 'doing', doing: 'done', done: 'todo' };
      const columnId = next[item.columnId] || 'todo';
      data = await window.api.updateCard({
        id: item.id,
        boardId: item.boardId,
        columnId,
      });
      renderAllTasksView();
    });

    allTasksList.appendChild(row);
  });
}

function renderBoard() {
  renderProjectHeader();
  const board = getActiveBoard();
  if (!board) {
    kanban.innerHTML = '<p class="panel-empty">プロジェクトを選択してください</p>';
    renderProjectMemo();
    return;
  }

  kanban.innerHTML = '';
  const sortedColumns = [...board.columns].sort((a, b) => a.order - b.order);

  sortedColumns.forEach(column => {
    const cards = board.cards
      .filter(c => c.columnId === column.id)
      .sort((a, b) => a.order - b.order);

    const colEl = document.createElement('div');
    colEl.className = 'column';
    colEl.dataset.columnId = column.id;

    colEl.innerHTML = `
      <div class="column-header">
        <span class="column-title">${escapeHtml(column.title)}</span>
        <span class="column-count">${cards.length}</span>
      </div>
      <div class="column-body" data-column-id="${column.id}"></div>
    `;

    const body = colEl.querySelector('.column-body');
    cards.forEach(card => body.appendChild(createCardElement(card)));
    body.appendChild(createColumnAddButton(column.id));

    body.addEventListener('dragover', (e) => {
      if (!dragCardId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      updateCardDropIndicator(body, e.clientY, dragCardId);
    });
    body.addEventListener('dragleave', (e) => {
      if (!body.contains(e.relatedTarget)) {
        body.classList.remove('drag-over');
        body.querySelectorAll('.card.drop-before, .card.drop-after').forEach(el => {
          el.classList.remove('drop-before', 'drop-after');
        });
      }
    });
    body.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (!dragCardId) return;

      const cardId = dragCardId;
      const targetIndex = getCardDropIndex(body, e.clientY, cardId);
      dragCardId = null;
      clearCardDropIndicators();

      const board = getActiveBoard();
      const columnCards = board.cards
        .filter(c => c.columnId === column.id)
        .sort((a, b) => a.order - b.order);
      if (!wouldOrderChange(columnCards, cardId, targetIndex)) return;

      data = await window.api.moveCard({
        cardId,
        boardId: board.id,
        columnId: column.id,
        order: targetIndex,
      });
      renderBoard();
    });

    kanban.appendChild(colEl);
  });

  if (inlineEditingCardId) {
    const editingCard = document.querySelector(`.card-editing[data-card-id="${inlineEditingCardId}"]`);
    const input = editingCard?.querySelector('.card-title-input');
    editingCard?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    input?.focus();
    input?.select();
  }

  renderProjectMemo();
}

function createColumnAddButton(columnId) {
  const btn = document.createElement('button');
  btn.className = 'column-add-btn';
  btn.type = 'button';
  btn.textContent = '+ タスクを追加';
  btn.addEventListener('click', () => startInlineCardAdd(columnId));
  return btn;
}

async function startInlineCardAdd(columnId) {
  const board = getActiveBoard();
  if (!board) return;

  data = await window.api.addCard({
    boardId: board.id,
    columnId,
    title: '',
    dueDate: null,
  });

  const updatedBoard = getActiveBoard();
  const newCard = updatedBoard.cards
    .filter(c => c.columnId === columnId)
    .sort((a, b) => b.order - a.order)[0];

  inlineEditingCardId = newCard?.id || null;
  renderBoard();
}

async function commitInlineCard(cardId, title, dueDate) {
  if (inlineEditingCardId !== cardId) return;

  const board = getActiveBoard();
  if (!board) return;

  const trimmed = title.trim();
  inlineEditingCardId = null;

  if (!trimmed) {
    data = await window.api.deleteCard({ id: cardId, boardId: board.id });
    renderAll();
    return;
  }

  data = await window.api.updateCard({
    id: cardId,
    boardId: board.id,
    title: trimmed,
    dueDate: dueDate || null,
  });
  renderAll();
}

function cancelInlineCard(cardId) {
  if (inlineEditingCardId !== cardId) return;

  const board = getActiveBoard();
  const card = board?.cards.find(c => c.id === cardId);
  inlineEditingCardId = null;

  if (!card?.title?.trim()) {
    window.api.deleteCard({ id: cardId, boardId: board.id }).then(result => {
      data = result;
      renderAll();
    });
    return;
  }

  renderBoard();
}

function createInlineEditCardElement(card) {
  const el = document.createElement('article');
  el.className = 'card card-editing';
  el.dataset.cardId = card.id;

  const row = document.createElement('div');
  row.className = 'card-row card-row-editing';

  const titleInput = document.createElement('input');
  titleInput.className = 'card-title-input';
  titleInput.type = 'text';
  titleInput.placeholder = 'タスク名';
  titleInput.value = card.title || '';

  const datePicker = createDatePicker({ value: card.dueDate || '' });

  row.appendChild(titleInput);
  row.appendChild(datePicker.root);
  el.appendChild(row);

  const commit = () => commitInlineCard(card.id, titleInput.value, datePicker.getValue());

  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      datePicker.close();
      cancelInlineCard(card.id);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !isImeComposing(e)) {
      e.preventDefault();
      datePicker.close();
      commit();
    }
  });

  el.addEventListener('focusout', (e) => {
    if (el.contains(e.relatedTarget)) return;
    setTimeout(() => {
      if (activeDatePicker) return;
      if (inlineEditingCardId !== card.id) return;
      datePicker.close();
      commit();
    }, 0);
  });

  return el;
}

function createCardElement(card) {
  if (card.id === inlineEditingCardId) {
    return createInlineEditCardElement(card);
  }

  const el = document.createElement('article');
  el.className = `card${isTaskDone(card) ? ' is-done' : ''}`;
  el.draggable = true;
  el.dataset.cardId = card.id;

  const row = document.createElement('div');
  row.className = 'card-row';

  const titleEl = document.createElement('div');
  titleEl.className = 'card-title is-editable';
  titleEl.textContent = card.title || '無題のタスク';
  titleEl.addEventListener('click', (e) => {
    e.stopPropagation();
    inlineEditingCardId = card.id;
    renderBoard();
  });

  row.appendChild(titleEl);

  if (!isTaskDone(card)) {
    const board = getActiveBoard();
    const datePicker = createDatePicker({
      value: card.dueDate || '',
      onChange: async (dueDate) => {
        data = await window.api.updateCard({
          id: card.id,
          boardId: board.id,
          dueDate,
        });
        renderAll();
      },
    });
    row.appendChild(datePicker.root);
  }

  el.appendChild(row);

  el.addEventListener('dragstart', () => {
    dragCardId = card.id;
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => {
    dragCardId = null;
    el.classList.remove('dragging');
    clearCardDropIndicators();
  });

  return el;
}

function renderProjectMemo() {
  const board = getActiveBoard();
  if (!board) {
    memoMeta.textContent = '';
    showMemoEmptyState('プロジェクトを選択してください。');
    return;
  }

  syncActiveMemo();
  const memo = getBoardMemos()[0];
  if (!memo) {
    memoMeta.textContent = '';
    hideMemoEmptyState();
    mountVditor(null);
    ensureActiveMemo().then(() => renderProjectMemo());
    return;
  }

  activeMemoId = memo.id;
  hideMemoEmptyState();
  memoMeta.textContent = memo.updatedAt ? `保存済み · ${formatDateTime(memo.updatedAt)}` : '';
  mountVditor(memo);
}

function renderAll() {
  renderBoardList();
  if (currentTab === 'all-tasks') renderAllTasksView();
  else if (currentTab === 'week') renderWeekView();
  else if (currentTab === 'routine') renderRoutineView();
  else renderBoard();
}

function syncBoardModalActions(board) {
  const activeCount = getActiveBoards().length;

  if (!board) {
    archiveBoardBtn.classList.add('hidden');
    restoreBoardBtn.classList.add('hidden');
    deleteBoardBtn.classList.add('hidden');
    return;
  }

  const archived = isBoardArchived(board);
  archiveBoardBtn.classList.toggle('hidden', archived || activeCount <= 1);
  restoreBoardBtn.classList.toggle('hidden', !archived);
  deleteBoardBtn.classList.toggle('hidden', !archived && activeCount <= 1);
}

function openBoardModal(boardId = null, categoryId = 'client') {
  editingBoardId = boardId;
  defaultBoardCategory = categoryId;
  const board = boardId ? data.boards.find(b => b.id === boardId) : null;

  if (board) {
    boardModalTitle.textContent = isBoardArchived(board) ? 'Archived Project' : 'Project Settings';
    boardNameInput.value = board.name;
    boardCategorySelect.value = normalizeCategory(board.category);
    boardCategorySelect.disabled = isBoardArchived(board);
    syncBoardModalActions(board);
  } else {
    boardModalTitle.textContent = 'Add Project';
    boardNameInput.value = '';
    boardCategorySelect.value = normalizeCategory(categoryId);
    boardCategorySelect.disabled = false;
    syncBoardModalActions(null);
  }

  boardModal.classList.remove('hidden');
  boardNameInput.focus();
}

function closeBoardModal() {
  boardModal.classList.add('hidden');
  boardCategorySelect.disabled = false;
  editingBoardId = null;
}

async function saveBoardModal() {
  const name = boardNameInput.value.trim();
  if (!name) {
    boardNameInput.focus();
    return;
  }

  const category = boardCategorySelect.value;

  if (editingBoardId) {
    const board = data.boards.find(b => b.id === editingBoardId);
    if (board && isBoardArchived(board)) {
      data = await window.api.updateBoard({ id: editingBoardId, name });
    } else {
      data = await window.api.updateBoard({ id: editingBoardId, name, category });
    }
  } else {
    data = await window.api.addBoard({ name, category });
  }

  syncActiveMemo();
  closeBoardModal();
  renderAll();
}

allTasksNav.addEventListener('click', () => setTab('all-tasks'));
weekNav.addEventListener('click', () => setTab('week'));
routineNav.addEventListener('click', () => setTab('routine'));

routineAddForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  await addRoutineFromInput();
});
bindEnterWithImeGuard(routineAddInput, addRoutineFromInput);

allTasksAddForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  await addInboxTaskFromInput();
});
bindEnterWithImeGuard(allTasksAddInput, addInboxTaskFromInput);

// クイック追加の小窓など、外部からデータが変わったときに再取得して再描画する。
window.api.onDataChanged(async () => {
  data = await window.api.getData();
  renderAll();
});

document.getElementById('weekPrevBtn').addEventListener('click', () => {
  weekAnchor = addDays(startOfWeek(weekAnchor), -7);
  renderWeekView();
});
document.getElementById('weekNextBtn').addEventListener('click', () => {
  weekAnchor = addDays(startOfWeek(weekAnchor), 7);
  renderWeekView();
});
document.getElementById('weekTodayBtn').addEventListener('click', () => {
  weekAnchor = startOfWeek(new Date());
  renderWeekView();
});
document.getElementById('calendarSettingsBtn').addEventListener('click', openCalendarModal);
document.getElementById('calendarModalClose').addEventListener('click', closeCalendarModal);
document.getElementById('calendarModalCancel').addEventListener('click', closeCalendarModal);
document.getElementById('calendarModalSave').addEventListener('click', saveCalendarModal);
calendarSourceMac.addEventListener('change', () => {
  syncCalendarModalUI();
  renderCalendarList();
});
calendarSourceIcs.addEventListener('change', () => {
  syncCalendarModalUI();
  renderCalendarList();
});
calendarModal.addEventListener('click', (e) => { if (e.target === calendarModal) closeCalendarModal(); });

document.getElementById('editBoardBtn').addEventListener('click', () => {
  const board = getActiveBoard();
  if (board) openBoardModal(board.id);
});

boardCategoryBadge.addEventListener('click', () => {
  const board = getActiveBoard();
  if (board) openBoardModal(board.id);
});

document.getElementById('boardModalClose').addEventListener('click', closeBoardModal);
document.getElementById('boardModalCancel').addEventListener('click', closeBoardModal);
document.getElementById('boardModalSave').addEventListener('click', saveBoardModal);
boardModal.addEventListener('click', (e) => { if (e.target === boardModal) closeBoardModal(); });
bindEnterWithImeGuard(boardNameInput, saveBoardModal);

deleteBoardBtn.addEventListener('click', async () => {
  if (!editingBoardId) return;
  const board = data.boards.find(b => b.id === editingBoardId);
  if (!board) return;
  if (!isBoardArchived(board) && getActiveBoards().length <= 1) return;
  if (!confirm('Delete this project permanently?')) return;
  data = await window.api.deleteBoard(editingBoardId);
  syncActiveMemo();
  closeBoardModal();
  renderAll();
});

archiveBoardBtn.addEventListener('click', async () => {
  if (!editingBoardId) return;
  if (getActiveBoards().length <= 1) return;
  if (!confirm('Archive this project? It will be hidden from Week and All Tasks.')) return;
  data = await window.api.setBoardArchived({ id: editingBoardId, archived: true });
  syncActiveMemo();
  closeBoardModal();
  renderAll();
});

restoreBoardBtn.addEventListener('click', async () => {
  if (!editingBoardId) return;
  data = await window.api.setBoardArchived({ id: editingBoardId, archived: false });
  syncActiveMemo();
  closeBoardModal();
  renderAll();
});

document.getElementById('addCardBtn').addEventListener('click', () => startInlineCardAdd('todo'));

(async () => {
  if (!window.api) {
    document.body.innerHTML = '<p style="padding:24px;color:#1a1d24">Electron から起動してください: npm start</p>';
    return;
  }

  data = await window.api.getData();
  syncActiveMemo();
  bindMemoEditorImeGuard(memoEditorHost);
  bindMemoLinkClick();
  bindFilterToggleGroup(allTasksCategoryFilter);
  bindFilterToggleGroup(allTasksStatusFilter);
  bindRoutineListDnD();
  document.addEventListener('click', closeActiveDatePicker);
  setTab('tasks');
  renderAll();
})();
