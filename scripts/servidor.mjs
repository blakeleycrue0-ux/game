// La web y sus funciones en este ordenador, con un almacén de prueba de verdad (@netlify/blobs/server).
import { createServer as http } from 'node:http';
import { createHmac } from 'node:crypto';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import { createServer as vite } from 'vite';
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };
/** servicio de cuentas de prueba: el mismo programa que usa Netlify (GoTrue), en CUENTAS */
const ID = process.env.CUENTAS ?? 'http://127.0.0.1:9999', b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
function operator(url) { const a = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '0', exp: Math.floor(Date.now() / 1000) + 9e4, app_metadata: { roles: ['admin'] } })}`; globalThis.netlifyIdentityContext = { url, token: `${a}.${createHmac('sha256', process.env.CUENTAS_CLAVE ?? 'prueba-local').update(a).digest('base64url')}` }; }
export async function serve({ port = 0, root = 'dist', key = 'clave-de-prueba-solo-local-123' } = {}) {
  const blobs = new BlobsServer({ directory: mkdtempSync(join(tmpdir(), 'alpine-')), token: 'x' }), b = await blobs.start();
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: `http://127.0.0.1:${b.port}`, uncachedEdgeURL: `http://127.0.0.1:${b.port}`, token: 'x', siteID: 'prueba' })).toString('base64'); process.env.ALPINE_PANEL = key; process.env.ALPINE_LOCAL = '1';
  const v = await vite({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } }), mod = async (p) => v.ssrLoadModule(p);
  const fn = { '/api/e': (await mod('/netlify/functions/e.mts')).default, '/api/partida': (await mod('/netlify/functions/partida.mts')).default, '/panel': (await mod('/netlify/functions/panel.mts')).default }; fn['/panel/datos'] = fn['/panel']; const sent = { bytes: 0, files: [] }, net = { down: false };
  const srv = http(async (q, r) => {
    const u = new URL(q.url, `http://${q.headers.host}`), f = fn[u.pathname];
    if (u.pathname.startsWith('/.netlify/identity')) { if (net.down) { r.writeHead(503); r.end(); return; } const c = []; for await (const d of q) c.push(d); try { const x = await fetch(ID + u.pathname.slice(18) + u.search, { method: q.method, headers: Object.fromEntries(Object.entries(q.headers).filter(([k]) => /^(authorization|content-type|accept)$/.test(k))), body: c.length ? Buffer.concat(c) : undefined }); r.writeHead(x.status, { 'content-type': x.headers.get('content-type') ?? 'application/json' }); r.end(Buffer.from(await x.arrayBuffer())); } catch { r.writeHead(404); r.end(); } return; }
    if (f && net.down && u.pathname === '/api/partida') { r.writeHead(503); r.end(); return; }
    if (f) { const c = []; for await (const d of q) c.push(d); const x = await f(new Request(u, { method: q.method, headers: Object.fromEntries(Object.entries(q.headers).filter(([k]) => !/^(connection|content-length|transfer-encoding)$/.test(k))), body: c.length ? Buffer.concat(c) : undefined })); r.writeHead(x.status, Object.fromEntries(x.headers)); r.end(Buffer.from(await x.arrayBuffer())); return; }
    const p = join(root, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)); if (!existsSync(p)) { r.writeHead(404); r.end(); return; } const d = readFileSync(p), rg = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? ''); if (rg) { const i = +rg[1], e = rg[2] ? Math.min(+rg[2], d.length - 1) : d.length - 1; sent.files.push(u.pathname); sent.bytes += e - i + 1; r.writeHead(206, { 'content-type': TYPE[extname(p)] ?? 'application/octet-stream', 'content-range': `bytes ${i}-${e}/${d.length}`, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable' }); r.end(d.subarray(i, e + 1)); return; } sent.bytes += d.length; sent.files.push(u.pathname); r.writeHead(200, { 'content-type': TYPE[extname(p)] ?? 'application/octet-stream', 'cache-control': u.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }); r.end(d);
  }); await new Promise((ok) => srv.listen(port, '127.0.0.1', ok));
  operator(`http://localhost:${srv.address().port}/.netlify/identity`);
  return { net, url: `http://localhost:${srv.address().port}`, key, sent, data: await mod('/netlify/lib/datos.ts'), stop: async () => { srv.close(); srv.closeAllConnections(); await v.close(); await blobs.stop(); } };
}
if (process.argv[1].endsWith('servidor.mjs')) { const s = await serve({ port: 8787 }); console.log(s.url, '· panel:', s.url + '/panel', '· clave:', s.key); }
