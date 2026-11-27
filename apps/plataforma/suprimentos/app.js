/* Suprimentos — cotação, equalização, mapa, aprovação, ordem de compra e contrato.
   Uso interno da construtora (nunca compartilhar com cliente). A aprovação só vale gravada em
   aprovacoes/<id>, que só o dono do app consegue escrever (regra do banco, não só da tela). */
(async function () {
  'use strict';
  const { h, icon } = K;
  const P = window.PromptsSup;
  const S = { empresa: {}, obras: [], cotacoes: [], aprov: {}, modelos: {}, fichas: {}, ext: {}, uid: null, owner: false, editor: false, view: 'quadro', filtro: '', fs: '', aberta: null, trab: {} };
  window.SupState = S;
  const app = document.getElementById('app');
  const db = () => K.cap.db;
  const agora = () => new Date().toISOString();
  const hojeBr = () => K.br(K.today());
  const nomeArq = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
  const pdfTxt = (s) => String(s == null ? '' : s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '');
  const n = (v) => { const x = K.parseNum(v); return isNaN(x) ? null : x; };

  // ------------------------------------------------------------ validações
  const soDig = (s) => String(s || '').replace(/\D/g, '');
  function cnpjValido(v) { const c = soDig(v); if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false; const dv = (k) => { let s = 0, p = k - 7; for (let i = 0; i < k; i++) { s += +c[i] * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; }; return dv(12) === +c[12] && dv(13) === +c[13]; }
  function cpfValido(v) { const c = soDig(v); if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false; for (const k of [9, 10]) { let s = 0; for (let i = 0; i < k; i++) s += +c[i] * (k + 1 - i); let r = (s * 10) % 11; if (r === 10) r = 0; if (r !== +c[k]) return false; } return true; }

  // ------------------------------------------------------------ status
  const COLS = [
    ['cotacao', 'Em cotação', 'dash', 'var(--fg-3)'], ['aguardando', 'Aguardando fornecedor', 'half', 'var(--warn)'], ['aprovacao', 'Aguardando aprovação', 'three', 'var(--info)'],
    ['oc', 'OC emitida', 'three', 'var(--accent-2)'], ['contrato', 'Contrato', 'three', 'var(--accent-2)'], ['concluida', 'Concluídas', 'done', 'var(--ok)'],
  ];
  function statusDe(c) {
    const a = S.aprov[c._id];
    if (a && a.decisao === 'reprovado') return 'reprovada';
    if (a && a.decisao === 'aprovado') {
      if (!c.oc) return 'oc';
      if (c.contrato && c.contrato.necessario === true && !c.contrato.gerado_em) return 'contrato';
      if (c.contrato && (c.contrato.necessario === false || c.contrato.gerado_em)) return 'concluida';
      return 'oc';
    }
    if (c.mapa) return 'aprovacao';
    if (c.equalizacao && !c.equalizacao.equalizado && !c.override) return 'aguardando';
    return 'cotacao';
  }
  const obraDe = (id) => S.obras.find((o) => o._id === id) || null;
  const totalMin = (c) => { const ts = (c.mapa ? c.mapa.fornecedores.map((f) => f.total) : (c.fornecedores || []).map((f) => f.total)).filter((x) => x > 0); return ts.length ? Math.min(...ts) : null; };

  // Grava o documento inteiro (set): update mesclaria objetos aninhados e uma equalização nova
  // herdaria campos da anterior. Parte sempre da versão mais recente recebida do banco.
  async function hist(c, evento, extra) {
    const cur = S.cotacoes.find((x) => x._id === c._id) || c;
    const body = Object.assign({}, cur, extra || {});
    delete body._id;
    body.historico = (cur.historico || []).concat([{ em: agora(), por: S.uid, evento }]).slice(-80);
    await db().doc('cotacoes/' + c._id).set(body);
  }
  const aprovado = (c) => { const a = S.aprov[c._id]; return !!(a && a.decisao === 'aprovado'); };

  // ------------------------------------------------------------ shell
  function irPara(v) { S.view = v; try { history.replaceState(null, '', '#' + v); } catch (e) { /* */ } app.classList.remove('menu-open'); render(); }
  function shell() {
    const nv = (k, nome, ic, extra) => h('button', { class: 'nav', type: 'button', 'aria-current': S.view === k && !(k === 'quadro' && S.fs) ? 'page' : null, onclick: () => { S.fs = ''; irPara(k); } }, icon(ic), nome, extra || '');
    const contagem = (st) => S.cotacoes.filter((c) => (!S.filtro || c.obra_id === S.filtro) && statusDe(c) === st).length;
    const side = h('aside', { class: 'side' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, icon('quadro')), h('div', null, 'Suprimentos', h('small', null, S.empresa.razao_social || 'Configure a empresa'))),
      nv('quadro', 'Quadro de cotações', 'quadro', h('span', { class: 'count' }, String(S.cotacoes.filter((c) => !S.filtro || c.obra_id === S.filtro).length))),
      S.owner ? h('button', { class: 'nav', type: 'button', 'aria-current': S.view === 'quadro' && S.fs === 'aprovacao' ? 'page' : null, onclick: () => { S.fs = 'aprovacao'; irPara('quadro'); } }, icon('check'), 'Para eu aprovar', h('span', { class: 'count' }, String(contagem('aprovacao')))) : '',
      nv('modelos', 'Modelos', 'modelo'), nv('empresa', 'Empresa', 'empresa'),
      h('div', { class: 'nav-sec' }, 'Obras', h('button', { class: 'btn ghost sm icon-btn', type: 'button', 'aria-label': 'Nova obra', onclick: () => editarObra(null) }, icon('plus'))),
      h('button', { class: 'nav', type: 'button', 'aria-current': !S.filtro && S.view === 'quadro' ? 'page' : null, onclick: () => { S.filtro = ''; irPara('quadro'); } }, h('span', { class: 'dot', style: { background: 'var(--fg-3)' } }), 'Todas as obras'),
      S.obras.map((o) => h('div', { class: 'row', style: { gap: 0, flexWrap: 'nowrap' } },
        h('button', { class: 'nav', type: 'button', 'aria-current': S.filtro === o._id && S.view === 'quadro' ? 'page' : null, onclick: () => { S.filtro = o._id; irPara('quadro'); } }, h('span', { class: 'dot', style: { background: o.cor || 'var(--accent-2)' } }), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, (o.codigo ? o.codigo + ' · ' : '') + o.nome)),
        h('button', { class: 'btn ghost sm icon-btn', type: 'button', 'aria-label': 'Editar ' + o.nome, onclick: () => editarObra(o) }, icon('config')))),
      h('div', { class: 'side-foot' }, h('span', { class: 'pill plain' }, S.owner ? 'Dono · aprova' : S.editor ? 'Editor' : 'Equipe')));
    const obra = obraDe(S.filtro);
    const top = h('header', { class: 'top' },
      h('button', { class: 'btn ghost icon-btn menu-btn', type: 'button', 'aria-label': 'Menu', onclick: () => app.classList.toggle('menu-open') }, icon('menu')),
      h('div', { class: 'crumbs' }, h('span', { class: 'faint' }, 'Suprimentos'), h('span', { class: 'sep' }, '/'), h('span', null, { quadro: obra ? obra.nome : 'Todas as obras', modelos: 'Modelos', empresa: 'Empresa' }[S.view])),
      h('div', { class: 'grow' }),
      S.view === 'quadro' ? h('button', { class: 'btn primary', type: 'button', id: 'nova', onclick: novaCotacao }, icon('plus'), 'Nova cotação') : '');
    app.replaceChildren(side, h('main', { class: 'main' }, top, h('div', { class: 'content', id: 'content' })));
  }
  let raf = 0, forcar = false;
  function render() { forcar = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(renderNow); }
  function renderDados() { cancelAnimationFrame(raf); raf = requestAnimationFrame(renderNow); }
  function renderNow() {
    const f = forcar; forcar = false;
    const ativo = document.activeElement;
    const editando = ativo && /INPUT|TEXTAREA|SELECT/.test(ativo.tagName);
    if (!f && editando) { S.sujo = true; return; }
    if (!(S.drawer && S.drawer.box.contains(ativo) && editando)) {
      shell();
      const c = document.getElementById('content');
      try { ({ quadro: vQuadro, modelos: vModelos, empresa: vEmpresa }[S.view] || vQuadro)(c); } catch (e) { console.error(e); c.append(h('div', { class: 'page' }, h('div', { class: 'note bad' }, 'Erro: ' + e.message))); }
    }
    if (S.aberta && S.drawer && (f || !editando)) desenharDetalhe();
  }
  document.addEventListener('focusout', () => { if (S.sujo) { S.sujo = false; setTimeout(renderDados, 60); } });

  // ============================================================ QUADRO
  function vQuadro(c) {
    if (!K.cap.db) { c.append(h('div', { class: 'page' }, h('div', { class: 'empty' }, h('h3', null, 'Abra no claude.ai'), h('p', null, 'Os dados ficam no app publicado e aparecem só para a equipe com acesso.')))); return; }
    const lista = S.cotacoes.filter((x) => !S.filtro || x.obra_id === S.filtro);
    const board = h('div', { class: 'board', id: 'quadro' });
    for (const [st, nome, ic, cor] of COLS.filter(([k]) => !S.fs || k === S.fs)) {
      const itens = lista.filter((x) => statusDe(x) === st || (st === 'concluida' && statusDe(x) === 'reprovada'))
        .sort((a, b) => String(b.atualizado_em || b.criado_em).localeCompare(String(a.atualizado_em || a.criado_em)));
      const col = h('section', { class: 'col', 'aria-label': nome }, h('div', { class: 'col-h' }, K.statusIcon(ic, cor), nome, h('span', { class: 'count' }, String(itens.length)),
        st === 'cotacao' ? h('button', { class: 'btn ghost sm icon-btn', type: 'button', style: { marginLeft: 'auto' }, 'aria-label': 'Nova cotação', onclick: novaCotacao }, icon('plus')) : ''));
      const body = h('div', { class: 'col-b' });
      if (!itens.length) body.append(h('div', { class: 'hint' }, { cotacao: 'Crie uma cotação e envie até 3 orçamentos em PDF.', aguardando: 'Cotações com divergência aguardam a revisão dos fornecedores.', aprovacao: 'Mapas prontos para sua decisão aparecem aqui.', oc: 'Aprovadas com ordem de compra emitida.', contrato: 'Contratos a gerar.', concluida: 'Processos encerrados.' }[st]));
      for (const x of itens) body.append(cartao(x));
      col.append(body); board.append(col);
    }
    c.append(board);
  }
  function cartao(x) {
    const st = statusDe(x); const o = obraDe(x.obra_id); const t = totalMin(x);
    const nDiv = x.equalizacao && !x.equalizacao.equalizado ? Object.values(x.equalizacao.resultado || {}).reduce((s, r) => s + (r.divergencias || []).filter((d) => d.gravidade === 'bloqueante').length, 0) : 0;
    return h('button', { class: 'kcard', type: 'button', onclick: () => abrir(x._id) },
      h('div', { class: 'row between' }, h('span', { class: 'id' }, 'PC ' + (x.numero || '—')), st === 'reprovada' ? K.pill('Reprovada', 'bad') : x.override ? K.pill('Com ressalva', 'warn') : ''),
      h('div', { class: 'ttl' }, x.servico || 'Sem título'),
      h('div', { class: 'meta' }, o ? h('span', { class: 'tag' }, h('span', { class: 'dot', style: { background: o.cor || 'var(--accent-2)', width: '7px', height: '7px', borderRadius: '2px', marginRight: '5px' } }), o.codigo || o.nome) : '',
        h('span', null, (x.fornecedores || []).length + '/3 orç.'), x.rodada > 1 ? h('span', null, 'rodada ' + x.rodada) : '', nDiv ? h('span', { style: { color: 'var(--warn)' } }, nDiv + ' diverg.') : '',
        x.oc ? h('span', { class: 'mono' }, 'OC ' + x.oc.numero) : '', t ? h('span', { class: 'val' }, K.brl(t)) : ''));
  }

  async function novaCotacao() {
    const prox = String(Math.max(0, ...S.cotacoes.map((c) => parseInt(c.numero, 10) || 0)) + 1).padStart(3, '0');
    const obraSel = h('select', { class: 'input', id: 'nc-obra' }, h('option', { value: '' }, 'Sem obra'), S.obras.map((o) => h('option', { value: o._id }, (o.codigo ? o.codigo + ' · ' : '') + o.nome)));
    obraSel.value = S.filtro || (S.obras[0] && S.obras[0]._id) || '';
    const f = { numero: h('input', { class: 'input mono', id: 'nc-num', value: prox }), servico: h('input', { class: 'input', id: 'nc-serv', placeholder: 'Ex.: Impermeabilização dos banhos' }), escopo: h('textarea', { class: 'input', id: 'nc-esc', rows: 3, placeholder: 'O que está sendo cotado: locais, quantidades, especificação. O Claude usa isto para equalizar.' }), solicitante: h('input', { class: 'input', id: 'nc-sol', value: S.empresa.solicitante || '' }) };
    K.modal({ title: 'Nova cotação', body: h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', null, 'Obra'), obraSel), h('label', { class: 'field' }, h('span', null, 'Nº do pedido (PC)'), f.numero),
      h('label', { class: 'field full' }, h('span', null, 'Serviço / material *'), f.servico), h('label', { class: 'field full' }, h('span', null, 'Escopo'), f.escopo), h('label', { class: 'field' }, h('span', null, 'Solicitante'), f.solicitante)),
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Criar cotação', kind: 'primary', onClick: async () => {
        if (!f.servico.value.trim()) { K.toast('Informe o serviço ou material.', 'bad'); return false; }
        try { const r = await db().collection('cotacoes').add({ numero: f.numero.value.trim(), obra_id: obraSel.value || null, servico: f.servico.value.trim(), escopo: f.escopo.value.trim(), solicitante: f.solicitante.value.trim(), fornecedores: [], referencia: 0, rodada: 1, criado_em: agora(), atualizado_em: agora(), criado_por: S.uid, historico: [{ em: agora(), por: S.uid, evento: 'Cotação criada' }] }); setTimeout(() => abrir(r.id), 200); }
        catch (e) { K.toast(K.dbErro(e), 'bad'); return false; }
      } }] });
  }

  // ============================================================ DETALHE
  function abrir(id) {
    if (S.drawer) S.drawer.close();
    S.aberta = id;
    S.drawer = K.drawer({ title: 'Cotação', onClose: () => { S.aberta = null; S.drawer = null; } });
    carregarExtracoes(id);
    desenharDetalhe();
  }
  async function carregarExtracoes(id) {
    try { const q = await db().collection('extracoes').where('cotacao', '==', id).get(); S.ext[id] = S.ext[id] || {}; for (const d of q.docs) S.ext[id][d.data().idx] = d.data().extraido; if (S.aberta === id) desenharDetalhe(); } catch (e) { /* */ }
    try { const fi = await db().doc('fichas/' + id).get(); if (fi.exists) S.fichas[id] = fi.data(); } catch (e) { /* */ }
  }
  function desenharDetalhe() {
    const c = S.cotacoes.find((x) => x._id === S.aberta);
    const D = S.drawer; if (!D) return;
    if (!c) { D.body.replaceChildren(h('p', { class: 'muted' }, 'Cotação não encontrada (pode ter sido apagada).')); return; }
    const st = statusDe(c), o = obraDe(c.obra_id);
    const stNome = { cotacao: 'Em cotação', aguardando: 'Aguardando fornecedor', aprovacao: 'Aguardando aprovação', oc: 'OC emitida', contrato: 'Contrato', concluida: 'Concluída', reprovada: 'Reprovada' }[st];
    D.head.replaceChildren(h('span', { class: 'mono faint' }, 'PC ' + (c.numero || '—')), h('strong', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, c.servico),
      K.pill(stNome, { aguardando: 'warn', aprovacao: 'info', oc: 'accent', contrato: 'accent', concluida: 'ok', reprovada: 'bad' }[st] || ''),
      (S.editor || S.owner) ? h('button', { class: 'btn ghost sm icon-btn', type: 'button', 'aria-label': 'Apagar cotação', onclick: () => apagar(c) }, icon('trash')) : '',
      h('button', { class: 'btn ghost icon-btn', type: 'button', 'aria-label': 'Fechar', onclick: () => D.close() }, icon('x')));
    const b = D.body; const scroll = b.scrollTop; b.replaceChildren();
    b.append(h('div', { class: 'row small muted' }, o ? h('span', { class: 'tag' }, (o.codigo ? o.codigo + ' · ' : '') + o.nome) : h('span', { class: 'tag' }, 'Sem obra'), c.solicitante ? 'Solicitante: ' + c.solicitante : '', 'Criada ' + K.quando(c.criado_em)),
      c.escopo ? h('p', { class: 'muted', style: { whiteSpace: 'pre-wrap' } }, c.escopo) : '');
    const eqOk = c.equalizacao && (c.equalizacao.equalizado || c.override);
    const a = S.aprov[c._id];
    const passos = [
      ['Orçamentos', passoOrcamentos, !!c.equalizacao, !c.equalizacao],
      ['Equalização', passoEqualizacao, !!eqOk, !!c.equalizacao && !c.mapa],
      ['Mapa de cotação', passoMapa, !!c.mapa, !!eqOk && !c.mapa],
      ['Aprovação', passoAprovacao, !!a, !!c.mapa && !a],
      ['Ordem de compra', passoOC, !!c.oc, !!a && a.decisao === 'aprovado' && !c.oc],
      ['Contrato', passoContrato, !!(c.contrato && (c.contrato.gerado_em || c.contrato.necessario === false)), !!c.oc && !(c.contrato && (c.contrato.gerado_em || c.contrato.necessario === false))],
    ];
    const steps = h('div', { class: 'steps' });
    passos.forEach(([titulo, fn, feito, atual], i) => {
      const body = h('div', { class: 'body' }, h('h3', null, titulo));
      const mostrar = feito || atual || (i === 0);
      if (mostrar) fn(body, c);
      steps.append(h('div', { class: 'step' + (feito ? ' done' : atual ? ' cur' : '') }, h('span', { class: 'num' }, feito ? '✓' : String(i + 1)), body));
    });
    b.append(steps);
    b.append(h('details', { class: 'card' }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Histórico'),
      h('div', { class: 'activity', style: { marginTop: '10px' } }, (c.historico || []).slice().reverse().map((x) => h('div', null, h('time', null, K.quando(x.em)), h('span', null, x.evento))))));
    b.scrollTop = scroll;
  }
  async function apagar(c) {
    if (!(await K.confirmar('Apagar cotação', 'Apagar a cotação PC ' + c.numero + ' – ' + c.servico + '? Os textos das propostas e a ficha do fornecedor também serão apagados.', 'Apagar', 'danger'))) return;
    try {
      for (const kind of ['extracoes', 'textos']) { const q = await db().collection(kind).where('cotacao', '==', c._id).get(); for (const d of q.docs) await db().doc(kind + '/' + d.id).delete(); }
      await db().doc('fichas/' + c._id).delete();
      await db().doc('cotacoes/' + c._id).delete(); S.drawer && S.drawer.close(); K.toast('Cotação apagada.');
    } catch (e) { K.toast(K.dbErro(e), 'bad'); }
  }

  // ------------------------------------------------------------ passo 1
  function passoOrcamentos(box, c) {
    const fs = c.fornecedores || [];
    const travado = !!c.mapa;
    const trab = S.trab[c._id];
    fs.forEach((f, idx) => {
      const ref = (c.referencia || 0) === idx;
      box.append(h('div', { class: 'file', style: { alignItems: 'flex-start' } },
        h('input', { type: 'radio', name: 'ref-' + c._id, 'aria-label': 'Usar ' + f.nome + ' como referência', checked: ref, disabled: travado || fs.length < 2, onchange: async () => { await hist(c, 'Referência: ' + f.nome, { referencia: idx, equalizacao: null, atualizado_em: agora() }); } }),
        h('div', { style: { minWidth: 0, flex: 1 } }, h('div', { class: 'row', style: { gap: '6px' } }, h('strong', null, f.nome), ref ? K.pill('Referência', 'accent') : '', f.extraido_em ? '' : K.pill('não analisado', 'plain')),
          h('div', { class: 'small faint', style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, f.arquivo.nome + ' · ' + f.arquivo.paginas + ' pág. · rodada ' + (f.rodada || 1) + (f.total ? ' · ' + K.brl(f.total) : ''))),
        travado ? '' : h('label', { class: 'btn sm', for: 'sub-' + c._id + '-' + idx }, icon('upload'), 'Revisado', h('input', { type: 'file', id: 'sub-' + c._id + '-' + idx, accept: '.pdf', hidden: true, onchange: (e) => { if (e.target.files[0]) adicionarPdf(c, e.target.files[0], idx); } })),
        travado ? '' : h('button', { class: 'btn ghost sm icon-btn', type: 'button', 'aria-label': 'Remover ' + f.nome, onclick: () => removerForn(c, idx) }, icon('x'))));
    });
    if (!travado && fs.length < 3) box.append(K.dropzone({ id: 'up-' + c._id, label: fs.length ? 'Adicionar outro orçamento (PDF)' : 'Enviar orçamentos (PDF, até 3)', hint: 'Um PDF por fornecedor', accept: '.pdf', multiple: true, onFiles: async (files) => { for (const f of files.slice(0, 3 - fs.length)) await adicionarPdf(c, f, null); } }));
    if (fs.length >= 2 && !travado) box.append(h('p', { class: 'small muted' }, 'Marque como referência o orçamento que está no escopo, quantidade e unidade certos. Os outros são comparados com ele.'));
    if (trab) box.append(h('div', { class: 'stack' }, h('div', { class: 'progress' }, h('i')), h('div', { class: 'log' }, trab.log.join('\n'))));
    if (!travado && fs.length) box.append(h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', disabled: !!trab, onclick: () => analisar(c) }, icon('spark'), fs.length > 1 ? 'Analisar e equalizar' : 'Analisar orçamento')));
  }
  async function adicionarPdf(c, file, idx) {
    if (!/\.pdf$/i.test(file.name)) { K.toast('Envie o orçamento em PDF.', 'bad'); return; }
    S.trab[c._id] = { log: ['Lendo ' + file.name + '…'] }; desenharDetalhe();
    try {
      const buf = await K.lerBuffer(file);
      const sha = await K.sha256(buf);
      const t = await K.pdfTexto(buf, { maxPages: 40 });
      let texto = t.pages.map((p, i) => '--- página ' + (i + 1) + ' ---\n' + p).join('\n');
      let imgs = 0;
      if (t.chars / Math.max(1, t.lidas) < 60) { texto = ''; imgs = Math.min(4, t.paginas); }
      const cur = S.cotacoes.find((x) => x._id === c._id) || c;
      const fs = (cur.fornecedores || []).slice();
      const i = idx == null ? fs.length : idx;
      const rodada = idx == null ? (cur.rodada || 1) : (cur.rodada || 1) + 1;
      const tid = cur._id + '_' + i + '_r' + rodada;
      await db().doc('textos/' + tid).set({ cotacao: cur._id, idx: i, texto: K.corta(texto, 200000), escaneado: imgs > 0, nome: file.name, sha256: sha });
      fs[i] = { nome: file.name.replace(/\.pdf$/i, ''), arquivo: { nome: file.name, sha256: sha, paginas: t.paginas, texto_id: tid, enviado_em: agora(), escaneado: imgs > 0 }, rodada, extraido_em: null, total: null };
      if (imgs) S.trab[c._id + ':img:' + i] = buf;
      await hist(cur, (idx == null ? 'Orçamento enviado: ' : 'Versão revisada enviada: ') + file.name, { fornecedores: fs, rodada: Math.max(cur.rodada || 1, rodada), equalizacao: null, atualizado_em: agora() });
    } catch (e) { K.toast(e && e.code ? K.dbErro(e) : 'Não foi possível ler o PDF: ' + (e && e.message), 'bad'); }
    delete S.trab[c._id]; desenharDetalhe();
  }
  async function removerForn(c, idx) {
    const f = c.fornecedores[idx];
    if (!(await K.confirmar('Remover orçamento', 'Remover o orçamento de ' + f.nome + ' desta cotação?', 'Remover', 'danger'))) return;
    const fs = c.fornecedores.filter((_, i) => i !== idx);
    try {
      const q = await db().collection('extracoes').where('cotacao', '==', c._id).get(); for (const d of q.docs) await db().doc('extracoes/' + d.id).delete();
      S.ext[c._id] = {};
      await hist(c, 'Orçamento removido: ' + f.nome, { fornecedores: fs.map((x) => Object.assign({}, x, { extraido_em: null })), referencia: 0, equalizacao: null, atualizado_em: agora() });
    } catch (e) { K.toast(K.dbErro(e), 'bad'); }
  }

  // ------------------------------------------------------------ análise
  function checar(ex) {
    const out = [];
    const itens = ex.itens || [];
    const soma = itens.reduce((s, it) => s + (n(it.preco_total) ?? ((n(it.quantidade) || 0) * (n(it.preco_unitario) || 0))), 0);
    const tot = n(ex.total);
    if (tot && soma && Math.abs(soma - (tot + (n(ex.desconto) || 0) - (n(ex.frete_valor) || 0))) / tot > 0.01 && Math.abs(soma - tot) / tot > 0.01) out.push('Soma dos itens (' + K.brl(soma) + ') diferente do total declarado (' + K.brl(tot) + ').');
    itens.forEach((it, i) => { const q = n(it.quantidade), u = n(it.preco_unitario), t = n(it.preco_total); if (q && u && t && Math.abs(q * u - t) / t > 0.01) out.push('Item ' + (i + 1) + ': quantidade × unitário (' + K.brl(q * u) + ') ≠ total (' + K.brl(t) + ').'); });
    const p = ex.proposta || {};
    let venc = p.validade_data;
    if (!venc && p.validade_dias && p.data) { const d = new Date(p.data + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Number(p.validade_dias)); venc = d.toISOString().slice(0, 10); }
    if (venc && venc < K.today()) out.push('Proposta vencida em ' + K.br(venc) + '. Peça revalidação.');
    const cnpj = ex.fornecedor && ex.fornecedor.cnpj;
    if (cnpj && !cnpjValido(cnpj)) out.push('CNPJ ' + cnpj + ' com dígito verificador inválido.');
    if (!cnpj) out.push('Proposta sem CNPJ: será pedido na ficha do fornecedor.');
    return out;
  }
  async function analisar(c) {
    const log = (t) => { S.trab[c._id].log.push(t); desenharDetalhe(); };
    S.trab[c._id] = { log: [] };
    try {
      if (!K.cap.sample) throw Object.assign(new Error(''), { code: 'sampling_disabled' });
      let cur = S.cotacoes.find((x) => x._id === c._id);
      const fs = cur.fornecedores.slice();
      S.ext[c._id] = S.ext[c._id] || {};
      const lim = await K.iaLimites();
      const pend = fs.map((f, i) => i).filter((i) => !fs[i].extraido_em || !S.ext[c._id][i]);
      const extrair = async (i) => {
        const f = fs[i];
        log('→ Lendo a proposta de ' + f.nome + ' (Claude)…');
        const td = await db().doc('textos/' + f.arquivo.texto_id).get();
        let texto = td.exists ? td.data().texto : '';
        let imgs;
        if (!texto) {
          const buf = S.trab[c._id + ':img:' + i];
          if (!buf || !lim || !lim.images) throw new Error('O PDF de ' + f.nome + ' não tem texto (escaneado). Reenvie o arquivo nesta sessão ou peça o PDF original ao fornecedor.');
          imgs = await K.pdfImagens(buf, [1, 2, 3, 4].slice(0, lim.images.maxCount), 1800);
          texto = '(PDF sem texto: leia as imagens anexadas, que são as páginas da proposta.)';
        }
        const ex = await K.iaJson(P.proposta(K.corta(texto, 90000)), { tier: 'default', images: imgs });
        ex.itens = (ex.itens || []).filter((it) => it && it.descricao).slice(0, 200);
        ex.checks = checar(ex);
        await db().doc('extracoes/' + c._id + '_' + i).set({ cotacao: c._id, idx: i, extraido: ex });
        S.ext[c._id][i] = ex;
        const nome = (ex.fornecedor && (ex.fornecedor.razao_social || ex.fornecedor.nome_fantasia)) || f.nome;
        fs[i] = Object.assign({}, f, { nome: String(nome).trim(), cnpj: (ex.fornecedor && ex.fornecedor.cnpj) || null, total: n(ex.total) ?? (ex.itens || []).reduce((s, it) => s + (n(it.preco_total) || 0), 0), n_itens: ex.itens.length, extraido_em: agora() });
        log('   ' + fs[i].nome + ': ' + ex.itens.length + ' itens, total ' + K.brl(fs[i].total));
      };
      for (let k = 0; k < pend.length; k += 2) await Promise.all(pend.slice(k, k + 2).map(extrair));
      cur = S.cotacoes.find((x) => x._id === c._id);
      const refIdx = Math.min(cur.referencia || 0, fs.length - 1);
      let equalizacao;
      if (fs.length < 2) {
        equalizacao = { em: agora(), rodada: cur.rodada || 1, unica: true, equalizado: true, ref: refIdx, resultado: {}, resumo: 'Cotação única: não há outro orçamento para comparar.' };
      } else {
        log('→ Comparando escopo com a referência ' + fs[refIdx].nome + ' (Claude)…');
        const outros = fs.map((f, i) => ({ indice: i, f: Object.assign({}, f, { extraido: S.ext[c._id][i] }) })).filter((o) => o.indice !== refIdx);
        const r = await K.iaJson(P.equalizar(cur.escopo || cur.servico, Object.assign({}, fs[refIdx], { extraido: S.ext[c._id][refIdx] }), outros), { tier: 'complex' });
        const resultado = {};
        const nomesOutros = fs.map((f) => f.nome).filter(Boolean);
        for (const o of outros) {
          const x = (r.fornecedores || []).find((y) => Number(y.indice) === o.indice) || { divergencias: [], correspondencia: [] };
          // texto vai para o fornecedor: tira nome de concorrente que tenha escapado
          const outrosNomes = nomesOutros.filter((nm) => nm && nm !== o.f.nome && nm.length > 3);
          const cita = (t) => outrosNomes.some((nm) => t.toLowerCase().includes(nm.toLowerCase()) || t.toLowerCase().includes(nm.split(/\s+/)[0].toLowerCase() + ' '));
          const limpa = (s) => { const frases = String(s || '').split(/(?<=[.!?;])\s+/); const ok = frases.filter((f) => !cita(f)); return ok.length ? ok.join(' ') : (frases.length && String(s || '').trim() ? 'Ajustar ao escopo solicitado.' : ''); };
          const divs = (x.divergencias || []).map((d) => ({ tipo: d.tipo || 'outro', gravidade: d.gravidade === 'bloqueante' ? 'bloqueante' : 'atencao', item_referencia: limpa(d.item_referencia), na_proposta: limpa(d.na_proposta), descricao: limpa(d.descricao) }));
          const nRef = (S.ext[c._id][refIdx].itens || []).length;
          const corr = Array.from({ length: nRef }, (_, k) => { const v = (x.correspondencia || [])[k]; return v == null || isNaN(Number(v)) ? null : Number(v); });
          resultado[o.indice] = { equalizado: !divs.some((d) => d.gravidade === 'bloqueante'), divergencias: divs, correspondencia: corr };
        }
        equalizacao = { em: agora(), rodada: cur.rodada || 1, ref: refIdx, resultado, resumo: r.resumo || '', equalizado: Object.values(resultado).every((x) => x.equalizado) };
        log(equalizacao.equalizado ? '   Equalizados.' : '   Há divergências de escopo.');
      }
      await hist(cur, equalizacao.unica ? 'Orçamento analisado (cotação única)' : equalizacao.equalizado ? 'Equalização: orçamentos equalizados (rodada ' + equalizacao.rodada + ')' : 'Equalização: divergências encontradas (rodada ' + equalizacao.rodada + ')', { fornecedores: fs, equalizacao, override: null, atualizado_em: agora() });
    } catch (e) { K.toast(e && e.code ? K.iaMsg(e) : (e && e.message) || 'Falha na análise.', 'bad'); }
    delete S.trab[c._id]; desenharDetalhe();
  }

  // ------------------------------------------------------------ passo 2
  const TIPO = { item_ausente: 'Item ausente', item_adicional: 'Item a mais', quantidade: 'Quantidade', unidade: 'Unidade', especificacao: 'Especificação', exclusao: 'Exclusão de escopo', prazo: 'Prazo', validade: 'Validade', pagamento: 'Pagamento', impostos: 'Impostos', frete: 'Frete', outro: 'Outro' };
  function passoEqualizacao(box, c) {
    const eq = c.equalizacao;
    if (!eq) { box.append(h('p', { class: 'small faint' }, 'Envie os orçamentos e clique em analisar.')); return; }
    const ext = S.ext[c._id] || {};
    if (eq.unica) box.append(h('div', { class: 'note' }, icon('info'), 'Cotação única: não há outro orçamento para equalizar. O mapa sai com um fornecedor só.'));
    (c.fornecedores || []).forEach((f, idx) => {
      const ref = idx === eq.ref; const r = (eq.resultado || {})[idx];
      const checks = (ext[idx] && ext[idx].checks) || [];
      const card = h('div', { class: 'card stack', style: { padding: '12px' } }, h('div', { class: 'row between' }, h('strong', null, f.nome),
        ref ? K.pill('Referência', 'accent') : r ? (r.equalizado ? K.pill('Equalizado', 'ok') : K.pill(r.divergencias.filter((d) => d.gravidade === 'bloqueante').length + ' divergência(s)', 'bad')) : ''));
      if (r && r.divergencias.length) card.append(h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Tipo', 'No escopo', 'Na proposta', 'Ajuste'].map((t) => h('th', null, t)))),
        h('tbody', null, r.divergencias.map((d) => h('tr', null, h('td', null, h('span', { class: 'pill ' + (d.gravidade === 'bloqueante' ? 'bad' : 'warn') }, TIPO[d.tipo] || d.tipo)), h('td', null, d.item_referencia || '—'), h('td', null, d.na_proposta || '—'), h('td', { class: 'w' }, d.descricao)))))));
      if (checks.length) card.append(h('ul', { class: 'small', style: { margin: 0, paddingLeft: '18px', color: 'var(--warn)' } }, checks.map((x) => h('li', null, x))));
      if (!ref && r && r.divergencias.length && !c.mapa) card.append(h('div', { class: 'row' },
        h('button', { class: 'btn sm', type: 'button', onclick: () => pdfRevisao(c, idx) }, icon('download'), 'PDF para o fornecedor'),
        h('button', { class: 'btn sm', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(textoRevisao(c, idx)); K.toast('Texto copiado.'); } catch (e) { K.modal({ title: 'Texto para ' + f.nome, body: h('textarea', { class: 'input', rows: 12, readonly: true }, textoRevisao(c, idx)) }); } } }, 'Copiar texto'),
        h('label', { class: 'btn sm', for: 'rev-' + c._id + '-' + idx }, icon('upload'), 'Enviar versão revisada', h('input', { type: 'file', id: 'rev-' + c._id + '-' + idx, accept: '.pdf', hidden: true, onchange: (e) => { if (e.target.files[0]) adicionarPdf(c, e.target.files[0], idx); } }))));
      box.append(card);
    });
    if (c.mapa) return;
    if (eq.equalizado || c.override) {
      box.append(h('div', { class: 'card stack', style: { borderColor: 'var(--accent-2)' } },
        h('p', null, c.override ? 'Seguindo com ressalva registrada: “' + c.override.justificativa + '”. ' : (eq.unica ? '' : 'Os orçamentos estão equalizados. '), h('b', null, 'Posso gerar a planilha de orçamento (mapa de cotação)?')),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => gerarMapa(c) }, icon('check'), 'Sim, gerar o mapa'), h('button', { class: 'btn ghost', type: 'button', onclick: () => K.toast('Ok. O mapa fica disponível aqui quando você quiser.') }, 'Agora não'))));
    } else {
      box.append(h('div', { class: 'note warn' }, icon('alert'), h('div', null, h('b', null, 'Aguardo o envio dos orçamentos corrigidos/equalizados. '), 'Baixe o PDF de cada fornecedor com divergência, envie para ele e suba aqui a versão revisada: a análise roda de novo até tudo bater.')),
        h('div', { class: 'row end' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => prosseguir(c) }, 'Prosseguir mesmo assim…')));
    }
  }
  function prosseguir(c) {
    const t = h('textarea', { class: 'input', rows: 3, id: 'just', placeholder: 'Ex.: fornecedor não vai revisar; divergência de prazo aceita pela obra.' });
    K.modal({ title: 'Prosseguir com divergências', body: h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'O mapa sai comparando escopos diferentes e a ressalva fica registrada no histórico. Justifique:'), t),
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Registrar e seguir', kind: 'primary', onClick: async () => { if (t.value.trim().length < 10) { K.toast('Escreva a justificativa (mín. 10 caracteres).', 'bad'); return false; } await hist(c, 'Prosseguiu com divergências: ' + t.value.trim(), { override: { justificativa: t.value.trim(), por: S.uid, em: agora() }, atualizado_em: agora() }); } }] });
  }
  function textoRevisao(c, idx) {
    const f = c.fornecedores[idx], r = c.equalizacao.resultado[idx], ex = (S.ext[c._id] || {})[idx] || {}; const o = obraDe(c.obra_id);
    const prazo = new Date(); prazo.setDate(prazo.getDate() + 3);
    return 'Prezados(as) ' + f.nome + ',\n\nReferente à proposta' + (ex.proposta && ex.proposta.numero ? ' nº ' + ex.proposta.numero : '') + ' para ' + c.servico + (o ? ' – obra ' + o.nome : '') + ' (pedido PC ' + c.numero + '), identificamos as seguintes divergências em relação ao escopo solicitado:\n\n' +
      r.divergencias.map((d, i) => (i + 1) + '. ' + (TIPO[d.tipo] || d.tipo) + ': ' + d.descricao + (d.item_referencia ? '\n   Escopo solicitado: ' + d.item_referencia : '') + (d.na_proposta ? '\n   Na proposta: ' + d.na_proposta : '')).join('\n') +
      '\n\nSolicitamos a revisão e o reenvio da proposta equalizada até ' + prazo.toLocaleDateString('pt-BR') + '.\n\nAtenciosamente,\n' + (S.empresa.comprador || '') + '\n' + (S.empresa.razao_social || '');
  }
  async function pdfRevisao(c, idx) {
    try { await K.libs('jspdf', 'autotable'); } catch (e) { K.toast('Não foi possível carregar o gerador de PDF.', 'bad'); return; }
    const f = c.fornecedores[idx], r = c.equalizacao.resultado[idx], ex = (S.ext[c._id] || {})[idx] || {}, o = obraDe(c.obra_id);
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }); const W = 210, M = 16;
    doc.setFillColor(...K.PDF.faixa); doc.rect(0, 0, W, 20, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...K.PDF.faixaTxt);
    doc.text(pdfTxt('SOLICITAÇÃO DE REVISÃO DE PROPOSTA'), M, 13); doc.setTextColor(255, 255, 255); doc.setFontSize(9); doc.text(pdfTxt(S.empresa.razao_social || ''), W - M, 13, { align: 'right' });
    doc.setTextColor(30, 30, 30); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    let y = 30;
    for (const l of ['Para: ' + f.nome, 'Pedido: PC ' + c.numero + ' - ' + c.servico, o ? 'Obra: ' + o.nome + (o.endereco ? ' - ' + o.endereco : '') : '', ex.proposta && ex.proposta.numero ? 'Sua proposta: ' + ex.proposta.numero : '', 'Data: ' + hojeBr()].filter(Boolean)) { doc.text(pdfTxt(l), M, y); y += 5.5; }
    y += 2; const intro = doc.splitTextToSize(pdfTxt('Identificamos as seguintes divergências na proposta em relação ao escopo solicitado. Pedimos a revisão dos pontos abaixo e o reenvio da proposta equalizada.'), W - 2 * M); doc.text(intro, M, y); y += intro.length * 5 + 2;
    doc.autoTable({ startY: y, head: [['#', 'Tipo', 'Escopo solicitado', 'Na proposta', 'Ajuste solicitado']], body: r.divergencias.map((d, i) => [i + 1, pdfTxt(TIPO[d.tipo] || d.tipo), pdfTxt(d.item_referencia || '-'), pdfTxt(d.na_proposta || '-'), pdfTxt(d.descricao)]),
      theme: 'grid', styles: { fontSize: 8.5, cellPadding: 2, valign: 'top' }, headStyles: { fillColor: K.PDF.cab, textColor: K.PDF.cabTxt }, columnStyles: { 0: { cellWidth: 7 }, 1: { cellWidth: 24 } }, margin: { left: M, right: M } });
    y = doc.lastAutoTable.finalY + 10;
    const prazo = new Date(); prazo.setDate(prazo.getDate() + 3);
    doc.text(pdfTxt('Prazo para reenvio: ' + prazo.toLocaleDateString('pt-BR') + '.'), M, y); y += 12;
    doc.text(pdfTxt('Atenciosamente,'), M, y); y += 6; doc.setFont('helvetica', 'bold'); doc.text(pdfTxt(S.empresa.comprador || ''), M, y); y += 5; doc.setFont('helvetica', 'normal'); doc.text(pdfTxt(S.empresa.razao_social || ''), M, y);
    await K.baixar(nomeArq('PC' + c.numero + ' Revisão de proposta - ' + f.nome + '.pdf'), doc.output('arraybuffer'));
  }

  // ------------------------------------------------------------ passo 3: mapa
  function montarMapa(c) {
    const eq = c.equalizacao || {}; const ext = S.ext[c._id] || {};
    const refIdx = eq.ref || 0; const refEx = ext[refIdx];
    if (!refEx) throw new Error('Extração da referência não carregada. Feche e abra a cotação de novo.');
    const fs = (c.fornecedores || []).slice(0, 3);
    const unit = (it) => { if (!it) return null; const u = n(it.preco_unitario); if (u != null) return u; const t = n(it.preco_total), q = n(it.quantidade); return t != null && q ? t / q : null; };
    const itens = (refEx.itens || []).map((it, i) => ({ descricao: it.descricao, unidade: it.unidade || '', quantidade: n(it.quantidade) ?? 1,
      precos: fs.map((f, idx) => { if (idx === refIdx) return unit(it); const r = (eq.resultado || {})[idx]; const j = r && r.correspondencia ? r.correspondencia[i] : null; const ex = ext[idx]; return j == null || !ex ? null : unit(ex.itens[j]); }) }));
    const forn = fs.map((f, idx) => {
      const ex = ext[idx] || {}; const p = ex.proposta || {}; const fo = ex.fornecedor || {};
      const sub = itens.reduce((s, it) => s + (it.precos[idx] == null ? 0 : it.precos[idx] * it.quantidade), 0);
      const desconto = n(ex.desconto) || 0, frete = n(ex.frete_valor) || 0;
      return { idx, nome: f.nome, cnpj: fo.cnpj || '', contato: fo.contato || '', telefone: fo.telefone || '', email: fo.email || '', entrega: p.prazo_execucao || '', pagamento: p.condicoes_pagamento || '',
        desconto, frete, subtotal: Math.round(sub * 100) / 100, total: Math.round((sub - desconto + frete) * 100) / 100, declarado: n(ex.total), faltando: itens.filter((it) => it.precos[idx] == null).length };
    });
    return { gerado_em: agora(), ref: refIdx, itens, fornecedores: forn, ressalva: c.override ? c.override.justificativa : null };
  }
  async function gerarMapa(c) {
    try { const mapa = montarMapa(c); await hist(c, 'Mapa de cotação gerado', { mapa, atualizado_em: agora() }); K.toast('Mapa gerado. Aguardando aprovação.'); }
    catch (e) { K.toast(e.code ? K.dbErro(e) : e.message, 'bad'); }
  }
  function passoMapa(box, c) {
    const m = c.mapa;
    if (!m) { box.append(h('p', { class: 'small faint' }, 'Sai depois da equalização.')); return; }
    const fs = m.fornecedores;
    const menor = Math.min(...fs.map((f) => f.total).filter((x) => x > 0));
    const tb = h('tbody');
    m.itens.forEach((it, i) => tb.append(h('tr', null, h('td', { class: 'mono faint' }, String(i + 1)), h('td', { class: 'w' }, it.descricao), h('td', null, it.unidade), h('td', { class: 'n' }, K.num(it.quantidade, it.quantidade % 1 ? 2 : 0)),
      fs.map((f) => h('td', { class: 'n' }, it.precos[f.idx] == null ? h('span', { style: { color: 'var(--bad)' } }, 'sem preço') : K.brl(it.precos[f.idx] * it.quantidade))))));
    tb.append(h('tr', { class: 'total' }, h('td', { colspan: 4 }, 'Total (descontos e frete incluídos)'), fs.map((f) => h('td', { class: 'n', style: f.total === menor ? { color: 'var(--ok)' } : null }, K.brl(f.total)))));
    box.append(h('div', { class: 'card flush' }, h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Item (escopo de referência)'), h('th', null, 'Un.'), h('th', { class: 'n' }, 'Qtd.'), fs.map((f) => h('th', { class: 'n' }, f.nome)))), tb))));
    const avisos = [];
    for (const f of fs) { if (f.faltando) avisos.push(f.nome + ': ' + f.faltando + ' item(ns) sem preço correspondente.'); if (f.declarado && Math.abs(f.declarado - f.total) / f.declarado > 0.01) avisos.push(f.nome + ': total no mapa ' + K.brl(f.total) + ' × total da proposta ' + K.brl(f.declarado) + ' (quantidades da referência aplicadas aos preços do fornecedor).'); }
    if (m.ressalva) avisos.push('Mapa com ressalva: ' + m.ressalva);
    if (avisos.length) box.append(h('ul', { class: 'small', style: { margin: 0, paddingLeft: '18px', color: 'var(--warn)' } }, avisos.map((x) => h('li', null, x))));
    box.append(h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => baixarMapa(c) }, icon('download'), 'Baixar mapa (.xlsx)'),
      !S.aprov[c._id] ? h('button', { class: 'btn ghost', type: 'button', onclick: async () => { if (await K.confirmar('Refazer o mapa', 'Descartar este mapa e voltar à equalização?', 'Refazer')) await hist(c, 'Mapa descartado', { mapa: null, atualizado_em: agora() }); } }, 'Refazer') : ''));
  }
  async function baixarMapa(c) {
    try {
      await K.libs('pizzip');
      const m = c.mapa, o = obraDe(c.obra_id) || {}, e = S.empresa;
      const d = { empresa_razao_social: e.razao_social || '', cotacao_numero: c.numero, cotacao_nome: c.servico, data: K.br(m.gerado_em.slice(0, 10)), comprador: e.comprador || '', solicitante: c.solicitante || '', obra_nome: o.nome || '', obra_endereco: o.endereco || '' };
      for (let k = 0; k < 3; k++) {
        const f = m.fornecedores[k]; const p = 'f' + (k + 1) + '_';
        Object.assign(d, f ? { [p + 'nome']: f.nome, [p + 'contato']: f.contato, [p + 'telefone']: f.telefone, [p + 'email']: f.email, [p + 'cnpj']: f.cnpj, [p + 'desconto']: f.desconto, [p + 'frete']: f.frete, [p + 'entrega']: f.entrega, [p + 'pagamento']: f.pagamento, [p + 'observacao']: '' }
          : { [p + 'nome']: '', [p + 'contato']: '', [p + 'telefone']: '', [p + 'email']: '', [p + 'cnpj']: '', [p + 'desconto']: null, [p + 'frete']: null, [p + 'entrega']: '', [p + 'pagamento']: '', [p + 'observacao']: '' });
      }
      const a = S.aprov[c._id];
      if (a && a.decisao === 'aprovado' && a.parcelas_texto) d['f' + (m.fornecedores.findIndex((f) => f.idx === a.vencedor) + 1) + '_observacao'] = a.parcelas_texto;
      d.itens = m.itens.map((it, i) => ({ n: i + 1, descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade, f1_unit: m.fornecedores[0] ? it.precos[m.fornecedores[0].idx] : null, f2_unit: m.fornecedores[1] ? it.precos[m.fornecedores[1].idx] : null, f3_unit: m.fornecedores[2] ? it.precos[m.fornecedores[2].idx] : null }));
      const r = XlsxEngine.fillTemplate(await modelo('mapa'), d);
      await K.baixar(nomeArq('PC' + c.numero + ' Mapa de cotação - ' + c.servico + '.xlsx'), r.bytes);
    } catch (e) { K.toast('Não foi possível gerar o mapa: ' + e.message, 'bad'); }
  }

  // ------------------------------------------------------------ passo 4: aprovação
  function passoAprovacao(box, c) {
    const a = S.aprov[c._id];
    if (a) {
      const f = c.mapa && c.mapa.fornecedores.find((x) => x.idx === a.vencedor);
      box.append(h('div', { class: 'note ' + (a.decisao === 'aprovado' ? 'ok' : 'bad') }, icon(a.decisao === 'aprovado' ? 'check' : 'x'), h('div', null, h('b', null, a.decisao === 'aprovado' ? 'Aprovado' : 'Reprovado'), ' em ' + K.quando(a.em) + '. ',
        a.decisao === 'aprovado' && f ? 'Vencedor: ' + f.nome + ' – ' + K.brl(f.total) + '. ' : '', a.motivo ? 'Motivo: ' + a.motivo : '')));
      return;
    }
    if (!c.mapa) { box.append(h('p', { class: 'small faint' }, 'Depois do mapa.')); return; }
    if (!S.owner) { box.append(h('div', { class: 'note info' }, icon('info'), 'Aguardando a aprovação do responsável (dono deste app).')); return; }
    box.append(h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', id: 'aprovar', onclick: () => aprovar(c) }, icon('check'), 'Aprovar'), h('button', { class: 'btn danger', type: 'button', onclick: () => reprovar(c) }, icon('x'), 'Reprovar')));
  }
  function reprovar(c) {
    const t = h('textarea', { class: 'input', rows: 3, id: 'motivo' });
    K.modal({ title: 'Reprovar mapa', body: h('label', { class: 'field' }, h('span', null, 'Motivo'), t), actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Reprovar', kind: 'danger', onClick: async () => {
      try { await db().doc('aprovacoes/' + c._id).set({ decisao: 'reprovado', motivo: t.value.trim(), por: S.uid, em: agora() }); await hist(c, 'Mapa reprovado' + (t.value.trim() ? ': ' + t.value.trim() : ''), { atualizado_em: agora() }); }
      catch (e) { K.toast(K.dbErro(e), 'bad'); return false; } } }] });
  }
  function aprovar(c) {
    const fs = c.mapa.fornecedores; const menor = fs.reduce((a, b) => (b.total > 0 && b.total < a.total ? b : a), fs[0]);
    let venc = menor.idx;
    const ex = () => (S.ext[c._id] || {})[venc] || {};
    const radios = h('div', { class: 'stack', style: { gap: '6px' } }, fs.map((f) => h('label', { class: 'file', style: { cursor: 'pointer' } }, h('input', { type: 'radio', name: 'venc', checked: f.idx === venc, onchange: () => { venc = f.idx; prazo.value = (ex().proposta || {}).prazo_execucao || ''; pag.value = (ex().proposta || {}).condicoes_pagamento || ''; soma(); } }), h('span', { class: 'nm' }, f.nome), h('strong', null, K.brl(f.total)), f.idx === menor.idx ? K.pill('menor', 'ok') : '')));
    const prazo = h('input', { class: 'input', id: 'ap-prazo', value: (ex().proposta || {}).prazo_execucao || '' });
    const pag = h('input', { class: 'input', id: 'ap-pag', value: (ex().proposta || {}).condicoes_pagamento || '' });
    const cc = h('input', { class: 'input', id: 'ap-cc', placeholder: 'Ex.: 02.01.05.04' });
    const parcTb = h('tbody'); const msg = h('p', { class: 'small' });
    const totalV = () => (fs.find((f) => f.idx === venc) || {}).total || 0;
    const soma = () => { const s = [...parcTb.querySelectorAll('tr')].reduce((a, tr) => a + (n(tr.querySelector('[data-k=valor]').value) || 0), 0); const t = totalV(); msg.textContent = parcTb.children.length ? 'Soma das parcelas: ' + K.brl(s) + (Math.abs(s - t) > 0.01 ? ' — diferente do total ' + K.brl(t) : ' ✓ confere com o total') : 'Sem parcelas: ficam como pendentes na OC.'; msg.style.color = parcTb.children.length && Math.abs(s - t) > 0.01 ? 'var(--bad)' : 'var(--fg-2)'; };
    const addP = () => { const tr = h('tr', null, h('td', null, h('input', { class: 'input', 'data-k': 'valor', inputmode: 'decimal', placeholder: 'R$', oninput: soma, style: { width: '120px' } })), h('td', null, h('input', { class: 'input', 'data-k': 'cond', placeholder: 'Data ou condição (ex.: 05/12/2026; na entrega)' })), h('td', null, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { tr.remove(); soma(); } }, icon('x')))); parcTb.append(tr); soma(); };
    soma();
    K.modal({ title: 'Aprovar e emitir ordem de compra', wide: true, body: h('div', { class: 'stack' }, h('span', { class: 'small muted' }, 'Fornecedor vencedor'), radios,
      h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', null, 'Prazo de entrega/execução'), prazo), h('label', { class: 'field' }, h('span', null, 'Condições de pagamento'), pag), h('label', { class: 'field' }, h('span', null, 'Centro de custo dos itens'), cc)),
      h('div', { class: 'row between' }, h('span', { class: 'small muted' }, 'Parcelas combinadas (opcional)'), h('button', { class: 'btn sm', type: 'button', onclick: addP }, icon('plus'), 'Parcela')),
      h('table', { class: 't' }, parcTb), msg),
      actions: [{ label: 'Cancelar', kind: 'ghost' }, { label: 'Aprovar e emitir OC', kind: 'primary', onClick: async () => {
        const parcelas = [...parcTb.querySelectorAll('tr')].map((tr) => ({ valor: n(tr.querySelector('[data-k=valor]').value), condicao: tr.querySelector('[data-k=cond]').value.trim() })).filter((p) => p.valor);
        const t = totalV(); const s = parcelas.reduce((a, p) => a + p.valor, 0);
        if (parcelas.length && Math.abs(s - t) > 0.01) { K.toast('A soma das parcelas (' + K.brl(s) + ') precisa bater com o total (' + K.brl(t) + ').', 'bad'); return false; }
        const parcelas_texto = parcelas.map((p, i) => (i + 1) + 'ª PARCELA - ' + K.brl(p.valor) + ' - ' + p.condicao).join('\n');
        try {
          await db().doc('aprovacoes/' + c._id).set({ decisao: 'aprovado', vencedor: venc, prazo: prazo.value.trim(), pagamento: pag.value.trim(), centro_custo: cc.value.trim(), parcelas, parcelas_texto, por: S.uid, em: agora() });
          const oc = emitirOC(c, { vencedor: venc, prazo: prazo.value.trim(), pagamento: pag.value.trim(), centro_custo: cc.value.trim(), parcelas, parcelas_texto });
          await hist(c, 'Aprovado: ' + (fs.find((f) => f.idx === venc) || {}).nome + ' – OC ' + oc.numero + ' emitida', { oc, atualizado_em: agora() });
          setTimeout(() => perguntarContrato(c), 300);
        } catch (e) { K.toast(K.dbErro(e), 'bad'); return false; }
      } }] });
  }
  function emitirOC(c, a) {
    const f = c.mapa.fornecedores.find((x) => x.idx === a.vencedor);
    const doObra = S.cotacoes.filter((x) => x.obra_id === c.obra_id && x.oc);
    const numero = String(Math.max(0, ...doObra.map((x) => parseInt(x.oc.numero, 10) || 0)) + 1).padStart(3, '0');
    const itens = c.mapa.itens.map((it, i) => ({ n: i + 1, centro_custo: a.centro_custo || '', descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade, valor_unitario: it.precos[a.vencedor] }));
    const total = Math.round((itens.reduce((s, it) => s + (it.valor_unitario || 0) * it.quantidade, 0) - f.desconto + f.frete) * 100) / 100;
    return { numero, emitida_em: agora(), vencedor: a.vencedor, fornecedor: f.nome, itens, desconto: f.desconto, frete: f.frete, total, prazo: a.prazo, pagamento: a.pagamento, parcelas: a.parcelas, parcelas_texto: a.parcelas_texto };
  }
  function perguntarContrato(c) {
    K.modal({ title: 'Contrato', body: h('p', null, 'Ordem de compra emitida. ', h('b', null, 'É necessário fazer o contrato para este fornecimento?')),
      actions: [{ label: 'Não precisa', kind: 'ghost', onClick: async () => { const cur = S.cotacoes.find((x) => x._id === c._id); await hist(cur, 'Sem contrato', { contrato: { necessario: false }, atualizado_em: agora() }); } },
        { label: 'Sim, fazer contrato', kind: 'primary', onClick: async () => { const cur = S.cotacoes.find((x) => x._id === c._id); await hist(cur, 'Contrato solicitado', { contrato: { necessario: true }, atualizado_em: agora() }); } }] });
  }

  // ------------------------------------------------------------ passo 5: OC
  function passoOC(box, c) {
    if (!c.oc) { box.append(h('p', { class: 'small faint' }, 'Sai automaticamente na aprovação.')); return; }
    if (!aprovado(c)) { box.append(h('div', { class: 'note bad' }, icon('alert'), 'Há uma OC neste registro sem aprovação gravada pelo responsável. Ela não pode ser baixada.')); return; }
    const oc = c.oc; const ex = (S.ext[c._id] || {})[oc.vencedor] || {}; const fo = ex.fornecedor || {};
    const somaP = (oc.parcelas || []).reduce((s, p) => s + p.valor, 0);
    const checks = [
      ['Total da OC = total do vencedor no mapa', Math.abs(oc.total - (c.mapa.fornecedores.find((f) => f.idx === oc.vencedor) || {}).total) < 0.01],
      ['Soma das parcelas = total da OC', !(oc.parcelas || []).length || Math.abs(somaP - oc.total) < 0.01, (oc.parcelas || []).length ? '' : 'sem parcelas (pendente)'],
      ['Razão social igual ao mapa', oc.fornecedor === (c.mapa.fornecedores.find((f) => f.idx === oc.vencedor) || {}).nome],
      ['CNPJ do fornecedor válido', fo.cnpj ? cnpjValido(fo.cnpj) : null, fo.cnpj ? '' : 'pendente — ficha do fornecedor'],
    ];
    box.append(h('div', { class: 'row' }, h('span', { class: 'mono' }, 'OC ' + oc.numero), h('strong', null, oc.fornecedor), h('span', { class: 'val' }, K.brl(oc.total)), h('span', { class: 'small faint' }, 'emitida ' + K.quando(oc.emitida_em))),
      listaChecks(checks), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => baixarOC(c) }, icon('download'), 'Baixar OC (.xlsx)')));
    if (c.contrato == null) box.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'É necessário contrato?'), h('button', { class: 'btn sm', type: 'button', onclick: () => perguntarContrato(c) }, 'Responder')));
  }
  const listaChecks = (checks) => h('div', { class: 'stack', style: { gap: '4px' } }, checks.map(([t, okv, obs]) => h('div', { class: 'row small', style: { gap: '6px' } }, K.statusIcon(okv === true ? 'done' : okv === false ? 'no' : 'dash', okv === true ? 'var(--ok)' : okv === false ? 'var(--bad)' : 'var(--fg-3)'), t, obs ? h('span', { class: 'faint' }, '(' + obs + ')') : '')));
  async function baixarOC(c) {
    if (!aprovado(c)) { K.toast('OC sem aprovação registrada.', 'bad'); return; }
    try {
      await K.libs('pizzip');
      const oc = c.oc, o = obraDe(c.obra_id) || {}, e = S.empresa; const ex = (S.ext[c._id] || {})[oc.vencedor] || {}; const fo = ex.fornecedor || {};
      const P_ = '(pendente — ficha do fornecedor)';
      const end = [fo.logradouro, fo.bairro, fo.cidade && (fo.cidade + (fo.uf ? '/' + fo.uf : '')), fo.cep].filter(Boolean).join(', ');
      const d = { cliente_nome: o.cliente_nome || '', oc_numero: oc.numero, cliente_cnpj: o.cliente_cnpj || '', cliente_endereco: o.cliente_endereco || o.endereco || '', cliente_inscricao_municipal: o.cliente_inscricao_municipal || '', cliente_issqn: o.cliente_issqn || '', cliente_icms: o.cliente_icms || '',
        data: K.br(oc.emitida_em.slice(0, 10)), cliente_email_financeiro: o.cliente_email_financeiro || '', empresa_razao_social: e.razao_social || '', frete_modalidade: oc.frete > 0 ? 'FOB / frete à parte' : 'CIF (FORNECEDOR)',
        obra_endereco: o.endereco || '', obra_responsavel: o.responsavel || '', obra_responsavel_contato: o.responsavel_contato || '', prazo_entrega: oc.prazo || '(pendente)', condicoes_pagamento: oc.pagamento || '(pendente)',
        fornecedor_razao_social: oc.fornecedor, controle_interno: 'PC ' + c.numero, observacao_fiscal: e.observacao_fiscal || '', fornecedor_endereco: end || P_, fornecedor_cnpj: fo.cnpj && cnpjValido(fo.cnpj) ? fo.cnpj : P_, fornecedor_responsavel: fo.contato || P_, fornecedor_contato: [fo.telefone, fo.email].filter(Boolean).join(' · ') || P_,
        desconto: oc.desconto || 0, ipi: 0, frete: oc.frete || 0, outros: 0, icms: 0, parcelas_texto: oc.parcelas_texto || '(pendente — condições acordadas)', itens: oc.itens };
      const r = XlsxEngine.fillTemplate(await modelo('oc'), d, { sheetName: 'OC' + oc.numero });
      await K.baixar(nomeArq('OC' + oc.numero + ' - ' + oc.fornecedor + ' - ' + (o.nome || c.servico) + '.xlsx'), r.bytes);
    } catch (err) { K.toast('Não foi possível gerar a OC: ' + err.message, 'bad'); }
  }

  // ------------------------------------------------------------ passo 6: contrato
  const FICHA = [
    ['razao_social', 'Razão social (igual à OC)'], ['cnpj', 'CNPJ'], ['logradouro', 'Endereço (logradouro e nº)'], ['bairro', 'Bairro'], ['cep', 'CEP'], ['cidade', 'Cidade'], ['uf', 'UF'],
    ['representante', 'Representante legal'], ['rep_nacionalidade', 'Nacionalidade'], ['rep_estado_civil', 'Estado civil'], ['rep_profissao', 'Profissão'], ['rep_rg', 'RG'], ['rep_cpf', 'CPF'],
    ['tipo_intervencao', 'Tipo de intervenção (título do contrato)'], ['objeto', 'Objeto / escopo resumido'], ['execucao_inicio', 'Início da execução', 'date'], ['execucao_termino', 'Término previsto', 'date'], ['vigencia_termino', 'Fim da vigência', 'date'],
  ];
  function passoContrato(box, c) {
    if (!c.oc) { box.append(h('p', { class: 'small faint' }, 'Depois da OC.')); return; }
    if (!aprovado(c)) { box.append(h('p', { class: 'small faint' }, 'Exige aprovação registrada.')); return; }
    const ct = c.contrato || {};
    if (ct.necessario === false) { box.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Sem contrato para este fornecimento.'), h('button', { class: 'btn sm ghost', type: 'button', onclick: () => hist(c, 'Contrato solicitado', { contrato: { necessario: true }, atualizado_em: agora() }) }, 'Fazer contrato'))); return; }
    if (ct.necessario !== true) { box.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'É necessário contrato?'), h('button', { class: 'btn sm', type: 'button', onclick: () => perguntarContrato(c) }, 'Responder'))); return; }
    const ex = (S.ext[c._id] || {})[c.oc.vencedor] || {}; const fo = ex.fornecedor || {};
    const fi = Object.assign({ razao_social: c.oc.fornecedor, cnpj: fo.cnpj || '', logradouro: fo.logradouro || '', bairro: fo.bairro || '', cep: fo.cep || '', cidade: fo.cidade || '', uf: fo.uf || '', tipo_intervencao: c.servico, objeto: c.escopo || c.servico }, S.fichas[c._id] || {});
    const form = h('form', { class: 'form', id: 'ficha' });
    for (const [k, label, tipo] of FICHA) form.append(h('label', { class: 'field' + (k === 'objeto' ? ' full' : '') }, h('span', null, label), h('input', { class: 'input', name: k, type: tipo || 'text', value: fi[k] || '', readonly: k === 'razao_social' })));
    box.append(h('p', { class: 'small muted' }, 'Ficha do fornecedor (dados para o contrato). A OC já emitida não muda. CPF e RG ficam só neste app, visíveis à equipe.'), form);
    const ler = () => Object.fromEntries([...form.querySelectorAll('input')].map((i) => [i.name, i.value.trim()]));
    const checks = conferencia(c, ler());
    const ok = checks.every(([, v]) => v !== false);
    box.append(listaChecks(checks), h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: async () => { try { await db().doc('fichas/' + c._id).set(Object.assign(ler(), { cotacao: c._id, salvo_em: agora() })); S.fichas[c._id] = ler(); K.toast('Ficha salva.'); desenharDetalhe(); } catch (e) { K.toast(K.dbErro(e), 'bad'); } } }, 'Salvar ficha e conferir'),
      h('button', { class: 'btn primary', type: 'button', disabled: !ok, title: ok ? '' : 'Corrija os itens em vermelho', onclick: () => gerarContrato(c, ler()) }, icon('download'), 'Gerar contrato (.docx)')),
      ct.gerado_em ? h('p', { class: 'small faint' }, 'Contrato ' + ct.numero + ' gerado ' + K.quando(ct.gerado_em) + '.') : '');
  }
  function conferencia(c, fi) {
    const oc = c.oc; const somaP = (oc.parcelas || []).reduce((s, p) => s + p.valor, 0);
    const mapaNome = (c.mapa.fornecedores.find((f) => f.idx === oc.vencedor) || {}).nome;
    return [
      ['Razão social idêntica no mapa, na OC e no contrato', fi.razao_social === oc.fornecedor && oc.fornecedor === mapaNome],
      ['Valor do contrato = total da OC (' + K.brl(oc.total) + ')', true],
      ['Parcelas somam o total', (oc.parcelas || []).length ? Math.abs(somaP - oc.total) < 0.01 : false, (oc.parcelas || []).length ? '' : 'defina as parcelas na aprovação'],
      ['CNPJ válido', cnpjValido(fi.cnpj)], ['CPF do representante válido', cpfValido(fi.rep_cpf)],
      ['Representante, RG e endereço preenchidos', !!(fi.representante && fi.rep_rg && fi.logradouro && fi.cidade && fi.uf)],
      ['Prazo de execução definido', !!(fi.execucao_inicio && fi.execucao_termino && fi.execucao_termino >= fi.execucao_inicio)],
      ['Dados da empresa contratante completos', !!(S.empresa.razao_social && S.empresa.cnpj && S.empresa.representante), S.empresa.razao_social ? '' : 'preencha em Empresa'],
    ];
  }
  async function gerarContrato(c, fi) {
    if (!aprovado(c)) { K.toast('Contrato exige aprovação registrada.', 'bad'); return; }
    const checks = conferencia(c, fi); if (!checks.every(([, v]) => v !== false)) { K.toast('A conferência cruzada não passou. Corrija antes de gerar.', 'bad'); return; }
    try {
      await K.libs('pizzip', 'docx');
      await db().doc('fichas/' + c._id).set(Object.assign({}, fi, { cotacao: c._id, salvo_em: agora() })); S.fichas[c._id] = fi;
      const oc = c.oc, o = obraDe(c.obra_id) || {}, e = S.empresa;
      const ano = new Date().getFullYear();
      const seq = c.contrato && c.contrato.numero ? c.contrato.numero : (e.sigla_contrato || '') + String(S.cotacoes.filter((x) => x.contrato && x.contrato.numero && x.contrato.numero.endsWith('/' + ano)).length + 1).padStart(3, '0') + '/' + ano;
      const fmtQ = (q) => K.num(q, q % 1 ? 2 : 0);
      const d = {
        contrato_numero: seq, tipo_intervencao: fi.tipo_intervencao, obra_nome: o.nome || '', obra_endereco: o.endereco || '', oc_numero: oc.numero,
        empresa_razao_social: e.razao_social, empresa_cnpj: e.cnpj, empresa_endereco_completo: e.endereco_completo || '', empresa_representante: e.representante, empresa_representante_qualificacao: e.representante_qualificacao || '',
        fornecedor_razao_social: fi.razao_social, fornecedor_cnpj: fi.cnpj, fornecedor_logradouro: fi.logradouro, fornecedor_bairro: fi.bairro, fornecedor_cep: fi.cep, fornecedor_cidade: fi.cidade, fornecedor_uf: fi.uf,
        fornecedor_representante: fi.representante, fornecedor_rep_nacionalidade: fi.rep_nacionalidade, fornecedor_rep_estado_civil: fi.rep_estado_civil, fornecedor_rep_profissao: fi.rep_profissao, fornecedor_rep_rg: fi.rep_rg, fornecedor_rep_cpf: fi.rep_cpf,
        objeto: fi.objeto, vigencia_inicio: K.br(fi.execucao_inicio), vigencia_termino: K.br(fi.vigencia_termino || fi.execucao_termino), execucao_inicio: K.br(fi.execucao_inicio), execucao_termino: K.br(fi.execucao_termino),
        valor_total: K.brl(oc.total), valor_total_extenso: Docs.extenso(oc.total), valor_total_contrato: K.brl(oc.total),
        foro: e.foro || ((e.cidade || '') + (e.uf ? ' - ' + e.uf : '')), cidade_assinatura: e.cidade || '', data_assinatura_extenso: Docs.dataExtenso(K.today()),
        parcelas: (oc.parcelas || []).map((p, i) => ({ letra: 'abcdefghijklmnopqrstuvwxyz'[i] || String(i + 1), ordinal: Docs.ordinal(i + 1), valor: K.brl(p.valor), valor_extenso: Docs.extenso(p.valor), condicao: p.condicao ? 'a ser paga ' + (/^\d/.test(p.condicao) ? 'em ' : '') + p.condicao + '.' : '' })),
        itens: oc.itens.map((it) => ({ n: it.n, descricao: it.descricao, unidade: it.unidade, quantidade: fmtQ(it.quantidade), valor_unitario: K.brl(it.valor_unitario), valor_total: K.brl((it.valor_unitario || 0) * it.quantidade) })),
      };
      const r = Docs.fillDocx(await modelo('contrato'), d);
      if (r.report.missing.length) K.toast('Campos sem dado no contrato: ' + r.report.missing.join(', ') + ' (marcados como PENDENTE no arquivo).', 'bad');
      const ok = await K.baixar(nomeArq('Contrato ' + seq.replace('/', '-') + ' - ' + fi.razao_social + '.docx'), r.bytes);
      if (ok) await hist(c, 'Contrato ' + seq + ' gerado', { contrato: Object.assign({}, c.contrato, { necessario: true, numero: seq, gerado_em: agora() }), atualizado_em: agora() });
    } catch (err) { K.toast('Não foi possível gerar o contrato: ' + (err.properties && err.properties.errors ? err.properties.errors.map((x) => x.properties.explanation).join('; ') : err.message), 'bad'); }
  }

  // ============================================================ MODELOS
  const TIPOS = { mapa: { nome: 'Mapa de cotação', ext: 'xlsx', arq: 'mapa_cotacao.xlsx', req: ['f1_nome', 'item_descricao', 'item_quantidade', 'item_f1_unit'] },
    oc: { nome: 'Ordem de compra', ext: 'xlsx', arq: 'ordem_compra.xlsx', req: ['oc_numero', 'fornecedor_razao_social', 'item_descricao', 'item_quantidade', 'item_valor_unitario'] },
    contrato: { nome: 'Contrato', ext: 'docx', arq: 'contrato.docx', req: ['fornecedor_razao_social', 'fornecedor_cnpj', 'valor_total', '#itens'] } };
  const GUIA = {
    mapa: [['empresa_razao_social', 'Sua empresa'], ['cotacao_numero', 'Nº do pedido (PC)'], ['cotacao_nome', 'Serviço/material'], ['data', 'Data do mapa'], ['comprador', 'Comprador'], ['solicitante', 'Solicitante'], ['obra_nome / obra_endereco', 'Obra'],
      ['f1_nome … f3_nome', 'Fornecedor 1 a 3'], ['f1_contato, f1_telefone, f1_email, f1_cnpj', 'Dados do fornecedor'], ['f1_desconto, f1_frete', 'Valores (número)'], ['f1_entrega, f1_pagamento, f1_observacao', 'Condições'],
      ['item_n, item_descricao, item_unidade, item_quantidade', 'Linha de item (a linha é repetida por item)'], ['item_f1_unit … item_f3_unit', 'Preço unitário de cada fornecedor']],
    oc: [['oc_numero, data', 'Número e data da OC'], ['cliente_nome, cliente_cnpj, cliente_endereco, cliente_email_financeiro', 'Contratante (cliente/obra)'], ['cliente_inscricao_municipal, cliente_issqn, cliente_icms', 'Fiscal'], ['empresa_razao_social', 'Construtora'],
      ['obra_endereco, obra_responsavel, obra_responsavel_contato', 'Entrega'], ['prazo_entrega, condicoes_pagamento, frete_modalidade', 'Condições'], ['fornecedor_razao_social, fornecedor_cnpj, fornecedor_endereco, fornecedor_responsavel, fornecedor_contato', 'Fornecedor'],
      ['item_n, item_centro_custo, item_descricao, item_quantidade, item_unidade, item_valor_unitario', 'Linha de item'], ['desconto, ipi, frete, outros, icms', 'Valores do rodapé'], ['parcelas_texto', 'Parcelas, uma por linha'], ['controle_interno', 'Nº do pedido'], ['observacao_fiscal', 'Observação fiscal (cadastro da empresa)']],
    contrato: [['contrato_numero, tipo_intervencao, objeto', 'Identificação'], ['empresa_razao_social, empresa_cnpj, empresa_endereco_completo, empresa_representante, empresa_representante_qualificacao', 'Contratante'],
      ['fornecedor_razao_social, fornecedor_cnpj, fornecedor_logradouro, fornecedor_bairro, fornecedor_cep, fornecedor_cidade, fornecedor_uf', 'Contratada'], ['fornecedor_representante, fornecedor_rep_nacionalidade, fornecedor_rep_estado_civil, fornecedor_rep_profissao, fornecedor_rep_rg, fornecedor_rep_cpf', 'Representante da contratada'],
      ['obra_nome, obra_endereco, oc_numero', 'Obra'], ['valor_total, valor_total_extenso, valor_total_contrato', 'Valores'], ['vigencia_inicio, vigencia_termino, execucao_inicio, execucao_termino', 'Prazos'],
      ['{{#parcelas}} {{letra}} {{ordinal}} {{valor}} {{valor_extenso}} {{condicao}} {{/parcelas}}', 'Laço de parcelas (um parágrafo por parcela)'], ['{{#itens}} {{n}} {{descricao}} {{unidade}} {{quantidade}} {{valor_unitario}} {{valor_total}} {{/itens}}', 'Laço de itens (numa linha de tabela)'], ['foro, cidade_assinatura, data_assinatura_extenso', 'Assinatura']],
  };
  async function modelo(tipo) {
    const m = S.modelos[tipo];
    if (m && m.partes) {
      const partes = [];
      for (let i = 0; i < m.partes; i++) { const d = await db().doc('modelos/' + tipo + '/partes/' + i).get(); if (!d.exists) throw new Error('Modelo da empresa incompleto. Envie de novo ou volte ao padrão.'); partes.push(d.data().b64); }
      return K.unb64(partes.join(''));
    }
    return K.unb64(window.MODELOS_PADRAO[TIPOS[tipo].arq]);
  }
  function vModelos(c) {
    const page = h('div', { class: 'page', style: { maxWidth: '960px' } }); c.append(page);
    page.append(h('h1', null, 'Modelos da empresa'),
      h('p', { class: 'muted', style: { maxWidth: '75ch' } }, 'O app preenche os modelos da sua empresa com tags no formato {{nome_da_tag}}. O modelo base é neutro, sem logotipo: baixe, coloque o logotipo da sua empresa, ajuste cláusulas e layout como quiser, mantenha as tags e envie de volta. Sem modelo próprio, o app usa o modelo base.'));
    for (const [tipo, t] of Object.entries(TIPOS)) {
      const m = S.modelos[tipo];
      const card = h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('div', null, h('h2', null, t.nome), h('p', { class: 'small muted' }, m && m.partes ? 'Modelo da empresa: ' + m.nome + ' · enviado ' + K.quando(m.enviado_em) : 'Usando o modelo base')), m && m.partes ? K.pill('Próprio', 'ok') : K.pill('Base', 'plain')),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: async () => K.baixar('Modelo base - ' + t.nome + '.' + t.ext, K.unb64(window.MODELOS_PADRAO[t.arq])) }, icon('download'), 'Baixar modelo base'),
          m && m.partes ? h('button', { class: 'btn', type: 'button', onclick: async () => { try { K.baixar('Modelo em uso - ' + t.nome + '.' + t.ext, await modelo(tipo)); } catch (e) { K.toast(e.message, 'bad'); } } }, icon('download'), 'Baixar o que está em uso') : '',
          (S.editor || S.owner) ? h('label', { class: 'btn primary', for: 'mod-' + tipo }, icon('upload'), 'Enviar modelo da empresa', h('input', { type: 'file', id: 'mod-' + tipo, accept: '.' + t.ext, hidden: true, onchange: (e) => { if (e.target.files[0]) enviarModelo(tipo, e.target.files[0]); e.target.value = ''; } })) : '',
          (S.editor || S.owner) && m && m.partes ? h('button', { class: 'btn ghost', type: 'button', onclick: () => voltarPadrao(tipo) }, 'Voltar ao base') : ''),
        h('details', null, h('summary', { class: 'small', style: { cursor: 'pointer' } }, 'Tags deste modelo'), h('table', { class: 't', style: { marginTop: '8px' } }, h('tbody', null, GUIA[tipo].map(([a, b]) => h('tr', null, h('td', { class: 'mono' }, a), h('td', { class: 'muted' }, b)))))));
      page.append(card);
    }
  }
  async function enviarModelo(tipo, file) {
    const t = TIPOS[tipo];
    if (!file.name.toLowerCase().endsWith('.' + t.ext)) { K.toast('Envie um arquivo .' + t.ext + '.', 'bad'); return; }
    try {
      await K.libs('pizzip');
      const buf = new Uint8Array(await K.lerBuffer(file));
      let tags;
      if (t.ext === 'xlsx') tags = [...new Set(XlsxEngine.listTags(buf).flatMap((s) => s.tags))];
      else tags = Docs.listDocxTags(buf);
      const faltam = t.req.filter((r) => !tags.includes(r));
      if (faltam.length) { K.modal({ title: 'Modelo sem tags obrigatórias', body: h('div', { class: 'stack' }, h('p', null, 'O arquivo não tem estas tags, sem as quais o documento sai incompleto:'), h('p', { class: 'mono' }, faltam.map((x) => '{{' + x + '}}').join('  ')), h('p', { class: 'small muted' }, 'Tags encontradas: ' + (tags.join(', ') || 'nenhuma'))) }); return; }
      const b64 = K.b64(buf); const CH = 180000; const partes = Math.ceil(b64.length / CH);
      for (let i = 0; i < partes; i++) await db().doc('modelos/' + tipo + '/partes/' + i).set({ b64: b64.slice(i * CH, (i + 1) * CH) });
      await db().doc('modelos/' + tipo).set({ nome: file.name, tags, partes, tamanho: buf.length, enviado_em: agora(), enviado_por: S.uid });
      K.toast('Modelo de ' + t.nome.toLowerCase() + ' atualizado (' + tags.length + ' tags).');
    } catch (e) { K.toast(e.code ? K.dbErro(e) : 'Arquivo inválido: ' + e.message, 'bad'); }
  }
  async function voltarPadrao(tipo) { try { await db().doc('modelos/' + tipo).delete(); K.toast('Voltou ao modelo base.'); } catch (e) { K.toast(K.dbErro(e), 'bad'); } }

  // ============================================================ EMPRESA e OBRAS
  const CAMPOS_EMP = [['razao_social', 'Razão social *'], ['cnpj', 'CNPJ *'], ['endereco_completo', 'Sede (como entra no contrato: "na Rua X, nº, bairro, CEP, cidade/UF")', 'full'], ['cidade', 'Cidade (assinatura)'], ['uf', 'UF'], ['foro', 'Foro (ex.: Belo Horizonte - MG)'],
    ['representante', 'Representante legal *'], ['representante_qualificacao', 'Qualificação do representante (nacionalidade, estado civil, profissão, RG, CPF)', 'full'], ['sigla_contrato', 'Prefixo do nº do contrato (ex.: CT)'], ['comprador', 'Comprador padrão'], ['solicitante', 'Solicitante padrão'],
    ['observacao_fiscal', 'Observação fiscal impressa na OC (ex.: regime de ICMS do seu estado)', 'full']];
  function vEmpresa(c) {
    const e = S.empresa; const form = h('form', { class: 'form' });
    for (const [k, l, full] of CAMPOS_EMP) form.append(h('label', { class: 'field' + (full ? ' full' : '') }, h('span', null, l), h('input', { class: 'input', name: k, value: e[k] || '', disabled: !(S.editor || S.owner) })));
    const cor = K.seletorCor('emp-cor', e.cor); cor.name = 'cor'; cor.disabled = !(S.editor || S.owner); cor.addEventListener('change', () => K.aplicarCor(cor.value));
    form.append(h('label', { class: 'field' }, h('span', null, 'Cor do app'), cor));
    form.append(h('div', { class: 'row end full' }, (S.editor || S.owner) ? h('button', { class: 'btn primary', type: 'submit' }, 'Salvar') : h('span', { class: 'small faint' }, 'Só editores alteram.')));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = Object.fromEntries([...form.querySelectorAll('input, select')].map((i) => [i.name, i.value.trim()]));
      if (d.cnpj && !cnpjValido(d.cnpj)) { K.toast('CNPJ inválido (dígito verificador).', 'bad'); return; }
      try { await db().doc('config/empresa').set(d); K.toast('Dados da empresa salvos.'); } catch (err) { K.toast(K.dbErro(err), 'bad'); }
    });
    c.append(h('div', { class: 'page', style: { maxWidth: '860px' } }, h('h1', null, 'Empresa'), h('p', { class: 'muted' }, 'Entram no mapa, na OC e no contrato como contratante/compradora. A qualificação do representante (RG, CPF) fica só aqui, visível à equipe; não vai para nenhum modelo nem para o repositório.'), h('div', { class: 'card' }, form)));
  }
  const CAMPOS_OBRA = [['nome', 'Nome da obra *'], ['codigo', 'Código (ex.: Obra 44)'], ['endereco', 'Endereço da obra (entrega)', 'full'], ['cliente_nome', 'Cliente / condomínio (contratante da OC)'], ['cliente_cnpj', 'CNPJ/CPF do cliente'],
    ['cliente_endereco', 'Endereço do cliente', 'full'], ['cliente_email_financeiro', 'E-mail do financeiro'], ['cliente_inscricao_municipal', 'Inscrição municipal'], ['cliente_issqn', 'ISSQN (retido/não retido)'], ['cliente_icms', 'ICMS (isento/tributado)'],
    ['responsavel', 'Responsável pelo recebimento'], ['responsavel_contato', 'Contato do responsável']];
  const CORES = ['#5e6ad2', '#3b82c4', '#2f9e62', '#d14343', '#8a5cd1', '#d9822b', '#12939a'];
  function editarObra(o) {
    const form = h('div', { class: 'form' });
    for (const [k, l, full] of CAMPOS_OBRA) form.append(h('label', { class: 'field' + (full ? ' full' : '') }, h('span', null, l), h('input', { class: 'input', name: k, value: (o && o[k]) || '' })));
    K.modal({ title: o ? 'Editar obra' : 'Nova obra', wide: true, body: form, actions: [o ? { label: 'Apagar', kind: 'ghost danger', onClick: async () => { if (S.cotacoes.some((x) => x.obra_id === o._id)) { K.toast('A obra tem cotações; mova ou apague antes.', 'bad'); return false; } await db().doc('obras/' + o._id).delete(); } } : null, { label: 'Cancelar', kind: 'ghost' }, { label: 'Salvar', kind: 'primary', onClick: async () => {
      const d = Object.fromEntries([...form.querySelectorAll('input')].map((i) => [i.name, i.value.trim()]));
      if (!d.nome) { K.toast('Informe o nome da obra.', 'bad'); return false; }
      d.cor = (o && o.cor) || CORES[S.obras.length % CORES.length];
      try { if (o) await db().doc('obras/' + o._id).set(d); else await db().collection('obras').add(d); } catch (e) { K.toast(K.dbErro(e), 'bad'); return false; }
    } }].filter(Boolean) });
  }

  // ============================================================ início
  shell(); renderNow();
  await K.initCaps(['db', 'user', 'sample', 'downloads']);
  const u = K.cap.user;
  if (u) { try { S.uid = await u.id(); S.owner = await u.isOwner(); S.editor = await u.canEdit(); } catch (e) { /* */ } }
  if (!K.cap.db) { render(); return; }
  const d = K.cap.db;
  const v0 = (location.hash || '').slice(1); if (['quadro', 'modelos', 'empresa'].includes(v0)) S.view = v0;
  d.doc('config/empresa').onSnapshot((s) => { S.empresa = s.exists ? s.data() : {}; K.aplicarCor(S.empresa.cor); renderDados(); }, () => {});
  d.collection('obras').onSnapshot((q) => { S.obras = q.docs.map((x) => Object.assign({ _id: x.id }, x.data())).sort((a, b) => String(a.codigo || a.nome).localeCompare(String(b.codigo || b.nome), 'pt-BR', { numeric: true })); renderDados(); }, () => {});
  d.collection('cotacoes').onSnapshot((q) => { S.cotacoes = q.docs.map((x) => Object.assign({ _id: x.id }, x.data())); renderDados(); }, () => {});
  d.collection('aprovacoes').onSnapshot((q) => { S.aprov = Object.fromEntries(q.docs.map((x) => [x.id, x.data()])); renderDados(); }, () => {});
  d.collection('modelos').onSnapshot((q) => { S.modelos = Object.fromEntries(q.docs.map((x) => [x.id, x.data()])); if (S.view === 'modelos') renderDados(); }, () => {});
  render();
})();
