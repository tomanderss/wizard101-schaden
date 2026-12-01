// render-icons.mjs — App-Icon aus EINEM SVG-Motiv in alle Größen rendern
// (Playwright-Chromium). Aufruf: node scripts/render-icons.mjs
import { chromium } from '@playwright/test';
import { existsSync, writeFileSync } from 'node:fs';

// Motiv: Treffer-Stern (Schadens-Explosion) mit Prozentzeichen — eigenes
// Design, keine Spielgrafik.
export function motif({ bg = true, scale = 1 } = {}) {
  const pts = [];
  for (let i = 0; i < 24; i++) {
    const r = i % 2 ? 190 : 330, a = (Math.PI * 2 * i) / 24 - Math.PI / 2;
    pts.push(`${(512 + r * Math.cos(a) * scale).toFixed(1)},${(512 + r * Math.sin(a) * scale).toFixed(1)}`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#22305a"/><stop offset="1" stop-color="#0b1020"/></radialGradient>
    <linearGradient id="burst" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd36b"/><stop offset=".55" stop-color="#ff8a3d"/><stop offset="1" stop-color="#e2452b"/></linearGradient>
  </defs>
  ${bg ? '<rect width="1024" height="1024" fill="url(#bg)"/>' : ''}
  <polygon points="${pts.join(' ')}" fill="url(#burst)"/>
  <circle cx="512" cy="512" r="${172 * scale}" fill="#0b1020"/>
  <g fill="none" stroke="#ffe3b0" stroke-width="${30 * scale}" stroke-linecap="round">
    <circle cx="${512 - 58 * scale}" cy="${512 - 58 * scale}" r="${34 * scale}"/>
    <circle cx="${512 + 58 * scale}" cy="${512 + 58 * scale}" r="${34 * scale}"/>
    <line x1="${512 + 78 * scale}" y1="${512 - 92 * scale}" x2="${512 - 78 * scale}" y2="${512 + 92 * scale}"/>
  </g>
</svg>`;
}

async function main() {
  const opts = existsSync('/opt/pw-browsers/chromium') && !process.env.CI ? { executablePath: '/opt/pw-browsers/chromium' } : {};
  const browser = await chromium.launch(opts);
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  const shot = async (svg, size, file) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('width="1024" height="1024"', `width="${size}" height="${size}"`)}</body></html>`);
    await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  };
  for (const s of [192, 512, 1024]) await shot(motif(), s, `icons/icon-${s}.png`);
  await shot(motif({ scale: 0.78 }), 512, 'icons/icon-maskable-512.png');
  writeFileSync('icons/motif.svg', motif({ bg: false }));
  await browser.close();
  console.log('✓ Icons erzeugt');
}
if (import.meta.url === `file://${process.argv[1]}`) main();
