import { useEffect, useState } from 'react';
import { checkLibraryScan, getCatalogGeneration } from '@/config/api';
import { getClientRuntimeProfile } from '@/lib/clientPerformance';

export function useLibraryScan() {
  const [generation, setGeneration] = useState(getCatalogGeneration);
  useEffect(() => {
    if (getClientRuntimeProfile().family !== 'web') return;
    let active: AbortController | undefined;
    async function check() {
      if (active || document.visibilityState !== 'visible') return;
      active = new AbortController();
      const timeout = window.setTimeout(() => active?.abort(), 7000);
      try {
        await checkLibraryScan(active.signal);
        if (!active.signal.aborted) setGeneration(getCatalogGeneration());
      } catch {
        // Keep the mounted wheel usable during outages and on older servers.
      } finally {
        window.clearTimeout(timeout);
        active = undefined;
      }
    }
    void check();
    const timer = window.setInterval(check, 8000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      active?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return generation;
}
