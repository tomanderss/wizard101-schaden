// updates.js — Update-Prüfung des Service Workers (ohne DOM, unit-getestet mit
// nachgebauten Worker-Objekten).
//
// Ablauf: reg.update() holt sw.js neu; ist es geändert, beginnt die
// INSTALLATION erst danach (reg.installing). Erst wenn sie fertig ist, steht der
// neue Worker in reg.waiting. Früher wurde direkt nach update() nachgesehen —
// mitten in der Installation stand dort noch nichts, und die App meldete
// fälschlich „aktuell“. Deshalb wird hier auf das Ende der Installation gewartet.

const DONE = ['installed', 'activated', 'redundant'];

/** Wartet, bis ein installierender Worker fertig (oder verworfen) ist. */
export function waitInstalled(worker, ms = 20000) {
  return new Promise((resolve) => {
    if (!worker || DONE.includes(worker.state)) { resolve(); return; }
    const t = setTimeout(resolve, ms);
    worker.addEventListener('statechange', () => {
      if (DONE.includes(worker.state)) { clearTimeout(t); resolve(); }
    });
  });
}

/** Manuelle Prüfung: 'ready' (neue Version wartet) oder 'current'. */
export async function checkRegistration(reg, ms) {
  await reg.update();
  await waitInstalled(reg.installing, ms);
  return reg.waiting ? 'ready' : 'current';
}

/**
 * Meldet eine im Hintergrund fertig geladene Version (onReady). Nur wenn die
 * Seite schon von einem Worker gesteuert wird — beim allerersten Start gibt es
 * nichts zu aktualisieren.
 */
export function watchRegistration(reg, hasController, onReady) {
  if (reg.waiting && hasController()) onReady();
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && hasController()) onReady(); });
  });
}

/**
 * Stille Prüfung im Hintergrund (beim Start, beim Zurückkehren in die App und
 * regelmäßig): 'ready' | 'current' | 'error'. Gedrosselt über `last`/`minGapMs`
 * (→ 'skip'), damit ein häufiges Hin- und Herwechseln nicht ständig prüft.
 */
export async function silentCheck(reg, { last = 0, now = Date.now(), minGapMs = 5 * 60 * 1000, ms } = {}) {
  if (!reg) return 'skip';
  if (reg.waiting) return 'ready';
  if (last && now - last < minGapMs) return 'skip';
  try { return await checkRegistration(reg, ms); } catch { return 'error'; }
}
