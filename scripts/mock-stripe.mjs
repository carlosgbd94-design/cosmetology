// Stripe simulado (:8789): registra cada llamada y devuelve una URL de pago falsa. Solo para pruebas locales.
import http from 'node:http';
export const calls = [];
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
  calls.push({ path: req.url, auth: req.headers.authorization, body });
  console.log(req.url, JSON.stringify(body));
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/calls') return res.end(JSON.stringify(calls));
  res.end(JSON.stringify({ id: 'cs_test_1', url: 'http://localhost:8789/pay/' + req.url.split('/').pop() }));
}).listen(8789, () => console.log('mock stripe on :8789'));
