import { LABELS, SIGNALS } from './model.ts';
import type { StoredSignal } from './model.ts';
import { element, errorText } from './ui.ts';

let latest: StoredSignal[] = [];
const button = element<HTMLButtonElement>('export-json');
function render(signals: StoredSignal[]): void {
  latest = signals;
  button.disabled = !signals.length;
  element('signal-total').textContent = String(signals.length);
  element('empty').hidden = signals.length > 0;
  for (const signal of SIGNALS) element(`count-${signal}`).textContent = String(signals.filter(row => row.signal === signal).length);
  const list = element('signals-list');
  list.replaceChildren();
  for (const entry of signals) {
    const row = document.createElement('li');
    row.dataset.signal = entry.signal;
    const name = document.createElement('strong');
    name.textContent = entry.name;
    const label = document.createElement('span');
    label.textContent = LABELS[entry.signal];
    const date = document.createElement('time');
    date.dateTime = entry.date;
    date.textContent = entry.date;
    row.append(name, label, date);
    list.append(row);
  }
}
button.addEventListener('click', () => {
  // A local Blob download needs no downloads permission and makes no request.
  const url = URL.createObjectURL(new Blob([JSON.stringify(latest, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `network-signals-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
element('options-link').addEventListener('click', event => { event.preventDefault(); void chrome.runtime.openOptionsPage(); });
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.signals) render(changes.signals.newValue || []); });
void chrome.storage.local.get('signals').then(state => render(state.signals || [])).catch(error => { element('empty').textContent = errorText(error); });
