import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXPORTS_DIR = path.resolve(ROOT_DIR, 'exports');

/**
 * Dev-only middleware:
 *   POST /__export?name=<filename>   (or POST /__export/<filename> or header X-Export-Name)
 * Streams raw request body (binary GLB or JSON sidecar) into exports/<filename>.
 */
function sceneExportMiddlewarePlugin() {
  return {
    name: 'moon-palace-scene-export',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/favicon.ico', (req, res, next) => {
        if (req.method === 'GET' || req.method === 'HEAD') {
          res.statusCode = 204;
          res.end();
          return;
        }
        next();
      });
      server.middlewares.use('/__export', (req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Export-Name');

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method !== 'POST') {
          next();
          return;
        }

        try {
          const url = new URL(req.url || '/', 'http://127.0.0.1');
          const rawPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
          const rawName =
            url.searchParams.get('name') ||
            url.searchParams.get('file') ||
            req.headers['x-export-name'] ||
            rawPath;

          const relName = String(rawName || '').trim();
          if (!relName) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Missing export filename (?name=... or /__export/<name>)' }));
            return;
          }

          const targetPath = path.resolve(EXPORTS_DIR, relName);
          if (targetPath !== EXPORTS_DIR && !targetPath.startsWith(EXPORTS_DIR + path.sep)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Invalid export path outside exports/' }));
            return;
          }

          const isAppend = url.searchParams.get('append') === '1';
          fs.mkdirSync(path.dirname(targetPath), { recursive: true });
          const fd = fs.openSync(targetPath, isAppend ? 'a' : 'w');
          let bytes = 0;

          req.on('data', (chunk) => {
            bytes += chunk.length;
            fs.writeSync(fd, chunk);
          });
          req.on('error', (err) => {
            try { fs.closeSync(fd); } catch {}
            if (!res.headersSent) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: err.message }));
            }
          });
          req.on('end', () => {
            try { fs.closeSync(fd); } catch {}
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                ok: true,
                name: path.relative(EXPORTS_DIR, targetPath),
                path: path.relative(ROOT_DIR, targetPath),
                bytes,
              })
            );
          });
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
    },
  };
}

export default defineConfig({
  // Relative base works identically at root (/) and on GitHub Pages (/repo-name/).
  base: './',
  plugins: [sceneExportMiddlewarePlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    fs: {
      allow: [ROOT_DIR],
    },
    watch: {
      ignored: ['**/exports/**', '**/renders/**', '**/public/assets/**'],
    },
  },
  build: {
    outDir: 'dist',
    // Keep Vite JS/WASM chunks separate from public/assets/ GLBs.
    assetsDir: 'chunks',
    chunkSizeWarningLimit: 900,
  },
});
