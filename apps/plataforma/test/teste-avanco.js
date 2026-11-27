// Validação do motor genérico contra o modelo validado da Obra 44 (painel atual).
const fs = require('fs');
const A = require('../lib/avanco.js');
const S = JSON.parse(fs.readFileSync(process.env.SERV)).rows;
const D = JSON.parse(fs.readFileSync(process.env.DIAS)).rows;
const fer = A.feriadosPeriodo('2026-11-30', '2027-12-31', {}, A.PRESETS['Belo Horizonte/MG']);
const dias = A.diasUteis('2026-11-30', '2027-09-01', fer);
const ref = D.map((r) => r.data);
const igual = dias.length === ref.length && dias.every((d, i) => d === ref[i]);
console.log('calendário idêntico ao da Obra 44:', igual, dias.length, 'dias úteis');
const m = A.criar({ inicio: '2026-11-30', termino: '2027-07-30', feriados: fer, servicos: S.map((s) => ({ ...s, peso: s.peso_pct })) });
console.log('duração planejada (dias úteis):', m.PD);
const esperado = [[25, 12.4], [49, 24.8], [79, 41.6], [128, 80.7], [157, 95.0], [167, 100]];
const c = m.curva('2026-11-29');
let ok = true;
for (const [k, v] of esperado) { const p = c[k - 1]; const r = Math.round(p.previsto * 10) / 10; if (r !== v) ok = false; console.log('marco', p.data, 'previsto', r.toFixed(1) + '%', 'esperado', v.toFixed(1) + '%', r === v ? 'OK' : 'DIVERGE'); }
// Earned Schedule com medições fictícias: tudo em dia até 06/01, depois parado 10 dias úteis
const meds = [{ data: '2027-01-06', criado_em: 'x', valores: Object.fromEntries(m.servicos.map((s) => [s.id, Math.round(m.prevFrac(s, '2027-01-06') * 100)])) }];
const e = m.estado('2027-01-20');
const e2 = A.criar({ inicio: '2026-11-30', termino: '2027-07-30', feriados: fer, servicos: S.map((s) => ({ ...s, peso: s.peso_pct })), medicoes: meds }).estado('2027-01-20');
console.log('sem medição em 20/01: previsto', e.previsto.toFixed(1), 'executado', e.executado.toFixed(1), e.situacao);
console.log('obra parada desde 06/01, vista em 20/01: previsto', e2.previsto.toFixed(1), 'executado', e2.executado.toFixed(1), 'situação', e2.situacao,
  '| AT', e2.at, 'ES', e2.es.toFixed(1), 'atraso', e2.atrasoDias.toFixed(1), 'du | SPI(t)', e2.spi.toFixed(2), '| término projetado', e2.terminoProjetado);
console.log(ok && igual ? 'VALIDAÇÃO OK' : 'VALIDAÇÃO FALHOU');
