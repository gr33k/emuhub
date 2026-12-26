// The pinned 4.2.3 debug runtime leaves its optional CDN version check uncaught.
// Do not turn that advisory failure into a core abort; real download/WASM failures still fail closed.
export function isOptionalUpdateFailure(error) {
  return error?.name === 'TypeError' && /Failed to fetch|Load failed|NetworkError/.test(error.message || '') &&
    /EmulatorJS\.checkForUpdates\b/.test(error.stack || '');
}
