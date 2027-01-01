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
  await page.click('[data-act=r-donnees]');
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
  await page.click('[data-act=r-compte]');
  await page.click('[data-act=acc-suppr]');
  await expect(page.locator('.sheet')).toContainText('Pompes et compagnie et Score de jeux');
  await page.click('[data-s=oui]');
  await expect(page.locator('#acc-mail')).toBeVisible();
  expect(await page.evaluate(() => [JSON.parse(localStorage.getItem('faux-sb')).supprime, DB.players.length])).toEqual([true, 1]);
});

// Suit les effets d'appui : on note chaque animation lancée, avec l'élément et ce qu'elle change
const suivreAppuis = page => page.evaluate(() => {
  window.appuis = [];
  const d = Element.prototype.animate;
  Element.prototype.animate = function (k, o) { window.appuis.push({ el: this, act: this.dataset.act, n: k.length, k }); return d.call(this, k, o); };
});
const milieu = async l => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

test('une touche s’enfonce, puis rebondit même si l’écran est redessiné', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await partie(page, 'x01', 2);
  await page.waitForTimeout(600); // la page finit de glisser
  await suivreAppuis(page);
  const touche = page.locator('.key.num[data-n="20"]');
  await page.mouse.move(...(await milieu(touche)));
  await page.mouse.down();
  await expect.poll(() => touche.evaluate(e => Number(getComputedStyle(e).scale))).toBeLessThan(0.95);
  await page.mouse.up();
  expect(await page.evaluate(() => { const a = window.appuis.filter(x => x.act === 'key').pop(); return [a.n, a.el.isConnected]; })).toEqual([3, true]);
  await expect.poll(() => touche.evaluate(e => e.getAnimations().length)).toBe(0);
  await expect(page.locator('.tile.cur .big')).toHaveText('481');
});

test('sans animations, l’appui change seulement la teinte', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await suivreAppuis(page);
  await page.click('[data-act=tab][data-k=joueurs]');
  const k = await page.evaluate(() => window.appuis.map(x => JSON.stringify(x.k)).join());
  expect(k).toContain('brightness');
  expect(k).not.toContain('scale');
});

const T = (n, m = 3) => ({ n, m });
const matchs = (page, liste) => page.evaluate(liste => {
  const noms = ['Ana', 'Bob', 'Cléo', 'Dan', 'Eva', 'Félix'];
  DB.players = noms.map((name, i) => ({ id: 'j' + i, name, color: COLORS[i], upd: 1 }));
  DB.matches = liste.map((m, i) => {
    const g = { id: 'm' + i, date: new Date(2026, 5, 1, 20).getTime() + i * 864e5, mode: 'x01', teams: null, ...m, opts: { ...DEF_OPTS[m.mode || 'x01'], ...m.opts }, players: DB.players.slice(0, m.nb || 2).map(q => ({ ...q })) };
    g.winners = winnerIds(g, compute(g)); return g;
  });
  CACHE.clear();
  return Object.fromEntries(Object.entries(bilanTrophees().dates).map(([k, v]) => [k, v.qui]));
}, liste);

test('trophées : les exploits sont reconnus, au bon joueur', async ({ page }) => {
  const seul = m => ({ nb: 1, ...m });
  // Neuf fléchettes : 180, 180, 141
  let g = await matchs(page, [seul({ darts: [T(20), T(20), T(20), T(20), T(20), T(20), T(20), T(19), T(12, 2)] })]);
  expect(g).toMatchObject({ t180: 'Ana', d180: 'Ana', leg15: 'Ana', nine: 'Ana', fin100: 'Ana' });
  expect(g.fin170).toBeUndefined();
  // 301 : 131 puis Big Fish
  g = await matchs(page, [seul({ opts: { start: 301 }, darts: [T(20), T(20), T(11, 1), T(20), T(20), T(25, 2)] })]);
  expect(g).toMatchObject({ fin170: 'Ana', bull: 'Ana' });
  expect(g.nine).toBeUndefined();
  // Sortie Shanghai, double 1 et petit-déjeuner
  g = await matchs(page, [seul({ opts: { start: 120 }, darts: [T(20), T(20, 1), T(20, 2)] }), seul({ opts: { start: 28 }, darts: [T(20, 1), T(5, 1), T(1, 1), T(1, 2)] })]);
  expect(g).toMatchObject({ fin120: 'Ana', folie: 'Ana', dejeuner: 'Ana' });
  // Remontée : Bob a 360 points, Ana revient de loin
  const r = [T(0, 1), T(0, 1), T(0, 1)], b = [T(20), T(20), T(20)];
  g = await matchs(page, [{ opts: { start: 501 }, darts: [...r, ...b, ...r, ...b, ...b, ...r, ...b, ...r, T(20), T(19), T(12, 2)] }]);
  expect(g).toMatchObject({ remontada: 'Ana', mur: 'Ana' });
});

test('trophées : compteurs, soirées et autres jeux', async ({ page }) => {
  const g = await matchs(page, [
    ...Array.from({ length: 10 }, (_, i) => ({ mode: 'countup', opts: { rounds: 1 }, darts: [T(20), T(20), T(20), T(25), T(25, 1), T(25, 1)].map(d => (d.m === 3 && d.n === 25 ? T(25, 2) : d)) })),
    { mode: 'baseball', nb: 6, darts: [T(1), T(1), T(1)] },
    { mode: 'killer', opts: { numbers: [7, 12], lives: 1 }, darts: [T(7, 2), T(12, 2)] },
  ]);
  expect(g).toMatchObject({ p1000: '', c10: '', hat: 'Bob', g10: '', tablee: '', chelem: 'Ana', invincible: 'Ana' });
  expect(g.p10000).toBeUndefined();
  expect(g.soiree).toBeUndefined();
});

test('un trophée gagné est fêté une fois, puis reste après suppression de la partie', async ({ page }) => {
  await partie(page, 'x01', 1);
  await page.evaluate(() => { DB.current.opts.start = 180; DB.current.opts.dOut = false; render(); });
  for (let i = 0; i < 3; i++) { await page.click('[data-act=mult][data-m="3"]'); await page.click('.key.num[data-n="20"]'); }
  await page.locator('.fete').click();
  await page.click('[data-act=finish]');
  await expect(page.locator('.overlay .tro-fiche h2').last()).toHaveText('Le maximum');
  while (await page.locator('.overlay.open').count()) { await page.locator('.overlay.open [data-n=ok]').click(); await page.waitForTimeout(500); }
  expect(await page.evaluate(() => { DB.matches = []; CACHE.clear(); return [!!DB.trophees.t180, DB.trophees.t180.qui, majTrophees().length]; })).toEqual([true, 'Ana', 0]);
  await page.evaluate(() => { UI.screen = null; UI.tab = 'jouer'; render(); });
  await page.click('[data-act=trophees]');
  await expect(page.locator('.tro[data-id=t180]')).not.toHaveClass(/pas/);
  await page.waitForTimeout(150);
  await page.goBack();
  await expect(page.locator('.vitrine[data-act=trophees]')).toBeVisible();
});

test('l’ouverture se joue une fois par session et s’efface seule', async ({ browser, baseURL }) => {
  const c = await browser.newContext({ baseURL, reducedMotion: 'no-preference', serviceWorkers: 'allow' }), p = await c.newPage();
  await p.goto('/');
  await expect(p.locator('#ouverture')).toBeVisible();
  await expect(p.locator('#ouverture')).toHaveCount(0, { timeout: 4000 });
  await expect(p.locator('.tabs')).toBeVisible();
  await p.reload();
  await expect(p.locator('#ouverture')).toHaveCount(0);
  await c.close();
});

test('défi : seule la semaine compte, il se réussit une fois et reste acquis', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 15));
  await matchs(page, []);
  const jouer = (jour, n) => page.evaluate(([jour, n]) => {
    const g = { id: 'd' + jour + n, date: new Date(2026, 11, jour, 18).getTime(), mode: 'countup', opts: { ...DEF_OPTS.countup, rounds: n }, teams: null, players: [DB.players[0]], winners: [], darts: Array.from({ length: n * 3 }, () => ({ n: 25, m: 1 })) };
    DB.matches.push(g);
    return [defiSemaine().but, defiSemaine().fait, defiSemaine().reste];
  }, [jour, n]);
  expect(await jouer(20, 3)).toEqual(['Toucher 10 fois le Bull', 0, 4]);
  expect((await jouer(21, 2))[1]).toBe(6);
  expect(await page.evaluate(() => majDefi())).toBe(false);
  expect((await jouer(24, 2))[1]).toBe(10);
  expect(await page.evaluate(() => [majDefi(), majDefi(), Object.keys(DB.defis), !!bilanTrophees().dates.d1])).toEqual([true, false, ['2026-12-21'], true]);
  await page.evaluate(() => { DB.matches = []; UI.tab = 'jouer'; render(); });
  await expect(page.locator('.defi')).toContainText('Réussi');
  // La semaine suivante, y compris au passage à l'année 2027, le défi change
  expect(await page.evaluate(() => [new Date(2026, 11, 28), new Date(2027, 0, 3, 23, 59), new Date(2027, 0, 4)].map(d => defiSemaine(d.getTime()).sigle))).toEqual(['100+', '100+', 'T×20']);
});

test('ardoise et titres : le premier garde le record, un meilleur score le prend', async ({ page }) => {
  await matchs(page, [
    { mode: 'countup', opts: { rounds: 1 }, darts: [T(20), T(20), T(1, 1), T(20), T(20), T(1, 1)] },
    { mode: 'countup', opts: { rounds: 1 }, darts: [T(1, 1), T(1, 1), T(1, 1), T(20), T(20), T(20)] },
  ]);
  const a = await page.evaluate(() => { const premiers = DB.matches.slice(0, 1), tous = DB.matches; DB.matches = premiers; const x = ardoise(); DB.matches = tous; const y = ardoise(); return [x.volee.nom, x.volee.v, y.volee.nom, y.volee.v, records2(x, y)[0]]; });
  expect(a).toEqual(['Ana', 121, 'Bob', 180, 'Meilleure volée : 180, Bob']);
  const s = (games, wins, badges, h180 = 0) => page.evaluate(([games, wins, badges, h180]) => titreDe({ games, wins, x: { h100: 0, h180 }, badges: Object.fromEntries(Array.from({ length: badges }, (_, i) => [i, 1])) }), [games, wins, badges, h180]);
  expect((await s(0, 0, 0)).nom).toBe('Apprenti');
  expect(await s(10, 0, 0)).toMatchObject({ nom: 'Lanceur', manque: 200, part: 0 });
  expect(await s(300, 100, 19, 10)).toMatchObject({ nom: 'Légende du pub', suiv: null, part: 1 });
  await page.evaluate(() => { UI.screen = 'ardoise'; render(); });
  await expect(page.locator('.ardoise li').first()).toContainText('Bob');
});

test('changer de page ou d’onglet ne fait voler aucune fléchette', async ({ page }) => {
  await matchs(page, []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    window.vols = 0;
    new MutationObserver(l => l.forEach(m => { window.vols += m.addedNodes.length; })).observe(document.getElementById('vols'), { childList: true });
  });
  for (const k of ['joueurs', 'historique', 'jouer']) { await page.click(`.tab[data-k="${k}"]`); await page.waitForTimeout(350); }
  await page.click('[data-act=ardoise]');
  await expect(page.locator('.ardoise')).toBeVisible();
  await page.waitForTimeout(350);
  await page.goBack();
  await expect(page.locator('.defi')).toBeVisible();
  expect(await page.evaluate(() => window.vols)).toBe(0);
});

test('au changement de joueur, un appui de trop ne compte pas pour le suivant', async ({ page }) => {
  await partie(page, 'x01', 2);
  const saisies = () => page.evaluate(() => DB.current.darts.length);
  // Vrais appuis au même endroit, sans attendre que la touche redevienne active
  const b = await page.locator('.key.num[data-n="20"]').boundingBox();
  const appui = () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 5; i++) await appui();
  expect(await saisies()).toBe(3);
  await page.evaluate(() => document.querySelector('.key.num[data-n="20"]').click());
  expect(await saisies()).toBe(3);
  await page.waitForTimeout(900);
  await expect(page.locator('.pad.repos')).toHaveCount(0);
  await appui();
  expect(await saisies()).toBe(4);
  // Annuler marche pendant la pause et rend les touches tout de suite
  await appui(); await appui();
  await expect(page.locator('.pad.repos')).toHaveCount(1);
  await page.click('[data-act=undo]');
  expect(await saisies()).toBe(5);
  await expect(page.locator('.pad.repos')).toHaveCount(0);
});

test('la pause vaut pour la cible et la volée, pas pour un joueur seul', async ({ page }) => {
  await partie(page, 'x01', 2);
  await page.evaluate(() => { DB.settings.input = 'visit'; render(); });
  await page.click('[data-act=vquick][data-v="60"]');
  await expect(page.locator('.pad.repos')).toHaveCount(1);
  await page.keyboard.press('5');
  expect(await page.evaluate(() => UI.visit)).toBe('');
  await page.waitForTimeout(900);
  await page.keyboard.press('5');
  expect(await page.evaluate(() => UI.visit)).toBe('5');
  await page.evaluate(() => { DB.settings.input = 'board'; UI.visit = ''; render(); });
  await page.click('[data-act=key][data-x="3"]');
  await expect(page.locator('.pad.repos .bwrap')).toHaveCount(1);
  await page.waitForTimeout(900);
  await partie(page, 'x01', 1);
  await page.click('[data-act=key][data-x="3"]');
  expect(await page.evaluate(() => DB.current.darts.length)).toBe(3);
  await expect(page.locator('.pad.repos')).toHaveCount(0);
});

test('fin de partie : un appui de trop ne lance pas de revanche', async ({ page }) => {
  await page.goto('/index.html');
  // Saisie par volée, 40 restants : la touche « 1 fléchette » laisse sa place au bouton « Revanche »
  await page.evaluate(() => {
    addPlayer('Ana', COLORS[0]); addPlayer('Bob', COLORS[1]);
    DB.settings.input = 'visit';
    DB.current = { id: 't', mode: 'x01', opts: { ...DEF_OPTS.x01, start: 101 }, players: DB.players.map(p => ({ ...p })), teams: null, darts: [{ v: 61, k: 3 }, { v: 0, k: 3 }], started: 1 };
    UI.screen = 'game'; render(); submitVisit(40);
  });
  await page.locator('[data-act=vfin][data-k="1"]').tap();
  // Un appui au milieu de chaque bouton de la fenêtre, tout de suite puis juste après l'enseigne
  const insister = async () => {
    for (const act of ['rematch', 'finish', 'undo']) {
      const b = await page.locator(`.fin-partie [data-act=${act}]`).boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    }
    expect(await page.evaluate(() => [DB.current && DB.current.id, DB.current && compute(DB.current).over, DB.matches.length])).toEqual(['t', true, 0]);
  };
  await insister();
  await page.locator('.fete').tap();
  await insister();
  // Une fois la pause passée, la partie s'enregistre et rien ne repart
  await page.locator('[data-act=finish]').tap();
  expect(await page.evaluate(() => [DB.current, DB.matches.length, UI.screen])).toEqual([null, 1, 'match']);
});

test('réglages : tout tient sur un écran ou presque, le reste est dans deux pages', async ({ page }) => {
  await page.click('[data-act=tab][data-k=reglages]');
  await expect(page.locator('.liste-r')).toHaveCount(3);
  // Aucun texte ne dépasse de sa ligne sur un petit téléphone
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => [...document.querySelectorAll('.liste-r *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('svg')).length)).toBe(0);
  await expect(page.locator('[data-act=voice-test]')).toHaveCount(0);
  await page.click('[data-act=set-tog][data-k=voice]');
  await expect(page.locator('[data-act=voice-test]')).toBeVisible();
  for (const [act, vu] of [['r-compte', '#acc-mail'], ['r-donnees', '[data-act=sauver]']]) {
    await page.click(`[data-act=${act}]`);
    await expect(page.locator(vu)).toBeVisible();
    await page.waitForTimeout(150);
    await page.goBack();
    await expect(page.locator('[data-act=theme]').first()).toBeVisible();
  }
});

test('le pavé ne montre que les numéros utiles au jeu', async ({ page }) => {
  await page.goto('/index.html');
  const partie = (mode, opts, n, darts = []) =>
    page.evaluate(([mode, opts, n, darts]) => {
      DB.current = { id: 'p1', mode, opts: Object.assign({}, DEF_OPTS[mode], opts), started: Date.now(), darts: darts.map(([n, m]) => ({ n, m })),
        players: ['Ana', 'Bob', 'Chloé', 'Dan'].slice(0, n).map((name, i) => ({ id: 'j' + i, name, color: COLORS[i] })) };
      UI.screen = 'game'; render();
      const l = [...document.querySelectorAll('.pad .key:not(.miss)[data-act=key]:not([data-x])')];
      return l.map(b => (b.classList.contains('dim') ? '-' : '') + b.dataset.n + (b.dataset.m ? 'x' + b.dataset.m : ''));
    }, [mode, opts, n, darts]);
  // Killer : les numéros des joueurs, en doubles. Ceux des autres sont grisés tant qu'on n'est pas killer, ou une fois éliminés
  const numbers = [5, 12, 18, 3];
  expect(await partie('killer', { numbers }, 4)).toEqual(['5x2', '-12x2', '-18x2', '-3x2']);
  expect(await partie('killer', { numbers, lives: 1 }, 4, [[5, 2], [12, 2]])).toEqual(['5x2', '-12x2', '18x2', '3x2']);
  expect(await partie('killer', { numbers, zone: true }, 4, [[5, 3]])).toEqual(['5', '12', '18', '3']);
  // Cricket : grisé quand tout le monde a fermé, ou dès que le joueur a fermé quand on joue sans points
  expect(await partie('cricket', {}, 2, [[20, 3]])).toEqual(['20', '19', '18', '17', '16', '15', '25']);
  expect((await partie('cricket', { sans: true }, 2, [[20, 3]]))[0]).toBe('-20');
  expect((await partie('cricket', {}, 2, [[20, 3], [0, 1], [0, 1], [20, 3]]))[0]).toBe('-20');
  // Cricket : pas de vue agrandie, même quand le réglage est actif. Elle revient dans les autres jeux
  await page.evaluate(() => { DB.settings.far = true; });
  await partie('cricket', {}, 4);
  await expect(page.locator('.game.far, [data-act=far]')).toHaveCount(0);
  await partie('x01', {}, 2);
  await expect(page.locator('.game.far [data-act=far]')).toHaveCount(1);
  await page.evaluate(() => { DB.settings.far = false; });
  // Une seule cible à la fois
  expect(await partie('shanghai', {}, 1)).toEqual(['1x1', '1x2', '1x3']);
  expect(await partie('baseball', {}, 1)).toEqual(['1x1', '1x2', '1x3']);
  expect(await partie('atc', {}, 1, [[1, 1]])).toEqual(['2x1', '2x2', '2x3']);
  expect(await partie('moitie', {}, 1)).toEqual(['15x1', '15x2', '15x3']);
  expect(await partie('moitie', {}, 1, Array(15).fill([0, 1]))).toHaveLength(20); // triples : pas de Bull
  expect(await partie('x01', {}, 1)).toHaveLength(21);

  // « Raté » au Killer : la fléchette compte, mais pas comme hors cible dans les statistiques
  await partie('killer', { numbers: [5, 12] }, 2);
  await page.click('.pad [data-x="3"]');
  const r = await page.evaluate(() => {
    const g = DB.current; DB.matches = [{ ...g, date: 1, winners: [] }];
    const s = statsFor('j0');
    return { darts: packDarts(g.darts), tour: compute(g).cur, lancees: s.thrown, hors: s.miss };
  });
  expect(r).toEqual({ darts: '0.1 0.1 0.1', tour: 1, lancees: 0, hors: 0 });
});

test('à huit joueurs, le tableau suit celui qui lance et rien n’est coupé', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/index.html');
  const noms = ['Axel', 'Thomas', 'Corentin', 'Damien', 'Maximilien', 'Eve', 'Jean-Baptiste', 'Fred'];
  const visible = () =>
    page.evaluate(() => {
      const G = document.querySelector('.gboard').getBoundingClientRect(), c = document.querySelector('.tile.cur,.cc.h.cur'), C = c.getBoundingClientRect();
      return C.top >= G.top - 2 && C.bottom <= G.bottom + 2 && C.left >= G.left - 2 && C.right <= G.right + 2 ? c.textContent.match(/[A-Z][a-z]+(-[A-Z][a-z]+)?/)[0] : 'hors vue';
    });
  for (const mode of ['cricket', 'killer', 'x01']) {
    await page.evaluate(([mode, noms]) => {
      DB.current = { id: 'p1', mode, opts: Object.assign({}, DEF_OPTS[mode], { numbers: [5, 12, 18, 3, 7, 9, 20, 14] }), started: Date.now(), darts: [], players: noms.map((name, i) => ({ id: 'j' + i, name, color: COLORS[i] })) };
      UI.screen = 'game'; render();
    }, [mode, noms]);
    // Un tour complet, jusqu'au retour au premier joueur
    for (let i = 0; i < 9; i++) {
      await expect.poll(visible).toBe(noms[i % 8]);
      if (i === 7)
        expect(await page.evaluate(() => [...document.querySelectorAll('.tile :is(.ell,.big,.sub),.cc.h:not(.n)>span:first-child,.kjeu .ell')].filter(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width > e.clientWidth + 0.5; }).map(e => e.textContent))).toEqual([]);
      await page.evaluate(() => { for (let k = 0; k < 3; k++) pushEntry({ n: 0, m: 1 }); });
    }
  }
});

test('Killer : regagner une vie au Bull ou en éliminant', async ({ page }) => {
  await page.goto('/index.html');
  const vies = (opts, darts) =>
    page.evaluate(([opts, darts]) => {
      const g = { mode: 'killer', opts: Object.assign({}, DEF_OPTS.killer, { numbers: [5, 12, 18] }, opts), players: ['a', 'b', 'c'].map(id => ({ id, name: id })), darts: darts.map(([n, m]) => ({ n, m })) };
      return compute(g).sd.map(q => q.lives);
    }, [opts, darts]);
  const R = [0, 1];
  // A devient killer puis perd deux vies sur son propre numéro
  const blesse = [[5, 2], [5, 2], [5, 2]], tour = [R, R, R, R, R, R];
  expect(await vies({}, [...blesse, ...tour, [25, 1]])).toEqual([1, 3, 3]);
  expect(await vies({ vieBull: true }, [...blesse, ...tour, [25, 1], [25, 2]])).toEqual([2, 3, 3]); // une seule fois
  expect(await vies({ vieBull: true }, [[25, 2]])).toEqual([3, 3, 3]); // jamais plus qu'au départ, et pas gaspillé
  // A perd une vie, puis élimine B
  const elimine = [[5, 2], [5, 2], [12, 2], ...tour, [12, 2], [12, 2]];
  expect(await vies({}, elimine)).toEqual([2, 0, 3]);
  expect(await vies({ vieElim: true }, elimine)).toEqual([3, 0, 3]);
  // Une ancienne version, sans ces options, peut encore lancer une partie à distance
  expect(await page.evaluate(() => lireOpts('killer', { lives: 3, zone: false }))).toMatchObject({ vieBull: false, vieElim: false });
  // La touche « Bull » n'apparaît qu'avec l'option, et se grise quand elle ne sert à rien
  await page.evaluate(() => {
    DB.current = { id: 'p1', mode: 'killer', opts: { ...DEF_OPTS.killer, numbers: [5, 12], vieBull: true }, started: Date.now(), darts: [], players: ['Ana', 'Bob'].map((name, i) => ({ id: 'j' + i, name, color: COLORS[i] })) };
    UI.screen = 'game'; render();
  });
  await expect(page.locator('.pad .vie.dim')).toHaveCount(1);
  for (let i = 0; i < 2; i++) await page.click('.pad [data-n="5"]');
  await page.click('.pad .vie:not(.dim)');
  await expect(page.locator('.tile.cur .lives, .tile .lives').first()).toHaveAttribute('aria-label', '3 vies');
});

test('Killer : chaque vie perdue montre qui l’a prise', async ({ page }) => {
  await page.goto('/index.html');
  await page.evaluate(() => {
    const T = l => l.map(([n, m]) => ({ n, m })), R = [0, 1];
    // Ana devient killer et prend deux vies à Bob, Bob en prend une à Ana, Chloé s'en retire une
    DB.current = { id: 'p1', mode: 'killer', opts: { ...DEF_OPTS.killer, numbers: [5, 12, 18] }, started: Date.now(), darts: T([[5, 2], [12, 2], [12, 2], [12, 2], [5, 2], R, [18, 2], [18, 2], R]),
      players: ['Ana', 'Bob', 'Chloé'].map((name, i) => ({ id: 'j' + i, name, color: COLORS[i] })) };
    UI.screen = 'game'; render();
  });
  const vies = () => page.locator('.tile').evaluateAll(l => l.map(e => e.querySelectorAll('.lives i').length + (e.querySelector('.prises')?.textContent || '')));
  expect(await vies()).toEqual(['2B', '1AA', '2C']);
  await expect(page.locator('.tile .lives').nth(1)).toHaveAttribute('aria-label', '1 vie, vies prises par Ana, Ana');
  await page.click('.pad [data-n="12"]');
  await expect(page.locator('#toast, .toast').last()).toContainText('Bob est éliminé par Ana');
  for (let i = 0; i < 2; i++) await page.click('.pad [data-n="18"]');
  // Bilan en fin de partie, puis dans l'historique
  await expect(page.locator('.fin-partie .vols').first()).toHaveText(/A pris BBob ×3CChloé ×2/);
});
