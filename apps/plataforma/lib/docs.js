/*
 * docs.js — preenchimento de contrato (.docx), valor por extenso e formatos pt-BR.
 * Navegador: usa os globais PizZip e docxtemplater. Node: require.
 */
(function (root) {
  'use strict';
  const req = (n) => (typeof require === 'function' ? require(n) : null);
  const PZ = () => (typeof PizZip !== 'undefined' ? PizZip : req('pizzip'));
  const DT = () => (typeof docxtemplater !== 'undefined' ? docxtemplater : req('docxtemplater'));

  // ------------------------------------------------------------ formatos
  const brl = (v) => (v == null || isNaN(v) ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
  const num = (v, d = 2) => (v == null || isNaN(v) ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const dataBr = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : (iso || ''));
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dataExtenso = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || '') ? (+iso.slice(8, 10)) + ' de ' + MESES[+iso.slice(5, 7) - 1] + ' de ' + iso.slice(0, 4) : '');
  const hojeIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ORD = ['', '1ª', '2ª', '3ª', '4ª', '5ª', '6ª', '7ª', '8ª', '9ª', '10ª', '11ª', '12ª'];
  const ordinal = (n) => (n < ORD.length ? (n < 10 ? '0' : '') + ORD[n] : n + 'ª');

  // ------------------------------------------------------- valor por extenso
  const U = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  function ate999(n) {
    if (n === 100) return 'cem';
    const c = Math.floor(n / 100), r = n % 100, out = [];
    if (c) out.push(C[c]);
    if (r) out.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
    return out.join(' e ');
  }
  const ESC = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']];
  function inteiro(n) {
    if (n === 0) return 'zero';
    const g = []; let x = n;
    while (x > 0) { g.push(x % 1000); x = Math.floor(x / 1000); }
    const partes = [];
    for (let i = g.length - 1; i >= 0; i--) {
      if (!g[i]) continue;
      let t = i === 1 && g[i] === 1 ? 'mil' : ate999(g[i]) + (i ? ' ' + ESC[i][g[i] === 1 ? 0 : 1] : '');
      partes.push({ t, v: g[i], i });
    }
    let s = '';
    partes.forEach((p, k) => {
      if (k === 0) { s = p.t; return; }
      const ultimo = k === partes.length - 1;
      s += (ultimo && (p.v < 100 || p.v % 100 === 0)) ? ' e ' + p.t : ' ' + p.t;
    });
    return s;
  }
  /** 18473 -> "dezoito mil quatrocentos e setenta e três reais" */
  function extenso(valor) {
    if (valor == null || isNaN(valor)) return '';
    const total = Math.round(Math.abs(Number(valor)) * 100);
    const reais = Math.floor(total / 100), cent = total % 100;
    const out = [];
    if (reais) {
      const t = inteiro(reais);
      const de = reais % 1000000 === 0 && reais >= 1000000 ? ' de' : '';
      out.push(t + de + (reais === 1 ? ' real' : ' reais'));
    }
    if (cent) out.push(inteiro(cent) + (cent === 1 ? ' centavo' : ' centavos'));
    return out.length ? out.join(' e ') : 'zero real';
  }

  // ---------------------------------------------------------------- DOCX
  function listDocxTags(buf) {
    const zip = new (PZ())(buf);
    const tags = new Set();
    for (const name of Object.keys(zip.files)) {
      if (!/^word\/(document|header\d*|footer\d*)\.xml$/.test(name)) continue;
      const xml = zip.file(name).asText();
      const paras = xml.split(/<\/w:p>/);
      for (const p of paras) {
        const text = (p.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('');
        let m; const re = /\{\{\s*([#/]?)([A-Za-z0-9_.]+)\s*\}\}/g;
        while ((m = re.exec(text))) tags.add(m[1] + m[2]);
      }
    }
    return [...tags];
  }

  /** Preenche o .docx. Campo ausente vira "[PENDENTE: campo]" no texto e entra em report.missing. */
  function fillDocx(buf, data) {
    const zip = new (PZ())(buf);
    const missing = new Set();
    const Docxtemplater = DT();
    const doc = new Docxtemplater(zip, {
      delimiters: { start: '{{', end: '}}' },
      paragraphLoop: true,
      linebreaks: true,
      nullGetter(part) {
        if (!part.module) { missing.add(part.value); return '[PENDENTE: ' + part.value + ']'; }
        return '';
      },
    });
    doc.render(data);
    const out = doc.getZip().generate({ type: 'uint8array', compression: 'DEFLATE' });
    return { bytes: out, report: { missing: [...missing] } };
  }

  const api = { brl, num, dataBr, dataExtenso, hojeIso, ordinal, extenso, listDocxTags, fillDocx };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Docs = api;
})(typeof window !== 'undefined' ? window : globalThis);
