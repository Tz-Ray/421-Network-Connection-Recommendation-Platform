import { createStore } from './storage.ts';

const store = createStore(chrome.storage.local);
// The worker serializes storage writes only. No polling, browsing, or external communication.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return false;
  const privileged = sender.url === chrome.runtime.getURL('options.html');
  let work: Promise<unknown>;
  if (message?.type === 'record' && Array.isArray(message.entries) && typeof message.revision === 'string') {
    work = store.record(message.revision, message.entries);
  } else if (privileged && message?.type === 'import' && message.network) {
    work = store.import(message.network);
  } else if (privileged && message?.type === 'roles' && typeof message.value === 'string') {
    work = store.roles(message.value);
  } else if (privileged && message?.type === 'clear') {
    work = store.clear();
  } else return false;
  work.then(value => respond({ ok: true, value }), error => respond({ ok: false, error: error instanceof Error ? error.message : 'Local storage could not be updated.' }));
  return true;
});
