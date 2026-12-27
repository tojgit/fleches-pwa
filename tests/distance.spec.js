const { test, expect } = require('./outils.js');
const FAUX = require('./faux-supabase.js');

// Relie plusieurs téléphones (un contexte de navigateur chacun), comme le ferait le serveur
function creerRelais() {
  const tel = [];
  const presence = async sujet => {
    const etat = Object.fromEntries(tel.filter(t => t.sujet === sujet && t.d && !t.coupe).map((t, i) => ['a' + i, [t.d]]));
    await Promise.all(tel.filter(t => t.sujet === sujet && !t.coupe).map(t => t.dire(sujet, { type: 'presence', etat })));
  };
  return {
    tel, presence,
    async ajouter(page) {
      const t = { page, sujet: null, d: null, coupe: false, dire: (s, m) => page.evaluate(([s, m]) => window.recevoirRelais && window.recevoirRelais(s, m), [s, m]).catch(() => {}) };
      tel.push(t);
      await page.exposeFunction('relais', async (quoi, sujet, x) => {
        if (t.coupe && quoi !== 'sortir') return false;
        if (quoi === 'entrer') t.sujet = sujet;
        if (quoi === 'sortir') { t.sujet = null; t.d = null; await presence(sujet); }
        if (quoi === 'presence') { t.d = x; await presence(sujet); }
        if (quoi === 'message') for (const a of tel) if (a !== t && a.sujet === sujet && !a.coupe) await a.dire(sujet, { type: 'broadcast', payload: x });
      });
      return t;
    },
  };
}
async function telephone(browser, relais, nom, id) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block', baseURL: 'http://127.0.0.1:8131' });
  const page = await ctx.newPage(), erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  await page.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: FAUX }));
  await page.addInitScript(([nom, id]) => {
    for (const k of ['welcome', 'install']) localStorage.setItem('fleches-' + k + '-reporte', String(Date.now()));
    if (!localStorage.getItem('fleches.v1')) localStorage.setItem('fleches.v1', JSON.stringify({ players: [{ id, name: nom, color: '#3f7fc4', upd: 1 }] }));
  }, [nom, id]);
  const lien = await relais.ajouter(page);
  return { page, erreurs, lien, ctx };
}
const etat = p => p.evaluate(() => DB.current && { id: DB.current.id, n: DB.current.darts.length, tour: DB.current.players[compute(DB.current).thrower].name });
const lancer = (p, n, m = 1) => p.evaluate(([n, m]) => { finRepos(); addDart(n, m); }, [n, m]);

// Ana invite, Bob rejoint par le lien, la partie démarre
async function partie(browser, opts = {}) {
  const relais = creerRelais();
  const a = await telephone(browser, relais, 'Ana', 'ana1'), b = await telephone(browser, relais, 'Bob', 'bob1');
  await a.page.goto('/');
  await a.page.click('[data-act=distance]'); await a.page.click('[data-d=inviter]');
  await a.page.evaluate(o => Object.assign(UI.setup.opts, o), opts);
  await a.page.click('[data-act=start]');
  const code = await a.page.textContent('.grand-code');
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  await expect(a.page.locator('[data-act=salon-lancer]')).toBeDisabled();
  await b.page.goto('/?rejoindre=' + code);
  await expect(b.page.locator('#code-partie')).toHaveValue(code);
  await b.page.click('[data-act=rejoindre]');
  await expect(a.page.locator('.main')).toContainText('Bob');
  await expect(b.page.locator('.main')).toContainText('Tu es dans la partie');
  await a.page.click('[data-act=salon-lancer]');
  await expect(b.page.locator('.game')).toBeVisible();
  return { relais, a, b, code };
}
const fin = async (...t) => { for (const x of t) { expect(x.erreurs).toEqual([]); await x.ctx.close(); } };

test('à distance : invitation, chacun note à son tour, fin et revanche', async ({ browser }) => {
  const { a, b } = await partie(browser, { start: 101, dOut: false });
  // Au tour d'Ana, le téléphone de Bob ne peut rien noter
  await expect(b.page.locator('.pad.repos')).toBeVisible();
  await expect(b.page.locator('.strip')).toContainText('Ana lance');
  await lancer(b.page, 20, 3);
  expect((await etat(b.page)).n).toBe(0);
  await lancer(a.page, 20); await lancer(a.page, 20); await lancer(a.page, 1);
  await expect.poll(() => etat(b.page)).toMatchObject({ n: 3, tour: 'Bob' });
  // Seul le téléphone qui a noté peut annuler
  await b.page.evaluate(() => undo());
  expect((await etat(b.page)).n).toBe(3);
  await a.page.evaluate(() => undo());
  await expect.poll(() => etat(b.page)).toMatchObject({ n: 2, tour: 'Ana' });
  await lancer(a.page, 1);
  await expect.poll(async () => (await etat(b.page)).tour).toBe('Bob');
  await lancer(b.page, 20, 3); await lancer(b.page, 20); await lancer(b.page, 1);
  await expect.poll(async () => (await etat(a.page)).tour).toBe('Ana');
  await lancer(a.page, 20, 3);
  await expect(b.page.locator('[aria-label="Fin de partie"]')).toContainText('Ana');
  // Ana enregistre et lance la revanche : la partie de Bob s'enregistre et la nouvelle s'ouvre, Bob commence
  await a.page.evaluate(() => document.querySelectorAll('.fete').forEach(f => f.remove()));
  await a.page.click('[data-act=rematch]');
  await expect.poll(() => etat(b.page)).toMatchObject({ n: 0, tour: 'Bob' });
  expect((await etat(a.page)).id).toBe((await etat(b.page)).id);
  const m = await b.page.evaluate(() => ({ n: DB.matches.length, g: DB.matches[0].winners, l: DB.matches[0].players.map(p => !!p.loin), r: Object.values(ardoise()).map(r => r.nom) }));
  expect(m).toMatchObject({ n: 1, g: ['ana1'], l: [true, false] });
  expect(m.r).not.toContain('Ana');
  await fin(a, b);
});

test('à distance : coupure, rechargement et reprise', async ({ browser }) => {
  const { a, b, relais } = await partie(browser);
  b.lien.coupe = true; await b.lien.dire(b.lien.sujet, { type: 'statut', statut: 'CHANNEL_ERROR' }); await relais.presence(a.lien.sujet);
  await expect(b.page.locator('.gt')).toContainText('Hors connexion');
  for (const n of [20, 5, 1]) await lancer(a.page, n);
  await expect(a.page.locator('.strip')).toContainText('En attente de Bob, hors ligne');
  expect((await etat(b.page)).n).toBe(0);
  b.lien.coupe = false; await b.page.evaluate(() => rebrancher());
  await expect.poll(() => etat(b.page)).toMatchObject({ n: 3, tour: 'Bob' });
  // Bob note sans réseau, puis ferme et rouvre l'appli
  b.lien.coupe = true;
  for (const n of [19, 7, 3]) await lancer(b.page, n);
  expect((await etat(a.page)).n).toBe(3);
  b.lien.coupe = false; await b.page.reload();
  await expect.poll(() => etat(a.page)).toMatchObject({ n: 6, tour: 'Ana' });
  await fin(a, b);
});

test('à distance : départ, on peut noter à la place de l’absent', async ({ browser }) => {
  const { a, b } = await partie(browser);
  await b.page.click('[data-act=pause]');
  await b.page.click('[data-act=abandon]'); await b.page.click('[data-act=abandon]');
  await a.page.click('[data-q=noter]');
  for (const n of [20, 5, 1, 19]) await lancer(a.page, n);
  expect(await etat(a.page)).toMatchObject({ n: 4, tour: 'Bob' });
  await fin(a, b);
});

test('à distance : invitation annulée, partie déjà commencée, code faux', async ({ browser }) => {
  const { a, b, relais, code } = await partie(browser);
  const c = await telephone(browser, relais, 'Cléo', 'cleo1');
  await c.page.goto('/');
  await c.page.click('[data-act=distance]'); await c.page.click('[data-d=code]');
  await c.page.fill('#code-partie', 'IO1');
  await c.page.click('[data-act=rejoindre]');
  await expect(c.page.locator('#toast')).toContainText('6 lettres');
  await c.page.fill('#code-partie', code.toLowerCase());
  await c.page.click('[data-act=rejoindre]');
  await expect(c.page.locator('.main')).toContainText('déjà commencé');
  await c.page.click('[data-act=salon-quitter]');
  await a.page.click('[data-act=pause]'); await a.page.click('[data-act=distance]'); await a.page.click('[data-d=inviter]'); await a.page.click('[data-act=start]');
  await c.page.evaluate(k => ouvrirRejoindre(k) || render(), await a.page.textContent('.grand-code'));
  await c.page.click('[data-act=rejoindre]');
  await expect(c.page.locator('.main')).toContainText('Tu es dans la partie');
  await a.page.click('[data-act=salon-quitter]');
  await expect(c.page.locator('#toast')).toContainText('annulée');
  expect(await a.page.evaluate(() => DB.pauses.length + (DB.current ? 1 : 0))).toBe(1);
  await fin(a, b, c);
});

test('à distance : ce qui arrive du réseau est vérifié', async ({ page }) => {
  await page.goto('/');
  const r = await page.evaluate(() => {
    const bon = { id: 'g1', rev: 2, mode: 'x01', opts: { ...DEF_OPTS.x01 }, players: [{ id: 'a', name: 'Ana', color: '#3f7fc4' }, { id: 'b', name: 'Bob', color: '#d9453a' }], darts: '20.3 v26.3' };
    const essai = x => !!lirePartie({ ...bon, ...x });
    return {
      bon: essai({}), jeu: essai({ mode: 'constructor' }), fleche: essai({ darts: '20.9' }), nan: essai({ darts: 'x' }), legs: essai({ opts: { ...bon.opts, legs: 1e9 } }),
      id: essai({ players: [{ ...bon.players[0], id: '"><img>' }, bon.players[1]] }), couleur: essai({ players: [{ ...bon.players[0], color: 'red;x' }, bon.players[1]] }),
      killer: essai({ mode: 'killer', opts: { ...DEF_OPTS.killer }, darts: '' }), jeux: Object.keys(MODES).filter(k => { const o = { ...DEF_OPTS[k] }; tirages(k, o, 2); return !essai({ mode: k, opts: o, darts: '' }); }),
    };
  });
  expect(r).toEqual({ bon: true, jeu: false, fleche: false, nan: false, legs: false, id: false, couleur: false, killer: false, jeux: [] });
});

test('voix : phrases comprises', async ({ page }) => {
  await page.goto('/');
  const lu = await page.evaluate(() => {
    const v = { volee: true, cible: null }, f = (t, c = v) => { const r = lireVoix(t, c); return !r ? null : r.annuler ? 'annuler' : r.total !== undefined ? r.total : r.darts.map(lab).join(' '); };
    return {
      total: ['cent quarante', '140', 'cent quatre-vingts', 'quatre-vingt-dix-sept', 'soixante et onze', 'total 15', '26'].map(t => f(t)),
      darts: ['triple vingt, cinq, raté', 'T20 T20 T19', 'double seize', 'triple 20 21', 'bull', 'double bull', 'bull 50', 'trois ratés', 'triple 20 et simple 5', '20', 'triple 25'].map(t => f(t)),
      rien: ['on va manger à 20 heures', 'triple', 'double 35', '200', ''].map(t => f(t)),
      annuler: f('Annuler'), cible: ['touché', 'raté', 'double', 'triple 7'].map(t => f(t, { volee: false, cible: { n: 7, m: 1 } })),
    };
  });
  const L = l => page.evaluate(l => l.map(v => v.map(([n, m]) => lab({ n, m })).join(' ')), l);
  expect(lu.total).toEqual([140, 140, 180, 97, 71, 15, 26]);
  expect(lu.darts).toEqual(await L([[[20, 3], [5, 1], [0, 1]], [[20, 3], [20, 3], [19, 3]], [[16, 2]], [[20, 3], [20, 1], [1, 1]], [[25, 1]], [[25, 2]], [[25, 2]], [[0, 1], [0, 1], [0, 1]], [[20, 3], [5, 1]], [[20, 1]], [[20, 3], [5, 1]]]));
  expect(lu.rien).toEqual([null, null, null, null, null]);
  expect(lu.annuler).toBe('annuler');
  expect(lu.cible).toEqual(await L([[[7, 1]], [[0, 1]], [[7, 2]], [[7, 3]]]));
});

test('voix : le micro note la volée et se tait pendant les annonces', async ({ page }) => {
  await page.addInitScript(() => {
    window.recos = [];
    window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { recos.push(this); } abort() { this.fini = true; this.onend && this.onend(); } };
    window.dire = t => { const r = recos[recos.length - 1]; r.onresult({ results: [[{ transcript: t }]] }); r.onend(); };
  });
  await page.goto('/');
  await page.evaluate(() => {
    DB.players = ['Ana', 'Bob'].map((name, i) => ({ id: 'j' + i, name, color: COLORS[i], upd: 1 }));
    DB.settings.micro = true; UI.setup = { mode: 'x01', opts: { ...DEF_OPTS.x01 }, sel: ['j0', 'j1'], starts: {} }; startGame();
  });
  await page.click('[data-act=micro]');
  await expect(page.locator('[data-act=micro]')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => dire('triple vingt, cinq, raté'));
  await expect.poll(() => page.evaluate(() => recos.length)).toBe(2);
  await page.evaluate(() => dire('tu veux une bière'));
  await expect(page.locator('#toast')).toContainText('Pas compris');
  await expect.poll(() => page.evaluate(() => recos.length)).toBe(3);
  await page.evaluate(() => dire('cent quarante'));
  expect(await page.evaluate(() => compute(DB.current).sd.map(q => q.rem))).toEqual([436, 361]);
  await page.evaluate(() => { speechSynthesis.speak = () => {}; DB.settings.voice = true; say('Essai'); });
  expect(await page.evaluate(() => micro.parle && !micro.reco)).toBe(true);
  await page.click('[data-act=pause]');
  expect(await page.evaluate(() => micro)).toBe(null);
});
