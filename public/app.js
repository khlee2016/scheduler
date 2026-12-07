const $ = selector => document.querySelector(selector);
const scheduleEl = $('#schedule');
let currentUser = null;
let users = [];
let days = [];

async function api(url, options = {}) {
  const response = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || '요청에 실패했습니다.');
  return data;
}

function timeSlots() {
  const slots = [];
  for (let hour = 9; hour <= 22; hour++) slots.push(`${String(hour).padStart(2, '0')}:00`);
  return slots;
}

function namesFor(day, time) {
  return users.filter(user => (user.availability?.[day] || []).includes(time)).map(user => user.name);
}

function allAvailabilityNames() {
  const available = new Set();
  users.forEach(user => days.forEach(day => (user.availability?.[day] || []).forEach(() => available.add(user.name))));
  return [...available];
}

function chips(names) {
  if (!names.length) return '<span class="empty">없음</span>';
  return names.map(name => `<span class="name-chip">${escapeHtml(name)}</span>`).join('');
}

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

function renderSchedule() {
  const slots = timeSlots();
  scheduleEl.innerHTML = '<div class="corner"></div>' + days.map(day => `<div class="day-head">${day}</div>`).join('');
  slots.forEach(time => {
    scheduleEl.insertAdjacentHTML('beforeend', `<div class="time-label">${time}</div>`);
    days.forEach(day => {
      const count = namesFor(day, time).length;
      const selected = currentUser && (currentUser.availability?.[day] || []).includes(time);
      scheduleEl.insertAdjacentHTML('beforeend', `<button class="slot${selected ? ' selected' : ''}" data-day="${day}" data-time="${time}" type="button" title="${day} ${time}"><span class="count">${count}</span></button>`);
    });
  });
}

function renderTopTimes() {
  const ranked = [];
  days.forEach(day => timeSlots().forEach(time => {
    const names = namesFor(day, time);
    if (names.length) ranked.push({ day, time, names });
  }));
  ranked.sort((a, b) => b.names.length - a.names.length || a.day.localeCompare(b.day) || a.time.localeCompare(b.time));

  $('#topTimes').innerHTML = ranked.slice(0, 5).map(item => `
    <li data-day="${item.day}" data-time="${item.time}" tabindex="0">
      <div><strong>${item.day} ${item.time}</strong><small>${item.names.length}명 가능 · ${item.names.map(escapeHtml).join(', ')}</small></div>
    </li>`).join('') || '<li><div><span class="empty">아직 선택된 시간이 없습니다.</span></div></li>';

  document.querySelectorAll('.top-times li[data-day]').forEach(item => {
    item.addEventListener('click', () => showDetails(item.dataset.day, item.dataset.time));
  });
}

function renderMembers() {
  const participating = allAvailabilityNames();
  const nonParticipating = users.map(user => user.name).filter(name => !participating.includes(name));
  $('#participatingNames').innerHTML = chips(participating);
  $('#nonParticipatingNames').innerHTML = chips(nonParticipating);
}

function showDetails(day, time) {
  const available = namesFor(day, time);
  const unavailable = users.map(user => user.name).filter(name => !available.includes(name));
  $('#timeDetails').hidden = false;
  $('#detailTitle').textContent = `${day} ${time}`;
  $('#availableCount').textContent = `${available.length}명`;
  $('#unavailableCount').textContent = `${unavailable.length}명`;
  $('#availableNames').innerHTML = chips(available);
  $('#unavailableNames').innerHTML = chips(unavailable);
  $('#timeDetails').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function load() {
  const [schedule, me] = await Promise.all([api('/api/schedule'), api('/api/me')]);
  days = schedule.days;
  users = schedule.users;
  currentUser = me.user;
  renderAuth();
  renderSchedule();
  renderTopTimes();
  renderMembers();
}

function renderAuth() {
  if (currentUser) {
    $('#loginNotice').hidden = true;
    $('#authArea').innerHTML = `<span><strong>${escapeHtml(currentUser.name)}</strong> 님</span><button class="outline" id="logoutButton" type="button">로그아웃</button>`;
    $('#logoutButton').addEventListener('click', async () => {
      await api('/api/logout', { method:'POST', body:'{}' });
      currentUser = null;
      load();
    });
  } else {
    $('#loginNotice').hidden = false;
    $('#authArea').innerHTML = '<button class="outline" id="authButton" type="button">로그인 / 회원가입</button>';
    $('#authButton').addEventListener('click', () => $('#loginCard').hidden = false);
  }
}

$('#openAuth').addEventListener('click', () => $('#loginCard').hidden = false);
$('#closeAuth').addEventListener('click', () => $('#loginCard').hidden = true);
$('#closeDetails').addEventListener('click', () => $('#timeDetails').hidden = true);

let isRegister = false;
$('#toggleAuth').addEventListener('click', () => {
  isRegister = !isRegister;
  $('#authTitle').textContent = isRegister ? '회원가입' : '로그인';
  $('#authSubmit').textContent = isRegister ? '회원가입' : '로그인';
  $('#toggleAuth').textContent = isRegister ? '이미 계정이 있다면 로그인' : '처음이라면 회원가입';
  $('#passwordInput').autocomplete = isRegister ? 'new-password' : 'current-password';
});

$('#authForm').addEventListener('submit', async event => {
  event.preventDefault();
  $('#formMessage').textContent = '';
  try {
    const data = await api(isRegister ? '/api/register' : '/api/login', {
      method:'POST',
      body: JSON.stringify({ name: $('#nameInput').value.trim(), password: $('#passwordInput').value })
    });
    currentUser = data.user;
    $('#loginCard').hidden = true;
    $('#authForm').reset();
    await load();
  } catch (error) { $('#formMessage').textContent = error.message; }
});

scheduleEl.addEventListener('click', async event => {
  const slot = event.target.closest('.slot');
  if (!slot) return;
  showDetails(slot.dataset.day, slot.dataset.time);
  if (!currentUser) return;
  const isSelected = slot.classList.contains('selected');
  try {
    const data = await api('/api/availability', {
      method:'PUT',
      body: JSON.stringify({ day:slot.dataset.day, time:slot.dataset.time, available:!isSelected })
    });
    currentUser = data.user;
    await load();
    showDetails(slot.dataset.day, slot.dataset.time);
  } catch (error) { alert(error.message); }
});

load().catch(error => alert(error.message));
