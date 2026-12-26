'use strict';

const path = require('path');

const ARCHIVE_EXTENSIONS = new Set(['.7z', '.rar', '.zip']);
const DIRECT_DISC_DESCRIPTOR_EXTENSIONS = new Set([
  '.ccd',
  '.cue',
  '.gdi',
  '.m3u',
  '.toc',
]);

function createIOSNativeContentPreparer({
  preparedContentSystems,
  archiveLaunchExtensionsBySystem,
  directLaunchExtensionsBySystem = {},
  prepareContent,
  maxContentBytes,
}) {
  if (!(preparedContentSystems instanceof Set)) {
    throw new TypeError('preparedContentSystems must be a Set');
  }
  if (typeof prepareContent !== 'function') {
    throw new TypeError('prepareContent must be a function');
  }
  if (!Number.isSafeInteger(maxContentBytes) || maxContentBytes <= 0) {
    throw new TypeError('maxContentBytes must be a positive safe integer');
  }

  return function prepareIOSNativeContentResource(runtimeGame, mapping, source) {
    const systemId = String(runtimeGame?.systemId || '');
    const extension = path.extname(source?.sourcePath || '').toLowerCase();
    const archiveLaunchExtensions = archiveLaunchExtensionsBySystem?.[systemId];
    const directLaunchExtensions = directLaunchExtensionsBySystem?.[systemId];
    const preparedDiscSystem = preparedContentSystems.has(systemId);
    const preparesArchive = ARCHIVE_EXTENSIONS.has(extension)
      && (preparedDiscSystem || archiveLaunchExtensions);
    const preparesDirectDisc = preparedDiscSystem
      && DIRECT_DISC_DESCRIPTOR_EXTENSIONS.has(extension);
    const preparesDirectTree = Array.isArray(directLaunchExtensions)
      && directLaunchExtensions.includes(extension);

    if (!preparesArchive && !preparesDirectDisc && !preparesDirectTree) return null;
    return prepareContent(runtimeGame, {
      core: mapping.coreId,
      archiveLaunchExtensions,
      normalizeDiscDescriptorReferences: true,
    }, maxContentBytes);
  };
}

module.exports = {
  createIOSNativeContentPreparer,
};
