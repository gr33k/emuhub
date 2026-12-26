import { useEffect, useState } from 'react';

export function useSettledValue<T>(value: T, delayMs: number): T {
  const [settledValue, setSettledValue] = useState(value);

  useEffect(() => {
    if (Object.is(settledValue, value)) return;
    const timer = window.setTimeout(() => {
      setSettledValue(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, settledValue, value]);

  return settledValue;
}
