# Plataforma de obra (genérica)

Dois apps publicados como artifacts do claude.ai. Funcionam para qualquer obra e qualquer empresa: os dados entram por arquivos, não por código.

| App | Quem usa | Instância |
|---|---|---|
| **Diário de Obra** (`dist/obra.html`) | construtora, equipe e cliente | 1 artifact por obra |
| **Suprimentos** (`dist/suprimentos.html`) | só a construtora | 1 artifact por empresa |

Um artifact por obra é decisão de segurança: as regras do banco separam por nível de acesso, não por pessoa. Com várias obras num artifact só, um cliente conseguiria ler a obra de outro.

## Diário de Obra
- **Configuração**: cronograma (PDF, XLSX ou CSV), planilha de custos (XLSX, CSV ou PDF) e projetos (PDF). O Claude propõe etapas, custo por etapa, ambientes e em quais ambientes cada etapa acontece. O engenheiro revisa tudo numa tela de revisão antes de gerar o painel.
- Cronograma no modelo `modelos/cronograma_importacao.xlsx` entra direto, sem IA.
- **Peso**: custo orçado da etapa (padrão quando há custos) ou dias úteis; dentro da etapa, dias úteis de cada serviço.
- **Painel**: previsto × executado, desvio em p.p., atraso em dias úteis e término projetado (Earned Schedule, ISO 21508:2018), velocímetro e curva S. Construtora e equipe veem também avanço por etapa e por ambiente, o que está atrasado, marcos e próximos 10 dias úteis.
- **Visão do cliente**: painel até a curva S + **Diário da obra** (o que foi feito no dia, quem esteve na obra, clima e fotos marcadas como visíveis).
- **Diário (equipe)**: abas Registro do dia · Fotos · Como o cliente vê. Ocorrências, observações e fotos internas ficam em `interno/` (o banco recusa ao cliente). Fotos comprimidas no navegador (1600 px, ~150 KB; miniatura 320 px), até 12 visíveis + 12 internas por dia, guardadas no banco porque anexos podem não ser servidos a quem é de fora da organização. PDF do dia com registro fotográfico.
- **Calendário**: feriados nacionais calculados (Páscoa por Meeus), Carnaval/Sexta Santa/Corpus opcionais e feriados municipais por cidade.
- **Papéis** (regra do banco, não só da tela): Editor configura; Colaborador lança avanço, preenche o diário e anexa fotos; Leitor (cliente) vê o painel até a curva S e o diário público, e não lê custos, ocorrências nem fotos internas.
- **Marca**: nenhuma no código. Nome da construtora e cor do app (índigo, azul, verde-azulado, grafite ou dourado) vêm do cadastro.

## Suprimentos
Quadro Kanban: **Em cotação → Aguardando fornecedor → Aguardando aprovação → OC emitida → Contrato → Concluídas**.

1. Cotação com até 3 propostas em PDF; escolhe-se a referência.
2. O Claude extrai itens e condições e compara escopo com a referência (não preço). Conferências fixas: soma dos itens × total, validade vencida, CNPJ com dígito inválido.
3. Divergência gera um PDF por fornecedor, sem citar concorrente. Sobe-se a versão revisada e a análise roda de novo (loop). Seguir com divergência exige justificativa registrada.
4. Equalizado: "posso gerar a planilha de orçamento?" → mapa de cotação.
5. Aprovação: só o dono do app (regra `aprovacoes` → `owner`). Aprovar emite a OC na hora e pergunta se precisa de contrato.
6. Contrato: ficha do fornecedor + conferência cruzada (razão social, total, parcelas, CNPJ, CPF, prazos) antes do .docx.

## Modelos com tags
Mapa, OC e contrato são preenchidos a partir de modelos com tags `{{nome}}`. A empresa baixa o modelo base, ajusta layout/logotipo/cláusulas mantendo as tags e envia o seu. Planilhas: a linha com tags `{{item_...}}` é repetida por item; fórmulas da linha devem apontar para a própria linha. Contrato: laços `{{#itens}}…{{/itens}}` (linha de tabela) e `{{#parcelas}}…{{/parcelas}}` (parágrafo). Lista completa de tags na tela Modelos.

O preenchimento edita o XML do arquivo (`lib/xlsx-engine.js`): logo, mesclagens e estilos ficam intactos, e as fórmulas são recalculadas com o valor em cache (visualizadores que não recalculam, como o app Arquivos do iPhone, mostram o número certo).

## Estrutura
```
lib/        avanco.js (calendário e avanço) · xlsx-engine.js · docs.js (contrato e extenso) · kit.js (interface) · ui.css
obra/       app.js · config.js · diario.js · prompts.js · index.src.html
suprimentos/ app.js · prompts.js · index.src.html
modelos/    modelos base neutros com tags (sem logotipo, sem cores de marca, sem dados pessoais nem metadados de autor)
test/       testes de ponta a ponta (Chromium + window.claude simulado) e geradores dos modelos
build.js    junta tudo em dist/*.html
```

## Build e testes
```
node apps/plataforma/build.js
LAB=<pasta com node_modules> OUT=<saída> node apps/plataforma/test/teste-obra.js         # 27 verificações
LAB=... OUT=... node apps/plataforma/test/teste-suprimentos.js                              # 19 verificações
SERV=<servicos.json> DIAS=<dias_uteis.json> node apps/plataforma/test/teste-avanco.js        # reproduz os marcos da Obra 44
```

## Publicação (capabilities)
- Diário de Obra: `db` com regras `[{"path":"","read":"view","write":"admin"},{"path":"medicoes","read":"view","write":"interact"},{"path":"diario","read":"view","write":"interact"},{"path":"miniaturas","read":"view","write":"interact"},{"path":"fotos","read":"view","write":"interact"},{"path":"interno","read":"interact","write":"interact"}]`, `user` (`profile`), `sample`, `downloads`.
- Suprimentos: `db` com regras `[{"path":"","read":"interact","write":"interact"},{"path":"aprovacoes","read":"interact","write":"owner"},{"path":"config","read":"interact","write":"admin"},{"path":"modelos","read":"interact","write":"admin"}]`, `user` (`profile`), `sample`, `downloads`.

## Segurança
- Este repositório é público: nenhum dado real de obra, cliente ou fornecedor entra aqui.
- Compartilhar o Diário com o cliente por convite de e-mail como Leitor, não por link público (o link público rebaixa editores de fora da organização).
- A IA roda na conta de quem usa a página; nenhuma chave de API no código.
