const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 8080;           // Cloud Run은 PORT=8080을 주입
const VERSION = process.env.APP_VERSION || 'dev';

// DATABASE_URL이 있을 때만 DB 연결 (Compose: 있음 / Cloud Run: 없음)
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : null;

// 유휴 연결이 끊겨도(DB 재시작 등) 프로세스가 죽지 않게 처리 → /ready가 503으로 감지
if (pool) {
  pool.on('error', (err) => {
    console.error('[pg pool] idle client error:', err.message);
  });
}

app.get('/', (req, res) => {
  res.json({ service: 'oss-week10-api', version: VERSION, db: pool ? 'configured' : 'none' });
});

// Liveness: 프로세스가 살아 있는지 (DB와 무관)
app.get('/health', (req, res) => {
  if (process.env.SIMULATE_UNHEALTHY === 'true') {
    return res.status(503).json({ status: 'unhealthy', reason: 'simulated', version: VERSION });
  }
  res.json({ status: 'ok', version: VERSION, uptime: Math.round(process.uptime()) });
});

// Readiness: 요청을 처리할 준비가 됐는지 (DB까지 확인)
app.get('/ready', async (req, res) => {
  if (!pool) return res.json({ status: 'ready', db: 'skipped' });
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ready', db: 'ok' });
  } catch (e) {
    res.status(503).json({ status: 'not-ready', db: 'error', error: e.message });
  }
});

const server = app.listen(PORT, () => {
  console.log(`listening on ${PORT} (version ${VERSION})`);
});

// 컨테이너가 종료 신호(SIGTERM)를 받으면 진행 중인 요청을 마치고 종료 → 무중단 배포의 기본
process.on('SIGTERM', () => {
  server.close(async () => {
    if (pool) await pool.end();
    process.exit(0);
  });
});