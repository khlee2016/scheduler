const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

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
  const users = readUsers().map(publicUser);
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

app.listen(PORT, () => console.log(`Scheduler running at http://localhost:${PORT}`));
