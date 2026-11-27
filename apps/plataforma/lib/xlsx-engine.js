/*
 * xlsx-engine.js — leitura e preenchimento de planilhas .xlsx direto no XML.
 *
 * Por que XML e não uma biblioteca de planilha: reescrever o arquivo inteiro
 * (SheetJS/ExcelJS) perde logo, desenhos, estilos e mesclagens do modelo da
 * empresa. Aqui só as células com tags {{...}} são tocadas; o resto do arquivo
 * sai byte a byte como entrou.
 *
 * Regras do modelo (documentadas no guia de modelos):
 *  - Tag escalar: {{obra_nome}}. Célula que é só uma tag e recebe número vira número.
 *  - Linha de itens: a linha que contém tags {{item_...}} é repetida uma vez por
 *    item. Fórmulas da linha devem apontar para a própria linha (ex.: =E20*G20).
 *  - Intervalos que terminam na linha de itens (ex.: SOMA(H20:H20)) se expandem.
 *  - Depois de preencher, as fórmulas são recalculadas e o valor vai em cache,
 *    porque visualizadores que não recalculam (Arquivos do iPhone) mostram 0.
 *
 * Funciona no navegador (global PizZip) e no Node (require('pizzip')).
 */
(function (root) {
  'use strict';
  const PZ = () => (typeof PizZip !== 'undefined' ? PizZip : (typeof require === 'function' ? require('pizzip') : null));

  // ---------------------------------------------------------------- utilidades
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
  // Caracteres de controle quebram o XML; tira tudo abaixo de 0x20 exceto tab/LF/CR.
  const clean = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
  const colNum = (c) => { let n = 0; for (const ch of c.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const colStr = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const splitRef = (ref) => { const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref); return m ? { c: colNum(m[1]), r: +m[2] } : null; };
  const getAttr = (attrs, name) => { const m = new RegExp('\\s' + name + '="([^"]*)"').exec(attrs); return m ? m[1] : null; };
  const setAttr = (attrs, name, val) => {
    const re = new RegExp('(\\s' + name + '=")[^"]*(")');
    if (val == null) return attrs.replace(new RegExp('\\s' + name + '="[^"]*"'), '');
    return re.test(attrs) ? attrs.replace(re, '$1' + val + '$2') : attrs + ' ' + name + '="' + val + '"';
  };
  const TAG_RE = /\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g;

  // ------------------------------------------------------- referências em fórmulas
  // Troca cada referência de célula fora de literais de texto. Não toca nomes de
  // função (LOG10( ), nem referências de outras abas (a menos que sejam desta aba).
  const REF_RE = /((?:'[^']+'|[A-Za-z0-9_.]+)!)?(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/g;
  function mapRefs(formula, sheetName, fn) {
    const parts = String(formula).split(/("(?:[^"]|"")*")/);
    for (let i = 0; i < parts.length; i += 2) {
      parts[i] = parts[i].replace(/(^|[^A-Za-z0-9_.])((?:(?:'[^']+'|[A-Za-z0-9_.]+)!)?\$?[A-Z]{1,3}\$?\d{1,7}(?::\$?[A-Z]{1,3}\$?\d{1,7})?)(?![A-Za-z0-9_(])/g, (all, pre, tok) => {
        const sh = /^((?:'[^']+'|[A-Za-z0-9_.]+)!)/.exec(tok);
        const prefix = sh ? sh[1] : '';
        const own = !prefix || prefix.replace(/^'|'!$|!$/g, '').replace(/''/g, "'") === sheetName;
        const body = tok.slice(prefix.length);
        if (!own) return all;
        const ends = body.split(':').map((r) => { const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/.exec(r); return { ac: m[1], c: m[2], ar: m[3], r: +m[4] }; });
        const out = fn(ends);
        if (out === null) return pre + prefix + '#REF!';
        return pre + prefix + out.map((e) => e.ac + e.c + e.ar + e.r).join(':');
      });
    }
    return parts.join('');
  }

  // ------------------------------------------------------------- leitura da aba
  function parseSheet(xml) {
    const i0 = xml.indexOf('<sheetData'), i1 = xml.indexOf('</sheetData>');
    if (i0 < 0) return { head: xml, rows: [], tail: '', selfClosing: true };
    const openEnd = xml.indexOf('>', i0);
    const selfClosing = xml[openEnd - 1] === '/';
    const head = xml.slice(0, i0);
    const tail = selfClosing ? xml.slice(openEnd + 1) : xml.slice(i1 + '</sheetData>'.length);
    const body = selfClosing ? '' : xml.slice(openEnd + 1, i1);
    const rows = [];
    const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    let m;
    while ((m = rowRe.exec(body))) {
      const attrs = m[1]; const inner = m[2] || '';
      const cells = [];
      const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let k;
      while ((k = cRe.exec(inner))) cells.push({ attrs: k[1], inner: k[2] == null ? null : k[2] });
      rows.push({ r: +getAttr(attrs, 'r'), attrs, cells });
    }
    return { head, rows, tail, selfClosing: false };
  }
  function serializeSheet(s) {
    const rows = s.rows.slice().sort((a, b) => a.r - b.r).map((row) => {
      const colOf = (c) => { const p = splitRef(getAttr(c.attrs, 'r') || ''); return p ? p.c : 0; };
      const cells = row.cells.slice().sort((a, b) => colOf(a) - colOf(b));
      const inner = cells.map((c) => c.inner == null ? '<c' + c.attrs + '/>' : '<c' + c.attrs + '>' + c.inner + '</c>').join('');
      const attrs = setAttr(row.attrs, 'r', String(row.r));
      return inner ? '<row' + attrs + '>' + inner + '</row>' : '<row' + attrs + '/>';
    }).join('');
    return s.head + '<sheetData>' + rows + '</sheetData>' + s.tail;
  }
  function readSst(zip) {
    const f = zip.file('xl/sharedStrings.xml');
    if (!f) return [];
    const xml = f.asText();
    const out = [];
    const siRe = /<si>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(xml))) {
      const noPh = m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
      let t = '';
      const tRe = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g;
      let k;
      while ((k = tRe.exec(noPh))) t += k[1] ? unesc(k[1]) : '';
      out.push(t);
    }
    return out;
  }
  function cellText(cell, sst) {
    const t = getAttr(cell.attrs, 't');
    const inner = cell.inner || '';
    if (t === 's') { const v = /<v>([\s\S]*?)<\/v>/.exec(inner); return v ? (sst[+v[1]] ?? '') : ''; }
    if (t === 'inlineStr') { let s = ''; const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let k; while ((k = re.exec(inner))) s += unesc(k[1]); return s; }
    const v = /<v>([\s\S]*?)<\/v>/.exec(inner);
    if (!v) return null;
    if (t === 'str' || t === 'e') return unesc(v[1]);
    if (t === 'b') return v[1] === '1';
    const n = Number(v[1]);
    return isNaN(n) ? unesc(v[1]) : n;
  }
  const cellFormula = (cell) => { const m = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(cell.inner || ''); return m ? unesc(m[1]) : null; };

  // Workbook: abas em ordem, com caminho do XML de cada uma.
  function sheetsOf(zip) {
    const wb = zip.file('xl/workbook.xml').asText();
    const rels = zip.file('xl/_rels/workbook.xml.rels').asText();
    const relMap = {};
    rels.replace(/<Relationship\b([^>]*)\/?>/g, (_, a) => { relMap[getAttr(a, 'Id')] = getAttr(a, 'Target'); return _; });
    const out = [];
    wb.replace(/<sheet\b([^>]*)\/?>/g, (_, a) => {
      let tgt = relMap[getAttr(a, 'r:id')] || '';
      tgt = tgt.replace(/^\//, '');
      if (!tgt.startsWith('xl/')) tgt = 'xl/' + tgt;
      out.push({ name: unesc(getAttr(a, 'name')), path: tgt, sheetId: getAttr(a, 'sheetId') });
      return _;
    });
    return out;
  }

  // Estilos de data: numFmtId de data nativos e formatos próprios com d/m/a.
  function dateStyles(zip) {
    const f = zip.file('xl/styles.xml');
    if (!f) return new Set();
    const xml = f.asText();
    const custom = {};
    xml.replace(/<numFmt\b([^>]*)\/?>/g, (_, a) => { custom[getAttr(a, 'numFmtId')] = unesc(getAttr(a, 'formatCode') || ''); return _; });
    const xfs = (/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml) || [, ''])[1];
    const set = new Set();
    let i = 0;
    xfs.replace(/<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g, (_, a) => {
      const id = +getAttr(a, 'numFmtId');
      const code = custom[id] || '';
      const isDate = (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (/[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, '')) && !/^[#0.,%\s]*$/.test(code));
      if (isDate) set.add(i);
      i++;
      return _;
    });
    return set;
  }
  const serialToIso = (n) => { const ms = Math.round((n - 25569) * 86400000); const d = new Date(ms); return isNaN(d) ? null : d.toISOString().slice(0, 10); };
  const isoToSerial = (iso) => { const t = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)); return t / 86400000 + 25569; };

  /** Lê todas as abas como matriz de valores (texto, número ou data ISO). Para importar cronograma e custos. */
  function readWorkbook(buf, opts) {
    opts = opts || {};
    const zip = new (PZ())(buf);
    const sst = readSst(zip);
    const dates = dateStyles(zip);
    return sheetsOf(zip).map((sh) => {
      const f = zip.file(sh.path);
      if (!f) return { name: sh.name, rows: [] };
      const s = parseSheet(f.asText());
      const grid = [];
      for (const row of s.rows) {
        if (opts.maxRows && grid.length >= opts.maxRows) break;
        const line = [];
        for (const c of row.cells) {
          const ref = splitRef(getAttr(c.attrs, 'r') || '');
          if (!ref) continue;
          let v = cellText(c, sst);
          const st = +(getAttr(c.attrs, 's') || 0);
          if (typeof v === 'number' && dates.has(st) && v > 59 && v < 2958465) v = serialToIso(v);
          if (v === '' || v == null) continue;
          line[ref.c - 1] = v;
        }
        grid[row.r - 1] = line;
      }
      return { name: sh.name, rows: Array.from(grid, (l) => (l ? Array.from(l, (x) => (x === undefined ? null : x)) : [])) };
    });
  }

  /** Lista as tags {{...}} do modelo, por aba, e diz qual linha é a de itens. */
  function listTags(buf) {
    const zip = new (PZ())(buf);
    const sst = readSst(zip);
    const out = [];
    for (const sh of sheetsOf(zip)) {
      const f = zip.file(sh.path); if (!f) continue;
      const s = parseSheet(f.asText());
      const tags = new Set(); let itemRow = null;
      for (const row of s.rows) for (const c of row.cells) {
        const t = cellText(c, sst);
        if (typeof t !== 'string') continue;
        let m; TAG_RE.lastIndex = 0;
        while ((m = TAG_RE.exec(t))) { tags.add(m[1]); if (/^item_/.test(m[1]) && itemRow == null) itemRow = row.r; }
      }
      out.push({ sheet: sh.name, tags: [...tags], itemRow });
    }
    return out;
  }

  // ------------------------------------------------------------ deslocar linhas
  // Aplica "linha antiga -> linha nova" em tudo que guarda número de linha na aba.
  function shiftSheetExtras(zip, sh, s, mapRow, expand) {
    const mapEnds = (ends, noExpand) => {
      const nr = ends.map((e) => mapRow(e.r));
      if (ends.length === 2) {
        let a = nr[0], b = nr[1];
        if (a === null && b === null) return null;
        if (a === null) a = mapRow.nextAlive(ends[0].r);
        if (b === null) b = mapRow.prevAlive(ends[1].r);
        if (a == null || b == null || a > b) return null;
        if (expand && !noExpand && ends[1].r === expand.row && ends[0].r <= expand.row) b = expand.to;
        return [{ ...ends[0], r: a }, { ...ends[1], r: b }];
      }
      return nr[0] === null ? null : [{ ...ends[0], r: nr[0] }];
    };
    const mapRange = (ref, noExpand) => {
      const ends = ref.split(':').map((r) => { const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/.exec(r); return m ? { ac: m[1], c: m[2], ar: m[3], r: +m[4] } : null; });
      if (ends.some((e) => !e)) return ref;
      const o = mapEnds(ends, noExpand);
      return o ? o.map((e) => e.ac + e.c + e.ar + e.r).join(':') : null;
    };
    const mapSqref = (sq) => sq.split(/\s+/).map(mapRange).filter(Boolean).join(' ');
    // fórmulas das células
    for (const row of s.rows) for (const c of row.cells) {
      if (!c.inner || c.inner.indexOf('<f') < 0) continue;
      c.inner = c.inner.replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (_, a, f, b) => a + esc(mapRefs(unesc(f), sh.name, mapEnds)) + b)
        .replace(/(<f\b[^>]*\sref=")([^"]+)(")/, (_, a, r, b) => a + (mapRange(r) || r) + b);
    }
    // mesclagens, formatação condicional, validação, hiperlinks, dimensão, quebras, seleção
    let tail = s.tail;
    tail = tail.replace(/<mergeCell ref="([^"]+)"\/>/g, (_, r) => { const n = mapRange(r, true); return n && n.includes(':') ? '<mergeCell ref="' + n + '"/>' : ''; });
    const mc = (tail.match(/<mergeCell /g) || []).length;
    tail = tail.replace(/<mergeCells count="\d+"/, '<mergeCells count="' + mc + '"').replace(/<mergeCells count="0"\s*\/?>(<\/mergeCells>)?/, '');
    tail = tail.replace(/(<conditionalFormatting\b[^>]*sqref=")([^"]+)(")/g, (_, a, r, b) => a + (mapSqref(r) || 'A1') + b)
      .replace(/(<dataValidation\b[^>]*sqref=")([^"]+)(")/g, (_, a, r, b) => a + (mapSqref(r) || 'A1') + b)
      .replace(/(<hyperlink\b[^>]*ref=")([^"]+)(")/g, (_, a, r, b) => a + (mapRange(r, true) || 'A1') + b)
      .replace(/(<formula>)([\s\S]*?)(<\/formula>)/g, (_, a, f, b) => a + esc(mapRefs(unesc(f), sh.name, mapEnds)) + b)
      .replace(/(<brk\b[^>]*\sid=")(\d+)(")/g, (_, a, r, b) => a + (mapRow(+r) ?? r) + b);
    s.tail = tail;
    s.head = s.head.replace(/(<selection\b[^>]*)\sactiveCell="[^"]*"/g, '$1 activeCell="A1"').replace(/(<selection\b[^>]*)\ssqref="[^"]*"/g, '$1 sqref="A1"')
      .replace(/(<pane\b[^>]*)\stopLeftCell="[^"]*"/g, '$1').replace(/(<sheetView\b[^>]*)\stopLeftCell="[^"]*"/g, '$1');
    // desenhos (logo, imagens): âncoras 0-based
    const relsPath = sh.path.replace(/worksheets\/([^/]+)$/, 'worksheets/_rels/$1.rels');
    const relsF = zip.file(relsPath);
    if (relsF) {
      relsF.asText().replace(/<Relationship\b([^>]*)\/?>/g, (_, a) => {
        if (!/\/drawing"?$/.test(getAttr(a, 'Type') || '') && !/drawing/.test(getAttr(a, 'Type') || '')) return _;
        const tgt = (getAttr(a, 'Target') || '').replace(/^\.\.\//, 'xl/').replace(/^\/xl\//, 'xl/');
        const df = zip.file(tgt);
        if (df && /drawings\/drawing\d+\.xml$/.test(tgt)) {
          const dx = df.asText().replace(/(<xdr:row>)(\d+)(<\/xdr:row>)/g, (m0, p, r, q) => { const n = mapRow(+r + 1); return p + ((n == null ? mapRow.prevAlive(+r + 1) : n) - 1) + q; });
          zip.file(tgt, dx);
        }
        return _;
      });
    }
    // área de impressão e títulos no workbook
    const wbF = zip.file('xl/workbook.xml');
    let wb = wbF.asText();
    const idx = sheetsOf(zip).findIndex((x) => x.path === sh.path);
    wb = wb.replace(/(<definedName\b([^>]*)>)([\s\S]*?)(<\/definedName>)/g, (all, open, attrs, body, close) => {
      const lsid = getAttr(attrs, 'localSheetId');
      if (lsid != null && +lsid !== idx) return all;
      let b = unesc(body);
      b = mapRefs(b, sh.name, mapEnds);
      b = b.replace(/((?:'[^']+'|[A-Za-z0-9_.]+)!)\$(\d+):\$(\d+)/g, (m0, p, a, z) => {
        const own = p.replace(/^'|'!$|!$/g, '') === sh.name;
        if (!own) return m0;
        const na = mapRow(+a) ?? mapRow.nextAlive(+a), nz = mapRow(+z) ?? mapRow.prevAlive(+z);
        return p + '$' + na + ':$' + nz;
      });
      return open + esc(b) + close;
    });
    zip.file('xl/workbook.xml', wb);
  }

  function rowMapper(fn, alive) {
    const m = (r) => fn(r);
    m.nextAlive = (r) => { for (let k = r; k < r + 100000; k++) { const v = fn(k); if (v != null) return v; } return null; };
    m.prevAlive = (r) => { for (let k = r; k > 0; k--) { const v = fn(k); if (v != null) return v; } return null; };
    return m;
  }

  /** Apaga as linhas [a..b] da aba e puxa o resto para cima. (Usado para preparar modelos.) */
  function deleteRows(zip, sheetName, a, b) {
    const sh = sheetsOf(zip).find((x) => x.name === sheetName);
    const s = parseSheet(zip.file(sh.path).asText());
    const n = b - a + 1;
    const mapRow = rowMapper((r) => (r < a ? r : (r > b ? r - n : null)));
    s.rows = s.rows.filter((row) => row.r < a || row.r > b);
    shiftSheetExtras(zip, sh, s, mapRow, null);
    for (const row of s.rows) { const nr = mapRow(row.r); row.r = nr; for (const c of row.cells) { const p = splitRef(getAttr(c.attrs, 'r')); c.attrs = setAttr(c.attrs, 'r', colStr(p.c) + mapRow(p.r)); } }
    fixDimension(s);
    zip.file(sh.path, serializeSheet(s));
  }

  function fixDimension(s) {
    let maxR = 1, maxC = 1;
    for (const row of s.rows) { maxR = Math.max(maxR, row.r); for (const c of row.cells) { const p = splitRef(getAttr(c.attrs, 'r')); if (p) maxC = Math.max(maxC, p.c); } }
    s.head = s.head.replace(/<dimension ref="[^"]*"\/>/, '<dimension ref="A1:' + colStr(maxC) + maxR + '"/>');
  }

  // Fórmulas compartilhadas (Excel grava assim ao arrastar): vira fórmula explícita
  // em cada célula, senão a cópia da linha de itens quebra.
  function unshare(s, sheetName) {
    const masters = {};
    for (const row of s.rows) for (const c of row.cells) {
      const m = /<f\b([^>]*)>([\s\S]*?)<\/f>/.exec(c.inner || '');
      if (m && getAttr(m[1], 't') === 'shared' && getAttr(m[1], 'ref')) masters[getAttr(m[1], 'si')] = { f: unesc(m[2]), at: splitRef(getAttr(c.attrs, 'r')) };
    }
    for (const row of s.rows) for (const c of row.cells) {
      if (!c.inner || c.inner.indexOf('<f') < 0) continue;
      const m = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(c.inner);
      if (!m || getAttr(m[1], 't') !== 'shared') continue;
      const ms = masters[getAttr(m[1], 'si')];
      if (!ms) continue;
      const here = splitRef(getAttr(c.attrs, 'r'));
      const dr = here.r - ms.at.r, dc = here.c - ms.at.c;
      const f = mapRefs(ms.f, sheetName, (ends) => ends.map((e) => ({ ...e, r: e.ar ? e.r : e.r + dr, c: e.ac ? e.c : colStr(colNum(e.c) + dc) })));
      c.inner = c.inner.replace(m[0], '<f>' + esc(f) + '</f>');
    }
  }

  // ------------------------------------------------------------ avaliador mínimo
  // Cobre o que modelos de mapa/OC usam: + - * / ^ & comparações, SOMA/SUBTOTAL,
  // ARRED, MÍN/MÁX, SE, HOJE... Função desconhecida = sem cache (o Excel recalcula).
  function makeEvaluator(sheetName, getCell) {
    const memo = new Map(), busy = new Set();
    const ERR = { err: true };
    function tokenize(f) {
      const toks = []; let i = 0;
      while (i < f.length) {
        const ch = f[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === '"') { let j = i + 1, s = ''; while (j < f.length) { if (f[j] === '"') { if (f[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += f[j++]; } toks.push({ t: 'str', v: s }); i = j + 1; continue; }
        const ref = /^((?:'[^']+'|[A-Za-z0-9_.]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![A-Za-z0-9_(])/.exec(f.slice(i));
        if (ref && !/^[0-9]/.test(f.slice(i))) {
          const own = !ref[1] || ref[1].replace(/^'|'!$|!$/g, '') === sheetName;
          toks.push({ t: 'ref', own, a: { c: colNum(ref[2]), r: +ref[3] }, b: ref[4] ? { c: colNum(ref[4]), r: +ref[5] } : null });
          i += ref[0].length; continue;
        }
        const num = /^(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)/.exec(f.slice(i));
        if (num) { toks.push({ t: 'num', v: +num[1] }); i += num[0].length; continue; }
        const fn = /^(_xlfn\.)?([A-Za-z][A-Za-z0-9_.]*)\s*\(/.exec(f.slice(i));
        if (fn) { toks.push({ t: 'fn', v: fn[2].toUpperCase() }); i += fn[0].length; continue; }
        const bool = /^(TRUE|FALSE)(?![A-Za-z0-9_(])/i.exec(f.slice(i));
        if (bool) { toks.push({ t: 'bool', v: bool[1].toUpperCase() === 'TRUE' }); i += bool[0].length; continue; }
        const op = /^(<>|<=|>=|[-+*/^&=<>(),;%:])/.exec(f.slice(i));
        if (op) { toks.push({ t: 'op', v: op[1] === ';' ? ',' : op[1] }); i += op[0].length; continue; }
        throw new Error('token');
      }
      return toks;
    }
    function evalFormula(f) {
      const toks = tokenize(f); let p = 0;
      const peek = () => toks[p]; const take = () => toks[p++];
      const num = (v) => { if (v && v.err) throw ERR; if (Array.isArray(v)) return num(v[0]); if (v === '' || v == null) return 0; if (typeof v === 'boolean') return v ? 1 : 0; const n = Number(v); if (isNaN(n)) throw ERR; return n; };
      const str = (v) => { if (v && v.err) throw ERR; if (Array.isArray(v)) return str(v[0]); if (v == null) return ''; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'; return String(v); };
      const flat = (args) => args.flatMap((a) => (Array.isArray(a) ? a : [a]));
      function primary() {
        const t = take(); if (!t) throw ERR;
        if (t.t === 'num') return t.v;
        if (t.t === 'str') return t.v;
        if (t.t === 'bool') return t.v;
        if (t.t === 'ref') {
          if (!t.own) throw ERR;
          if (!t.b) return value(t.a.c, t.a.r);
          const arr = [];
          for (let r = Math.min(t.a.r, t.b.r); r <= Math.max(t.a.r, t.b.r); r++) for (let c = Math.min(t.a.c, t.b.c); c <= Math.max(t.a.c, t.b.c); c++) arr.push(value(c, r));
          return arr;
        }
        if (t.t === 'op' && t.v === '(') { const v = expr(); if (take()?.v !== ')') throw ERR; return v; }
        if (t.t === 'op' && t.v === '-') return -num(unary());
        if (t.t === 'op' && t.v === '+') return num(unary());
        if (t.t === 'fn') {
          const args = [];
          if (peek()?.v !== ')') { args.push(expr()); while (peek()?.v === ',') { take(); args.push(expr()); } }
          if (take()?.v !== ')') throw ERR;
          return call(t.v, args);
        }
        throw ERR;
      }
      function unary() { const v = primary(); if (peek()?.v === '%') { take(); return num(v) / 100; } return v; }
      function pow() { let v = unary(); while (peek()?.v === '^') { take(); v = Math.pow(num(v), num(unary())); } return v; }
      function mul() { let v = pow(); while (peek()?.v === '*' || peek()?.v === '/') { const o = take().v; const r = num(pow()); if (o === '/' && r === 0) throw ERR; v = o === '*' ? num(v) * r : num(v) / r; } return v; }
      function add() { let v = mul(); while (peek()?.v === '+' || peek()?.v === '-') { const o = take().v; const r = num(mul()); v = o === '+' ? num(v) + r : num(v) - r; } return v; }
      function cat() { let v = add(); while (peek()?.v === '&') { take(); v = str(v) + str(add()); } return v; }
      function cmp() {
        let v = cat();
        while (['=', '<>', '<', '>', '<=', '>='].includes(peek()?.v)) {
          const o = take().v; const r = cat();
          const a = typeof v === 'string' || typeof r === 'string' ? [str(v), str(r)] : [num(v), num(r)];
          v = { '=': a[0] === a[1], '<>': a[0] !== a[1], '<': a[0] < a[1], '>': a[0] > a[1], '<=': a[0] <= a[1], '>=': a[0] >= a[1] }[o];
        }
        return v;
      }
      function expr() { return cmp(); }
      function call(name, args) {
        const nums = () => flat(args).filter((x) => typeof x === 'number');
        switch (name) {
          case 'SUM': return flat(args).reduce((s, x) => s + (typeof x === 'number' ? x : (typeof x === 'string' || x == null ? 0 : num(x))), 0);
          case 'SUBTOTAL': { const k = num(args[0]) % 100; const xs = flat(args.slice(1)).filter((x) => typeof x === 'number'); if (k === 9) return xs.reduce((a, b) => a + b, 0); if (k === 1) return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; if (k === 4) return xs.length ? Math.max(...xs) : 0; if (k === 5) return xs.length ? Math.min(...xs) : 0; if (k === 2) return xs.length; throw ERR; }
          case 'AVERAGE': { const xs = nums(); if (!xs.length) throw ERR; return xs.reduce((a, b) => a + b, 0) / xs.length; }
          case 'MIN': { const xs = nums(); return xs.length ? Math.min(...xs) : 0; }
          case 'MAX': { const xs = nums(); return xs.length ? Math.max(...xs) : 0; }
          case 'COUNT': return nums().length;
          case 'COUNTA': return flat(args).filter((x) => x !== '' && x != null).length;
          case 'ABS': return Math.abs(num(args[0]));
          case 'INT': return Math.floor(num(args[0]));
          case 'ROUND': case 'ROUNDUP': case 'ROUNDDOWN': {
            const d = args.length > 1 ? num(args[1]) : 0, f = Math.pow(10, d), x = num(args[0]) * f;
            const r = name === 'ROUND' ? Math.sign(x) * Math.round(Math.abs(x) + 1e-9) : name === 'ROUNDUP' ? Math.sign(x) * Math.ceil(Math.abs(x) - 1e-9) : Math.sign(x) * Math.floor(Math.abs(x) + 1e-9);
            return r / f;
          }
          case 'IF': { const c = args[0]; const ok = typeof c === 'boolean' ? c : num(c) !== 0; return ok ? (args[1] ?? true) : (args.length > 2 ? args[2] : false); }
          case 'IFERROR': return args[0] && args[0].err ? args[1] : args[0];
          case 'AND': return flat(args).every((x) => (typeof x === 'boolean' ? x : num(x) !== 0));
          case 'OR': return flat(args).some((x) => (typeof x === 'boolean' ? x : num(x) !== 0));
          case 'TODAY': { const d = new Date(); return isoToSerial(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')); }
          case 'CONCATENATE': case 'CONCAT': return flat(args).map(str).join('');
          case 'UPPER': return str(args[0]).toUpperCase();
          case 'LOWER': return str(args[0]).toLowerCase();
          case 'TRIM': return str(args[0]).trim().replace(/\s+/g, ' ');
          case 'SUMPRODUCT': { const a = args.map((x) => (Array.isArray(x) ? x : [x])); let s = 0; for (let i = 0; i < a[0].length; i++) s += a.reduce((m, arr) => m * num(arr[i]), 1); return s; }
          default: throw ERR;
        }
      }
      const v = expr();
      if (p !== toks.length) throw ERR;
      return v;
    }
    function value(c, r) {
      const key = c + ':' + r;
      if (memo.has(key)) { const v = memo.get(key); if (v && v.err) throw ERR; return v; }
      const cell = getCell(c, r);
      if (!cell) return null;
      if (cell.formula == null) return cell.value;
      if (busy.has(key)) throw ERR;
      busy.add(key);
      let v;
      try { v = evalFormula(cell.formula); if (Array.isArray(v)) v = v[0]; } catch (e) { v = ERR; }
      busy.delete(key);
      memo.set(key, v);
      if (v && v.err) throw ERR;
      return v;
    }
    return (c, r) => { try { return { ok: true, v: value(c, r) }; } catch (e) { return { ok: false }; } };
  }

  function recalc(s, sheetName, sst) {
    const map = new Map();
    for (const row of s.rows) for (const c of row.cells) {
      const p = splitRef(getAttr(c.attrs, 'r')); if (!p) continue;
      const f = cellFormula(c);
      map.set(p.c + ':' + p.r, { cell: c, formula: f, value: f == null ? cellText(c, sst) : null });
    }
    const ev = makeEvaluator(sheetName, (c, r) => map.get(c + ':' + r));
    let ok = 0, fail = 0;
    for (const [key, o] of map) {
      if (o.formula == null) continue;
      const [c, r] = key.split(':').map(Number);
      const res = ev(c, r);
      const fTag = /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(o.cell.inner)[0];
      if (!res.ok || res.v == null) { o.cell.inner = fTag; o.cell.attrs = setAttr(o.cell.attrs, 't', null); fail++; continue; }
      if (typeof res.v === 'number') { o.cell.inner = fTag + '<v>' + (Math.round(res.v * 1e10) / 1e10) + '</v>'; o.cell.attrs = setAttr(o.cell.attrs, 't', null); }
      else if (typeof res.v === 'boolean') { o.cell.inner = fTag + '<v>' + (res.v ? 1 : 0) + '</v>'; o.cell.attrs = setAttr(o.cell.attrs, 't', 'b'); }
      else { o.cell.inner = fTag + '<v>' + esc(clean(res.v)) + '</v>'; o.cell.attrs = setAttr(o.cell.attrs, 't', 'str'); }
      ok++;
    }
    return { ok, fail };
  }

  // ----------------------------------------------------------------- preencher
  function setCellValue(c, v) {
    if (v == null || v === '') { c.inner = null; c.attrs = setAttr(c.attrs, 't', null); return; }
    if (typeof v === 'number' && isFinite(v)) { c.inner = '<v>' + v + '</v>'; c.attrs = setAttr(c.attrs, 't', null); return; }
    c.inner = '<is><t xml:space="preserve">' + esc(clean(v)) + '</t></is>';
    c.attrs = setAttr(c.attrs, 't', 'inlineStr');
  }
  function fillText(text, data) {
    const whole = /^\s*\{\{\s*([A-Za-z0-9_.]+)\s*\}\}\s*$/.exec(text);
    if (whole) { const v = lookup(data, whole[1]); return v === undefined ? text : v; }
    return text.replace(TAG_RE, (all, k) => { const v = lookup(data, k); return v === undefined ? all : (v == null ? '' : (typeof v === 'number' ? fmtNum(v) : String(v))); });
  }
  const fmtNum = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  function lookup(data, key) {
    if (Object.prototype.hasOwnProperty.call(data, key)) return data[key];
    const parts = key.split('.'); let o = data;
    for (const p of parts) { if (o == null || !Object.prototype.hasOwnProperty.call(o, p)) return undefined; o = o[p]; }
    return o;
  }

  /**
   * Preenche o modelo. data = {chave: valor, ..., itens: [{descricao, quantidade, ...}]}
   * Nas tags de item use {{item_<campo>}}. Retorna {bytes, report}.
   * opts.sheetName renomeia a primeira aba (ex.: "OC021").
   */
  function fillTemplate(buf, data, opts) {
    opts = opts || {};
    const zip = new (PZ())(buf);
    const sst = readSst(zip);
    const report = { sheets: [], missing: new Set(), formulas: { ok: 0, fail: 0 } };
    const itens = Array.isArray(data.itens) ? data.itens : [];
    for (const sh of sheetsOf(zip)) {
      const f = zip.file(sh.path); if (!f) continue;
      let s = parseSheet(f.asText());
      unshare(s, sh.name);
      // linha de itens
      let itemRow = null;
      for (const row of s.rows) { for (const c of row.cells) { const t = cellText(c, sst); if (typeof t === 'string' && /\{\{\s*item_/.test(t)) { itemRow = row.r; break; } } if (itemRow) break; }
      if (itemRow) {
        const n = Math.max(1, itens.length);
        const extra = n - 1;
        if (extra > 0) {
          const mapRow = rowMapper((r) => (r <= itemRow ? r : r + extra));
          shiftSheetExtras(zip, sh, s, mapRow, { row: itemRow, to: itemRow + extra });
          // mesclagens dentro da linha de itens: replicar
          const merges = [];
          s.tail.replace(/<mergeCell ref="([^"]+)"\/>/g, (_, r) => { const [a, b] = r.split(':').map(splitRef); if (a && b && a.r === itemRow && b.r === itemRow) merges.push([a, b]); return _; });
          let add = '';
          for (let k = 1; k <= extra; k++) for (const [a, b] of merges) add += '<mergeCell ref="' + colStr(a.c) + (itemRow + k) + ':' + colStr(b.c) + (itemRow + k) + '"/>';
          if (add) {
            s.tail = s.tail.replace(/<\/mergeCells>/, add + '</mergeCells>');
            const mc = (s.tail.match(/<mergeCell /g) || []).length;
            s.tail = s.tail.replace(/<mergeCells count="\d+"/, '<mergeCells count="' + mc + '"');
          }
          for (const row of s.rows) if (row.r > itemRow) { const nr = mapRow(row.r); row.r = nr; for (const c of row.cells) { const p = splitRef(getAttr(c.attrs, 'r')); c.attrs = setAttr(c.attrs, 'r', colStr(p.c) + nr); } }
          const base = s.rows.find((r) => r.r === itemRow);
          for (let k = 1; k <= extra; k++) {
            const rr = itemRow + k;
            const cells = base.cells.map((c) => {
              const p = splitRef(getAttr(c.attrs, 'r'));
              let inner = c.inner;
              if (inner && inner.indexOf('<f') >= 0) inner = inner.replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (_, a, fx, b) => a + esc(mapRefs(unesc(fx), sh.name, (ends) => ends.map((e) => (e.r === itemRow && !e.ar ? { ...e, r: rr } : e)))) + b);
              return { attrs: setAttr(c.attrs, 'r', colStr(p.c) + rr), inner };
            });
            s.rows.push({ r: rr, attrs: base.attrs, cells });
          }
        }
        // preencher cada linha de item
        for (let k = 0; k < n; k++) {
          const row = s.rows.find((r) => r.r === itemRow + k);
          const it = itens[k] || {};
          const ctx = { n: k + 1 };
          for (const [key, v] of Object.entries(it)) ctx['item_' + key] = v;
          ctx.item_n = it.n ?? k + 1;
          for (const c of row.cells) {
            const t = cellText(c, sst);
            if (typeof t !== 'string' || t.indexOf('{{') < 0) continue;
            const v = fillText(t, Object.assign({}, data, ctx));
            if (typeof v === 'string' && /\{\{/.test(v)) { v.replace(TAG_RE, (a, kk) => { report.missing.add(kk); return a; }); setCellValue(c, v.replace(TAG_RE, '')); }
            else setCellValue(c, itens.length ? v : (typeof v === 'number' ? null : v));
          }
        }
      }
      // tags escalares
      for (const row of s.rows) {
        if (itemRow && row.r >= itemRow && row.r < itemRow + Math.max(1, itens.length)) continue;
        for (const c of row.cells) {
          const t = cellText(c, sst);
          if (typeof t !== 'string' || t.indexOf('{{') < 0) continue;
          const v = fillText(t, data);
          if (typeof v === 'string' && /\{\{/.test(v)) { v.replace(TAG_RE, (a, kk) => { report.missing.add(kk); return a; }); setCellValue(c, v.replace(TAG_RE, '')); }
          else setCellValue(c, v);
        }
      }
      fixDimension(s);
      const rc = recalc(s, sh.name, sst);
      report.formulas.ok += rc.ok; report.formulas.fail += rc.fail;
      zip.file(sh.path, serializeSheet(s));
      report.sheets.push({ sheet: sh.name, itemRow, itens: itens.length });
    }
    // calcChain velho aponta para células que mudaram: remove e pede recálculo ao abrir
    if (zip.file('xl/calcChain.xml')) {
      zip.remove('xl/calcChain.xml');
      zip.file('[Content_Types].xml', zip.file('[Content_Types].xml').asText().replace(/<Override[^>]*calcChain[^>]*\/>/, ''));
      zip.file('xl/_rels/workbook.xml.rels', zip.file('xl/_rels/workbook.xml.rels').asText().replace(/<Relationship[^>]*calcChain[^>]*\/>/, ''));
    }
    let wb = zip.file('xl/workbook.xml').asText();
    wb = /<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b([^>]*?)\/>/, (m, a) => '<calcPr' + setAttr(a, 'fullCalcOnLoad', '1') + '/>') : wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    if (opts.sheetName) {
      const first = sheetsOf(zip)[0];
      const nm = esc(String(opts.sheetName).replace(/[\\/?*[\]:]/g, '').slice(0, 31));
      wb = wb.replace(/(<sheet\b[^>]*\sname=")([^"]*)(")/, '$1' + nm + '$3');
      wb = wb.replace(new RegExp("('?)" + first.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\1!", 'g'), (m) => (/[^A-Za-z0-9_]/.test(opts.sheetName) ? "'" + nm + "'!" : nm + '!'));
    }
    zip.file('xl/workbook.xml', wb);
    report.missing = [...report.missing];
    return { bytes: zip.generate({ type: 'uint8array', compression: 'DEFLATE' }), report };
  }

  /** Planilha simples (para modelos de importação e exportações). sheets: [{name, rows:[[v...]], widths:[...]}] */
  function makeSimpleXlsx(sheets) {
    const zip = new (PZ())();
    const ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    sheets.forEach((_, i) => ct.push('<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'));
    ct.push('</Types>');
    zip.file('[Content_Types].xml', ct.join(''));
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    // estilos: 0 normal, 1 cabeçalho (negrito, fundo), 2 data dd/mm/aaaa, 3 moeda, 4 texto com quebra
    zip.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9D439"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>');
    sheets.forEach((sh, i) => {
      const cols = (sh.widths || []).map((w, k) => '<col min="' + (k + 1) + '" max="' + (k + 1) + '" width="' + w + '" customWidth="1"/>').join('');
      const rows = sh.rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => {
        const ref = colStr(ci + 1) + (ri + 1);
        const st = ri === 0 && sh.header !== false ? 1 : (sh.styles && sh.styles[ci]) || 0;
        if (v == null || v === '') return '<c r="' + ref + '" s="' + st + '"/>';
        if (typeof v === 'number') return '<c r="' + ref + '" s="' + st + '"><v>' + v + '</v></c>';
        if (/^\d{4}-\d{2}-\d{2}$/.test(v) && st === 2) return '<c r="' + ref + '" s="2"><v>' + isoToSerial(v) + '</v></c>';
        return '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><t xml:space="preserve">' + esc(clean(v)) + '</t></is></c>';
      }).join('') + '</row>').join('');
      zip.file('xl/worksheets/sheet' + (i + 1) + '.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' + (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + rows + '</sheetData></worksheet>');
    });
    return zip.generate({ type: 'uint8array', compression: 'DEFLATE' });
  }

  /** Marca células: troca textos exatos (ex.: "[FORNECEDOR 1]") por tags. Usado para preparar modelos. */
  function retag(zip, sheetName, map) {
    const sst = readSst(zip);
    const sh = sheetsOf(zip).find((x) => x.name === sheetName);
    const s = parseSheet(zip.file(sh.path).asText());
    for (const row of s.rows) for (const c of row.cells) {
      const ref = getAttr(c.attrs, 'r');
      if (Object.prototype.hasOwnProperty.call(map, ref)) { const v = map[ref]; if (v && typeof v === 'object' && v.formula) { c.inner = '<f>' + esc(v.formula) + '</f>'; c.attrs = setAttr(c.attrs, 't', null); } else setCellValue(c, v); }
    }
    // células que não existiam
    for (const [ref, v] of Object.entries(map)) {
      const p = splitRef(ref);
      let row = s.rows.find((r) => r.r === p.r);
      if (!row) { row = { r: p.r, attrs: ' r="' + p.r + '"', cells: [] }; s.rows.push(row); }
      if (!row.cells.some((c) => getAttr(c.attrs, 'r') === ref)) { const c = { attrs: ' r="' + ref + '"', inner: null }; if (v && typeof v === 'object' && v.formula) c.inner = '<f>' + esc(v.formula) + '</f>'; else setCellValue(c, v); row.cells.push(c); }
    }
    zip.file(sh.path, serializeSheet(s));
  }

  const api = { readWorkbook, listTags, fillTemplate, makeSimpleXlsx, deleteRows, retag, sheetsOf, mapRefs, serialToIso, isoToSerial, _parseSheet: parseSheet, _readSst: readSst, _cellText: cellText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XlsxEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
