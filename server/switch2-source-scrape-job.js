'use strict';

const ROLE_FIELDS = ['logos', 'backgrounds', 'screenshots', 'corners', 'videos', 'bezels'];
const ID = /^[A-F0-9]{16}$/;
const allowedScope = new Set(['all', 'missing', 'empty']);

async function publishMissingImages(service, row, option, missingImages, result) {
  const preview = await service.preview(row.titleId, {
    provider: option.provider, gameId: option.gameId, title: option.title,
  });
  if (preview?.status !== 'UNVERIFIED_INVENTORY_PREVIEW' || preview.publishAllowed !== false)
    throw new Error('SWITCH2_PREVIEW_CONTRACT_INVALID');
  const roles = Array.isArray(preview.roles) ? preview.roles.slice(0, 8) : [];
  result.previewRoles = [...new Set([...result.previewRoles, ...roles])].slice(0, 8);
  const publication = service.publishExact(row, option, preview, missingImages);
  result.savedRoles.push(...publication.saved);
  for (const field of [...publication.saved, ...publication.existing]) result[field] = 'ok';
  return missingImages.filter(field => result[field] !== 'ok');
}

async function runSwitch2SourceScrapeJob(job, payload, service, appendLog) {
  if (!job || !service || typeof service.candidates !== 'function' ||
      typeof service.search !== 'function' || typeof service.preview !== 'function' ||
      typeof service.existingMedia !== 'function' ||
      typeof service.verifySource !== 'function' ||
      typeof service.exactOption !== 'function' ||
      typeof service.publishExact !== 'function' ||
      typeof appendLog !== 'function') throw new Error('SWITCH2_SCRAPE_CONFIG_INVALID');
  const scope = allowedScope.has(payload?.scope) ? payload.scope : 'all';
  const requested = new Set(Array.isArray(payload?.artTypes) && payload.artTypes.length
    ? payload.artTypes.filter(type => ROLE_FIELDS.includes(type))
    : ROLE_FIELDS.filter(type => type !== 'bezels'));
  // The shared Admin control calls this role Screenshot, but older scans stored fanart as backgrounds.
  if (requested.has('backgrounds')) requested.add('screenshots');
  const candidates = service.candidates();
  if (!Array.isArray(candidates) || candidates.length > 128 || candidates.some(row =>
    !ID.test(row?.titleId || '') || typeof row.query !== 'string' || !row.query.trim() ||
    !Array.isArray(row.sourceVariants))) throw new Error('SWITCH2_SCRAPE_CANDIDATES_INVALID');
  const withMedia = candidates.map(row => ({ row, present: service.existingMedia(row.titleId) }));
  const selected = withMedia.filter(({ present }) => scope === 'all' ||
    (scope === 'empty' ? Object.keys(present).length === 0 :
      [...requested].some(type => type !== 'bezels' && !present[type])));
  job.scope = scope;
  job.gameResults = [];
  job.total = selected.length;
  job.completed = 0;
  job.progress = selected.length ? 0 : 100;
  job.resumable = false;
  appendLog(job, `Switch 2: ${selected.length} game(s) to check; existing media is preserved. ` +
    'This scan can save exact-match images, but does not download game videos.');
  for (const { row, present } of selected) {
    if (job.cancelRequested) {
      job.status = 'cancelled';
      break;
    }
    job.current = `switch2 · ${row.query}`;
    const result = { game: row.query, system: 'switch2', titleId: row.titleId,
      sourceFile: row.sourceFile, sourceVariants: row.sourceVariants,
      preparation: row.preparation, playable: false, sourceBoundArtReady: false,
      previewStatus: 'not-searched', previewRoles: [], reviewRequired: false,
      existingRoles: Object.keys(present), savedRoles: [] };
    for (const role of ROLE_FIELDS)
      result[role] = requested.has(role) ? (present[role] ? 'ok' : 'not_found') : 'skip';
    if (requested.has('screenshots')) result.backgrounds = result.screenshots;
    try {
      if (row.duplicateTitleId) {
        result.previewStatus = 'duplicate-id-blocked';
        appendLog(job, `${row.titleId}: duplicate package identity; provider search skipped`, 'warn');
      } else {
        const missingImages = ['logos', 'backgrounds', 'screenshots', 'corners'].filter(type =>
          requested.has(type) && !present[type]);
        if (!missingImages.length) {
          const videoMissing = requested.has('videos') && !present.videos;
          result.previewStatus = videoMissing ? 'video-unavailable' : 'existing-media';
          appendLog(job, `${row.titleId}: ${Object.keys(present).length} existing media role(s); ` +
            (videoMissing ? 'game video missing (not downloaded by the Switch 2 scraper)' :
              'all requested image roles already present'));
          job.gameResults.push(result);
          job.completed++;
          job.progress = Math.round((job.completed / job.total) * 100);
          continue;
        }
        service.verifySource(row);
        const search = await service.search(row.titleId);
        const options = Array.isArray(search?.candidates) ? search.candidates : [];
        result.providerOptions = options.slice(0, 10).map(option => ({
          provider: option.provider, gameId: option.gameId, title: option.title }));
        result.searchedTitleVariants = search?.searchedTitleVariants || [row.query];
        const exact = service.exactOption(row, search);
        result.previewStatus = options.length === 0
          ? (search?.screenScraperStatus === 'unavailable' &&
             search?.igdbStatus === 'auth-unavailable' ? 'providers-unavailable' : 'not-found')
          : exact ? 'preview-pending' : 'review-options';
        if (exact) {
          let remaining = missingImages;
          const publish = async option => {
            try {
              remaining = await publishMissingImages(service, row, option, remaining, result);
            } catch (error) {
              if (error?.message !== 'PREVIEW_NO_MEDIA') throw error;
            }
          };
          await publish(exact);
          if (exact.provider === 'screenscraper' && remaining.length &&
              !job.cancelRequested && typeof service.searchFallback === 'function') {
            const fallback = await service.searchFallback(row.titleId);
            const next = service.exactOption(row, fallback);
            if (next?.provider === 'igdb' && !job.cancelRequested) await publish(next);
            else if (fallback?.candidates?.length) result.reviewRequired = true;
          }
          if (requested.has('screenshots')) result.backgrounds = result.screenshots;
          result.previewStatus = result.savedRoles.length ? 'media-saved' : 'preview-staged';
        }
        result.reviewRequired ||= result.previewStatus === 'preview-staged' ||
          result.previewStatus === 'review-options';
        appendLog(job, `${row.titleId}: ${result.savedRoles.length} new role(s) saved, ` +
          `${result.existingRoles.length} already present; ${result.previewStatus}`);
      }
    } catch (error) {
      result.previewStatus = error?.message === 'NUP_PACKAGE_ID_CONFLICT'
        ? 'source-identity-conflict' : 'error';
      result.error = String(error?.message || error).slice(0, 160);
      appendLog(job, `${row.titleId}: ${result.savedRoles.length
        ? 'partial media saved; remaining roles not published' : 'media not published'} (${result.error})`, 'warn');
    }
    job.downloads ??= {};
    for (const field of new Set(result.savedRoles)) {
      job.downloads[field] = (job.downloads[field] || 0) + 1;
    }
    job.gameResults.push(result);
    job.completed++;
    job.progress = Math.round((job.completed / job.total) * 100);
  }
  job.current = '';
  job.finishedAt = new Date().toISOString();
  if (job.status !== 'cancelled') job.status = 'done';
  const saved = job.gameResults.reduce((count, result) => count + result.savedRoles.length, 0);
  const existing = job.gameResults.reduce((count, result) => count + result.existingRoles.length, 0);
  const missingVideos = requested.has('videos')
    ? job.gameResults.filter(result => result.videos === 'not_found').length : 0;
  job.userMessage = `${saved} new Switch 2 image role(s) saved, ${existing} existing role(s) preserved. ` +
    `${missingVideos} game video(s) missing; this scan does not download them. ` +
    'Unmatched art remains for review; media does not certify native gameplay.';
  return job;
}
module.exports = { runSwitch2SourceScrapeJob };
