import { Unzip, UnzipInflate, unzipSync } from 'fflate';
import { parseCsvToObjects, getField, URL_KEYS, FIRST_NAME_KEYS, LAST_NAME_KEYS, POSITION_KEYS, COMPANY_KEYS } from '../../../lib/connectionFields.ts';
import { personKeyForUrl } from './identity.ts';
import { FILE_LIMIT, CSV_LIMIT, ENTRY_LIMIT, EXPANDED_LIMIT, CONNECTION_LIMIT, DISPLAY_BYTES, displayField, validateNetwork } from './limits.ts';
import type { Network, Person } from './model.ts';

// Audit the files recognized by the shared export format before any inflation.
// This phase needs Connections.csv only; other entries are never inflated or parsed.
const whitelist = new Set(['connections.csv', 'messages.csv', 'invitations.csv', 'notes.csv', 'endorsement_received_info.csv',
  'recommendations_received.csv', 'profile.csv', 'positions.csv', 'education.csv', 'skills.csv', 'company follows.csv',
  'job applications.csv', 'saved jobs.csv', 'job seeker preferences.csv']);
const basename = (name: string) => name.split(/[\\/]/).at(-1)!.toLowerCase();
const expandedError = () => new Error('Export expands beyond the safe import limit (16 MiB Connections.csv, 64 MiB per supported entry, 128 MiB total). Choose Connections.csv on its own.');

function connectionsFromZip(bytes: Uint8Array): Uint8Array {
  let selected = ''; let declared = 0; let total = 0; let count = 0;
  try {
    // fflate exposes central-directory sizes without inflating when filter is false.
    unzipSync(bytes, { filter(file) {
      if (++count > 2000) throw new Error('This archive has too many entries (maximum 2,000).');
      const base = basename(file.name);
      if (whitelist.has(base)) {
        const limit = base === 'connections.csv' ? CSV_LIMIT : ENTRY_LIMIT;
        total += file.originalSize;
        if (!Number.isSafeInteger(file.originalSize) || file.originalSize < 0 || file.originalSize > limit || total > EXPANDED_LIMIT || (file.compression === 0 && file.size > limit)) throw expandedError();
        if (base === 'connections.csv' && !selected) { selected = file.name; declared = file.originalSize; }
      }
      return false;
    } });
  } catch (error) {
    if (error instanceof Error && /safe import limit|too many entries/.test(error.message)) throw error;
    throw new Error('Could not read this .zip archive. It may be damaged or use an unsupported format.');
  }
  if (!selected) throw new Error('No Connections.csv found in this .zip.');
  let size = 0; let complete = false; let started = false;
  const chunks: Uint8Array[] = [];
  const stream = new Unzip(file => {
    if (file.name !== selected || started) return;
    started = true;
    file.ondata = (error, data, final) => {
      if (error) throw error;
      size += data.length;
      // Also enforce actual output sizes: ZIP metadata is not trusted.
      if (size > CSV_LIMIT || size > declared) throw expandedError();
      chunks.push(data); complete = final;
    };
    file.start();
  });
  stream.register(UnzipInflate);
  // Small compressed chunks bound temporary inflater output even for forged sizes.
  for (let offset = 0; offset < bytes.length; offset += 1024) stream.push(bytes.subarray(offset, offset + 1024), offset + 1024 >= bytes.length);
  if (!complete || size !== declared) throw new Error('Connections.csv has an inconsistent ZIP size. Choose a fresh export.');
  const output = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  return output;
}

function boundedCsv(bytes: Uint8Array): Record<string, unknown>[] {
  if (bytes.length > CSV_LIMIT) throw expandedError();
  // Bound parser allocations for tiny-cell/huge-row adversarial CSVs as well as bytes.
  let quoted = false; let rows = 0; let fields = 1; let fieldSize = 0; let cells = 1;
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]; fieldSize++;
    if (byte === 34) { if (quoted && bytes[i + 1] === 34) { i++; fieldSize++; } else quoted = !quoted; }
    if (!quoted && byte === 44) { fields++; cells++; fieldSize = 0; }
    if (!quoted && byte === 10) { rows++; cells++; fields = 1; fieldSize = 0; }
    if (rows > 100000 || fields > 128 || cells > 1000000 || fieldSize > 65536) throw new Error('Connections.csv exceeds safe parsing limits (100,000 rows, 128 columns, 1,000,000 cells, 64 KiB per field).');
  }
  if (quoted) throw new Error('Connections.csv has an unfinished quoted field.');
  return parseCsvToObjects(new TextDecoder().decode(bytes));
}

export async function prepareImport(bytes: Uint8Array, fileName: string): Promise<Network> {
  const started = performance.now();
  if (bytes.byteLength > FILE_LIMIT) throw new Error('Choose an export smaller than 50 MiB.');
  let rows: Record<string, unknown>[];
  if (/\.zip$/i.test(fileName)) rows = boundedCsv(connectionsFromZip(bytes));
  else if (/\.csv$/i.test(fileName)) rows = boundedCsv(bytes);
  else throw new Error('Choose a .zip export or Connections.csv.');
  if (!rows.length) throw new Error('No connections found. Choose a LinkedIn export with Connections.csv.');
  const people: Record<string, Person> = {};
  let skipped = 0; let duplicates = 0; let imported = 0;
  for (let offset = 0; offset < rows.length; offset += 64) {
    const batch = rows.slice(offset, offset + 64);
    const keys = await Promise.all(batch.map(row => personKeyForUrl(getField(row, URL_KEYS))));
    batch.forEach((row, i) => {
      const personKey = keys[i];
      if (!personKey) { skipped++; return; }
      if (people[personKey]) { duplicates++; return; }
      if (++imported > CONNECTION_LIMIT) throw new Error('An import supports up to 30,000 connections.');
      const field = (keys: string[], max: number) => displayField(getField(row, keys), max);
      people[personKey] = { firstName: field(FIRST_NAME_KEYS, DISPLAY_BYTES.firstName), lastName: field(LAST_NAME_KEYS, DISPLAY_BYTES.lastName),
        title: field(POSITION_KEYS, DISPLAY_BYTES.title), company: field(COMPANY_KEYS, DISPLAY_BYTES.company) };
    });
  }
  if (!imported) throw new Error('No valid profile URLs found. Your previous import has been kept.');
  return validateNetwork({ people, revision: crypto.randomUUID(),
    meta: { imported, skipped, duplicates, rows: rows.length, importedAt: new Date().toISOString(), durationMs: performance.now() - started } });
}
