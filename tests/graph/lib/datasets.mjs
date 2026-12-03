// The 20 synthetic testdata owners and their emulator logins. Imports go through the
// app's own importers (lib/linkedinExport.ts, lib/connectionFields.ts), which
// are pure and need no firebase.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..', '..');
export const TESTDATA = path.join(REPO, 'testdata');

/** Synthetic password for every test login (emulator only). */
export const DEMO_PASSWORD = 'graph-demo-2026';
export const EMAIL_DOMAIN = 'graph-demo.test';

function parseSimpleCsv(text) {
  // owners.csv has no quoted fields.
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const cols = head.split(',');
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])));
}

/** [{ id, name, format, file (abs), connections, email }] in owners.csv order (N01..N10, C01..C10). */
export function owners() {
  const rows = parseSimpleCsv(fs.readFileSync(path.join(TESTDATA, 'graph', 'owners.csv'), 'utf8'));
  return rows.map((r) => ({
    id: r.datasetId,
    name: r.fullName,
    format: r.format,
    file: path.join(TESTDATA, r.file),
    connections: Number(r.connections),
    email: `${r.datasetId.toLowerCase()}@${EMAIL_DOMAIN}`,
  }));
}

/** Resolves "N01,c02" (or [] = all) to owner records; throws on unknown ids. */
export function pickOwners(ids) {
  const all = owners();
  if (!ids || ids.length === 0) return all;
  return ids.map((raw) => {
    const id = String(raw).trim().toUpperCase();
    const o = all.find((x) => x.id === id);
    if (!o) throw new Error(`Unknown dataset id ${raw} (expected N01..N10 or C01..C10).`);
    return o;
  });
}

/** Rows (+ owner context for zips) exactly as the app's Recommender import produces them. */
export async function importOwner(owner) {
  if (owner.file.endsWith('.zip')) {
    const { parseLinkedInExportZip } = await import(path.join(REPO, 'lib', 'linkedinExport.ts'));
    const res = parseLinkedInExportZip(new Uint8Array(fs.readFileSync(owner.file)), path.basename(owner.file));
    return { rows: res.rows, context: res.context };
  }
  const { parseCsvToObjects } = await import(path.join(REPO, 'lib', 'connectionFields.ts'));
  return { rows: parseCsvToObjects(fs.readFileSync(owner.file, 'utf8')), context: null };
}
