const { test, expect, connecter } = require('./outils.js');

const partie = (page, mode, n) =>
  page.evaluate(
    ([mode, n]) => {
      const noms = ['Ana', 'Bob', 'Cléo', 'Dan', 'Eva', 'Félix', 'Gus', 'Hugo'];
      DB.players = noms.map((name, i) => ({ id: 'j' + i, name, color: COLORS[i], upd: 1 }));
      const opts = JSON.parse(JSON.stringify(DEF_OPTS[mode]));
      if (mode === 'killer') opts.numbers = [7, 12, 3, 18, 1, 2, 4, 5].slice(0, n);
      DB.current = { id: 'x', mode, opts, players: DB.players.slice(0, n).map(q => ({ ...q })), teams: null, darts: [], started: 1 };
      UI.screen = 'game'; save(); render();
    },
    [mode, n],
  );

test.beforeEach(({ page }) => page.goto('/'));

for (const [w, h] of [[375, 667], [360, 600], [390, 844]])
  test(`les scores tiennent sans défiler en ${w} × ${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const [mode, n] of [['x01', 2], ['x01', 4], ['x01', 6], ['cricket', 2], ['cricket', 4], ['killer', 4], ['baseball', 4], ['shanghai', 4]]) {
      await partie(page, mode, n);
      const [zone, contenu] = await page.locator('.gboard').evaluate(b => [b.clientHeight, b.scrollHeight]);
      expect.soft(contenu, `${mode} à ${n}`).toBeLessThanOrEqual(zone);
    }
  });

test('une partie de 501 se compte et s’annule', async ({ page }) => {
  await partie(page, 'x01', 2);
  await page.click('[data-act=mult][data-m="3"]');
  await page.click('.key.num[data-n="20"]');
  await expect(page.locator('.tile.cur .big')).toHaveText('441');
  await page.click('[data-act=undo]');
  await expect(page.locator('.tile.cur .big')).toHaveText('501');
});

test('le classement ne se chevauche pas sur un écran étroit', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await partie(page, 'countup', 2);
  await page.evaluate(() => {
    const g = DB.current;
    DB.matches = Array.from({ length: 32 }, (_, i) => ({ ...g, id: 'm' + i, date: i, winners: ['j0'] }));
    DB.players[0].name = 'Maximilien-Alexandre'; DB.current = null; UI.screen = null; UI.tab = 'joueurs'; render();
  });
  const l = page.locator('.ranking li').first(), nom = await l.locator('.pname').boundingBox(), chiffres = await l.locator('.pmeta').boundingBox();
  expect(chiffres.y).toBeGreaterThanOrEqual(nom.y + nom.height - 1);
  expect(nom.x + nom.width).toBeLessThanOrEqual(320);
});

test('le thème choisi est gardé', async ({ page }) => {
  await page.click('[data-act=tab][data-k=reglages]');
  await page.click('[data-act=theme][data-k=dark]');
  const fond = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await fond()).toBe('rgb(14, 19, 17)');
  await page.reload();
  expect(await fond()).toBe('rgb(14, 19, 17)');
  await page.click('[data-act=tab][data-k=reglages]');
  await page.click('[data-act=theme][data-k=auto]');
  expect(await fond()).toBe('rgb(248, 246, 240)');
});

test('une sauvegarde se télécharge puis se restaure', async ({ page }) => {
  await partie(page, 'x01', 2);
  await page.evaluate(() => { DB.matches = [{ ...DB.current, id: 'm1', date: 1, darts: [{ n: 20, m: 3 }], winners: ['j0'] }]; DB.current = null; UI.screen = null; UI.tab = 'reglages'; save(); render(); });
  const [t] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=sauver]')]);
  const chemin = await t.path();
  await page.evaluate(() => { DB.players = []; DB.matches = []; save(); render(); });
  const [c] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act=restaurer]')]);
  await c.setFiles(chemin);
  await expect.poll(() => page.evaluate(() => [DB.players.length, DB.matches.length, DB.matches[0] && DB.matches[0].darts])).toEqual([8, 1, [{ n: 20, m: 3 }]]);
});

test('la touche retour remonte écran par écran', async ({ page }) => {
  await page.click('[data-act=mode][data-k=x01]');
  await page.waitForTimeout(150);
  await page.goBack();
  await expect(page.locator('.titre2')).toBeVisible();
  await partie(page, 'x01', 2);
  await page.waitForTimeout(150);
  await page.goBack();
  await expect(page.locator('.resume')).toBeVisible();
  expect(await page.evaluate(() => !!DB.current)).toBe(true);
});

test('supprimer son compte prévient pour les autres applis et garde les parties locales', async ({ page }) => {
  await connecter(page);
  await page.evaluate(() => localStorage.setItem('fleches.v1', JSON.stringify({ players: [{ id: 'j0', name: 'Ana', color: '#d9453a', upd: 1, moi: true }] })));
  await page.reload();
  await page.click('[data-act=tab][data-k=reglages]');
  await page.click('[data-act=acc-suppr]');
  await expect(page.locator('.sheet')).toContainText('Séances poids du corps et Score de jeux');
  await page.click('[data-s=oui]');
  await expect(page.locator('#acc-mail')).toBeVisible();
  expect(await page.evaluate(() => [JSON.parse(localStorage.getItem('faux-sb')).supprime, DB.players.length])).toEqual([true, 1]);
});
