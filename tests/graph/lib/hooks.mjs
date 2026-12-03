// Node module-resolution hook: lets Node load the app's real lib/*.ts modules.
// The only thing Node cannot resolve is their `import ... from '../firebase'`
// (extensionless, and firebase.ts reads Vite's import.meta.env). That one
// specifier, when imported from the repo's lib/ folder, is redirected to
// firebase-node.mjs, which exports the same `auth` / `db` singletons wired to
// the local emulators. Nothing in lib/ is changed or copied.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_LIB = path.resolve(HERE, '..', '..', '..', 'lib') + path.sep;
const STUB = pathToFileURL(path.join(HERE, 'firebase-node.mjs')).href;

export async function resolve(specifier, context, next) {
  if (specifier === '../firebase' && context.parentURL?.startsWith('file:')) {
    const parent = fileURLToPath(context.parentURL);
    if (parent.startsWith(REPO_LIB)) return { url: STUB, shortCircuit: true };
  }
  return next(specifier, context);
}
