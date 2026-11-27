/* Diário de obra: registro do dia, fotos e mostruário para o cliente.
   Parte visível ao cliente (o que foi feito, quem esteve na obra, clima, fotos marcadas como visíveis):
     diario/<data> · miniaturas/<data> · fotos/<id>
   Parte interna (ocorrências, observações, fotos internas), que o banco recusa ao cliente:
     interno/rdo-<data> · interno/fotos/miniaturas/<data> · interno/fotos/itens/<id>
   Fotos ficam comprimidas no banco (não como arquivo anexo) porque arquivos anexos podem não ser
   servidos a quem é de fora da organização — e o cliente é de fora. */
(function () {
  'use strict';
  const { h, icon } = K;
  let C;
  const CLIMA = ['Bom', 'Nublado', 'Chuva fraca', 'Chuva forte', 'Impraticável'];
  const MAX_DIA = 12;
  const db = () => K.cap.db;
  const DIAS_SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const diaSemana = (iso) => DIAS_SEM[new Date(iso + 'T12:00:00Z').getUTCDay()];
  const imgOk = (u) => typeof u === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u);
  const cache = { mini: {}, miniInt: {}, full: {} };
  const caminhos = (interna) => (interna
    ? { mini: (d) => 'interno/fotos/miniaturas/' + d, foto: (id) => 'interno/fotos/itens/' + id, cacheMini: cache.miniInt }
    : { mini: (d) => 'miniaturas/' + d, foto: (id) => 'fotos/' + id, cacheMini: cache.mini });

  // ------------------------------------------------------------- imagem
  async function comprimir(file, maxLado, alvo, q0) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { throw new Error('Não consegui abrir ' + file.name + '. Use foto em JPG ou PNG.'); }
    const esc = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    let w = Math.max(1, Math.round(bmp.width * esc)), hh = Math.max(1, Math.round(bmp.height * esc)), q = q0, url = '';
    const cv = document.createElement('canvas');
    for (let i = 0; i < 10; i++) {
      cv.width = w; cv.height = hh; const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh); ctx.drawImage(bmp, 0, 0, w, hh);
      url = cv.toDataURL('image/jpeg', q);
      if (url.length <= alvo) break;
      if (q > 0.52) q -= 0.08; else { w = Math.round(w * 0.85); hh = Math.round(hh * 0.85); }
    }
    if (bmp.close) bmp.close();
    if (url.length > alvo) throw new Error('A foto ' + file.name + ' ficou grande demais mesmo comprimida.');
    return { url, w, h: hh };
  }

  // ------------------------------------------------------------- leitura
  async function miniaturas(data, interna) {
    const c = caminhos(interna);
    if (c.cacheMini[data]) return c.cacheMini[data];
    try { const s = await db().doc(c.mini(data)).get(); c.cacheMini[data] = s.exists ? (s.data().itens || {}) : {}; } catch (e) { c.cacheMini[data] = {}; }
    return c.cacheMini[data];
  }
  const ordenadas = (itens) => Object.entries(itens || {}).map(([id, v]) => Object.assign({ id }, v)).sort((a, b) => String(a.o || '').localeCompare(String(b.o || '')));
  async function fotoCompleta(id, interna) {
    const k = (interna ? 'i:' : 'p:') + id;
    if (cache.full[k]) return cache.full[k];
    const s = await db().doc(caminhos(interna).foto(id)).get();
    if (!s.exists) return null;
    const keys = Object.keys(cache.full); if (keys.length > 24) delete cache.full[keys[0]];
    cache.full[k] = s.data();
    return cache.full[k];
  }
  function invalidar(data) { delete cache.mini[data]; delete cache.miniInt[data]; }

  // ------------------------------------------------------------- escrita
  async function garantirDiario(data) {
    const ref = db().doc('diario/' + data);
    if (C.S.diario[data] || (await ref.get()).exists) return;
    await ref.set({ data, atividades: '', efetivo: [], clima: null, tem_fotos: false, autor: C.S.uid, salvo_em: new Date().toISOString() });
  }
  // O diário do cliente lista o dia se houver texto, presença ou foto visível.
  async function marcarFotos(data) {
    invalidar(data);
    const n = Object.keys(await miniaturas(data, false)).length;
    const ref = db().doc('diario/' + data);
    if ((await ref.get()).exists) await ref.update({ tem_fotos: n > 0 });
  }
  async function adicionarFotos(data, files, interna, legendaPadrao, onProg) {
    const c = caminhos(interna);
    const atuais = Object.keys(await miniaturas(data, interna)).length;
    const livres = MAX_DIA - atuais;
    if (livres <= 0) throw new Error('Limite de ' + MAX_DIA + ' fotos ' + (interna ? 'internas' : 'visíveis') + ' por dia atingido.');
    if (!interna) await garantirDiario(data);
    let n = 0;
    for (const f of files.slice(0, livres)) {
      onProg && onProg('Comprimindo ' + f.name + '…');
      const full = await comprimir(f, 1600, 190000, 0.8);
      const mini = await comprimir(f, 320, 16000, 0.7);
      const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const agora = new Date().toISOString();
      await db().doc(c.foto(id)).set({ data, img: full.url, w: full.w, h: full.h, legenda: legendaPadrao || '', autor: C.S.uid, criado_em: agora, nome: f.name.slice(0, 120) });
      const item = { t: mini.url, l: legendaPadrao || '', o: agora };
      const ref = db().doc(c.mini(data));
      const s = await ref.get();
      if (s.exists) await ref.update({ itens: { [id]: item } }); else await ref.set({ data, itens: { [id]: item } });
      n++;
    }
    invalidar(data);
    if (!interna) await marcarFotos(data);
    return { n, ignoradas: Math.max(0, files.length - livres) };
  }
  async function removerDoIndice(data, id, interna) {
    const ref = db().doc(caminhos(interna).mini(data));
    const s = await ref.get(); if (!s.exists) return null;
    const itens = Object.assign({}, s.data().itens || {}); const item = itens[id]; delete itens[id];
    await ref.set({ data, itens });
    return item;
  }
  async function apagarFoto(data, id, interna) {
    await removerDoIndice(data, id, interna);
    await db().doc(caminhos(interna).foto(id)).delete();
    invalidar(data);
    if (!interna) await marcarFotos(data);
  }
  async function moverFoto(data, id, deInterna) {
    const origem = caminhos(deInterna), destino = caminhos(!deInterna);
    const atuais = Object.keys(await miniaturas(data, !deInterna)).length;
    if (atuais >= MAX_DIA) throw new Error('O destino já tem ' + MAX_DIA + ' fotos neste dia.');
    const full = (await db().doc(origem.foto(id)).get());
    if (!full.exists) throw new Error('Foto não encontrada.');
    if (deInterna) await garantirDiario(data);
    await db().doc(destino.foto(id)).set(full.data());
    const item = await removerDoIndice(data, id, deInterna);
    const ref = db().doc(destino.mini(data)); const s = await ref.get();
    if (s.exists) await ref.update({ itens: { [id]: item } }); else await ref.set({ data, itens: { [id]: item } });
    await db().doc(origem.foto(id)).delete();
    await marcarFotos(data);
  }
  async function legendar(data, id, interna, texto) {
    const ref = db().doc(caminhos(interna).mini(data));
    await ref.update({ itens: { [id]: { l: texto } } });
    await db().doc(caminhos(interna).foto(id)).update({ legenda: texto });
    invalidar(data);
  }

  // ------------------------------------------------------------- visualização
  function lightbox(lista, i, interna) {
    let k = i;
    const img = h('img', { alt: '', style: { maxWidth: '100%', maxHeight: '70vh', display: 'block', margin: '0 auto', borderRadius: '6px' } });
    const leg = h('p', { class: 'muted', style: { textAlign: 'center' } });
    const cont = h('p', { class: 'small faint', style: { textAlign: 'center' } });
    const mostrar = async () => {
      const it = lista[k]; leg.textContent = it.l || ''; cont.textContent = (k + 1) + ' de ' + lista.length; img.removeAttribute('src');
      if (imgOk(it.t)) img.src = it.t;
      try { const f = await fotoCompleta(it.id, interna); if (f && imgOk(f.img) && lista[k] === it) img.src = f.img; } catch (e) { /* mantém a miniatura */ }
    };
    const close = K.modal({ title: 'Foto', wide: true, body: h('div', { class: 'stack' }, img, leg, h('div', { class: 'row between' },
      h('button', { class: 'btn', type: 'button', onclick: () => { k = (k - 1 + lista.length) % lista.length; mostrar(); } }, icon('back'), 'Anterior'), cont,
      h('button', { class: 'btn', type: 'button', onclick: () => { k = (k + 1) % lista.length; mostrar(); } }, 'Próxima'))) });
    mostrar();
    return close;
  }
  function grade(lista, interna, extra) {
    const g = h('div', { class: 'fotos' });
    lista.forEach((it, i) => {
      const fig = h('figure', { class: 'foto' },
        h('button', { type: 'button', class: 'foto-btn', 'aria-label': 'Ampliar foto' + (it.l ? ': ' + it.l : ''), onclick: () => lightbox(lista, i, interna) }, imgOk(it.t) ? h('img', { src: it.t, alt: it.l || 'Foto da obra', loading: 'lazy' }) : h('span', { class: 'faint small' }, 'sem miniatura')),
        it.l && !extra ? h('figcaption', null, it.l) : '', extra ? extra(it) : '');
      g.append(fig);
    });
    return g;
  }
  const efetivoTotal = (ef) => (ef || []).reduce((s, r) => s + (Number(r.qtd) || 0), 0);
  function cartaoDia(d, opts) {
    opts = opts || {};
    const card = h('article', { class: 'card stack', id: 'dia-' + d.data });
    const fotosBox = h('div', null, h('p', { class: 'small faint' }, 'Carregando fotos…'));
    const pessoas = efetivoTotal(d.efetivo);
    card.append(h('div', { class: 'row between' }, h('div', null, h('h2', null, K.br(d.data)), h('span', { class: 'small faint' }, diaSemana(d.data))),
      h('div', { class: 'row' }, d.clima ? h('span', { class: 'tag' }, 'Manhã: ' + (d.clima.manha || '—')) : '', d.clima ? h('span', { class: 'tag' }, 'Tarde: ' + (d.clima.tarde || '—')) : '', pessoas ? h('span', { class: 'tag' }, pessoas + (pessoas === 1 ? ' pessoa' : ' pessoas')) : '')));
    if (d.atividades && d.atividades.trim()) card.append(h('div', { class: 'stack', style: { gap: '4px' } }, h('h3', null, 'O que foi feito'), h('p', { style: { whiteSpace: 'pre-wrap' } }, d.atividades)));
    if ((d.efetivo || []).length) card.append(h('div', { class: 'stack', style: { gap: '4px' } }, h('h3', null, 'Quem esteve na obra'),
      h('ul', { class: 'presenca' }, d.efetivo.map((r) => h('li', null, h('strong', null, r.empresa || 'Equipe'), ' · ' + [r.funcao, r.qtd ? r.qtd + (Number(r.qtd) === 1 ? ' pessoa' : ' pessoas') : ''].filter(Boolean).join(' · '), r.nomes ? h('span', { class: 'faint' }, ' — ' + r.nomes) : '')))));
    card.append(fotosBox);
    miniaturas(d.data, false).then((itens) => {
      const lista = ordenadas(itens);
      fotosBox.replaceChildren(lista.length ? h('div', { class: 'stack', style: { gap: '6px' } }, h('h3', null, 'Fotos'), grade(lista, false)) : '');
    });
    return card;
  }

  // ------------------------------------------------------------- cliente
  let paginaCli = 10;
  function renderCliente(c, ctx) {
    C = ctx; const S = C.S;
    const page = h('div', { class: 'page', style: { maxWidth: '920px' } }); c.append(page);
    const dias = Object.values(S.diario).filter((d) => d && d.data && ((d.atividades || '').trim() || (d.efetivo || []).length || d.tem_fotos)).sort((a, b) => (a.data < b.data ? 1 : -1));
    page.append(h('div', { class: 'stack', style: { gap: '4px' } }, S.cfg && S.cfg.empresa ? h('div', { class: 'eyebrow' }, S.cfg.empresa + ' · Diário da obra') : '', h('h1', null, 'Diário da obra'),
      h('p', { class: 'muted' }, 'O que foi feito em cada dia, quem esteve na obra e as fotos registradas pela equipe.')));
    if (!dias.length) { page.append(h('div', { class: 'empty' }, icon('diario'), h('h3', null, 'Ainda sem registros'), h('p', null, 'Os registros diários aparecem aqui assim que a equipe publicar o primeiro dia.'))); return; }
    for (const d of dias.slice(0, paginaCli)) page.append(cartaoDia(d));
    if (dias.length > paginaCli) page.append(h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn', type: 'button', onclick: () => { paginaCli += 10; C.render(); } }, 'Ver dias anteriores')));
  }

  // ------------------------------------------------------------- equipe
  let aba = 'registro';
  function renderEquipe(c, ctx) {
    C = ctx; const S = C.S;
    const page = h('div', { class: 'page' }); c.append(page);
    page.append(h('div', { class: 'row between' }, h('h1', null, 'Diário de obra'), h('div', { class: 'row' },
      h('input', { class: 'input', type: 'date', id: 'rdo-data', value: S.rdoData, style: { width: '160px' }, onchange: (e) => { S.rdoData = e.target.value || K.today(); C.render(); } }),
      h('button', { class: 'btn', type: 'button', id: 'rdo-pdf', onclick: () => exportarPdf(S.rdoData) }, icon('download'), 'PDF do dia'))),
    h('div', { class: 'seg', role: 'tablist', 'aria-label': 'Partes do diário' }, [['registro', 'Registro do dia'], ['fotos', 'Fotos'], ['cliente', 'Como o cliente vê']].map(([k, t]) =>
      h('button', { type: 'button', role: 'tab', 'aria-pressed': aba === k ? 'true' : 'false', 'aria-selected': aba === k ? 'true' : 'false', id: 'aba-' + k, onclick: () => { aba = k; C.render(); } }, t))));
    if (aba === 'registro') abaRegistro(page);
    else if (aba === 'fotos') abaFotos(page);
    else { page.append(h('p', { class: 'small faint' }, 'Exatamente o que o cliente vê deste dia. Ocorrências, observações e fotos internas não aparecem.')); const d = S.diario[S.rdoData]; page.append(d ? cartaoDia(d) : h('div', { class: 'empty' }, h('p', null, 'Nada publicado para o cliente em ' + K.br(S.rdoData) + '.'))); }
  }
  function abaRegistro(page) {
    const S = C.S;
    const pub = S.diario[S.rdoData] || {};
    const int = S.interno['rdo-' + S.rdoData] || {};
    const anterior = Object.keys(S.diario).filter((k) => k < S.rdoData).sort().pop();
    const efetivo = ((pub.efetivo && pub.efetivo.length ? pub.efetivo : null) || int.efetivo || (anterior && S.diario[anterior].efetivo) || [{}]).map((r) => Object.assign({}, r));
    const sug = [];
    if (C.S.m) for (const m of S.medicoes.filter((x) => x.data === S.rdoData)) for (const [sid, v] of Object.entries(m.valores || {})) { const s = C.S.m.servicos.find((x) => x.id === sid); if (s) sug.push(s.ambiente + ' – ' + s.descricao + ': ' + v + '%'); }
    const clima = pub.clima || int.clima || {};
    const f = h('form', { class: 'stack lg', id: 'rdo-form' });
    const efTb = h('tbody');
    const linhaEf = (r) => { const tr = h('tr', null, h('td', null, h('input', { class: 'input', 'data-k': 'empresa', value: r.empresa || '', placeholder: 'Empresa' })), h('td', null, h('input', { class: 'input', 'data-k': 'funcao', value: r.funcao || '', placeholder: 'Função' })), h('td', null, h('input', { class: 'input', 'data-k': 'qtd', type: 'number', min: 0, value: r.qtd ?? '', style: { width: '80px' } })), h('td', null, h('input', { class: 'input', 'data-k': 'nomes', value: r.nomes || '', placeholder: 'Nomes (opcional)' })), h('td', null, h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'Remover linha', onclick: () => tr.remove() }, icon('x')))); efTb.append(tr); };
    efetivo.forEach(linhaEf);
    f.append(
      h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', null, 'Visível ao cliente'), K.pill('aparece no diário do cliente', 'accent')),
        h('div', { class: 'form' }, h('label', { class: 'field' }, h('span', null, 'Clima — manhã'), C.sel('rdo-manha', CLIMA.map((x) => [x, x]), clima.manha || 'Bom', () => {})), h('label', { class: 'field' }, h('span', null, 'Clima — tarde'), C.sel('rdo-tarde', CLIMA.map((x) => [x, x]), clima.tarde || 'Bom', () => {}))),
        h('label', { class: 'field' }, h('span', null, 'O que foi feito no dia'), h('textarea', { class: 'input', id: 'rdo-ativ', rows: 5 }, pub.atividades || int.atividades || sug.join('\n'))),
        h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'row between' }, h('h3', null, 'Quem esteve na obra'), h('button', { class: 'btn sm', type: 'button', onclick: () => linhaEf({}) }, icon('plus'), 'Linha')),
          h('div', { class: 'tw' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Empresa', 'Função', 'Qtd.', 'Nomes', ''].map((t) => h('th', null, t)))), efTb)),
          h('p', { class: 'small faint' }, 'Nomes são opcionais e ficam visíveis ao cliente. Se não houver necessidade, informe só empresa, função e quantidade.'))),
      h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', null, 'Interno'), K.pill('só construtora e equipe', 'plain')),
        h('label', { class: 'field' }, h('span', null, 'Condição de trabalho'), C.sel('rdo-cond', [['Praticável', 'Praticável'], ['Parcialmente praticável', 'Parcialmente praticável'], ['Impraticável', 'Impraticável']], int.condicao || 'Praticável', () => {})),
        h('label', { class: 'field' }, h('span', null, 'Ocorrências (atrasos, acidentes, falta de material, interferências)'), h('textarea', { class: 'input', id: 'rdo-ocor', rows: 3 }, int.ocorrencias || '')),
        h('label', { class: 'field' }, h('span', null, 'Visitas e observações'), h('textarea', { class: 'input', id: 'rdo-obs', rows: 3 }, int.observacoes || ''))),
      h('div', { class: 'row end' }, pub.salvo_em ? h('span', { class: 'small faint' }, 'Salvo ' + K.quando(pub.salvo_em) + ' por ' + C.nomeDe(pub.autor)) : '', h('button', { class: 'btn primary', type: 'submit' }, icon('check'), 'Salvar diário de ' + K.br(S.rdoData))));
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const ef = [...efTb.querySelectorAll('tr')].map((tr) => Object.fromEntries([...tr.querySelectorAll('input')].map((i) => [i.dataset.k, i.dataset.k === 'qtd' ? (i.value === '' ? null : Number(i.value)) : i.value.trim().slice(0, 300)]))).filter((r) => r.empresa || r.funcao || r.qtd);
      const agora = new Date().toISOString();
      const temFotos = Object.keys(await miniaturas(S.rdoData, false)).length > 0;
      try {
        await db().doc('diario/' + S.rdoData).set({ data: S.rdoData, clima: { manha: f.querySelector('#rdo-manha').value, tarde: f.querySelector('#rdo-tarde').value }, atividades: f.querySelector('#rdo-ativ').value.slice(0, 20000), efetivo: ef, tem_fotos: temFotos, autor: S.uid, salvo_em: agora });
        await db().doc('interno/rdo-' + S.rdoData).set({ data: S.rdoData, condicao: f.querySelector('#rdo-cond').value, ocorrencias: f.querySelector('#rdo-ocor').value.slice(0, 20000), observacoes: f.querySelector('#rdo-obs').value.slice(0, 20000), autor: S.uid, salvo_em: agora });
        K.toast('Diário de ' + K.br(S.rdoData) + ' salvo.');
      } catch (e) { K.toast(K.dbErro(e), 'bad'); }
    });
    page.append(f);
    const dias = Object.keys(S.diario).sort().reverse().slice(0, 30);
    if (dias.length) page.append(h('div', { class: 'card flush' }, h('div', { class: 'card-h' }, h('h2', null, 'Dias registrados')), h('div', { class: 'tw' }, h('table', { class: 't' }, h('tbody', null, dias.map((k) => { const d = S.diario[k]; return h('tr', { style: { cursor: 'pointer' }, onclick: () => { S.rdoData = d.data; C.render(); } }, h('td', null, K.br(d.data)), h('td', null, d.clima ? (d.clima.manha + ' / ' + d.clima.tarde) : '—'), h('td', { class: 'n' }, efetivoTotal(d.efetivo) + ' pessoas'), h('td', { class: 'small muted' }, (d.atividades || '').slice(0, 80))); }))))));
  }
  function abaFotos(page) {
    const S = C.S; const data = S.rdoData;
    let visivel = true;
    const msg = h('p', { class: 'small muted', id: 'fotos-msg' });
    const legenda = h('input', { class: 'input', id: 'foto-leg', placeholder: 'Legenda para as fotos enviadas (opcional)' });
    const chk = h('input', { type: 'checkbox', id: 'foto-vis', checked: true, onchange: (e) => { visivel = e.target.checked; } });
    const zona = K.dropzone({ id: 'foto-in', label: 'Tirar ou escolher fotos', hint: 'JPG ou PNG · até ' + MAX_DIA + ' por dia · comprimidas automaticamente', accept: 'image/*', multiple: true, onFiles: async (files) => {
      msg.textContent = 'Enviando…';
      try { const r = await adicionarFotos(data, files, !visivel, legenda.value.trim().slice(0, 200), (t) => { msg.textContent = t; }); K.toast(r.n + ' foto(s) salvas em ' + K.br(data) + (r.ignoradas ? '; ' + r.ignoradas + ' acima do limite foram ignoradas' : '') + '.'); }
      catch (e) { K.toast(e.code ? K.dbErro(e) : e.message, 'bad'); }
      msg.textContent = ''; C.render();
    } });
    page.append(h('section', { class: 'card stack' }, h('h2', null, 'Anexar fotos de ' + K.br(data)), zona,
      h('div', { class: 'form' }, h('label', { class: 'field full' }, h('span', null, 'Legenda'), legenda)),
      h('label', { class: 'row', style: { gap: '6px' } }, chk, 'Visível para o cliente'), msg));
    for (const interna of [false, true]) {
      const box = h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', null, interna ? 'Fotos internas' : 'Fotos visíveis ao cliente'), K.pill(interna ? 'só construtora e equipe' : 'aparecem no diário do cliente', interna ? 'plain' : 'accent')), h('p', { class: 'small faint' }, 'Carregando…'));
      page.append(box);
      miniaturas(data, interna).then((itens) => {
        const lista = ordenadas(itens);
        box.lastChild.remove();
        if (!lista.length) { box.append(h('p', { class: 'small faint' }, 'Nenhuma foto neste dia.')); return; }
        box.append(grade(lista, interna, (it) => h('div', { class: 'stack', style: { gap: '4px', marginTop: '6px' } },
          h('input', { class: 'input', value: it.l || '', placeholder: 'Legenda', 'aria-label': 'Legenda', onchange: async (e) => { try { await legendar(data, it.id, interna, e.target.value.trim().slice(0, 200)); K.toast('Legenda salva.'); } catch (er) { K.toast(K.dbErro(er), 'bad'); } } }),
          h('div', { class: 'row', style: { gap: '4px' } },
            h('button', { class: 'btn sm', type: 'button', onclick: async () => { try { await moverFoto(data, it.id, interna); K.toast(interna ? 'Foto agora visível ao cliente.' : 'Foto movida para internas.'); C.render(); } catch (er) { K.toast(er.code ? K.dbErro(er) : er.message, 'bad'); } } }, interna ? 'Mostrar ao cliente' : 'Tornar interna'),
            h('button', { class: 'btn ghost sm danger', type: 'button', 'aria-label': 'Apagar foto', onclick: async () => { if (!(await K.confirmar('Apagar foto', 'Apagar esta foto do diário de ' + K.br(data) + '?', 'Apagar', 'danger'))) return; try { await apagarFoto(data, it.id, interna); K.toast('Foto apagada.'); C.render(); } catch (er) { K.toast(K.dbErro(er), 'bad'); } } }, icon('trash'))))));
      });
    }
  }

  // ------------------------------------------------------------- PDF do dia
  const pdfTxt = (s) => String(s == null ? '' : s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ]/g, '');
  async function exportarPdf(data) {
    const S = C.S;
    const pub = S.diario[data], int = S.interno['rdo-' + data] || {};
    if (!pub) { K.toast('Salve o diário do dia antes de gerar o PDF.', 'bad'); return; }
    try { await K.libs('jspdf', 'autotable'); } catch (e) { K.toast('Não foi possível carregar o gerador de PDF.', 'bad'); return; }
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 15;
    doc.setFillColor(...K.PDF.faixa); doc.rect(0, 0, W, 22, 'F'); doc.setTextColor(...K.PDF.faixaTxt); doc.setFontSize(14); doc.setFont('helvetica', 'bold'); doc.text(pdfTxt('RELATÓRIO DIÁRIO DE OBRA'), M, 14);
    doc.setFontSize(9); doc.text(pdfTxt(K.br(data) + ' · ' + diaSemana(data)), W - M, 14, { align: 'right' });
    doc.setTextColor(30, 30, 30); doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    let y = 32;
    if (S.cfg && S.cfg.empresa) { doc.text(pdfTxt(S.cfg.empresa), M, y); y += 5; }
    doc.text(pdfTxt('Obra: ' + (S.cfg ? S.cfg.nome : '')), M, y); y += 5; doc.text(pdfTxt('Endereço: ' + ((S.cfg && S.cfg.endereco) || '')), M, y); y += 5;
    doc.text(pdfTxt('Clima: manhã ' + ((pub.clima || {}).manha || '-') + ' · tarde ' + ((pub.clima || {}).tarde || '-') + ' · ' + (int.condicao || '')), M, y); y += 4;
    doc.autoTable({ startY: y + 2, head: [['Empresa', 'Função', 'Qtd.', 'Nomes']], body: (pub.efetivo || []).map((r) => [pdfTxt(r.empresa), pdfTxt(r.funcao), r.qtd ?? '', pdfTxt(r.nomes || '')]), theme: 'grid', styles: { fontSize: 9 }, headStyles: { fillColor: K.PDF.cab, textColor: K.PDF.cabTxt }, margin: { left: M, right: M } });
    y = doc.lastAutoTable.finalY + 8;
    const bloco = (t, v) => { doc.setFont('helvetica', 'bold'); if (y > 275) { doc.addPage(); y = 20; } doc.text(pdfTxt(t), M, y); y += 5; doc.setFont('helvetica', 'normal'); for (const l of doc.splitTextToSize(pdfTxt(v || '-'), W - 2 * M)) { if (y > 282) { doc.addPage(); y = 20; } doc.text(l, M, y); y += 4.6; } y += 4; };
    bloco('O que foi feito', pub.atividades); bloco('Ocorrências', int.ocorrencias); bloco('Visitas e observações', int.observacoes);
    const fotos = [];
    for (const interna of [false, true]) for (const it of ordenadas(await miniaturas(data, interna))) { try { const f = await fotoCompleta(it.id, interna); if (f && imgOk(f.img)) fotos.push({ f, l: it.l, interna }); } catch (e) { /* pula */ } }
    if (fotos.length) {
      doc.addPage(); y = 20; doc.setFont('helvetica', 'bold'); doc.text(pdfTxt('Registro fotográfico'), M, y); y += 6; doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
      // duas por linha, proporção preservada (retrato não pode sair achatado)
      const cw = (W - 2 * M - 6) / 2, maxH = 80;
      const dim = (f) => { let w = cw, hh = cw * (f.h / f.w); if (hh > maxH) { hh = maxH; w = maxH * (f.w / f.h); } return { w, h: hh }; };
      for (let i = 0; i < fotos.length; i += 2) {
        const par = fotos.slice(i, i + 2).map((p) => Object.assign({ d: dim(p.f) }, p));
        const alt = Math.max(...par.map((p) => p.d.h));
        if (y + alt + 12 > 285) { doc.addPage(); y = 20; }
        par.forEach((p, col) => {
          const x = M + col * (cw + 6) + (cw - p.d.w) / 2;
          try { doc.addImage(p.f.img, 'JPEG', x, y, p.d.w, p.d.h); } catch (e) { /* imagem inválida */ }
          doc.text(pdfTxt((p.l || '') + (p.interna ? ' [foto interna]' : '')), M + col * (cw + 6), y + alt + 4, { maxWidth: cw });
        });
        y += alt + 12;
      }
    }
    const n = doc.getNumberOfPages(); doc.setPage(n);
    let ya = Math.max(y + 12, 262); if (ya > 280) { doc.addPage(); ya = 40; }
    doc.setFontSize(8); doc.line(M, ya, M + 70, ya); doc.line(W - M - 70, ya, W - M, ya); doc.text('Responsável técnico', M, ya + 4); doc.text('Encarregado / fiscal', W - M - 70, ya + 4);
    await K.baixar('RDO_' + (S.cfg ? K.slug(S.cfg.codigo || S.cfg.nome) : 'obra') + '_' + data + '.pdf', doc.output('arraybuffer'));
  }

  window.ObraDiario = { renderCliente, renderEquipe, exportarPdf, _comprimir: comprimir };
})();
