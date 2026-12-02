import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { parseLinkedInExportZip, normalizeProfileUrl } from '../../../lib/linkedinExport.ts';
import { parseCsvToObjects, getField, FIRST_NAME_KEYS, LAST_NAME_KEYS, POSITION_KEYS, COMPANY_KEYS, URL_KEYS } from '../../../lib/connectionFields.ts';
import { CASES, TARGET_ROLES, expectedBadge } from './cases.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
export const N01 = path.join(repo, 'testdata/networks/full/N01_kavita-raghavan.zip');
const key = url => createHash('sha256').update(`url:${normalizeProfileUrl(url)}`).digest('hex');
export async function generateFixtures() {
  const imported = parseLinkedInExportZip(new Uint8Array(await readFile(N01)), path.basename(N01));
  const connections = imported.rows.filter(row => normalizeProfileUrl(getField(row, URL_KEYS))).map(row => ({
    name: `${getField(row, FIRST_NAME_KEYS)} ${getField(row, LAST_NAME_KEYS)}`.trim(), url: getField(row, URL_KEYS),
    importedTitle: getField(row, POSITION_KEYS), company: getField(row, COMPANY_KEYS),
  }));
  const network = new Set(connections.map(person => normalizeProfileUrl(person.url)));
  const strangers = parseCsvToObjects(await readFile(path.join(repo, 'testdata/graph/people.csv'), 'utf8'))
    .filter(row => row.url && !network.has(normalizeProfileUrl(String(row.url))))
    .map(row => ({ name: row.fullName, url: row.url, importedTitle: row.currentTitle, company: row.currentCompanyName }));
  const used = new Set();
  function pick(item) {
    const candidates = item.connection ? connections : strangers;
    const role = item.personRole || (item.roles.length ? undefined : 'other');
    const person = candidates.find(person => !used.has(normalizeProfileUrl(person.url)) && (!role ||
      (role === 'data' ? /data engineer/i.test(person.importedTitle) : role === 'product' ? /product manager/i.test(person.importedTitle) : !/data.*engineer|product.*manag/i.test(person.importedTitle))));
    if (!person) throw new Error(`No unused fictional person for ${item.id}`);
    used.add(normalizeProfileUrl(person.url));
    return person;
  }
  const posts = CASES.map(item => { const person = pick(item); return { ...item, ...person, personKey: key(person.url), badge: expectedBadge(item) }; });
  const profile = { ...posts[0], id: 'profile-connection', text: '', title: 'Open to work', frame: false, expected: ['open_to_work'], roles: [] };
  profile.badge = expectedBadge(profile);
  const strangerProfile = { ...posts[4], id: 'profile-stranger' };
  const data = { owner: 'Kavita Raghavan (N01)', targetRoles: TARGET_ROLES, initialCount: 12, posts, profiles: [profile, strangerProfile] };
  await writeFile(path.join(here, 'expected.json'), `${JSON.stringify(data, null, 2)}\n`);
  await writeFile(path.join(here, 'data.js'), `// Generated only from fictional testdata; no network loads.\nwindow.fixtureData = ${JSON.stringify(data)};\n`);
  console.log(`Fixtures: ${posts.length} posts (${posts.filter(p => p.connection).length} connections), ${data.profiles.length} profile headers`);
  return data;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await generateFixtures();
