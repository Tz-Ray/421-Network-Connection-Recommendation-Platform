// INDEPENDENT expectations, computed straight from the testdata files without
// the app's importer or graph code: unzip with fflate, a small CSV reader of
// our own, our own profile-URL normalization, node:crypto for the hash. Used
// by the integration test as the yardstick.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';

function csvRows(text) {
  const out = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    out.push(row);
  }
  return out;
}

/** Raw Connections.csv text of a dataset file (zip at any depth, or the CSV itself). */
export function connectionsCsvText(file) {
  if (!file.endsWith('.zip')) return fs.readFileSync(file, 'utf8');
  const files = unzipSync(new Uint8Array(fs.readFileSync(file)), {
    filter: (f) => path.posix.basename(f.name).toLowerCase() === 'connections.csv',
  });
  const name = Object.keys(files)[0];
  if (!name) throw new Error(`${file}: no Connections.csv`);
  return strFromU8(files[name]);
}

/** Header-keyed records of Connections.csv (skips LinkedIn's "Notes:" preamble). */
export function connectionRecords(file) {
  const rows = csvRows(connectionsCsvText(file).replace(/^﻿/, ''));
  const h = rows.findIndex((r) => r.map((c) => c.trim()).includes('First Name') && r.map((c) => c.trim()).includes('Last Name'));
  const header = rows[h].map((c) => c.trim());
  return rows
    .slice(h + 1)
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => Object.fromEntries(header.map((k, i) => [k, (r[i] ?? '').trim()])));
}

/** linkedin.com/in/<slug> (lowercase, decoded) or null. Written independently of lib/linkedinExport.ts. */
export function profileId(url) {
  if (!url) return null;
  let u = url.trim().toLowerCase();
  const at = u.indexOf('linkedin.com/in/');
  if (at < 0) return null;
  const before = u.slice(0, at);
  if (!/^(https?:\/\/)?(www\.|[a-z]{2}\.)?$/.test(before)) return null;
  let slug = u.slice(at + 'linkedin.com/in/'.length).split(/[/?#]/)[0];
  try {
    slug = decodeURIComponent(slug).toLowerCase();
  } catch {}
  slug = slug.trim();
  return slug ? `linkedin.com/in/${slug}` : null;
}

export function hashOf(profile) {
  return crypto.createHash('sha256').update(`url:${profile}`).digest('hex');
}

/** Set of distinct normalized profile URLs in a dataset file. */
export function profileSet(file) {
  const s = new Set();
  for (const r of connectionRecords(file)) {
    const p = profileId(r.URL ?? '');
    if (p) s.add(p);
  }
  return s;
}

export function intersectionSize(a, b) {
  let n = 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (big.has(x)) n++;
  return n;
}

/** Every name/email/title/company/URL string in a dataset file (for the privacy scan). */
export function personStrings(file) {
  const out = new Set();
  for (const r of connectionRecords(file)) {
    const full = `${r['First Name'] ?? ''} ${r['Last Name'] ?? ''}`.trim();
    for (const v of [full, r['Email Address'], r.Position, r.Company, r.URL, profileId(r.URL ?? '')]) {
      if (v && v.trim()) out.add(v.trim());
    }
  }
  return out;
}
