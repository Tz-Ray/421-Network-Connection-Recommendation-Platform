import { element, errorText, message } from './ui.ts';
import type { Network, ImportMeta } from './model.ts';
import { prepareImport } from './importer.ts';
import { FILE_LIMIT } from './limits.ts';

const input = element<HTMLInputElement>('import-file');
const roles = element<HTMLInputElement>('target-roles');
const status = element('status');
const rolesStatus = element('roles-status');
const controls = [...document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')];
let busy = false;
function setBusy(value: boolean): void { busy = value; controls.forEach(control => control.disabled = value); }
function showMeta(meta?: ImportMeta): void {
  element('imported-count').textContent = (meta?.imported || 0).toLocaleString();
  element('skipped-count').textContent = (meta?.skipped || 0).toLocaleString();
  element('duplicate-count').textContent = (meta?.duplicates || 0).toLocaleString();
  element('import-time').textContent = meta ? `${meta.durationMs.toFixed(1)} ms` : '—';
  element('import-date').textContent = meta ? `Last import: ${new Date(meta.importedAt).toLocaleString()}` : 'No export imported yet.';
}
async function load(): Promise<void> {
  const state = await chrome.storage.local.get(['network', 'targetRoles']);
  showMeta((state.network as Network | undefined)?.meta);
  roles.value = (state.targetRoles || []).join(', ');
}

input.addEventListener('change', async () => {
  const file = input.files?.[0];
  if (!file || busy) return;
  setBusy(true);
  status.textContent = 'Importing on this device…';
  status.dataset.state = 'busy';
  try {
    if (file.size > FILE_LIMIT) throw new Error('Choose an export smaller than 50 MiB.');
    const started = performance.now();
    const network = await prepareImport(new Uint8Array(await file.arrayBuffer()), file.name);
    const meta = await message<ImportMeta>({ type: 'import', network });
    showMeta(meta);
    status.textContent = `Imported ${meta.imported.toLocaleString()} connections. Skipped ${meta.skipped.toLocaleString()} without a valid profile URL. Ready to browse.`;
    status.dataset.state = 'success';
    if (__DEMO__) status.dataset.elapsedMs = String(performance.now() - started);
  } catch (error) { status.textContent = errorText(error); status.dataset.state = 'error'; }
  finally { input.value = ''; setBusy(false); }
});

element('roles-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  setBusy(true);
  try {
    const saved = await message<string[]>({ type: 'roles', value: roles.value });
    roles.value = saved.join(', ');
    rolesStatus.textContent = saved.length ? `Saved ${saved.length} target roles.` : 'Target roles cleared.';
    rolesStatus.dataset.state = 'success';
  } catch (error) { rolesStatus.textContent = errorText(error); rolesStatus.dataset.state = 'error'; }
  finally { setBusy(false); }
});

element('clear-data').addEventListener('click', async () => {
  if (busy) return;
  setBusy(true);
  try {
    await message({ type: 'clear' });
    showMeta(); roles.value = ''; rolesStatus.textContent = '';
    status.textContent = 'All imported connections, target roles and signals have been cleared.';
    status.dataset.state = 'empty';
  } catch (error) { status.textContent = errorText(error); status.dataset.state = 'error'; }
  finally { setBusy(false); }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.network) showMeta(changes.network.newValue?.meta);
  if (changes.targetRoles && document.activeElement !== roles) roles.value = (changes.targetRoles.newValue || []).join(', ');
});
void load().catch(error => { status.textContent = errorText(error); status.dataset.state = 'error'; });
