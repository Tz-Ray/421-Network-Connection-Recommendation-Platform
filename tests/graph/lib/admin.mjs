// Emulator-only admin reads through the Firestore emulator REST API with its
// owner bypass (`Authorization: Bearer owner`): rules are not applied. Never
// pointed at anything but the local emulator.
import { FIRESTORE_HOST, PROJECT_ID } from './emulator-env.mjs';

function firestoreBase() {
  return `http://${FIRESTORE_HOST.host}:${FIRESTORE_HOST.port}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
}

function decode(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return { __timestamp: v.timestampValue };
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, decode(x)]));
  return { __unknown: v };
}

/** All docs of a top-level collection: [{ id, fields }] (fields decoded). */
export async function listAll(collection) {
  const out = [];
  let token = '';
  do {
    const url = `${firestoreBase()}/${collection}?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: 'Bearer owner' } });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status} ${await res.text()}`);
    const body = await res.json();
    for (const d of body.documents ?? []) {
      out.push({
        id: d.name.split('/').pop(),
        fields: Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, decode(v)])),
        raw: d.fields ?? {},
      });
    }
    token = body.nextPageToken ?? '';
  } while (token);
  return out;
}
