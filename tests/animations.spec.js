const { test, expect } = require('./outils.js');

// Partout ailleurs les tests coupent les animations : ici on vérifie qu'elles jouent, puis qu'elles ne laissent rien derrière elles
test.use({ reducedMotion: 'no-preference' });
const ouvrir = async page => {
  await page.goto('/');
  await expect(page.locator('#ouverture')).toHaveCount(0);
};
const creer = async (page, noms) => {
  await page.locator('.tabs [data-k=joueurs]').click();
  for (const n of noms) {
    await page.locator('[data-act=addp]').click();
    await page.locator('#pn-new').fill(n);
    await page.locator('[data-act=savep]').click();
    await expect(page.locator('#plist')).toContainText(n);
  }
  await page.locator('.tabs [data-k=jouer]').click();
};
// Noms des animations en cours sur un élément juste après un geste
const joue = (page, geste, cible) =>
  page.evaluate(
    ([g, c]) => {
      document.querySelector(g).click();
      return new Promise(o =>
        requestAnimationFrame(() => requestAnimationFrame(() => o([...document.querySelectorAll(c)].flatMap(e => e.getAnimations().map(a => a.animationName || 'geste')))))
      );
    },
    [geste, cible]
  );

test('« À distance » monte à l’ouverture et redescend à la fermeture', async ({ page }) => {
  await ouvrir(page);
  expect(await joue(page, '[data-act=distance]', '.overlay .sheet')).toContain('feuilleIn');
  await page.waitForTimeout(450);
  await page.mouse.click(195, 20);
  await expect(page.locator('.overlay.part')).toHaveCount(1);
  await expect(page.locator('.overlay')).toHaveCount(0);
});
test('les règles et les messages sont animés aussi', async ({ page }) => {
  await ouvrir(page);
  await page.locator('[data-act=mode][data-k=x01]').click();
  await page.waitForTimeout(450);
  expect(await joue(page, '[data-act=regles]', '.overlay .sheet')).toContain('feuilleIn');
  await page.evaluate(() => toast('Bonjour', 300));
  await expect(page.locator('.toast.part')).toHaveCount(1);
  await expect(page.locator('.toast')).toBeHidden();
});
test('« Nouveau » joueur se déplie puis se replie, sans reste', async ({ page }) => {
  await ouvrir(page);
  await page.locator('.tabs [data-k=joueurs]').click();
  await page.waitForTimeout(350);
  const section = () => page.locator('.main>section.card');
  expect(await joue(page, '[data-act=addp]', '.main>section.card')).toContain('geste');
  await page.waitForTimeout(350);
  await expect(page.locator('#pn-new')).toBeFocused();
  await page.locator('[data-act=addp]').click();
  await expect(page.locator('.fantome')).toHaveCount(1);
  await expect(page.locator('#pn-new')).toHaveCount(0);
  await expect(page.locator('.fantome')).toHaveCount(0);
  await expect(section()).toHaveCount(0);
});
test('les réglages qui apparaissent se déplient, seuls eux bougent', async ({ page }) => {
  await ouvrir(page);
  await creer(page, ['Ana', 'Bob']);
  await page.locator('[data-act=mode][data-k=x01]').click();
  for (const id of await page.locator('[data-act=pick][aria-pressed=false]').evaluateAll(l => l.map(e => e.dataset.id))) await page.locator(`[data-act=pick][data-id="${id}"]`).click();
  await page.waitForTimeout(400);
  await page.locator('[data-act=tog][data-k=handicap]').click();
  await expect(page.locator('.stepper')).toHaveCount(2);
  await page.waitForTimeout(400);
  // « Jouer à distance » retire le handicap et le robot, mais la liste des joueurs ne bouge pas
  const bouge = await page.evaluate(() => {
    document.querySelector('[data-act=dist]').click();
    return { fantomes: document.querySelectorAll('.fantome').length, joueurs: document.querySelector('[data-bloc=joueurs]').getAnimations().length };
  });
  expect(bouge.fantomes).toBeGreaterThan(1);
  expect(bouge.joueurs).toBe(0);
  await expect(page.locator('.fantome')).toHaveCount(0);
  await expect(page.locator('[data-act=robot]')).toHaveCount(0);
});
test('la fin de partie monte une seule fois, puis redescend', async ({ page }) => {
  await ouvrir(page);
  await creer(page, ['Ana']);
  await page.evaluate(() => {
    const p = DB.players[0];
    DB.settings.input = 'visit';
    DB.current = { id: 'p1', mode: 'x01', opts: Object.assign({}, DEF_OPTS.x01, { start: 101, dOut: false }), players: [{ id: p.id, name: p.name, color: p.color }], teams: null, darts: [{ v: 41 }], started: Date.now() };
    UI.screen = 'game';
    render();
    submitVisit(60);
  });
  if (await page.locator('[data-act=vfin]').count()) {
    await expect(page.locator('.overlay.entre')).toHaveCount(1);
    await page.locator('[data-act=vfin]:enabled').last().click();
  }
  await expect(page.locator('[data-act=finish]')).toBeVisible();
  // Un nouveau dessin de l'écran ne rejoue pas l'ouverture
  await page.evaluate(() => render());
  expect(await page.locator('#app .overlay .sheet').evaluate(e => e.getAnimations().length)).toBe(0);
  await page.evaluate(() => document.querySelector('.fete')?.remove());
  await page.locator('#app [data-act=undo]').last().click();
  await expect(page.locator('.overlay.part')).toHaveCount(1);
  await expect(page.locator('.overlay')).toHaveCount(0);
});
test('« Comment ça monte ? » se déplie et se replie', async ({ page }) => {
  await ouvrir(page);
  await creer(page, ['Ana']);
  await page.locator('.tabs [data-k=joueurs]').click();
  await page.locator('#plist .prow').click();
  await page.waitForTimeout(500);
  const d = page.locator('details').first();
  expect(await joue(page, 'details summary', 'details')).toContain('geste');
  await expect(d).toHaveAttribute('open', '');
  await page.waitForTimeout(350);
  await d.locator('summary').click();
  await expect(d).not.toHaveAttribute('open', '');
});
test('victoire : l’enseigne porte le nom du gagnant, sa fléchette est à sa couleur, un appui la remonte', async ({ page }) => {
  await ouvrir(page);
  await page.evaluate(() => celebrer([{ nom: 'Ana & <Bob>', couleur: '#4a86d0' }], 'Finish · moy. 54,2'));
  await expect(page.locator('.fete-noms')).toHaveText('Ana & <Bob>');
  await expect(page.locator('.fete-ligne')).toHaveText('Finish · moy. 54,2');
  await expect(page.locator('.fete-cible .flechette')).toHaveCount(1);
  expect(await page.locator('.fete-cible .flechette').evaluate(e => e.style.getPropertyValue('--vol'))).toBe('#4a86d0');
  await page.locator('.fete').click({ position: { x: 10, y: 400 } });
  await expect(page.locator('.fete')).toHaveCount(0);
  // Égalité : une fléchette par gagnant, trois au plus
  await page.evaluate(() => celebrer(['Ana', 'Bob', 'Cléo', 'Dan'].map(nom => ({ nom, couleur: '#d9483b' })), ''));
  await expect(page.locator('.fete-titre')).toHaveText('Égalité !');
  await expect(page.locator('.fete-cible .flechette')).toHaveCount(3);
  await expect(page.locator('.fete-ligne')).toHaveCount(0);
});
test('tournoi gagné : l’ardoise raconte le parcours, un appui montre tout, « Continuer » ferme', async ({ page }) => {
  await ouvrir(page);
  await creer(page, ['Ana', 'Bob', 'Cléo', 'Dan']);
  await page.evaluate(() => {
    const t = creerTournoi({ format: 'ko', mode: 'x01', opts: Object.assign({}, DEF_OPTS.x01, { legs: 2 }), joueurs: DB.players.map(p => ({ id: p.id, name: p.name, color: p.color })) });
    DB.tournois.unshift(t);
    let n = 0;
    for (const m of t.matchs.filter(m => m.tour === 4)) resultatMatch(t, m, m.a, n++ ? [2, 0] : [2, 1]);
    UI.tournoiId = t.id; UI.screen = 'tournoi'; render();
  });
  // La finale est donnée à la main : elle n'a pas de score, mais la remise du titre s'ouvre
  await page.locator('[data-act=tn-forfait]').click();
  await page.locator('.overlay.open [data-j]').first().click();
  const s = page.locator('.sacre');
  await expect(s).toBeVisible();
  const nom = await page.evaluate(() => { const t = DB.tournois[0]; return joueurT(t, gagnantTournoi(t)).name; });
  await expect(s.locator('.fete-noms')).toHaveText(nom);
  await expect(s.locator('.ardoise li')).toHaveCount(2);
  await expect(s.locator('.ardoise li').last()).toContainText('Finale');
  await expect(s.locator('.ardoise li').last()).toContainText('✓');
  await expect(s.locator('.sacre-ch')).toContainText('2/2');
  await expect(s.locator('.sacre-ch')).toContainText('2 – 1');
  await s.locator('.fete-noms').click();
  expect(await s.locator('.sacre-act').evaluate(e => getComputedStyle(e).opacity)).toBe('1');
  await s.locator('[data-s=ok]').click();
  await expect(s).toHaveCount(0);
  await page.locator('[data-act=tn-sacre]').click();
  await expect(s).toBeVisible();
  // La touche « retour » du téléphone la ferme sans quitter le tournoi
  await page.waitForTimeout(200);
  await page.goBack();
  await expect(s).toHaveCount(0);
  await expect(page.locator('.champion')).toBeVisible();
});

test('un nom de gagnant trop long rétrécit au lieu d’être coupé', async ({ page }) => {
  // Sans animation, pour mesurer les mots à leur place définitive
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/index.html');
  await page.evaluate(() => document.fonts.ready);
  // Lignes occupées par chaque mot, et mots qui sortent de la place prévue
  const mesure = sel => page.locator(sel).evaluate(e => {
    const b = e.getBoundingClientRect(), mots = [...e.querySelectorAll('.mot-entier')];
    return { texte: e.textContent, sort: mots.filter(m => { const r = m.getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1 || r.height > parseFloat(getComputedStyle(e).fontSize) * 1.3; }).length, lignes: new Set(mots.map(m => m.offsetTop)).size };
  });
  for (const [nom, lignes] of [['Ana', 1], ['Maximilien', 1], ['WWWWWWWWWWWWWWWWWWWW', 1], ['Marie-Christine-Anna', 1], ['Jean Christophe', 2]]) {
    await page.evaluate(n => celebrer([{ nom: n, couleur: '#4a86d0' }], ''), nom);
    expect(await mesure('.fete-noms'), nom).toEqual({ texte: nom, sort: 0, lignes });
    // La fenêtre de fin affiche le même nom
    await page.evaluate(n => {
      DB.current = { id: 't', mode: 'x01', opts: { ...DEF_OPTS.x01, start: 101, dOut: false }, players: [{ id: 'a', name: n, color: '#4a86d0' }], teams: null, darts: [{ v: 101, k: 3 }], started: 1 };
      UI.screen = 'game'; render();
    }, nom);
    expect((await mesure('.fin-partie h2')).sort, nom).toBe(0);
  }
});

test('le verre garde le même aspect pendant le mouvement et à l’arrêt', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/index.html');
  // Relevé à chaque image de l'ouverture, une fois la fenêtre mesurée
  const vus = await page.evaluate(async () => {
    const f = ouvrirFond('<h2>Essai</h2>', 'Essai', 'essai'), s = f.firstElementChild, l = new Set();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (const fin = performance.now() + 800; performance.now() < fin; await new Promise(r => requestAnimationFrame(r))) { const c = getComputedStyle(s); l.add(c.backdropFilter + c.backgroundColor); }
    return [...l];
  });
  expect(vus).toHaveLength(1);
  expect(vus[0]).toContain('url(');
  // Derrière le voile de la victoire, rien n'est recalculé. Tout est revenu dès qu'elle s'en va
  await page.evaluate(() => celebrer([{ nom: 'Ana', couleur: '#4a86d0' }], ''));
  const menu = () => page.evaluate(() => getComputedStyle(document.querySelector('.tabs'), '::before').backdropFilter);
  await expect.poll(menu).toBe('none');
  await page.locator('.fete').click({ position: { x: 10, y: 400 } });
  await expect.poll(menu).toContain('url(');
  // Même retour quand le téléphone demande moins d'animations
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => celebrer([{ nom: 'Ana', couleur: '#4a86d0' }], ''));
  await expect.poll(menu).toBe('none');
  await page.locator('.fete').click({ position: { x: 10, y: 400 } });
  await expect.poll(menu).toContain('url(');
});
