const fs = require('fs'),
  path = require('path');
const { test, expect } = require('@playwright/test');
const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('tous les fichiers gardés hors connexion existent', () => {
  const liste = lire('sw.js').match(/const SHELL = \[([\s\S]*?)\]/)[1];
  for (const [, f] of liste.matchAll(/'\.\/([^']+)'/g)) expect(fs.existsSync(path.join(__dirname, '..', f)), f).toBe(true);
});
test("l'appli ne charge rien depuis un service extérieur", () => {
  expect(lire('index.html')).not.toMatch(/googleapis|gstatic|jsdelivr/);
});
test('hors connexion, l’appli s’ouvre avec ses polices', async ({ browser, baseURL }) => {
  const c = await browser.newContext({ baseURL, serviceWorkers: 'allow' }),
    p = await c.newPage();
  await p.goto('/');
  await p.evaluate(() => navigator.serviceWorker.ready.then(r => r.active.state === 'activated' || new Promise(o => (r.active.onstatechange = o))));
  await c.setOffline(true);
  await p.reload();
  await expect(p.locator('.tabs')).toBeVisible();
  expect(await p.evaluate(async () => (await document.fonts.load('900 20px ' + getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0])).length)).toBeGreaterThan(0);
  await c.close();
});
