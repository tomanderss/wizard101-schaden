// numpad.js — eigener Ziffernblock (rein, unit-getestet).
// iPadOS hat keine reine Zahlentastatur (inputmode=numeric zeigt dort die volle
// Tastatur mit Zahlenreihe). Ist der Ziffernblock aktiv, bekommen die
// Zahlenfelder inputmode="none" (keine Systemtastatur) und die App zeigt
// unten einen eigenen Block.

export const PAD_MODES = ['auto', 'on', 'off'];
export const MAX_LEN = 7;

/** iPad erkennen — iPadOS meldet sich seit 13 als „Macintosh“ mit Touch. */
export function isIPad(nav) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
}

/** Soll der eigene Block erscheinen? 'auto' = nur auf dem iPad. */
export function padWanted(mode, nav) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return isIPad(nav);
}

/**
 * Taste anwenden. key: '0'–'9', ',' (nur bei Kommazahlen), 'back', 'clear'.
 * fresh = erster Tastendruck nach dem Antippen des Feldes → ersetzt den Inhalt.
 */
export function applyKey(value, key, { decimal = false, fresh = false } = {}) {
  let v = fresh && key !== 'back' ? '' : String(value ?? '');
  if (key === 'clear') return '';
  if (key === 'back') return v.slice(0, -1);
  if (key === ',') {
    if (!decimal || v.includes(',') || v.includes('.')) return v;
    return (v || '0') + ',';
  }
  if (!/^[0-9]$/.test(key)) return v;
  if (v.replace(/[^0-9]/g, '').length >= MAX_LEN) return v;
  if (v === '0') v = '';
  return v + key;
}
