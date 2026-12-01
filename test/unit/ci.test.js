import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Der Tag des Playwright-Containers MUSS zur @playwright/test-Version passen —
// sonst findet Playwright im Image keinen Browser und jeder E2E-Shard scheitert.
const yml = readFileSync(new URL('../../.github/workflows/test.yml', import.meta.url), 'utf8');
test('CI-Container-Image passt zur @playwright/test-Version', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const m = yml.match(/mcr\.microsoft\.com\/playwright:v([\d.]+)-/);
  assert.ok(m, 'Playwright-Container fehlt im Workflow');
  assert.equal(m[1], pkg.devDependencies['@playwright/test'].replace(/^[^\d]*/, ''));
});
test('Shard-Anzahl in Matrix und Aufruf stimmen überein', () => {
  const matrix = yml.match(/shard: \[([^\]]+)\]/)[1].split(',').map((x) => Number(x.trim()));
  const total = Number(yml.match(/--shard=\$\{\{ matrix\.shard \}\}\/(\d+)/)[1]);
  assert.deepEqual(matrix, Array.from({ length: total }, (_, i) => i + 1));
});
