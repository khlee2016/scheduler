const $ = selector => document.querySelector(selector);
const scheduleEl = $('#schedule');
let currentUser = null;
let users = [];
let days = [];
let selectedMemberName = null;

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
  return names.map(name => `<button class="name-chip${selectedMemberName === name ? ' active-member' : ''}" type="button" data-member="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('');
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
    const hour = Number(time.slice(0, 2));
    const evenClass = hour % 2 === 0 ? ' even-hour' : '';
    scheduleEl.insertAdjacentHTML('beforeend', `<div class="time-label${evenClass}">${time}</div>`);
    days.forEach(day => {
      const count = namesFor(day, time).length;
      const selected = currentUser && (currentUser.availability?.[day] || []).includes(time);
      const memberSelected = selectedMemberName && namesFor(day, time).includes(selectedMemberName);
      scheduleEl.insertAdjacentHTML('beforeend', `<button class="slot${evenClass}${selected ? ' selected' : ''}${memberSelected ? ' member-highlight' : ''}" data-day="${day}" data-time="${time}" type="button" title="${day} ${time}"><span class="count">${count}</span></button>`);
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
  renderAdmin();
  renderSchedule();
  renderTopTimes();
  renderMembers();
}

function renderAuth() {
  if (currentUser) {
    $('#loginNotice').hidden = true;
    $('#authArea').innerHTML = `<span><strong>${escapeHtml(currentUser.name)}</strong> 님</span><button class="outline" id="passwordButton" type="button">비밀번호 변경</button><button class="outline" id="logoutButton" type="button">로그아웃</button>`;
    $('#passwordButton').addEventListener('click', () => {
      $('#passwordCard').hidden = false;
      $('#passwordMessage').textContent = '';
    });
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
$('#closePassword').addEventListener('click', () => $('#passwordCard').hidden = true);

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

$('#passwordForm').addEventListener('submit', async event => {
  event.preventDefault();
  $('#passwordMessage').textContent = '';
  const newPassword = $('#newPasswordInput').value;
  const confirmPassword = $('#confirmPasswordInput').value;
  if (newPassword !== confirmPassword) {
    $('#passwordMessage').textContent = '새 비밀번호가 일치하지 않습니다.';
    return;
  }
  try {
    const data = await api('/api/password', {
      method:'PUT',
      body: JSON.stringify({
        currentPassword: $('#currentPasswordInput').value,
        newPassword
      })
    });
    $('#passwordMessage').style.color = '#27755a';
    $('#passwordMessage').textContent = data.message;
    $('#passwordForm').reset();
  } catch (error) {
    $('#passwordMessage').style.color = '#b33c3c';
    $('#passwordMessage').textContent = error.message;
  }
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

function renderAdmin() {
  const panel = $('#adminPanel');
  if (!currentUser || currentUser.id !== 'admin') {
    panel.hidden = true;
    return;
  }
  panel.hidden = false;
  $('#adminDay').innerHTML = days.map(day => `<option value="${day}">${day}</option>`).join('');
  $('#adminTime').innerHTML = timeSlots().map(time => `<option value="${time}">${time}</option>`).join('');
  renderAdminNames();
  renderMemberDeleteList();
}

function renderAdminNames() {
  const day = $('#adminDay').value;
  const time = $('#adminTime').value;
  const selected = new Set(namesFor(day, time));
  $('#adminNames').innerHTML = users.map(user => `
    <label class="admin-name">
      <input type="checkbox" value="${escapeHtml(user.name)}" ${selected.has(user.name) ? 'checked' : ''}>
      ${escapeHtml(user.name)}
    </label>`).join('');
}

function renderMemberDeleteList() {
  $('#memberDeleteList').innerHTML = users.map(user => `
    <div class="member-delete-row">
      <span>${escapeHtml(user.name)}</span>
      <button class="delete-member-button" type="button" data-id="${escapeHtml(user.id)}">삭제</button>
    </div>`).join('');
}

$('#resetSchedule').addEventListener('click', async () => {
  if (!confirm('전체 스케줄을 초기화하시겠습니까?')) return;
  try {
    const data = await api('/api/admin/reset', { method:'POST', body:'{}' });
    $('#adminMessage').style.color = '#27755a';
    $('#adminMessage').textContent = data.message;
    await load();
  } catch (error) {
    $('#adminMessage').style.color = '#b33c3c';
    $('#adminMessage').textContent = error.message;
  }
});

$('#adminDay').addEventListener('change', renderAdminNames);
$('#adminTime').addEventListener('change', renderAdminNames);

$('#saveAdminTime').addEventListener('click', async () => {
  const names = [...document.querySelectorAll('#adminNames input:checked')].map(input => input.value);
  try {
    const data = await api('/api/admin/availability', {
      method:'PUT',
      body: JSON.stringify({ day:$('#adminDay').value, time:$('#adminTime').value, names })
    });
    $('#adminMessage').style.color = '#27755a';
    $('#adminMessage').textContent = data.message;
    await load();
  } catch (error) {
    $('#adminMessage').style.color = '#b33c3c';
    $('#adminMessage').textContent = error.message;
  }
});

$('#addMemberForm').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const data = await api('/api/admin/users', {
      method:'POST',
      body: JSON.stringify({
        name: $('#addMemberName').value,
        password: $('#addMemberPassword').value
      })
    });
    $('#adminMessage').style.color = '#27755a';
    $('#adminMessage').textContent = data.message;
    $('#addMemberForm').reset();
    $('#addMemberPassword').value = '1234';
    await load();
  } catch (error) {
    $('#adminMessage').style.color = '#b33c3c';
    $('#adminMessage').textContent = error.message;
  }
});

$('#memberDeleteList').addEventListener('click', async event => {
  const button = event.target.closest('.delete-member-button');
  if (!button) return;
  if (!confirm('이 이용자를 삭제하시겠습니까?')) return;
  try {
    const data = await api('/api/admin/users/' + encodeURIComponent(button.dataset.id), { method:'DELETE' });
    $('#adminMessage').style.color = '#27755a';
    $('#adminMessage').textContent = data.message;
    await load();
  } catch (error) {
    $('#adminMessage').style.color = '#b33c3c';
    $('#adminMessage').textContent = error.message;
  }
});

document.addEventListener('click', event => {
  const chip = event.target.closest('.name-chip[data-member]');
  if (!chip) return;
  const name = chip.dataset.member;
  selectedMemberName = selectedMemberName === name ? null : name;
  renderSchedule();
  renderMembers();

  const availableNames = $('#availableNames');
  const unavailableNames = $('#unavailableNames');
  if (!$('#timeDetails').hidden && availableNames && unavailableNames) {
    const title = $('#detailTitle').textContent;
    const match = title.match(/^(.+?) (\d{2}:\d{2})$/);
    if (match) {
      availableNames.innerHTML = chips(namesFor(match[1], match[2]));
      unavailableNames.innerHTML = chips(users.map(user => user.name).filter(member => !namesFor(match[1], match[2]).includes(member)));
    }
  }
});

load().catch(error => alert(error.message));
