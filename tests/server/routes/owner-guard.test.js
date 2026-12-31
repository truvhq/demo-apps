import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';
import Database from 'better-sqlite3';
import * as db from '../../../server/db.js';
import ownerGuard from '../../../server/lib/owner-guard.js';
import ordersRoutes from '../../../server/routes/orders.js';
import reportsRoutes from '../../../server/routes/reports.js';
import { createMockTruv } from '../../helpers/mock-truv.js';
import { createMockApiLogger } from '../../helpers/mock-api-logger.js';

let memDb;
let server;
let baseUrl;

async function call(path, account, method = 'GET', device = 'desktop') {
  const res = await fetch(`${baseUrl}${path}`, { method, headers: account ? { 'x-test-account': account, 'x-test-device': device } : {} });
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  memDb = new Database(':memory:');
  db._setTestDb(memDb);
  db.initDb();
  db.createOrder({ orderId: 'a1', truvOrderId: 't1', userId: 'u1', bridgeToken: 'bt', clientId: 'alice' });
  db.upsertReport({ orderId: 'a1', reportType: 'voie', truvReportId: 'r1', response: { cached: true } });
  db.createOrder({ orderId: 'old', truvOrderId: 't2', userId: 'u2' });
  db.createDocCollection({ collectionId: 'c1', truvCollectionId: 'tc1', userId: 'u1', clientId: 'alice' });

  const deps = { truv: createMockTruv(), db, apiLogger: createMockApiLogger() };
  const app = express();
  app.use((req, _res, next) => {
    const clientId = req.headers['x-test-account'];
    req.session = clientId ? { id: `${clientId}-${req.headers['x-test-device']}`, clientId } : null;
    next();
  });
  app.use(ownerGuard(deps));
  app.use(ordersRoutes(deps));
  app.use(reportsRoutes(deps));
  app.all('*', (_req, res) => res.json({ reached: true }));
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  memDb.close();
});

const ORDER_PATHS = [
  ['GET', '/api/orders/a1'],
  ['GET', '/api/orders/a1/info'],
  ['GET', '/api/orders/a1/report'],
  ['POST', '/api/orders/a1/cancel'],
  ['POST', '/api/renewals/refresh/a1'],
  ['GET', '/api/renewals/outcome/a1'],
  ['GET', '/api/renewals/report/a1/income'],
  ['GET', '/api/renewals/triage/a1'],
  ['POST', '/api/renewals/reauth/a1/s1'],
  ['GET', '/api/voie-pll/decision/a1'],
  ['POST', '/api/voie-pll/pll-order/a1'],
  ['GET', '/api/voie-pll/pll-report/a1'],
  ['GET', '/api/collections/c1'],
  ['POST', '/api/collections/c1/upload'],
  ['POST', '/api/collections/c1/finalize'],
  ['GET', '/api/collections/c1/results'],
  ['GET', '/api/collections/c1/report'],
];

describe('owner guard', () => {
  it.each(ORDER_PATHS)('%s %s rejects a visitor without a session', async (method, path) => {
    expect((await call(path, null, method)).status).toBe(401);
  });

  it.each(ORDER_PATHS)("%s %s hides another account's record", async (method, path) => {
    expect((await call(path, 'mallory', method)).status).toBe(404);
  });

  it('serves the owner, including the cached report', async () => {
    expect((await call('/api/orders/a1/info', 'alice')).body.bridge_token).toBe('bt');
    expect((await call('/api/orders/a1/report', 'alice')).body.voie_report).toEqual({ cached: true });
  });

  it('serves the order to a second device signed in with the same keys', async () => {
    expect((await call('/api/orders/a1/info', 'alice', 'GET', 'phone')).status).toBe(200);
    expect((await call('/api/orders', 'alice', 'GET', 'phone')).body).toHaveLength(1);
  });

  it('hides an order stored without an owner', async () => {
    expect((await call('/api/orders/old/info', 'alice')).status).toBe(404);
  });

  it("lists only the account's own orders", async () => {
    expect((await call('/api/orders', null)).status).toBe(401);
    expect((await call('/api/orders', 'mallory')).body).toEqual([]);
    expect((await call('/api/orders', 'alice')).body.map(o => o.order_id)).toEqual(['a1']);
  });
});
