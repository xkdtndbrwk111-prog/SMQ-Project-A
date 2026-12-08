// Bounded browser teardown (supervisor decision 2026-12-08, report §12.5).
//
// Playwright's browser.close() sometimes never returns after every assertion of a file has passed
// (Chrome's own shutdown stops; closing the pages first does not help). Instead of letting the file
// run into the 5-minute TIMEOUT, closeBrowser() waits a bounded time and then kills the Chrome browser
// process. It prints a FORCED_BROWSER_CLOSE marker; run-focused.mjs reports such a file as
// PASS_FORCED_CLOSE, counted apart from PASS. Assertions, test time limits and failures are unchanged:
// a failing assertion still fails the file, and a hang anywhere else still times out.
export const FORCED_CLOSE_MARKER = '[teardown] FORCED_BROWSER_CLOSE';

// Remember the Chrome browser process id right after launch (CDP SystemInfo).
export async function trackBrowser(browser) {
  try {
    const s = await browser.newBrowserCDPSession();
    const info = await s.send('SystemInfo.getProcessInfo');
    await s.detach();
    browser.__teardownPid = info.processInfo.find((p) => p.type === 'browser')?.id ?? null;
  } catch { browser.__teardownPid = null; }
  return browser;
}

export async function closeBrowser(browser, { limitMs = 10000 } = {}) {
  if (!browser) return { forced: false };
  let done = false;
  const closing = browser.close().then(() => { done = true; }, () => { done = true; });
  const wait = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });
  await Promise.race([closing, wait(limitMs)]);
  if (done) return { forced: false };
  // Playwright starts Chrome as the leader of its own process group. Seen 2026-12-08: the browser
  // process itself may already be gone while helper processes keep the connection open, so the
  // whole group is killed, then the leader; each result is logged.
  const pid = browser.__teardownPid;
  const result = {};
  if (pid) for (const [name, target] of [['group', -pid], ['browser', pid]]) {
    try { process.kill(target, 'SIGKILL'); result[name] = 'killed'; } catch (e) { result[name] = e.code || String(e); }
  }
  await Promise.race([closing, wait(5000)]);
  console.log(`${FORCED_CLOSE_MARKER} after ${limitMs} ms (pid ${pid ?? 'unknown'}, ${JSON.stringify(result)}, close returned ${done})`);
  return { forced: true, result, closed: done };
}
