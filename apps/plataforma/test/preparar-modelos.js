// Gera os modelos-base com tags (neutros, sem logotipo nem marca) a partir dos modelos originais em templates/.
// Uso: node apps/plataforma/test/preparar-modelos.js
const fs = require('fs');
const path = require('path');
const PizZip = require(process.env.LAB + '/node_modules/pizzip');
global.PizZip = PizZip;
const X = require('../lib/xlsx-engine.js');

const ROOT = path.resolve(__dirname, '../../..');
const OUT = path.resolve(__dirname, '../modelos');
const F = (c) => ({ formula: c });
// Metadados do arquivo (autor, último a salvar) saem em todo documento gerado: ficam neutros.
// Modelo base é neutro: sem logotipo nem cores de marca. A empresa coloca os dela.
function removerDesenhos(zip, sheetPath) {
  const relsPath = sheetPath.replace(/worksheets\/([^/]+)$/, 'worksheets/_rels/$1.rels');
  const rels = zip.file(relsPath);
  if (rels) {
    let r = rels.asText();
    r.replace(/<Relationship\b[^>]*Type="[^"]*\/drawing"[^>]*Target="([^"]+)"[^>]*\/>/g, (m, tgt) => {
      const dp = 'xl/' + tgt.replace(/^\.\.\//, '');
      const drels = zip.file(dp.replace(/drawings\/([^/]+)$/, 'drawings/_rels/$1.rels'));
      if (drels) { drels.asText().replace(/Target="([^"]+)"/g, (mm, t) => { zip.remove('xl/' + t.replace(/^\.\.\//, '')); return mm; }); zip.remove(dp.replace(/drawings\/([^/]+)$/, 'drawings/_rels/$1.rels')); }
      zip.remove(dp);
      zip.file('[Content_Types].xml', zip.file('[Content_Types].xml').asText().replace(new RegExp('<Override PartName="/' + dp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*/>'), ''));
      return m;
    });
    zip.file(relsPath, r.replace(/<Relationship\b[^>]*Type="[^"]*\/drawing"[^>]*\/>/g, ''));
  }
  zip.file(sheetPath, zip.file(sheetPath).asText().replace(/<drawing r:id="[^"]*"\/>/g, ''));
}
// Troca cores pelo índice da fonte/preenchimento em styles.xml.
function recolorir(zip, fontes, preenchimentos) {
  let s = zip.file('xl/styles.xml').asText();
  const troca = (tag, mapa) => {
    s = s.replace(new RegExp('(<' + tag + 's\\b[^>]*>)([\\s\\S]*?)(</' + tag + 's>)'), (m, a, corpo, z) => {
      let i = -1;
      corpo = corpo.replace(new RegExp('<' + tag + '\\b[^>]*?(?:/>|>[\\s\\S]*?</' + tag + '>)', 'g'), (el) => { i++; const novo = mapa[i]; if (!novo) return el; let k = 0; return el.replace(/rgb="FF[0-9A-Fa-f]{6}"/g, (x) => 'rgb="FF' + (Array.isArray(novo) ? (novo[k++] || novo[novo.length - 1]) : novo) + '"'); });
      return a + corpo + z;
    });
  };
  troca('font', fontes); troca('fill', preenchimentos);
  // paleta indexada personalizada do arquivo (cores referenciadas por índice)
  s = s.replace(/<rgbColor rgb="FFEBD438"\/>/g, '<rgbColor rgb="FFA6A6A6"/>').replace(/<rgbColor rgb="FF231F20"\/>/g, '<rgbColor rgb="FF262625"/>');
  zip.file('xl/styles.xml', s);
}
function limparMetadados(zip) {
  const f = zip.file('docProps/core.xml'); if (!f) return;
  zip.file('docProps/core.xml', f.asText().replace(/(<dc:creator\b[^>]*>)[^<]*(<\/dc:creator>)/, '$1Modelo base$2').replace(/(<cp:lastModifiedBy\b[^>]*>)[^<]*(<\/cp:lastModifiedBy>)/, '$1Modelo base$2'));
}

// ---------------- Mapa de cotação ----------------
{
  const zip = new PizZip(fs.readFileSync(path.join(ROOT, 'templates/mapa_cotacao_modelo.xlsx')));
  const tags = {
    O2: 'PC: {{cotacao_numero}}', E5: '{{empresa_razao_social}}',
    C6: '{{cotacao_numero}}', F6: '{{data}}', H6: '{{comprador}}',
    J6: '{{f1_nome}}', L6: '{{f2_nome}}', N6: '{{f3_nome}}',
    C7: '{{cotacao_nome}}', C8: '{{data}}', E8: '{{obra_endereco}}', H8: '{{solicitante}}', C9: '{{obra_nome}}',
    J7: '{{f1_contato}}', L7: '{{f2_contato}}', N7: '{{f3_contato}}',
    J8: '{{f1_telefone}}', L8: '{{f2_telefone}}', N8: '{{f3_telefone}}',
    J9: '{{f1_email}}', L9: '{{f2_email}}', N9: '{{f3_email}}',
    J10: '{{f1_cnpj}}', L10: '{{f2_cnpj}}', N10: '{{f3_cnpj}}',
    B12: '{{item_n}}', C12: '{{item_descricao}}', H12: '{{item_quantidade}}', I12: '{{item_unidade}}',
    J12: '{{item_f1_unit}}', L12: '{{item_f2_unit}}', N12: '{{item_f3_unit}}',
    // fornecedor ausente = coluna em branco (nada de R$ 0,00), regra validada no caso Prumus
    K12: F('IF(J$6="","",H12*J12)'), M12: F('IF(L$6="","",H12*L12)'), O12: F('IF(N$6="","",H12*N12)'),
    J22: F('IF(J$6="","",SUM(K12:K21))'), L22: F('IF(L$6="","",SUM(M12:M21))'), N22: F('IF(N$6="","",SUM(O12:O21))'),
    J23: '{{f1_desconto}}', L23: '{{f2_desconto}}', N23: '{{f3_desconto}}',
    J24: '{{f1_frete}}', L24: '{{f2_frete}}', N24: '{{f3_frete}}',
    J25: F('IF(J$6="","",J22-J23+J24)'), L25: F('IF(L$6="","",L22-L23+L24)'), N25: F('IF(N$6="","",N22-N23+N24)'),
    J26: '{{f1_entrega}}', L26: '{{f2_entrega}}', N26: '{{f3_entrega}}',
    J27: '{{f1_pagamento}}', L27: '{{f2_pagamento}}', N27: '{{f3_pagamento}}',
    J28: '{{f1_observacao}}', L28: '{{f2_observacao}}', N28: '{{f3_observacao}}',
  };
  X.retag(zip, 'MAPA', tags);
  X.deleteRows(zip, 'MAPA', 13, 21);
  removerDesenhos(zip, 'xl/worksheets/sheet1.xml');
  limparMetadados(zip);
  fs.writeFileSync(path.join(OUT, 'mapa_cotacao.xlsx'), zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

// ---------------- Ordem de compra ----------------
{
  const zip = new PizZip(fs.readFileSync(path.join(ROOT, 'templates/oc_modelo.xlsx')));
  const tags = {
    D9: '{{cliente_nome}}', G9: '{{oc_numero}}', D10: '{{cliente_cnpj}}', D11: '{{cliente_endereco}}',
    D12: '{{cliente_inscricao_municipal}}', D13: '{{cliente_issqn}}', D14: '{{cliente_icms}}',
    G14: '{{data}}', // data de emissão fixa; =HOJE() mudava toda vez que o arquivo era aberto
    D15: '{{cliente_email_financeiro}}', D17: '{{empresa_razao_social}}', G17: '{{frete_modalidade}}',
    D18: '{{obra_endereco}}', D20: '{{obra_responsavel}}', D21: '{{obra_responsavel_contato}}',
    G20: '{{prazo_entrega}}', G21: '{{condicoes_pagamento}}',
    D23: '{{fornecedor_razao_social}}', G23: '{{controle_interno}}', D24: '{{fornecedor_endereco}}',
    D25: '{{fornecedor_cnpj}}', D26: '{{fornecedor_responsavel}}', G26: '{{prazo_entrega}}',
    D27: '{{fornecedor_contato}}', G27: '{{condicoes_pagamento}}',
    B32: '{{item_n}}', C32: '{{item_centro_custo}}', D32: '{{item_descricao}}', E32: '{{item_quantidade}}',
    F32: '{{item_unidade}}', G32: '{{item_valor_unitario}}',
    H40: '{{desconto}}', H42: '{{ipi}}', H44: '{{frete}}', H46: '{{outros}}', H48: '{{icms}}',
    B53: '{{observacao_fiscal}}',
    B57: '4) CONDIÇÃO DE PAGAMENTO:\n{{parcelas_texto}}',
    B60: F('"7) A construtora "&D17&" não se responsabiliza pelo pagamento e faturamento desta ordem de compra. A construtora é apenas a administradora da obra do CONTRATANTE "&D9&" - CNPJ: "&D10'),
  };
  X.retag(zip, 'OC001', tags);
  X.deleteRows(zip, 'OC001', 33, 36);
  // cabeçalho grafite com título branco; faixa e títulos de seção em cinza/branco (sem preto+dourado)
  recolorir(zip, { 6: 'FFFFFF', 8: 'FFFFFF', 11: '595959', 25: 'FFFFFF', 34: '595959', 36: '595959', 37: '595959', 38: '595959' }, { 2: ['262625', '262625'], 4: ['9D9FA2', 'B9B9B9'], 8: '262625' });
  limparMetadados(zip);
  fs.writeFileSync(path.join(OUT, 'ordem_compra.xlsx'), zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

// ---------------- Modelo de cronograma para importação ----------------
{
  const rows = [
    ['Código', 'Etapa', 'Início', 'Término', 'Custo (R$)', 'Ambientes (separe por ;)', 'Grupo'],
    ['01', 'Mobilização e proteções', '2027-01-04', '2027-01-08', 12000, 'Geral', 'Demolição'],
    ['02', 'Demolições', '2027-01-11', '2027-01-29', 38000, 'Sala; Cozinha; Banho social', 'Demolição'],
    ['03', 'Instalações elétricas e hidráulicas', '2027-02-01', '2027-02-26', 95000, 'Sala; Cozinha; Banho social', 'Instalações'],
  ];
  const bytes = X.makeSimpleXlsx([{ name: 'Cronograma', rows, widths: [9, 46, 13, 13, 15, 40, 16], styles: [0, 4, 2, 2, 3, 4, 0] }]);
  fs.writeFileSync(path.join(OUT, 'cronograma_importacao.xlsx'), Buffer.from(bytes));
}
console.log('modelos xlsx gerados em', OUT);
