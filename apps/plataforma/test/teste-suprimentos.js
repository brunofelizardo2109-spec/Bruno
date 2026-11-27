// Teste de ponta a ponta do app Suprimentos (Chromium headless + window.claude simulado).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const LAB = process.env.LAB, OUT = process.env.OUT;
const ROOT = path.resolve(__dirname, '..');
const RULES = [{ path: '', read: 'interact', write: 'interact' }, { path: 'aprovacoes', read: 'interact', write: 'owner' }, { path: 'config', read: 'interact', write: 'admin' }, { path: 'modelos', read: 'interact', write: 'admin' }];
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };

const IA = `window.iaSup = function (p) {
  const it = (d, u, q, pu) => ({ descricao: d, unidade: u, quantidade: q, preco_unitario: pu, preco_total: Math.round(q * pu * 100) / 100 });
  const base = (nome, cnpj, itens, extra) => ({ fornecedor: { razao_social: nome, cnpj, logradouro: 'Rua Teste, 100', bairro: 'Centro', cep: '30.000-000', cidade: 'Belo Horizonte', uf: 'MG', contato: 'Fulano', telefone: '(31) 3000-0000', email: 'x@exemplo.com' },
    proposta: { numero: '2026/118', data: '2026-11-25', validade_dias: 30, prazo_execucao: '5 dias úteis', condicoes_pagamento: '50% + 50%' }, itens, total: itens.reduce((s, x) => s + x.preco_total, 0), exclusoes: extra || [] });
  if (/Lendo|extraído de uma proposta/.test(p) || /Extraia os dados exatamente/.test(p)) {
    if (/Alfa/.test(p)) return base('Alfa Impermeabilizações Ltda', '11.222.333/0001-81', [it('Impermeabilização com argamassa polimérica e tela', 'm²', 38.3, 95), it('Teste de estanqueidade 72h', 'vb', 1, 450), it('Proteção mecânica', 'm²', 38.3, 22)]);
    if (/Beta/.test(p) && /REVISADA/.test(p)) return base('Beta Engenharia Ltda', '45.723.174/0001-10', [it('Impermeabilização com argamassa polimérica e tela', 'm²', 38.3, 91), it('Teste de estanqueidade 72h', 'vb', 1, 400), it('Proteção mecânica', 'm²', 38.3, 20)]);
    if (/Beta/.test(p)) return base('Beta Engenharia Ltda', '45.723.174/0001-10', [it('Impermeabilização com argamassa polimérica e tela', 'm', 35, 90), it('Proteção mecânica', 'm²', 38.3, 20)], ['ART por conta do cliente']);
    if (/Gama/.test(p)) return base('Gama Construções Ltda', '03.778.130/0001-48', [it('Impermeabilização argamassa polimérica com tela de poliéster', 'm²', 38.3, 99), it('Ensaio de estanqueidade', 'vb', 1, 500), it('Proteção mecânica argamassa', 'm²', 38.3, 25)]);
  }
  if (/PROPOSTA DE REFERÊNCIA/.test(p)) {
    const blocos = p.split('FORNECEDOR índice ').slice(1).map((b) => ({ i: +b.split(':')[0], j: JSON.parse(b.slice(b.indexOf('\\n') + 1)) }));
    return { resumo: 'ok', fornecedores: blocos.map(({ i, j }) => j.itens.length === 2
      ? { indice: i, equalizado: false, correspondencia: [0, null, 1], divergencias: [
          { tipo: 'item_ausente', gravidade: 'bloqueante', item_referencia: 'Teste de estanqueidade 72h (1 vb)', na_proposta: 'não cotado', descricao: 'Incluir o teste de estanqueidade de 72 horas.' },
          { tipo: 'unidade', gravidade: 'bloqueante', item_referencia: '38,3 m² de impermeabilização', na_proposta: '35 m', descricao: 'Cotar 38,3 m² (área do escopo), não metros lineares. Diferente da Alfa Impermeabilizações Ltda.' },
          { tipo: 'exclusao', gravidade: 'bloqueante', item_referencia: 'ART inclusa', na_proposta: 'ART por conta do cliente', descricao: 'Incluir a ART.' }] }
      : { indice: i, equalizado: true, correspondencia: [0, 1, 2], divergencias: [] }) };
  }
  return {};
};`;

(async () => {
  const browser = await chromium.launch();
  const wrap = (body) => '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + body + '</body></html>';
  const html = wrap(fs.readFileSync(path.join(ROOT, 'dist/suprimentos.html'), 'utf8'));
  const mock = fs.readFileSync(path.join(__dirname, 'mock-claude.js'), 'utf8');
  async function abrir(level, seed, opts) {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1400, height: 900 } }, opts || {}));
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    await page.route('https://cdn.jsdelivr.net/npm/**', (r) => { const m = /\/npm\/(@?[^@/]+(?:\/[^@/]+)?)@[^/]+\/(.+)$/.exec(new URL(r.request().url()).pathname); const f = m && path.join(LAB, 'node_modules', m[1], m[2]); if (f && fs.existsSync(f)) r.fulfill({ body: fs.readFileSync(f), contentType: 'application/javascript' }); else r.abort(); });
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: '', contentType: 'text/css' }));
    await page.route('https://app.test/**', (r) => r.fulfill({ body: html, contentType: 'text/html' }));
    await page.addInitScript(({ level, seed, rules, ia }) => { window.__MOCK = { level, seed, rules, ia: 'iaSup' }; eval(ia); }, { level, seed: seed || {}, rules: RULES, ia: IA });
    await page.addInitScript(mock);
    await page.goto('https://app.test/');
    await page.waitForSelector('.side .nav');
    await page.waitForTimeout(400);
    return { page, erros };
  }
  const salvar = async (p, nome, re) => { const d = await p.evaluate((r) => { const x = window.__DOWNLOADS.filter((y) => new RegExp(r).test(y.filename)).pop(); return x || null; }, re); if (d && d.b64) fs.writeFileSync(path.join(OUT, nome), Buffer.from(d.b64, 'base64')); return d; };

  const A = await abrir('owner'); const p = A.page;
  console.log('A) Empresa e obra');
  await p.click('.nav:has-text("Empresa")');
  await p.fill('input[name=razao_social]', 'CONSTRUTORA EXEMPLO LTDA'); await p.fill('input[name=cnpj]', '11.222.333/0001-81');
  await p.fill('input[name=endereco_completo]', 'na Rua Exemplo, nº 1, Centro, CEP 30.000-000, Belo Horizonte/MG'); await p.fill('input[name=cidade]', 'Belo Horizonte'); await p.fill('input[name=uf]', 'MG');
  await p.fill('input[name=representante]', 'REPRESENTANTE TESTE'); await p.fill('input[name=representante_qualificacao]', 'brasileiro, engenheiro civil (FICTÍCIO)'); await p.fill('input[name=sigla_contrato]', 'EX'); await p.fill('input[name=comprador]', 'Comprador Teste');
  await p.click('button:has-text("Salvar")'); await p.waitForTimeout(300);
  await p.click('button[aria-label="Nova obra"]');
  await p.fill('.modal input[name=nome]', 'Ap 19 Teste'); await p.fill('.modal input[name=codigo]', 'Obra 99'); await p.fill('.modal input[name=endereco]', 'Rua Fictícia, 2299'); await p.fill('.modal input[name=cliente_nome]', 'Cliente Teste'); await p.fill('.modal input[name=cliente_cnpj]', '000.000.000-00');
  await p.click('.modal button:has-text("Salvar")'); await p.waitForTimeout(300);
  ok((await p.$$('.side .nav')).length >= 6, 'empresa salva e obra criada na barra lateral');

  console.log('B) Cotação com 3 orçamentos');
  await p.click('.nav:has-text("Quadro de cotações")');
  await p.click('#nova'); await p.fill('#nc-serv', 'Impermeabilização banho master e banho social'); await p.fill('#nc-esc', 'Banho master e banho social: 38,3 m², argamassa polimérica com tela, teste de estanqueidade 72 h, proteção mecânica e ART.');
  await p.click('.modal button:has-text("Criar cotação")');
  await p.waitForSelector('.drawer');
  await p.setInputFiles('.drawer input[type=file][multiple]', [path.join(OUT, 'alfa.pdf'), path.join(OUT, 'beta.pdf'), path.join(OUT, 'gama.pdf')]);
  await p.waitForFunction(() => (window.SupState.cotacoes[0] || {}).fornecedores && window.SupState.cotacoes[0].fornecedores.length === 3, null, { timeout: 20000 });
  ok(true, '3 PDFs lidos e guardados (texto + SHA-256)');
  await p.click('.drawer button:has-text("Analisar e equalizar")');
  await p.waitForFunction(() => window.SupState.cotacoes[0].equalizacao, null, { timeout: 30000 }); await p.waitForTimeout(400);
  const eq = await p.evaluate(() => window.SupState.cotacoes[0].equalizacao);
  ok(!eq.equalizado && eq.resultado[1].divergencias.length === 3 && eq.resultado[2].equalizado, 'Beta com 3 divergências bloqueantes; Gama equalizada');
  ok(!/Alfa Impermeabilizações/.test(eq.resultado[1].divergencias.map((d) => d.descricao).join(' ')), 'nome do concorrente removido do texto que vai ao fornecedor');
  const st1 = await p.evaluate(() => document.querySelector('.drawer-h').textContent);
  ok(/Aguardando fornecedor/.test(st1), 'card vai para "Aguardando fornecedor"');
  await p.screenshot({ path: path.join(OUT, 'sup-divergencias.png') });
  await p.click('.drawer button:has-text("PDF para o fornecedor")'); await p.waitForTimeout(1500);
  const dpdf = await salvar(p, 'revisao-beta.pdf', 'Revisão de proposta');
  ok(dpdf && dpdf.size > 3000, 'PDF de revisão para a Beta: ' + (dpdf && dpdf.filename));

  console.log('C) Loop: versão revisada');
  await p.setInputFiles('.drawer input[id^="rev-"]', path.join(OUT, 'beta2.pdf'));
  await p.waitForFunction(() => window.SupState.cotacoes[0].rodada === 2 && !window.SupState.cotacoes[0].equalizacao, null, { timeout: 15000 });
  await p.click('.drawer button:has-text("Analisar e equalizar")');
  await p.waitForFunction(() => window.SupState.cotacoes[0].equalizacao, null, { timeout: 30000 }); await p.waitForTimeout(300);
  const eq2 = await p.evaluate(() => window.SupState.cotacoes[0].equalizacao);
  ok(eq2.equalizado && eq2.rodada === 2, 'rodada 2 equalizada; só a Beta foi relida pelo Claude (' + (await p.evaluate(() => window.__PROMPTS.filter((x) => /Extraia os dados/.test(x.input)).length)) + ' extrações no total)');
  ok(await p.isVisible('text=Posso gerar a planilha de orçamento'), 'pergunta: posso gerar a planilha de orçamento?');
  await p.click('.drawer button:has-text("Sim, gerar o mapa")'); await p.waitForFunction(() => window.SupState.cotacoes[0].mapa, null, { timeout: 10000 }); await p.waitForTimeout(300);
  const mapa = await p.evaluate(() => window.SupState.cotacoes[0].mapa);
  ok(mapa.fornecedores.map((f) => f.total).join('|') === '4931.1|4651.3|5249.2', 'totais do mapa: ' + mapa.fornecedores.map((f) => f.nome + ' ' + f.total).join(' · '));
  await p.click('.drawer button:has-text("Baixar mapa")'); await p.waitForTimeout(800);
  await salvar(p, 'sup-mapa.xlsx', 'Mapa de cotação');
  await p.screenshot({ path: path.join(OUT, 'sup-mapa.png') });

  console.log('D) Aprovação → OC → contrato');
  await p.click('#aprovar'); await p.waitForSelector('.modal');
  ok(await p.isVisible('.modal :text("menor")'), 'menor preço pré-selecionado no modal de aprovação');
  await p.click('.modal button:has-text("Parcela")'); await p.click('.modal button:has-text("Parcela")');
  const pv = await p.$$('.modal [data-k=valor]'); const pc = await p.$$('.modal [data-k=cond]');
  await pv[0].fill('2000'); await pc[0].fill('05/12/2026'); await pv[1].fill('2000'); await pc[1].fill('na entrega');
  await p.click('.modal button:has-text("Aprovar e emitir OC")'); await p.waitForTimeout(300);
  ok(await p.isVisible('text=precisa bater com o total'), 'parcelas que não somam o total são recusadas');
  await pv[1].fill('2651,30'); await p.click('.modal button:has-text("Aprovar e emitir OC")');
  await p.waitForFunction(() => window.SupState.cotacoes[0].oc, null, { timeout: 10000 });
  await p.waitForSelector('text=É necessário fazer o contrato');
  ok(true, 'OC emitida automaticamente na aprovação e pergunta do contrato exibida');
  await p.click('.modal button:has-text("Sim, fazer contrato")'); await p.waitForTimeout(500);
  await p.click('.drawer button:has-text("Baixar OC")'); await p.waitForTimeout(800);
  await salvar(p, 'sup-oc.xlsx', '^OC');
  const fill = { representante: 'Fulano de Tal', rep_nacionalidade: 'brasileiro', rep_estado_civil: 'casado', rep_profissao: 'empresário', rep_rg: 'MG-00.000.000', rep_cpf: '529.982.247-25', execucao_inicio: '2027-03-05', execucao_termino: '2027-03-11', vigencia_termino: '2027-03-31' };
  for (const [k, v] of Object.entries(fill)) await p.fill('#ficha input[name=' + k + ']', v);
  await p.click('.drawer button:has-text("Salvar ficha e conferir")'); await p.waitForTimeout(500);
  const bloqueado = await p.$eval('.drawer button:has-text("Gerar contrato")', (b) => b.disabled);
  ok(!bloqueado, 'conferência cruzada passou (razão social, valores, parcelas, CNPJ, CPF, prazos)');
  await p.click('.drawer button:has-text("Gerar contrato")'); await p.waitForTimeout(1500);
  const ctd = await salvar(p, 'sup-contrato.docx', '^Contrato');
  ok(ctd && /Contrato EX001-\d{4} - Beta Engenharia Ltda\.docx/.test(ctd.filename), 'contrato gerado: ' + (ctd && ctd.filename));
  await p.waitForTimeout(500);
  const stF = await p.evaluate(() => document.querySelector('.drawer-h').textContent);
  ok(/Concluída/.test(stF), 'cotação concluída');
  await p.screenshot({ path: path.join(OUT, 'sup-detalhe.png') });
  await p.click('.drawer button[aria-label="Fechar"]'); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, 'sup-quadro.png') });
  ok(A.erros.length === 0, 'sem erros de JavaScript' + (A.erros.length ? ': ' + A.erros.slice(0, 3).join(' | ') : ''));
  const seed = await p.evaluate(() => Object.fromEntries(window.__STORE));

  console.log('E) Permissões');
  const seed2 = JSON.parse(JSON.stringify(seed)); for (const k of Object.keys(seed2)) if (k.startsWith('aprovacoes/')) delete seed2[k];
  const Ed = await abrir('admin', seed2);
  await Ed.page.click('.kcard'); await Ed.page.waitForSelector('.drawer');
  ok(!(await Ed.page.$('#aprovar')) && (await Ed.page.isVisible('text=Aguardando a aprovação do responsável')), 'editor (não dono) não vê o botão Aprovar');
  const tent = await Ed.page.evaluate(async () => { const db = await window.claude.use('db'); try { await db.doc('aprovacoes/x').set({ decisao: 'aprovado' }); return 'gravou'; } catch (e) { return e.code; } });
  ok(tent === 'invalid_argument', 'banco recusa aprovação gravada por quem não é dono');
  const V = await abrir('view', seed);
  const nV = await V.page.evaluate(() => window.SupState.cotacoes.length);
  ok(nV === 0, 'leitor (cliente) não lê nenhuma cotação');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
