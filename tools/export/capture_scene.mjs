#!/usr/bin/env node
/**
 * Headless Chrome CLI driver for tools/export/export-scene.js
 * ============================================================
 * Opens the live Vite dev server (http://127.0.0.1:5173/?shot) in an isolated
 * headless Chrome instance, waits for all scene modules to finish booting,
 * dynamically imports /tools/export/export-scene.js, and exports:
 *   - exports/scene.glb
 *   - exports/scene.meta.json
 *
 * Uses only Node 24 built-ins (fetch + WebSocket) — zero extra npm packages.
 *
 * Usage:
 *   node tools/export/capture_scene.mjs
 *   node tools/export/capture_scene.mjs --url http://127.0.0.1:5173/?shot --glb scene.glb --meta scene.meta.json
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean);

function parseArgs(argv) {
  const opts = {
    url: 'http://127.0.0.1:5173/?shot',
    glbName: 'scene.glb',
    metaName: 'scene.meta.json',
    cam: null,
    keepCityLanterns: false,
    maxTextureSize: 1024,
    timeoutMs: 90000,
    settleMs: 1800,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (a === '--glb' && argv[i + 1]) opts.glbName = argv[++i];
    else if (a === '--meta' && argv[i + 1]) opts.metaName = argv[++i];
    else if (a === '--cam' && argv[i + 1]) opts.cam = argv[++i];
    else if (a === '--keep-city-lanterns') opts.keepCityLanterns = true;
    else if (a === '--max-tex' && argv[i + 1]) opts.maxTextureSize = Number(argv[++i]);
    else if (a === '--timeout' && argv[i + 1]) opts.timeoutMs = Number(argv[++i]);
    else if (a === '--settle' && argv[i + 1]) opts.settleMs = Number(argv[++i]);
  }
  return opts;
}

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Google Chrome executable. Set CHROME_PATH env var.');
}

async function waitForDevToolsPort(portFile, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(portFile)) {
      const content = fs.readFileSync(portFile, 'utf8').trim();
      const port = Number(content.split(/\r?\n/)[0]);
      if (Number.isFinite(port) && port > 0) return port;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for headless Chrome DevTools port.');
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        const args = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (msg.params.type === 'error') console.error('[page error]', args);
        else if (args.includes('[export-scene]') || args.includes('[boot]')) console.log('[page]', args);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalAsync(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        JSON.stringify(res.exceptionDetails);
      throw new Error(`Page evaluation failed: ${desc}`);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

const CHROME_LOCK_PATH = '/tmp/moon_palace_chrome.lock';

function isPidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

async function acquireChromeLock(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const fd = fs.openSync(CHROME_LOCK_PATH, 'wx', 0o666);
      fs.writeSync(fd, `${process.pid}\n`);
      fs.closeSync(fd);
      return;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      let pid = NaN;
      try { pid = Number(fs.readFileSync(CHROME_LOCK_PATH, 'utf8').trim()); } catch {}
      if (!isPidAlive(pid)) {
        try { fs.unlinkSync(CHROME_LOCK_PATH); } catch {}
        continue;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error(`Timed out waiting for ${CHROME_LOCK_PATH}`);
}

function releaseChromeLock() {
  try {
    const pid = Number(fs.readFileSync(CHROME_LOCK_PATH, 'utf8').trim());
    if (pid === process.pid) fs.unlinkSync(CHROME_LOCK_PATH);
  } catch {}
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  await acquireChromeLock();
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moon-palace-export-'));
  const portFile = path.join(userDataDir, 'DevToolsActivePort');

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--window-size=1280,720',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  let stderrBuf = '';
  chrome.stderr.on('data', (d) => {
    stderrBuf += d.toString();
  });

  let client = null;
  try {
    const port = await waitForDevToolsPort(portFile);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('No inspectable page target found in headless Chrome.');
    }

    client = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await client.connect();
    await client.send('Page.enable');
    await client.send('Runtime.enable');

    console.log(`[capture] Navigating to ${opts.url} ...`);
    await client.send('Page.navigate', { url: opts.url });

    // Wait for window.__stats (retry if Vite HMR reloads the page mid-boot while authors edit)
    const waitExpr = `(async () => {
      const deadline = Date.now() + ${opts.timeoutMs};
      while (Date.now() < deadline) {
        if (window.__scene && window.__ctx && window.__stats && window.__stats.frames >= 4) {
          return { ready: true, frames: window.__stats.frames, assets: window.__ctx.assets?.list?.()?.length ?? 0 };
        }
        await new Promise(r => setTimeout(r, 150));
      }
      if (window.__scene && window.__ctx) return { ready: true, frames: window.__stats?.frames ?? 0 };
      throw new Error('Timed out waiting for Three.js scene boot');
    })()`;

    const camSetupExpr = opts.cam
      ? `(() => {
          const parts = ${JSON.stringify(opts.cam)}.split(',').map(Number);
          const [x, y, z, tx, ty, tz, fov] = parts;
          const ctx = window.__ctx;
          ctx.camera.position.set(x, y, z);
          ctx.controls.target.set(tx, ty, tz);
          if (Number.isFinite(fov)) ctx.camera.fov = fov;
          ctx.camera.updateProjectionMatrix();
          ctx.controls.update();
          ctx.events?.dispatchEvent?.(new CustomEvent('view', { detail: 'custom' }));
          return { cam: [x, y, z], target: [tx, ty, tz], fov: ctx.camera.fov };
        })()`
      : null;

    const exportExpr = `(async () => {
      const mod = await import('/tools/export/export-scene.js');
      return await mod.exportScene(${JSON.stringify({
        glbName: opts.glbName,
        metaName: opts.metaName,
        maxTextureSize: opts.maxTextureSize,
        stopLoop: true,
        keepCityLanterns: opts.keepCityLanterns,
      })});
    })()`;

    let result = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const bootInfo = await client.evalAsync(waitExpr);
        console.log('[capture] Scene booted:', bootInfo);
        if (camSetupExpr) {
          const camRes = await client.evalAsync(camSetupExpr);
          console.log('[capture] Custom camera set:', camRes);
        }
        if (opts.settleMs > 0) {
          await new Promise((r) => setTimeout(r, opts.settleMs));
        }
        console.log('[capture] Running /tools/export/export-scene.js ...');
        result = await client.evalAsync(exportExpr);
        break;
      } catch (e) {
        if (attempt < 4 && /navigated|context was destroyed|execution context/i.test(e.message)) {
          console.log(`[capture] Page reloaded via HMR during attempt ${attempt}; waiting & retrying...`);
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw e;
      }
    }
    console.log('[capture] Result:', JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('[capture] Failed:', err.message);
    if (stderrBuf) console.error('[chrome stderr]', stderrBuf.slice(-800));
    process.exitCode = 1;
  } finally {
    client?.close();
    chrome.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    try {
      chrome.kill('SIGKILL');
    } catch {}
    releaseChromeLock();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
    process.exit(process.exitCode || 0);
  }
}

main();
