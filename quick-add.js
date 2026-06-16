const input = document.getElementById('qaInput');
const root = document.getElementById('qaRoot');
const menu = document.getElementById('qaMenu');
const hint = document.getElementById('qaHint');

const CATEGORY_LABELS = { client: 'Client', internal: 'Internal', personal: 'Personal' };

let projects = [];          // [{ id, name, category }]
let selectedBoard = null;   // 選択中プロジェクト（null = Inbox）
let menuList = [];           // 現在表示中の候補
let activeIndex = -1;
let submitting = false;

// yieldFocus=true: 閉じたあとアプリを前面に出さず、直前のアプリへフォーカスを返す
function close(yieldFocus = true) {
  window.api.closeQuickAdd(yieldFocus);
}

function fitWindow() {
  const h = Math.ceil(root.getBoundingClientRect().height) + 16; // body padding 8*2
  window.api.quickAddResize(h);
}

function setSelectedBoard(board) {
  selectedBoard = board;
  hint.className = 'qa-hint';
  if (board) {
    hint.classList.add('is-project', `cat-${board.category}`);
    hint.textContent = board.name;
    hint.title = `保存先: ${board.name}（クリックで Inbox に戻す）`;
  } else {
    hint.textContent = 'Inbox';
    hint.title = '保存先: Inbox（@ でプロジェクト指定）';
  }
}

// 入力末尾の「@クエリ」トークンを取り出す（無ければ null）
function getMentionQuery() {
  const m = input.value.match(/@([^@\s]*)$/);
  return m ? m[1] : null;
}

function hideMenu() {
  if (!menu.hidden) {
    menu.hidden = true;
    menu.innerHTML = '';
  }
  menuList = [];
  activeIndex = -1;
  fitWindow();
}

function renderMenu(query) {
  const q = query.toLowerCase();
  menuList = projects.filter(p => p.name.toLowerCase().includes(q));
  menu.innerHTML = '';

  if (!menuList.length) {
    menu.hidden = false;
    const empty = document.createElement('li');
    empty.className = 'qa-menu-empty';
    empty.textContent = 'プロジェクトが見つかりません';
    menu.appendChild(empty);
    activeIndex = -1;
    fitWindow();
    return;
  }

  activeIndex = 0;
  menuList.forEach((p, i) => {
    const li = document.createElement('li');
    li.className = `qa-menu-item${i === 0 ? ' is-active' : ''}`;
    li.dataset.index = String(i);
    li.innerHTML = `
      <span class="qa-menu-dot cat-${p.category}"></span>
      <span class="qa-menu-name"></span>
      <span class="qa-menu-cat">${CATEGORY_LABELS[p.category] || ''}</span>
    `;
    li.querySelector('.qa-menu-name').textContent = p.name;
    li.addEventListener('mousedown', (e) => {
      e.preventDefault(); // input の blur を防ぐ
      chooseProject(i);
    });
    li.addEventListener('mousemove', () => setActive(i));
    menu.appendChild(li);
  });
  menu.hidden = false;
  fitWindow();
}

function setActive(i) {
  if (i < 0 || i >= menuList.length) return;
  activeIndex = i;
  menu.querySelectorAll('.qa-menu-item').forEach((el, idx) => {
    const on = idx === i;
    el.classList.toggle('is-active', on);
    if (on) el.scrollIntoView({ block: 'nearest' });
  });
}

function chooseProject(i) {
  const board = menuList[i];
  if (!board) return;
  setSelectedBoard(board);
  // 入力末尾の「@クエリ」を取り除く
  input.value = input.value.replace(/@[^@\s]*$/, '').replace(/\s+$/, '');
  hideMenu();
  input.focus();
}

function refreshMenu() {
  const query = getMentionQuery();
  if (query === null) {
    hideMenu();
  } else {
    renderMenu(query);
  }
}

input.addEventListener('input', refreshMenu);

input.addEventListener('keydown', async (e) => {
  if (e.isComposing || e.keyCode === 229) return;

  const menuOpen = !menu.hidden && menuList.length > 0;

  if (e.key === 'ArrowDown' && menuOpen) {
    e.preventDefault();
    setActive((activeIndex + 1) % menuList.length);
    return;
  }
  if (e.key === 'ArrowUp' && menuOpen) {
    e.preventDefault();
    setActive((activeIndex - 1 + menuList.length) % menuList.length);
    return;
  }
  if ((e.key === 'Tab') && menuOpen) {
    e.preventDefault();
    chooseProject(activeIndex);
    return;
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    if (!menu.hidden) {
      hideMenu();
    } else {
      close();
    }
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (menuOpen) {
      chooseProject(activeIndex);
      return;
    }
    const title = input.value.trim();
    if (!title) {
      close();
      return;
    }
    if (submitting) return;
    submitting = true;
    await window.api.quickAddSubmit({
      title,
      boardId: selectedBoard ? selectedBoard.id : null,
    });
    close();
  }
});

// 保存先ピルをクリックで Inbox に戻す
hint.addEventListener('click', () => {
  setSelectedBoard(null);
  input.focus();
});

window.addEventListener('blur', () => {
  // クリックで他アプリ/メインウィンドウへ移った場合。フォーカスは既に移っているので
  // アプリを隠さず（yieldFocus=false）に閉じるだけにする。
  if (!submitting) close(false);
});

async function loadProjects() {
  try {
    const data = await window.api.getData();
    projects = (data.boards || [])
      .filter(b => b.id !== '__inbox__' && !b.archived)
      .map(b => ({ id: b.id, name: b.name, category: b.category || 'personal' }));
  } catch {
    projects = [];
  }
}

window.api.onQuickAddShown(async () => {
  submitting = false;
  input.value = '';
  setSelectedBoard(null);
  hideMenu();
  await loadProjects();
  input.focus();
  fitWindow();
});

(async () => {
  await loadProjects();
  setSelectedBoard(null);
  input.focus();
  fitWindow();
})();
