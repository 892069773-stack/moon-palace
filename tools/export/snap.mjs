#!/usr/bin/env node
/**
 * Isolated Headless Chrome Screenshot & Telemetry CLI — 广寒 · 月下宫殿
 * =====================================================================
 * Captures deterministic PNGs from http://127.0.0.1:5173 using Node 24 built-ins
 * (fetch + WebSocket) and local Google Chrome — zero extra npm packages, zero
 * dependence on chrome-devtools MCP.
 *
 * Usage:
 *   node tools/export/snap.mjs --views hero,palace,stairsMid --size 1600x900 --out renders/snaps
 *   node tools/export/snap.mjs --views all --out /tmp/shots
 *   node tools/export/snap.mjs --cam 0,258,-632,0,258,-640,42 --out renders/snaps
 *   node tools/export/snap.mjs --cam col_base:12,258,-660,0,257,-664,35 --size 1600x900 --out /tmp/cu
 *   node tools/export/snap.mjs --views hero,city,street --perf --size 1920x1080 --out /tmp/perf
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

function parseCamSpec(raw, idx) {
  let name = idx === 0 ? 'custom' : `custom_${idx + 1}`;
  let coords = raw;
  if (raw.includes(':')) {
    const colon = raw.indexOf(':');
    name = raw.slice(0, colon).trim() || name;
    coords = raw.slice(colon + 1);
  }
  const nums = coords.split(',').map((s) => Number(s.trim()));
  if (nums.length < 6 || nums.some((n) => !Number.isFinite(n))) {
    throw new Error(`Invalid --cam '${raw}'. Expected [name:]x,y,z,tx,ty,tz[,fov]`);
  }
  return {
    name,
    pos: [nums[0], nums[1], nums[2]],
    target: [nums[3], nums[4], nums[5]],
    fov: nums.length >= 7 ? nums[6] : 50,
  };
}

function parseArgs(argv) {
  const opts = {
    baseUrl: 'http://127.0.0.1:5173/',
    views: [],
    cams: [],
    width: 1600,
    height: 900,
    outDir: 'renders/snaps',
    prefix: '',
    only: null,
    dpr: null,
    shot: true,
    settleMs: 1800,
    viewWaitMs: 1150,
    timeoutMs: 60000,
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '--views' || a === '-v') && argv[i + 1]) {
      opts.views.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a === '--cam' && argv[i + 1]) {
      opts.cams.push(parseCamSpec(argv[++i], opts.cams.length));
    } else if (a === '--size' && argv[i + 1]) {
      const [w, h] = argv[++i].toLowerCase().split('x').map(Number);
      if (w > 0 && h > 0) {
        opts.width = w;
        opts.height = h;
      }
    } else if ((a === '--out' || a === '-o') && argv[i + 1]) {
      opts.outDir = argv[++i];
    } else if (a === '--prefix' && argv[i + 1]) {
      opts.prefix = argv[++i];
    } else if (a === '--url' && argv[i + 1]) {
      opts.baseUrl = argv[++i];
    } else if (a === '--only' && argv[i + 1]) {
      opts.only = argv[++i];
    } else if (a === '--dpr' && argv[i + 1]) {
      opts.dpr = argv[++i];
    } else if (a === '--no-shot' || a === '--perf') {
      opts.shot = false;
    } else if (a === '--settle' && argv[i + 1]) {
      opts.settleMs = Number(argv[++i]);
    } else if (a === '--view-wait' && argv[i + 1]) {
      opts.viewWaitMs = Number(argv[++i]);
    } else if (a === '--timeout' && argv[i + 1]) {
      opts.timeoutMs = Number(argv[++i]);
    } else if (a === '--json') {
      opts.json = true;
    } else if (a === '--help' || a === '-h') {
      console.log(
        'Usage: node tools/export/snap.mjs [--views hero,palace|all] [--cam [name:]x,y,z,tx,ty,tz[,fov]] ' +
          '[--size 1600x900] [--out renders/snaps] [--only sky,palace] [--dpr 2] [--perf] [--prefix p_]'
      );
      process.exit(0);
    }
  }

  if (opts.views.length === 0 && opts.cams.length === 0) {
    opts.views = ['hero'];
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
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error('Timed out waiting for headless Chrome DevTools port.');
}

class CDPClient {
  constructor(wsUrl, onError) {
    this.wsUrl = wsUrl;
    this.onError = onError;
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
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        const txt = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.onError?.(`console.error: ${txt}`);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        const txt = d?.exception?.description || d?.text || 'Uncaught exception';
        this.onError?.(`exception: ${txt}`);
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry?.level === 'error') {
        const u = msg.params.entry.url ? ` (${msg.params.entry.url})` : '';
        this.onError?.(`log.error: ${msg.params.entry.text}${u}`);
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
      throw new Error(`Page eval failed: ${desc}`);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

function buildTargetUrl(opts) {
  const u = new URL(opts.baseUrl);
  if (opts.shot) u.searchParams.set('shot', '');
  if (opts.only) u.searchParams.set('only', opts.only);
  if (opts.dpr) u.searchParams.set('dpr', String(opts.dpr));
  if (opts.views.length > 0 && opts.views[0] !== 'all') {
    u.searchParams.set('view', opts.views[0]);
  }
  return u.toString();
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
  let announced = false;
  while (Date.now() < deadline) {
    try {
      const fd = fs.openSync(CHROME_LOCK_PATH, 'wx', 0o666);
      fs.writeSync(fd, `${process.pid}\n`);
      fs.closeSync(fd);
      return true;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      let holderPid = NaN;
      try {
        holderPid = Number(fs.readFileSync(CHROME_LOCK_PATH, 'utf8').trim());
      } catch {}
      if (!isPidAlive(holderPid)) {
        try {
          fs.unlinkSync(CHROME_LOCK_PATH);
        } catch {}
        continue;
      }
      if (!announced) {
        console.log(`[snap] Waiting for ${CHROME_LOCK_PATH} (held by PID ${holderPid})...`);
        announced = true;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error(`Timed out waiting for ${CHROME_LOCK_PATH}`);
}

function releaseChromeLock() {
  try {
    const holder = Number(fs.readFileSync(CHROME_LOCK_PATH, 'utf8').trim());
    if (holder === process.pid) fs.unlinkSync(CHROME_LOCK_PATH);
  } catch {}
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(opts.outDir);
  fs.mkdirSync(outDir, { recursive: true });

  await acquireChromeLock();

  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'moon-palace-snap-'));
  const portFile = path.join(userDataDir, 'DevToolsActivePort');
  const consoleErrors = [];

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      `--window-size=${opts.width},${opts.height}`,
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  const cleanupSync = () => {
    try {
      chrome.kill('SIGKILL');
    } catch {}
    releaseChromeLock();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  };
  process.once('SIGINT', () => { cleanupSync(); process.exit(130); });
  process.once('SIGTERM', () => { cleanupSync(); process.exit(143); });

  let client = null;
  try {
    const port = await waitForDevToolsPort(portFile);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('No page target found in headless Chrome.');
    }

    client = new CDPClient(pageTarget.webSocketDebuggerUrl, (err) => consoleErrors.push(err));
    await client.connect();
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: opts.dpr ? Number(opts.dpr) : 1,
      mobile: false,
    });

    const url = buildTargetUrl(opts);
    await client.send('Page.navigate', { url });

    // Wait for boot + ready + async GLBs + settle (resilient to Vite HMR reloads)
    const bootExpr = `(async () => {
      const deadline = Date.now() + ${opts.timeoutMs};
      while (Date.now() < deadline) {
        if (window.__scene && window.__ctx && window.__stats && window.__stats.frames >= 3) {
          break;
        }
        await new Promise(r => setTimeout(r, 120));
      }
      if (!window.__scene || !window.__ctx) throw new Error('Timed out waiting for Three.js boot');
      await new Promise(r => setTimeout(r, ${opts.settleMs}));
      window.__ctx.requestShadowUpdate?.(2);
      await new Promise(r => setTimeout(r, 250));
      return {
        views: Object.keys(window.__ctx.views || {}),
        loadedAssets: window.__ctx.assets?.list?.() || [],
      };
    })()`;

    let bootMeta = null;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        bootMeta = await client.evalAsync(bootExpr);
        break;
      } catch (e) {
        if (attempt < 4 && /navigated|context was destroyed|execution context/i.test(e.message)) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        throw e;
      }
    }

    // Build capture plan: named views + custom --cam poses
    const jobs = [];
    for (const v of opts.views) {
      if (v.toLowerCase() === 'all') {
        for (const k of bootMeta.views) jobs.push({ kind: 'view', name: k });
      } else {
        jobs.push({ kind: 'view', name: v });
      }
    }
    for (const c of opts.cams) {
      jobs.push({ kind: 'cam', ...c });
    }

    const shots = [];
    for (const job of jobs) {
      let applyExpr;
      if (job.kind === 'view') {
        applyExpr = `(async () => {
          window.__setView(${JSON.stringify(job.name)});
          window.__ctx.requestShadowUpdate?.(1);
          await new Promise(r => setTimeout(r, ${opts.viewWaitMs}));
          return {
            stats: { ...window.__stats },
            loadedAssets: window.__ctx.assets?.list?.() || [],
          };
        })()`;
      } else {
        applyExpr = `(async () => {
          const { camera, controls } = window.__ctx;
          camera.position.set(${job.pos[0]}, ${job.pos[1]}, ${job.pos[2]});
          controls.target.set(${job.target[0]}, ${job.target[1]}, ${job.target[2]});
          camera.fov = ${job.fov};
          camera.updateProjectionMatrix();
          controls.update();
          window.__ctx.requestShadowUpdate?.(1);
          await new Promise(r => setTimeout(r, ${opts.viewWaitMs}));
          return {
            stats: { ...window.__stats },
            loadedAssets: window.__ctx.assets?.list?.() || [],
          };
        })()`;
      }

      let info = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          info = await client.evalAsync(applyExpr);
          break;
        } catch (e) {
          if (attempt < 3 && /navigated|context was destroyed|execution context/i.test(e.message)) {
            await new Promise((r) => setTimeout(r, 1200));
            await client.evalAsync(bootExpr);
            continue;
          }
          throw e;
        }
      }
      const { data } = await client.send('Page.captureScreenshot', { format: 'png' });
      const filePath = path.join(outDir, `${opts.prefix}${job.name}.png`);
      fs.writeFileSync(filePath, Buffer.from(data, 'base64'));

      const st = info.stats || {};
      shots.push({
        name: job.name,
        file: filePath,
        fps: st.fps ?? 0,
        calls: st.calls ?? 0,
        triangles: st.triangles ?? 0,
        resScale: st.resScale ?? 1,
        pixelRatio: st.pixelRatio ?? 1,
      });

      if (!opts.json) {
        console.log(
          `[snap] ${job.name.padEnd(12)} -> ${filePath} | fps=${st.fps ?? '?'} calls=${st.calls ?? '?'} ` +
            `tris=${(st.triangles ?? 0).toLocaleString()} resScale=${st.resScale ?? 1} dpr=${st.pixelRatio ?? 1}`
        );
      }
    }

    const finalAssets = await client.evalAsync('window.__ctx.assets?.list?.() || []');
    const summary = {
      url,
      size: `${opts.width}x${opts.height}`,
      loadedAssetsCount: finalAssets.length,
      loadedAssets: finalAssets,
      consoleErrorCount: consoleErrors.length,
      consoleErrors,
      shots,
    };

    if (opts.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(
        `[snap] Done: ${shots.length} shot(s) | ctx.assets loaded=${finalAssets.length} ` +
          `[${finalAssets.slice(0, 12).join(', ')}${finalAssets.length > 12 ? ', ...' : ''}] | consoleErrors=${consoleErrors.length}`
      );
      for (const e of consoleErrors) console.error('  [ERR]', e);
    }
  } finally {
    client?.close();
    try {
      chrome.kill('SIGTERM');
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
    try {
      chrome.kill('SIGKILL');
    } catch {}
    releaseChromeLock();
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('[snap] Fatal:', err.message);
  process.exit(1);
});
