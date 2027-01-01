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

// Deux versions servies à la suite, comme sur un téléphone où le site a déjà été ouvert
async function deuxVersions(browser, suite) {
  const http = require('http'),
    racine = path.join(__dirname, '..'),
    v = { page: 1, sw: 1 },
    types = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/json' };
  const serveur = http.createServer((q, r) => {
    const f = q.url.split('?')[0].replace(/^\/$/, '/index.html'),
      chemin = path.join(racine, f);
    if (!fs.existsSync(chemin)) return r.writeHead(404).end();
    let corps = fs.readFileSync(chemin);
    if (f === '/index.html') corps = String(corps).replace(/const APP_VERSION='[^']+'/, `const APP_VERSION='essai-${v.page}'`);
    if (f === '/sw.js') corps = String(corps).replace(/CACHE = 'fleches-v\d+'/, `CACHE = 'fleches-v${98 + v.sw}'`);
    r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(corps);
  });
  await new Promise(o => serveur.listen(0, '127.0.0.1', o));
  const c = await browser.newContext({ serviceWorkers: 'allow' }),
    p = await c.newPage();
  try {
    await p.goto(`http://127.0.0.1:${serveur.address().port}/`);
    await p.waitForFunction(() => navigator.serviceWorker.controller);
    await expect(p.locator('#upd')).toHaveCount(0);
    await suite(p, v);
  } finally {
    await c.close();
    serveur.closeAllConnections();
    serveur.close();
  }
}
const caches_ = p => p.evaluate(() => caches.keys());

test('ouverte déjà à jour, l’appli ne propose pas de mise à jour et ne se recharge pas', async ({ browser }) => {
  await deuxVersions(browser, async (p, v) => {
    v.page = v.sw = 2;
    await p.reload();
    await p.evaluate(() => (window.temoin = 1));
    await expect.poll(() => caches_(p)).toEqual(['fleches-v100']); // l'ancienne version est bien partie
    await p.waitForTimeout(300);
    await expect(p.locator('#upd')).toHaveCount(0);
    expect(await p.evaluate(() => window.temoin)).toBe(1);
  });
});
test('restée ouverte sur une ancienne version, l’appli propose la mise à jour puis se recharge', async ({ browser }) => {
  await deuxVersions(browser, async (p, v) => {
    v.page = v.sw = 2;
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
    await p.locator('#upd button').click();
    await expect.poll(() => p.evaluate(() => APP_VERSION).catch(() => '')).toBe('essai-2');
    await expect(p.locator('#upd')).toHaveCount(0);
    await expect.poll(() => caches_(p)).toEqual(['fleches-v100']);
  });
});
