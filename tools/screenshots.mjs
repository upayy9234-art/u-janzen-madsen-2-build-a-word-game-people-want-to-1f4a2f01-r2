// Renders the four entry screenshots from the real game in headless Chromium.
// Run: node tools/screenshots.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameDir = join(root, 'game');
const shotDir = join(root, 'screenshots');
mkdirSync(shotDir, { recursive: true });

// Load the game logic to plan a strong, charm-hitting word sequence.
const html = readFileSync(join(gameDir, 'index.html'), 'utf8');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(html.match(/<script>([\s\S]*)<\/script>/)[1], sandbox);
const C = sandbox.Chainlight;

function strongBot(state) {
  let best = null;
  let bestValue = -Infinity;
  for (const w of C.DICT_WORDS) {
    if (state.required && w[0] !== state.required) continue;
    if (state.used.has(w)) continue;
    const s = C.scoreWord(state, w);
    if (!s.valid) continue;
    const value = s.breakdown.total + (s.nextDifficulty.brave ? 2 : 0) + Math.min(2, s.nextDifficulty.count / 50);
    if (value > bestValue) { bestValue = value; best = w; }
  }
  return best;
}

const SEED = 42;
const planState = C.newGame(SEED);
const words = [];
while (planState.phase === 'play') {
  const w = strongBot(planState);
  words.push(w);
  planState.input = w;
  C.submit(planState);
}
console.log('planned words:', words.join(' -> '), 'score:', planState.score);

// Static server for game/
const server = createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1).split('?')[0];
  try {
    const data = readFileSync(join(gameDir, name));
    res.writeHead(200, { 'content-type': name.endsWith('.css') ? 'text/css' : 'text/html' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const gameUrl = `http://127.0.0.1:${port}/index.html#seed=${SEED}`;

const profileDir = '/tmp/chainlight-pw-profile';
rmSync(profileDir, { recursive: true, force: true });
const chrome = spawn('/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--remote-debugging-port=9333',
  `--user-data-dir=${profileDir}`,
  '--window-size=1280,1050', 'about:blank'
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDebugger() {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9333/json/version');
      if (res.ok) return;
    } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error('chromium debugger did not start');
}
await waitForDebugger();

const targetRes = await fetch(`http://127.0.0.1:9333/json/new?${encodeURIComponent(gameUrl)}`, { method: 'PUT' });
const target = await targetRes.json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let msgId = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
function cdp(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}
async function evaluate(expression) {
  const res = await cdp('Runtime.evaluate', { expression, returnByValue: true });
  return res.result && res.result.result ? res.result.result.value : undefined;
}
async function key(k, text) {
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: text || '', unmodifiedText: text || '' });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k });
}
async function typeWord(word, submitWord) {
  for (const ch of word) {
    await key(ch, ch);
    await sleep(45);
  }
  if (submitWord) {
    await key('Enter');
    await sleep(220);
  }
}
async function capture(name) {
  let quality = 82;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await cdp('Page.captureScreenshot', { format: 'jpeg', quality, captureBeyondViewport: false });
    const data = Buffer.from(res.result.data, 'base64');
    if (data.length <= 262144 || attempt === 2) {
      writeFileSync(join(shotDir, name), data);
      console.log(`${name}: ${data.length} bytes (quality ${quality})`);
      return data.length;
    }
    quality -= 18;
  }
}

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1050, deviceScaleFactor: 1, mobile: false });
await cdp('Page.navigate', { url: gameUrl });
await sleep(900);

// 1: how-to screen
await capture('1-howto.jpg');

// Start the seeded game
await evaluate("document.getElementById('start-btn').click()");
await sleep(300);

// 2: gameplay with live preview (first word played, second word typed)
await typeWord(words[0], true);
await typeWord(words[1], false);
await sleep(200);
await capture('2-preview.jpg');

// 3: bonus moment (submit through a streak, capture during the flare)
await key('Enter');
await sleep(220);
await typeWord(words[2], true);
await typeWord(words[3], true);
await sleep(120);
await capture('3-bonus.jpg');

// 4: winning end screen
for (let i = 4; i < words.length; i++) {
  await typeWord(words[i], true);
}
await sleep(400);
const endTitle = await evaluate("document.getElementById('end-title').textContent");
console.log('end title:', endTitle);
await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1420, deviceScaleFactor: 1, mobile: false });
await evaluate("window.scrollTo(0, 0)");
await sleep(250);
await capture('4-win.jpg');

for (const name of ['1-howto.jpg', '2-preview.jpg', '3-bonus.jpg', '4-win.jpg']) {
  const size = statSync(join(shotDir, name)).size;
  console.log(`${name} final size ${size} ${size <= 262144 ? 'OK' : 'OVER LIMIT'}`);
}

ws.close();
chrome.kill('SIGKILL');
server.close();
