// Servidor local que ejecuta el Worker de licencias contra la base simulada (scripts/mock-turso.mjs :8787).
// Solo para pruebas: devuelve el código de acceso en la respuesta (DEV_RETURN_CODE=1) y no envía correos.
import http from 'node:http';
import worker from '../cloudflare-worker/license-worker.js';

const env = { TURSO_URL: 'http://localhost:8787', TURSO_TOKEN: 'mock', MASTER_LICENSE_KEY: '', DEV_RETURN_CODE: '1', CODE_SECRET: 'dev' };
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const request = new Request('http://localhost:8788' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
  const resp = await worker.fetch(request, env, {});
  res.writeHead(resp.status, Object.fromEntries(resp.headers));
  res.end(Buffer.from(await resp.arrayBuffer()));
}).listen(8788, () => console.log('license worker dev on :8788'));
