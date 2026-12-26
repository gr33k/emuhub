import { SYSTEMS } from '@/config/systems';

// These catalog lanes are browseable on Web, but their playable runtime is native.
const WEB_NATIVE_ONLY_IDS = new Set([
  '3ds', 'ps2', 'ps3', 'vita', 'xbox', 'xbox360', 'wii', 'wiiu', 'switch', 'switch2',
]);

export function isWebNativeOnlySystem(systemId: string, backendFlag = false): boolean {
  return backendFlag
    || SYSTEMS[systemId]?.nativeOnly === true
    || WEB_NATIVE_ONLY_IDS.has(systemId.toLowerCase());
}
