/* Prompts de Suprimentos. Extração literal (nunca completar dado ausente) e equalização por escopo, não por preço. */
(function (root) {
  'use strict';
  const P = {};

  P.proposta = (texto) => `Você é comprador técnico de uma construtora. Abaixo está o texto extraído de uma proposta ou orçamento de fornecedor (PDF; colunas separadas por tabulação).

Extraia os dados exatamente como estão na proposta. Não calcule nem complete o que não estiver escrito: use null.

Regras:
- Itens: cada linha de serviço ou material com preço. Se a proposta só tiver preço global, crie um item com a descrição do escopo, unidade "vb" e quantidade 1.
- Descrição técnica completa do item, como está na proposta (não resuma).
- Números como número com ponto decimal (ex.: 18473.5). Datas em AAAA-MM-DD.
- "exclusoes": tudo o que a proposta diz que NÃO está incluso ou fica por conta do cliente/obra (ex.: drenos, elétrica, ART, andaime).
- "validade_dias": se a proposta disser "válida por N dias".

Responda somente com JSON neste formato:
{"fornecedor":{"razao_social":null,"nome_fantasia":null,"cnpj":null,"logradouro":null,"bairro":null,"cep":null,"cidade":null,"uf":null,"contato":null,"telefone":null,"email":null},
"proposta":{"numero":null,"data":null,"validade_data":null,"validade_dias":null,"prazo_execucao":null,"condicoes_pagamento":null,"frete":null,"impostos":null,"garantia":null},
"itens":[{"descricao":"...","unidade":"m²","quantidade":0,"preco_unitario":0,"preco_total":0}],
"subtotal":null,"desconto":null,"frete_valor":null,"total":null,"exclusoes":["..."],"observacoes":["..."]}

PROPOSTA:
<<<
${texto}
>>>`;

  const resumoProp = (f) => ({
    fornecedor: f.nome,
    itens: (f.extraido.itens || []).map((it, i) => ({ i, descricao: it.descricao, unidade: it.unidade, quantidade: it.quantidade, preco_unitario: it.preco_unitario })),
    prazo: f.extraido.proposta && f.extraido.proposta.prazo_execucao, validade: f.extraido.proposta && (f.extraido.proposta.validade_data || f.extraido.proposta.validade_dias),
    pagamento: f.extraido.proposta && f.extraido.proposta.condicoes_pagamento, frete: f.extraido.proposta && f.extraido.proposta.frete, impostos: f.extraido.proposta && f.extraido.proposta.impostos,
    exclusoes: f.extraido.exclusoes || [],
  });

  P.equalizar = (escopo, ref, outros) => `Você é engenheiro de suprimentos de uma construtora. Compare as propostas abaixo com a PROPOSTA DE REFERÊNCIA (a que está no escopo, quantidade e unidade corretos).

Objetivo: dizer se cada proposta está equalizada com a referência (cota a mesma coisa) e, se não estiver, listar o que ela tem de diferente.

Como comparar:
- Item a item, pelo significado técnico (não pela grafia): escopo e especificação, quantidade, unidade, itens ausentes ou a mais, exclusões (o que fica por conta da obra), prazo, validade, pagamento, frete e impostos.
- Preço diferente NÃO é divergência: é o que se quer comparar.
- Gravidade "bloqueante": muda o que está sendo comprado ou impede comparar o preço (item ausente, item a mais relevante, quantidade ou unidade diferente, especificação diferente, exclusão de escopo, impostos ou frete não inclusos quando a referência inclui).
- Gravidade "atencao": não muda o escopo mas precisa ser alinhado (prazo, validade vencida ou curta, pagamento, garantia).
- "descricao" é lida pelo próprio fornecedor: cite só a proposta dele e "o escopo solicitado". Nunca cite o nome de outro fornecedor nem diga que há outras propostas.
- "correspondencia": uma posição por item da referência, na mesma ordem; o valor é o índice "i" do item equivalente na proposta do fornecedor, ou null se não houver.
- "equalizado": true só se não houver nenhuma divergência "bloqueante".

Responda somente com JSON:
{"fornecedores":[{"indice":1,"equalizado":false,"divergencias":[{"tipo":"item_ausente","gravidade":"bloqueante","item_referencia":"...","na_proposta":"...","descricao":"..."}],"correspondencia":[0,null]}],"resumo":"..."}
Tipos aceitos: item_ausente, item_adicional, quantidade, unidade, especificacao, exclusao, prazo, validade, pagamento, impostos, frete, outro.

ESCOPO DA COTAÇÃO: ${escopo || '(não informado)'}

REFERÊNCIA:
${JSON.stringify(resumoProp(ref))}

${outros.map((o) => 'FORNECEDOR índice ' + o.indice + ':\n' + JSON.stringify(resumoProp(o.f))).join('\n\n')}`;

  root.PromptsSup = P;
})(window);
