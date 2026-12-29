// Isolated real-browser regression: fresh profile, synthetic keys, no messenger/server accounts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bootstrap = `import * as e from '/lib/client/e2e.ts';import * as trust from '/lib/client/peer-key-trust.ts';import * as secret from '/lib/client/secret-device-keys.ts';Object.assign(window,{e,trust,secret});e.setActiveE2EUserId('alice');window.trustReady=true;`;
const server = await createServer({root,configFile:false,publicDir:false,cacheDir:'.cache/vite-e2ee-trust',
  optimizeDeps:{noDiscovery:true,include:['zod']},resolve:{alias:{'@/lib/client/http':'/@qa-http','@':root}},server:{watch:null,host:'127.0.0.1',port:0},
  plugins:[{name:'e2ee-trust-regression',resolveId(id){if(id.startsWith('/@qa-'))return '\0'+id;},load(id){if(id==='\0/@qa-entry')return bootstrap;if(id==='\0/@qa-http')return 'export async function apiRequest(){throw Error("Network disabled in browser test")}';},
  configureServer(v){v.middlewares.use((req,res,next)=>{if(req.url!=='/')return next();res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><title>E2EE trust regression</title><script type="module" src="/@qa-entry"></script>');});}}]});
const failures = [];
async function outcome(page, callback, argument) {
  return page.evaluate(async ({ callback, argument }) => {
    try { return { ok: true, value: await new Function('return (' + callback + ')')()(argument) }; }
    catch (error) { return { ok: false, code: error.code, error: error.message }; }
  }, { callback: callback.toString(), argument });
}
(async () => {
  await server.listen();
  const candidates = [process.env.ECLIPSE_TEST_CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
  const executablePath = candidates.find(candidate => fs.existsSync(candidate));
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  try {
    const context = await browser.newContext();
    const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
    const pages = await Promise.all([context.newPage(), context.newPage()]);
    for (const page of pages) {
      page.on('pageerror', error => failures.push(error.message));
      await page.goto(url); await page.waitForFunction(()=>window.trustReady);
    }
    const [first, second] = pages;
    const keys = await first.evaluate(async () => Promise.all([0, 1, 2].map(async () => (await e.createE2EIdentity()).publicKeyBase64)));
    const race = await Promise.all([
      outcome(first, key => trust.requireTrustedPeerKey('alice', 'race', key, 'race'), keys[1]),
      outcome(second, key => trust.requireTrustedPeerKey('alice', 'race', key, 'race'), keys[2]),
    ]);
    assert.equal(race.filter(result => result.ok).length, 1, 'Only one conflicting TOFU baseline may win');
    assert.equal(race.find(result => !result.ok).code, 'changed');
    await first.evaluate(async keys => {
      const code = await trust.directSafetyCode('alice', keys[0], 'bob', keys[1]);
      await trust.confirmPeerKey({ ownerId: 'alice', peerId: 'bob', publicKey: keys[1], link: 'bob', expectedTrustedFingerprint: null,
        verification: { ownPublicKey: keys[0], comparedCode: code } });
    }, keys);
    assert.equal(await second.evaluate(async () => Boolean((await trust.readPeerTrust('alice', 'bob')).verifiedAt)), true);
    await second.reload(); await second.waitForFunction(()=>window.trustReady);
    const snapshot = await second.evaluate(() => trust.exportPeerTrust('alice'));
    const original = snapshot.peers.find(peer => peer.peerId === 'bob');
    assert(original.verifiedAt, 'Verification must survive reload');
    const replaced = await outcome(second, key => trust.requireTrustedPeerKey('alice', 'bob', key, 'bob'), keys[2]);
    assert.equal(replaced.code, 'changed');
    assert.equal((await outcome(first, key => trust.requireTrustedPeerKey('alice', 'bob', key, 'bob'), keys[1])).code, 'changed');
    await first.evaluate(async ({ key, fingerprint }) => trust.confirmPeerKey({ ownerId: 'alice', peerId: 'bob', publicKey: key, expectedTrustedFingerprint: fingerprint }), { key: keys[2], fingerprint: original.fingerprint });
    assert.equal((await outcome(second, ({ key, fingerprint }) => trust.requireTrustedPeerKey('alice', 'bob', key, 'bob', fingerprint), { key: keys[1], fingerprint: original.fingerprint })).value, keys[2]);
    await first.evaluate(() => localStorage.clear());
    assert.equal((await outcome(second, key => trust.requireTrustedPeerKey('alice', 'bob', key, 'bob'), keys[2])).ok, true);
    await first.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.deleteDatabase('EclipsePeerKeyTrust');
      request.onsuccess = resolve; request.onerror = () => reject(request.error);
    }));
    assert.equal((await outcome(second, key => trust.requireTrustedPeerKey('alice', 'bob', key, 'bob'), keys[2])).code, 'recovery');
    await second.evaluate(snapshot => trust.importPeerTrust('alice', snapshot), snapshot);
    assert.equal(await first.evaluate(async () => Boolean((await trust.readPeerTrust('alice', 'bob')).verifiedAt)), true);
    const secretChecks = await first.evaluate(async () => {
      const own = await secret.createSecretDeviceKey('alice'), peer = await secret.createSecretDeviceKey('bob');
      const info = { version: 2, ownKeyId: own.deviceKeyId, ownPublicKey: own.devicePublicKey };
      await secret.bindSecretDeviceKey('alice', 'secret-chat', info, peer.devicePublicKey);
      let downgradeBlocked = false, replacementBlocked = false;
      try { await secret.requireSecretSendIdentity('alice', 'secret-chat', { ...info, version: 1 }, peer.devicePublicKey); } catch { downgradeBlocked = true; }
      try { await secret.requireSecretSendIdentity('alice', 'secret-chat', info, own.devicePublicKey); } catch { replacementBlocked = true; }
      const code = await secret.secretSafetyCode('secret-chat', [own.devicePublicKey, peer.devicePublicKey]);
      await secret.verifySecretChatCode('alice', 'secret-chat', own.devicePublicKey, peer.devicePublicKey, code);
      const verified = Boolean(await secret.readSecretChatVerification('alice', 'secret-chat'));
      return { downgradeBlocked, replacementBlocked, verified };
    });
    assert.deepEqual(secretChecks, { downgradeBlocked: true, replacementBlocked: true, verified: true });
    assert.deepEqual(failures, []);
    console.log(JSON.stringify({ result: 'passed', realBrowserTabs: 2, tofuRace: true, durableVerification: true,
      changedKeyBlocked: true, staleTabAfterConfirmation: true, storageLossBlocked: true, trustedSnapshotRecovery: true, ...secretChecks }));
    await context.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
