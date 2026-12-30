const { test: base, expect } = require('@playwright/test');
const FAUX = require('./faux-supabase.js');
const P = 'fleches';
const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(p => localStorage.setItem(p + '-install-reporte', String(Date.now())), P);
    await use(page);
  },
});
const servir = (page, faux = FAUX) => page.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: faux }));
const fenetre = page => page.locator('.overlay[data-k=welcome]:not(.part)');
const ouvrir = async page => {
  await page.reload();
  await page.waitForTimeout(2900);
};
const jouer = (page, n) =>
  page.evaluate(n => {
    DB.players = [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Bob' }];
    DB.matches = Array.from({ length: n }, (_, i) => ({ id: 'm' + i, date: Date.now() - i * 6e4, mode: 'x01', opts: { start: 501, legs: 1, sets: 1, dOut: true }, players: DB.players.map(p => ({ id: p.id, name: p.name })), darts: [{ n: 20, m: 3 }], winners: ['a'] }));
    save();
  }, n);

test('sans partie enregistrée : une simple invitation', async ({ page }) => {
  await servir(page);
  await page.goto('/');
  await expect(fenetre(page)).toContainText('Garde tes parties sur tous tes appareils');
  await expect(fenetre(page)).not.toContainText('perdre');
});
test('avec des parties : le rappel dit le risque, et revient de moins en moins souvent', async ({ page }) => {
  test.setTimeout(90000);
  await servir(page);
  await page.goto('/');
  await jouer(page, 4);
  await ouvrir(page);
  await expect(fenetre(page)).toContainText('tu risques de perdre tes 4 parties');
  for (const [avant, apres] of [[6, 8], [13, 15], [29, 31]]) {
    await fenetre(page).locator('[data-w=later]').click();
    const ilYA = j => page.evaluate(([p, j]) => localStorage.setItem(p + '-welcome-reporte', String(Date.now() - j * 864e5)), [P, j]);
    await ilYA(avant);
    await ouvrir(page);
    await expect(fenetre(page)).toHaveCount(0);
    await ilYA(apres);
    await ouvrir(page);
    await expect(fenetre(page)).toBeVisible();
  }
});
test('jamais quand un compte est relié, même s’il ne répond pas', async ({ page }) => {
  await servir(page, FAUX.replace("getSession: async () => ({ data: { session: lire().session || null } })", "getSession: async () => ({ data: { session: null }, error: { message: 'reseau' } })"));
  await page.goto('/');
  await jouer(page, 4);
  await ouvrir(page);
  await expect(fenetre(page)).toHaveCount(0);
});
