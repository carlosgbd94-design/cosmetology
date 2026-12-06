// Servidor Turso (Hrana over HTTP) SIMULADO para pruebas locales: usa un SQLite en archivo, así la app
// y las páginas públicas (enlaces de rutina, historia clínica, reservas) se prueban sin tocar la base real.
// Uso:  node scripts/mock-turso.mjs            (puerto 8787, archivo scripts/.mock-turso.db)
// App:  VITE_LIBSQL_DB_URL=http://localhost:8787 VITE_LIBSQL_DB_TOKEN=mock npx vite --port 5174
import http from 'http';
import { createClient } from '@libsql/client';

const PORT = Number(process.env.MOCK_TURSO_PORT || 8787);
const client = createClient({ url: 'file:scripts/.mock-turso.db' });

const toArg = a => {
  if (a.type === 'null') return null;
  if (a.type === 'integer') return Number(a.value);
  if (a.type === 'float') return Number(a.value);
  return a.value;
};
const toVal = v => {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'bigint') return { type: 'integer', value: String(v) };
  if (typeof v === 'number') return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  return { type: 'text', value: String(v) };
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', async () => {
    try {
      const { requests } = JSON.parse(body);
      const results = [];
      for (const r of requests) {
        if (r.type === 'close') { results.push({ type: 'ok', response: { type: 'close' } }); continue; }
        try {
          const rs = await client.execute({ sql: r.stmt.sql, args: (r.stmt.args || []).map(toArg) });
          results.push({ type: 'ok', response: { type: 'execute', result: {
            cols: rs.columns.map(name => ({ name })),
            rows: rs.rows.map(row => rs.columns.map((_, i) => toVal(row[i]))),
            affected_row_count: rs.rowsAffected,
            last_insert_rowid: rs.lastInsertRowid !== undefined ? String(rs.lastInsertRowid) : null
          } } });
        } catch (e) {
          results.push({ type: 'error', error: { message: String(e.message || e) } });
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ results }));
    } catch (e) {
      res.writeHead(400); res.end(String(e));
    }
  });
});
server.listen(PORT, () => console.log(`[mock-turso] http://localhost:${PORT} (scripts/.mock-turso.db)`));
