'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { decide } = require('./candidates.cjs');

function mountReviewRoute(mgmt, { loadCandidate, loadImage, verifyReceipt, publicationStatus,
  store, acquisition, publish }, guardConfigCheck) {
  if (typeof loadCandidate !== 'function' || typeof loadImage !== 'function' ||
      typeof verifyReceipt !== 'function' ||
      typeof store?.writeDecisionNoOverwrite !== 'function' ||
      typeof guardConfigCheck !== 'function') throw new Error('REVIEW_ROUTE_CONFIG_INVALID');
  const base = '/api/admin/switch2-source-media';
  const admin = (req, res) => {
    const user = req.accountAuth?.user;
    if (!user) { res.status(401).json({ code: 'UNAUTHORIZED' }); return null; }
    if (user.role !== 'admin' || user.status !== 'active') {
      res.status(403).json({ code: 'ADMIN_REQUIRED' }); return null;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return user;
  };
  const failure = (res, error) => res.status(409).json({ code:
    /^[A-Z0-9_]{3,64}$/.test(error?.message || '') ? error.message : 'REVIEW_FAILED' });
  const sameOrigin = (req, res) => {
    if (req.accountAuth?.authSource !== 'cookie') return true;
    try {
      if (req.headers?.origin && new URL(req.headers.origin).host === req.headers.host)
        return true;
    } catch {}
    res.status(403).json({ code: 'ORIGIN_REQUIRED' }); return false;
  };
  for (const [suffix, filename, mime] of [
    ['/review', 'review.html', 'text/html; charset=utf-8'],
    ['/review.js', 'review-ui.js', 'text/javascript; charset=utf-8'],
    ['/review.css', 'review.css', 'text/css; charset=utf-8'],
    ['/review-layout.css', 'review-layout.css', 'text/css; charset=utf-8'],
  ]) {
    mgmt.get(base + suffix, (req, res) => {
      if (!admin(req, res)) return;
      if (filename === 'review.html') res.setHeader('Content-Security-Policy',
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'");
      res.type(mime).send(fs.readFileSync(path.join(__dirname, filename)));
    });
  }
  mgmt.get(base + '/:titleId/review-candidate', (req, res) => {
    if (!admin(req, res)) return;
    try { const candidate = loadCandidate(req.params.titleId); return res.json({ candidate,
      publicationStatus: publicationStatus?.(candidate) || {},
      decisions: Object.fromEntries(['logo', 'background'].map(role =>
        [role, store.read?.(req.params.titleId, role) || null])) }); }
    catch (error) { return failure(res, error); }
  });
  mgmt.get(base + '/:titleId/role-image/:role', (req, res) => {
    if (!admin(req, res)) return;
    try {
      const image = loadImage(req.params.titleId, req.params.role);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.type('image/png').send(image.bytes);
    } catch (error) { return failure(res, error); }
  });
  mgmt.post(base + '/:titleId/role-decision', guardConfigCheck, async (req, res) => {
    const user = admin(req, res);
    if (!user) return;
    if (!sameOrigin(req, res)) return;
    try {
      const candidate = loadCandidate(req.params.titleId);
      if (!candidate || candidate.titleId !== req.params.titleId)
        throw new Error('PRIVATE_CANDIDATE_NOT_FOUND');
      const record = await decide(candidate, { ...req.body, actor: user.id,
        titleId: req.params.titleId }, {
        authorizeReviewer: async () => true,
        verifyReceipt,
        writeDecisionNoOverwrite: store.writeDecisionNoOverwrite,
      });
      return res.status(201).json({ decision: record, published: false });
    } catch (error) { return failure(res, error); }
  });
  mgmt.post(base + '/:titleId/acquire', guardConfigCheck, async (req, res) => {
    if (!admin(req, res) || !sameOrigin(req, res)) return;
    try {
      const result = await acquisition.acquire(req.params.titleId);
      return res.status(200).json({ staged: result.staged, roles: result.candidate.roles,
        refusals: result.candidate.refusals, published: false, playable: false });
    } catch (error) { return failure(res, error); }
  });
  mgmt.post(base + '/:titleId/publish-role', guardConfigCheck, (req, res) => {
    if (!admin(req, res) || !sameOrigin(req, res)) return;
    try { return res.json(publish.publish(req.params.titleId, req.body?.role)); }
    catch (error) { return failure(res, error); }
  });
}
module.exports = { mountReviewRoute };
