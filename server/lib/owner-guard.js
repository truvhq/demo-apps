import { Router } from 'express';

// Hosted mode: a stored order or collection is served only to the Truv account that created it.
// Keyed by account, not session, so a demo can create on a phone and read on a desktop.
// Every new route that takes a local order or collection id must be listed here.
export default function ownerGuard({ db }) {
  const router = Router();

  const guard = (find, error) => (req, res, next) => {
    if (!req.session) return res.status(401).json({ error: 'session_required' });
    if (find(req.params.id)?.client_id !== req.session.clientId) return res.status(404).json({ error });
    next();
  };

  router.all([
    '/api/orders/:id',
    '/api/orders/:id/*',
    '/api/renewals/refresh/:id',
    '/api/renewals/outcome/:id',
    '/api/renewals/report/:id/:type',
    '/api/renewals/triage/:id',
    '/api/renewals/reauth/:id/:suborderId',
    '/api/voie-pll/decision/:id',
    '/api/voie-pll/pll-order/:id',
    '/api/voie-pll/pll-report/:id',
  ], guard(db.getOrder, 'Order not found'));

  router.all(['/api/collections/:id', '/api/collections/:id/*'], guard(db.getDocCollection, 'Collection not found'));

  return router;
}
