"""Gera modelos/contrato.docx com tags {{...}} a partir de templates/contrato_modelo.docx.

Troca run a run (cada marcador [..] do modelo original está num run só), então negrito e
fonte de cada trecho ficam como estavam. Dados pessoais do representante da empresa
(RG, CPF, estado civil) saem do arquivo e viram {{empresa_representante_qualificacao}}:
ficam só na configuração do app, com leitura restrita a editores.
"""
import copy
import os
import docx
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
SRC = os.path.join(ROOT, 'templates/contrato_modelo.docx')
OUT = os.path.join(ROOT, 'apps/plataforma/modelos/contrato.docx')

d = docx.Document(SRC)
P = d.paragraphs


def set_runs(p, texts):
    """Mantém o formato de cada run e troca só o texto, na mesma ordem."""
    assert len(p.runs) == len(texts), (p.text[:60], len(p.runs), len(texts))
    for r, t in zip(p.runs, texts):
        if t is not None:
            r.text = t


def replace_in_runs(p, mapping):
    for r in p.runs:
        t = r.text
        for a, b in mapping.items():
            t = t.replace(a, b)
        r.text = t


set_runs(P[0], ['Contrato nº: {{contrato_numero}} – {{tipo_intervencao}} {{obra_nome}}'])
set_runs(P[3], ['Nº {{contrato_numero}}'])
set_runs(P[5], [None, None, '{{empresa_razao_social}}',
                ', inscrita no CNPJ nº {{empresa_cnpj}}, com sede {{empresa_endereco_completo}}, representada legalmente por ',
                '{{empresa_representante}}', ', {{empresa_representante_qualificacao}}.'])
set_runs(P[7], [None, '{{fornecedor_razao_social}}, inscrita no CNPJ nº {{fornecedor_cnpj}}, com sede em {{fornecedor_logradouro}}, '
                'bairro {{fornecedor_bairro}}, CEP: {{fornecedor_cep}}, na cidade de {{fornecedor_cidade}}, no estado de {{fornecedor_uf}}, '
                'representada legalmente por {{fornecedor_representante}}, {{fornecedor_rep_nacionalidade}}, {{fornecedor_rep_estado_civil}}, '
                '{{fornecedor_rep_profissao}}, portador(a) da carteira de identidade nº {{fornecedor_rep_rg}}, inscrito(a) no CPF {{fornecedor_rep_cpf}}.'])
replace_in_runs(P[10], {'[DESCRIÇÃO RESUMIDA DO OBJETO / ESCOPO DOS SERVIÇOS]': '{{objeto}}',
                        '[NOME DO EMPREENDIMENTO/OBRA]': '{{obra_nome}}', '[ENDEREÇO COMPLETO DA OBRA]': '{{obra_endereco}}'})
set_runs(P[12], [None, '{{vigencia_inicio}}', None, '{{vigencia_termino}}', None])
set_runs(P[23], [None, '{{valor_total}}', None, '{{valor_total_extenso}}', None])
set_runs(P[27], [None, '{{valor_total}} ({{valor_total_extenso}})', None])
set_runs(P[36], [None, '{{execucao_inicio}}', None, '{{execucao_termino}}', None])
replace_in_runs(P[143], {'comarca de Belo Horizonte - MG': 'comarca de {{foro}}'})
set_runs(P[145], ['{{cidade_assinatura}}, {{data_assinatura_extenso}}.'])
set_runs(P[148], ['{{empresa_razao_social}}'])
set_runs(P[149], ['CNPJ: {{empresa_cnpj}}'])
set_runs(P[150], ['P.p/ {{empresa_representante}}'])
set_runs(P[154], ['{{fornecedor_razao_social}}'])
set_runs(P[155], ['CNPJ: {{fornecedor_cnpj}}'])
replace_in_runs(P[170], {'KASAP Engenharia e Consultoria Ltda.': '{{empresa_razao_social}}'})

# Parcelas: as 3 alíneas fixas viram um laço (uma alínea por parcela combinada na ficha).
set_runs(P[28], ['{{#parcelas}}', '', ''])
set_runs(P[29], ['{{letra}}. {{ordinal}} parcela no valor de ', '{{valor}}', ' ({{valor_extenso}}), {{condicao}}'])
set_runs(P[30], ['{{/parcelas}}', '', ''])


# Demonstrativo: tabela real do Word no lugar do "[Inserir aqui a imagem ...]".
def borders(tbl):
    tblPr = tbl._tbl.tblPr
    b = OxmlElement('w:tblBorders')
    for side in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        e = OxmlElement(f'w:{side}')
        e.set(qn('w:val'), 'single'); e.set(qn('w:sz'), '4'); e.set(qn('w:space'), '0'); e.set(qn('w:color'), '808080')
        b.append(e)
    tblPr.append(b)


def shade(cell, color):
    tcPr = cell._tc.get_or_add_tcPr()
    s = OxmlElement('w:shd'); s.set(qn('w:val'), 'clear'); s.set(qn('w:color'), 'auto'); s.set(qn('w:fill'), color)
    tcPr.append(s)


base_run = P[23].runs[0]
font_name = base_run.font.name
font_size = base_run.font.size
heads = ['Item', 'Descrição', 'Un.', 'Qtd.', 'Valor unit.', 'Valor total']
row_tags = ['{{#itens}}{{n}}', '{{descricao}}', '{{unidade}}', '{{quantidade}}', '{{valor_unitario}}', '{{valor_total}}{{/itens}}']
tbl = d.add_table(rows=3, cols=6)
borders(tbl)
widths = [docx.shared.Cm(1.1), docx.shared.Cm(8.2), docx.shared.Cm(1.3), docx.shared.Cm(1.6), docx.shared.Cm(2.4), docx.shared.Cm(2.6)]
for ri, vals in enumerate([heads, row_tags, ['', 'Total', '', '', '', '{{valor_total_contrato}}']]):
    for ci, v in enumerate(vals):
        c = tbl.cell(ri, ci)
        c.width = widths[ci]
        p = c.paragraphs[0]
        run = p.add_run(v)
        run.font.size = docx.shared.Pt(9)
        if font_name:
            run.font.name = font_name
        if ri != 1:
            run.bold = True
        if ci >= 2:
            p.alignment = 2  # direita
        if ri == 0:
            shade(c, 'E7E6E6')
tbl.autofit = False
# A grade (w:tblGrid) é o que Word/LibreOffice usam para a largura real das colunas.
for gc, w in zip(tbl._tbl.tblGrid.findall(qn('w:gridCol')), widths):
    gc.set(qn('w:w'), str(int(w.twips)))
tblW = tbl._tbl.tblPr.find(qn('w:tblW'))
if tblW is None:
    tblW = OxmlElement('w:tblW'); tbl._tbl.tblPr.append(tblW)
tblW.set(qn('w:type'), 'dxa'); tblW.set(qn('w:w'), str(int(sum(w.twips for w in widths))))
layout = OxmlElement('w:tblLayout'); layout.set(qn('w:type'), 'fixed'); tbl._tbl.tblPr.append(layout)
P[24]._p.addnext(tbl._tbl)
set_runs(P[24], ['O demonstrativo abaixo integra este contrato e reproduz os itens da Ordem de Compra {{oc_numero}}:'])

cp = d.core_properties
cp.author = 'Modelo base'; cp.last_modified_by = 'Modelo base'; cp.comments = ''
d.save(OUT)
print('ok', OUT)
