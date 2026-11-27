/* Configuração da obra: dados → arquivos (cronograma, custos, projetos) → revisão → gerar painel.
   A IA propõe; o engenheiro revisa e confirma. Nada vai para o painel sem passar pela revisão. */
(function () {
  'use strict';
  const { h, icon } = K;
  const P = window.PromptsObra;
  let C; // contexto do app

  const novoWz = (cfg) => ({
    passo: 1,
    dados: Object.assign({ nome: '', codigo: '', cliente: '', endereco: '', empresa: '', cor: 'indigo', cidade: 'Belo Horizonte/MG', municipais: '', carnaval: true, sextaSanta: true, corpus: true, ok: -2, atencao: -5, inicio: '', termino: '' },
      cfg ? { nome: cfg.nome, codigo: cfg.codigo, cliente: cfg.cliente, endereco: cfg.endereco, empresa: cfg.empresa || '', cor: cfg.cor || 'indigo', cidade: cfg.cidade || 'Outra', municipais: (cfg.feriados_municipais || []).map((f) => (f.mmdd ? f.mmdd.slice(3) + '/' + f.mmdd.slice(0, 2) : K.br(f.data)) + ' ' + (f.nome || '')).join('\n'),
        carnaval: (cfg.opcoes || {}).carnaval !== false, sextaSanta: (cfg.opcoes || {}).sextaSanta !== false, corpus: (cfg.opcoes || {}).corpus !== false, ok: (cfg.limiares || {}).ok ?? -2, atencao: (cfg.limiares || {}).atencao ?? -5, inicio: cfg.inicio, termino: cfg.termino } : {}),
    arqs: { cronograma: null, custos: null, projetos: [] }, log: [], rodando: false, res: null, ctl: null,
  });

  function render(c, ctx) {
    C = ctx; const S = C.S;
    const page = h('div', { class: 'page' }); c.append(page);
    if (S.cfg && !S.wz) return resumo(page);
    if (!S.wz) S.wz = novoWz(null);
    const wz = S.wz;
    const passos = ['Dados da obra', 'Arquivos', 'Revisão'];
    page.append(h('div', { class: 'row between' }, h('h1', null, S.cfg ? 'Refazer o plano da obra' : 'Configurar a obra'),
      S.cfg ? h('button', { class: 'btn ghost', type: 'button', onclick: () => { S.wz = null; K.aplicarCor(S.cfg && S.cfg.cor); C.render(); } }, 'Cancelar') : ''),
    h('div', { class: 'row' }, passos.map((p, i) => h('span', { class: 'pill ' + (wz.passo === i + 1 ? 'accent' : wz.passo > i + 1 ? 'ok' : 'plain') }, (i + 1) + '. ' + p))));
    if (wz.passo === 1) passoDados(page, wz);
    else if (wz.passo === 2) passoArquivos(page, wz);
    else passoRevisao(page, wz);
  }

  // --------------------------------------------------------------- resumo
  function resumo(page) {
    const S = C.S, cfg = S.cfg;
    const nServ = S.etapas.reduce((s, e) => s + (e.servicos || []).length, 0);
    const fontes = (S.interno.fontes && S.interno.fontes.arquivos) || [];
    page.append(h('div', { class: 'row between' }, h('h1', null, 'Configuração'), h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: baixarModelo }, icon('download'), 'Modelo de cronograma'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { S.wz = novoWz(cfg); C.render(); } }, icon('refresh'), 'Refazer o plano'))),
    h('div', { class: 'grid two' },
      h('div', { class: 'card stack' }, h('h2', null, 'Obra'), linha('Nome', cfg.nome), linha('Código', cfg.codigo), linha('Construtora', cfg.empresa), linha('Cor do app', (K.CORES[cfg.cor] || K.CORES.indigo).nome), linha('Cliente', cfg.cliente), linha('Endereço', cfg.endereco),
        linha('Período', K.br(cfg.inicio) + ' a ' + K.br(cfg.termino)), linha('Feriados municipais', (cfg.feriados_municipais || []).map((f) => f.nome).join(', ') || '—'),
        linha('Situação', 'em dia até ' + (cfg.limiares || {}).ok + ' p.p. · atenção até ' + (cfg.limiares || {}).atencao + ' p.p.'),
        h('div', { class: 'row end' }, h('button', { class: 'btn sm', type: 'button', onclick: editarDados }, 'Editar dados'))),
      h('div', { class: 'card stack' }, h('h2', null, 'Plano'), linha('Etapas', S.etapas.length), linha('Serviços', nServ), linha('Ambientes', (cfg.ambientes || []).length),
        linha('Peso', { custo: 'Custo orçado por etapa', duracao: 'Dias úteis por etapa', manual: 'Plano detalhado importado' }[cfg.peso] || cfg.peso),
        linha('Gerado em', K.quando(cfg.atualizado_em)),
        fontes.length ? h('div', { class: 'stack', style: { gap: '4px' } }, h('span', { class: 'small muted' }, 'Arquivos analisados'), fontes.map((f) => h('div', { class: 'small' }, h('span', { class: 'tag' }, f.tipo), ' ', f.nome, h('span', { class: 'mono faint' }, ' sha256 ' + String(f.sha256 || '').slice(0, 12))))) : '')));
  }
  const linha = (k, v) => h('div', { class: 'row between', style: { borderBottom: '1px solid var(--line)', paddingBottom: '6px' } }, h('span', { class: 'muted small' }, k), h('span', { style: { textAlign: 'right' } }, v == null || v === '' ? '—' : String(v)));

  function editarDados() {
    const S = C.S; const wz = novoWz(S.cfg); const body = h('div', { class: 'stack' }); formDados(body, wz.dados, true);
    K.modal({ title: 'Dados da obra', body, wide: true, onClose: () => K.aplicarCor(C.S.cfg && C.S.cfg.cor), actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Salvar', kind: 'primary', onClick: async () => {
      const d = wz.dados; const err = validarDados(d, true); if (err) { K.toast(err, 'bad'); return false; }
      try { await K.cap.db.doc('obra/config').update(Object.assign(dadosParaCfg(d), { atualizado_em: new Date().toISOString() })); K.toast('Dados da obra salvos.'); } catch (e) { K.toast(K.dbErro(e), 'bad'); return false; }
    } }] });
  }

  // --------------------------------------------------------------- passo 1
  function formDados(box, d, edicao) {
    const inp = (k, label, attrs) => h('label', { class: 'field' + ((attrs && attrs.full) ? ' full' : '') }, h('span', null, label), h('input', Object.assign({ class: 'input', id: 'd-' + k, value: d[k] ?? '', oninput: (e) => { d[k] = e.target.type === 'number' ? Number(e.target.value) : e.target.value; } }, attrs || {}, { full: null })));
    const cidade = h('select', { class: 'input', id: 'd-cidade' }, Object.keys(Avanco.PRESETS).concat(['Outra']).map((c) => h('option', { value: c }, c)));
    cidade.value = d.cidade || 'Outra';
    const mun = h('textarea', { class: 'input', id: 'd-mun', rows: 3, placeholder: 'Um por linha: dd/mm Nome do feriado' }, d.municipais || '');
    cidade.addEventListener('change', () => { d.cidade = cidade.value; const p = Avanco.PRESETS[cidade.value]; if (p) { d.municipais = p.map((f) => f.mmdd.slice(3) + '/' + f.mmdd.slice(0, 2) + ' ' + f.nome).join('\n'); mun.value = d.municipais; } });
    mun.addEventListener('input', () => { d.municipais = mun.value; });
    const cor = K.seletorCor('d-cor', d.cor); cor.addEventListener('change', () => { d.cor = cor.value; K.aplicarCor(d.cor); });
    const chk = (k, label) => h('label', { class: 'row', style: { gap: '6px' } }, h('input', { type: 'checkbox', id: 'd-' + k, checked: d[k], onchange: (e) => { d[k] = e.target.checked; } }), label);
    box.append(h('div', { class: 'form' },
      inp('nome', 'Nome da obra *', { required: true, placeholder: 'Ex.: Ap 101 – Residência Silva' }), inp('codigo', 'Código', { placeholder: 'Ex.: Obra 44' }), inp('cliente', 'Cliente'),
      inp('endereco', 'Endereço da obra', { full: true }),
      inp('empresa', 'Construtora (aparece no topo do painel)', { placeholder: 'Deixe em branco para não exibir' }),
      h('label', { class: 'field' }, h('span', null, 'Cor do app'), cor),
      inp('inicio', 'Início' + (edicao ? '' : ' (vem do cronograma)'), { type: 'date' }), inp('termino', 'Término / entrega' + (edicao ? '' : ' (vem do cronograma)'), { type: 'date' }),
      h('label', { class: 'field' }, h('span', null, 'Cidade (feriados municipais)'), cidade),
      h('label', { class: 'field full' }, h('span', null, 'Feriados municipais'), mun),
      h('div', { class: 'field full' }, h('span', null, 'Datas móveis consideradas feriado'), h('div', { class: 'row' }, chk('carnaval', 'Carnaval (seg e ter)'), chk('sextaSanta', 'Sexta-feira Santa'), chk('corpus', 'Corpus Christi'))),
      inp('ok', 'Em dia até (p.p.)', { type: 'number', step: 0.5, max: 0 }), inp('atencao', 'Atenção até (p.p.)', { type: 'number', step: 0.5, max: 0 })));
  }
  function municipais(txt) {
    const out = [];
    for (const l of String(txt || '').split('\n')) {
      const m = /^\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*[-–:]?\s*(.*)$/.exec(l);
      if (!m) continue;
      const dd = m[1].padStart(2, '0'), mm = m[2].padStart(2, '0');
      if (m[3]) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; out.push({ data: y + '-' + mm + '-' + dd, nome: m[4].trim() || 'Feriado' }); } else out.push({ mmdd: mm + '-' + dd, nome: m[4].trim() || 'Feriado municipal' });
    }
    return out;
  }
  const dadosParaCfg = (d) => ({ nome: d.nome.trim(), codigo: (d.codigo || '').trim(), cliente: (d.cliente || '').trim(), endereco: (d.endereco || '').trim(), empresa: (d.empresa || '').trim(), cor: d.cor || 'indigo', cidade: d.cidade,
    feriados_municipais: municipais(d.municipais), opcoes: { carnaval: !!d.carnaval, sextaSanta: !!d.sextaSanta, corpus: !!d.corpus },
    limiares: { ok: Number(d.ok) || -2, atencao: Number(d.atencao) || -5 }, ...(d.inicio ? { inicio: d.inicio } : {}), ...(d.termino ? { termino: d.termino } : {}) });
  function validarDados(d, exigeDatas) {
    if (!d.nome || !d.nome.trim()) return 'Informe o nome da obra.';
    if (Number(d.atencao) > Number(d.ok)) return 'O limite de atenção deve ser menor (mais negativo) que o de em dia.';
    if (exigeDatas && (!d.inicio || !d.termino)) return 'Informe início e término.';
    if (d.inicio && d.termino && d.termino < d.inicio) return 'O término é anterior ao início.';
    return null;
  }
  function passoDados(page, wz) {
    const box = h('div', { class: 'card' }); formDados(box, wz.dados, false); page.append(box,
      h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { const e = validarDados(wz.dados); if (e) { K.toast(e, 'bad'); return; } wz.passo = 2; C.render(); } }, 'Continuar')));
  }

  // --------------------------------------------------------------- passo 2
  function passoArquivos(page, wz) {
    const a = wz.arqs;
    const fileRow = (f, onRm) => h('div', { class: 'file' }, icon('file'), h('span', { class: 'nm' }, f.name), h('span', { class: 'small faint' }, Math.round(f.size / 1024) + ' KB'), h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'Remover ' + f.name, onclick: onRm }, icon('x')));
    const slot = (titulo, desc, key, accept, multiple) => h('div', { class: 'card stack' }, h('div', null, h('h2', null, titulo), h('p', { class: 'small muted' }, desc)),
      multiple ? a[key].map((f, i) => fileRow(f, () => { a[key].splice(i, 1); C.render(); })) : (a[key] ? fileRow(a[key], () => { a[key] = null; C.render(); }) : ''),
      (!multiple && a[key]) ? '' : K.dropzone({ id: 'f-' + key, label: multiple ? 'Adicionar PDFs' : 'Escolher arquivo', hint: accept.replace(/\./g, '').toUpperCase().replace(/,/g, ' · '), accept, multiple, onFiles: (fs) => { if (multiple) a[key].push(...fs); else a[key] = fs[0]; C.render(); } }));
    page.append(
      h('div', { class: 'note info' }, icon('info'), h('div', null, 'O Claude lê os arquivos aqui no navegador e propõe etapas, custos por etapa e ambientes. Você revisa tudo no próximo passo. ', h('b', null, 'Melhor resultado: '), 'cronograma exportado em Excel no nosso modelo (as datas e custos entram sem interpretação). ', h('button', { class: 'btn sm', type: 'button', onclick: baixarModelo, style: { marginLeft: '6px' } }, icon('download'), 'Baixar modelo'))),
      h('div', { class: 'grid two' },
        slot('Cronograma', 'Etapas com início e término. PDF do MS Project/Excel, planilha ou o nosso modelo.', 'cronograma', '.pdf,.xlsx,.csv', false),
        slot('Planilha de custos', 'Orçamento da obra. Define o peso de cada etapa no avanço.', 'custos', '.xlsx,.csv,.pdf', false)),
      slot('Projetos', 'Pranchas de arquitetura (PDF). Servem para listar os ambientes da obra.', 'projetos', '.pdf', true));
    if (wz.log.length || wz.rodando) page.append(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', null, 'Análise'), wz.rodando ? h('button', { class: 'btn sm', type: 'button', onclick: () => wz.ctl && wz.ctl.abort() }, 'Parar') : ''),
      wz.rodando ? h('div', { class: 'progress' }, h('i')) : '', h('div', { class: 'log', id: 'wz-log' }, wz.log.join('\n'))));
    page.append(h('div', { class: 'row between' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => { wz.passo = 1; C.render(); } }, icon('back'), 'Voltar'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', disabled: wz.rodando, onclick: () => { wz.res = planoVazio(wz); wz.passo = 3; C.render(); } }, 'Montar à mão'),
        h('button', { class: 'btn primary', type: 'button', disabled: wz.rodando || !a.cronograma, onclick: () => analisar(wz) }, icon('spark'), 'Analisar com Claude'))));
  }
  const planoVazio = (wz) => ({ etapas: [{ codigo: '01', nome: '', grupo: 'Outros', inicio: wz.dados.inicio || K.today(), termino: wz.dados.termino || K.today(), custo: null, marco: false, dist: 'paralelo', equipes: 2 }], ambientes: [{ nome: 'Geral', tipo: 'geral' }], matriz: {}, peso: 'duracao', avisos: [], fontes: [], custosInfo: null });

  function baixarModelo() {
    (async () => {
      await K.libs('pizzip');
      const rows = [['Código', 'Etapa', 'Início', 'Término', 'Custo (R$)', 'Ambientes (separe por ;)', 'Grupo'],
        ['01', 'Mobilização e proteções', '2027-01-04', '2027-01-08', 12000, 'Geral', 'Mobilização'],
        ['02', 'Demolições', '2027-01-11', '2027-01-29', 38000, 'Sala; Cozinha; Banho social', 'Demolição'],
        ['03', 'Instalações elétricas e hidráulicas', '2027-02-01', '2027-02-26', 95000, 'Sala; Cozinha; Banho social', 'Instalações']];
      const bytes = XlsxEngine.makeSimpleXlsx([{ name: 'Cronograma', rows, widths: [9, 46, 13, 13, 15, 40, 16], styles: [0, 4, 2, 2, 3, 4, 0] },
        { name: 'Grupos', rows: [['Grupos aceitos']].concat(P.GRUPOS.map((g) => [g])), widths: [24] }]);
      await K.baixar('Modelo de cronograma.xlsx', bytes);
    })().catch(() => K.toast('Não foi possível gerar o modelo.', 'bad'));
  }

  // --------------------------------------------------------------- leitura
  const isoDe = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && v > 20000 && v < 80000) return XlsxEngine.serialToIso(v);
    const s = String(v).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    return null;
  };
  function csvRows(txt) {
    const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (ch !== '\r') cur += ch;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows.map((r) => r.map((x) => (x === '' ? null : x)));
  }
  async function lerPlanilha(file) {
    const buf = await K.lerBuffer(file);
    if (/\.csv$/i.test(file.name)) return { buf, sheets: [{ name: file.name, rows: csvRows(new TextDecoder().decode(buf)) }] };
    await K.libs('pizzip');
    return { buf, sheets: XlsxEngine.readWorkbook(buf, { maxRows: 6000 }) };
  }
  const tsv = (sheets, limite) => { let out = ''; for (const sh of sheets) { out += '### Aba: ' + sh.name + '\n'; sh.rows.forEach((r, i) => { if (r && r.some((x) => x != null && x !== '')) out += (i + 1) + '\t' + r.map((x) => (x == null ? '' : String(x).replace(/\s+/g, ' '))).join('\t') + '\n'; }); if (out.length > limite) break; } return K.corta(out, limite); };
  // Reconhece o nosso modelo (ou qualquer planilha com Etapa/Início/Término no cabeçalho).
  function cronogramaDireto(sheets) {
    const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    for (const sh of sheets) {
      for (let r = 0; r < Math.min(15, sh.rows.length); r++) {
        const hdr = (sh.rows[r] || []).map(norm);
        const ci = (re) => hdr.findIndex((x) => re.test(x));
        const cE = ci(/^(etapa|atividade|servico|tarefa|nome)/), cI = ci(/^(inicio|data de inicio|comeco)/), cT = ci(/^(termino|fim|data de termino|conclusao)/);
        if (cE < 0 || cI < 0 || cT < 0) continue;
        const cC = ci(/^(codigo|cod|item|id|edt|n)/), cV = ci(/^(custo|valor|orcamento)/), cA = ci(/^ambiente/), cG = ci(/^grupo/);
        const etapas = [], matriz = {}; const ambs = new Set();
        for (let k = r + 1; k < sh.rows.length; k++) {
          const row = sh.rows[k] || []; const nome = row[cE];
          if (!nome || !String(nome).trim()) continue;
          const ini = isoDe(row[cI]), fim = isoDe(row[cT]);
          const codigo = cC >= 0 && row[cC] != null ? String(row[cC]).trim() : String(etapas.length + 1).padStart(2, '0');
          const grupo = cG >= 0 && row[cG] ? String(row[cG]).trim() : 'Outros';
          etapas.push({ codigo, nome: String(nome).trim(), grupo: P.GRUPOS.includes(grupo) ? grupo : grupo || 'Outros', inicio: ini, termino: fim, custo: cV >= 0 ? (K.parseNum(row[cV]) || null) : null });
          if (cA >= 0 && row[cA]) { const l = String(row[cA]).split(/[;,]/).map((x) => x.trim()).filter(Boolean); matriz[codigo] = l; l.forEach((x) => ambs.add(x)); }
        }
        if (etapas.length) return { etapas, matriz: Object.keys(matriz).length ? matriz : null, ambientes: [...ambs] };
      }
    }
    return null;
  }

  // --------------------------------------------------------------- análise
  async function analisar(wz) {
    const S = C.S; const a = wz.arqs;
    wz.rodando = true; wz.log = []; wz.ctl = new AbortController();
    const log = (t) => { wz.log.push(t); const el = document.getElementById('wz-log'); if (el) { el.textContent = wz.log.join('\n'); el.scrollTop = el.scrollHeight; } };
    C.render();
    const res = { etapas: [], ambientes: [{ nome: 'Geral', tipo: 'geral' }], matriz: {}, peso: 'duracao', avisos: [], fontes: [], custosInfo: null };
    const ia = async (rotulo, prompt, tier, imgs) => {
      log('→ ' + rotulo + ' (Claude, ' + Math.round(prompt.length / 1000) + ' mil caracteres)…');
      let tick = 0;
      const r = await K.iaJson(prompt, { tier, signal: wz.ctl.signal, images: imgs, onText: () => { if (++tick % 40 === 0) log('   … escrevendo'); } });
      log('   ok');
      return r;
    };
    try {
      if (!K.cap.sample) throw Object.assign(new Error(''), { code: 'sampling_disabled' });
      // 1. cronograma
      let crono = null;
      const fc = a.cronograma;
      log('Lendo cronograma: ' + fc.name);
      if (/\.(xlsx|csv)$/i.test(fc.name)) {
        const { buf, sheets } = await lerPlanilha(fc);
        res.fontes.push({ tipo: 'Cronograma', nome: fc.name, sha256: await K.sha256(buf), bytes: fc.size });
        crono = cronogramaDireto(sheets);
        if (crono) log('   modelo reconhecido: ' + crono.etapas.length + ' etapas lidas direto da planilha (sem interpretação).');
        else crono = await ia('Interpretando cronograma', P.cronograma(tsv(sheets, 150000)), 'default');
      } else {
        const buf = await K.lerBuffer(fc);
        res.fontes.push({ tipo: 'Cronograma', nome: fc.name, sha256: await K.sha256(buf), bytes: fc.size });
        const t = await K.pdfTexto(buf, { maxPages: 40, onPage: (i, n) => { if (i === n) log('   ' + n + ' página(s) lidas'); } });
        if (t.chars < 200) throw new Error('O PDF do cronograma não tem texto (parece escaneado). Exporte do MS Project/Excel em PDF com texto ou use o modelo em Excel.');
        crono = await ia('Interpretando cronograma', P.cronograma(K.corta(t.pages.map((p, i) => '--- página ' + (i + 1) + ' ---\n' + p).join('\n'), 180000)), 'default');
      }
      res.etapas = (crono.etapas || []).filter((e) => e && e.nome).map((e, i) => ({ codigo: String(e.codigo || String(i + 1).padStart(2, '0')), nome: String(e.nome).trim(), grupo: P.GRUPOS.includes(e.grupo) ? e.grupo : (e.grupo || 'Outros'),
        inicio: isoDe(e.inicio), termino: isoDe(e.termino), custo: e.custo ?? null, marco: false, dist: 'paralelo', equipes: 2 }));
      if (!res.etapas.length) throw new Error('Nenhuma etapa encontrada no cronograma.');
      (crono.avisos || []).forEach((x) => res.avisos.push('Cronograma: ' + x));
      if (crono.obra) { if (!wz.dados.inicio && crono.obra.inicio) wz.dados.inicio = isoDe(crono.obra.inicio); if (!wz.dados.termino && crono.obra.termino) wz.dados.termino = isoDe(crono.obra.termino); if (!wz.dados.nome && crono.obra.nome) wz.dados.nome = crono.obra.nome; }
      if (crono.matriz) res.matriz = crono.matriz;
      if (crono.ambientes && crono.ambientes.length) crono.ambientes.forEach((n) => { if (!res.ambientes.some((x) => x.nome === n)) res.ambientes.push({ nome: n, tipo: '' }); });
      (crono.marcos || []).forEach((m) => res.avisos.push('Marco no cronograma: ' + m.nome + ' em ' + K.br(isoDe(m.data))));
      // 2. custos
      let trechos = {};
      if (a.custos) {
        log('Lendo planilha de custos: ' + a.custos.name);
        let txt, buf;
        if (/\.pdf$/i.test(a.custos.name)) { buf = await K.lerBuffer(a.custos); const t = await K.pdfTexto(buf, { maxPages: 60 }); txt = K.corta(t.pages.join('\n'), 170000); }
        else { const r = await lerPlanilha(a.custos); buf = r.buf; txt = tsv(r.sheets, 170000); }
        res.fontes.push({ tipo: 'Custos', nome: a.custos.name, sha256: await K.sha256(buf), bytes: a.custos.size });
        const cu = await ia('Distribuindo custos pelas etapas', P.custos(res.etapas, txt), 'complex');
        const porCod = Object.fromEntries((cu.etapas || []).map((x) => [String(x.codigo), x]));
        for (const e of res.etapas) { const x = porCod[e.codigo]; if (x && Number(x.custo) > 0) e.custo = Number(x.custo); if (x && x.trechos) trechos[e.codigo] = x.trechos.slice(0, 6); }
        const soma = res.etapas.reduce((s, e) => s + (Number(e.custo) || 0), 0) + (cu.sem_etapa || []).reduce((s, x) => s + (Number(x.valor) || 0), 0);
        res.custosInfo = { criterio: cu.criterio || '', total_planilha: cu.total_planilha ?? null, sem_etapa: cu.sem_etapa || [], soma };
        if (cu.total_planilha && Math.abs(soma - cu.total_planilha) / cu.total_planilha > 0.005) res.avisos.push('Custos: a soma distribuída (' + K.brl(soma) + ') difere do total da planilha (' + K.brl(cu.total_planilha) + '). Confira antes de gerar.');
        (cu.avisos || []).forEach((x) => res.avisos.push('Custos: ' + x));
        if (res.etapas.every((e) => Number(e.custo) > 0)) res.peso = 'custo';
      } else if (res.etapas.every((e) => Number(e.custo) > 0)) res.peso = 'custo';
      // 3. projetos → ambientes
      if (a.projetos.length) {
        let texto = ''; const imgs = [];
        const lim = await K.iaLimites();
        for (const f of a.projetos) {
          log('Lendo projeto: ' + f.name);
          const buf = await K.lerBuffer(f);
          res.fontes.push({ tipo: 'Projeto', nome: f.name, sha256: await K.sha256(buf), bytes: f.size });
          const t = await K.pdfTexto(buf, { maxPages: 30 });
          texto += '\n### ' + f.name + '\n' + t.pages.join('\n');
          if (t.chars / Math.max(1, t.lidas) < 80 && lim && lim.images && imgs.length < lim.images.maxCount) {
            log('   pouco texto: enviando imagens das pranchas');
            const blobs = await K.pdfImagens(buf, [1, 2, 3].slice(0, lim.images.maxCount - imgs.length), 1600);
            imgs.push(...blobs);
          }
        }
        const am = await ia('Identificando ambientes', P.ambientes(K.corta(texto, 150000), imgs.length > 0), 'default', imgs);
        for (const x of am.ambientes || []) if (x && x.nome && !res.ambientes.some((y) => y.nome.toLowerCase() === String(x.nome).toLowerCase())) res.ambientes.push({ nome: String(x.nome).trim(), tipo: x.tipo || '', area: x.area_m2 ?? null });
        (am.avisos || []).forEach((x) => res.avisos.push('Projetos: ' + x));
      }
      // 4. matriz etapa × ambiente
      if (!Object.keys(res.matriz).length) {
        if (res.ambientes.length > 1) {
          const mx = await ia('Definindo os ambientes de cada etapa', P.matriz(res.etapas, res.ambientes.filter((x) => x.nome !== 'Geral'), trechos), 'complex');
          const nomes = new Set(res.ambientes.map((x) => x.nome));
          for (const r of mx.matriz || []) res.matriz[String(r.codigo)] = (r.ambientes || []).map((n) => String(n).replace(/\s*\([^)]*\)\s*$/, '').trim()).filter((n) => nomes.has(n));
          (mx.avisos || []).forEach((x) => res.avisos.push('Ambientes por etapa: ' + x));
        } else for (const e of res.etapas) res.matriz[e.codigo] = ['Geral'];
      }
      // marcos padrão: última etapa de cada grupo
      const ultimoDoGrupo = {}; for (const e of res.etapas) if (e.termino && (!ultimoDoGrupo[e.grupo] || e.termino > ultimoDoGrupo[e.grupo].termino)) ultimoDoGrupo[e.grupo] = e;
      Object.values(ultimoDoGrupo).forEach((e) => { e.marco = true; });
      if (!wz.dados.inicio) wz.dados.inicio = res.etapas.map((e) => e.inicio).filter(Boolean).sort()[0] || '';
      if (!wz.dados.termino) wz.dados.termino = res.etapas.map((e) => e.termino).filter(Boolean).sort().pop() || '';
      log('Pronto. Revise o plano.');
      wz.res = res; wz.passo = 3;
    } catch (e) {
      log('✕ ' + (e && e.code ? K.iaMsg(e) : (e && e.message) || 'Falha na análise.'));
      K.toast(e && e.code ? K.iaMsg(e) : (e && e.message) || 'Falha na análise.', 'bad');
    } finally { wz.rodando = false; wz.ctl = null; C.render(); }
  }

  // --------------------------------------------------------------- passo 3
  function feriadosDe(d) { const ini = d.inicio || K.today(); const fim = String(+(d.termino || ini).slice(0, 4) + 3) + '-12-31'; return Avanco.feriadosPeriodo(ini, fim, { carnaval: d.carnaval, sextaSanta: d.sextaSanta, corpus: d.corpus }, municipais(d.municipais)); }
  function passoRevisao(page, wz) {
    const r = wz.res, d = wz.dados;
    const fer = feriadosDe(d);
    const du = (a, b) => (a && b && b >= a ? Avanco.diasUteis(a, b, fer).length : 0);
    const somaC = r.etapas.reduce((s, e) => s + (Number(e.custo) || 0), 0), somaD = r.etapas.reduce((s, e) => s + du(e.inicio, e.termino), 0);
    const pesoE = (e) => (r.peso === 'custo' ? (somaC ? (Number(e.custo) || 0) / somaC : 0) : (somaD ? du(e.inicio, e.termino) / somaD : 0)) * 100;
    const problemas = validarPlano(wz, fer);
    const redraw = () => C.render();

    if (r.avisos.length) page.append(h('details', { class: 'note warn', open: true }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, r.avisos.length + ' observação(ões) da análise — leia antes de gerar'), h('ul', { style: { margin: '8px 0 0', paddingLeft: '18px' } }, r.avisos.map((x) => h('li', null, x)))));
    if (r.custosInfo) page.append(h('div', { class: 'note' }, icon('info'), h('div', null, 'Custos: ' + (r.custosInfo.criterio || '') + ' Distribuído nas etapas: ' + K.brl(somaC) + '.', r.custosInfo.total_planilha ? ' Total da planilha: ' + K.brl(r.custosInfo.total_planilha) + '.' : '',
      (r.custosInfo.sem_etapa || []).length ? ' Fora das etapas (não pesam no avanço): ' + r.custosInfo.sem_etapa.map((x) => x.descricao + ' ' + K.brl(x.valor)).join('; ') + '.' : '')));

    // período e peso
    page.append(h('div', { class: 'card row between' },
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Período da obra'), h('input', { class: 'input', type: 'date', id: 'rv-ini', value: d.inicio || '', style: { width: '150px' }, onchange: (e) => { d.inicio = e.target.value; redraw(); } }), '→', h('input', { class: 'input', type: 'date', id: 'rv-fim', value: d.termino || '', style: { width: '150px' }, onchange: (e) => { d.termino = e.target.value; redraw(); } })),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Peso das etapas'), h('div', { class: 'seg', role: 'group' },
        h('button', { type: 'button', 'aria-pressed': r.peso === 'custo' ? 'true' : 'false', onclick: () => { r.peso = 'custo'; redraw(); } }, 'Custo'),
        h('button', { type: 'button', 'aria-pressed': r.peso === 'duracao' ? 'true' : 'false', onclick: () => { r.peso = 'duracao'; redraw(); } }, 'Dias úteis')))));

    // etapas
    const tb = h('tbody');
    r.etapas.forEach((e, i) => {
      const set = (k, cast) => (ev) => { e[k] = cast ? cast(ev.target.value) : ev.target.value; };
      const grupoSel = h('select', { class: 'input', style: { minWidth: '150px' }, onchange: (ev) => { e.grupo = ev.target.value; } }, P.GRUPOS.concat(P.GRUPOS.includes(e.grupo) ? [] : [e.grupo]).map((g) => h('option', { value: g }, g))); grupoSel.value = e.grupo;
      const dist = h('select', { class: 'input', style: { minWidth: '130px' }, onchange: (ev) => { e.dist = ev.target.value; redraw(); } }, h('option', { value: 'paralelo' }, 'Paralelo'), h('option', { value: 'sequencia' }, 'Em sequência')); dist.value = e.dist || 'paralelo';
      tb.append(h('tr', null,
        h('td', { class: 'c' }, h('input', { type: 'checkbox', 'aria-label': 'Marco ao fim da etapa', checked: e.marco, onchange: (ev) => { e.marco = ev.target.checked; } })),
        h('td', null, h('input', { class: 'input mono', value: e.codigo, style: { width: '64px' }, onchange: set('codigo') })),
        h('td', { style: { minWidth: '220px' } }, h('input', { class: 'input', value: e.nome, onchange: set('nome') })),
        h('td', null, grupoSel),
        h('td', null, h('input', { class: 'input', type: 'date', value: e.inicio || '', onchange: (ev) => { e.inicio = ev.target.value; redraw(); } })),
        h('td', null, h('input', { class: 'input', type: 'date', value: e.termino || '', onchange: (ev) => { e.termino = ev.target.value; redraw(); } })),
        h('td', { class: 'n' }, String(du(e.inicio, e.termino))),
        h('td', null, h('input', { class: 'input', inputmode: 'decimal', value: e.custo == null ? '' : K.num(e.custo, 2), style: { width: '130px', textAlign: 'right' }, onchange: (ev) => { const v = K.parseNum(ev.target.value); e.custo = isNaN(v) ? null : v; redraw(); } })),
        h('td', { class: 'n', style: { fontWeight: 600 } }, K.pct(pesoE(e), 1)),
        h('td', null, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, dist, e.dist === 'sequencia' ? h('input', { class: 'input', type: 'number', min: 1, max: 9, value: e.equipes || 2, title: 'Equipes em paralelo', 'aria-label': 'Equipes', style: { width: '58px' }, onchange: (ev) => { e.equipes = Math.max(1, Number(ev.target.value) || 1); } }) : '')),
        h('td', null, h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'Remover etapa', onclick: () => { r.etapas.splice(i, 1); redraw(); } }, icon('trash')))));
    });
    page.append(h('section', { class: 'card flush' }, h('div', { class: 'card-h' }, h('h2', null, 'Etapas (' + r.etapas.length + ')'), h('button', { class: 'btn sm', type: 'button', onclick: () => { const last = r.etapas[r.etapas.length - 1] || {}; r.etapas.push({ codigo: String(r.etapas.length + 1).padStart(2, '0'), nome: '', grupo: 'Outros', inicio: last.termino || d.inicio, termino: last.termino || d.termino, custo: null, marco: false, dist: 'paralelo', equipes: 2 }); redraw(); } }, icon('plus'), 'Etapa')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Marco', 'Código', 'Etapa', 'Grupo', 'Início', 'Término', 'DU', 'Custo (R$)', 'Peso', 'Distribuição nos ambientes', ''].map((t, i) => h('th', { class: i === 6 || i === 8 ? 'n' : null }, t)))), tb))));

    // ambientes
    const novo = h('input', { class: 'input', placeholder: 'Novo ambiente', id: 'rv-amb', style: { width: '200px' } });
    page.append(h('section', { class: 'card stack' }, h('h2', null, 'Ambientes (' + r.ambientes.length + ')'),
      h('div', { class: 'row' }, r.ambientes.map((a, i) => h('span', { class: 'tag', style: { height: '26px', gap: '4px' } }, a.nome, a.tipo ? h('span', { class: 'faint' }, '· ' + a.tipo) : '', a.nome === 'Geral' ? '' : h('button', { class: 'btn ghost sm', type: 'button', style: { height: '20px', padding: '0 4px' }, 'aria-label': 'Remover ' + a.nome, onclick: () => { r.ambientes.splice(i, 1); for (const k of Object.keys(r.matriz)) r.matriz[k] = (r.matriz[k] || []).filter((n) => n !== a.nome); redraw(); } }, icon('x'))))),
      h('div', { class: 'row' }, novo, h('button', { class: 'btn sm', type: 'button', onclick: () => { const n = novo.value.trim(); if (n && !r.ambientes.some((x) => x.nome === n)) { r.ambientes.push({ nome: n, tipo: '' }); redraw(); } } }, icon('plus'), 'Adicionar'))));

    // matriz
    const ambs = r.ambientes.map((a) => a.nome);
    const mtb = h('tbody');
    for (const e of r.etapas) {
      const lst = r.matriz[e.codigo] || (r.matriz[e.codigo] = []);
      mtb.append(h('tr', null, h('td', { style: { whiteSpace: 'nowrap' } }, h('span', { class: 'mono faint' }, e.codigo + ' '), (e.nome || '').slice(0, 42)),
        ambs.map((a) => h('td', { class: 'c' }, h('input', { type: 'checkbox', 'aria-label': e.nome + ' em ' + a, checked: lst.includes(a), onchange: (ev) => { const L = r.matriz[e.codigo]; if (ev.target.checked) { if (!L.includes(a)) L.push(a); } else r.matriz[e.codigo] = L.filter((x) => x !== a); } })))));
    }
    page.append(h('section', { class: 'card flush' }, h('div', { class: 'card-h' }, h('h2', null, 'Onde cada etapa acontece'), h('span', { class: 'small faint' }, 'Cada marcação vira um serviço no painel e no lançamento')),
      h('div', { class: 'tw', style: { maxHeight: '520px', overflow: 'auto' } }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Etapa'), ambs.map((a) => h('th', { class: 'c', style: { writingMode: ambs.length > 8 ? 'vertical-rl' : null, transform: ambs.length > 8 ? 'rotate(180deg)' : null, whiteSpace: 'nowrap' } }, a)))), mtb))));

    if (problemas.length) page.append(h('div', { class: 'note bad' }, icon('alert'), h('div', null, h('b', null, 'Corrija antes de gerar:'), h('ul', { style: { margin: '6px 0 0', paddingLeft: '18px' } }, problemas.map((p) => h('li', null, p))))));
    page.append(h('div', { class: 'row between' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => { wz.passo = 2; C.render(); } }, icon('back'), 'Voltar'),
      h('button', { class: 'btn primary lg', type: 'button', disabled: problemas.length > 0, onclick: () => gerar(wz) }, icon('check'), C.S.cfg ? 'Substituir o plano e atualizar o painel' : 'Gerar painel')));
  }

  function validarPlano(wz, fer) {
    const r = wz.res, d = wz.dados, out = [];
    const e1 = validarDados(d, true); if (e1) out.push(e1);
    if (!r.etapas.length) out.push('Inclua ao menos uma etapa.');
    const cods = new Set();
    for (const e of r.etapas) {
      const n = (e.codigo || '?') + ' ' + (e.nome || '');
      if (!e.nome || !e.nome.trim()) out.push('Etapa ' + (e.codigo || '?') + ' sem nome.');
      if (cods.has(e.codigo)) out.push('Código repetido: ' + e.codigo + '.'); cods.add(e.codigo);
      if (!e.inicio || !e.termino) out.push(n + ': falta data de início ou término.');
      else if (e.termino < e.inicio) out.push(n + ': término antes do início.');
      else if (!Avanco.diasUteis(e.inicio, e.termino, fer).length) out.push(n + ': nenhum dia útil no período.');
      if (d.inicio && e.inicio && e.inicio < d.inicio) out.push(n + ': começa antes do início da obra.');
      if (d.termino && e.termino && e.termino > d.termino) out.push(n + ': termina depois da entrega da obra.');
      if (r.peso === 'custo' && !(Number(e.custo) > 0)) out.push(n + ': sem custo (com peso por custo, ficaria com peso zero). Informe o custo ou use peso por dias úteis.');
    }
    return out.slice(0, 12);
  }

  async function gerar(wz) {
    const S = C.S, db = K.cap.db, r = wz.res, d = wz.dados;
    const fer = feriadosDe(d);
    const du = (a, b) => Math.max(1, Avanco.diasUteis(a, b, fer).length);
    if (S.medicoes.length) {
      const ok = await K.confirmar('Substituir o plano', 'Esta obra já tem ' + S.medicoes.length + ' lançamento(s). Serviços com a mesma etapa e o mesmo ambiente mantêm o histórico; serviços removidos deixam de contar no avanço. Continuar?', 'Substituir');
      if (!ok) return;
    }
    const somaC = r.etapas.reduce((s, e) => s + (Number(e.custo) || 0), 0), somaD = r.etapas.reduce((s, e) => s + du(e.inicio, e.termino), 0);
    const ordemAmb = r.ambientes.map((a) => a.nome);
    const docs = r.etapas.map((e, i) => {
      const ambs = ordemAmb.filter((a) => (r.matriz[e.codigo] || []).includes(a));
      const lista = ambs.length ? ambs : ['Geral'];
      let itens = lista.map((a) => ({ ambiente: a, duracao: 1 }));
      if (e.dist === 'sequencia' && itens.length > 1) {
        const n = du(e.inicio, e.termino), eq = Math.max(1, e.equipes || 1);
        const dur = Math.max(1, Math.floor((n * eq) / itens.length));
        itens = Avanco.sequenciar(e.inicio, e.termino, itens.map((x) => Object.assign(x, { duracao: dur })), eq, fer);
      } else itens = itens.map((x) => Object.assign(x, { inicio: e.inicio, termino: e.termino }));
      const wE = r.peso === 'custo' ? (Number(e.custo) || 0) / (somaC || 1) : du(e.inicio, e.termino) / (somaD || 1);
      const dus = itens.map((x) => du(x.inicio, x.termino)), sd = dus.reduce((a, b) => a + b, 0);
      const usados = new Set();
      const servicos = itens.map((x, k) => {
        let id = e.codigo + '.' + K.slug(x.ambiente); while (usados.has(id)) id += 'x'; usados.add(id);
        return { id, ambiente: x.ambiente, descricao: e.nome, grupo: e.grupo, inicio: x.inicio, termino: x.termino, peso: Math.round(wE * dus[k] / sd * 100 * 1e6) / 1e6 };
      });
      return { id: 'e-' + K.slug(e.codigo), body: { codigo: e.codigo, nome: e.nome, grupo: e.grupo, inicio: e.inicio, termino: e.termino, marco: !!e.marco, ordem: i, servicos } };
    });
    const cfg = Object.assign(dadosParaCfg(d), { inicio: d.inicio, termino: d.termino, peso: r.peso, ambientes: ordemAmb, grupos: P.GRUPOS, status: 'ativo', atualizado_em: new Date().toISOString(), versao_plano: ((S.cfg && S.cfg.versao_plano) || 0) + 1 });
    const prog = K.modal({ title: 'Gerando o painel', body: h('div', { class: 'stack' }, h('div', { class: 'progress' }, h('i')), h('p', { class: 'small muted', id: 'gen-msg' }, 'Gravando o plano…')) });
    try {
      await db.doc('interno/acesso').set({ ok: true });
      await db.doc('obra/config').set(cfg);
      for (const [k, x] of docs.entries()) { await db.doc('etapas/' + x.id).set(x.body); const m = document.getElementById('gen-msg'); if (m) m.textContent = 'Etapa ' + (k + 1) + ' de ' + docs.length; }
      const novos = new Set(docs.map((x) => x.id));
      for (const e of S.etapas) if (!novos.has(e._id)) await db.doc('etapas/' + e._id).delete();
      await db.doc('interno/fontes').set({ arquivos: r.fontes, analisado_em: new Date().toISOString() });
      await db.doc('interno/custos').set({ etapas: r.etapas.map((e) => ({ codigo: e.codigo, nome: e.nome, custo: e.custo ?? null })), info: r.custosInfo || null, avisos: r.avisos.slice(0, 50) });
      prog(); S.wz = null; K.toast('Painel gerado com ' + docs.reduce((s, x) => s + x.body.servicos.length, 0) + ' serviços.'); C.irPara('painel');
    } catch (e) { prog(); K.toast(K.dbErro(e), 'bad'); }
  }

  window.ObraConfig = { render };
})();
