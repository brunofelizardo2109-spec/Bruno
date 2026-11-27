/* Prompts do Diário de Obra. Cada um pede só JSON e proíbe inventar dado ausente. */
(function (root) {
  'use strict';
  const GRUPOS = ['Mobilização', 'Demolição', 'Instalações', 'Civil', 'Impermeabilização', 'Esquadrias', 'Forro', 'Revestimentos', 'Pintura', 'Marcenaria', 'Inst. finais', 'Piso', 'Limpeza', 'Outros'];
  const P = { GRUPOS };

  P.cronograma = (texto) => `Você é engenheiro de planejamento de obras. Abaixo está o conteúdo de um cronograma de obra (texto extraído de PDF ou planilha; colunas separadas por tabulação).

Tarefa: extrair as ETAPAS executivas da obra.

Regras:
- Uma etapa é um pacote de serviço com início e término (ex.: "Demolições", "Forro de gesso"). Ignore a linha-resumo do projeto inteiro e títulos de grupo que só somam as tarefas abaixo deles, a menos que não haja tarefas abaixo.
- Tarefa com duração zero é marco: vai em "marcos", não em "etapas".
- Datas em AAAA-MM-DD. Converta dd/mm/aaaa, dd/mm/aa ou nomes de mês. Se faltar o ano, deduza pela sequência das datas. Nunca invente data: se não houver, use null e explique em "avisos".
- "codigo": a numeração do cronograma (EDT/ID) se houver; senão numere "01", "02", ...
- "grupo": um destes: ${GRUPOS.join(', ')}.
- Mantenha o nome da etapa como está no cronograma.

Responda somente com JSON neste formato:
{"obra":{"nome":null,"inicio":"AAAA-MM-DD","termino":"AAAA-MM-DD"},"etapas":[{"codigo":"01","nome":"...","grupo":"...","inicio":"AAAA-MM-DD","termino":"AAAA-MM-DD"}],"marcos":[{"nome":"...","data":"AAAA-MM-DD"}],"avisos":["..."]}

CRONOGRAMA:
<<<
${texto}
>>>`;

  P.custos = (etapas, planilha) => `Você é orçamentista de obras. Abaixo estão (1) as etapas do cronograma e (2) a planilha de custos da obra (uma linha por linha da planilha; a primeira coluna é o número da linha; colunas separadas por tabulação).

Tarefa: somar o custo da planilha por etapa do cronograma.

Regras:
- Use um único nível da planilha: se houver subtotais por grupo e itens detalhados, some os itens OU os subtotais, nunca os dois. Diga qual usou em "criterio".
- Cada item vai para a etapa que o executa (ex.: "gesso acartonado" vai para "Forro de gesso"; "porcelanato" vai para "Revestimentos"). Se um item serve a várias etapas, reparta e explique em "avisos".
- Itens que não cabem em nenhuma etapa (taxas, administração, BDI, projetos, seguros) vão em "sem_etapa".
- "total_planilha" é o total geral que a própria planilha declara, para conferência; null se não houver.
- Valores em reais como número (ex.: 18473.5), sem texto.
- "trechos": para cada etapa, até 6 descrições curtas dos itens que você somou nela (servem para saber em quais ambientes a etapa acontece).

Responda somente com JSON:
{"criterio":"...","total_planilha":null,"etapas":[{"codigo":"01","custo":0,"trechos":["..."]}],"sem_etapa":[{"descricao":"...","valor":0}],"avisos":["..."]}

ETAPAS:
${JSON.stringify(etapas.map((e) => ({ codigo: e.codigo, nome: e.nome })))}

PLANILHA:
<<<
${planilha}
>>>`;

  P.ambientes = (texto, comImagens) => `Você é arquiteto. ${comImagens ? 'As imagens anexadas são pranchas do projeto da obra. ' : ''}Abaixo está o texto extraído das pranchas de projeto (nomes de ambientes, áreas, legendas, notas).

Tarefa: listar os AMBIENTES do imóvel que a obra vai tocar.

Regras:
- Nome do ambiente como aparece no projeto, padronizado com inicial maiúscula (ex.: "Banho master", "Sala de estar"). Junte variações de grafia; não repita.
- "tipo": "molhado" (banheiros, lavabo, cozinha, área de serviço), "seco", "externo" (varanda, terraço), "servico" (dependências) ou "circulacao".
- "area_m2" quando a prancha informar; senão null.
- Ignore carimbo, cotas, legendas de material e notas gerais.

Responda somente com JSON:
{"ambientes":[{"nome":"...","tipo":"seco","area_m2":null}],"avisos":["..."]}

TEXTO DAS PRANCHAS:
<<<
${texto}
>>>`;

  P.matriz = (etapas, ambientes, trechos) => `Você é engenheiro residente de obra. Para cada etapa do cronograma, diga em quais ambientes ela acontece.

Regras:
- Etapas gerais (mobilização, proteção, canteiro, quadros elétricos, limpeza final, ART) acontecem só em "Geral".
- Impermeabilização: só ambientes molhados ou externos, salvo se o orçamento indicar outros.
- Hidráulica, louças e metais: só ambientes molhados. Elétrica, pintura e forro: em geral todos os ambientes internos.
- Use os trechos do orçamento para decidir (ex.: se o orçamento só cita bancada da cozinha, a etapa de bancadas acontece só na cozinha).
- Use exatamente os nomes de ambiente da lista. Na dúvida, inclua o ambiente e registre em "avisos": o engenheiro vai revisar.

Responda somente com JSON:
{"matriz":[{"codigo":"01","ambientes":["Geral"]}],"avisos":["..."]}

ETAPAS:
${JSON.stringify(etapas.map((e) => ({ codigo: e.codigo, nome: e.nome, grupo: e.grupo })))}

AMBIENTES:
${JSON.stringify(['Geral'].concat(ambientes.map((a) => a.nome + ' (' + (a.tipo || '?') + ')')))}

TRECHOS DO ORÇAMENTO POR ETAPA:
${JSON.stringify(trechos || {})}`;

  root.PromptsObra = P;
})(window);
