/**
 * Pronóstico de venta desde el FCI de Odoo → VentaPronostico (fuente 'FCI'), para el comparativo
 * "Real vs Pronóstico" de la Consulta de Ventas. Solo lectura en Odoo.
 *
 * Por local y semana toma la venta estimada (bruta, S/) de la Estimación de clientes del FCI
 * (ersac_fci.customers_estimate, "CDLAO / EC / W 51 / 2026"), la misma cifra que el "Total de venta
 * proyectado" de la Estimación de ventas. Qué estimación vale:
 *   1. la que usa la Estimación de ventas validada de esa semana (la que siguió el FCI);
 *   2. si no hay, la Estimación de clientes validada con venta > 0 más reciente.
 * Borradores y anuladas no cuentan. La venta por canal sale de la fila "Venta estimada (S/)" de su
 * tabla resumen y los clientes por canal de "Clientes por canal".
 *
 * Desde la semana PRIMER_PERIODO_FCI (202645) el pronóstico es el del FCI; las semanas anteriores
 * siguen siendo las del Excel EBC PRONOSTICO VENTAS.xlsx (scripts/importVentas.js).
 *
 * Corre en CORPSERV (la clave de Odoo está en el Administrador de credenciales de Windows), en
 * sync-master.bat (sync-pronostico-fci.bat).
 *
 * Uso:
 *   node scripts/syncPronosticoFci.js             reemplaza el pronóstico FCI en MongoDB
 *   node scripts/syncPronosticoFci.js --simular   muestra lo que cargaría; no escribe nada
 */
require('dotenv').config({ quiet: true });
require('dns').setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');
const OdooClient = require('../utils/odooClient');
const VentaPronostico = require('../models/VentaPronostico');
const VentaDiaria = require('../models/VentaDiaria');

const SIMULAR = process.argv.includes('--simular');
const { PRIMER_PERIODO_FCI } = VentaPronostico;
// Almacén Odoo → operación de la app (los que no están aquí usan el mismo código), igual que syncKardexOdoo.
const OPERACION_DE_ALMACEN = { PTAFK: 'PLANTA', GBPTA: 'GBPLANTA', GBGLF: 'GBGOL', GBFDR: 'GBCFR' };
// Canal del FCI → canal de la venta real de la app.
const CANAL_DE_FCI = { LLEVAR: 'PARA LLEVAR' };
const canalApp = c => CANAL_DE_FCI[c] || c;

const texto = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
const numero = s => Number(String(s).replace(/,/g, '')) || 0;

// Tabla resumen: fila "Local \ Canal" (canales... Total) y fila "Venta estimada (S/)".
function ventaPorCanal(html) {
  const filas = [...String(html || '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(m => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(x => texto(x[1])));
  const cab = filas.find(f => f.some(c => /Canal/.test(c)));
  const venta = filas.find(f => f.some(c => /Venta estimada/.test(c)));
  if (!cab || !venta) return null;
  const iCab = cab.findIndex(c => /Canal/.test(c)), iVen = venta.findIndex(c => /Venta estimada/.test(c));
  const canales = cab.slice(iCab + 1), montos = venta.slice(iVen + 1).map(numero);
  if (canales.length !== montos.length || canales[canales.length - 1] !== 'Total') return null;
  const out = {};
  canales.slice(0, -1).forEach((c, i) => { out[c] = montos[i]; });
  return { canales: out, total: montos[montos.length - 1] };
}
// "DELIVERY: 970 | EN EL LOCAL: 1878" → { DELIVERY: 970, 'EN EL LOCAL': 1878 }
function clientesPorCanal(s) {
  const out = {};
  String(s || '').split('|').forEach(p => { const m = p.match(/^\s*(.+?)\s*:\s*([\d.,]+)\s*$/); if (m) out[m[1]] = numero(m[2]); });
  return out;
}

(async () => {
  console.log(`Pronóstico de venta desde el FCI de Odoo${SIMULAR ? ' — SIMULACIÓN (no escribe nada)' : ''}`);
  await mongoose.connect(process.env.MONGODB_URI);
  const odoo = await OdooClient.conectar();

  const operaciones = await VentaDiaria.distinct('operacion');
  const almacenes = new Map((await odoo.searchRead('stock.warehouse', [], ['code']))
    .map(w => [w.id, OPERACION_DE_ALMACEN[w.code] || w.code]));

  const ventas = await odoo.searchRead('ersac_fci.sales_estimate', [['state', '=', 'confirmed']],
    ['warehouse_id', 'year', 'week_number', 'customers_estimate_id']);
  const clientes = await odoo.searchRead('ersac_fci.customers_estimate', [['state', '=', 'confirmed']],
    ['name', 'warehouse_id', 'year', 'week_number', 'total_sales_estimated', 'customers_by_channel', 'summary_table_html']);
  const porId = new Map(clientes.map(c => [c.id, c]));

  // Una estimación por local+semana: la de la Estimación de ventas validada (la más reciente), si no la última con venta.
  const elegida = new Map();
  const clave = r => `${r.warehouse_id[0]}|${r.year}|${r.week_number}`;
  clientes.sort((a, b) => a.id - b.id).forEach(ec => { if (ec.total_sales_estimated > 0) elegida.set(clave(ec), ec); });
  ventas.sort((a, b) => a.id - b.id).forEach(v => {   // manda la que usó la Estimación de ventas validada
    const ec = v.customers_estimate_id && porId.get(v.customers_estimate_id[0]);
    if (ec && ec.total_sales_estimated > 0) elegida.set(clave(ec), ec);
  });

  const docs = [], avisos = [];
  for (const ec of elegida.values()) {
    const operacion = almacenes.get(ec.warehouse_id[0]);
    const periodo = ec.year * 100 + ec.week_number;
    if (!operaciones.includes(operacion) || periodo < PRIMER_PERIODO_FCI) continue;
    const base = { operacion, periodo, anio: ec.year, semana: ec.week_number, fuente: 'FCI' };
    const vc = ventaPorCanal(ec.summary_table_html);
    const suma = vc ? Object.values(vc.canales).reduce((s, x) => s + x, 0) : 0;
    if (!vc || Math.abs(suma - ec.total_sales_estimated) > 2) {
      avisos.push(`${ec.name}: sin venta por canal legible, se carga solo el total`);
      docs.push({ ...base, canal: 'TOTAL FCI', pax: 0, ticket: 0, venta: ec.total_sales_estimated });
      continue;
    }
    const pax = clientesPorCanal(ec.customers_by_channel);
    for (const [canal, venta] of Object.entries(vc.canales)) {
      const p = pax[canal] || 0;
      docs.push({ ...base, canal: canalApp(canal), pax: p, ticket: p ? Math.round(venta / p * 100) / 100 : 0, venta });
    }
  }
  docs.sort((a, b) => a.operacion.localeCompare(b.operacion) || a.periodo - b.periodo || a.canal.localeCompare(b.canal));

  const porOp = {};
  docs.forEach(d => { const o = (porOp[d.operacion] = porOp[d.operacion] || {}); o[d.periodo] = (o[d.periodo] || 0) + d.venta; });
  for (const [op, sem] of Object.entries(porOp)) {
    console.log(`  ${op}: ${Object.entries(sem).map(([p, v]) => `${p} ${Math.round(v).toLocaleString('en-US')}`).join(' · ')}`);
  }
  avisos.forEach(a => console.log(`  ⚠ ${a}`));

  if (!docs.length) throw new Error('El FCI no trajo ninguna estimación validada: no se cambia el pronóstico');
  if (SIMULAR) {
    console.log(`Simulación: se cargarían ${docs.length} filas (${Object.keys(porOp).length} operaciones).`);
  } else {
    await VentaPronostico.deleteMany({ fuente: 'FCI' });
    await VentaPronostico.insertMany(docs, { ordered: false });
    console.log(`Pronóstico FCI: ${docs.length} filas cargadas (${Object.keys(porOp).length} operaciones).`);
  }
  await mongoose.disconnect();
})().catch(async e => {
  console.error('ERROR:', e.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
