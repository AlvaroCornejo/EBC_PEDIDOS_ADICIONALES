/**
 * Costeo de Recetas desde Odoo → MongoDB (RecetaCosteo + RecetaCosteoDetalle). Solo LEE Odoo.
 * Reemplaza la carga desde EBC RECETAS.xlsx (Spring); misma estructura de datos, así la pantalla
 * Costeo de Recetas no cambia. Equivale a odoo-integration/export_recetas_costeo.py.
 *
 * Reglas:
 *  - Receta de un ítem en una operación: BoM activa de la empresa del almacén cuyo campo "Almacenes"
 *    incluye ese almacén (o está vacío). Si hay varias para el mismo producto, la de menor secuencia.
 *  - CANTIDAD y BATCH en la unidad del producto (convertidas desde la unidad de la línea / de la BoM).
 *  - UNITARIO del insumo:
 *      con receta en la misma operación → costo de su última producción en ese almacén (valorización
 *        del producto terminado); si nunca se produjo, su costo de receta; si tampoco, costo promedio.
 *      sin receta → costo promedio (standard_price) del producto en la empresa del almacén.
 *  - COSTO línea = CANTIDAD × UNITARIO ÷ BATCH; COSTO ítem = suma de sus líneas.
 *  - COSTO REAL = costo unitario de la última producción del ítem en el almacén (0 si nunca).
 *  - MESA / LLEVAR / DELIVERY según los canales de venta de la BoM (sin canales = los tres).
 *  - ITEM = primer código numérico de default_code ("8, 3858" → 8); sin código numérico se omite.
 *
 * Uso:
 *   node scripts/syncRecetasCosteoOdoo.js              lee Odoo y reemplaza las colecciones
 *   node scripts/syncRecetasCosteoOdoo.js --simular    solo muestra el resumen, no escribe
 *
 * Variables de entorno: MONGODB_URI, ODOO_URL, ODOO_DB, ODOO_USER; clave API en el Administrador de
 * credenciales de Windows (servicio "odoo-ebc"), ver utils/odooClient.js.
 */
require('dotenv').config({ quiet: true });
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');

const OdooClient = require('../utils/odooClient');
const RecetaCosteo = require('../models/RecetaCosteo');
const RecetaCosteoDetalle = require('../models/RecetaCosteoDetalle');

// Almacén Odoo → operación de la app (los que no están aquí usan el mismo código), igual que el Kardex Odoo
const OPERACION_DE_ALMACEN = { PTAFK: 'PLANTA', GBPTA: 'GBPLANTA', GBGLF: 'GBGOL', GBFDR: 'GBCFR' };
const EXCLUIR_ALMACENES = new Set(['CORPQ']); // sin recetas
const SOCIEDAD = { 1: 'FK', 2: 'QUIASMO', 3: 'FRQ1', 4: 'GB' };
const CANAL = { mesa: 1, delivery: 2, llevar: 3 }; // janaq_custom.sale_channel
const SIMULAR = process.argv.includes('--simular');
const BATCH = 2000;

const codigoItem = dc => { const m = /\d+/.exec(dc || ''); return m ? parseInt(m[0], 10) : null; };
const trozos = (arr, n = 500) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
const id = v => (Array.isArray(v) ? v[0] : v || null);

async function main() {
  const odoo = await OdooClient.conectar();
  const ctxTodas = odoo.contexto;
  const exec = (model, method, args, kw = {}) => odoo.execute(model, method, args, kw);

  const uoms = await exec('uom.uom', 'search_read', [[]], { fields: ['factor'] });
  const factor = new Map(uoms.map(u => [u.id, u.factor || 1]));
  const convertir = (q, desde, hasta) => (!desde || !hasta || desde === hasta ? q : q / factor.get(desde) * factor.get(hasta));

  const prod = new Map();   // product.product id → {default_code, name, uom_id, categ_id}
  const precio = new Map(); // `${company}|${pid}` → standard_price
  async function cargarProductos(ids) {
    const faltan = [...new Set(ids)].filter(i => !prod.has(i));
    for (const t of trozos(faltan)) {
      const r = await exec('product.product', 'read', [t], { fields: ['default_code', 'name', 'uom_id', 'categ_id'] });
      r.forEach(p => prod.set(p.id, p));
    }
  }
  async function cargarPrecios(co, ids) {
    const faltan = [...new Set(ids)].filter(i => !precio.has(`${co}|${i}`));
    for (const t of trozos(faltan)) {
      const r = await exec('product.product', 'read', [t], { fields: ['standard_price'], context: { allowed_company_ids: [co], active_test: false } });
      r.forEach(p => precio.set(`${co}|${p.id}`, p.standard_price || 0));
    }
  }
  async function ultimaProduccion(wh) {
    const mos = await odoo.searchRead('mrp.production', [['state', '=', 'done'], ['warehouse_id', '=', wh]],
      ['product_id', 'date_finished', 'move_finished_ids'], { order: 'date_finished desc, id desc' });
    const ultima = new Map();
    mos.forEach(m => { if (!ultima.has(m.product_id[0])) ultima.set(m.product_id[0], m); });
    const movs = [...ultima.values()].flatMap(m => m.move_finished_ids);
    const val = new Map();
    for (const t of trozos(movs)) {
      const r = await exec('stock.valuation.layer', 'search_read', [[['stock_move_id', 'in', t]]],
        { fields: ['stock_move_id', 'product_id', 'quantity', 'value'], context: ctxTodas });
      r.forEach(s => {
        const k = `${s.stock_move_id[0]}|${s.product_id[0]}`;
        const v = val.get(k) || [0, 0]; v[0] += s.quantity; v[1] += s.value; val.set(k, v);
      });
    }
    const res = new Map();
    for (const [pid, m] of ultima) {
      let q = 0, v = 0;
      m.move_finished_ids.forEach(mv => { const x = val.get(`${mv}|${pid}`); if (x) { q += x[0]; v += x[1]; } });
      if (q) res.set(pid, { costo: v / q, fecha: (m.date_finished || '').slice(0, 10) });
    }
    return res;
  }

  const almacenes = (await exec('stock.warehouse', 'search_read', [[]], { fields: ['code', 'name', 'company_id'], context: { ...ctxTodas, active_test: true } }))
    .filter(w => !EXCLUIR_ALMACENES.has(w.code)).sort((a, b) => a.id - b.id);

  const resumen = [], detalle = [];
  for (const w of almacenes) {
    const op = OPERACION_DE_ALMACEN[w.code] || w.code;
    const co = w.company_id[0];
    const boms = await odoo.searchRead('mrp.bom',
      [['active', '=', true], ['company_id', '=', co], '|', ['warehouse_ids', 'in', [w.id]], ['warehouse_ids', '=', false]],
      ['product_tmpl_id', 'product_id', 'product_qty', 'product_uom_id', 'type', 'sale_channel_ids', 'sequence', 'bom_line_ids'],
      { order: 'sequence, id' });
    const porTmpl = new Map();
    boms.forEach(b => { if (!porTmpl.has(b.product_tmpl_id[0])) porTmpl.set(b.product_tmpl_id[0], b); });
    const lineas = new Map();
    for (const t of trozos([...porTmpl.values()].flatMap(b => b.bom_line_ids))) {
      const r = await exec('mrp.bom.line', 'read', [t], { fields: ['bom_id', 'product_id', 'product_qty', 'product_uom_id'] });
      r.forEach(l => { const k = l.bom_id[0]; if (!lineas.has(k)) lineas.set(k, []); lineas.get(k).push(l); });
    }
    const varPorTmpl = new Map();
    for (const t of trozos([...porTmpl.keys()])) {
      const r = await exec('product.product', 'search_read', [[['product_tmpl_id', 'in', t]]], { fields: ['product_tmpl_id'], order: 'id' });
      r.forEach(p => { if (!varPorTmpl.has(p.product_tmpl_id[0])) varPorTmpl.set(p.product_tmpl_id[0], p.id); });
    }
    const itemPid = new Map([...porTmpl].map(([t, b]) => [t, id(b.product_id) || varPorTmpl.get(t)]));
    const compIds = [...lineas.values()].flat().map(l => l.product_id[0]);
    const todos = [...itemPid.values()].filter(Boolean).concat(compIds);
    await cargarProductos(todos);
    await cargarPrecios(co, todos);
    const prodUlt = await ultimaProduccion(w.id);
    const bomDePid = new Map();
    for (const [t, b] of porTmpl) if (itemPid.get(t)) bomDePid.set(itemPid.get(t), b);

    const memo = new Map();
    const batchDe = (b, p) => convertir(b.product_qty || 1, id(b.product_uom_id), p.uom_id[0]) || 1;
    function linea(l, pila) {
      const cpid = l.product_id[0];
      const comp = prod.get(cpid);
      const cant = convertir(l.product_qty, id(l.product_uom_id), comp.uom_id[0]);
      const conReceta = bomDePid.has(cpid);
      let unit;
      if (conReceta && prodUlt.has(cpid)) unit = prodUlt.get(cpid).costo;
      else if (conReceta && !pila.includes(cpid)) unit = costoReceta(cpid, pila) || precio.get(`${co}|${cpid}`) || 0;
      else unit = precio.get(`${co}|${cpid}`) || 0;
      return { cant, unit, conReceta, comp };
    }
    function costoReceta(pid, pila) {
      if (memo.has(pid)) return memo.get(pid);
      const b = bomDePid.get(pid), batch = batchDe(b, prod.get(pid));
      let tot = 0;
      (lineas.get(b.id) || []).forEach(l => { const x = linea(l, [...pila, pid]); tot += x.cant * x.unit / batch; });
      memo.set(pid, tot);
      return tot;
    }

    let nR = 0, nD = 0, sinCodigo = 0;
    for (const [t, b] of porTmpl) {
      const pid = itemPid.get(t);
      if (!pid) continue;
      const p = prod.get(pid);
      const item = codigoItem(p.default_code);
      if (item === null) { sinCodigo++; continue; }
      const batch = batchDe(b, p);
      const canales = new Set(b.sale_channel_ids);
      const flag = k => !canales.size || canales.has(CANAL[k]);
      const grupo = p.categ_id ? String(p.categ_id[1]).split(' / ').pop() : '';
      let total = 0;
      for (const l of lineas.get(b.id) || []) {
        const x = linea(l, [pid]);
        const insumo = codigoItem(x.comp.default_code);
        const costo = x.cant * x.unit / batch;
        total += costo;
        if (insumo === null) continue; // el importe sí suma al ítem
        detalle.push({
          item, nombre: p.name, insumo, nombreInsumo: x.comp.name, cantidad: x.cant,
          mesa: flag('mesa'), llevar: flag('llevar'), delivery: flag('delivery'),
          unitario: x.unit, batch, costo, grupo, sociedad: SOCIEDAD[co] || '', operacion: op,
        });
        nD++;
      }
      const real = prodUlt.get(pid);
      resumen.push({ grupo, item, nombre: p.name, costo: total, batch, costoReal: real ? real.costo : 0, sociedad: SOCIEDAD[co] || '', operacion: op });
      nR++;
    }
    console.log(`${op.padEnd(9)} ${w.name.padEnd(28)} ${String(nR).padStart(5)} recetas ${String(nD).padStart(6)} líneas` +
      (sinCodigo ? `  (${sinCodigo} sin código numérico, omitidas)` : ''));
  }

  // Un mismo ítem (primer código) podría repetirse en una operación: se deja la primera receta.
  const vistos = new Set();
  const resumenUnico = resumen.filter(r => { const k = `${r.sociedad}|${r.operacion}|${r.item}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
  if (resumenUnico.length < resumen.length) console.log(`⚠ ${resumen.length - resumenUnico.length} recetas con código de ítem repetido en su operación — se conservó la primera.`);
  console.log(`\nTotal: ${resumenUnico.length.toLocaleString()} recetas, ${detalle.length.toLocaleString()} líneas.`);

  if (SIMULAR) { console.log('--simular: no se escribió nada.'); return; }
  if (!resumenUnico.length) throw new Error('Odoo no devolvió recetas; no se reemplaza nada.');

  await mongoose.connect(process.env.MONGODB_URI);
  await RecetaCosteo.deleteMany({});
  for (let i = 0; i < resumenUnico.length; i += BATCH) await RecetaCosteo.insertMany(resumenUnico.slice(i, i + BATCH), { ordered: false });
  await RecetaCosteoDetalle.deleteMany({});
  for (let i = 0; i < detalle.length; i += BATCH) await RecetaCosteoDetalle.insertMany(detalle.slice(i, i + BATCH), { ordered: false });
  await mongoose.disconnect();
  console.log('✅ RecetaCosteo y RecetaCosteoDetalle reemplazadas con las recetas de Odoo.');
}

main().catch(err => { console.error('\n❌ Error:', err.message); process.exit(1); });
