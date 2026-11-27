// window.claude simulado para testes locais (Playwright). Banco em memória com as mesmas regras
// de nível do artifact (view < interact < admin < owner), IA com respostas fixas por tipo de pedido.
(function () {
  const cfg = window.__MOCK || {};
  const LV = { view: 0, interact: 1, admin: 2, owner: 3 };
  const me = LV[cfg.level || 'owner'];
  const rules = cfg.rules || [];
  const store = (window.__STORE = window.__STORE || new Map(Object.entries(cfg.seed || {})));
  const listeners = new Set();
  const ruleFor = (path) => { let best = { read: 'view', write: 'interact' }, len = -1; for (const r of rules) { const p = r.path; if ((p === '' || path === p || path.startsWith(p + '/')) && p.length > len) { best = { read: r.read || best.read, write: r.write || best.write }; len = p.length; } } return best; };
  const canRead = (p) => me >= LV[ruleFor(p).read];
  const canWrite = (p) => me >= LV[ruleFor(p).write];
  const err = (code) => Object.assign(new Error(code), { code });
  const snap = (path) => { const d = store.get(path); const ok = d !== undefined && canRead(path); return { id: path.split('/').pop(), exists: ok, data: () => (ok ? JSON.parse(JSON.stringify(d)) : undefined), metadata: { fromCache: false, hasPendingWrites: false } }; };
  const notify = () => setTimeout(() => listeners.forEach((f) => f()), 0);
  let seq = 0;
  function query(col, filt) {
    filt = filt || { w: [], o: null, l: 1000 };
    const run = () => {
      let docs = [...store.keys()].filter((k) => { const parts = k.split('/'); return parts.slice(0, -1).join('/') === col && canRead(k); }).map(snap);
      for (const [f, op, v] of filt.w) docs = docs.filter((d) => { const x = d.data()[f]; return op === '==' ? x === v : op === '<=' ? x <= v : op === '>=' ? x >= v : true; });
      if (filt.o) docs.sort((a, b) => { const x = a.data()[filt.o[0]], y = b.data()[filt.o[0]]; const r = x < y ? -1 : x > y ? 1 : 0; return filt.o[1] === 'desc' ? -r : r; }); else docs.sort((a, b) => (a.id < b.id ? -1 : 1));
      docs = docs.slice(0, filt.l);
      return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
    };
    return {
      path: col,
      where: (f, op, v) => query(col, { ...filt, w: filt.w.concat([[f, op, v]]) }),
      orderBy: (f, d) => query(col, { ...filt, o: [f, d || 'asc'] }),
      limit: (n) => query(col, { ...filt, l: n }),
      get: async () => run(),
      onSnapshot: (next) => { const f = () => next(run()); listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); },
      doc: (id) => docRef(col + '/' + (id || 'auto' + (++seq) + Math.random().toString(36).slice(2, 8))),
      add: async (data) => { const r = docRef(col + '/auto' + (++seq) + Math.random().toString(36).slice(2, 8)); await r.set(data); return r; },
    };
  }
  function docRef(path) {
    return {
      id: path.split('/').pop(), path,
      get: async () => snap(path),
      set: async (d) => { if (!canWrite(path)) throw err('invalid_argument'); const s = JSON.stringify(d); if (s.length > 262144) throw err('invalid_argument'); store.set(path, JSON.parse(s)); notify(); },
      update: async (d) => { if (!canWrite(path)) throw err('invalid_argument'); if (!store.has(path)) throw err('invalid_argument'); const deep = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) deep(a[k], v); else a[k] = v; } }; const cur = store.get(path); deep(cur, JSON.parse(JSON.stringify(d))); notify(); },
      delete: async () => { if (!canWrite(path)) throw err('invalid_argument'); store.delete(path); notify(); },
      onSnapshot: (next) => { const f = () => next(snap(path)); listeners.add(f); setTimeout(f, 0); return () => listeners.delete(f); },
      collection: (sub) => query(path + '/' + sub),
    };
  }
  const db = { doc: docRef, collection: (c) => query(c) };
  const user = {
    isOwner: async () => me >= 3, canEdit: async () => me >= 2, can: async (n) => (n === 'data.write' ? me >= LV[ruleFor('').write] : false),
    id: async () => 'u_teste' + (cfg.level || 'owner'), me: async () => ({ id: 'u_teste', name: 'Teste', isOwner: me >= 3, canEdit: me >= 2 }),
    profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { id: i, name: 'Pessoa ' + i.slice(-5) }])),
  };
  window.__DOWNLOADS = [];
  const downloads = { save: async ({ filename, data }) => { const size = data.byteLength || data.size || data.length || 0; let b64 = null; try { const u8 = data instanceof Uint8Array ? data : new Uint8Array(data instanceof ArrayBuffer ? data : await data.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); b64 = btoa(s); } catch (e) { /* */ } window.__DOWNLOADS.push({ filename, size, b64 }); return { status: 'saved' }; } };
  window.__PROMPTS = [];
  const sample = async (input) => ({ text: 'ok', truncated: false, modelTierApplied: 'default' });
  sample.json = async (input, opts) => { window.__PROMPTS.push({ input: String(input).slice(0, 4000), len: String(input).length, tier: opts && opts.modelTier, images: opts && opts.images ? opts.images.length : 0 }); if (opts && opts.onText) opts.onText({ text: '{', delta: '{' }); const fn = cfg.ia; const r = fn ? window[fn](String(input)) : {}; await new Promise((r2) => setTimeout(r2, 30)); if (r && r.__erro) throw err(r.__erro); return JSON.parse(JSON.stringify(r)); };
  sample.limits = async () => ({ maxPromptBytes: 262144, images: { maxCount: 5, maxInputBytes: 20e6, mediaTypes: ['image/jpeg', 'image/png'] } });
  const caps = { db, user, downloads, sample };
  window.claude = { use: async (n) => caps[n] || null };
})();
