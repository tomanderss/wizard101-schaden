// versions.js — Versionsvergleich und „Was ist neu“ (rein, unit-getestet).

export function cmpVersion(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Changelog-Einträge NACH der zuletzt gesehenen Version. Neuinstallation
 *  (seen leer) zeigt nichts — wer die App neu hat, braucht keine Notizen. */
export function newEntries(changelog, seen) {
  if (!seen) return [];
  return (changelog || []).filter((e) => cmpVersion(e.version, seen) > 0);
}
