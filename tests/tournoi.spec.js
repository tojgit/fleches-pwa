const { test, expect } = require('./outils.js');

const T = (n, m = 3) => ({ n, m });
const R = T(0, 1);
const joueurs = (page, noms = ['Ana', 'Bob', 'Cléo']) =>
  page.evaluate(noms => {
    DB.players = noms.map((name, i) => ({ id: 'j' + i, name, color: COLORS[i % 8], upd: 1 }));
    DB.current = null; DB.pauses = []; DB.matches = []; DB.tournois = []; CACHE.clear(); UI.screen = null; UI.tab = 'jouer'; save(); render();
  }, noms);
// Rejoue une partie et rend l'essentiel de l'état final
const calcul = (page, mode, opts, nb, darts) =>
  page.evaluate(([mode, opts, nb, darts]) => {
    const S = compute({ mode, opts: { ...DEF_OPTS[mode], ...opts }, players: Array.from({ length: nb }, () => ({})), teams: null, darts });
    return { over: S.over, winners: S.winners, scores: S.sd.map(q => q.score), rem: S.sd.map(q => q.rem), bust: S.last.bust, note: S.last.note, totaux: S.log.map(l => l.total), cur: S.cur, round: S.round, tgt: S.sd[0].tgt, ind: S.ind[0] };
  }, [mode, opts, nb, darts]);

test.beforeEach(({ page }) => page.goto('/'));

test('X01 : sortie sur un triple, départ court, et finish à 180 en sortie libre', async ({ page }) => {
  const master = { start: 101, dOut: false, mOut: true };
  expect(await calcul(page, 'x01', master, 1, [T(17), R, T(18, 1)])).toMatchObject({ rem: [32], over: false });
  expect(await calcul(page, 'x01', master, 1, [T(17), T(20, 1), T(10)])).toMatchObject({ over: true });
  expect(await calcul(page, 'x01', master, 1, [T(17), T(15), T(5, 1)])).toMatchObject({ bust: true, rem: [101] });
  expect(await calcul(page, 'x01', { start: 101 }, 1, [T(17), T(20, 1), T(10)])).toMatchObject({ bust: true });
  expect(await calcul(page, 'x01', { start: 180, dOut: false }, 1, [{ v: 180, k: 3 }])).toMatchObject({ over: true });
  expect(await page.evaluate(() => [hint(180, 3, 2).map(lab), hint(171, 3, true), hint(60, 1, 2).map(lab), hint(60, 1, true)])).toEqual([['T20', 'T20', 'T20'], null, ['T20'], null]);
});

test('Cricket : sans points, et numéros tirés au hasard', async ({ page }) => {
  const nums = [12, 9, 7, 5, 3, 1, 25], ferme = [T(12), T(9), T(7), T(5), T(3), T(1), T(25, 2), T(25, 1)];
  expect(await calcul(page, 'cricket', { nums }, 1, ferme)).toMatchObject({ over: true });
  expect(await calcul(page, 'cricket', { nums }, 2, [T(12), T(20), T(12)])).toMatchObject({ scores: [36, 0] });
  expect(await calcul(page, 'cricket', { sans: true }, 2, [T(20), T(20), T(20)])).toMatchObject({ scores: [0, 0] });
  await joueurs(page);
  await page.click('[data-act=mode][data-k=cricket]');
  await page.click('[data-act=cr-points][data-k=sans]');
  await page.click('[data-act=tog][data-k=hasard]');
  await page.click('[data-act=pick][data-id=j0]');
  await page.click('[data-act=start]');
  const tires = await page.evaluate(() => DB.current.opts.nums);
  expect([new Set(tires).size, tires[6]]).toEqual([7, 25]);
  await expect(page.locator('.pad .key.num:not(.dim)')).toHaveCount(6);
  await expect(page.locator('.cricket')).not.toContainText('Pts');
});

test('Bob’s 27, 121, Halve-It, Golf et Gotcha : les règles', async ({ page }) => {
  // Bob's : un D1 touché vaut 2, trois ratés au D2 coûtent 4
  expect(await calcul(page, 'bobs', {}, 1, [T(1, 2), R, T(1, 2), R, R, R])).toMatchObject({ scores: [27], totaux: [4, -4] });
  const rates = n => Array(n * 3).fill(R);
  // 27 - 2 - 4 - 6 - 8 = 7, puis -10 : éliminé au cinquième double, sauf si l'on va jusqu'au bout
  expect(await calcul(page, 'bobs', {}, 1, rates(5))).toMatchObject({ over: true, scores: [-3], note: 'sorti' });
  expect(await calcul(page, 'bobs', { tout: true }, 1, rates(21))).toMatchObject({ over: true, scores: [27 - 420 - 50] });
  const parfait = Array.from({ length: 21 }, (_, i) => Array(3).fill(T(i === 20 ? 25 : i + 1, 2))).flat();
  expect(await calcul(page, 'bobs', {}, 1, parfait)).toMatchObject({ scores: [1437] });

  // 121 : réussi, on monte ; neuf fléchettes ratées, on redescend sans passer sous 121
  const ok = [T(20), T(11), T(14, 2)];
  expect(await calcul(page, 'cent21', {}, 1, ok)).toMatchObject({ scores: [121], tgt: 122, rem: [122], note: 'ok' });
  expect(await calcul(page, 'cent21', {}, 1, [...ok, ...rates(3)])).toMatchObject({ tgt: 121, rem: [121] });
  expect(await calcul(page, 'cent21', {}, 1, [...ok, ...rates(2)])).toMatchObject({ tgt: 122 });
  expect(await calcul(page, 'cent21', { essais: 1 }, 2, [...rates(2), ...ok, ...rates(1)])).toMatchObject({ over: false });
  expect(await calcul(page, 'cent21', { essais: 1 }, 2, [...rates(1), ...ok, ...rates(2)])).toMatchObject({ over: true, winners: [1] });

  // Halve-It : 40 + 15, puis rater le 16 divise 55 par deux
  expect(await calcul(page, 'moitie', {}, 1, [T(15, 1), R, R, R, R, R])).toMatchObject({ scores: [27], totaux: [15, -28], note: 'moitie' });
  expect(await calcul(page, 'moitie', {}, 1, [T(15), R, R, T(16), R, R, T(20, 2), T(20), R])).toMatchObject({ scores: [40 + 45 + 48 + 40] });

  // Golf : la meilleure fléchette compte, un double termine le trou, le plus bas gagne
  expect(await calcul(page, 'golf', {}, 1, [T(1, 1), T(1), R, T(2, 2), R, R, R])).toMatchObject({ totaux: [2, 1, 5], scores: [8] });
  const neuf = [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(i => [T(i + 1, 2), R, R, R]);
  expect(await calcul(page, 'golf', {}, 2, neuf)).toMatchObject({ over: true, winners: [0], scores: [9, 45] });

  // Gotcha : égaler renvoie à zéro, dépasser annule, tomber pile gagne
  expect(await calcul(page, 'gotcha', { but: 201 }, 2, [T(20), R, R, T(20), R, R])).toMatchObject({ scores: [0, 60], note: 'gotcha' });
  const v = n => ({ v: n, k: 3 });
  expect(await calcul(page, 'gotcha', { but: 201 }, 2, [v(180), v(10), v(26)])).toMatchObject({ scores: [180, 10], bust: true });
  expect(await calcul(page, 'gotcha', { but: 201 }, 2, [v(180), v(10), T(7)])).toMatchObject({ over: true, winners: [0] });
});

test('nouveaux jeux : les touches suivent la cible, et la partie se garde', async ({ page }) => {
  await joueurs(page);
  const lancer = async k => { await page.click(`[data-act=mode][data-k=${k}]`); await page.evaluate(() => { UI.setup.sel = ['j0']; render(); }); await page.click('[data-act=start]'); };
  await lancer('moitie');
  for (let i = 0; i < 6; i++) await page.click('.miss');
  await expect(page.locator('.hint')).toContainText('Un double');
  await page.click('.key.num[data-n="20"]');
  await expect(page.locator('.dart.f')).toHaveText('D20');
  await page.click('[data-act=pause]');
  await lancer('golf');
  await page.click('.key.oui[data-m="2"]');
  await expect(page.locator('.hint')).toContainText('Vise le 2');
  await page.click('[data-act=pause]');
  await lancer('bobs');
  for (let t = 0; t < 5; t++) await page.click('[data-x="3"]');
  await expect(page.locator('.sheet')).toContainText('Éliminé au double 5');
  await page.click('[data-act=finish]');
  await expect(page.locator('.t')).toContainText('0/15');
  expect(await page.evaluate(() => [statsFor('j0').miss, parJeu('j0').bobs.tries])).toEqual([0, 15]);
});

test('robots : tous les jeux se terminent, le miroir se règle sur la moyenne', async ({ page }) => {
  await joueurs(page);
  const r = await page.evaluate(() => {
    const finis = [];
    for (const [mode, o] of [['x01', { dOut: false, mOut: true }], ['x01', { start: 1001 }], ['cricket', { sans: true }], ['cricket', { nums: tirerNums() }], ['moitie', {}], ['golf', { trous: 18 }], ['gotcha', {}], ['gotcha', { but: 501 }]]) {
      const g = { id: 'r', mode, opts: { ...DEF_OPTS[mode], ...o }, players: [joueurRobot(4), joueurRobot(9, 40)], teams: null, darts: [] };
      let S = compute(g), k = 0;
      while (!S.over && k++ < 700) { g.darts.push(tirRobot(viseeRobot(g, S), ecartRobot(g.players[S.thrower]))); S = compute(g); }
      finis.push(S.over);
    }
    return [finis, ecartPour(20), ecartPour(5), ecartPour(100), ecartPour(140), ecartPour(46) < ecartPour(42) && ecartPour(46) > ecartPour(50)];
  });
  expect(r).toEqual([Array(8).fill(true), 42, 42, 6.5, 6.5, true]);
  // Sans partie de X01, pas de miroir ; ensuite il prend la moyenne du joueur
  await page.click('[data-act=mode][data-k=x01]');
  await page.click('[data-act=pick][data-id=j0]');
  await expect(page.locator('[data-act=robot][data-n="9"]')).toBeDisabled();
  await page.evaluate(() => {
    DB.matches = [{ id: 'm', date: 1, mode: 'x01', opts: { ...DEF_OPTS.x01 }, teams: null, players: [{ ...DB.players[0] }], winners: [], darts: Array(12).fill({ n: 14, m: 1 }) }];
    render();
  });
  await page.click('[data-act=robot][data-n="9"]');
  await expect(page.locator('.robots + p')).toContainText('42,0');
  await page.click('[data-act=start]');
  expect(await page.evaluate(() => [DB.current.players[1].name, DB.current.players[1].e])).toEqual(['Robot miroir', 20]);
});

test('double par double : essais et réussites de chaque jeu additionnés', async ({ page }) => {
  await joueurs(page);
  const d = await page.evaluate(() => {
    const P = (id, mode, opts, darts) => ({ id, date: 1, mode, opts: { ...DEF_OPTS[mode], ...opts }, teams: null, players: [{ ...DB.players[0] }], winners: ['j0'], darts });
    const n = (n, m = 1) => ({ n, m });
    DB.matches = [
      P('a', 'x01', { start: 101 }, [n(20, 3), n(9), n(0), n(16), n(8, 2)]), // reste 32 : le 16 simple est un essai raté sur D16, puis D8
      P('b', 'secteur', { anneau: 2, cible: 16, rounds: 1 }, [n(16, 2), n(0), n(0)]),
      P('c', 'bobs', {}, [n(1, 2), n(0), n(0)]),
      P('d', 'x01', { start: 101, dOut: false }, [n(20, 3), n(9), n(16, 2)]),
    ];
    CACHE.clear();
    return doublesDe('j0');
  });
  expect(d).toEqual([{ n: 16, sur: 5, oui: 1 }, { n: 1, sur: 3, oui: 1 }, { n: 8, sur: 1, oui: 1 }]);
  await page.evaluate(() => { UI.playerId = 'j0'; UI.fiche = 'profil'; UI.screen = 'player'; render(); });
  await expect(page.locator('.dbls')).toContainText('Double 16');
});

test('partage : une image du résultat part dans la feuille de partage', async ({ page }) => {
  await joueurs(page);
  await page.evaluate(() => {
    window.envois = [];
    navigator.canShare = () => true;
    navigator.share = async d => { const f = d.files[0], i = await createImageBitmap(f); envois.push([f.name, f.type, i.width, i.height]); };
    DB.matches = [{ id: 'm', date: 1, mode: 'countup', opts: { rounds: 1 }, teams: null, players: DB.players.slice(0, 2), winners: ['j0'], darts: [{ v: 100, k: 3 }, { v: 60, k: 3 }] }];
    UI.matchId = 'm'; UI.screen = 'match'; render();
  });
  await page.click('[data-act=partage-partie]');
  await expect.poll(() => page.evaluate(() => envois)).toEqual([['flechettes-resultat.png', 'image/png', 1080, 1350]]);
  expect(await page.evaluate(() => donneesPartie(DB.matches[0]))).toMatchObject({ titre: 'Count-up', etiquette: 'VICTOIRE DE', gagnant: 'Ana', lignes: [{ nom: 'Ana' }, { nom: 'Bob' }] });
});

test('tournoi : chaque formule va au bout, à tous les nombres de joueurs', async ({ page }) => {
  const pb = await page.evaluate(() => {
    const pb = [];
    for (const [format, min, max] of [['ko', 2, 16], ['poule', 3, 8], ['mixte', 6, 16]])
      for (let n = min; n <= max; n++) for (let essai = 0; essai < 5; essai++) {
        const dit = m => pb.push(format + n + ' ' + m);
        const t = creerTournoi({ format, mode: 'x01', opts: { ...DEF_OPTS.x01 }, joueurs: Array.from({ length: n }, (_, i) => ({ id: 'z' + i, name: 'J' + i })) });
        let joues = 0;
        for (let k = 0; k < 200; k++) {
          const m = t.matchs.find(jouable); if (!m) break;
          if (m.a === m.b) dit('contre soi-même');
          const a = Math.random() < 0.5; resultatMatch(t, m, a ? m.a : m.b, a ? [2, 1] : [0, 2]); joues++;
        }
        if (!t.fini || t.matchs.some(m => m.g === null)) dit('pas fini');
        const attendu = format === 'ko' ? n - 1 : format === 'poule' ? n * (n - 1) / 2 : creerNb(n);
        if (joues !== attendu) dit(joues + ' matchs au lieu de ' + attendu);
        const P = t.matchs.filter(m => m.poule !== undefined), paires = new Set(P.map(m => [m.a, m.b].sort().join()));
        if (paires.size !== P.length) dit('paire répétée');
        // Deux joueurs d'une même poule ne se recroisent pas avant la finale
        if (format === 'mixte' && t.matchs.some(m => m.tour > 2 && t.poules.some(p => p.includes(m.a) && p.includes(m.b)))) dit('même poule');
        if (typeof gagnantTournoi(t) !== 'number') dit('sans vainqueur');
      }
    return pb;
  });
  expect(pb).toEqual([]);
});

test('tournoi : du tirage à la finale, avec une partie, un forfait et la reprise', async ({ page }) => {
  await joueurs(page);
  await page.click('[data-act=tournois]');
  await page.click('[data-act=tn-nouveau]');
  await expect(page.locator('[data-act=tn-creer]')).toBeDisabled();
  for (const j of ['j0', 'j1', 'j2']) await page.click(`[data-act=pick][data-id=${j}]`);
  await page.click('[data-act=opt][data-k=start][data-v="101"]');
  await page.click('[data-act=tn-creer]');
  await expect(page.locator('.main')).toContainText('Passe ce tour');
  await page.click('.prochain [data-act=tn-jouer]');
  await page.click('[data-act=mult][data-m="3"]'); await page.click('.key.num[data-n="17"]');
  await page.click('[data-act=pause]');
  await page.click('[data-act=tournois]');
  await page.click('[data-act=tournoi]');
  await page.click('.prochain [data-act=tn-jouer]'); // reprend la même partie
  expect(await page.evaluate(() => [DB.current.darts.length, DB.pauses.length])).toEqual([1, 0]);
  await page.click('[data-act=mult][data-m="2"]'); await page.click('[data-act=key][data-n="25"]');
  await expect(page.locator('.sheet [data-act=rematch]')).toHaveCount(0);
  await page.locator('.fete').click();
  await page.click('[data-act=finish]');
  await expect(page.locator('.prochain')).toContainText('Finale');
  const premier = await page.evaluate(() => { const m = DB.tournois[0].matchs.find(m => m.s); return [m.s, DB.matches.length, DB.matches[0].winners[0] === DB.tournois[0].joueurs[m.g].id]; });
  expect(premier).toEqual([[1, 0], 1, true]);
  while (await page.locator('.overlay.open').count()) { await page.locator('.overlay.open [data-n=ok]').click(); await page.waitForTimeout(500); }
  await page.waitForTimeout(700);
  while (await page.locator('.overlay.open').count()) { await page.locator('.overlay.open [data-n=ok]').click(); await page.waitForTimeout(500); }
  await page.click('[data-act=tn-forfait]');
  await page.locator('.overlay.open [data-j]').first().click();
  await expect(page.locator('.champion')).toContainText('Vainqueur du tournoi');
  await page.reload();
  await page.click('[data-act=tournois]');
  await expect(page.locator('[data-act=tournoi]')).toContainText('Gagné par');
  await page.click('[data-act=tournoi]');
  await page.waitForTimeout(350);
  await page.goBack();
  await expect(page.locator('[data-act=tn-nouveau]')).toBeVisible();
});
