const decoder = new TextDecoder();
const legacyWorkerPath = '/emulatorjs/compression/extractzip.js?v=emuhub-compression-v1';

function readU16(data, offset) {
  return data[offset] | (data[offset + 1] << 8);
}

function readU32(data, offset) {
  return (data[offset]
    | (data[offset + 1] << 8)
    | (data[offset + 2] << 16)
    | (data[offset + 3] << 24)) >>> 0;
}

function findEndOfCentralDirectory(data) {
  const floor = Math.max(0, data.length - 65557);
  for (let offset = data.length - 22; offset >= floor; offset -= 1) {
    if (readU32(data, offset) === 0x06054b50) return offset;
  }
  throw new Error('ZIP central directory not found');
}

function readEntries(data) {
  const eocd = findEndOfCentralDirectory(data);
  const entryCount = readU16(data, eocd + 10);
  let offset = readU32(data, eocd + 16);
  if (entryCount === 0xffff || offset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported');
  }

  const entries = [];
  for (let index = 0; index < entryCount; index += 1) {
    if (readU32(data, offset) !== 0x02014b50) {
      throw new Error('Invalid ZIP central directory entry');
    }
    const flags = readU16(data, offset + 8);
    const method = readU16(data, offset + 10);
    const compressedSize = readU32(data, offset + 20);
    const uncompressedSize = readU32(data, offset + 24);
    const fileNameLength = readU16(data, offset + 28);
    const extraLength = readU16(data, offset + 30);
    const commentLength = readU16(data, offset + 32);
    const localHeaderOffset = readU32(data, offset + 42);
    const fileName = decoder.decode(data.subarray(offset + 46, offset + 46 + fileNameLength));
    if ((flags & 1) !== 0) throw new Error(`Encrypted ZIP entry is unsupported: ${fileName}`);
    if (method !== 0 && method !== 8) throw new Error(`Unsupported ZIP method ${method}: ${fileName}`);
    if (readU32(data, localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid local ZIP header: ${fileName}`);
    }
    const localNameLength = readU16(data, localHeaderOffset + 26);
    const localExtraLength = readU16(data, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    entries.push({ fileName, method, compressedSize, uncompressedSize, dataStart });
    offset += 46 + fileNameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflateEntry(data, entry, reportProgress) {
  const compressed = data.subarray(entry.dataStart, entry.dataStart + entry.compressedSize);
  if (entry.method === 0) {
    const output = compressed.slice();
    reportProgress(output.byteLength);
    return output;
  }

  const reader = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const output = new Uint8Array(entry.uncompressedSize);
  let written = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (written + value.byteLength > output.byteLength) {
      throw new Error(`ZIP entry exceeded declared size: ${entry.fileName}`);
    }
    output.set(value, written);
    written += value.byteLength;
    reportProgress(written);
  }
  if (written !== output.byteLength) {
    throw new Error(`ZIP entry size mismatch: ${entry.fileName}`);
  }
  return output;
}

function runLegacyWorker(event) {
  const origin = self.location.origin;
  if (!origin || origin === 'null') return false;
  importScripts(`${origin}${legacyWorkerPath}`);
  const legacyHandler = self.onmessage;
  if (typeof legacyHandler !== 'function') return false;
  legacyHandler.call(self, event);
  return true;
}

self.onmessage = async (event) => {
  let emittedFiles = 0;
  try {
    const source = event.data instanceof Uint8Array ? event.data : new Uint8Array(event.data);
    const entries = readEntries(source).filter((entry) => !entry.fileName.endsWith('/'));
    const total = entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0);
    let completed = 0;
    let lastPercent = -1;

    for (const entry of entries) {
      const output = await inflateEntry(source, entry, (entryWritten) => {
        const current = completed + entryWritten;
        const percent = total > 0 ? Math.floor((current / total) * 100) : 100;
        if (percent === lastPercent) return;
        lastPercent = percent;
        postMessage({ t: 4, current, total });
      });
      completed += entry.uncompressedSize;
      postMessage({ t: 2, file: entry.fileName, size: output.byteLength, data: output }, [output.buffer]);
      emittedFiles += 1;
    }
    postMessage({ t: 1 });
  } catch (error) {
    try {
      if (emittedFiles === 0 && runLegacyWorker(event)) return;
    } catch (fallbackError) {
      error = fallbackError;
    }
    postMessage({ t: 9, error: error && error.message ? error.message : String(error) });
  }
};
