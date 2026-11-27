// Teste de ponta a ponta do app Obra no Chromium headless, com window.claude simulado.
// Uso: LAB=<pasta com node_modules> OUT=<pasta> node apps/plataforma/test/teste-obra.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const LAB = process.env.LAB, OUT = process.env.OUT;
global.PizZip = require(LAB + '/node_modules/pizzip');
const X = require('../lib/xlsx-engine.js');
const ROOT = path.resolve(__dirname, '..');
const RULES = [{ path: '', read: 'view', write: 'admin' }, { path: 'medicoes', read: 'view', write: 'interact' }, { path: 'diario', read: 'view', write: 'interact' }, { path: 'miniaturas', read: 'view', write: 'interact' }, { path: 'fotos', read: 'view', write: 'interact' }, { path: 'interno', read: 'interact', write: 'interact' }];
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; };

// arquivos de entrada
const crono = X.makeSimpleXlsx([{ name: 'Cronograma', rows: [
  ['Código', 'Etapa', 'Início', 'Término', 'Custo (R$)', 'Ambientes (separe por ;)', 'Grupo'],
  ['01', 'Mobilização e proteções', '2027-01-04', '2027-01-08', 12000, 'Geral', 'Mobilização'],
  ['02', 'Demolições', '2027-01-11', '2027-01-29', 38000, 'Sala de estar; Cozinha; Banho social', 'Demolição'],
  ['03', 'Instalações elétricas e hidráulicas', '2027-02-01', '2027-02-26', 95000, 'Sala de estar; Cozinha; Banho social; Suíte', 'Instalações'],
  ['04', 'Revestimentos', '2027-03-01', '2027-03-26', 120000, 'Cozinha; Banho social', 'Revestimentos'],
  ['05', 'Pintura', '2027-03-29', '2027-04-16', 40000, 'Sala de estar; Cozinha; Banho social; Suíte', 'Pintura'],
], styles: [0, 0, 2, 2, 3, 0, 0] }]);
fs.writeFileSync(path.join(OUT, 'crono.xlsx'), Buffer.from(crono));
const custos = X.makeSimpleXlsx([{ name: 'Orçamento', rows: [['Item', 'Descrição', 'Valor'], ['1', 'Canteiro e proteções', 12000], ['2', 'Demolição de pisos e revestimentos', 38000], ['3', 'Elétrica e hidráulica', 95000], ['4', 'Porcelanato e bancadas', 120000], ['5', 'Pintura acrílica', 40000], ['', 'TOTAL', 305000]] }]);
fs.writeFileSync(path.join(OUT, 'custos.xlsx'), Buffer.from(custos));

const IA = `window.iaObra = function (p) {
  if (/somar o custo/.test(p)) { const et = JSON.parse(p.split('ETAPAS:\\n')[1].split('\\n\\nPLANILHA')[0]); const v = { '01': 12000, '02': 38000, '03': 95000, '04': 120000, '05': 40000 };
    return { criterio: 'Itens detalhados.', total_planilha: 305000, etapas: et.map((e) => ({ codigo: e.codigo, custo: v[e.codigo] || 0, trechos: [e.nome] })), sem_etapa: [], avisos: [] }; }
  if (/listar os AMBIENTES/.test(p)) return { ambientes: [{ nome: 'Sala de estar', tipo: 'seco', area_m2: 32.5 }, { nome: 'Cozinha', tipo: 'molhado', area_m2: 12 }, { nome: 'Banho social', tipo: 'molhado', area_m2: 4 }, { nome: 'Suíte', tipo: 'seco', area_m2: 16 }, { nome: 'Varanda', tipo: 'externo', area_m2: 8 }], avisos: ['Área da varanda estimada.'] };
  if (/quais ambientes ela acontece/.test(p)) return { matriz: [], avisos: [] };
  if (/extrair as ETAPAS/.test(p)) return { obra: { nome: null, inicio: '2027-01-04', termino: '2027-04-16' }, etapas: [{ codigo: '1', nome: 'Demolição', grupo: 'Demolição', inicio: '2027-01-04', termino: '2027-01-22' }, { codigo: '2', nome: 'Pintura', grupo: 'Pintura', inicio: '2027-01-25', termino: '2027-02-12' }], marcos: [], avisos: [] };
  return {};
};`;

(async () => {
  const browser = await chromium.launch();
  const wrap = (body) => '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + body + '</body></html>';
  const html = wrap(fs.readFileSync(path.join(ROOT, 'dist/obra.html'), 'utf8'));
  const mock = fs.readFileSync(path.join(__dirname, 'mock-claude.js'), 'utf8');
  async function abrir(level, seed, opts) {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 }, opts || {}));
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    await page.route('https://cdn.jsdelivr.net/npm/**', (r) => { const m = /\/npm\/(@?[^@/]+(?:\/[^@/]+)?)@[^/]+\/(.+)$/.exec(new URL(r.request().url()).pathname); const f = m && path.join(LAB, 'node_modules', m[1], m[2]); if (f && fs.existsSync(f)) r.fulfill({ body: fs.readFileSync(f), contentType: 'application/javascript' }); else r.abort(); });
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: '', contentType: 'text/css' }));
    await page.route('https://app.test/**', (r) => r.fulfill({ body: html, contentType: 'text/html' }));
    await page.addInitScript(({ level, seed, rules, ia }) => { window.__MOCK = { level, seed, rules, ia: 'iaObra' }; eval(ia); }, { level, seed: seed || {}, rules: RULES, ia: IA });
    await page.addInitScript(mock);
    await page.goto('https://app.test/');
    return { page, ctx, erros };
  }

  console.log('A) Construtora configura a obra');
  const A = await abrir('owner');
  const p = A.page;
  await p.waitForSelector('text=Configurar a obra', { timeout: 15000 });
  ok(true, 'obra vazia abre direto na configuração');
  await p.fill('#d-nome', 'Obra Teste – Ap 101');
  await p.fill('#d-cliente', 'Cliente Teste');
  await p.click('text=Continuar');
  await p.setInputFiles('#f-cronograma', path.join(OUT, 'crono.xlsx'));
  await p.setInputFiles('#f-custos', path.join(OUT, 'custos.xlsx'));
  await p.setInputFiles('#f-projetos', path.join(OUT, 'projeto.pdf'));
  await p.click('text=Analisar com Claude');
  await p.waitForSelector('text=Etapas (5)', { timeout: 30000 });
  const prompts = await p.evaluate(() => window.__PROMPTS.map((x) => x.input.slice(0, 60)));
  ok(!prompts.some((x) => /extrair as ETAPAS/.test(x)), 'cronograma no modelo lido sem IA (' + prompts.length + ' chamadas: custos/ambientes)');
  const promptProj = await p.evaluate(() => (window.__PROMPTS.find((x) => /listar os AMBIENTES/.test(x.input)) || {}).input || '');
  ok(/COZINHA|Cozinha/.test(promptProj), 'texto do PDF de projeto chegou ao Claude');
  await p.screenshot({ path: path.join(OUT, 'obra-revisao.png'), fullPage: true });
  const pesoTxt = await p.$$eval('table.t tbody tr td:nth-child(9)', (tds) => tds.map((t) => t.textContent));
  ok(pesoTxt[3] === '39,3%', 'peso por custo: revestimentos 120 mil / 305 mil = 39,3% (' + pesoTxt.join(' | ') + ')');
  await p.click('text=Gerar painel');
  await p.waitForSelector('#indicadores', { timeout: 15000 });
  const st = await p.evaluate(() => ({ et: window.ObraState.etapas.length, sv: window.ObraState.m.servicos.length, soma: window.ObraState.m.servicos.reduce((s, x) => s + x.peso, 0) }));
  ok(st.et === 5 && st.sv === 14, 'plano gravado: ' + st.et + ' etapas, ' + st.sv + ' serviços');
  ok(Math.abs(st.soma - 100) < 1e-6, 'pesos somam 100% (' + st.soma.toFixed(6) + ')');
  await p.fill('#ref', '2027-02-10'); await p.dispatchEvent('#ref', 'change');
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, 'obra-painel-vazio.png'), fullPage: true });

  console.log('B) Lançamento de avanço');
  await p.evaluate(() => { location.hash = 'lancar'; });
  await p.waitForSelector('#l-data');
  await p.fill('#l-data', '2027-02-10'); await p.dispatchEvent('#l-data', 'change'); await p.waitForTimeout(200);
  const linhas = await p.$$('table.t tbody tr');
  for (const tr of linhas.slice(0, 4)) { const b = await tr.$('button:has-text("100%")'); if (b) await b.click(); }
  const tr5 = linhas[4]; if (tr5) { const b = await tr5.$('button:has-text("50%")'); if (b) await b.click(); }
  await p.click('#l-save');
  await p.waitForSelector('.modal', { timeout: 3000 });
  ok(await p.isVisible('text=Data no futuro'), 'lançamento com data futura pede confirmação');
  await p.click('.modal button:has-text("Salvar")');
  await p.waitForTimeout(400);
  const nMed = await p.evaluate(() => window.ObraState.medicoes.length);
  ok(nMed === 1, 'lançamento salvo como 1 registro com vários serviços');
  await p.evaluate(() => { location.hash = 'painel'; });
  await p.waitForSelector('#indicadores'); await p.fill('#ref', '2027-02-10'); await p.dispatchEvent('#ref', 'change'); await p.waitForTimeout(400);
  const est = await p.evaluate(() => { const e = window.ObraState.m.estado('2027-02-10'); return { P: e.previsto, E: e.executado, es: e.es, at: e.at, atraso: e.atrasoDias, sit: e.situacao }; });
  ok(await p.$('#etapas') && await p.$('#atrasados') && await p.$('#marcos'), 'construtora continua vendo etapas, atrasos e marcos');
  ok(est.E > 0 && est.P > 0, 'painel em 10/02: previsto ' + est.P.toFixed(1) + '%, executado ' + est.E.toFixed(1) + '%, ' + est.sit + ', ES ' + (est.es && est.es.toFixed(1)) + ' / AT ' + est.at + ' (' + (est.atraso && est.atraso.toFixed(1)) + ' du)');
  await p.screenshot({ path: path.join(OUT, 'obra-painel.png'), fullPage: true });

  console.log('C) Diário de obra e PDF');
  await p.evaluate(() => { location.hash = 'diario'; });
  await p.waitForSelector('#rdo-form');
  await p.fill('#rdo-data', '2027-02-10'); await p.dispatchEvent('#rdo-data', 'change'); await p.waitForTimeout(200);
  await p.fill('#rdo-form tbody tr input[data-k="empresa"]', 'Construtora Teste');
  await p.fill('#rdo-form tbody tr input[data-k="qtd"]', '6');
  await p.fill('#rdo-ocor', 'Falta de argamassa pela manhã — entrega às 14h.');
  await p.fill('#rdo-ativ', 'Demolição do piso da cozinha concluída; início da hidráulica do banho social.');
  await p.click('#rdo-form button[type=submit]');
  await p.waitForTimeout(400);
  console.log('C2) Fotos');
  await p.click('#aba-fotos'); await p.waitForSelector('#foto-in', { state: 'attached' });
  await p.fill('#foto-leg', 'Cozinha após a demolição');
  await p.setInputFiles('#foto-in', [path.join(OUT, 'foto1.jpg'), path.join(OUT, 'foto2.jpg')]);
  await p.waitForFunction(() => [...window.__STORE.keys()].filter((k) => k.startsWith('fotos/')).length === 2, null, { timeout: 20000 });
  await p.waitForTimeout(300);
  await p.uncheck('#foto-vis'); await p.fill('#foto-leg', 'Trinca na parede (interno)');
  await p.setInputFiles('#foto-in', path.join(OUT, 'foto3.png'));
  await p.waitForFunction(() => [...window.__STORE.keys()].filter((k) => k.startsWith('interno/fotos/itens/')).length === 1, null, { timeout: 20000 });
  await p.waitForTimeout(400);
  const fst = await p.evaluate(() => { const st = window.__STORE; const fotos = [...st.keys()].filter((k) => k.startsWith('fotos/')).map((k) => st.get(k)); const mini = st.get('miniaturas/2027-02-10') || { itens: {} }; return { n: fotos.length, maior: Math.max(...fotos.map((f) => f.img.length)), dims: fotos.map((f) => f.w + 'x' + f.h), mini: Object.keys(mini.itens).length, miniMax: Math.max(...Object.values(mini.itens).map((x) => x.t.length)), temFotos: st.get('diario/2027-02-10').tem_fotos }; });
  ok(fst.n === 2 && fst.mini === 2 && fst.temFotos, '2 fotos visíveis gravadas com miniaturas (' + fst.dims.join(', ') + ')');
  ok(fst.maior <= 190000 && fst.miniMax <= 16000, 'fotos comprimidas: maior ' + Math.round(fst.maior / 1024) + ' KB, miniatura até ' + Math.round(fst.miniMax / 1024) + ' KB (limite do documento: 256 KB)');
  await p.screenshot({ path: path.join(OUT, 'obra-fotos.png'), fullPage: true });
  await p.click('#aba-registro'); await p.waitForTimeout(200);
  await p.click('button:has-text("PDF")');
  await p.waitForTimeout(1500);
  const dls = await p.evaluate(() => window.__DOWNLOADS.map((d) => d.filename + ' ' + d.size));
  ok(dls.some((d) => /^RDO_.*\.pdf \d{4,}/.test(d)), 'RDO em PDF gerado: ' + dls.join(', '));
  const rdoB64 = await p.evaluate(() => (window.__DOWNLOADS.find((d) => /RDO/.test(d.filename)) || {}).b64);
  if (rdoB64) fs.writeFileSync(path.join(OUT, 'rdo.pdf'), Buffer.from(rdoB64, 'base64'));
  await p.evaluate(() => { location.hash = 'config'; }); await p.waitForTimeout(300);
  await p.click('button:has-text("Modelo de cronograma")'); await p.waitForTimeout(800);
  const dl2 = await p.evaluate(() => window.__DOWNLOADS.map((d) => d.filename));
  ok(dl2.includes('Modelo de cronograma.xlsx'), 'modelo de cronograma para download');
  ok(A.erros.length === 0, 'sem erros de JavaScript (construtora)' + (A.erros.length ? ': ' + A.erros.slice(0, 3).join(' | ') : ''));
  const seed = await p.evaluate(() => Object.fromEntries(window.__STORE));
  fs.writeFileSync(path.join(OUT, 'obra-store.json'), JSON.stringify(seed));

  console.log('D) Equipe (colaborador)');
  const E = await abrir('interact', seed);
  await E.page.waitForSelector('.side .nav'); await E.page.waitForTimeout(600);
  const navE = await E.page.$$eval('.side .nav', (n) => n.map((x) => x.textContent.trim()));
  ok(navE.join('|') === 'Painel|Cronograma|Lançar avanço|Diário de obra', 'equipe vê: ' + navE.join(', '));

  console.log('E) Cliente (leitor)');
  const Cl = await abrir('view', seed);
  await Cl.page.waitForSelector('#indicadores', { timeout: 15000 }); await Cl.page.waitForTimeout(500);
  const navC = await Cl.page.$$eval('.side .nav', (n) => n.map((x) => x.textContent.trim()));
  ok(navC.join('|') === 'Painel|Diário da obra', 'cliente vê: ' + navC.join(', '));
  const vaz = await Cl.page.evaluate(async () => { const db = await window.claude.use('db'); const a = await db.doc('interno/custos').get(); const b = await db.collection('interno').get(); let w = 'gravou'; try { await db.collection('medicoes').add({ data: '2027-01-01', valores: {} }); } catch (e) { w = e.code; } return { custos: a.exists, interno: b.size, w }; });
  ok(!vaz.custos && vaz.interno === 0, 'cliente não lê custos nem diário (interno)');
  ok(vaz.w === 'invalid_argument', 'cliente não grava lançamentos');
  await Cl.page.evaluate(() => { location.hash = 'lancar'; }); await Cl.page.waitForTimeout(300);
  ok(!(await Cl.page.$('#l-data')), 'cliente não abre a tela de lançamento pelo endereço');
  await Cl.page.evaluate(() => { location.hash = 'painel'; }); await Cl.page.fill('#ref', '2027-02-10'); await Cl.page.dispatchEvent('#ref', 'change'); await Cl.page.waitForTimeout(400);
  await Cl.page.screenshot({ path: path.join(OUT, 'obra-cliente.png'), fullPage: false });
  const secC = await Cl.page.evaluate(() => ['indicadores', 'velocimetro', 'curva-s', 'etapas', 'atrasados', 'ambientes', 'marcos', 'proximos', 'como-calcula'].filter((id) => document.getElementById(id)));
  ok(secC.join('|') === 'indicadores|velocimetro|curva-s', 'visão do cliente termina na curva S (' + secC.join(', ') + ')');
  await Cl.page.click('.nav:has-text("Diário da obra")'); await Cl.page.waitForSelector('#dia-2027-02-10', { timeout: 10000 }); await Cl.page.waitForTimeout(600);
  const mostr = await Cl.page.evaluate(() => { const c = document.getElementById('dia-2027-02-10'); return { txt: c.textContent, imgs: c.querySelectorAll('.foto img').length }; });
  ok(/Demolição do piso da cozinha/.test(mostr.txt) && /Construtora Teste/.test(mostr.txt) && mostr.imgs === 2, 'diário do cliente: o que foi feito, quem esteve na obra e 2 fotos');
  ok(!/argamassa|Trinca/.test(mostr.txt), 'ocorrência e foto interna não aparecem para o cliente');
  const intF = await Cl.page.evaluate(async () => { const db = await window.claude.use('db'); const q = await db.collection('interno/fotos/itens').get(); const m = await db.doc('interno/fotos/miniaturas/2027-02-10').get(); return q.size + (m.exists ? 1 : 0); });
  ok(intF === 0, 'banco recusa ao cliente as fotos internas');
  await Cl.page.click('#dia-2027-02-10 .foto-btn'); await Cl.page.waitForTimeout(500);
  const big = await Cl.page.evaluate(() => { const i = document.querySelector('.modal img'); return i ? i.naturalWidth : 0; });
  ok(big >= 1000, 'foto ampliada carrega a versão completa (' + big + ' px de largura)');
  await Cl.page.keyboard.press('Escape');
  await Cl.page.screenshot({ path: path.join(OUT, 'obra-cliente-diario.png'), fullPage: true });
  ok(Cl.erros.length === 0, 'sem erros de JavaScript (cliente)' + (Cl.erros.length ? ': ' + Cl.erros.slice(0, 3).join(' | ') : ''));

  console.log('F) Celular e tema escuro');
  const M = await abrir('view', seed, { viewport: { width: 390, height: 844 }, colorScheme: 'dark', isMobile: true, hasTouch: true });
  await M.page.waitForSelector('#indicadores', { timeout: 15000 }); await M.page.fill('#ref', '2027-02-10'); await M.page.dispatchEvent('#ref', 'change'); await M.page.waitForTimeout(500);
  const sw = await M.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  ok(sw.sw <= sw.w + 1, 'sem rolagem horizontal no celular (' + sw.sw + ' ≤ ' + sw.w + ')');
  await M.page.screenshot({ path: path.join(OUT, 'obra-celular-escuro.png'), fullPage: false });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
