import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import http from 'http';
import { generateWebhookSign } from '../../server/webhooks.js';

const PORT = 39000 + Math.floor(Math.random() * 1000);
const baseUrl = `http://127.0.0.1:${PORT}`;
const userId = `u-${randomUUID()}`;
let server;
let fakeTruv;

beforeAll(async () => {
  fakeTruv = http.createServer((req, res) => {
    const created = req.method === 'POST';
    const body = req.url.includes('orders') ? { id: 't1', user_id: userId, bridge_token: 'bt', status: 'created' } : { id: 'wh', results: [] };
    res.writeHead(created ? 201 : 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => fakeTruv.listen(0, '127.0.0.1', resolve));
  server = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: String(PORT), PUBLIC_BASE_URL: baseUrl, ALLOW_ENV_FALLBACK_CREDS: 'false', SESSION_COOKIE_SECRET: 'test', TRUV_API_URL: `http://127.0.0.1:${fakeTruv.address().port}/v1/` },
  });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (chunk) => { if (String(chunk).includes('running on')) resolve(); });
    server.on('exit', (code) => reject(new Error(`server exited with ${code}`)));
  });
});

afterAll(() => {
  server.kill('SIGKILL');
  fakeTruv.close();
});

async function signIn(account) {
  const secret = `secret-of-${account}-0123456789`;
  const res = await fetch(`${baseUrl}/api/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: `client-${account}-0123456789`, secret }),
  });
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const sessionId = decodeURIComponent(cookie.split('=')[1]).split('.')[0];
  return {
    get: (path) => fetch(`${baseUrl}${path}`, { headers: { cookie } }),
    post: (path, body) => fetch(`${baseUrl}${path}`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    webhook: (payload) => {
      const body = JSON.stringify(payload);
      return fetch(`${baseUrl}/api/webhooks/truv/${sessionId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-webhook-sign': generateWebhookSign(body, secret) }, body,
      });
    },
  };
}

describe('hosted server', () => {
  it.each(['/api/orders', '/api/orders/x/info', '/api/orders/x/report', '/api/collections/x'])('asks for a session on %s', async (path) => {
    expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
  });

  it("ignores a webhook about another account's user", async () => {
    const owner = await signIn('owner');
    const stranger = await signIn('stranger');
    const order = await (await owner.post('/api/orders', { first_name: 'Jane' })).json();

    await stranger.webhook({ event_type: 'order-status-updated', status: 'completed', user_id: userId });

    expect((await stranger.get(`/api/users/${userId}/logs`)).status).toBe(403);
    expect(await (await owner.get(`/api/users/${userId}/webhooks`)).json()).toEqual([]);
    expect((await (await owner.get(`/api/orders/${order.order_id}/info`)).json()).status).toBe('created');
  });

  it("accepts the webhook on the owner account's second session", async () => {
    const secondDevice = await signIn('owner');

    await secondDevice.webhook({ event_type: 'link-connected', user_id: userId });

    expect((await secondDevice.get(`/api/users/${userId}/webhooks`)).status).toBe(200);
  });
});
