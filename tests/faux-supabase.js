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
export const createClient = () => ({
  from: table,
  rpc: async nom => {
    if (nom === 'delete_my_account') { const d = lire(); ecrire({ lignes: [], session: null, supprime: true }); return { error: null }; }
    if (nom.endsWith('_amis')) return { data: { profils: [], parties: [] }, error: null };
    return { data: 'ABCD1234', error: null };
  },
  auth: {
    getSession: async () => ({ data: { session: lire().session || null } }),
    onAuthStateChange: f => { ecoute.push(f); },
    signInWithOtp: async () => ({ error: null }),
    verifyOtp: async ({ email, token }) => {
      if (token !== '123456') return { error: { code: 'otp_expired', message: 'expired' } };
      const d = lire(); d.session = { user: { id: 'u1', email } }; ecrire(d);
      ecoute.forEach(f => f('SIGNED_IN', d.session)); return { error: null };
    },
    signOut: async () => { const d = lire(); d.session = null; ecrire(d); ecoute.forEach(f => f('SIGNED_OUT', null)); return { error: null }; },
  },
});
`;
