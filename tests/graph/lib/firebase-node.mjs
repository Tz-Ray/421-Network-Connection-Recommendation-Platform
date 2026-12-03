// Stand-in for the repo's firebase.ts when the app's lib/ modules run under
// Node (integration tests). Same exports the lib modules use
// (`auth`, `db`), always connected to the local emulators, never to a real
// project: the project id must start with `demo-`.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { AUTH_HOST, FIRESTORE_HOST, PROJECT_ID } from './emulator-env.mjs';

const app = initializeApp({ apiKey: 'demo-api-key', projectId: PROJECT_ID, authDomain: `${PROJECT_ID}.firebaseapp.com` });

export const auth = getAuth(app);
connectAuthEmulator(auth, `http://${AUTH_HOST.host}:${AUTH_HOST.port}`, { disableWarnings: true });

export const db = getFirestore(app);
connectFirestoreEmulator(db, FIRESTORE_HOST.host, FIRESTORE_HOST.port);
