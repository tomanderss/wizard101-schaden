// storage.js — alles, was lokal gespeichert wird (localStorage, Präfix w1s_).
// Die reinen Teile (Profile, Sicherung) sind unit-getestet; `load`/`save`
// greifen nur über `store()` auf localStorage zu, damit Node-Tests einen
// Ersatz einsetzen können.
import { SCHOOLS, DEFAULT_CURVE } from './damage.js';

export const PREFIX = 'w1s_';
export const KEYS = {
  PROFILES: 'profiles',        // [{id, name, school, stats:{<schule>:{damage,flat,pierce}}, critMult}]
  ACTIVE: 'active_profile',    // id
  SETTINGS: 'settings',        // {curve, ...}
  COMBAT: 'combat',            // aktuelle Auswahl im Kampf (Komfort)
  IMPORTED: 'imported_cards',  // {meta, cards} aus dem In-App-Import
  CUSTOM: 'custom_cards',      // eigene Karten/Modifikatoren
  SEEN_VERSION: 'seen_version',// gerätelokal: „Was ist neu“
};

let backend = null;
export function useStore(s) { backend = s; }
function store() { return backend || globalThis.localStorage; }

export function load(key, fallback = null) {
  try { const raw = store().getItem(PREFIX + key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
}
export function save(key, value) {
  try { store().setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
}
export function remove(key) { try { store().removeItem(PREFIX + key); } catch {} }

// ── Profile ─────────────────────────────────────────────────────────────────
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

export function emptyStats() {
  return Object.fromEntries(SCHOOLS.map((s) => [s, { damage: 0, flat: 0, pierce: 0 }]));
}

export function newProfile(name = 'Mein Zauberer', school = 'fire', id = 'p' + Date.now().toString(36)) {
  return { id, name, school, stats: emptyStats(), critMult: DEFAULT_CURVE.critMult };
}

/** Unvollständige/fremde Profile reparieren (Import, alte Stände). */
export function sanitizeProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const base = newProfile(String(p.name || 'Zauberer').slice(0, 40), SCHOOLS.includes(p.school) ? p.school : 'fire', String(p.id || 'p' + Math.random().toString(36).slice(2, 8)));
  for (const s of SCHOOLS) {
    const st = (p.stats && p.stats[s]) || {};
    base.stats[s] = { damage: num(st.damage), flat: num(st.flat), pierce: num(st.pierce) };
  }
  base.critMult = num(p.critMult, DEFAULT_CURVE.critMult) || DEFAULT_CURVE.critMult;
  return base;
}

export function loadProfiles() {
  const list = (load(KEYS.PROFILES, []) || []).map(sanitizeProfile).filter(Boolean);
  if (!list.length) list.push(newProfile());
  return list;
}

// ── Einstellungen ───────────────────────────────────────────────────────────
export function defaultSettings() {
  return { curve: JSON.parse(JSON.stringify(DEFAULT_CURVE)), showSteps: false };
}
export function loadSettings() {
  const s = load(KEYS.SETTINGS, {}) || {};
  const d = defaultSettings();
  const c = s.curve || {};
  return {
    ...d, ...s,
    curve: {
      dmg: { ...d.curve.dmg, ...(c.dmg || {}) },
      res: { ...d.curve.res, ...(c.res || {}) },
      critMult: num(c.critMult, d.curve.critMult),
    },
  };
}

// ── Sicherung (Export/Import als Datei) ─────────────────────────────────────
export const BACKUP_KIND = 'w101-schaden-backup';

export function collectBackup() {
  return {
    kind: BACKUP_KIND, v: 1, exportedAt: new Date().toISOString(),
    profiles: load(KEYS.PROFILES, []), active: load(KEYS.ACTIVE, null),
    settings: load(KEYS.SETTINGS, {}), custom: load(KEYS.CUSTOM, []),
    imported: load(KEYS.IMPORTED, null),
  };
}

/** Sicherung prüfen und einspielen. Wirft bei fremden Dateien. */
export function applyBackup(data) {
  if (!data || data.kind !== BACKUP_KIND) throw new Error('keine Sicherung dieser App');
  const profiles = (data.profiles || []).map(sanitizeProfile).filter(Boolean);
  if (!profiles.length) throw new Error('Sicherung enthält kein Profil');
  save(KEYS.PROFILES, profiles);
  save(KEYS.ACTIVE, profiles.some((p) => p.id === data.active) ? data.active : profiles[0].id);
  if (data.settings && typeof data.settings === 'object') save(KEYS.SETTINGS, data.settings);
  if (Array.isArray(data.custom)) save(KEYS.CUSTOM, data.custom);
  if (data.imported && Array.isArray(data.imported.cards)) save(KEYS.IMPORTED, data.imported);
  return { profiles: profiles.length };
}

/** Datei teilen (iOS „In Dateien sichern“) oder herunterladen. */
export async function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  if (navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

export function readFileAsJson(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { try { resolve(JSON.parse(r.result)); } catch (e) { reject(new Error('keine gültige JSON-Datei')); } };
    r.onerror = () => reject(new Error('Datei nicht lesbar'));
    r.readAsText(file);
  });
}
