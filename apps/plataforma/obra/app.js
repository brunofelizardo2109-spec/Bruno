/* Diário de Obra — um artifact por obra.
   Papéis: construtora (editor: configura e lança), equipe (colaborador: lança e preenche o diário),
   cliente (leitor: vê só o painel). Dados no banco do artifact; custos e diário em "interno" (cliente não lê). */
(async function () {
  'use strict';
  const { h, icon } = K;
  const S = { role: 'carregando', preview: false, cfg: null, etapas: [], medicoes: [], interno: {}, ref: K.today(), view: 'painel', uid: null, pend: new Map(), m: null, nomes: {} };
  window.ObraState = S;
  const app = document.getElementById('app');
  const contentEl = () => document.getElementById('content');

  // ------------------------------------------------------------- navegação
  const VIEWS = {
    painel: { nome: 'Painel', icone: 'painel', roles: ['admin', 'equipe', 'cliente'] },
    cronograma: { nome: 'Cronograma', icone: 'cronograma', roles: ['admin', 'equipe'] },
    lancar: { nome: 'Lançar avanço', icone: 'lancar', roles: ['admin', 'equipe'] },
    diario: { nome: 'Diário de obra', icone: 'diario', roles: ['admin', 'equipe'] },
    config: { nome: 'Configuração', icone: 'config', roles: ['admin'] },
    compartilhar: { nome: 'Link do cliente', icone: 'share', roles: ['admin'] },
  };
  const papel = () => (S.preview ? 'cliente' : S.role);
  const pode = (v) => VIEWS[v] && VIEWS[v].roles.includes(papel());
  function irPara(v) { if (!pode(v)) v = 'painel'; S.view = v; try { if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v); } catch (e) { /* sem hash */ } app.classList.remove('menu-open'); render(); }
  window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEWS[v] && v !== S.view) irPara(v); });

  function shell() {
    const nav = h('nav', { class: 'stack', style: { gap: '2px' }, 'aria-label': 'Seções' });
    for (const [k, v] of Object.entries(VIEWS)) if (pode(k)) nav.append(h('button', { class: 'nav', type: 'button', 'aria-current': S.view === k ? 'page' : null, onclick: () => irPara(k) }, icon(v.icone), v.nome));
    const papelTxt = { admin: 'Construtora · edição', equipe: 'Equipe de obra', cliente: 'Acompanhamento do cliente', carregando: 'Carregando…' }[papel()] || '';
    const side = h('aside', { class: 'side' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, 'K'), h('div', null, 'Diário de Obra', h('small', null, S.cfg ? S.cfg.nome : 'Obra sem configuração'))),
      nav,
      S.role === 'admin' ? h('div', { class: 'nav-sec' }, 'Visualização') : '',
      S.role === 'admin' ? h('button', { class: 'nav', type: 'button', 'aria-pressed': S.preview ? 'true' : 'false', onclick: () => { S.preview = !S.preview; irPara('painel'); } }, icon('eye'), S.preview ? 'Sair da visão do cliente' : 'Ver como o cliente') : '',
      h('div', { class: 'side-foot' }, h('span', { class: 'pill plain' }, papelTxt)));
    const top = h('header', { class: 'top' },
      h('button', { class: 'btn ghost icon-btn menu-btn', type: 'button', 'aria-label': 'Menu', onclick: () => app.classList.toggle('menu-open') }, icon('menu')),
      h('div', { class: 'crumbs' }, h('span', { class: 'faint' }, S.cfg ? S.cfg.codigo || 'Obra' : 'Obra'), h('span', { class: 'sep' }, '/'), h('span', null, VIEWS[S.view].nome)),
      h('div', { class: 'grow' }),
      S.preview ? h('span', { class: 'pill gold' }, 'Visão do cliente') : '');
    const main = h('main', { class: 'main' }, top, h('div', { class: 'content', id: 'content' }));
    app.replaceChildren(side, main);
  }

  // ------------------------------------------------------------- modelo
  function recalcular() {
    S.m = null;
    if (!S.cfg || !S.etapas.length) return;
    const servicos = [];
    for (const e of S.etapas) for (const s of e.servicos || []) servicos.push(Object.assign({}, s, { etapa: e.codigo, etapa_nome: e.nome, grupo: s.grupo || e.grupo || 'Outros' }));
    if (!servicos.length) return;
    const fimFer = String(+S.cfg.termino.slice(0, 4) + 3) + '-12-31';
    const feriados = Avanco.feriadosPeriodo(S.cfg.inicio, fimFer, S.cfg.opcoes || {}, S.cfg.feriados_municipais || []);
    S.feriados = feriados;
    S.m = Avanco.criar({ inicio: S.cfg.inicio, termino: S.cfg.termino, feriados, servicos, medicoes: S.medicoes, limiares: S.cfg.limiares });
  }

  // ------------------------------------------------------------- render
  let raf = 0;
  // render(): ação do próprio usuário, redesenha sempre. renderDados(): chegou dado do banco
  // (talvez de outro usuário) e não pode apagar o que alguém está digitando num formulário.
  let forcar = false;
  function render() { forcar = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(renderNow); }
  function renderDados() { cancelAnimationFrame(raf); raf = requestAnimationFrame(renderNow); }
  function renderNow() {
    const el = contentEl();
    const ativo = document.activeElement;
    const f = forcar; forcar = false;
    if (!f && el && ativo && el.contains(ativo) && /INPUT|TEXTAREA|SELECT/.test(ativo.tagName) && S.view !== 'painel') { S.sujo = true; return; }
    shell();
    const c = contentEl();
    const fn = { painel: vPainel, cronograma: vCronograma, lancar: vLancar, diario: vDiario, config: vConfig, compartilhar: vCompartilhar }[S.view];
    try { fn(c); } catch (err) { console.error(err); c.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'note bad' }, icon('alert'), 'Erro ao montar esta tela: ' + (err && err.message)))); }
  }
  document.addEventListener('focusout', () => { if (S.sujo) { S.sujo = false; setTimeout(renderDados, 50); } });
  let rz = 0; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.view === 'painel') render(); }, 200); });

  // ============================================================== PAINEL
  function vPainel(c) {
    const page = h('div', { class: 'page' }); c.append(page);
    if (!S.cfg || !S.m) {
      page.append(h('div', { class: 'empty', style: { marginTop: '8vh' } }, icon('obra'),
        h('h3', null, S.role === 'carregando' ? 'Carregando a obra…' : 'Painel em preparação'),
        h('p', null, papel() === 'admin' ? 'Envie o cronograma, a planilha de custos e os projetos para gerar o painel desta obra.' : 'A construtora ainda está configurando o acompanhamento desta obra.'),
        papel() === 'admin' ? h('button', { class: 'btn primary', type: 'button', onclick: () => irPara('config') }, icon('spark'), 'Configurar a obra') : ''));
      return;
    }
    const cfg = S.cfg, st = S.m.estado(S.ref);
    const atrasoTxt = st.atrasoDias == null ? null : (st.atrasoDias <= -0.5 ? Math.round(-st.atrasoDias) + ' dias úteis de atraso' : st.atrasoDias >= 0.5 ? Math.round(st.atrasoDias) + ' dias úteis adiantada' : 'no ritmo previsto');
    page.append(
      h('header', { class: 'stack', id: 'cabecalho' },
        h('div', { class: 'row between' }, h('h1', null, cfg.nome), K.pill(st.situacao)),
        h('p', { class: 'muted small' }, [cfg.cliente, cfg.endereco, 'Período ' + K.br(cfg.inicio) + ' a ' + K.br(cfg.termino) + ' (' + st.diasTotal + ' dias úteis)'].filter(Boolean).join(' · ')),
        h('p', { style: { maxWidth: '78ch', fontSize: '14px' } },
          !st.iniciada ? 'A obra começa em ' + K.br(cfg.inicio) + '. Abaixo estão o plano e os primeiros serviços programados.'
            : ['Em ' + K.br(st.ref) + ', a obra tem ', h('b', null, K.pct(st.executado)), ' executado, contra ', h('b', null, K.pct(st.previsto)), ' previsto para a data (', K.pp(st.desvio), ').',
              atrasoTxt ? ' Em prazo, isso equivale a ' + atrasoTxt + (st.terminoProjetado && st.terminoProjetado !== cfg.termino ? '; mantido o ritmo atual, o término projetado é ' + K.br(st.terminoProjetado) + ' (contrato: ' + K.br(cfg.termino) + ').' : '.') : ''])),
      h('div', { class: 'row', id: 'data-ref' },
        h('label', { for: 'ref', class: 'small muted' }, 'Data da medição'),
        h('input', { type: 'date', id: 'ref', class: 'input', style: { width: '160px' }, value: S.ref, onchange: (e) => { if (e.target.value) { S.ref = e.target.value; render(); } } }),
        h('button', { class: 'btn', type: 'button', onclick: () => { S.ref = K.today(); render(); } }, 'Hoje'),
        h('span', { class: 'small faint' }, st.ultimaMedicao ? 'Último lançamento de campo: ' + K.br(st.ultimaMedicao) : 'Ainda sem lançamentos de campo')),
      h('section', { class: 'grid k', id: 'indicadores' },
        kpi('Previsto até a data', K.pct(st.previsto), 'do total da obra'),
        kpi('Executado', K.pct(st.executado), 'lançado em campo'),
        kpi('Desvio', K.pp(st.desvio), 'executado − previsto', st.desvio < (cfg.limiares || {}).atencao ? 'var(--bad)' : st.desvio >= 0 ? 'var(--ok)' : null),
        kpi('Prazo', st.atrasoDias == null ? '—' : (st.atrasoDias <= -0.5 ? '−' + Math.round(-st.atrasoDias) + ' du' : st.atrasoDias >= 0.5 ? '+' + Math.round(st.atrasoDias) + ' du' : 'No ritmo'), 'dias úteis (Earned Schedule)'),
        kpi('Término projetado', st.terminoProjetado ? K.br(st.terminoProjetado) : K.br(cfg.termino), st.terminoProjetado ? 'no ritmo atual' : 'contratual'),
        kpi('Dias úteis', st.diasDecorridos + ' / ' + st.diasTotal, 'decorridos')),
      h('section', { class: 'grid two', id: 'visao-geral' },
        h('div', { class: 'card', id: 'velocimetro' }, h('h2', null, 'Velocímetro'), h('div', { class: 'chart', id: 'g-gauge' }),
          h('div', { class: 'legend' }, h('span', null, h('i', { class: 'sw', style: { background: 'var(--gold-2)' } }), 'Executado (ponteiro)'), h('span', null, h('i', { class: 'sw', style: { background: 'var(--fg)', width: '3px', height: '11px' } }), 'Previsto para a data'))),
        h('div', { class: 'card', id: 'curva-s' }, h('h2', null, 'Curva S — previsto x executado'), h('div', { class: 'chart', id: 'g-curva' }),
          h('div', { class: 'legend' }, h('span', null, h('i', { class: 'sw', style: { background: 'var(--fg-3)' } }), 'Previsto'), h('span', null, h('i', { class: 'sw', style: { background: 'var(--gold-2)' } }), 'Executado')))));
    requestAnimationFrame(() => { desenharGauge(document.getElementById('g-gauge'), st); desenharCurva(document.getElementById('g-curva'), st); });
    // Visão do cliente termina na curva S; o detalhamento abaixo é só da construtora e da equipe.
    if (papel() === 'cliente') return;
    page.append(
      tabelaEtapas(st), tabelaAtrasados(st), tabelaAmbientes(st),
      h('section', { class: 'grid two', id: 'planejamento' }, tabelaMarcos(st), tabelaProximos()),
      h('details', { class: 'card small muted', id: 'como-calcula' }, h('summary', { style: { cursor: 'pointer', color: 'var(--fg)' } }, 'Como o avanço é calculado'),
        h('div', { class: 'stack', style: { marginTop: '10px', maxWidth: '80ch' } },
          h('p', null, 'Cada etapa do cronograma foi aberta em serviços por ambiente. O peso de cada serviço vem ' + ({ custo: 'do custo orçado da etapa', duracao: 'da duração em dias úteis da etapa', manual: 'do plano detalhado da obra' }[cfg.peso] || 'do plano') + ' e, dentro da etapa, dos dias úteis de cada serviço.'),
          h('p', null, 'Previsto: cada serviço avança por igual nos seus dias úteis (segunda a sexta, sem feriados nacionais e municipais). Executado: último percentual acumulado lançado em campo até a data. Desvio = executado − previsto, em pontos percentuais. Situação: em dia até ' + K.num((cfg.limiares || {}).ok ?? -2, 0) + ' p.p., atenção até ' + K.num((cfg.limiares || {}).atencao ?? -5, 0) + ' p.p., atrasada abaixo disso.'),
          h('p', null, 'Prazo em dias úteis pelo método Earned Schedule (ISO 21508:2018; ANSI/PMI 19-006-2019): a data em que o previsto alcança o executado de hoje, comparada com hoje. O término projetado divide a duração planejada pelo índice de desempenho de prazo SPI(t).'))));
  }
  const kpi = (lab, val, cap, cor) => h('div', { class: 'card kpi' }, h('span', { class: 'lab' }, lab), h('span', { class: 'val', style: cor ? { color: cor } : null }, val), h('span', { class: 'cap' }, cap));
  const barra = (e, p) => { const b = h('div', { class: 'bar' }, h('i', { style: { width: Math.max(0, Math.min(100, e)) + '%' } })); if (p != null) b.append(h('b', { style: { left: 'calc(' + Math.max(0, Math.min(100, p)) + '% - 1px)' } })); return b; };
  const cellPct = (v) => (v == null ? h('span', { class: 'faint' }, '—') : h('span', { class: 'cellp ' + (v >= 99.95 ? 'done' : v > 0.04 ? 'part' : 'zero') }, K.pct(v, 0)));

  function tabelaEtapas(st) {
    const g = S.m.agrupar(st.linhas, 'etapa', S.etapas.map((e) => e.codigo));
    const nome = Object.fromEntries(S.etapas.map((e) => [e.codigo, e.nome]));
    const tb = h('tbody');
    for (const e of g) tb.append(h('tr', null,
      h('td', { class: 'w' }, h('span', { class: 'mono faint' }, e.chave + ' '), nome[e.chave] || e.chave, barra(e.executado, e.previsto)),
      h('td', null, K.dm(e.inicio)), h('td', null, K.dm(e.termino)), h('td', { class: 'n' }, K.pct(e.peso)),
      h('td', { class: 'n' }, K.pct(e.previsto)), h('td', { class: 'n', style: { fontWeight: 600 } }, K.pct(e.executado)),
      h('td', { class: 'n', style: e.desvio < (S.cfg.limiares || {}).atencao ? { color: 'var(--bad)' } : null }, K.num(e.desvio)), h('td', null, K.pill(e.situacao))));
    tb.append(h('tr', { class: 'total' }, h('td', null, 'Total da obra'), h('td', null, K.dm(S.cfg.inicio)), h('td', null, K.dm(S.cfg.termino)), h('td', { class: 'n' }, '100%'),
      h('td', { class: 'n' }, K.pct(st.previsto)), h('td', { class: 'n' }, K.pct(st.executado)), h('td', { class: 'n' }, K.num(st.desvio)), h('td', null, K.pill(st.situacao))));
    return h('section', { class: 'card flush', id: 'etapas' }, h('div', { class: 'card-h' }, h('h2', null, 'Avanço por etapa')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Etapa', 'Início', 'Término', 'Peso', 'Previsto', 'Executado', 'Desvio', 'Situação'].map((t, i) => h('th', { class: i >= 3 && i <= 6 ? 'n' : null }, t)))), tb)));
  }
  function tabelaAtrasados(st) {
    const rs = st.linhas.filter((r) => r.exec_f + 1e-4 < r.prev_f).sort((a, b) => a.desvio - b.desvio);
    const tb = h('tbody');
    if (!rs.length) tb.append(h('tr', null, h('td', { colspan: 7, class: 'faint' }, st.iniciada ? 'Nenhum serviço abaixo do previsto nesta data.' : 'A obra ainda não começou.')));
    for (const r of rs.slice(0, 60)) tb.append(h('tr', null, h('td', null, r.ambiente), h('td', { class: 'w' }, r.descricao), h('td', null, K.br(r.termino)),
      h('td', { class: 'n' }, K.pct(r.previsto, 0)), h('td', { class: 'n' }, K.pct(r.executado, 0)), h('td', { class: 'n', style: { color: 'var(--bad)' } }, K.num(r.desvio, 0)), h('td', null, K.pill(r.situacao))));
    if (rs.length > 60) tb.append(h('tr', null, h('td', { colspan: 7, class: 'faint' }, 'E mais ' + (rs.length - 60) + ' serviços com pequeno desvio.')));
    return h('section', { class: 'card flush', id: 'atrasados' }, h('div', { class: 'card-h' }, h('h2', null, 'O que deveria estar feito e não está'), h('span', { class: 'small faint' }, rs.length + ' serviços')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Ambiente', 'Serviço', 'Término previsto', 'Previsto', 'Executado', 'Desvio', 'Situação'].map((t, i) => h('th', { class: i >= 3 && i <= 5 ? 'n' : null }, t)))), tb)));
  }
  function tabelaAmbientes(st) {
    const grupos = []; for (const e of S.etapas) for (const s of e.servicos || []) { const g = s.grupo || e.grupo || 'Outros'; if (!grupos.includes(g)) grupos.push(g); }
    const ordemG = (S.cfg.grupos || []).filter((g) => grupos.includes(g)).concat(grupos.filter((g) => !(S.cfg.grupos || []).includes(g)));
    const ambs = S.m.agrupar(st.linhas, 'ambiente', S.cfg.ambientes || []);
    const tb = h('tbody');
    for (const a of ambs) {
      const tr = h('tr', null, h('td', { style: { whiteSpace: 'nowrap' } }, a.chave));
      for (const g of ordemG) {
        const cs = a.linhas.filter((r) => r.grupo === g);
        if (!cs.length) { tr.append(h('td', { class: 'c' }, cellPct(null))); continue; }
        const w = cs.reduce((s, r) => s + r.w, 0) || 1;
        tr.append(h('td', { class: 'c' }, cellPct(cs.reduce((s, r) => s + r.w * r.exec_f, 0) / w * 100)));
      }
      tr.append(h('td', { class: 'n' }, K.pct(a.previsto, 0)), h('td', { class: 'n', style: { fontWeight: 600 } }, K.pct(a.executado, 0)), h('td', null, K.pill(a.situacao)));
      tb.append(tr);
    }
    return h('section', { class: 'card flush', id: 'ambientes' }, h('div', { class: 'card-h' }, h('h2', null, 'Avanço por ambiente'), h('span', { class: 'small faint' }, '“—” = serviço que não existe no ambiente')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Ambiente'), ordemG.map((g) => h('th', { class: 'c' }, g)), h('th', { class: 'n' }, 'Previsto'), h('th', { class: 'n' }, 'Executado'), h('th', null, 'Situação'))), tb)));
  }
  function tabelaMarcos(st) {
    const curva = S.m.curva(st.ref);
    const porData = Object.fromEntries(curva.map((p) => [p.data, p]));
    const valorEm = (d) => { let k = S.m.ate(d); return curva[Math.max(0, Math.min(curva.length, k) - 1)]; };
    const lista = [{ data: S.cfg.inicio, nome: 'Início da obra' }].concat(S.etapas.filter((e) => e.marco).map((e) => ({ data: (e.servicos || []).reduce((a, s) => (s.termino > a ? s.termino : a), e.termino || ''), nome: 'Fim: ' + e.nome })),
      (S.cfg.marcos || []).map((m) => ({ data: m.data, nome: m.nome })), [{ data: S.cfg.termino, nome: 'Entrega da obra' }])
      .filter((m) => m.data).sort((a, b) => (a.data < b.data ? -1 : 1));
    const tb = h('tbody');
    for (const m of lista) {
      const p = porData[m.data] || valorEm(m.data) || {};
      const ex = m.data <= st.ref && p.executado != null ? p.executado : null;
      tb.append(h('tr', null, h('td', null, K.br(m.data)), h('td', null, m.nome), h('td', { class: 'n' }, K.pct(p.previsto)), h('td', { class: 'n' }, ex == null ? '—' : K.pct(ex)), h('td', { class: 'n' }, ex == null ? '—' : K.num(ex - p.previsto))));
    }
    return h('div', { class: 'card flush', id: 'marcos' }, h('div', { class: 'card-h' }, h('h2', null, 'Marcos')),
      h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Data', 'Marco', 'Previsto', 'Executado', 'Desvio'].map((t, i) => h('th', { class: i >= 2 ? 'n' : null }, t)))), tb)));
  }
  function tabelaProximos() {
    const p = S.m.proximos(S.ref, 10);
    const tb = h('tbody');
    if (!p.linhas.length) tb.append(h('tr', null, h('td', { colspan: 5, class: 'faint' }, 'Nenhum serviço programado para os próximos 10 dias úteis.')));
    for (const r of p.linhas.slice(0, 40)) tb.append(h('tr', null, h('td', null, r.ambiente), h('td', { class: 'w' }, r.descricao), h('td', null, K.dm(r.inicio)), h('td', null, K.dm(r.termino)), h('td', { class: 'n' }, K.pct(r.executado, 0))));
    return h('div', { class: 'card flush', id: 'proximos' }, h('div', { class: 'card-h' }, h('h2', null, 'Próximos 10 dias úteis'), h('span', { class: 'small faint' }, p.de ? K.dm(p.de) + ' a ' + K.dm(p.ate) : '')),
      h('div', { class: 'tw', style: { maxHeight: '420px', overflowY: 'auto' } }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Ambiente', 'Serviço', 'Início', 'Término', 'Executado'].map((t, i) => h('th', { class: i === 4 ? 'n' : null }, t)))), tb)));
  }

  // ------------------------------------------------------------- gráficos
  function desenharGauge(el, st) {
    if (!el || !window.d3) { if (el) el.textContent = 'Gráfico indisponível (biblioteca não carregou).'; return; }
    el.replaceChildren();
    const W = Math.max(260, Math.min(420, el.clientWidth || 320)), pad = 30, R = W / 2 - pad, th = Math.round(R * 0.2), cy = R + 24, H = Math.round(cy + 70);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').style('max-width', W + 'px').style('margin', '0 auto')
      .attr('aria-label', 'Velocímetro: executado ' + K.pct(st.executado) + '; previsto ' + K.pct(st.previsto));
    const ang = (v) => (-90 + 180 * Math.max(0, Math.min(100, v)) / 100) * Math.PI / 180;
    const pt = (v, rad) => { const a = ang(v) - Math.PI / 2; return [Math.cos(a) * rad, Math.sin(a) * rad]; };
    const arc = d3.arc().innerRadius(R - th).outerRadius(R).cornerRadius(2);
    const g = svg.append('g').attr('transform', `translate(${W / 2},${cy})`);
    g.append('path').attr('d', arc({ startAngle: ang(0), endAngle: ang(100) })).style('fill', 'var(--line)');
    if (st.executado > 0) g.append('path').attr('d', arc({ startAngle: ang(0), endAngle: ang(st.executado) })).style('fill', 'var(--gold)');
    for (const v of [25, 50, 75]) { const [tx, ty] = pt(v, R + 16); g.append('text').attr('x', tx).attr('y', ty + 4).attr('text-anchor', 'middle').text(v + '%'); }
    g.append('text').attr('x', -(R - th / 2)).attr('y', 16).attr('text-anchor', 'middle').text('0%');
    g.append('text').attr('x', R - th / 2).attr('y', 16).attr('text-anchor', 'middle').text('100%');
    const [p1x, p1y] = pt(st.previsto, R - th - 5), [p2x, p2y] = pt(st.previsto, R + 5);
    g.append('line').attr('x1', p1x).attr('y1', p1y).attr('x2', p2x).attr('y2', p2y).style('stroke', 'var(--fg)').style('stroke-width', 3).style('stroke-linecap', 'round');
    const [nx, ny] = pt(st.executado, R - th - 10);
    g.append('line').attr('x1', 0).attr('y1', 0).attr('x2', nx).attr('y2', ny).style('stroke', 'var(--fg)').style('stroke-width', 4).style('stroke-linecap', 'round');
    g.append('circle').attr('r', 8).style('fill', 'var(--fg)'); g.append('circle').attr('r', 3).style('fill', 'var(--gold)');
    g.append('text').attr('y', 44).attr('text-anchor', 'middle').style('font-size', Math.round(W * 0.09) + 'px').style('font-weight', 600).style('fill', 'var(--fg)').text(K.pct(st.executado));
    g.append('text').attr('y', 62).attr('text-anchor', 'middle').text('executado · previsto ' + K.pct(st.previsto));
  }
  function desenharCurva(el, st) {
    if (!el || !window.d3) return;
    el.replaceChildren();
    const rows = S.m.curva(st.ref).map((r) => Object.assign({}, r, { t: new Date(r.data + 'T12:00:00Z') }));
    if (!rows.length) return;
    const W = Math.max(300, el.clientWidth || 600), H = Math.max(230, Math.min(330, Math.round(W * 0.45)));
    const m = { t: 14, r: 14, b: 28, l: 40 };
    const x = d3.scaleUtc().domain(d3.extent(rows, (r) => r.t)).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, 100]).range([H - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Curva S do avanço acumulado previsto e executado');
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat((v) => v + '%'))
      .call((g) => g.select('.domain').remove()).call((g) => g.selectAll('line').style('stroke', 'var(--line)'));
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(3, Math.min(8, Math.floor((W - m.l - m.r) / 80)))).tickFormat(d3.utcFormat('%d/%m')))
      .call((g) => g.selectAll('line,path').style('stroke', 'var(--line-2)'));
    const fim = new Date(S.cfg.termino + 'T12:00:00Z');
    if (fim <= x.domain()[1]) { svg.append('line').attr('x1', x(fim)).attr('x2', x(fim)).attr('y1', m.t).attr('y2', H - m.b).style('stroke', 'var(--fg-3)').style('stroke-dasharray', '2 3'); svg.append('text').attr('x', x(fim) - 4).attr('y', H - m.b - 6).attr('text-anchor', 'end').text('entrega ' + K.dm(S.cfg.termino)); }
    const ln = d3.line().x((r) => x(r.t)).y((r) => y(r.v));
    svg.append('path').attr('d', ln(rows.map((r) => ({ t: r.t, v: r.previsto })))).style('fill', 'none').style('stroke', 'var(--fg-3)').style('stroke-width', 2).style('stroke-dasharray', '6 4');
    const ex = rows.filter((r) => r.executado != null);
    if (ex.length) {
      svg.append('path').attr('d', d3.area().x((r) => x(r.t)).y0(H - m.b).y1((r) => y(r.executado))(ex)).style('fill', 'var(--gold)').style('opacity', 0.16);
      svg.append('path').attr('d', ln(ex.map((r) => ({ t: r.t, v: r.executado })))).style('fill', 'none').style('stroke', 'var(--gold-2)').style('stroke-width', 2.5);
      const last = ex[ex.length - 1];
      svg.append('circle').attr('cx', x(last.t)).attr('cy', y(last.executado)).attr('r', 4.5).style('fill', 'var(--gold)').style('stroke', 'var(--gold-2)').style('stroke-width', 2);
    }
    const tip = h('div', { class: 'tip', hidden: true }); el.append(tip);
    const dot = svg.append('circle').attr('r', 4).style('fill', 'var(--fg)').style('display', 'none');
    const bis = d3.bisector((r) => r.t).center;
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [px] = d3.pointer(ev); const r = rows[bis(rows, x.invert(px))]; if (!r) return;
        dot.style('display', null).attr('cx', x(r.t)).attr('cy', y(r.executado ?? r.previsto));
        tip.replaceChildren(h('div', null, h('b', null, K.br(r.data))), h('div', null, 'Previsto: ' + K.pct(r.previsto)), h('div', null, 'Executado: ' + (r.executado == null ? '—' : K.pct(r.executado))));
        tip.hidden = false; const sx = el.clientWidth / W; tip.style.left = Math.min(el.clientWidth - 140, Math.max(0, x(r.t) * sx + 10)) + 'px'; tip.style.top = '6px';
      }).on('pointerleave', () => { tip.hidden = true; dot.style('display', 'none'); });
  }

  // ============================================================ CRONOGRAMA
  function vCronograma(c) {
    const page = h('div', { class: 'page' }); c.append(page);
    if (!S.m) { page.append(h('div', { class: 'empty' }, h('h3', null, 'Sem plano ainda'), h('p', null, 'Configure a obra para ver o cronograma por etapa e ambiente.'))); return; }
    const st = S.m.estado(S.ref);
    const porId = Object.fromEntries(st.linhas.map((r) => [r.id, r]));
    page.append(h('div', { class: 'row between' }, h('h1', null, 'Cronograma'), h('span', { class: 'small faint' }, S.etapas.length + ' etapas · ' + st.linhas.length + ' serviços · referência ' + K.br(S.ref))));
    for (const e of S.etapas) {
      const ss = (e.servicos || []).map((s) => porId[s.id]).filter(Boolean);
      const g = S.m.agrupar(ss, 'etapa')[0];
      const det = h('details', { class: 'card flush' });
      det.append(h('summary', { class: 'card-h', style: { cursor: 'pointer', listStyle: 'none' } },
        h('div', { class: 'row', style: { minWidth: 0, flex: 1 } }, K.statusIcon(g && g.executado >= 99.95 ? 'done' : g && g.executado > 0 ? 'half' : 'dash', g && g.executado >= 99.95 ? 'var(--ok)' : 'var(--gold-2)'),
          h('span', { class: 'mono faint' }, e.codigo), h('strong', { style: { minWidth: 0 } }, e.nome), h('span', { class: 'tag' }, e.grupo || '—')),
        h('div', { class: 'row small muted' }, K.dm(g ? g.inicio : e.inicio) + ' → ' + K.dm(g ? g.termino : e.termino), h('span', null, 'peso ' + K.pct(g ? g.peso : 0)), g ? K.pill(g.situacao) : '')));
      const tb = h('tbody');
      for (const r of ss) tb.append(h('tr', null, h('td', null, r.ambiente), h('td', { class: 'w' }, r.descricao), h('td', null, K.dm(r.inicio) + ' → ' + K.dm(r.termino)), h('td', { class: 'n' }, K.pct(r.w * 100, 2)), h('td', { class: 'n' }, K.pct(r.previsto, 0)), h('td', { class: 'n' }, K.pct(r.executado, 0), barra(r.executado, r.previsto))));
      det.append(h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Ambiente', 'Serviço', 'Período', 'Peso', 'Previsto', 'Executado'].map((t, i) => h('th', { class: i >= 3 ? 'n' : null }, t)))), tb)));
      page.append(det);
    }
  }

  // ============================================================ LANÇAR
  S.lf = { data: K.today(), etapa: '', amb: '', mostrar: 'previstos', msg: '' };
  function ultimoPct(id, d) { let best = null; for (const m of S.medicoes) { if (!m.valores || !(id in m.valores) || String(m.data) > d) continue; const k = String(m.data) + '|' + String(m.criado_em || ''); if (!best || k > best.k) best = { k, pct: Number(m.valores[id]) }; } return best ? best.pct : 0; }
  function vLancar(c) {
    const page = h('div', { class: 'page' }); c.append(page);
    if (!S.m) { page.append(h('div', { class: 'empty' }, h('h3', null, 'Sem plano ainda'), h('p', null, 'Configure a obra antes de lançar avanço.'))); return; }
    const f = S.lf;
    const ambs = [...new Set(S.m.servicos.map((s) => s.ambiente))];
    page.append(h('div', { class: 'row between' }, h('h1', null, 'Lançar avanço'), h('span', { class: 'small faint' }, 'Percentual acumulado executado de cada serviço (0 a 100)')),
      h('div', { class: 'card' }, h('div', { class: 'form' },
        h('label', { class: 'field' }, h('span', null, 'Data do lançamento'), h('input', { class: 'input', type: 'date', id: 'l-data', value: f.data, onchange: (e) => { f.data = e.target.value || K.today(); S.pend.clear(); render(); } })),
        h('label', { class: 'field' }, h('span', null, 'Etapa'), sel('l-etapa', [['', 'Todas as etapas']].concat(S.etapas.map((e) => [e.codigo, e.codigo + ' ' + e.nome])), f.etapa, (v) => { f.etapa = v; render(); })),
        h('label', { class: 'field' }, h('span', null, 'Ambiente'), sel('l-amb', [['', 'Todos os ambientes']].concat(ambs.map((a) => [a, a])), f.amb, (v) => { f.amb = v; render(); })),
        h('label', { class: 'field' }, h('span', null, 'Mostrar'), sel('l-mostrar', [['previstos', 'Previstos até a data e não concluídos'], ['todos', 'Todos os serviços']], f.mostrar, (v) => { f.mostrar = v; render(); })))));
    const lista = h('div', { class: 'card flush' });
    const tb = h('tbody'); let n = 0;
    for (const s of S.m.servicos) {
      if (f.etapa && s.etapa !== f.etapa) continue;
      if (f.amb && s.ambiente !== f.amb) continue;
      const cur = ultimoPct(s.id, f.data);
      if (f.mostrar === 'previstos' && !S.pend.has(s.id) && (s.inicio > f.data || cur >= 100)) continue;
      n++;
      const box = h('input', { class: 'input', type: 'number', min: 0, max: 100, step: 5, id: 'v-' + s.id, inputmode: 'numeric', 'aria-label': 'Novo percentual de ' + s.descricao + ' em ' + s.ambiente, style: { width: '76px', textAlign: 'right' }, value: S.pend.has(s.id) ? S.pend.get(s.id) : cur });
      const marca = () => { const v = Number(box.value); if (box.value !== '' && v >= 0 && v <= 100 && v !== cur) { S.pend.set(s.id, v); box.style.borderColor = 'var(--gold-2)'; box.style.background = 'var(--gold-soft)'; } else { S.pend.delete(s.id); box.style.borderColor = ''; box.style.background = ''; } barraSalvar(); };
      box.addEventListener('input', marca);
      if (S.pend.has(s.id)) { box.style.borderColor = 'var(--gold-2)'; box.style.background = 'var(--gold-soft)'; }
      const chips = h('div', { class: 'row', style: { gap: '4px', flexWrap: 'nowrap' } }, [25, 50, 75, 100].map((v) => h('button', { class: 'btn sm', type: 'button', onclick: () => { box.value = v; marca(); } }, v + '%')));
      tb.append(h('tr', null, h('td', null, h('div', null, s.ambiente), h('div', { class: 'small faint mono' }, s.etapa)), h('td', { class: 'w' }, s.descricao, h('div', { class: 'small faint' }, K.dm(s.inicio) + ' a ' + K.dm(s.termino))),
        h('td', { class: 'n' }, K.pct(cur, 0)), h('td', { class: 'n' }, box), h('td', null, chips)));
    }
    if (!n) tb.append(h('tr', null, h('td', { colspan: 5, class: 'faint' }, 'Nenhum serviço previsto até esta data com estes filtros. Escolha “Todos os serviços” para ver a lista completa.')));
    lista.append(h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, 'Ambiente'), h('th', null, 'Serviço'), h('th', { class: 'n' }, 'Atual'), h('th', { class: 'n' }, 'Novo %'), h('th', null, 'Atalhos'))), tb)));
    page.append(lista, h('div', { id: 'barra-salvar' }), historico());
    barraSalvar();
  }
  function barraSalvar() {
    const el = document.getElementById('barra-salvar'); if (!el) return;
    el.replaceChildren(h('div', { class: 'card row between', style: { position: 'sticky', bottom: '12px', boxShadow: 'var(--shadow-pop)' } },
      h('span', { class: 'muted' }, S.lf.msg || (S.pend.size ? S.pend.size + ' serviço(s) alterado(s) em ' + K.br(S.lf.data) : 'Altere o percentual dos serviços e salve.')),
      h('button', { class: 'btn primary', type: 'button', id: 'l-save', disabled: !S.pend.size, onclick: salvarLancamentos }, icon('check'), 'Salvar lançamentos')));
  }
  async function salvarLancamentos() {
    const d = S.lf.data; if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !S.pend.size) return;
    if (d > K.today()) { const ok = await K.confirmar('Data no futuro', 'A data do lançamento (' + K.br(d) + ') é posterior a hoje. Salvar mesmo assim?', 'Salvar'); if (!ok) return; }
    const valores = Object.fromEntries(S.pend);
    try {
      await K.cap.db.collection('medicoes').add({ data: d, criado_em: new Date().toISOString(), autor: S.uid, valores });
      S.lf.msg = Object.keys(valores).length + ' lançamento(s) salvo(s) em ' + K.br(d) + '.'; S.pend.clear(); K.toast(S.lf.msg);
      setTimeout(() => { S.lf.msg = ''; }, 4000);
    } catch (e) { K.toast(K.dbErro(e), 'bad'); }
    render();
  }
  function historico() {
    const rows = [...S.medicoes].sort((a, b) => (String(b.criado_em) > String(a.criado_em) ? 1 : -1)).slice(0, 25);
    const tb = h('tbody');
    if (!rows.length) tb.append(h('tr', null, h('td', { colspan: 5, class: 'faint' }, 'Nenhum lançamento ainda.')));
    for (const r of rows) {
      const n = Object.keys(r.valores || {}).length;
      tb.append(h('tr', null, h('td', null, K.br(r.data)), h('td', null, n + ' serviço(s)'), h('td', { class: 'small muted' }, nomeDe(r.autor)), h('td', { class: 'small faint' }, K.quando(r.criado_em)),
        h('td', { class: 'n' }, (S.role === 'admin' || (r.autor && r.autor === S.uid)) ? h('button', { class: 'btn sm ghost danger', type: 'button', onclick: async () => {
          if (!(await K.confirmar('Apagar lançamento', 'Apagar o lançamento de ' + K.br(r.data) + ' (' + n + ' serviços)? O painel volta ao lançamento anterior desses serviços.', 'Apagar', 'danger'))) return;
          try { await K.cap.db.doc('medicoes/' + r._id).delete(); K.toast('Lançamento apagado.'); } catch (e) { K.toast(K.dbErro(e), 'bad'); }
        } }, 'Apagar') : '')));
    }
    return h('div', { class: 'card flush', id: 'historico' }, h('div', { class: 'card-h' }, h('h2', null, 'Últimos lançamentos')), h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Data', 'Itens', 'Por', 'Salvo em', ''].map((t) => h('th', null, t)))), tb)));
  }
  function nomeDe(id) { if (!id) return '—'; if (S.nomes[id] != null) return S.nomes[id] || 'Equipe'; S.nomes[id] = ''; (async () => { try { const u = K.cap.user; if (!u || !u.profiles) return; const ps = await u.profiles([id]); S.nomes[id] = (ps[id] && ps[id].name) || 'Equipe'; renderDados(); } catch (e) { /* sem nome */ } })(); return 'Equipe'; }
  const sel = (id, opts, val, on) => { const s = h('select', { class: 'input', id }); for (const [v, t] of opts) s.append(h('option', { value: v }, t)); s.value = val; s.addEventListener('change', () => on(s.value)); return s; };

  // ============================================================ DIÁRIO (RDO)
  S.rdoData = K.today();
  const CLIMA = ['Bom', 'Nublado', 'Chuva fraca', 'Chuva forte', 'Impraticável'];
  function vDiario(c) {
    const page = h('div', { class: 'page' }); c.append(page);
    const id = 'rdo-' + S.rdoData;
    const doc = S.interno[id] || {};
    const anterior = Object.keys(S.interno).filter((k) => k.startsWith('rdo-') && k < id).sort().pop();
    const efetivo = (doc.efetivo || (anterior && S.interno[anterior].efetivo) || [{ empresa: '', funcao: '', qtd: '' }]).map((r) => Object.assign({}, r));
    const lancDia = S.medicoes.filter((m) => m.data === S.rdoData);
    const sug = [];
    if (S.m) for (const m of lancDia) for (const [sid, v] of Object.entries(m.valores || {})) { const s = S.m.servicos.find((x) => x.id === sid); if (s) sug.push(s.ambiente + ' – ' + s.descricao + ': ' + v + '%'); }
    page.append(h('div', { class: 'row between' }, h('h1', null, 'Diário de obra'), h('div', { class: 'row' },
      h('input', { class: 'input', type: 'date', id: 'rdo-data', value: S.rdoData, style: { width: '160px' }, onchange: (e) => { S.rdoData = e.target.value || K.today(); render(); } }),
      h('button', { class: 'btn', type: 'button', onclick: () => exportarRdo(id) }, icon('download'), 'PDF'))),
      h('p', { class: 'small faint' }, 'Registro diário da obra (clima, efetivo, atividades e ocorrências). Fica só para a construtora e a equipe; o cliente não vê.'));
    const f = h('form', { class: 'stack lg', id: 'rdo-form' });
    const climaSel = (k, v) => sel('rdo-' + k, CLIMA.map((x) => [x, x]), v || 'Bom', () => {});
    const efTb = h('tbody');
    const linhaEf = (r) => { const tr = h('tr', null, h('td', null, h('input', { class: 'input', 'data-k': 'empresa', value: r.empresa || '', placeholder: 'Empresa' })), h('td', null, h('input', { class: 'input', 'data-k': 'funcao', value: r.funcao || '', placeholder: 'Função' })), h('td', null, h('input', { class: 'input', 'data-k': 'qtd', type: 'number', min: 0, value: r.qtd ?? '', style: { width: '80px' } })), h('td', null, h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'Remover linha', onclick: () => tr.remove() }, icon('x')))); efTb.append(tr); };
    efetivo.forEach(linhaEf);
    f.append(
      h('div', { class: 'card form' }, h('label', { class: 'field' }, h('span', null, 'Clima — manhã'), climaSel('manha', doc.clima && doc.clima.manha)), h('label', { class: 'field' }, h('span', null, 'Clima — tarde'), climaSel('tarde', doc.clima && doc.clima.tarde)),
        h('label', { class: 'field' }, h('span', null, 'Condição de trabalho'), sel('rdo-cond', [['Praticável', 'Praticável'], ['Parcialmente praticável', 'Parcialmente praticável'], ['Impraticável', 'Impraticável']], doc.condicao || 'Praticável', () => {}))),
      h('div', { class: 'card flush' }, h('div', { class: 'card-h' }, h('h2', null, 'Efetivo'), h('button', { class: 'btn sm', type: 'button', onclick: () => linhaEf({}) }, icon('plus'), 'Linha')),
        h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Empresa', 'Função', 'Qtd.', ''].map((t) => h('th', null, t)))), efTb))),
      h('label', { class: 'field' }, h('span', null, 'Atividades executadas'), h('textarea', { class: 'input', id: 'rdo-ativ', rows: 5 }, doc.atividades || sug.join('\n'))),
      h('label', { class: 'field' }, h('span', null, 'Ocorrências (atrasos, acidentes, falta de material, interferências)'), h('textarea', { class: 'input', id: 'rdo-ocor', rows: 3 }, doc.ocorrencias || '')),
      h('label', { class: 'field' }, h('span', null, 'Visitas e observações'), h('textarea', { class: 'input', id: 'rdo-obs', rows: 3 }, doc.observacoes || '')),
      h('div', { class: 'row end' }, doc.salvo_em ? h('span', { class: 'small faint' }, 'Salvo ' + K.quando(doc.salvo_em) + ' por ' + nomeDe(doc.autor)) : '', h('button', { class: 'btn primary', type: 'submit' }, icon('check'), 'Salvar diário de ' + K.br(S.rdoData))));
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const ef = [...efTb.querySelectorAll('tr')].map((tr) => Object.fromEntries([...tr.querySelectorAll('input')].map((i) => [i.dataset.k, i.dataset.k === 'qtd' ? (i.value === '' ? null : Number(i.value)) : i.value.trim()]))).filter((r) => r.empresa || r.funcao || r.qtd);
      const body = { data: S.rdoData, clima: { manha: f.querySelector('#rdo-manha').value, tarde: f.querySelector('#rdo-tarde').value }, condicao: f.querySelector('#rdo-cond').value, efetivo: ef,
        atividades: f.querySelector('#rdo-ativ').value.slice(0, 20000), ocorrencias: f.querySelector('#rdo-ocor').value.slice(0, 20000), observacoes: f.querySelector('#rdo-obs').value.slice(0, 20000), autor: S.uid, salvo_em: new Date().toISOString() };
      try { await K.cap.db.doc('interno/' + id).set(body); K.toast('Diário de ' + K.br(S.rdoData) + ' salvo.'); } catch (e) { K.toast(K.dbErro(e), 'bad'); }
    });
    page.append(f);
    const dias = Object.keys(S.interno).filter((k) => k.startsWith('rdo-')).sort().reverse().slice(0, 30);
    if (dias.length) page.append(h('div', { class: 'card flush' }, h('div', { class: 'card-h' }, h('h2', null, 'Dias registrados')), h('div', { class: 'tw' }, h('table', { class: 't' }, h('tbody', null, dias.map((k) => { const d = S.interno[k]; const tot = (d.efetivo || []).reduce((s, r) => s + (Number(r.qtd) || 0), 0); return h('tr', { style: { cursor: 'pointer' }, onclick: () => { S.rdoData = d.data; render(); } }, h('td', null, K.br(d.data)), h('td', null, (d.clima && d.clima.manha) + ' / ' + (d.clima && d.clima.tarde)), h('td', { class: 'n' }, tot + ' pessoas'), h('td', { class: 'small muted' }, (d.ocorrencias || '').slice(0, 80))); }))))));
  }
  const pdfTxt = (s) => String(s == null ? '' : s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '');
  async function exportarRdo(id) {
    const d = S.interno[id];
    if (!d) { K.toast('Salve o diário antes de gerar o PDF.', 'bad'); return; }
    try { await K.libs('jspdf', 'autotable'); } catch (e) { K.toast('Não foi possível carregar o gerador de PDF.', 'bad'); return; }
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 15;
    doc.setFillColor(35, 31, 32); doc.rect(0, 0, W, 22, 'F'); doc.setTextColor(233, 212, 57); doc.setFontSize(14); doc.setFont('helvetica', 'bold'); doc.text('RELATÓRIO DIÁRIO DE OBRA', M, 14);
    doc.setTextColor(255, 255, 255); doc.setFontSize(9); doc.text(pdfTxt(K.br(d.data)), W - M, 14, { align: 'right' });
    doc.setTextColor(30, 30, 30); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    let y = 32;
    doc.text(pdfTxt('Obra: ' + (S.cfg ? S.cfg.nome : '')), M, y); y += 5; doc.text(pdfTxt('Endereço: ' + ((S.cfg && S.cfg.endereco) || '')), M, y); y += 5;
    doc.text(pdfTxt('Clima: manhã ' + d.clima.manha + ' · tarde ' + d.clima.tarde + ' · ' + d.condicao), M, y); y += 4;
    doc.autoTable({ startY: y + 2, head: [['Empresa', 'Função', 'Qtd.']], body: (d.efetivo || []).map((r) => [pdfTxt(r.empresa), pdfTxt(r.funcao), r.qtd ?? '']), theme: 'grid', styles: { fontSize: 9 }, headStyles: { fillColor: [233, 212, 57], textColor: [35, 31, 32] }, margin: { left: M, right: M } });
    y = doc.lastAutoTable.finalY + 8;
    for (const [t, v] of [['Atividades executadas', d.atividades], ['Ocorrências', d.ocorrencias], ['Visitas e observações', d.observacoes]]) {
      doc.setFont('helvetica', 'bold'); doc.text(pdfTxt(t), M, y); y += 5; doc.setFont('helvetica', 'normal');
      const lines = doc.splitTextToSize(pdfTxt(v || '—'), W - 2 * M);
      for (const l of lines) { if (y > 280) { doc.addPage(); y = 20; } doc.text(l, M, y); y += 4.6; }
      y += 4;
    }
    if (y > 260) { doc.addPage(); y = 30; }
    y = Math.max(y + 10, 255); doc.line(M, y, M + 70, y); doc.line(W - M - 70, y, W - M, y);
    doc.setFontSize(8); doc.text('Responsável técnico', M, y + 4); doc.text('Encarregado / fiscal', W - M - 70, y + 4);
    await K.baixar('RDO_' + (S.cfg ? K.slug(S.cfg.codigo || S.cfg.nome) : 'obra') + '_' + d.data + '.pdf', doc.output('arraybuffer'));
  }

  // ============================================================ COMPARTILHAR
  function vCompartilhar(c) {
    c.append(h('div', { class: 'page', style: { maxWidth: '760px' } },
      h('h1', null, 'Link do cliente'),
      h('p', { class: 'muted' }, 'O cliente usa o mesmo endereço deste app. Quem só tem permissão de leitura vê apenas o topo do Painel: situação da obra, previsto x executado, desvio, atraso em dias úteis, término projetado, velocímetro e curva S. Tabelas de etapas, atrasos, ambientes, marcos e programação ficam só para a construtora e a equipe. Lançamentos, diário, custos e configuração ficam ocultos e o banco recusa a leitura desses dados para ele.'),
      h('div', { class: 'card stack' }, h('h2', null, 'Como compartilhar'),
        h('ol', { class: 'stack', style: { paddingLeft: '18px', margin: 0 } },
          h('li', null, 'No claude.ai, abra este app e clique em Compartilhar.'),
          h('li', null, 'Convide o cliente pelo e-mail com o nível Leitor (Viewer).'),
          h('li', null, 'Convide a equipe da obra como Colaborador (lança avanço e diário) e os engenheiros como Editor.'))),
      h('div', { class: 'note warn' }, icon('alert'), h('div', null, h('b', null, 'Evite o link público. '), 'Com link público ativo, editores convidados de fora da sua organização perdem a permissão de edição, e qualquer pessoa com o endereço vê o painel. O cliente precisa entrar com uma conta Claude (gratuita) para ver os dados.')),
      h('button', { class: 'btn', type: 'button', onclick: () => { S.preview = true; irPara('painel'); } }, icon('eye'), 'Ver o app como o cliente vê')));
  }

  // ============================================================ CONFIGURAÇÃO
  function vConfig(c) { if (window.ObraConfig) window.ObraConfig.render(c, ctx); else c.textContent = 'Módulo de configuração não carregou.'; }
  const ctx = { S, render, irPara, recalcular };

  // ============================================================ início
  shell();
  renderNow();
  await K.initCaps(['db', 'user', 'sample', 'downloads']);
  const db = K.cap.db, user = K.cap.user;
  if (user) { try { S.uid = await user.id(); } catch (e) { S.uid = null; } }
  if (!db) { S.role = 'cliente'; contentEl().replaceChildren(h('div', { class: 'page' }, h('div', { class: 'empty' }, icon('info'), h('h3', null, 'Entre no claude.ai para ver esta obra'), h('p', null, 'Os dados ficam no app publicado e só aparecem para quem tem acesso e está conectado.')))); return; }
  let admin = false; try { admin = user ? await user.canEdit() : false; } catch (e) { admin = false; }
  S.role = admin ? 'admin' : 'cliente';
  const assinarInterno = () => db.collection('interno').onSnapshot((q) => { S.interno = Object.fromEntries(q.docs.map((d) => [d.id, d.data()])); if (S.view === 'diario' || S.view === 'config') renderDados(); }, () => {});
  if (!admin) { try { const a = await db.doc('interno/acesso').get(); if (a.exists) S.role = 'equipe'; } catch (e) { /* leitor */ } }
  if (S.role !== 'cliente') assinarInterno();
  db.doc('obra/config').onSnapshot((s) => { S.cfg = s.exists ? s.data() : null; if (S.cfg && S.cfg.inicio && S.ref < S.cfg.inicio && !S.refManual) { /* mantém hoje */ } recalcular(); renderDados(); }, () => {});
  db.collection('etapas').onSnapshot((q) => { S.etapas = q.docs.map((d) => Object.assign({ _id: d.id }, d.data())).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true })); recalcular(); renderDados(); }, () => {});
  db.collection('medicoes').orderBy('data').limit(1000).onSnapshot((q) => { S.medicoes = q.docs.map((d) => Object.assign({ _id: d.id }, d.data())); recalcular(); renderDados(); }, () => {});
  const v0 = (location.hash || '').slice(1);
  S.view = VIEWS[v0] && pode(v0) ? v0 : 'painel';
  if (S.role === 'admin' && !v0) setTimeout(async () => { const s = await db.doc('obra/config').get(); if (!s.exists) irPara('config'); }, 300);
  render();
})();
