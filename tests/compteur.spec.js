const fs = require('fs'),
  path = require('path');
const { test, expect, connecter } = require('./outils.js');

// Le compteur ne marche qu'à l'adresse publique : on la sert depuis les fichiers du dépôt
const SITE = 'https://flechettes.tiroirdeshabitudes.com';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/json' };
async function ouvrir(page, statut = 200) {
  const etat = { envois: [], statut };
  await page.route(SITE + '/**', r => {
    const u = new URL(r.request().url()).pathname, f = path.join(__dirname, '..', u === '/' ? 'index.html' : u);
    if (u === '/vendor/supabase.js') return r.fallback();
    return fs.existsSync(f) ? r.fulfill({ contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }) : r.fulfill({ status: 404 });
  });
  await page.route('**/rpc/compter_partie', r => {
    if (r.request().method() === 'POST') etat.envois.push({ corps: r.request().postDataJSON(), entetes: r.request().headers() });
    return r.fulfill({ status: etat.statut, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' });
  });
  await page.goto(SITE + '/');
  return etat;
}
const finir = (page, plus = {}) =>
  page.evaluate(plus => {
    DB.players = ['Ana', 'Bob'].map((name, i) => ({ id: 'j' + i, name, color: COLORS[i], upd: 1 }));
    DB.current = { id: 'x' + Math.random(), mode: 'x01', opts: { ...DEF_OPTS.x01, start: 301, dOut: false }, players: DB.players.map(q => ({ ...q })), teams: null,
      darts: [{ v: 180, k: 3 }, { n: 1, m: 1 }, { n: 1, m: 1 }, { n: 1, m: 1 }, { v: 121, k: 3 }], started: 1, ...plus };
    recordMatch();
  }, plus);
const file = page => page.evaluate(() => DB.aCompter.length);

test('une partie finie envoie le jeu et le nombre de fléchettes, rien d’autre', async ({ page }) => {
  await connecter(page);
  const e = await ouvrir(page);
  await expect.poll(() => page.evaluate(() => !!sbUser)).toBe(true);
  await finir(page);
  await expect.poll(() => e.envois.length).toBe(1);
  expect(e.envois[0].corps).toEqual({ p_jeu: '301', p_flechettes: 9 });
  expect(e.envois[0].entetes.authorization).toBeUndefined();
  await expect.poll(() => file(page)).toBe(0);
});
test('les fléchettes du robot ne comptent pas', async ({ page }) => {
  const e = await ouvrir(page);
  await finir(page, { players: [{ id: 'j0', name: 'Ana', color: '#112233' }, { id: 'r', name: 'Robot', color: '#112233', bot: 1 }] });
  await expect.poll(() => e.envois.length).toBe(1);
  expect(e.envois[0].corps.p_flechettes).toBe(6);
});
test('sans réseau, la partie est comptée au retour de la connexion', async ({ page }) => {
  const e = await ouvrir(page, 503);
  await finir(page);
  await expect.poll(() => e.envois.length).toBe(1);
  expect(await file(page)).toBe(1);
  e.statut = 200;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(() => file(page)).toBe(0);
  expect(e.envois).toHaveLength(2);
});
test('à distance, seul le téléphone qui a créé la partie la compte', async ({ page }) => {
  await ouvrir(page, 503);
  const net = { code: 'ABCDEF', moi: ['j0'], rev: 1, suite: null };
  await finir(page, { net: { ...net, hote: false } });
  expect(await file(page)).toBe(0);
  await finir(page, { net: { ...net, hote: true } });
  expect(await file(page)).toBe(1);
});
test('réglage coupé : rien ne part, et ce qui attendait est oublié', async ({ page }) => {
  const e = await ouvrir(page, 503);
  await finir(page);
  await expect.poll(() => e.envois.length).toBe(1);
  await page.click('[data-act=tab][data-k=reglages]');
  await page.click('[data-act=r-donnees]');
  const b = page.locator('[data-act=set-tog][data-k=compter]');
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed', 'false');
  expect(await file(page)).toBe(0);
  await finir(page);
  expect(await file(page)).toBe(0);
});
test('une copie de l’appli à une autre adresse ne compte rien', async ({ page }) => {
  await page.goto('/');
  await finir(page);
  expect(await file(page)).toBe(0);
});
