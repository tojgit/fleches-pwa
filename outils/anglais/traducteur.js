// Lit le JavaScript et le HTML de l'appli, repère les textes affichés et les remplace par leur traduction.
// Le code français n'est jamais modifié : la version anglaise est fabriquée à part (voir LISEZMOI.md).
//
// Un texte est repéré par sa forme française, avec {0}, {1}… à la place de ce que l'appli y insère :
//   `Manche ${n} sur ${t}`  →  "Manche {0} sur {1}"
// Dans la traduction, {0|leg|legs} choisit le singulier ou le pluriel d'après la valeur de {0}.
const acorn = require('acorn');

const ATTRIBUTS = /\b(aria-label|aria-description|placeholder|title|alt)="([^"]*)"/g;
const TROU = /\uE000(\d+)\uE001/g; // ce que l'appli insère, pendant le découpage
const trou = i => '\uE000' + i + '\uE001';

const lettres = s => /[A-Za-zÀ-ÿœŒ]{2,}/.test(s.replace(TROU, ' ').replace(/&\w+;/g, ' '));
// Un texte sans balise autour peut être un identifiant : il faut un indice de plus
const phrase = s => {
  const t = s.replace(TROU, ' ').trim();
  if (!lettres(t)) return false;
  if (/^(https?:|\.{0,2}\/|[#.\[@]|data:|--|rgba?\(|M[\d-])/.test(t) || /[{}]|=>|;\s*$|:\s*(var|calc)\(/.test(t)) return false;
  if (/^[\w.#:>-]+(,[\w.#:>-]+)+$/.test(t) && /[.#]/.test(t)) return false; // liste de sélecteurs CSS
  return /[À-ÿœŒ’«»…]/.test(t) || /^[A-Z][a-z]+/.test(t) || /[a-z]{2,}[ ,.!?:]+[a-z]{2,}/i.test(t);
};

// Découpe « texte <b>…</b> texte » : rend une liste de morceaux, avec ceux à traduire repérés
function decouper(s) {
  const sorties = [],
    balises = /<\/?[a-z][^<>]*>|<!--[\s\S]*?-->/gi.test(s);
  const attributs = t => {
    let fin = 0;
    for (const m of t.matchAll(ATTRIBUTS)) {
      const debut = m.index + m[0].length - 1 - m[2].length;
      sorties.push({ brut: t.slice(fin, debut) }, { texte: m[2], attribut: true });
      fin = debut + m[2].length;
    }
    sorties.push({ brut: t.slice(fin) });
  };
  // Un fragment peut commencer au milieu d'une balise ou s'y arrêter
  let i = 0;
  const premier = s.search(/[<>]/);
  if (premier >= 0 && s[premier] === '>' && /["=]/.test(s.slice(0, premier))) {
    attributs(s.slice(0, premier + 1));
    i = premier + 1;
  } else if (premier < 0 && /=["']/.test(s)) {
    attributs(s);
    return sorties;
  }
  while (i < s.length) {
    const o = s.slice(i).search(/<[\/a-z!]/i),
      debut = o < 0 ? s.length : i + o;
    if (debut > i) sorties.push({ texte: s.slice(i, debut), balises });
    if (debut >= s.length) break;
    const f = s.indexOf('>', debut),
      fin = f < 0 ? s.length : f + 1;
    attributs(s.slice(debut, fin));
    i = fin;
  }
  return sorties;
}

// textes : { "français": "anglais" } ou { "français": { "*": …, "nomDeFonction": … } }
// mots : { "nomDeFonction": { "fl.": "darts" } }. Un mot seul en minuscules peut être un identifiant du code : on dit où il s'affiche.
function creer(textes, ignores = [], mots = {}) {
  const ignore = new Set(ignores),
    vus = new Set(),
    manquants = new Map(),
    douteux = new Map(),
    motsVus = new Set(),
    connus = new Set(Object.keys(textes));

  const chercher = (cle, lieu) => {
    if (!connus.has(cle)) return undefined;
    vus.add(cle);
    const v = textes[cle];
    if (typeof v === 'string') return v;
    return lieu in v ? v[lieu] : v['*'];
  };

  // Traduit une suite de texte et de trous. ecrire(i) donne le code du trou i, formes(i, un, plusieurs) celui d'un pluriel.
  function rendre(s, lieu, ecrireTexte, ecrire, formes, sur) {
    let change = false;
    const morceaux = decouper(s).map(m => {
      if (m.brut !== undefined) return { suite: m.brut };
      const [, av, coeur, ap] = m.texte.match(/^(\s*)([\s\S]*?)(\s*)$/),
        ordre = [],
        cle = coeur.replace(TROU, (_, i) => '{' + (ordre.push(+i) - 1) + '}').replace(/\s*\n\s*/g, ' ');
      // Un mot collé à une espace ('contre '+nom) complète presque toujours une phrase affichée
      const colle = /^(\{\d\} )*[a-zà-ÿ’']+( \{\d\})*$/.test(cle) && (av || ap || cle.includes(' '));
      const visible = m.attribut || m.balises || sur ? lettres(coeur) : colle || phrase(coeur);
      const mot = sur || !mots[lieu] ? undefined : mots[lieu][cle];
      if (mot !== undefined) motsVus.add(lieu + ' : ' + cle);
      if (!coeur || (mot === undefined && ignore.has(cle))) return { suite: m.texte };
      if (!visible && mot === undefined) {
        if (lettres(coeur) || /[À-ÿ»«]| [:!?%]/.test(coeur.replace(TROU, 'x'))) douteux.set(cle, (douteux.get(cle) || new Set()).add(lieu));
        return { suite: m.texte };
      }
      const t = mot !== undefined ? mot : chercher(cle, lieu);
      if (t === undefined) {
        if (!manquants.has(cle)) manquants.set(cle, new Set());
        manquants.get(cle).add(lieu);
        return { suite: m.texte };
      }
      change = true;
      // L’anglais ne met pas d’espace avant « : » ou « % »
      return { traduit: t, ordre, av: /^[:%,.!?]/.test(t) ? '' : av, ap };
    });
    const lire = suite => suite.split(/(\uE000\d+\uE001)/).map(x => (x[0] === '\uE000' ? ecrire(+x.slice(1, -1)) : ecrireTexte(x)));
    const code = morceaux
      .flatMap(m =>
        m.suite !== undefined
          ? lire(m.suite)
          : [
              ecrireTexte(m.av),
              ...m.traduit.split(/(\{\d+(?:\|[^{}|]*\|[^{}|]*)?\})/).map(x => {
                const f = x.match(/^\{(\d+)(?:\|([^{}|]*)\|([^{}|]*))?\}$/);
                if (!f) return ecrireTexte(x);
                if (!(f[1] in m.ordre)) throw new Error('{' + f[1] + '} n’existe pas dans : ' + m.traduit);
                return f[2] === undefined ? ecrire(m.ordre[f[1]]) : formes(m.ordre[f[1]], f[2], f[3]);
              }),
              ecrireTexte(m.ap),
            ]
      )
      .join('');
    return { change, code };
  }

  function javascript(source) {
    const arbre = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
    const estTexte = n => (n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral';
    // a + b + 'c' + d : les additions avant le premier texte restent ensemble
    function aplatir(n) {
      if (n.type !== 'BinaryExpression' || n.operator !== '+') return null;
      const l = [];
      let x = n;
      while (x.type === 'BinaryExpression' && x.operator === '+' && (x === n || source[x.start - 1] !== '(' || !entoure(x))) {
        l.unshift(x.right);
        x = x.left;
      }
      l.unshift(x);
      const k = l.findIndex(estTexte);
      if (k < 0) return null;
      if (k > 1) {
        // Avec ses parenthèses éventuelles aux deux bouts
        const der = l[k - 1],
          start = entoure(l[0]) ? source.lastIndexOf('(', l[0].start - 1) : l[0].start,
          end = entoure(der) ? source.indexOf(')', der.end) + 1 : der.end;
        l.splice(0, k, { type: 'Morceau', start, end, enfants: l.slice(0, k) });
      }
      return l;
    }
    const entoure = x => /\(\s*$/.test(source.slice(Math.max(0, x.start - 5), x.start)) && /^\s*\)/.test(source.slice(x.end, x.end + 5));

    // Rend le code d'un nœud, traductions comprises
    function code(n, lieu) {
      const modifs = [];
      visiter(n, lieu, modifs);
      return appliquer(n.start, n.end, modifs);
    }
    function appliquer(a, b, modifs) {
      let s = '',
        i = a;
      for (const m of modifs.sort((x, y) => x.start - y.start)) {
        s += source.slice(i, m.start) + m.code;
        i = m.end;
      }
      return s + source.slice(i, b);
    }
    function texte(n, morceaux, lieu, modifs, sur) {
      let s = '';
      const trous = [];
      const ajouter = x => {
        if (x.type === 'Literal' && typeof x.value === 'string') s += x.value;
        else if (x.type === 'TemplateLiteral')
          x.quasis.forEach((q, i) => {
            s += q.value.cooked;
            if (x.expressions[i]) s += trou(trous.push(x.expressions[i]) - 1);
          });
        else s += trou(trous.push(x) - 1);
      };
      morceaux.forEach(ajouter);
      const echap = t => t.replace(/[\\`]|\$\{/g, '\\$&').replace(/\u2028|\u2029/g, ' ');
      const lireTrou = i => (trous[i].type === 'Morceau' ? appliquer(trous[i].start, trous[i].end, trous[i].enfants.flatMap(e => { const m = []; visiter(e, lieu, m); return m; })) : code(trous[i], lieu));
      const r = rendre(
        s,
        lieu,
        echap,
        i => '${' + lireTrou(i) + '}',
        (i, un, plus) => '${Number(' + lireTrou(i) + ')===1?' + JSON.stringify(un) + ':' + JSON.stringify(plus) + '}',
        sur
      );
      if (r.change) modifs.push({ start: n.start, end: n.end, code: '`' + r.code + '`' });
      else trous.forEach(t => (t.type === 'Morceau' ? t.enfants.forEach(e => visiter(e, lieu, modifs)) : visiter(t, lieu, modifs)));
    }
    function visiter(n, lieu, modifs) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(x => visiter(x, lieu, modifs));
      if (!n.type) return;
      if (n.type === 'FunctionDeclaration' && n.id) lieu = n.id.name;
      if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && lieu === '') lieu = n.id.name;
      if (n.type === 'Property' && !n.computed) return visiter(n.value, lieu, modifs);
      if (n.type === 'TaggedTemplateExpression') return;
      if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) return [n.left, n.right].filter(x => !estTexte(x)).forEach(x => visiter(x, lieu, modifs));
      if (n.type === 'CallExpression' && n.callee.name === 'plural' && n.arguments.length === 2 && estTexte(n.arguments[1])) {
        visiter(n.arguments[0], lieu, modifs);
        return texte(n.arguments[1], [n.arguments[1]], lieu, modifs, true);
      }
      if (estTexte(n)) return texte(n, [n], lieu, modifs);
      const l = aplatir(n);
      if (l) return texte(n, l, lieu, modifs);
      for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end') visiter(n[k], lieu, modifs);
    }
    const modifs = [];
    visiter(arbre.body, '', modifs);
    const sortie = appliquer(0, source.length, modifs);
    acorn.parse(sortie, { ecmaVersion: 'latest', sourceType: 'script' }); // s'arrête si le résultat n'est pas du code valable
    return sortie;
  }

  // Partie fixe de la page : pas de trous, pas de code
  const html = (s, lieu = 'page') => rendre(s, lieu, x => x, () => '', () => '', true).code;

  const inutiles = () => [
    ...[...connus].filter(k => !vus.has(k)),
    ...Object.entries(mots).flatMap(([l, o]) => Object.keys(o).map(k => l + ' : ' + k)).filter(k => !motsVus.has(k)),
  ];
  return { javascript, html, manquants, douteux, inutiles };
}
module.exports = { creer };
