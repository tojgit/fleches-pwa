// Faux client Supabase, servi à la place de vendor/supabase.js. Le « serveur » est gardé dans localStorage['faux-sb'].
module.exports = `
const lire = () => JSON.parse(localStorage.getItem('faux-sb') || '{"lignes":[]}');
const ecrire = d => localStorage.setItem('faux-sb', JSON.stringify(d));
const ecoute = [];
const cle = r => [r.user_id, r.kind, r.id].join('|');
function table(nom) {
  const filtres = []; let un = false;
  const executer = () => {
    if (!nom.endsWith('_donnees')) return { data: un ? null : [], error: null };
    const l = lire().lignes.filter(r => r.table === nom && filtres.every(([c, v]) => r[c] === v));
    return { data: un ? l[0] || null : l, error: null };
  };
  const q = {
    select: () => q, order: () => q, range: () => q, limit: () => q,
    eq: (c, v) => (filtres.push([c, v]), q), maybeSingle: () => ((un = true), q),
    update: () => q,
    upsert: async rows => {
      const d = lire();
      for (const r of [].concat(rows)) {
        const n = { ...r, table: nom }, i = d.lignes.findIndex(x => x.table === nom && cle(x) === cle(n));
        if (i >= 0) d.lignes[i] = n; else d.lignes.push(n);
      }
      ecrire(d); return { error: null };
    },
    then: (a, b) => Promise.resolve(executer()).then(a, b),
  };
  return q;
}
// Canal temps réel : les messages passent par le test (window.relais), qui relie les téléphones entre eux
const canaux = {};
window.recevoirRelais = (sujet, m) => { const c = canaux[sujet]; if (c) c.recu(m); };
function canal(sujet) {
  const f = { broadcast: [], presence: [] }; let etat = {}, rappel = null;
  const c = {
    recu: m => {
      if (m.type === 'presence') { etat = m.etat; f.presence.forEach(g => g()); }
      else if (m.type === 'statut') rappel && rappel(m.statut);
      else f.broadcast.forEach(g => g({ payload: m.payload }));
    },
    on: (type, _, g) => (f[type].push(g), c),
    subscribe: g => { rappel = g; canaux[sujet] = c; Promise.resolve(window.relais && window.relais('entrer', sujet)).then(ok => ok !== false && canaux[sujet] === c && g('SUBSCRIBED')); return c; },
    track: async d => { if (window.relais) window.relais('presence', sujet, d); },
    send: async m => { if (window.relais) window.relais('message', sujet, JSON.parse(JSON.stringify(m.payload))); return 'ok'; },
    presenceState: () => etat,
    quitter: async () => { if (canaux[sujet] === c) delete canaux[sujet]; if (window.relais) await window.relais('sortir', sujet); },
  };
  return c;
}
export const createClient = () => ({
  channel: canal,
  removeChannel: c => c.quitter(),
  from: table,
  rpc: async nom => {
    if (nom === 'delete_my_account') { const d = lire(); ecrire({ lignes: [], session: null, supprime: true }); return { error: null }; }
    if (nom.endsWith('_amis')) return { data: { profils: [], parties: [] }, error: null };
    return { data: 'ABCD1234', error: null };
  },
  auth: {
    getSession: async () => ({ data: { session: lire().session || null } }),
    onAuthStateChange: f => { ecoute.push(f); },
    signInWithOtp: async () => { const d = lire(); d.envois = (d.envois || 0) + 1; ecrire(d); return { error: null }; },
    signInWithPassword: async ({ email, password }) => {
      if (password !== 'essai-demo') return { error: { code: 'invalid_credentials', message: 'invalid' } };
      const d = lire(); d.session = { user: { id: 'u1', email } }; ecrire(d);
      ecoute.forEach(f => f('SIGNED_IN', d.session)); return { error: null };
    },
    verifyOtp: async ({ email, token }) => {
      if (token !== '123456') return { error: { code: 'otp_expired', message: 'expired' } };
      const d = lire(); d.session = { user: { id: 'u1', email } }; ecrire(d);
      ecoute.forEach(f => f('SIGNED_IN', d.session)); return { error: null };
    },
    signOut: async () => { const d = lire(); d.session = null; ecrire(d); ecoute.forEach(f => f('SIGNED_OUT', null)); return { error: null }; },
  },
});
`;
