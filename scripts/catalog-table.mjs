// Prints the README catalog table: node scripts/catalog-table.mjs
import { CATALOG, TYPE_ALIASES } from '../src/catalog.js';

const roofs = (T) => (T.roof ? T.roof.map(([s]) => s).join(', ') : 'by era (house styles)');
const aliases = (k) => Object.entries(TYPE_ALIASES).filter(([, v]) => v === k).map(([a]) => a).slice(0, 5).join(', ');
console.log('| `type` | What you get | Roofs | Features | Also accepts |');
console.log('|---|---|---|---|---|');
for (const [k, T] of Object.entries(CATALOG)) {
  const feats = T.features.map((f) => f.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ');
  console.log(`| \`${k}\` | ${T.label}${T.note ? ` (${T.note})` : ''} | ${roofs(T)} | ${feats} | ${aliases(k)} |`);
}
