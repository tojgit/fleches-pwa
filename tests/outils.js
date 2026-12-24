const { test: base, expect } = require('@playwright/test');
const FAUX = require('./faux-supabase.js');
const PREFIXE = 'fleches';

// Chaque test part d'une appli sans fenêtre d'accueil, avec le faux serveur et sans erreur de page
const test = base.extend({
  page: async ({ page }, use) => {
    const erreurs = [];
    page.on('pageerror', e => erreurs.push(e.message));
    await page.route('**/vendor/supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: FAUX }));
    await page.addInitScript(p => {
      for (const k of ['welcome', 'install']) localStorage.setItem(p + '-' + k + '-reporte', String(Date.now()));
    }, PREFIXE);
    await use(page);
    expect(erreurs).toEqual([]);
  },
});
const connecter = page =>
  page.addInitScript(() => {
    const d = JSON.parse(localStorage.getItem('faux-sb') || '{"lignes":[]}');
    if (d.supprime || d.session) return;
    localStorage.setItem('faux-sb', JSON.stringify({ ...d, session: { user: { id: 'u1', email: 'essai@exemple.fr' } } }));
  });
module.exports = { test, expect, connecter };
