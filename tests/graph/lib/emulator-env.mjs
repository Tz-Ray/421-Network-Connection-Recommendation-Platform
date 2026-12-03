// Validate before loading the app modules or making any SDK / admin requests.
// firebase emulators:exec supplies these values; there are no production defaults.
import assert from 'node:assert/strict';

export const PROJECT_ID = process.env.GCLOUD_PROJECT;
assert.ok(PROJECT_ID?.startsWith('demo-'), 'GCLOUD_PROJECT must start with demo-; run through npm test.');

function emulatorHost(name) {
  const value = process.env[name];
  assert.ok(value, `${name} must be set by firebase emulators:exec; run through npm test.`);
  const match = /^(127\.0\.0\.1|localhost):([1-9][0-9]{0,4})$/.exec(value);
  assert.ok(match, `${name} must name a loopback emulator as host:port.`);
  const port = Number(match[2]);
  assert.ok(port <= 65535, `${name} must use a valid port.`);
  return { host: match[1], port };
}

export const AUTH_HOST = emulatorHost('FIREBASE_AUTH_EMULATOR_HOST');
export const FIRESTORE_HOST = emulatorHost('FIRESTORE_EMULATOR_HOST');
