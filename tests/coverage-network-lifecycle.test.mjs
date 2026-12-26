import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine } from './engine.mjs';

// Geen echte timers/netwerk: expliciete mocks controleren opruimen na ieder foutpad.
for (const outcome of ['success','http','json','network']) {
  test(`fetch lifecycle: timer en abortlistener worden opgeruimd bij ${outcome}`, async () => {
    let timerCallback, added, removed, cleared;
    const marker = new Error(outcome);
    const externalSignal = { aborted: false, addEventListener(type, callback, options) {
      assert.equal(type, 'abort'); assert.equal(options.once, true); added = callback;
    }, removeEventListener(type, callback) { assert.equal(type,'abort'); removed = callback; } };
    const e = loadEngine({
      setTimeout(callback, ms) { timerCallback = callback; assert.equal(ms,123); return 42; },
      clearTimeout(id) { cleared = id; },
      fetch: async (url, options) => {
        assert.equal(url, 'https://example.invalid/data'); assert.equal(options.cache, 'no-store');
        assert.equal(options.signal.aborted, false);
        if (outcome === 'network') throw marker;
        return { ok: outcome !== 'http', status: 503, json: async () => {
          if (outcome === 'json') throw marker;
          return { value: 9 };
        } };
      },
    });
    const request = e.fetchJsonWithTimeout('https://example.invalid/data',123,externalSignal);
    if (outcome === 'success') assert.equal((await request).value,9);
    else if (outcome === 'http') await assert.rejects(request,/HTTP 503/);
    else await assert.rejects(request, error => error === marker);
    assert.equal(typeof timerCallback,'function'); assert.equal(cleared,42); assert.equal(removed,added);
  });
}
test('fetch lifecycle: bewuste abort heeft voorrang op gelijktijdige timeout', async () => {
  let triggerTimeout;
  const external = new AbortController();
  const e = loadEngine({ setTimeout(callback) { triggerTimeout = callback; return 1; }, clearTimeout() {},
    fetch: async (url,{signal}) => new Promise((resolve,reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted','AbortError')), {once:true});
    }),
  });
  const request = e.fetchJsonWithTimeout('https://example.invalid',123,external.signal);
  external.abort(); triggerTimeout();
  await assert.rejects(request, error => error.name === 'AbortError');
});
for (const name of ['fetchAirQuality','fetchMultiModelConsensus','fetchOpenMeteoMinutely15','fetchKmiObservations']) {
  test(`optionele bron ${name}: ongeldige JSON geeft null, geen gefingeerde data`, async () => {
    const e = loadEngine({fetch: async () => ({ok:true,json:async()=>{throw new SyntaxError('Invalid JSON');}})});
    const args = name === 'fetchMultiModelConsensus' ? [50.9,4.4,['icon_eu']] : [50.9,4.4];
    assert.equal(await e[name](...args),null);
  });
}
