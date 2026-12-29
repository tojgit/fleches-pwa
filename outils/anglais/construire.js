// Fabrique la version anglaise dans dist-en/ : node outils/anglais/construire.js
const fs = require('fs'),
  path = require('path');
const { creer } = require('./traducteur.js');
const RACINE = path.join(__dirname, '../..'),
  lire = f => fs.readFileSync(path.join(RACINE, f), 'utf8'),
  json = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));

function construire() {
  const { textes, mots, ignores } = json('textes.json'),
    page = json('page.json'),
    problemes = [];
  const remplacer = (s, liste, ou) => {
    for (const [fr, en] of liste) {
      if (!s.includes(fr)) problemes.push(ou + ', passage introuvable : ' + fr.slice(0, 90));
      s = s.split(fr).join(en);
    }
    return s;
  };

  // Tous les textes du code sont dans le dernier script de la page
  const source = lire('index.html'),
    a = source.lastIndexOf('<script>') + 8,
    b = source.lastIndexOf('</script>'),
    t = creer(textes, ignores, mots);
  const code = t.javascript(source.slice(a, b));
  for (const [k, lieux] of t.manquants) problemes.push('Texte sans traduction (' + [...lieux].join(', ') + ') : ' + k);
  for (const k of t.inutiles()) problemes.push('Traduction qui ne sert plus : ' + k);
  const index = remplacer(source.slice(0, a), page.index, 'index.html') + remplacer(code, page.script, 'script') + source.slice(b);

  const manifeste = { ...JSON.parse(lire('manifest.webmanifest')), ...page.manifeste };
  // La page de confidentialité est écrite à la main : sa date doit suivre celle de la page française
  const jour = lire('confidentialite.html').match(/Dernière mise à jour : ([^.]+)\./)[1],
    conf = fs.readFileSync(path.join(__dirname, 'confidentialite.html'), 'utf8');
  if (!conf.includes('<!-- D’après la version française du ' + jour + ' -->')) problemes.push('confidentialite.html : la page française a changé le ' + jour + ', reporter le changement en anglais');
  return { problemes, fichiers: { 'index.html': index, 'manifest.webmanifest': JSON.stringify(manifeste, null, 2) + '\n', 'confidentialite.html': conf } };
}

if (require.main === module) {
  const { problemes, fichiers } = construire();
  if (problemes.length) {
    console.error(problemes.join('\n'));
    process.exit(1);
  }
  const sortie = path.join(RACINE, 'dist-en');
  fs.rmSync(sortie, { recursive: true, force: true });
  fs.mkdirSync(sortie);
  for (const f of ['sw.js', 'icons', 'fonts', 'vendor']) fs.cpSync(path.join(RACINE, f), path.join(sortie, f), { recursive: true });
  for (const f in fichiers) fs.writeFileSync(path.join(sortie, f), fichiers[f]);
  console.log('Version anglaise prête dans dist-en/');
}
module.exports = { construire };
