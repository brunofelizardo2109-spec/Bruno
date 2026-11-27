// Teste ponta a ponta dos modelos: preenche com dados FICTÍCIOS e grava em OUT.
const fs = require('fs');
const path = require('path');
global.PizZip = require('pizzip');
const X = require('../lib/xlsx-engine.js');
const D = require('../lib/docs.js');
const M = path.resolve(__dirname, '../modelos');
const OUT = process.env.OUT;

const itens = [
  { descricao: 'Proteção de piso com papelão ondulado e lona (FICTÍCIO)', unidade: 'm²', quantidade: 210, f1_unit: 18.5, f2_unit: 21, f3_unit: 19.9 },
  { descricao: 'Proteção de bancadas e louças com manta e MDF 6 mm', unidade: 'vb', quantidade: 1, f1_unit: 1450, f2_unit: 1300, f3_unit: 1500 },
  { descricao: 'Manutenção mensal da proteção (reposição e limpeza)', unidade: 'mês', quantidade: 8, f1_unit: 640, f2_unit: 700, f3_unit: 610 },
  { descricao: 'Retirada e descarte da proteção ao final da obra', unidade: 'vb', quantidade: 1, f1_unit: 900, f2_unit: 850, f3_unit: 1000 },
];
const base = {
  empresa_razao_social: 'CONSTRUTORA EXEMPLO LTDA (FICTÍCIO)', cotacao_numero: '020', cotacao_nome: 'Proteção de piso',
  data: '27/11/2026', comprador: 'Comprador Teste', solicitante: 'Engenharia', obra_nome: 'Obra Teste', obra_endereco: 'Rua Fictícia, 100 – Centro',
};
// 3 fornecedores
const m3 = X.fillTemplate(fs.readFileSync(path.join(M, 'mapa_cotacao.xlsx')), Object.assign({}, base, {
  f1_nome: 'Fornecedor A', f2_nome: 'Fornecedor B', f3_nome: 'Fornecedor C', f1_cnpj: '00.000.000/0001-00',
  f1_desconto: 0, f2_desconto: 150, f3_desconto: 0, f1_frete: 0, f2_frete: 0, f3_frete: 120,
  f1_entrega: '5 dias', f2_entrega: '7 dias', f3_entrega: '5 dias',
  f1_pagamento: '30 dias', f2_pagamento: '50% + 50%', f3_pagamento: 'Mensal', f1_observacao: '1ª parcela R$ 1.000,00 em 05/12/2026',
  itens,
}));
fs.writeFileSync(path.join(OUT, 'mapa3.xlsx'), m3.bytes);
console.log('mapa3', JSON.stringify(m3.report));
// 1 fornecedor: colunas 2 e 3 devem sair em branco
const m1 = X.fillTemplate(fs.readFileSync(path.join(M, 'mapa_cotacao.xlsx')), Object.assign({}, base, {
  f1_nome: 'Fornecedor Único', f1_desconto: 0, f1_frete: 0, f1_pagamento: 'Mensal', itens: [itens[0]],
}));
fs.writeFileSync(path.join(OUT, 'mapa1.xlsx'), m1.bytes);
console.log('mapa1', JSON.stringify(m1.report));
// OC
const oc = X.fillTemplate(fs.readFileSync(path.join(M, 'ordem_compra.xlsx')), {
  cliente_nome: 'Cliente Teste (FICTÍCIO)', oc_numero: '021', cliente_cnpj: '11.111.111/0001-11', cliente_endereco: 'Rua Fictícia, 100',
  cliente_inscricao_municipal: '—', cliente_issqn: 'Não retido', cliente_icms: 'Isento', data: '27/11/2026', cliente_email_financeiro: 'financeiro@exemplo.com',
  empresa_razao_social: 'CONSTRUTORA EXEMPLO LTDA', frete_modalidade: 'CIF (FORNECEDOR)', obra_endereco: 'Rua Fictícia, 100',
  obra_responsavel: 'Mestre de obras', obra_responsavel_contato: '(31) 90000-0000', prazo_entrega: '5 dias', condicoes_pagamento: 'Mensal',
  fornecedor_razao_social: 'Fornecedor A', controle_interno: 'Cotação 020', fornecedor_endereco: '(pendente — ficha do fornecedor)',
  fornecedor_cnpj: '(pendente — ficha do fornecedor)', fornecedor_responsavel: '(pendente — ficha do fornecedor)', fornecedor_contato: '(pendente — ficha do fornecedor)',
  desconto: 0, ipi: 0, frete: 0, outros: 0, icms: 0,
  parcelas_texto: '1ª PARCELA - R$ 2.500,00 - 05/12/2026\n2ª PARCELA - R$ 2.500,00 - 05/01/2027',
  itens: itens.slice(0, 3).map((i) => ({ centro_custo: '01.02', descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valor_unitario: i.f1_unit })),
}, { sheetName: 'OC021' });
fs.writeFileSync(path.join(OUT, 'oc.xlsx'), oc.bytes);
console.log('oc', JSON.stringify(oc.report));
// Contrato
const tot = itens.reduce((s, i) => s + i.quantidade * i.f1_unit, 0);
const ct = D.fillDocx(fs.readFileSync(path.join(M, 'contrato.docx')), {
  contrato_numero: 'EX021/2026', tipo_intervencao: 'Proteção de piso', obra_nome: 'Obra Teste', obra_endereco: 'Rua Fictícia, 100',
  empresa_razao_social: 'CONSTRUTORA EXEMPLO LTDA', empresa_cnpj: '00.000.000/0001-00', empresa_endereco_completo: 'na Rua Exemplo, 1, Centro, Cidade/UF',
  empresa_representante: 'REPRESENTANTE TESTE', empresa_representante_qualificacao: 'brasileiro, engenheiro civil (FICTÍCIO)',
  fornecedor_razao_social: 'Fornecedor A', fornecedor_cnpj: '22.222.222/0001-22', fornecedor_logradouro: 'Rua B, 2', fornecedor_bairro: 'Bairro',
  fornecedor_cep: '30.000-000', fornecedor_cidade: 'Belo Horizonte', fornecedor_uf: 'MG', fornecedor_representante: 'Fulano', fornecedor_rep_nacionalidade: 'brasileiro',
  fornecedor_rep_estado_civil: 'casado', fornecedor_rep_profissao: 'empresário', fornecedor_rep_rg: 'MG-00.000.000', fornecedor_rep_cpf: '000.000.000-00',
  objeto: 'fornecimento e manutenção da proteção de piso', vigencia_inicio: '30/11/2026', vigencia_termino: '30/07/2027',
  valor_total: D.brl(tot), valor_total_extenso: D.extenso(tot), valor_total_contrato: D.brl(tot), oc_numero: '021',
  execucao_inicio: '30/11/2026', execucao_termino: '30/07/2027', foro: 'Belo Horizonte - MG', cidade_assinatura: 'Belo Horizonte', data_assinatura_extenso: D.dataExtenso('2026-11-27'),
  parcelas: [
    { letra: 'a', ordinal: D.ordinal(1), valor: D.brl(2000), valor_extenso: D.extenso(2000), condicao: 'a ser paga em 05/12/2026.' },
    { letra: 'b', ordinal: D.ordinal(2), valor: D.brl(tot - 2000), valor_extenso: D.extenso(tot - 2000), condicao: 'a ser paga na entrega.' },
  ],
  itens: itens.map((i, k) => ({ n: k + 1, descricao: i.descricao, unidade: i.unidade, quantidade: D.num(i.quantidade, i.quantidade % 1 ? 2 : 0), valor_unitario: D.brl(i.f1_unit), valor_total: D.brl(i.quantidade * i.f1_unit) })),
});
fs.writeFileSync(path.join(OUT, 'contrato.docx'), ct.bytes);
console.log('contrato', JSON.stringify(ct.report), 'total', tot);
