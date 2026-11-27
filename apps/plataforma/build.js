// Monta os apps em um HTML único cada (o artifact publica um arquivo só).
// Uso: node apps/plataforma/build.js  →  apps/plataforma/dist/{obra,suprimentos}.html
const fs = require('fs');
const path = require('path');
const ROOT = __dirname;
function build(src, out) {
  const dir = path.dirname(src);
  let html = fs.readFileSync(src, 'utf8');
  html = html.replace(/\/\*@inline ([^*]+)\*\//g, (_, rel) => {
    const p = path.resolve(dir, rel.trim());
    const txt = fs.readFileSync(p, 'utf8');
    if (/<\/script/i.test(txt) && p.endsWith('.js')) throw new Error('</script dentro de ' + p);
    return txt;
  });
  html = html.replace(/\/\*@modelos\*\//g, () => {
    const m = {};
    for (const f of ['mapa_cotacao.xlsx', 'ordem_compra.xlsx', 'contrato.docx']) m[f] = fs.readFileSync(path.join(ROOT, 'modelos', f)).toString('base64');
    return 'window.MODELOS_PADRAO = ' + JSON.stringify(m) + ';';
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log(out, Math.round(html.length / 1024) + ' KB');
}
build(path.join(ROOT, 'obra/index.src.html'), path.join(ROOT, 'dist/obra.html'));
if (fs.existsSync(path.join(ROOT, 'suprimentos/index.src.html'))) build(path.join(ROOT, 'suprimentos/index.src.html'), path.join(ROOT, 'dist/suprimentos.html'));
