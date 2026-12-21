/* shot.js — drive headless chromium over CDP: screenshot + console + probes
   usage: node dev/shot.js <file> <out.png> <W> <H> <waitMs> [probeJs] */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = process.env.CHROME_BIN ||
  '/var/home/vodsej/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome';
const file = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3]);
const W = +process.argv[4] || 1280;
const H = +process.argv[5] || 720;
const WAIT = +process.argv[6] || 4000;
const PROBE = process.argv[7] || '';
const PORT = 9500 + Math.floor(Math.random() * 400);
const profile = path.join(__dirname, '.chrome-profile');

const args = [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--disable-lcd-text', '--force-device-scale-factor=1',
  '--user-data-dir=' + profile,
  '--remote-debugging-port=' + PORT,
  '--window-size=' + W + ',' + H,
  '--allow-file-access-from-files',
  'about:blank'
];
const child = spawn(CHROME, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeErr = '';
child.stderr.on('data', d => { chromeErr += d.toString(); });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url) {
  const r = await fetch(url);
  return r.json();
}

(async () => {
  let targets = null;
  for (let i = 0; i < 80; i++) {
    try { targets = await getJSON('http://127.0.0.1:' + PORT + '/json/list'); break; }
    catch (e) { await sleep(250); }
  }
  if (!targets) { console.error('chrome did not start\n' + chromeErr.slice(-800)); process.exit(1); }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const logs = [];
  await new Promise(res => ws.addEventListener('open', res));
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.consoleAPICalled')
      logs.push('[' + m.params.type + '] ' + m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Runtime.exceptionThrown')
      logs.push('[EXCEPTION] ' + JSON.stringify(m.params.exceptionDetails.exception?.description ||
        m.params.exceptionDetails.text));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
      logs.push('[log] ' + m.params.entry.text);
  });
  const send = (method, params) => new Promise(res => {
    const mid = ++id;
    pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride',
    { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  await send('Page.navigate', { url: 'file://' + file });
  if (process.env.INIT) {
    await sleep(900);
    const r0 = await send('Runtime.evaluate', { expression: process.env.INIT, returnByValue: true });
    if (r0.result && r0.result.exceptionDetails)
      console.log('INIT EXC: ' + JSON.stringify(r0.result.exceptionDetails).slice(0, 300));
  }
  await sleep(WAIT);
  let probeOut = null;
  if (PROBE) {
    const r = await send('Runtime.evaluate', { expression: PROBE, returnByValue: true, awaitPromise: true });
    probeOut = r.result?.result?.value ?? r.result?.exceptionDetails?.text ?? null;
  }
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  if (shot.result && shot.result.data) {
    fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
    console.log('saved ' + out + ' (' + (fs.statSync(out).size / 1024).toFixed(0) + ' KB)');
  } else {
    console.log('screenshot failed: ' + JSON.stringify(shot).slice(0, 400));
  }
  if (probeOut !== null) console.log('PROBE: ' + (typeof probeOut === 'string' ? probeOut : JSON.stringify(probeOut)));
  if (logs.length) console.log('--- console ---\n' + logs.slice(0, 40).join('\n'));
  else console.log('--- console clean ---');
  ws.close();
  child.kill('SIGKILL');
  process.exit(0);
})().catch(e => { console.error(e); child.kill('SIGKILL'); process.exit(1); });
