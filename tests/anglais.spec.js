const { execFileSync } = require('child_process');
const { test, expect, connecter } = require('./outils.js');
const { creer } = require('../outils/anglais/traducteur.js');
const { construire } = require('../outils/anglais/construire.js');

test('anglais : chaque texte a sa traduction, et aucune ne traîne', () => {
  // Un texte ajouté ou changé en français : compléter outils/anglais/textes.json (voir LISEZMOI.md)
  expect(construire().problemes).toEqual([]);
});

test('anglais : le traducteur ne touche qu’aux textes affichés', () => {
  const t = creer({ 'Manche {0} sur {1}': 'Leg {0} of {1}', 'Encore {0} jours': '{0} {0|day|days} left', partie: 'game', 'Réussi !': 'Done!' }, [], { f: { sur: 'of' } });
  const js = s => t.javascript(s);
  expect(js("x='Manche '+a+' sur '+(b+1)")).toBe('x=`Leg ${a} of ${b+1}`');
  expect(js('x=`Encore ${n} jours`')).toBe('x=`${n} ${Number(n)===1?"day":"days"} left`');
  expect(js("plural(n,'partie');envoyer({t:'partie'});if(m==='partie')y")).toBe("plural(n,`game`);envoyer({t:'partie'});if(m==='partie')y");
  expect(js("h='<b title=\"Réussi !\">Réussi !</b>'")).toBe('h=`<b title="Done!">Done!</b>`');
  expect(js("function f(){return a+' sur '+b}function g(){return a+' sur '+b}")).toContain("function g(){return a+' sur '+b}");
  js("z='Pas prévu';z='contre '+nom");
  expect([...t.manquants.keys()]).toEqual(['{0} sur {1}', 'Pas prévu', 'contre {0}']);
});

const FRANCAIS = /[éèêàçùœ«»]|\b(les?|la|du|des|une?|et|ou|sur|pour|avec|dans|par|ton|tes|ta|partie|manche|joueurs?|cible|fl\.|coups?|victoires?|moy|vies?|triple|jeu|contre)\b| [:!?](\s|$)/i;
// Tout ce qui se lit ou s'entend sur l'écran
const lire = page =>
  page.evaluate(() => {
    const l = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) if (!w.currentNode.parentElement.closest('script,style')) l.push(w.currentNode.textContent.trim());
    document.querySelectorAll('[aria-label],[placeholder],[title]').forEach(e => l.push(e.getAttribute('aria-label') || '', e.getAttribute('placeholder') || '', e.title || ''));
    return [...new Set(l.filter(t => t && !/^Ton\b|Tiroir des Habitudes/.test(t)))]; // un « ton » vaut 100 aux fléchettes, le Tiroir garde son nom
  });

test.describe('anglais : à l’écran', () => {
  test.beforeAll(() => execFileSync('node', ['outils/anglais/construire.js']));
  test.beforeEach(({ page }) => page.goto('/dist-en/'));

  const semer = page =>
    page.evaluate(() => {
      const noms = ['Annie', 'Bob', 'Chloe', 'Dan'];
      DB.players = noms.map((name, i) => ({ id: 'j' + i, name, color: COLORS[i], upd: 1 }));
      let k = 0;
      for (const mode of Object.keys(MODES)) for (const duo of [2, 1]) {
        if (duo === 1 && mode === 'killer') continue;
        const opts = JSON.parse(JSON.stringify(DEF_OPTS[mode]));
        tirages(mode, opts, duo);
        if (mode === 'x01') { opts.legs = duo; opts.sets = duo; }
        const m = { id: 'm' + k++, mode, opts, players: DB.players.slice(0, duo).map(q => ({ ...q })), teams: null, darts: [], date: Date.now() - k * 36e5, started: 1 };
        for (let i = 0; i < 400; i++) {
          const S = compute(m); if (S.over) break;
          const q = S.sd[S.cur], n = [20, 19, 25, 0, 5, 1][i % 6];
          const f = mode === 'x01' && q.rem <= 170 ? hint(q.rem, 3 - S.turn.length, true) : null;
          m.darts.push(f ? { n: f[0].n, m: f[0].m } : mode === 'atc' ? { n: q.idx > 20 ? 25 : q.idx, m: 1 } : mode === 'killer' ? { n: S.thrower === 0 ? (q.killer ? S.sd[1].num : q.num) : 0, m: S.thrower === 0 ? 2 : 1 } : mode === 'gotcha' ? { n: Math.min(20, o(opts.but - q.score)), m: 1 } : mode === 'cricket' ? { n: numsDe(opts)[Math.floor(i / 7) % 7], m: 1 } : { n, m: n && i % 3 ? 2 : 1 });
        }
        function o(x) { return x > 0 ? x : 20; }
        const S = compute(m); m.winners = S.winners.length ? winnerIds(m, S) : ['j0'];
        DB.matches.push(m);
      }
      CACHE.clear(); save(); render();
    });
  // Passe par tous les écrans, et appelle f à chacun
  async function parcourir(page, f) {
    const va = async (nom, fn, arg) => { await page.evaluate(fn, arg); await page.waitForTimeout(30); await f(nom); };
    await f('accueil vide');
    await semer(page);
    const { modes, parties } = await page.evaluate(() => ({ modes: Object.keys(MODES), parties: DB.matches.map(m => m.id) }));
    for (const t of ['jouer', 'joueurs', 'historique', 'reglages']) await va('onglet-' + t, t => { UI.screen = null; UI.tab = t; render(); }, t);
    for (const m of parties) await va('partie-' + m, m => { UI.screen = 'match'; UI.matchId = m; render(); }, m);
    for (const x of ['profil', 'jeux', 'objectifs']) await va('fiche-' + x, x => { UI.screen = 'player'; UI.playerId = 'j0'; UI.fiche = x; render(); }, x);
    for (const m of modes) {
      await va('reglages-' + m, m => { UI.setup = { mode: m, opts: JSON.parse(JSON.stringify(DEF_OPTS[m])), sel: ['j0', 'j1'], starts: {} }; UI.screen = 'setup'; render(); }, m);
      await va('regles-' + m, m => { voirRegles(m); }, m);
      await page.evaluate(() => document.querySelectorAll('.overlay').forEach(x => x.remove()));
      await va('jeu-' + m, m => {
        const s = DB.matches.find(x => x.mode === m);
        DB.current = { ...s, id: 'c', darts: s.darts.slice(0, 4) }; UI.screen = 'game'; render();
      }, m);
      await va('fin-' + m, m => { DB.current.darts = DB.matches.find(x => x.mode === m).darts; render(); }, m);
      await page.evaluate(() => { DB.current = null; });
    }
    for (const [e, m] of [['trophees'], ['ardoise'], ['h2h'], ['tournois'], ['rejoindre']]) await va(e, e => { if (e === 'rejoindre') ouvrirRejoindre(); else { if (e === 'h2h') UI.h2h = ['j0', 'j1']; UI.screen = e; } render(); }, e);
    for (const format of ['ko', 'poule', 'mixte']) await va('tournoi-' + format, format => {
      const t = creerTournoi({ format, mode: 'x01', opts: { ...DEF_OPTS.x01, legs: 2 }, joueurs: [...DB.players, ...DB.players].map((p, i) => ({ id: 'z' + i, name: p.name + i, color: p.color })) });
      DB.tournois.unshift(t); UI.tournoiId = t.id; UI.screen = 'tournoi'; render();
    }, format);
    await va('tournoi-fini', () => { const t = DB.tournois[0]; let m; while ((m = t.matchs.find(jouable))) resultatMatch(t, m, m.a, [2, 1]); render(); });
    for (const i of [0, 1, 2]) {
      await va('titre-' + i, i => {
        const t = DB.tournois[i]; let m; while ((m = t.matchs.find(jouable))) resultatMatch(t, m, m.a, [2, 1]);
        document.querySelectorAll('.sacre').forEach(x => x.remove()); UI.tournoiId = t.id; UI.screen = 'tournoi'; render(); sacrer(t);
      }, i);
      await page.evaluate(() => document.querySelectorAll('.sacre').forEach(x => x.remove()));
    }
    await va('tournoi-nouveau', () => { UI.screen = 'tournois'; render(); document.querySelector('[data-act=tn-nouveau]').click(); });
    await va('installer', () => { UI.screen = null; render(); afficherInstall(); });
    await page.evaluate(() => document.querySelectorAll('.overlay').forEach(x => x.remove()));
    await va('accueil-compte', () => { showWelcome(); });
    await page.evaluate(() => document.querySelectorAll('.overlay').forEach(x => x.remove()));
    await va('trophee', () => { voirTrophee(TROPHEES[0][0]); });
    await page.evaluate(() => document.querySelectorAll('.overlay').forEach(x => x.remove()));
  }

  test('aucun mot français, et rien ne dépasse sur un petit téléphone', async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 360, height: 640 });
    await parcourir(page, async nom => {
      const l = await lire(page);
      expect.soft(l.filter(t => FRANCAIS.test(t)), nom).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), nom + ' : largeur').toBeLessThanOrEqual(360);
      expect.soft(await page.evaluate(() => [...document.querySelectorAll('.stat b')].filter(b => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().right > b.parentElement.getBoundingClientRect().right; }).map(b => b.textContent)), nom + ' : chiffres').toEqual([]);
      if (process.env.CAPTURES) await page.screenshot({ path: process.env.CAPTURES + '/' + nom + '.png', fullPage: true });
    });
  });

  test('le compte aussi est en anglais', async ({ page }) => {
    await connecter(page);
    await page.reload();
    await expect(page.locator('.overlay[data-k=nom]')).toContainText('Your player name');
    await page.click('.overlay[data-k=nom] [data-n=plus]');
    await page.click('[data-act=tab][data-k=reglages]');
    await expect(page.locator('[data-act=sync]')).toHaveText('Sync now');
    expect((await lire(page)).filter(t => FRANCAIS.test(t))).toEqual([]);
    await page.click('[data-act=acc-suppr]');
    await expect(page.locator('.sheet')).toContainText('Bodyweight Workouts');
    expect((await lire(page)).filter(t => FRANCAIS.test(t))).toEqual([]);
    await page.goto('/dist-en/confidentialite.html');
    expect((await lire(page)).filter(t => FRANCAIS.test(t))).toEqual([]);
  });

  test('score à la voix en anglais', async ({ page }) => {
    const r = await page.evaluate(() => {
      const v = { volee: true, cible: null }, f = (t, c = v) => { const r = lireVoix(t, c); return !r ? null : r.annuler ? 'undo' : r.total !== undefined ? r.total : r.darts.map(d => d.n ? 'SDT'[d.m - 1] + d.n : '0').join(' '); };
      const c = { volee: false, cible: { n: 7, m: 2 } };
      return [
        ['treble twenty, five, miss', f('treble twenty, five, miss')], ['one hundred and forty', f('one hundred and forty')], ['a hundred', f('a hundred')],
        ['one eighty', f('one eighty')], ['180', f('180')], ['twenty six', f('twenty-six')], ['no score', f('No score')], ['double top', f('double top')],
        ['bull', f('bull')], ['bullseye', f("bull's eye")], ['outer bull', f('outer bull')], ['three misses', f('three misses')], ['T20 T19 D18', f('T20 T19 D18')],
        ['two hundred', f('two hundred')], ['undo', f('undo')], ['hello there', f('see you later Bob')], ['double', f('double', c)], ['hit miss', f('hit, miss', c)],
      ];
    });
    expect(r).toEqual([
      ['treble twenty, five, miss', 'T20 S5 0'], ['one hundred and forty', 140], ['a hundred', 100],
      ['one eighty', 180], ['180', 180], ['twenty six', 26], ['no score', 0], ['double top', 'D20'],
      ['bull', 'S25'], ['bullseye', 'D25'], ['outer bull', 'S25'], ['three misses', '0 0 0'], ['T20 T19 D18', 'T20 T19 D18'],
      ['two hundred', null], ['undo', 'undo'], ['hello there', null], ['double', 'D7'], ['hit miss', 'D7 0'],
    ]);
  });

  test('annonces, dates et nombres à l’anglaise', async ({ page }) => {
    await semer(page);
    expect(await page.evaluate(() => [plural(0, 'game'), plural(1, 'game'), pct(1, 2), fmt(45.25, 1), nb(3000), LOCALE.slice(0, 2)])).toEqual(['0 games', '1 game', '50%', '45.3', '3,000', 'en']);
    const dit = await page.evaluate(() => {
      const g = { id: 'v', mode: 'x01', opts: { ...DEF_OPTS.x01, start: 101 }, players: DB.players.slice(0, 2), darts: [{ n: 20, m: 3 }, { n: 1, m: 1 }, { n: 0, m: 1 }, { n: 0, m: 1 }, { n: 0, m: 1 }, { n: 0, m: 1 }] };
      const a = announce(g, compute(g)); g.darts.push({ n: 20, m: 2 }); return [a, announce(g, compute(g))];
    });
    expect(dit).toEqual(['No score Annie, you require 40.', '40. Game shot, and the match, Annie!']);
  });
});
