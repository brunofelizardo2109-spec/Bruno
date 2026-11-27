/*
 * avanco.js — calendário de dias úteis e cálculo do avanço físico (genérico, qualquer obra).
 *
 * Previsto: cada serviço avança por igual nos seus dias úteis (seg a sex, sem feriados).
 * Executado: último % acumulado lançado para o serviço até a data.
 * Pesos: percentuais da obra por serviço (somam 100); vêm do custo, da duração ou do plano manual.
 * Earned Schedule (Lipke 2003; ISO 21508:2018; ANSI/PMI 19-006-2019): ES = instante em que o
 * previsto alcança o executado de hoje. SV(t) = ES − AT (dias úteis), SPI(t) = ES/AT e
 * término projetado = PD / SPI(t). Diferente do SPI por valor, não converge para 1 no fim da obra.
 */
(function (root) {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const ms = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const DIA = 86400000;

  // Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
  function pascoa(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return Date.UTC(y, mes - 1, dia);
  }
  /** Feriados nacionais (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023) e datas móveis usuais. */
  function feriadosNacionais(ano, op) {
    op = Object.assign({ carnaval: true, sextaSanta: true, corpus: true }, op || {});
    const f = [['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência'],
      ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Consciência Negra'], ['12-25', 'Natal']]
      .map(([md, nome]) => ({ data: ano + '-' + md, nome }));
    const p = pascoa(ano);
    if (op.carnaval) f.push({ data: iso(p - 48 * DIA), nome: 'Carnaval' }, { data: iso(p - 47 * DIA), nome: 'Carnaval' });
    if (op.sextaSanta) f.push({ data: iso(p - 2 * DIA), nome: 'Sexta-feira Santa' });
    if (op.corpus) f.push({ data: iso(p + 60 * DIA), nome: 'Corpus Christi' });
    return f.sort((a, b) => (a.data < b.data ? -1 : 1));
  }
  /** Feriados municipais: lista de {mmdd:'12-08', nome} repetidos todo ano, ou {data:'AAAA-MM-DD'} avulsos. */
  function feriadosPeriodo(inicio, fim, op, municipais) {
    const out = [];
    for (let y = +inicio.slice(0, 4); y <= +fim.slice(0, 4); y++) {
      out.push(...feriadosNacionais(y, op));
      for (const m of municipais || []) {
        if (m.mmdd) out.push({ data: y + '-' + m.mmdd, nome: m.nome || 'Feriado municipal' });
        else if (m.data && +m.data.slice(0, 4) === y) out.push({ data: m.data, nome: m.nome || 'Feriado' });
      }
    }
    return out.filter((f) => f.data >= inicio && f.data <= fim);
  }
  /** Dias úteis entre duas datas (inclusive). */
  function diasUteis(inicio, fim, feriados) {
    const fs = new Set((feriados || []).map((f) => (typeof f === 'string' ? f : f.data)));
    const out = [];
    for (let t = ms(inicio); t <= ms(fim); t += DIA) {
      const wd = new Date(t).getUTCDay();
      const s = iso(t);
      if (wd !== 0 && wd !== 6 && !fs.has(s)) out.push(s);
    }
    return out;
  }
  const PRESETS = {
    'Belo Horizonte/MG': [{ mmdd: '08-15', nome: 'Assunção de Nossa Senhora' }, { mmdd: '12-08', nome: 'Imaculada Conceição' }],
    'São Paulo/SP': [{ mmdd: '01-25', nome: 'Aniversário de São Paulo' }, { mmdd: '07-09', nome: 'Revolução Constitucionalista (estadual)' }],
    'Rio de Janeiro/RJ': [{ mmdd: '01-20', nome: 'São Sebastião' }, { mmdd: '04-23', nome: 'São Jorge (estadual)' }],
    'Brasília/DF': [{ mmdd: '04-21', nome: 'Fundação de Brasília' }, { mmdd: '11-30', nome: 'Dia do Evangélico' }],
  };

  // ---------------------------------------------------------------- modelo
  /**
   * cfg: {inicio, termino, feriados:[iso|{data}], servicos:[{id, etapa, etapa_nome, grupo, ambiente, descricao, inicio, termino, peso}],
   *       medicoes:[{data, criado_em, valores:{id:pct}}], limiares:{ok:-2, atencao:-5}, folga: dias úteis após o término}
   */
  function criar(cfg) {
    const fimCal = iso(ms(cfg.termino) + 400 * DIA);
    const dias = diasUteis(cfg.inicio, fimCal, cfg.feriados);
    const ate = (d) => { let lo = 0, hi = dias.length; while (lo < hi) { const m = (lo + hi) >> 1; if (dias[m] <= d) lo = m + 1; else hi = m; } return lo; };
    const total = cfg.servicos.reduce((s, r) => s + (Number(r.peso) || 0), 0) || 1;
    const servicos = cfg.servicos.map((s) => {
      const i0 = ate(s.inicio), i1 = ate(s.termino);
      // serviço que começa em feriado/fim de semana conta a partir do próximo dia útil
      const ini = dias[i0 - 1] === s.inicio ? i0 : i0 + 1;
      return Object.assign({}, s, { w: (Number(s.peso) || 0) / total, _i0: ini, _i1: Math.max(ini, i1) });
    });
    const PD = ate(cfg.termino); // duração planejada em dias úteis
    const lim = Object.assign({ ok: -2, atencao: -5 }, cfg.limiares || {});
    // medições: por serviço, lista ordenada (data, criado_em)
    const meds = [];
    for (const m of cfg.medicoes || []) {
      if (!m || !m.data || !m.valores) continue;
      for (const [id, pct] of Object.entries(m.valores)) meds.push({ id, d: String(m.data), k: String(m.data) + '|' + String(m.criado_em || ''), pct: Math.max(0, Math.min(100, Number(pct))) / 100 });
    }
    meds.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));

    const prevFrac = (s, d) => { const k = ate(d); if (k < s._i0) return 0; if (k >= s._i1) return 1; return (k - s._i0 + 1) / (s._i1 - s._i0 + 1); };
    const execMap = (d) => { const m = new Map(); for (const x of meds) { if (x.d > d) break; m.set(x.id, x.pct); } return m; };
    const situacao = (P, E, fem) => {
      const a = fem ? 'a' : 'o';
      if (E >= 99.95) return 'Concluíd' + a;
      if (P === 0) return E > 0 ? 'Adiantad' + a : 'A iniciar';
      const dv = E - P;
      return dv >= lim.ok ? (dv >= 0.05 && P < 99.95 ? 'Adiantad' + a : 'Em dia') : (dv >= lim.atencao ? 'Atenção' : 'Atrasad' + a);
    };

    function curva(ref) {
      const pts = []; const cur = new Map(); let j = 0;
      const ultimo = Math.max(PD, ate(ref)) + 5;
      for (let k = 1; k <= Math.min(dias.length, ultimo); k++) {
        const d = dias[k - 1];
        let p = 0, e = 0;
        for (const s of servicos) p += s.w * (k < s._i0 ? 0 : k >= s._i1 ? 1 : (k - s._i0 + 1) / (s._i1 - s._i0 + 1));
        while (j < meds.length && meds[j].d <= d) { cur.set(meds[j].id, meds[j].pct); j++; }
        for (const s of servicos) e += s.w * (cur.get(s.id) || 0);
        pts.push({ k, data: d, previsto: p * 100, executado: d <= ref ? e * 100 : null });
      }
      return pts;
    }

    function estado(ref) {
      const ex = execMap(ref);
      const linhas = servicos.map((s) => {
        const p = prevFrac(s, ref), e = ex.get(s.id) || 0;
        return Object.assign({}, s, { prev_f: p, exec_f: e, previsto: p * 100, executado: e * 100, desvio: (e - p) * 100, situacao: situacao(p * 100, e * 100) });
      });
      const P = linhas.reduce((a, r) => a + r.w * r.prev_f, 0) * 100;
      const E = linhas.reduce((a, r) => a + r.w * r.exec_f, 0) * 100;
      // Earned Schedule
      const AT = ate(ref);
      let ES = null;
      if (AT > 0) {
        let prevP = 0; ES = 0;
        for (let k = 1; k <= dias.length; k++) {
          let p = 0;
          for (const s of servicos) p += s.w * (k < s._i0 ? 0 : k >= s._i1 ? 1 : (k - s._i0 + 1) / (s._i1 - s._i0 + 1));
          p *= 100;
          if (p >= E - 1e-9) { ES = (k - 1) + (p > prevP ? (E - prevP) / (p - prevP) : 0); break; }
          prevP = p; ES = k;
          if (k > PD) break;
        }
      }
      const spi = AT > 0 && ES != null ? ES / Math.min(AT, Math.max(AT, 1)) : null;
      const atrasoDias = AT > 0 && ES != null ? ES - Math.min(AT, PD + 400) : null;
      let terminoProjetado = null;
      if (spi && spi > 0.05 && E < 99.95 && AT >= 5) { const k = Math.ceil(PD / spi); terminoProjetado = dias[Math.min(dias.length, k) - 1] || null; }
      if (E >= 99.95) terminoProjetado = null;
      const ultimaMedicao = meds.filter((m) => m.d <= ref).map((m) => m.d).pop() || null;
      return {
        ref, linhas, previsto: P, executado: E, desvio: E - P, falta: 100 - E,
        diasDecorridos: Math.min(AT, PD), diasTotal: PD, iniciada: ref >= cfg.inicio,
        situacao: situacao(P, E, true), es: ES, at: AT, spi, atrasoDias, terminoProjetado, ultimaMedicao,
      };
    }

    function agrupar(linhas, chave, ordem) {
      const g = new Map();
      for (const r of linhas) { const k = r[chave]; if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
      const keys = ordem ? ordem.filter((k) => g.has(k)).concat([...g.keys()].filter((k) => !ordem.includes(k))) : [...g.keys()];
      return keys.map((k) => {
        const rs = g.get(k); const w = rs.reduce((a, r) => a + r.w, 0) || 1;
        const P = rs.reduce((a, r) => a + r.w * r.prev_f, 0) / w * 100, E = rs.reduce((a, r) => a + r.w * r.exec_f, 0) / w * 100;
        return { chave: k, linhas: rs, peso: w * 100, previsto: P, executado: E, desvio: E - P, situacao: situacao(P, E, true),
          inicio: rs.reduce((a, r) => (r.inicio < a ? r.inicio : a), rs[0].inicio), termino: rs.reduce((a, r) => (r.termino > a ? r.termino : a), rs[0].termino) };
      });
    }

    function proximos(ref, n) {
      const prox = dias.filter((d) => d > ref).slice(0, n || 10);
      if (!prox.length) return { de: null, ate: null, linhas: [] };
      const de = prox[0], ateD = prox[prox.length - 1];
      const ex = execMap(ref);
      const linhas = servicos.filter((s) => s.inicio <= ateD && s.termino >= de && (ex.get(s.id) || 0) < 1)
        .map((s) => Object.assign({}, s, { executado: (ex.get(s.id) || 0) * 100 }))
        .sort((a, b) => (a.inicio < b.inicio ? -1 : a.inicio > b.inicio ? 1 : String(a.id) < String(b.id) ? -1 : 1));
      return { de, ate: ateD, linhas };
    }

    return { dias, ate, servicos, PD, curva, estado, agrupar, proximos, prevFrac, dataDoDiaUtil: (k) => dias[k - 1] || null };
  }

  /** Distribui serviços de uma etapa entre equipes em paralelo (cada equipe pega o próximo quando termina). */
  function sequenciar(etapaIni, etapaFim, itens, equipes, feriados) {
    const dias = diasUteis(etapaIni, etapaFim, feriados);
    const n = dias.length || 1;
    const durTot = itens.reduce((s, i) => s + (i.duracao || 1), 0);
    const escala = Math.min(1, (n * Math.max(1, equipes)) / durTot);
    const lanes = new Array(Math.max(1, equipes)).fill(0);
    return itens.map((it) => {
      const dur = Math.max(1, Math.round((it.duracao || 1) * escala));
      let j = 0; for (let k = 1; k < lanes.length; k++) if (lanes[k] < lanes[j]) j = k;
      const a = Math.min(lanes[j], n - 1), b = Math.min(a + dur - 1, n - 1);
      lanes[j] = b + 1;
      return Object.assign({}, it, { inicio: dias[a] || etapaIni, termino: dias[b] || etapaFim });
    });
  }

  const api = { pascoa: (y) => iso(pascoa(y)), feriadosNacionais, feriadosPeriodo, diasUteis, criar, sequenciar, PRESETS, iso, ms };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Avanco = api;
})(typeof window !== 'undefined' ? window : globalThis);
