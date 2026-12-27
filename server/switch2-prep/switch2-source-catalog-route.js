'use strict';

function mountSwitch2SourceCatalog(app, sourceCatalog, routePath = '/api/switch2/source-catalog') {
  if (typeof sourceCatalog !== 'function') throw new Error('SWITCH2_CATALOG_ROUTE_INVALID');
  if (!['/api/switch2/source-catalog', '/api/admin/switch2/source-catalog'].includes(routePath))
    throw new Error('SWITCH2_CATALOG_PATH_INVALID');
  app.get(routePath, (req, res) => {
    if (!req.accountAuth?.user?.id)
      return res.status(401).json({ code: 'ACCOUNT_AUTH_REQUIRED' });
    if (routePath.startsWith('/api/admin/') && req.accountAuth.user.role !== 'admin')
      return res.status(403).json({ code: 'ADMIN_ROLE_REQUIRED' });
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const catalog = sourceCatalog();
      if (catalog?.schema !== 'emuhub.switch2.source-catalog.v1' ||
          !Array.isArray(catalog.rows) || catalog.rows.length > 128 ||
          catalog.publicWheelReady !== false || catalog.catalogWriteAllowed !== false)
        throw new Error('SWITCH2_CATALOG_CONTRACT_INVALID');
      return res.json({ schema: catalog.schema, rows: catalog.rows,
        sourceInventoryOnly: true, publicWheelReady: false, catalogWriteAllowed: false });
    } catch {
      return res.status(503).json({ code: 'SWITCH2_CATALOG_UNAVAILABLE' });
    }
  });
}

module.exports = { mountSwitch2SourceCatalog };
