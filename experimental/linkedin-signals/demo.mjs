import assert from 'node:assert/strict';
import { copyFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, N01, fixtureServer, launchBrowser, guardNetwork, extensionId, importOn, setRolesOn, readJSON, saveJSON, fingerprint } from './test/harness.mjs';

const headed = process.argv.includes('--headed');
const live = process.argv.includes('--live');
if (process.argv.includes('--help')) {
  console.log('node demo.mjs [--headed] [--live]\nRecords demo.webm at 1280×800 in about 54 seconds. --headed shows Chromium; --live keeps it open after the walkthrough. Requires a passing npm run check for this source.');
  process.exit(0);
}
const check = await readJSON('artifacts/check.json').catch(() => null);
if (!check?.allPassed || check.fingerprint !== await fingerprint()) {
  console.error('Demo not recorded: every Done-check item must pass for this source first. Run npm run check outside the restricted sandbox, then node demo.mjs (or node demo.mjs --headed).');
  process.exit(2);
}

let server, browser;
const captions = [];
try {
  server = await fixtureServer();
  browser = await launchBrowser({ headed, video: true, label: 'demo' });
  const { context } = browser;
  const guard = await guardNetwork(context, server.origin);
  const id = await extensionId(context);
  const page = context.pages()[0] || await context.newPage();
  await guard.ready();
  const video = page.video();
  if (!video) throw new Error('Playwright video recording did not start.');
  const started = performance.now();
  const until = async seconds => { const remaining = seconds * 1000 - (performance.now() - started); if (remaining > 0) await page.waitForTimeout(remaining); };
  async function caption(text) {
    captions.push({ atSeconds: +((performance.now() - started) / 1000).toFixed(2), text });
    await page.evaluate(text => {
      let caption = document.getElementById('walkthrough-caption');
      if (!caption) { caption = document.createElement('div'); caption.id = 'walkthrough-caption'; document.body.append(caption); }
      Object.assign(caption.style, { position: 'fixed', zIndex: '2147483647', bottom: '24px', left: '50%', transform: 'translateX(-50%)', background: '#203d32', color: '#f7faed', padding: '15px 25px', borderRadius: '12px', font: '500 17px/1.4 system-ui, sans-serif', boxShadow: '0 8px 35px #26382230', width: 'max-content', maxWidth: '1080px', textAlign: 'center', pointerEvents: 'none' });
      caption.textContent = text;
    }, text);
  }
  await page.goto(`chrome-extension://${id}/options.html`);
  await caption('A local tool for keeping up with your own connections.');
  await until(3);
  await caption('Import a fictional export. Everything stays on this device.');
  const imported = await importOn(page, N01);
  await until(10);
  await caption(`${imported.meta.imported.toLocaleString()} connections imported. Choose the roles you care about.`);
  await page.locator('#target-roles').pressSequentially('data engineer, product manager', { delay: 55 });
  await setRolesOn(page);
  await until(16);
  await page.goto(`${server.origin}/feed.html`);
  await page.locator('#p01 [data-network-signals-badge]').waitFor();
  await caption('Visible connections get useful signals: open to work, hiring, a new role.');
  await until(20);
  // Only the demo driver scrolls. The extension never automates browsing.
  for (let index = 0; index < 88; index++) {
    if (index === 22) await caption('People outside the imported network receive no badge.');
    if (index === 48) await caption('Matching titles are recognized, even when the wording differs.');
    if (index === 68) await caption('New posts are checked as you scroll. Post text is never saved.');
    await page.evaluate(() => window.scrollBy({ top: 84, behavior: 'smooth' }));
    await page.waitForTimeout(245);
  }
  await page.goto(`${server.origin}/profile.html`);
  await page.locator('#profile-connection [data-network-signals-badge]').waitFor();
  await caption('The same badge appears on a visible profile header.');
  await until(47);
  await page.goto(`chrome-extension://${id}/popup.html`);
  // The real popup document, presented on a centered canvas for the recording.
  await page.evaluate(() => {
    // CSSOM properties avoid injecting an inline stylesheet under the extension CSP.
    document.documentElement.style.background = '#edf1e6';
    Object.assign(document.body.style, { margin: '50px auto', width: '440px', border: '1px solid #d3ddcb', borderRadius: '18px', boxShadow: '0 15px 70px #1f402c15' });
    document.querySelector('main.popup').style.maxHeight = '570px';
  });
  await page.waitForFunction(() => document.querySelectorAll('#signals-list li').length > 0);
  await caption('Review recent signals. Export a small JSON file whenever you need it.');
  await until(51);
  const downloadTask = page.waitForEvent('download'); await page.locator('#export-json').click();
  const download = await downloadTask; await download.saveAs(path.join(ROOT, 'artifacts/demo-signals.json'));
  await caption('Your network. Your device. No sign-in or external requests.');
  await until(55);
  assert.deepEqual(guard.audit.blocked, []);
  assert.deepEqual(guard.audit.extensionHttpRequests, []);
  assert.deepEqual(guard.audit.sockets, []);
  assert.deepEqual(guard.audit.pageErrors, []);
  await page.screenshot({ path: path.join(ROOT, 'artifacts/demo-final.png') });
  if (live) { console.log('Live presentation finished. Press Enter to close the browser and save the recording.'); await new Promise(resolve => process.stdin.once('data', resolve)); }
  // A persistent context closes the browser connection with it, so video.saveAs() would fail; copy the finished file.
  const rawVideo = await video.path();
  await context.close(); browser = undefined;
  await copyFile(rawVideo, path.join(ROOT, 'demo.webm'));
  // Verify the recorded file's actual duration using Chromium's offline media decoder.
  const verification = await launchBrowser({ label: 'video-verification' });
  let duration;
  try {
    await guardNetwork(verification.context, null);
    const media = await verification.context.newPage();
    await media.goto('about:blank');
    await media.setContent('<input id="file" type="file"><video id="video" muted></video>');
    await media.locator('#file').setInputFiles(path.join(ROOT, 'demo.webm'));
    duration = await media.evaluate(async () => {
      const input = document.getElementById('file'); const video = document.getElementById('video');
      const url = URL.createObjectURL(input.files[0]); video.src = url;
      await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = reject; setTimeout(() => reject(new Error('Video metadata timed out')), 10000); });
      // WebM can initially report Infinity; seeking forces duration discovery.
      if (!Number.isFinite(video.duration)) { await new Promise((resolve, reject) => { video.onseeked = resolve; video.currentTime = 1e9; setTimeout(() => reject(new Error('Video duration timed out')), 10000); }); }
      const result = { seconds: video.duration, width: video.videoWidth, height: video.videoHeight }; URL.revokeObjectURL(url); return result;
    });
  } finally { await verification.context.close(); }
  assert.equal(duration.width, 1280); assert.equal(duration.height, 800);
  if (!live) assert.ok(duration.seconds >= 45 && duration.seconds <= 60, `Recording was ${duration.seconds} seconds`);
  const result = { status: 'recorded', fingerprint: await fingerprint(), path: path.join(ROOT, 'demo.webm'), ...duration, bytes: (await stat(path.join(ROOT, 'demo.webm'))).size, captions, network: guard.audit, finishedAt: new Date().toISOString() };
  await saveJSON('artifacts/demo.json', result);
  const time = value => { const ms = Math.round(value * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`; };
  await writeFile(path.join(ROOT, 'demo.vtt'), `WEBVTT\n\n${captions.map((item, i) => `${time(item.atSeconds)} --> ${time(captions[i + 1]?.atSeconds || duration.seconds)}\n${item.text}\n`).join('\n')}`);
  const { writeResults } = await import('./test/report.mjs'); await writeResults();
  console.log(`Recorded ${result.path} (${duration.seconds.toFixed(1)} s, 1280×800).`);
} catch (error) {
  await saveJSON('artifacts/demo.json', { status: 'failed', error: error.message, finishedAt: new Date().toISOString() });
  console.error(error.stack); process.exitCode = 1;
} finally { if (browser) await browser.context.close(); if (server) await server.close(); }
