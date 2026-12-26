export function isTemporaryRenewalFailure(error) {
  if (Number.isInteger(error?.status)) return [408, 429, 500, 502, 503, 504].includes(error.status);
  return error instanceof TypeError || ['TimeoutError', 'AbortError'].includes(error?.name);
}

// Existing socket authorization remains enforced by the gateway during retries.
export async function renewWithRetry(renew, {
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  shouldStop = () => false,
  onRetry = () => {},
} = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (shouldStop()) return;
    try { return await renew(); }
    catch (error) {
      if (shouldStop()) return;
      if (!isTemporaryRenewalFailure(error) || attempt === 2) throw error;
      onRetry(attempt + 1);
      await sleep(attempt === 0 ? 2000 : 5000);
    }
  }
}

export async function refreshSessionAccess({
  fetchSession = globalThis.fetch,
  locks = globalThis.navigator?.locks,
  afterRefresh = async () => {},
  ...retryOptions
} = {}) {
  const renew = async () => {
    const response = await fetchSession('/api/remote/auth/refresh', { method: 'POST', credentials: 'same-origin',
      cache: 'no-store', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json' }, body: '{}' });
    await response.body?.cancel();
    if (!response.ok) throw Object.assign(new Error('Session access could not be refreshed.'), { status: response.status });
    return afterRefresh();
  };
  return renewWithRetry(() => locks
    ? locks.request('emuhub-netplay-session', { signal: AbortSignal.timeout(10000) }, renew)
    : renew(), retryOptions);
}
