/* kit.js — utilidades de interface e de plataforma compartilhadas pelos apps. */
(function (root) {
  'use strict';
  const K = {};

  // ------------------------------------------------------------------ DOM
  // Dados nunca viram HTML: tudo entra como texto.
  K.h = function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'disabled') el.disabled = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c instanceof Node ? c : document.createTextNode(String(c))); }
    return el;
  };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    painel: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
    cronograma: 'M4 6h16M4 12h10M4 18h7',
    lancar: 'M12 5v14M5 12h14',
    diario: 'M6 3h9l5 5v13H6zM14 3v6h6M9 13h7M9 17h5',
    config: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
    share: 'M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13',
    quadro: 'M4 4h5v16H4zM10 4h5v10h-5zM16 4h4v13h-4z',
    lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    modelo: 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6M8 13h8M8 17h8',
    empresa: 'M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 17h1M14 17h1',
    obra: 'M2 20h20M5 20V9l7-5 7 5v11M10 20v-6h4v6',
    upload: 'M12 16V4M7 9l5-5 5 5M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3',
    download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
    menu: 'M3 6h18M3 12h18M3 18h18',
    x: 'M6 6l12 12M18 6L6 18',
    check: 'M5 12l5 5L20 7',
    alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
    info: 'M12 16v-4M12 8h.01M12 22a10 10 0 100-20 10 10 0 000 20z',
    file: 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6',
    spark: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z',
    eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 100-6 3 3 0 000 6z',
    trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6',
    plus: 'M12 5v14M5 12h14',
    back: 'M15 18l-6-6 6-6',
    refresh: 'M21 12a9 9 0 11-3-6.7L21 8M21 3v5h-5',
    calendar: 'M3 9h18M7 3v4M17 3v4M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z',
  };
  K.icon = function icon(name, cls) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICONS[name] || ICONS.info); s.append(p);
    return s;
  };
  // Ícone de status estilo Linear: círculo vazio, meio, cheio, check, x.
  K.statusIcon = function (kind, color) {
    const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 14 14'); s.setAttribute('class', 'status-ico'); s.setAttribute('aria-hidden', 'true');
    const c = document.createElementNS(SVGNS, 'circle'); c.setAttribute('cx', 7); c.setAttribute('cy', 7); c.setAttribute('r', 5.5); c.setAttribute('fill', 'none'); c.setAttribute('stroke', color); c.setAttribute('stroke-width', 1.6);
    if (kind === 'dash') c.setAttribute('stroke-dasharray', '2.2 2');
    s.append(c);
    if (kind === 'half' || kind === 'three') {
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', kind === 'half' ? 'M7 3.2A3.8 3.8 0 017 10.8z' : 'M7 3.2A3.8 3.8 0 117 10.8 3.8 3.8 0 013.2 7H7z'); p.setAttribute('fill', color); s.append(p);
    }
    if (kind === 'done' || kind === 'no') {
      c.setAttribute('fill', color);
      const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', kind === 'done' ? 'M4.6 7.2l1.7 1.7 3.2-3.4' : 'M5 5l4 4M9 5l-4 4'); p.setAttribute('stroke', 'var(--surface)'); p.setAttribute('stroke-width', 1.6); p.setAttribute('fill', 'none'); p.setAttribute('stroke-linecap', 'round'); s.append(p);
    }
    return s;
  };

  // ------------------------------------------------------------- formatos
  K.today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  K.br = (s) => (typeof s === 'string' && s.length >= 10 ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—');
  K.dm = (s) => (typeof s === 'string' && s.length >= 10 ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  K.num = (v, d = 1) => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  K.pct = (v, d = 1) => (v == null || isNaN(v) ? '—' : K.num(v, d) + '%');
  K.pp = (v) => (v == null || isNaN(v) ? '—' : (v > 0.04 ? '+' : v < -0.04 ? '−' : '') + K.num(Math.abs(v)) + ' p.p.');
  K.brl = (v) => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
  K.quando = (isoTs) => { if (!isoTs) return ''; const d = new Date(isoTs); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  K.parseNum = (s) => { if (typeof s === 'number') return s; if (s == null) return NaN; const t = String(s).replace(/R\$\s?/i, '').trim(); if (/^-?[\d.]+,\d+$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.')); if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, '')); return Number(t.replace(',', '.')); };
  K.slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
  K.sitKind = (s) => (/Atrasad/.test(s) ? 'bad' : /Atenção|Abaixo/.test(s) ? 'warn' : /Em dia|No prazo|Concluíd|Adiantad/.test(s) ? 'ok' : '');
  K.pill = (txt, kind) => K.h('span', { class: 'pill ' + (kind == null ? K.sitKind(txt) : kind) }, txt);

  // ------------------------------------------------------- cor da empresa
  // Nada de marca no código: cada empresa escolhe a cor no cadastro. Contraste conferido em claro e escuro.
  const CORES = {
    indigo: { nome: 'Índigo', claro: ['#5e6ad2', '#4b57c2', '#4350b8', '#eceefc', '#ffffff'], escuro: ['#7c86ea', '#8f98ef', '#a9b0f5', '#252848', '#0f1020'] },
    azul: { nome: 'Azul', claro: ['#2f6fdc', '#245ec2', '#1f55b3', '#e6effc', '#ffffff'], escuro: ['#5b93f0', '#74a4f3', '#9cbff7', '#1b2a45', '#0b1220'] },
    petroleo: { nome: 'Verde-azulado', claro: ['#14857a', '#0f7067', '#0e6a61', '#e2f3f1', '#ffffff'], escuro: ['#34b3a5', '#4cc2b5', '#7dd6cc', '#143330', '#06201d'] },
    grafite: { nome: 'Grafite', claro: ['#3a3a38', '#262625', '#262625', '#ecebe8', '#ffffff'], escuro: ['#d6d5d1', '#ecebe7', '#ecebe7', '#2a2a28', '#131312'] },
    dourado: { nome: 'Dourado', claro: ['#e9d439', '#c9a800', '#6f6100', '#faf5cf', '#231f20'], escuro: ['#e9d439', '#e9d439', '#e9d439', '#35311a', '#231f20'] },
  };
  K.CORES = CORES;
  K.aplicarCor = (chave) => {
    const c = CORES[chave] || CORES.indigo;
    const v = (a) => '--accent: ' + a[0] + '; --accent-2: ' + a[1] + '; --accent-ink: ' + a[2] + '; --accent-soft: ' + a[3] + '; --on-accent: ' + a[4] + ';';
    let el = document.getElementById('cor-empresa');
    if (!el) { el = document.createElement('style'); el.id = 'cor-empresa'; document.head.append(el); }
    el.textContent = ':root { ' + v(c.claro) + ' }\n@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ' + v(c.escuro) + ' } }\n:root[data-theme="dark"] { ' + v(c.escuro) + ' }';
  };
  K.seletorCor = (id, valor) => { const s = K.h('select', { class: 'input', id }); for (const [k, c] of Object.entries(CORES)) s.append(K.h('option', { value: k }, c.nome)); s.value = CORES[valor] ? valor : 'indigo'; return s; };
  // PDFs: cabeçalho grafite e tabela cinza, sem cor de marca.
  K.PDF = { faixa: [38, 38, 37], faixaTxt: [255, 255, 255], cab: [232, 231, 227], cabTxt: [29, 28, 26] };

  // ------------------------------------------------------------- avisos
  let toastWrap;
  K.toast = (msg, kind) => {
    if (!toastWrap) { toastWrap = K.h('div', { class: 'toast-wrap', role: 'status', 'aria-live': 'polite' }); document.body.append(toastWrap); }
    const t = K.h('div', { class: 'toast ' + (kind || '') }, msg); toastWrap.append(t);
    setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3200);
  };
  K.modal = ({ title, body, actions, onClose, wide }) => {
    const scrim = K.h('div', { class: 'scrim modal-scrim' });
    const box = K.h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: wide ? { width: 'min(820px, calc(100% - 24px))' } : null });
    const close = (v) => { scrim.remove(); box.remove(); document.removeEventListener('keydown', esc); onClose && onClose(v); };
    const esc = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', esc);
    scrim.addEventListener('click', () => close(null));
    const acts = (actions || []).map((a) => K.h('button', { class: 'btn ' + (a.kind || ''), type: 'button', id: a.id, onclick: async () => { if (a.onClick) { const r = await a.onClick(close); if (r === false) return; } if (!a.keep) close(a.value); } }, a.label));
    box.append(K.h('div', { class: 'row between' }, K.h('h2', null, title), K.h('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': 'Fechar', onclick: () => close(null) }, K.icon('x'))), body || '', acts.length ? K.h('div', { class: 'row end' }, acts) : '');
    document.body.append(scrim, box);
    const f = box.querySelector('input, select, textarea, .btn.primary'); if (f) setTimeout(() => { if (!box.contains(document.activeElement)) f.focus(); }, 30);
    return close;
  };
  K.confirmar = (title, text, ok, kind) => new Promise((res) => {
    K.modal({ title, body: K.h('p', { class: 'muted' }, text), onClose: (v) => res(v === true), actions: [{ label: 'Cancelar', kind: 'ghost', value: false }, { label: ok || 'Confirmar', kind: kind || 'primary', value: true }] });
  });
  K.drawer = ({ title, onClose }) => {
    const scrim = K.h('div', { class: 'scrim' });
    const head = K.h('div', { class: 'drawer-h' });
    const body = K.h('div', { class: 'drawer-b' });
    const box = K.h('aside', { class: 'drawer', role: 'dialog', 'aria-label': title }, head, body);
    const close = () => { scrim.remove(); box.remove(); document.removeEventListener('keydown', esc); onClose && onClose(); };
    const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal')) close(); };
    document.addEventListener('keydown', esc);
    scrim.addEventListener('click', close);
    head.append(K.h('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': 'Fechar painel', onclick: close }, K.icon('x')));
    document.body.append(scrim, box);
    return { head, body, close, box };
  };

  // --------------------------------------------------------- capacidades
  K.cap = { db: null, user: null, sample: null, downloads: null };
  K.initCaps = async (names) => {
    const has = typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function';
    await Promise.all(names.map(async (n) => { try { K.cap[n] = has ? await window.claude.use(n) : null; } catch (e) { K.cap[n] = null; } }));
    return K.cap;
  };
  K.baixar = async (filename, data) => {
    const dl = K.cap.downloads;
    if (!dl) { K.toast('Download indisponível nesta visualização. Abra o app no claude.ai.', 'bad'); return false; }
    try { await dl.save({ filename, data }); return true; } catch (e) {
      const c = e && e.code;
      if (c === 'declined') return false;
      K.toast(c === 'rate_limited' ? 'Já existe um download aguardando confirmação.' : 'Não foi possível baixar o arquivo (' + (c || 'erro') + ').', 'bad');
      return false;
    }
  };
  K.dbErro = (e) => {
    const c = e && e.code;
    if (c === 'invalid_argument') return 'Sem permissão para salvar aqui, ou dado inválido.';
    if (c === 'quota_exceeded') return 'O armazenamento do app está cheio. Apague registros antigos.';
    if (c === 'resource_exhausted') return 'Muitas operações seguidas. Aguarde alguns segundos.';
    if (c === 'unavailable') return 'Conexão instável. Tente de novo.';
    return 'Não foi possível salvar (' + (c || 'erro') + ').';
  };

  // ------------------------------------------------------------- arquivos
  K.lerBuffer = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(file); });
  K.sha256 = async (buf) => { try { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return null; } };
  K.b64 = (u8) => { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); };
  K.unb64 = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  K.dropzone = ({ label, hint, accept, multiple, onFiles, id }) => {
    const input = K.h('input', { type: 'file', accept, multiple: !!multiple, hidden: true, id });
    const z = K.h('label', { class: 'drop', for: id }, K.icon('upload'), K.h('strong', null, label), hint ? K.h('span', { class: 'small faint' }, hint) : '', input);
    input.addEventListener('change', () => { if (input.files.length) onFiles([...input.files]); input.value = ''; });
    z.addEventListener('dragover', (e) => { e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', (e) => { e.preventDefault(); z.classList.remove('over'); const fs = [...(e.dataTransfer.files || [])]; if (fs.length) onFiles(multiple ? fs : fs.slice(0, 1)); });
    return z;
  };

  // ------------------------------------------------------- bibliotecas (CDN)
  const CDN = {
    d3: 'https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js',
    pdf: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
    pdfw: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
    pizzip: 'https://cdn.jsdelivr.net/npm/pizzip@3.1.7/dist/pizzip.min.js',
    docx: 'https://cdn.jsdelivr.net/npm/docxtemplater@3.47.4/build/docxtemplater.js',
    jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    autotable: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js',
  };
  K.CDN = CDN;
  const loaded = {};
  K.script = (key) => loaded[key] || (loaded[key] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = CDN[key]; s.async = false;
    s.onload = () => res(); s.onerror = () => { delete loaded[key]; rej(new Error('Não foi possível carregar ' + key)); };
    document.head.append(s);
  }));
  K.libs = async (...keys) => { for (const k of keys) await K.script(k); };

  // ------------------------------------------------------------------ PDF
  // Texto com layout: agrupa itens por linha (y) e separa colunas por tabulação.
  // Sem worker separado: o pdf.worker roda no próprio thread da página (o sandbox não aceita worker de outro domínio).
  K.pdfAbrir = async (buf) => {
    await K.libs('pdf', 'pdfw');
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc = CDN.pdfw;
    return lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise;
  };
  K.pdfTexto = async (buf, opts) => {
    opts = opts || {};
    const doc = await K.pdfAbrir(buf);
    const n = Math.min(doc.numPages, opts.maxPages || 60);
    const pages = [];
    for (let i = 1; i <= n; i++) {
      const pg = await doc.getPage(i);
      const tc = await pg.getTextContent();
      const items = tc.items.filter((it) => it.str && it.str.trim()).map((it) => ({ x: it.transform[4], y: it.transform[5], w: it.width, s: it.str }));
      items.sort((a, b) => (Math.abs(b.y - a.y) > 2.5 ? b.y - a.y : a.x - b.x));
      const lines = []; let cur = null;
      for (const it of items) {
        if (!cur || Math.abs(cur.y - it.y) > 2.5) { cur = { y: it.y, parts: [] }; lines.push(cur); }
        cur.parts.push(it);
      }
      const txt = lines.map((l) => { let out = '', lastEnd = null; for (const p of l.parts) { if (lastEnd != null) out += p.x - lastEnd > 12 ? '\t' : (p.x - lastEnd > 1 ? ' ' : ''); out += p.s; lastEnd = p.x + p.w; } return out; }).join('\n');
      pages.push(txt);
      if (opts.onPage) opts.onPage(i, n);
    }
    return { paginas: doc.numPages, lidas: n, pages, chars: pages.reduce((s, p) => s + p.length, 0) };
  };
  // Páginas como JPEG (para PDF escaneado ou planta sem texto).
  K.pdfImagens = async (buf, paginas, maxLado) => {
    const doc = await K.pdfAbrir(buf);
    const out = [];
    for (const i of paginas) {
      if (i > doc.numPages) break;
      const pg = await doc.getPage(i);
      const v1 = pg.getViewport({ scale: 1 });
      const sc = Math.min(3, (maxLado || 1600) / Math.max(v1.width, v1.height));
      const vp = pg.getViewport({ scale: sc });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      out.push(await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85)));
    }
    return out;
  };

  // ------------------------------------------------------------------- IA
  K.iaMsg = (e) => ({
    not_granted: 'O uso do Claude não foi autorizado nesta página. Autorize no aviso do claude.ai e tente de novo.',
    sampling_disabled: 'O Claude não está disponível para esta conta.',
    rate_limited: 'Limite de uso do Claude atingido agora. Tente de novo em alguns minutos.',
    prompt_too_large: 'Os arquivos têm texto demais para uma análise só. Envie menos páginas.',
    invalid_json: 'A resposta veio fora do formato esperado. Tente de novo.',
    refused: 'O Claude recusou analisar este conteúdo.',
    session_expired: 'Sua sessão expirou. Entre de novo no claude.ai.',
    cancelled: 'Análise interrompida.',
    images_unavailable: 'Esta visualização não envia imagens ao Claude.',
  }[e && e.code] || 'Falha na análise (' + ((e && e.code) || 'erro') + '). Tente de novo.');
  /** Chama o Claude e devolve JSON. log(texto) recebe o andamento. */
  K.iaJson = async (prompt, opts) => {
    opts = opts || {};
    const sample = K.cap.sample;
    if (!sample) { const e = new Error('sem IA'); e.code = 'sampling_disabled'; throw e; }
    const o = { modelTier: opts.tier || 'default', cache: false };
    if (opts.signal) o.signal = opts.signal;
    if (opts.images && opts.images.length) o.images = opts.images;
    if (opts.onText) o.onText = opts.onText;
    return sample.json(prompt, o);
  };
  K.iaLimites = async () => { try { return K.cap.sample ? await K.cap.sample.limits() : null; } catch (e) { return null; } };
  K.corta = (s, n) => (s.length > n ? s.slice(0, n) + '\n[... texto cortado em ' + n + ' caracteres]' : s);

  root.K = K;
})(window);
