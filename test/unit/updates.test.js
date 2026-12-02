import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { waitInstalled, checkRegistration, watchRegistration } from '../../js/updates.js';

class FakeWorker extends EventTarget {
  constructor(state = 'installing') { super(); this.state = state; }
  go(s) { this.state = s; this.dispatchEvent(new Event('statechange')); }
}
class FakeReg extends EventTarget {
  constructor() { super(); this.installing = null; this.waiting = null; }
}

describe('Update-Prüfung', () => {
  test('wartet das Ende der Installation ab (früher: fälschlich „aktuell“)', async () => {
    const reg = new FakeReg();
    reg.update = async () => {
      const w = new FakeWorker();
      reg.installing = w;
      setTimeout(() => { reg.installing = null; reg.waiting = w; w.go('installed'); }, 30);
    };
    assert.equal(await checkRegistration(reg, 2000), 'ready');
  });
  test('ohne neue Version: aktuell', async () => {
    const reg = new FakeReg(); reg.update = async () => {};
    assert.equal(await checkRegistration(reg, 50), 'current');
  });
  test('verworfene Installation zählt nicht als Update', async () => {
    const reg = new FakeReg();
    reg.update = async () => { const w = new FakeWorker(); reg.installing = w; setTimeout(() => { reg.installing = null; w.go('redundant'); }, 10); };
    assert.equal(await checkRegistration(reg, 2000), 'current');
  });
  test('Zeitlimit hängt nie', async () => {
    const t0 = Date.now();
    await waitInstalled(new FakeWorker(), 40);
    assert.ok(Date.now() - t0 < 1000);
    await waitInstalled(null);
  });
});

describe('Hintergrund-Update', () => {
  test('meldet eine fertig geladene Version nur bei vorhandener Steuerung', () => {
    const reg = new FakeReg(); let hits = 0;
    watchRegistration(reg, () => true, () => hits++);
    const w = new FakeWorker(); reg.installing = w;
    reg.dispatchEvent(new Event('updatefound'));
    w.go('installed');
    assert.equal(hits, 1);
    const reg2 = new FakeReg(); let hits2 = 0;
    watchRegistration(reg2, () => false, () => hits2++);
    const w2 = new FakeWorker(); reg2.installing = w2;
    reg2.dispatchEvent(new Event('updatefound'));
    w2.go('installed');
    assert.equal(hits2, 0, 'erster Start: nichts zu aktualisieren');
  });
  test('bereits wartende Version wird beim Start gemeldet', () => {
    const reg = new FakeReg(); reg.waiting = new FakeWorker('installed'); let hits = 0;
    watchRegistration(reg, () => true, () => hits++);
    assert.equal(hits, 1);
  });
});

test('stille Prüfung: wartende Version sofort, sonst gedrosselt', async () => {
  const { silentCheck } = await import('../../js/updates.js');
  assert.equal(await silentCheck(null), 'skip');
  assert.equal(await silentCheck({ waiting: {} }), 'ready');
  let calls = 0;
  const reg = { waiting: null, installing: null, update: async () => { calls++; } };
  assert.equal(await silentCheck(reg, { last: 1000, now: 2000 }), 'skip');
  assert.equal(calls, 0);
  assert.equal(await silentCheck(reg, { last: 1000, now: 1000 + 60 * 1000 }), 'current');
  calls = 0;
  assert.equal(calls, 0);
  assert.equal(await silentCheck(reg, { last: 0 }), 'current');
  assert.equal(calls, 1);
  const bad = { waiting: null, update: async () => { throw new Error('offline'); } };
  assert.equal(await silentCheck(bad), 'error');
});
