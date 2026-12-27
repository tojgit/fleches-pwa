const { test, expect } = require('./outils.js');

const NOMS = ['Ana', 'Bob', 'Cléo'];
const T = (n, m = 3) => ({ n, m });
// Installe des joueurs et des parties terminées ; chaque partie : {mode, opts, joueurs, darts, jours}
const installer = (page, parties = []) =>
  page.evaluate(
    ([noms, parties]) => {
      DB.players = noms.map((name, i) => ({ id: 'j' + i, name, color: COLORS[i], upd: 1 }));
      DB.current = null; DB.pauses = []; CACHE.clear();
      DB.matches = parties.map((x, k) => {
        const g = { id: 'm' + k, date: Date.now() - (x.jours || 0) * 864e5 - k * 1000, mode: x.mode, opts: { ...DEF_OPTS[x.mode], ...x.opts }, teams: null, darts: x.darts,
          players: x.joueurs.map(j => (j < 0 ? joueurRobot(-j) : { ...DB.players[j] })) };
        const S = compute(g);
        return { ...g, winners: x.gagnants ? x.gagnants.map(i => g.players[i].id) : winnerIds(g, S) };
      });
      UI.screen = null; UI.tab = 'jouer'; save(); render();
    },
    [NOMS, parties],
  );
// 301 gagné par le premier en 6 fléchettes : 180 puis 121
const COURT = { mode: 'x01', opts: { start: 301, dOut: true }, darts: [T(20), T(20), T(20), T(1, 1), T(1, 1), T(1, 1), T(20), T(11), T(14, 2)] };

test.beforeEach(({ page }) => page.goto('/'));

test('fiche : statistiques par jeu et objectifs comptés', async ({ page }) => {
  await installer(page, [
    { ...COURT, joueurs: [0, 1] },
    { ...COURT, joueurs: [0, 1] },
    { mode: 'cricket', joueurs: [0, 1], gagnants: [1], darts: [T(20), T(19), T(18), T(20), T(0, 1), T(0, 1)] },
  ]);
  const j = await page.evaluate(() => { const a = parJeu('j0'); return { ...a['x01-301'], cr: a.cricket }; });
  expect(j).toMatchObject({ games: 2, duels: 2, wins: 2, best: 180, finish: 121, manche: 6, n9: 12, p9: 602 });
  expect(j.volees).toEqual([2, 0, 2, 0, 0, 0, 0]);
  expect(j.cr).toMatchObject({ games: 1, wins: 0, best: 9, tri: 3, fl: 3 });
  expect(await page.evaluate(() => objectifsDe('j0'))).toMatchObject({ v180: 2, v100: 4, f2: 2, f120: 2, propre: 2, l6: 2, c9: 1, m80: 2 });
  expect(await page.evaluate(() => objectifsDe('j0').f140)).toBeUndefined();
  await page.evaluate(() => { UI.tab = 'joueurs'; render(); });
  await page.click('#plist [data-id=j0]');
  await page.click('[data-act=fiche][data-k=jeux]');
  await expect(page.locator('.main')).toContainText('301');
  await page.click('[data-act=fiche][data-k=objectifs]');
  await expect(page.locator('.objs li', { hasText: 'Volée à 180' })).toContainText('Réussi 2 fois');
});

test('historique : jeu, joueur et période se combinent', async ({ page }) => {
  await installer(page, [{ ...COURT, joueurs: [0, 1] }, { ...COURT, joueurs: [1, 2], jours: 10 }, { mode: 'countup', opts: { rounds: 1 }, joueurs: [0], darts: [T(20), T(20), T(20)], jours: 40 }]);
  await page.click('[data-act=tab][data-k=historique]');
  const n = () => page.locator('[data-act=match]').count();
  expect(await n()).toBe(3);
  await page.selectOption('[data-hist=jeu]', 'x01-301');
  expect(await n()).toBe(2);
  await page.selectOption('[data-hist=qui]', 'j0');
  expect(await n()).toBe(1);
  await page.click('[data-act=hist-tout]');
  await page.selectOption('[data-hist=quand]', '30');
  expect(await n()).toBe(2);
});

test('classement : trois tris, un jeu à la fois, sans les parties seul ou contre un robot', async ({ page }) => {
  const court = (a, b, g) => ({ ...COURT, joueurs: [a, b], gagnants: [g] });
  await installer(page, [court(0, 1, 0), court(0, 1, 1), court(0, 1, 0), court(0, 1, 0), court(2, 1, 0),
    { ...COURT, joueurs: [1, -1] }, { mode: 'countup', opts: { rounds: 1 }, joueurs: [1], darts: [T(20), T(20), T(20)] },
    { mode: 'cricket', joueurs: [1, 0], gagnants: [0], darts: [T(20)] }]);
  await page.click('[data-act=tab][data-k=joueurs]');
  const rangs = () => page.locator('.ranking li').evaluateAll(l => l.map(x => x.querySelector('.pname').textContent + ' ' + x.querySelector('.rang-v').textContent));
  expect(await rangs()).toEqual(['Ana 3', 'Bob 2', 'Cléo 1']);
  await page.click('[data-act=clas][data-k=taux]');
  // Cléo a gagné sa seule partie : elle passe après ceux qui en ont au moins trois
  expect(await rangs()).toEqual(['Ana 60 %', 'Bob 33 %', 'Cléo 100 %']);
  await page.click('[data-act=clas][data-k=games]');
  expect(await rangs()).toEqual(['Bob 6', 'Ana 5', 'Cléo 1']);
  await page.selectOption('#clas-jeu', 'cricket');
  expect(await rangs()).toEqual(['Bob 1', 'Ana 1']);
});

test('robot : il lance seul, Annuler revient au joueur, et il ne gagne ni trophée ni record', async ({ page }) => {
  await installer(page);
  await page.click('[data-act=mode][data-k=x01]');
  await page.click('[data-act=pick][data-id=j0]');
  await page.click('[data-act=robot][data-n="3"]');
  await expect(page.locator('.main')).toContainText('Robot Habitué');
  await page.click('[data-act=start]');
  await page.click('[data-act=key][data-n="20"]');
  await page.click('[data-act=key][data-n="20"]');
  await page.click('[data-act=key][data-n="20"]');
  await expect(page.locator('.pad.repos')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => DB.current.darts.length), { timeout: 6000 }).toBeGreaterThan(3);
  await page.click('[data-act=undo]');
  expect(await page.evaluate(() => DB.current.darts.length)).toBe(2);
  await page.click('[data-act=key][data-n="20"]');
  await expect(page.locator('.tile.cur .nm')).toContainText('Ana', { timeout: 6000 });
  expect(await page.evaluate(() => DB.current.darts.length)).toBe(6);
  await expect(page.locator('.pad.repos')).toHaveCount(0);

  // Le robot marque 180 et gagne : rien n'est à son nom
  await installer(page, [{ mode: 'countup', opts: { rounds: 1 }, joueurs: [0, -2], darts: [T(1, 1), T(1, 1), T(1, 1), T(20), T(20), T(20)] }]);
  const r = await page.evaluate(() => [bilanTrophees().dates.t180, ardoise().volee, bilanTrophees().C.fleches, DB.players.length, objectifsDe('j0').r2]);
  expect(r).toEqual([undefined, expect.objectContaining({ nom: 'Ana', v: 3 }), 3, 3, undefined]);
  await installer(page, [{ mode: 'countup', opts: { rounds: 1 }, joueurs: [0, -2], darts: [T(20), T(20), T(20), T(1, 1), T(1, 1), T(1, 1)] }]);
  expect(await page.evaluate(() => objectifsDe('j0').r2)).toBe(1);
});

test('robot : chaque jeu va jusqu’au bout, et un niveau plus haut marque plus', async ({ page }) => {
  await installer(page);
  const bilan = await page.evaluate(() => {
    const jouer = (mode, a, b, opts = {}) => {
      const g = { id: 'r', mode, opts: { ...DEF_OPTS[mode], ...opts }, players: [joueurRobot(a), { ...joueurRobot(b), id: 'x' }], teams: null, darts: [] };
      if (mode === 'killer') g.opts.numbers = [7, 12];
      let S = compute(g), k = 0;
      while (!S.over && k++ < 900) { g.darts.push(tirRobot(viseeRobot(g, S), ROBOTS[g.players[S.thrower].bot].e)); S = compute(g); }
      return S;
    };
    const finis = [];
    for (const [m, o] of [['x01', {}], ['x01', { dOut: false, start: 301 }], ['x01', { dIn: true }], ['cricket', {}], ['cricket', { cut: true }], ['killer', {}], ['killer', { zone: true }], ['shanghai', {}], ['baseball', {}], ['atc', {}], ['atc', { multi: true }], ['countup', {}]])
      finis.push(jouer(m, 4, 4, o).over);
    let faible = 0, fort = 0;
    for (let i = 0; i < 8; i++) { const S = jouer('countup', 1, 5); faible += S.sd[0].score; fort += S.sd[1].score; }
    return [finis.every(Boolean), fort > faible * 2];
  });
  expect(bilan).toEqual([true, true]);
});

test('par secteur : le double visé se compte, le pourcentage se garde', async ({ page }) => {
  await installer(page);
  await page.click('[data-act=mode][data-k=secteur]');
  await page.click('[data-act=pick][data-id=j0]');
  await page.click('[data-act=opt][data-k=anneau][data-v="2"]');
  await page.click('[data-act=opt][data-k=cible][data-v="16"]');
  await page.click('[data-act=start]');
  await expect(page.locator('.hint')).toContainText('Double 16');
  for (let i = 0; i < 10; i++) { await page.click('.key.oui'); await page.click('.miss'); await page.click('.miss'); }
  await expect(page.locator('.sheet')).toContainText('10 sur 30 · 33 %');
  const r = await page.evaluate(() => { recordMatch(); return [parJeu('j0').secteur.cibles, statsFor('j0').miss, statsFor('j0').heat, bilanTrophees().dates.mur]; });
  expect(r).toEqual([{ '2-16': { a: 2, n: 16, oui: 10, sur: 30 } }, 0, { '16-2': 10 }, undefined]);
  // « Tous » avance d'un numéro par volée ; sur le Bull, seul le 50 compte pour un double
  expect(await page.evaluate(() => [cibleSecteur({ cible: 0 }, 1), cibleSecteur({ cible: 0 }, 21), dansSecteur({ n: 25, m: 1 }, { cible: 25, anneau: 2 }, 1), dansSecteur({ n: 25, m: 2 }, { cible: 25, anneau: 3 }, 1)])).toEqual([1, 1, false, true]);
});

test('plusieurs parties en cours : aucune ne se perd', async ({ page }) => {
  await installer(page);
  const lancer = async k => { await page.click(`[data-act=mode][data-k=${k}]`); await page.evaluate(() => { UI.setup.sel = ['j0', 'j1']; render(); }); await page.click('[data-act=start]'); await page.click('[data-act=key][data-n="20"]'); await page.click('[data-act=pause]'); };
  await lancer('x01'); await lancer('cricket');
  await expect(page.locator('.encours')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.encours').first()).toContainText('Cricket');
  await page.locator('.encours', { hasText: '501' }).locator('[data-act=resume]').click();
  expect(await page.evaluate(() => [DB.current.mode, DB.pauses.map(g => g.mode)])).toEqual(['x01', ['cricket']]);
  await page.click('[data-act=pause]');
  const c = page.locator('.encours', { hasText: 'Cricket' }).locator('[data-act=abandon]');
  await c.click(); await c.click();
  expect(await page.evaluate(() => [DB.current.mode, DB.pauses.length])).toEqual(['x01', 0]);
});

test('favori en tête des listes, règles et conseil sur l’accueil', async ({ page }) => {
  await installer(page, [{ ...COURT, joueurs: [0, 1] }]);
  await expect(page.locator('.tuile[data-k=x01]')).toContainText('1 partie');
  await page.click('.tuile[data-k=x01]');
  await expect(page.locator('.mode-ch')).toHaveText('1 partie · moy. 101,3 · record 180');
  await page.click('[data-act=home]');
  await page.click('.tuile[data-k=cricket]');
  await page.click('[data-act=regles]');
  await expect(page.locator('.regles')).toContainText('3 marques');
  await page.click('[data-n=ok]');
  await page.click('[data-act=home]');
  const avant = await page.locator('.conseil span').textContent();
  await page.click('.conseil');
  await expect(page.locator('.conseil span')).not.toHaveText(avant);
  await page.click('[data-act=tab][data-k=joueurs]');
  await page.click('#plist [data-id=j2]');
  await page.click('[data-act=favori]');
  await expect(page.locator('[data-act=favori]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-act=back-players]');
  await expect(page.locator('#plist .prow').first()).toContainText('Cléo');
});

test('le verre du menu et des fenêtres plie l’image de derrière, à la bonne taille', async ({ page }) => {
  await page.goto('/');
  for (const sel of ['.tabs', '.sheet', '#app.wide>.btn']) {
    if (sel === '.sheet') await page.locator('[data-act=distance]').first().click();
    if (sel.includes('btn')) await page.evaluate(() => { document.querySelector('.overlay').remove(); document.querySelector('.tuile[data-k=x01]').click(); });
    await expect(page.locator(sel)).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(s => {
          const e = document.querySelector(s),
            id = (e.style.getPropertyValue('--lentille').match(/#([\w-]+)/) || [])[1];
          return !!id && !!document.getElementById(id) && id.startsWith(`verre-${e.offsetWidth}-${e.offsetHeight}-`);
        }, sel),
      )
      .toBe(true);
  }
});

test('la bulle du choix actif part de l’ancien choix, sauf sans animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const glisse = () =>
    page.evaluate(() => {
      UI.tab = 'jouer'; UI.screen = null; render();
      const pseudo = () => document.getAnimations().filter(a => a.effect.pseudoElement === '::before' && a.effect.target.closest('.seg,.tabs')).map(a => ({ x: new DOMMatrix(a.effect.getKeyframes()[0].transform).e, act: a.effect.target.dataset.act }));
      UI.tab = 'historique'; render();
      const menu = pseudo();
      UI.setup = { mode: 'x01', opts: { ...DEF_OPTS.x01, legs: 1 }, sel: [], starts: {} }; UI.screen = 'setup'; render();
      const arrivee = pseudo().length;
      UI.setup.opts.legs = 4; render();
      return { menu, arrivee, choix: pseudo() };
    });
  const a = await glisse();
  expect(a.menu).toHaveLength(1);
  expect(a.menu[0].x).toBeLessThan(0);
  expect(a.arrivee).toBe(0);
  expect(a.choix).toHaveLength(1);
  expect(a.choix[0]).toMatchObject({ act: 'opt' });
  expect(a.choix[0].x).toBeLessThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const b = await glisse();
  expect(b.menu.length + b.choix.length).toBe(0);
});

test('ouvrir les réglages ne fait bouger que la bulle du menu, même si la page est redessinée pendant son arrivée', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const bulles = await page.evaluate(() => {
    const vues = [], animer = Element.prototype.animate;
    Element.prototype.animate = function (k, o) { if (o && o.pseudoElement) vues.push(this.dataset.act); return animer.call(this, k, o); };
    UI.tab = 'reglages'; render(); render();
    Element.prototype.animate = animer;
    return vues;
  });
  expect(bulles).toEqual(['tab']);
});
