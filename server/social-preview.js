'use strict';

function escapeHtmlAttribute(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function upsertMeta(html, attribute, key, content) {
  const escapedKey = escapeHtmlAttribute(key);
  const tag = `<meta ${attribute}="${escapedKey}" content="${escapeHtmlAttribute(content)}">`;
  const matcher = new RegExp(
    `<meta\\s+[^>]*\\b${escapeRegExp(attribute)}=["']${escapeRegExp(key)}["'][^>]*>`,
    'i',
  );
  if (matcher.test(html)) return html.replace(matcher, tag);
  return html.includes('</head>') ? html.replace('</head>', `${tag}</head>`) : `${tag}${html}`;
}

function upsertLink(html, rel, href) {
  const tag = `<link rel="${escapeHtmlAttribute(rel)}" href="${escapeHtmlAttribute(href)}">`;
  const matcher = new RegExp(
    `<link\\s+[^>]*\\brel=["']${escapeRegExp(rel)}["'][^>]*>`,
    'i',
  );
  if (matcher.test(html)) return html.replace(matcher, tag);
  return html.includes('</head>') ? html.replace('</head>', `${tag}</head>`) : `${tag}${html}`;
}

function removeMeta(html, attribute, key) {
  const matcher = new RegExp(
    `\\s*<meta\\s+[^>]*\\b${escapeRegExp(attribute)}=["']${escapeRegExp(key)}["'][^>]*>`,
    'i',
  );
  return html.replace(matcher, '');
}

function injectGameSocialPreview(html, preview) {
  if (!preview?.title || !preview?.imageUrl || !preview?.canonicalUrl) return html;

  const systemName = String(preview.systemName || preview.systemId || 'EmuHub').trim();
  const pageTitle = `${preview.title} | ${systemName} | EmuHub`;
  const description = `Play ${preview.title} for ${systemName} directly in EmuHub.`;
  let next = String(html || '');

  next = next.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtmlAttribute(pageTitle)}</title>`);
  next = upsertLink(next, 'canonical', preview.canonicalUrl);
  next = upsertLink(next, 'image_src', preview.imageUrl);
  next = upsertMeta(next, 'name', 'description', description);
  next = upsertMeta(next, 'property', 'og:type', 'website');
  next = upsertMeta(next, 'property', 'og:url', preview.canonicalUrl);
  next = upsertMeta(next, 'property', 'og:title', pageTitle);
  next = upsertMeta(next, 'name', 'twitter:title', pageTitle);
  next = upsertMeta(next, 'property', 'og:description', description);
  next = upsertMeta(next, 'name', 'twitter:description', description);
  next = upsertMeta(next, 'property', 'og:image', preview.imageUrl);
  next = upsertMeta(next, 'property', 'og:image:url', preview.imageUrl);
  next = upsertMeta(next, 'property', 'og:image:secure_url', preview.imageUrl);
  next = upsertMeta(next, 'property', 'og:image:type', 'image/png');
  next = upsertMeta(next, 'name', 'twitter:card', 'summary_large_image');
  next = upsertMeta(next, 'name', 'twitter:image', preview.imageUrl);
  next = upsertMeta(next, 'property', 'og:image:alt', `${preview.title} game wheel logo`);
  next = upsertMeta(next, 'name', 'twitter:image:alt', `${preview.title} game wheel logo`);
  if (Number.isInteger(preview.imageWidth) && preview.imageWidth > 0) {
    next = upsertMeta(next, 'property', 'og:image:width', preview.imageWidth);
  } else {
    next = removeMeta(next, 'property', 'og:image:width');
  }
  if (Number.isInteger(preview.imageHeight) && preview.imageHeight > 0) {
    next = upsertMeta(next, 'property', 'og:image:height', preview.imageHeight);
  } else {
    next = removeMeta(next, 'property', 'og:image:height');
  }
  return next;
}

module.exports = {
  injectGameSocialPreview,
};
