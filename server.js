const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3000;
const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const DAYS = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'weekly-scheduler-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

// Render에서 발급받은 본인의 공개 URL 입력
const RENDER_URL = 'https://scheduler-i25o.onrender.com';
// 4분마다 자기 자신에게 GET 요청 전송
setInterval(() => {
  https.get(RENDER_URL, (res) => {
    console.log(`Self-ping status: ${res.statusCode}`);
  }).on('error', (err) => {
    console.error(`Self-ping error: ${err.message}`);
  });
}, 4 * 60 * 1000);

function readUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); }
  catch { return []; }
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

function publicUser(user) {
  return { id: user.id, name: user.name, availability: user.availability || {} };
}

app.get('/api/me', (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  const user = readUsers().find(item => item.id === req.session.userId);
  res.json({ user: user ? publicUser(user) : null });
});

app.post('/api/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const password = String(req.body.password || '');
  if (!name || name.length > 20) return res.status(400).json({ message: '이름을 1~20자로 입력해주세요.' });
  if (password.length < 4) return res.status(400).json({ message: '비밀번호는 4자 이상이어야 합니다.' });

  const users = readUsers();
  if (users.some(user => user.name.toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ message: '이미 사용 중인 이름입니다.' });
  }

  const user = {
    id: String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8),
    name,
    passwordHash: await bcrypt.hash(password, 10),
    availability: {}
  };
  users.push(user);
  writeUsers(users);
  req.session.userId = user.id;
  res.status(201).json({ user: publicUser(user) });
});

app.post('/api/login', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const password = String(req.body.password || '');
  const user = readUsers().find(item => item.name.toLowerCase() === name.toLowerCase());
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ message: '이름 또는 비밀번호가 올바르지 않습니다.' });
  }
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/schedule', (req, res) => {
  const users = readUsers().filter(user => user.id !== 'admin').map(publicUser);
  res.json({ days: DAYS, users });
});

app.put('/api/availability', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ message: '로그인이 필요합니다.' });
  const { day, time, available } = req.body;
  if (!DAYS.includes(day) || typeof time !== 'string' || typeof available !== 'boolean') {
    return res.status(400).json({ message: '잘못된 요청입니다.' });
  }

  const users = readUsers();
  const user = users.find(item => item.id === req.session.userId);
  if (!user) return res.status(401).json({ message: '로그인 정보를 찾을 수 없습니다.' });
  user.availability ||= {};
  user.availability[day] ||= [];

  const set = new Set(user.availability[day]);
  available ? set.add(time) : set.delete(time);
  user.availability[day] = [...set];
  writeUsers(users);
  res.json({ user: publicUser(user) });
});

app.put('/api/password', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ message: '로그인이 필요합니다.' });
  const currentPassword = String(req.body.currentPassword || '');
  const newPassword = String(req.body.newPassword || '');
  if (newPassword.length < 4) {
    return res.status(400).json({ message: '새 비밀번호는 4자 이상이어야 합니다.' });
  }

  const users = readUsers();
  const user = users.find(item => item.id === req.session.userId);
  if (!user) return res.status(401).json({ message: '로그인 정보를 찾을 수 없습니다.' });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    return res.status(401).json({ message: '현재 비밀번호가 올바르지 않습니다.' });
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  writeUsers(users);
  res.json({ ok: true, message: '비밀번호가 변경되었습니다.' });
});

const INITIAL_MEMBERS = [
  '이길흥', '김소연', '김영준', '박구만', '임원식', '신일훈', '조현우',
  '윤재영', '김태희', '정성봉', '이태진', '김광호', '이귀형', '정재영'
];

async function ensureInitialMembers() {
  const users = readUsers();
  let changed = false;
  if (!users.some(user => user.id === 'admin')) {
    users.push({
      id: 'admin',
      name: 'admin',
      passwordHash: await bcrypt.hash('1234', 10),
      availability: {}
    });
    changed = true;
  }
  for (const name of INITIAL_MEMBERS) {
    if (!users.some(user => user.name.toLowerCase() === name.toLowerCase())) {
      users.push({
        id: 'member-' + name,
        name,
        passwordHash: await bcrypt.hash('1234', 10),
        availability: {}
      });
      changed = true;
    }
  }
  if (changed) writeUsers(users);
}

function isAdminUser(userId) {
  return userId === 'admin';
}

app.post('/api/admin/reset', (req, res) => {
  if (!isAdminUser(req.session.userId)) {
    return res.status(403).json({ message: '관리자 권한이 필요합니다.' });
  }
  const users = readUsers();
  users.forEach(user => {
    if (user.id !== 'admin') user.availability = {};
  });
  writeUsers(users);
  res.json({ ok: true, message: '전체 스케줄이 초기화되었습니다.' });
});

app.put('/api/admin/availability', (req, res) => {
  if (!isAdminUser(req.session.userId)) {
    return res.status(403).json({ message: '관리자 권한이 필요합니다.' });
  }
  const { day, time, names } = req.body;
  const validTimes = [];
  for (let hour = 9; hour <= 22; hour++) {
    validTimes.push(`${String(hour).padStart(2, '0')}:00`);
  }
  if (!DAYS.includes(day) || !validTimes.includes(time) || !Array.isArray(names)) {
    return res.status(400).json({ message: '요일, 시간 또는 참여자 목록이 올바르지 않습니다.' });
  }

  const users = readUsers();
  const selectedNames = new Set(names.map(name => String(name).trim()).filter(Boolean));
  users.forEach(user => {
    if (user.id === 'admin') return;
    user.availability ||= {};
    user.availability[day] ||= [];
    const set = new Set(user.availability[day]);
    if (selectedNames.has(user.name)) set.add(time);
    else set.delete(time);
    user.availability[day] = [...set];
  });
  writeUsers(users);
  res.json({ ok: true, message: '특정 시간 참여자가 수정되었습니다.' });
});

app.post('/api/admin/users', async (req, res) => {
  if (!isAdminUser(req.session.userId)) {
    return res.status(403).json({ message: '관리자 권한이 필요합니다.' });
  }
  const name = String(req.body.name || '').trim();
  const password = String(req.body.password || '1234');
  if (!name || name.length > 20) {
    return res.status(400).json({ message: '이름을 1~20자로 입력해주세요.' });
  }
  if (password.length < 4) {
    return res.status(400).json({ message: '비밀번호는 4자 이상이어야 합니다.' });
  }

  const users = readUsers();
  if (users.some(user => user.id !== 'admin' && user.name.toLowerCase() === name.toLowerCase())) {
    return res.status(409).json({ message: '이미 사용 중인 이름입니다.' });
  }
  users.push({
    id: 'member-' + name,
    name,
    passwordHash: await bcrypt.hash(password, 10),
    availability: {}
  });
  writeUsers(users);
  res.status(201).json({ ok: true, message: `${name} 이용자가 추가되었습니다.` });
});

app.delete('/api/admin/users/:id', (req, res) => {
  if (!isAdminUser(req.session.userId)) {
    return res.status(403).json({ message: '관리자 권한이 필요합니다.' });
  }
  const id = req.params.id;
  if (!id || id === 'admin') {
    return res.status(400).json({ message: '삭제할 이용자를 선택해주세요.' });
  }

  const users = readUsers();
  const target = users.find(user => user.id === id);
  if (!target || target.id === 'admin') {
    return res.status(404).json({ message: '이용자를 찾을 수 없습니다.' });
  }
  writeUsers(users.filter(user => user.id !== id));
  res.json({ ok: true, message: `${target.name} 이용자가 삭제되었습니다.` });
});

ensureInitialMembers().then(() => {
  app.listen(PORT, () => console.log(`Scheduler running at http://localhost:${PORT}`));
}).catch(error => {
  console.error('Failed to initialize members:', error);
  process.exit(1);
});
