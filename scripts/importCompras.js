/**
 * Importación de compras a MongoDB (Precios de Compra): CompraItem, CompraPareto y CompraRoc.
 * Fuente: "EBC COMPRAS SPRING ODOO.xlsx" (hojas ITEMS, BASE_PARETO y ROC). Trae el histórico de Spring
 * (hasta 31/10/2026) más las recepciones de compra de Odoo (desde 01/11/2026); la columna FUENTE de ROC
 * indica el origen. Reemplaza al antiguo "EBC COMPRAS HISTORICAS.xlsx" (no cargar los dos: duplicaría).
 *
 *   node scripts/importCompras.js [ruta_excel] [--dry]
 *
 * El ITEM se guarda como TEXTO: Odoo trae productos con varios códigos ("100, 8114") o con código
 * alfanumérico ("01-002", "ODOO-123"). Las hojas se identifican por su cabecera (no por nombre) y se leen
 * en streaming (exceljs no puede abrir este libro de forma normal por sus tablas).
 * ROC (compras): solo se cargan las últimas SEMANAS_ROC (6) semanas, la actual incluida (de lunes);
 * no se guarda más historia en MongoDB. ITEMS y BASE_PARETO se cargan completos.
 * Solo reemplaza cada colección si el Excel trae filas válidas.
 */
require('dotenv').config();
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']); // Google DNS — evita bloqueo SRV del router
const mongoose = require('mongoose');
const ExcelJS  = require('exceljs');

const CompraItem   = require('../models/CompraItem');
const CompraPareto = require('../models/CompraPareto');
const CompraRoc    = require('../models/CompraRoc');

const DRY = process.argv.includes('--dry');
const FILE_PATH = process.argv.slice(2).find(a => !a.startsWith('--'))
  || 'C:/Users/CORP.PROCESOS/Box/EBC/EBC AI/EBC AI BASES/EBC COMPRAS/EBC COMPRAS SPRING ODOO.xlsx';
const BATCH = 5000;
const SEMANAS_ROC = 6;   // semanas de compras (ROC) que se guardan en MongoDB

/** Lunes de hace (n-1) semanas, a medianoche UTC (las fechas del Excel son el día calendario de Lima). */
function desdeSemanas(n) {
  const hoy = new Date(new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10) + 'T00:00:00Z');   // hoy en Lima
  hoy.setUTCDate(hoy.getUTCDate() - ((hoy.getUTCDay() || 7) - 1) - (n - 1) * 7);
  return hoy;
}

const cv  = v => (v && typeof v === 'object' && !(v instanceof Date) ? (v.result ?? v.text ?? (v.richText ? v.richText.map(t => t.text).join('') : '')) : v);
const str = v => { const x = cv(v); return x == null ? '' : String(x).trim(); };
const num = v => { const n = Number(cv(v)); return Number.isFinite(n) ? n : 0; };
const fechaDe = v => {
  const x = cv(v);
  if (x instanceof Date) return isNaN(x) ? null : x;
  if (typeof x === 'number') return new Date(Date.UTC(1899, 11, 30) + Math.round(x) * 86400000); // serial de Excel
  if (x) { const d = new Date(x); return isNaN(d) ? null : d; }
  return null;
};

async function leerHojas() {
  const items = [], pareto = [], roc = [];
  const desde = desdeSemanas(SEMANAS_ROC);
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(FILE_PATH, { sharedStrings: 'cache', hyperlinks: 'ignore', worksheets: 'emit', styles: 'ignore' });
  for await (const ws of reader) {
    let tipo = null;
    for await (const row of ws) {
      const v = row.values; // base 1
      if (row.number === 1) {
        const h = [1, 2, 3, 4].map(i => str(v[i]).toUpperCase());
        if (h[0] === 'ITEM' && h[1] === 'NOMBRE' && h[2] === 'GRUPO_COMPRA') tipo = 'items';
        else if (h[0] === 'OPERACION' && h[1] === 'ITEM' && h[2] === 'BASE_PARETO') tipo = 'pareto';
        else if (h[0] === 'SOCIEDAD' && h[1] === 'OPERACION' && h[3] === 'ITEM') tipo = 'roc';
        if (!tipo) break; // hoja que no interesa (PARAMETROS, CAMBIOS_VS_SPRING, ...)
        continue;
      }
      if (tipo === 'items') {
        const item = str(v[1]); if (!item) continue;
        items.push({ item, nombre: str(v[2]), grupoCompra: str(v[3]), grupo: str(v[4]), grupoFamilia: str(v[5]) });
      } else if (tipo === 'pareto') {
        const operacion = str(v[1]), item = str(v[2]); if (!operacion || !item) continue;
        pareto.push({ operacion, item, basePareto: num(v[3]) });
      } else if (tipo === 'roc') {
        const sociedad = str(v[1]), item = str(v[4]), fecha = fechaDe(v[5]);
        if (!sociedad || !item || !fecha || fecha < desde) continue;   // solo las últimas SEMANAS_ROC semanas
        roc.push({ sociedad, operacion: str(v[2]), almacen: str(v[3]), item, fecha, importe: num(v[6]), cantidad: num(v[7]) });
      }
    }
  }
  return { items, pareto, roc };
}

async function reemplazar(Modelo, nombre, docs, existente) {
  if (!docs.length) { console.log(`  ⚠ ${nombre}: el Excel no trae filas — se conservan ${existente} registros existentes.`); return; }
  await Modelo.deleteMany({});
  for (let i = 0; i < docs.length; i += BATCH) {
    await Modelo.insertMany(docs.slice(i, i + BATCH), { ordered: false });
    process.stdout.write(`\r  ${nombre}: ${Math.min(i + BATCH, docs.length).toLocaleString()} / ${docs.length.toLocaleString()}`);
  }
  console.log(`\n  ✓ ${nombre}: ${docs.length.toLocaleString()} registros.`);
}

(async () => {
  console.log('Leyendo', FILE_PATH);
  let { items, pareto, roc } = await leerHojas();
  // Duplicados por llave única
  items  = [...new Map(items.map(i => [i.item, i])).values()];
  pareto = [...new Map(pareto.map(p => [p.operacion + '|' + p.item, p])).values()];
  console.log(`ITEMS: ${items.length} · BASE_PARETO: ${pareto.length} · ROC (desde ${desdeSemanas(SEMANAS_ROC).toISOString().slice(0, 10)}, ${SEMANAS_ROC} semanas): ${roc.length}`);
  if (roc.length) {
    let mn = Infinity, mx = -Infinity;
    for (const r of roc) { const t = +r.fecha; if (t < mn) mn = t; if (t > mx) mx = t; }
    console.log(`ROC fechas: ${new Date(mn).toISOString().slice(0, 10)} → ${new Date(mx).toISOString().slice(0, 10)} · importe ${Math.round(roc.reduce((s, r) => s + r.importe, 0)).toLocaleString()}`);
  }
  if (DRY) { console.log('DRY RUN: no se escribe en MongoDB.'); return; }
  await mongoose.connect(process.env.MONGODB_URI);
  await reemplazar(CompraItem,   'Items',  items,  await CompraItem.countDocuments());
  await reemplazar(CompraPareto, 'Pareto', pareto, await CompraPareto.countDocuments());
  await reemplazar(CompraRoc,    'ROC',    roc,    await CompraRoc.countDocuments());
  await mongoose.disconnect();
  console.log('✅ Importación completada.');
})().catch(e => { console.error('❌ Error:', e.message); process.exit(1); });
