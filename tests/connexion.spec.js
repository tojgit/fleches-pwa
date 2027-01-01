const { test, expect } = require('./outils.js');

const demander = async (page, mail) => {
  await page.goto('/');
  await page.evaluate(() => { UI.tab = 'reglages'; UI.screen = 'r-compte'; render(); });
  await page.fill('#acc-mail', mail);
  await page.click('[data-act=acc-login]');
};
const envois = page => page.evaluate(() => JSON.parse(localStorage.getItem('faux-sb') || '{}').envois || 0);

test('le compte de démonstration se connecte par mot de passe, sans e-mail', async ({ page }) => {
  await demander(page, 'Examen@tiroirdeshabitudes.com');
  await page.fill('#x-mdp', 'faux');
  await page.click('#x-go');
  await expect(page.locator('#x-note')).toHaveText('Ce mot de passe n’est pas le bon.');
  await page.fill('#x-mdp', 'essai-demo');
  await page.click('#x-go');
  await expect(page.locator('[data-act=acc-out]')).toBeVisible();
  expect(await envois(page)).toBe(0);
});
test('les autres adresses reçoivent toujours un code', async ({ page }) => {
  await demander(page, 'moi@exemple.fr');
  await expect(page.locator('#x-mdp')).toHaveCount(0);
  await page.fill('#c-code', '123456');
  await page.click('#c-go');
  await expect(page.locator('[data-act=acc-out]')).toBeVisible();
  expect(await envois(page)).toBe(1);
});
