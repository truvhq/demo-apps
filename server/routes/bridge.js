/**
 * FILE SUMMARY: Bridge token creation and link-scoped report routes
 * DATA FLOW: Frontend -> POST /api/bridge-token -> TruvClient -> Truv API (/v1/users/, /v1/users/{id}/tokens/)
 *            Frontend -> GET /api/link-report -> TruvClient -> Truv API (/v1/link-access-tokens/, /v1/links/{id}/{type}/report/)
 *            Frontend -> GET /api/links/:linkId/:reportType -> TruvClient -> Truv API (/v1/links/{id}/{type}/report/)
 * INTEGRATION PATTERN: Bridge flow (used by Consumer Credit and Retail Banking demos)
 *
 * This is the alternative to the Orders flow. The frontend requests a bridge token,
 * opens the Bridge popup, and after the user completes verification, exchanges the
 * resulting public_token for a link_id to fetch the verification report.
 */

// Express router factory
import { Router } from 'express';

// Factory function: receives shared dependencies (TruvClient, logger) and returns a configured router.
// Note: Bridge flow does not use the DB module because there is no persistent order to track.
export default function bridgeRoutes({ truv, db, apiLogger }) {
  const router = Router();

  // POST /api/bridge-token: Create a Truv user and generate a bridge token for the frontend.
  // Flow: POST /v1/users/ (create user) -> POST /v1/users/{id}/tokens/ (get bridge token) -> return both to frontend.
  // The bridge token is what the frontend passes to TruvBridge.init() to open the verification popup.
  router.post('/api/bridge-token', async (req, res) => {
    try {
      const truvClient = req.truv || truv;
      if (!truvClient) return res.status(401).json({ error: 'session_required' });

      const data = req.body || {};
      const pt = data.product_type || 'income';
      const ds = data.data_sources;
      const cmid = data.company_mapping_id;
      const pid = data.provider_id;

      // Validation: PLL token creation requires an employer context (company_mapping_id).
      // Without it Truv rejects the token request with an opaque error, which previously
      // surfaced to users as "Internal server error" (IMP-183). Fail fast with a clear
      // message instead. Only enforced for 'pll' — other products can rely on Bridge's
      // own employer search inside the widget.
      if (pt === 'pll' && !cmid) {
        return res.status(400).json({ error: 'Employer selection is required for paycheck-linked loans' });
      }

      // Step 1: Create a Truv user (forward name fields from the form if provided)
      const userResult = await truvClient.createUser({
        ...(data.first_name && { first_name: data.first_name }),
        ...(data.last_name && { last_name: data.last_name }),
      });
      const userId = userResult.data?.id || null;
      apiLogger.logApiCall({ userId, method: 'POST', endpoint: '/v1/users/', requestBody: { product_type: pt }, responseBody: userResult.data, statusCode: userResult.statusCode, durationMs: userResult.durationMs });
      if (userResult.statusCode >= 400 || !userId) return res.status(userResult.statusCode || 500).json({ error: 'Failed to create user', details: userResult.data });
      // Record ownership so this session can poll the user's webhooks/logs.
      db?.recordSessionUser(req.session?.id, userId, req.session?.clientId);

      // Step 2: Generate a bridge token for that user, passing product type and optional filters
      const tokenResult = await truvClient.createUserBridgeToken(userId, pt, { data_sources: ds, company_mapping_id: cmid, provider_id: pid });
      apiLogger.logApiCall({ userId, method: 'POST', endpoint: `/v1/users/${userId}/tokens/`, requestBody: { product_type: pt, data_sources: ds, company_mapping_id: cmid, provider_id: pid }, responseBody: tokenResult.data, statusCode: tokenResult.statusCode, durationMs: tokenResult.durationMs });
      if (tokenResult.statusCode >= 400 || !tokenResult.data?.bridge_token) return res.status(tokenResult.statusCode || 500).json({ error: 'Failed to create bridge token', details: tokenResult.data });

      // Return the bridge token and user_id so the frontend can open Bridge and later fetch reports
      res.json({ bridge_token: tokenResult.data.bridge_token, user_id: userId });
    } catch (err) { console.error(err); res.status(500).json({ error: 'Internal server error' }); }
  });

  // GET /api/link-report/:publicToken/:reportType: Exchange a public_token for a link_id, then fetch the report.
  // Flow: POST /v1/link-access-tokens/ (exchange token) -> GET /v1/links/{link_id}/{reportType}/report/ -> return report data.
  // Called by the frontend after Bridge's onSuccess callback provides the public_token.
  router.get('/api/link-report/:publicToken/:reportType', async (req, res) => {
    try {
      const truvClient = req.truv || truv;
      if (!truvClient) return res.status(401).json({ error: 'session_required' });

      const { publicToken, reportType } = req.params;
      const userId = req.query.user_id || null;

      // Step 1: Exchange the public_token for a link_id via Truv's link-access-tokens endpoint
      const accessResult = await truvClient.getAccessToken(publicToken);
      apiLogger.logApiCall({ userId, method: 'POST', endpoint: '/v1/link-access-tokens/', requestBody: { public_token: publicToken }, responseBody: accessResult.data, statusCode: accessResult.statusCode, durationMs: accessResult.durationMs });
      if (accessResult.statusCode >= 400 || !accessResult.data?.link_id) return res.status(accessResult.statusCode || 500).json({ error: 'Failed to exchange token', details: accessResult.data });

      // Step 2: Fetch the verification report using the link_id and requested report type
      const linkId = accessResult.data.link_id;
      const reportResult = await truvClient.getLinkReport(linkId, reportType);
      apiLogger.logApiCall({ userId, method: 'GET', endpoint: `/v1/links/${linkId}/${reportType}/report/`, responseBody: reportResult.data, statusCode: reportResult.statusCode, durationMs: reportResult.durationMs });
      if (reportResult.statusCode >= 400) return res.status(reportResult.statusCode).json({ error: 'Failed to fetch report', details: reportResult.data });

      res.json(reportResult.data);
    } catch (err) { console.error(err); res.status(500).json({ error: 'Internal server error' }); }
  });

  // GET /api/links/:linkId/:reportType: Fetch a link-scoped report.
  // The link_id is provided by the task-status-updated webhook after Bridge completes.
  // Used by demos that fetch reports per-link instead of per-user (PLL, docupload).
  // Whitelist is intentionally narrow — extend it only when a demo needs another type
  // and the corresponding /v1/links/{link_id}/{type}/report/ endpoint is verified.
  const ALLOWED_LINK_REPORT_TYPES = new Set(['income', 'pll']);
  router.get('/api/links/:linkId/:reportType', async (req, res) => {
    try {
      const truvClient = req.truv || truv;
      if (!truvClient) return res.status(401).json({ error: 'session_required' });

      const { linkId, reportType } = req.params;
      if (!ALLOWED_LINK_REPORT_TYPES.has(reportType)) {
        return res.status(400).json({ error: `Unsupported link report type: ${reportType}` });
      }
      const userId = req.query.user_id || null;
      const result = await truvClient.getLinkReport(linkId, reportType);
      apiLogger.logApiCall({ userId, method: 'GET', endpoint: `/v1/links/${linkId}/${reportType}/report/`, responseBody: result.data, statusCode: result.statusCode, durationMs: result.durationMs });
      if (result.statusCode >= 400) return res.status(result.statusCode).json({ error: 'Failed to fetch link report', details: result.data });
      res.json(result.data);
    } catch (err) { console.error(err); res.status(500).json({ error: 'Internal server error' }); }
  });

  // GET /api/links/:linkId: Retrieve a single link's metadata (read-only).
  // Proxies GET /v1/links/{link_id}/ (TruvClient.getLinkInfo, already used by the
  // VOIE-PLL flow). Demos use this to resolve the real employer the applicant
  // selected, which lives on company_mapping.name — the VOIE employment company
  // can be a provider placeholder (e.g. the sandbox's "Acme"). Returns only the
  // non-sensitive identity fields, not the access token.
  router.get('/api/links/:linkId', async (req, res) => {
    try {
      const truvClient = req.truv || truv;
      if (!truvClient) return res.status(401).json({ error: 'session_required' });

      const { linkId } = req.params;
      const result = await truvClient.getLinkInfo(linkId);
      const d = result.data || {};
      // Only non-sensitive identity fields are returned AND logged - never the access_token.
      const safe = { id: d.id || linkId, company_mapping: d.company_mapping || null, provider: d.provider || null };
      // Attribute the log entry to a user only when this session owns it, so a spoofed
      // ?user_id can't inject rows into another visitor's activity panel.
      const reqUserId = req.query.user_id || null;
      const userId = (reqUserId && req.session && db && db.sessionOwnsUser && db.sessionOwnsUser(req.session.id, reqUserId)) ? reqUserId : null;
      apiLogger.logApiCall({ userId, method: 'GET', endpoint: `/v1/links/${linkId}/`, responseBody: safe, statusCode: result.statusCode, durationMs: result.durationMs });
      if (result.statusCode >= 400) return res.status(result.statusCode).json({ error: 'Failed to fetch link', details: d.error || d });
      res.json(safe);
    } catch (err) { console.error(err); res.status(500).json({ error: 'Internal server error' }); }
  });

  // Export the configured router
  return router;
}
