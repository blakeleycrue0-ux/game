// La web y sus funciones en este ordenador, con un almacén de prueba de verdad (@netlify/blobs/server).
import { createServer as http } from 'node:http';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { createServer as vite } from 'vite';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream' };
export async function serve({ port = 0, root = 'dist', key = 'clave-de-prueba-solo-local-123' } = {}) {
  const blobs = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), 'alpine-')), token: 'x' }), b = await blobs.start();
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: `http://127.0.0.1:${b.port}`, uncachedEdgeURL: `http://127.0.0.1:${b.port}`, token: 'x', siteID: 'prueba' })).toString('base64'); process.env.ALPINE_PANEL = key; process.env.ALPINE_LOCAL = '1';
  const v = await vite({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), mod = async (p) => v.ssrLoadModule(p);
  const fn = { '/api/e': (await mod('/netlify/functions/e.mts')).default, '/panel': (await mod('/netlify/functions/panel.mts')).default }; fn['/panel/datos'] = fn['/panel']; const sent = { bytes: 0, files: [] };
  const srv = http(async (q, r) => {
    const u = new URL(q.url, `http://${q.headers.host}`), f = fn[u.pathname];
    if (f) { const c = []; for await (const d of q) c.push(d); const x = await f(new Request(u, { method: q.method, headers: Object.fromEntries(Object.entries(q.headers).filter(([k]) => !/^(connection|content-length|transfer-encoding)$/.test(k))), body: c.length ? Buffer.concat(c) : undefined })); r.writeHead(x.status, Object.fromEntries(x.headers)); r.end(Buffer.from(await x.arrayBuffer())); return; }
    const p = join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)); if (!existsSync(p)) { r.writeHead(404); r.end(); return; } const d = readFileSync(p); sent.bytes += d.length; sent.files.push(u.pathname); r.writeHead(200, { 'content-type': TYPE[extname(p)] ?? 'application/octet-stream', 'cache-control': u.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }); r.end(d);
  }); await new Promise((ok) => srv.listen(port, '127.0.0.1', ok));
  return { url: `http://localhost:${srv.address().port}`, key, sent, data: await mod('/netlify/lib/datos.ts'), stop: async () => { srv.close(); srv.closeAllConnections(); await v.close(); await blobs.stop(); } };
}
if (process.argv[1].endsWith('servidor.mjs')) { const s = await serve({ port: 8787 }); console.log(s.url, '· panel:', s.url + '/panel', '· clave:', s.key); }
