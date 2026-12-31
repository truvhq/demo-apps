import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'child_process';

const PORT = 39000 + Math.floor(Math.random() * 1000);
const baseUrl = `http://127.0.0.1:${PORT}`;
let server;

beforeAll(async () => {
  server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), PUBLIC_BASE_URL: baseUrl, ALLOW_ENV_FALLBACK_CREDS: 'false', SESSION_COOKIE_SECRET: 'test' },
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (chunk) => { if (String(chunk).includes('running on')) resolve(); });
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)));
  });
});

afterAll(() => server.kill('SIGKILL'));

describe('hosted server', () => {
  it.each(['/api/orders', '/api/orders/x/info', '/api/orders/x/report', '/api/collections/x'])('asks for a session on %s', async (path) => {
    expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
  });
});
