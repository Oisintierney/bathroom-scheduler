const tokenKey = 'bathroom_token_v1';

function setToken(token) {
  localStorage.setItem(tokenKey, token);
}
function getToken() {
  return localStorage.getItem(tokenKey);
}
function clearToken() {
  localStorage.removeItem(tokenKey);
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`/api${path}`, { ...options, headers });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // ignore
  }
  if (!res.ok) {
    const msg = data && data.error ? data.error : `HTTP ${res.status}`;
    const err = new Error(msg);
    err.data = data;
    throw err;
  }
  return data;
}

const statusBox = document.getElementById('statusBox');
const rotationBox = document.getElementById('rotationBox');
const loginButtons = document.getElementById('loginButtons');
const loginHint = document.getElementById('loginHint');
const logoutBtn = document.getElementById('logoutBtn');
const completeBtn = document.getElementById('completeBtn');
const completeHint = document.getElementById('completeHint');
const householdNameEl = document.getElementById('householdName');
const historyBox = document.getElementById('historyBox');
const historyDetails = document.getElementById('historyDetails');

let publicState = null;
let me = null;

function badge(text) {
  return `<span class="badge">${text}</span>`;
}

function phaseLabel(phase) {
  if (phase === 'tooEarly') return badge('Too early');
  if (phase === 'open') return badge('Open');
  if (phase === 'overdue') return badge('Overdue');
  return badge(phase);
}

function renderStatus() {
  if (!publicState) return;
  const cycle = publicState.cycle;
  const who = cycle.assignedUser.displayName;
  const due = cycle.dueDate;
  const end = cycle.windowEndDate;

  statusBox.innerHTML = `
    <div class="row space-between">
      <div>
        <div class="title"><b>Who's up next:</b> ${who}</div>
        <div class="small muted">Opens: ${due} · Deadline: ${end}</div>
      </div>
      <div>${phaseLabel(cycle.phase)}</div>
    </div>
  `;
}

function renderRotation() {
  if (!publicState) return;
  const assignedId = publicState.cycle.assignedUser.id;

  rotationBox.innerHTML = publicState.rotation
    .map((m, idx) => {
      const currentClass = m.id === assignedId ? ' item current' : ' item';
      const currentTag = m.id === assignedId ? '<span class="badge small">Now</span>' : '';
      return `
        <div class="${currentClass}">
          <div><b>${idx + 1}.</b> ${m.displayName} ${currentTag}</div>
        </div>
      `;
    })
    .join('');
}

function renderLogin() {
  if (!publicState) return;

  loginButtons.innerHTML = publicState.rotation
    .map((m) => {
      const isActive = me && me.user.id === m.id;
      return `<button class="name-btn${isActive ? ' active' : ''}" data-name="${m.displayName}">${m.displayName}</button>`;
    })
    .join('');

  loginButtons.querySelectorAll('button[data-name]').forEach((btn) => {
    btn.onclick = async () => {
      const name = btn.getAttribute('data-name');
      if (!name) return;
      await login(name);
    };
  });

  if (me) {
    loginHint.innerHTML = `Logged in as <b>${me.user.displayName}</b>.`;
    logoutBtn.classList.remove('hidden');
  } else {
    loginHint.textContent = 'Select your name to mark it done.';
    logoutBtn.classList.add('hidden');
  }
}

function renderCompleteState() {
  if (!publicState) return;

  const assigned = publicState.cycle.assignedUser;
  const canComplete = publicState.cycle.canComplete;

  if (!me) {
    completeBtn.disabled = true;
    completeHint.textContent = 'Select your name to mark it done.';
    return;
  }

  if (me.user.id !== assigned.id) {
    completeBtn.disabled = true;
    completeHint.textContent = `It's currently ${assigned.displayName}'s turn.`;
    return;
  }

  if (!canComplete) {
    completeBtn.disabled = true;
    completeHint.textContent = `Too early. Opens on ${publicState.cycle.dueDate}.`;
    return;
  }

  completeBtn.disabled = false;
  completeHint.textContent = 'You are up. Tap to complete.';
}

async function loadPublicState() {
  publicState = await api('/public/state');
  householdNameEl.textContent = publicState.household.name;
}

async function refreshMe() {
  if (!getToken()) {
    me = null;
    return;
  }
  try {
    me = await api('/me');
  } catch (err) {
    console.warn(err);
    clearToken();
    me = null;
  }
}

async function refreshHistory() {
  if (!me) {
    historyDetails.classList.add('hidden');
    return;
  }

  historyDetails.classList.remove('hidden');

  const data = await api('/history');
  const completed = (data.items || []).filter((it) => it.status === 'completed').slice(0, 5);

  if (completed.length === 0) {
    historyBox.textContent = 'No history yet.';
    return;
  }

  historyBox.innerHTML = `
    <div class="list">
      ${completed
        .map((it) => {
          const when = it.completedAt ? new Date(it.completedAt).toLocaleDateString() : '';
          return `
            <div class="item">
              <div><b>${it.assignedUser.displayName}</b> · ${when}</div>
              <div class="small muted">Done by ${it.completedBy ? it.completedBy.displayName : 'unknown'}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

async function login(displayName) {
  try {
    const data = await api('/login', {
      method: 'POST',
      body: JSON.stringify({ displayName })
    });
    setToken(data.token);
    await refreshMe();
    await refreshAll();
  } catch (err) {
    alert(err.message);
  }
}

async function refreshAll() {
  await loadPublicState();
  renderStatus();
  renderRotation();
  renderLogin();
  renderCompleteState();
  await refreshHistory();
}

logoutBtn.addEventListener('click', async () => {
  clearToken();
  await refreshMe();
  await refreshAll();
});

completeBtn.addEventListener('click', async () => {
  if (!publicState) return;
  try {
    await api(`/cycles/${publicState.cycle.id}/complete`, { method: 'POST' });
    await refreshAll();
  } catch (err) {
    alert(err.message);
  }
});

async function boot() {
  await refreshMe();
  await refreshAll();
}

boot();
