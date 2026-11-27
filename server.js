import express from 'express';
import fs from 'fs';
const { ANTHROPIC_API_KEY, TELEGRAM_TOKEN, ADMIN_PASSWORD, RENDER_EXTERNAL_URL, PORT = 3000 } = process.env;
const MODEL = 'claude-sonnet-4-6';
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));

// ---- состояние (админка управляет им) ----
const FILE = 'state.json';
const def = { features: { chat: true, code: true, notes: true, solve: true, telegram: true }, pausedUntil: 0, off: false, stats: { web: 0, tg: 0 } };
let S = def;
try { S = { ...def, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
const save = () => { try { fs.writeFileSync(FILE, JSON.stringify(S)); } catch {} };
const isDown = () => S.off || Date.now() < S.pausedUntil;

// ---- мозг Cloup ----
const BASE = 'Ты Cloup — универсальный ИИ-помощник. Отвечай на языке пользователя, чётко и по делу.';
const MODES = {
  chat: BASE,
  code: BASE + ' Режим кода: пиши рабочий код в блоках ```, коротко объясняй.',
  notes: BASE + ' Режим конспектов: делай структурированный конспект — заголовки, тезисы, определения.',
  solve: BASE + ' Режим задач: решай по шагам, проверяй ответ.'
};
async function ask(mode, history) {
  if (!ANTHROPIC_API_KEY) return 'Не задан ANTHROPIC_API_KEY.';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: 2000, system: MODES[mode] || MODES.chat, messages: history })
  });
  const d = await r.json();
  return d.content?.map(c => c.text || '').join('') || 'Ошибка: ' + (d.error?.message || 'нет ответа');
}

// ---- сайт ----
app.post('/api/chat', async (req, res) => {
  const { message, mode = 'chat', history = [] } = req.body;
  if (isDown()) return res.json({ reply: 'Cloup сейчас отдыхает. Загляни позже.' });
  if (!S.features[mode]) return res.json({ reply: 'Этот режим сейчас выключен.' });
  S.stats.web++; save();
  const msgs = [...history.slice(-12), { role: 'user', content: String(message).slice(0, 8000) }];
  res.json({ reply: await ask(mode, msgs) });
});
app.get('/api/status', (_, res) => res.json({ down: isDown(), features: S.features }));

// ---- админка ----
const auth = (req, res, next) => ADMIN_PASSWORD && req.get('x-admin') === ADMIN_PASSWORD ? next() : res.status(401).json({ error: 'no' });
app.get('/api/admin/state', auth, (_, res) => res.json(S));
app.post('/api/admin/state', auth, (req, res) => {
  const { features, off, pauseMinutes } = req.body;
  if (features) S.features = { ...S.features, ...features };
  if (typeof off === 'boolean') S.off = off;
  if (pauseMinutes !== undefined) S.pausedUntil = pauseMinutes ? Date.now() + pauseMinutes * 60000 : 0;
  save(); res.json(S);
});

// ---- Telegram (webhook) ----
const mem = new Map();
const tg = (m, b) => fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/${m}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
if (TELEGRAM_TOKEN) {
  const path = '/tg/' + TELEGRAM_TOKEN;
  app.post(path, async (req, res) => {
    res.sendStatus(200);
    const m = req.body.message; if (!m?.text) return;
    const id = m.chat.id;
    if (m.text === '/start') return tg('sendMessage', { chat_id: id, text: 'Я Cloup. Пиши вопрос, код или задачу.' });
    if (isDown() || !S.features.telegram) return tg('sendMessage', { chat_id: id, text: 'Cloup сейчас отдыхает.' });
    let mode = 'chat', text = m.text;
    const cmd = text.match(/^\/(code|notes|solve)\s+([\s\S]+)/);
    if (cmd) { mode = cmd[1]; text = cmd[2]; }
    if (!S.features[mode]) return tg('sendMessage', { chat_id: id, text: 'Этот режим выключен.' });
    const h = [...(mem.get(id) || []), { role: 'user', content: text }].slice(-12);
    const reply = await ask(mode, h);
    mem.set(id, [...h, { role: 'assistant', content: reply }]);
    S.stats.tg++; save();
    tg('sendMessage', { chat_id: id, text: reply.slice(0, 4000) });
  });
  if (RENDER_EXTERNAL_URL) tg('setWebhook', { url: RENDER_EXTERNAL_URL + path });
}
app.listen(PORT, () => console.log('Cloup on', PORT));
