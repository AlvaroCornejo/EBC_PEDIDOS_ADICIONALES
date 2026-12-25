/**
 * FCI paso 3: trae de Odoo (SOLO LECTURA) a MongoDB (FciOdooItem), por operación e ítem:
 *  - ingreso programado de la semana en curso: OC confirmadas de los RQ Programado/Adicional de esa
 *    semana + lo que envía la planta (fci_supply_qty);
 *  - costo de la última compra y costo promedio (standard_price).
 *
 * Uso: node scripts/syncFciOdoo.js [--simular]
 * Clave de Odoo en el Administrador de credenciales de Windows (ver utils/odooClient.js).
 */
require('dotenv').config({ quiet: true });
require('dns').setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');
const OdooClient = require('../utils/odooClient');
const FciOdooItem = require('../models/FciOdooItem');
const RecetaCosteoDetalle = require('../models/RecetaCosteoDetalle');
const ConsumoEstimadoOdoo = require('../models/ConsumoEstimadoOdoo');
const InventarioSemanal = require('../models/InventarioSemanal');
const VentaDiaria = require('../models/VentaDiaria');

const SIMULAR = process.argv.includes('--simular');
// Almacén Odoo → operación de la app (los que no están aquí usan el mismo código), igual que syncKardexOdoo.
const OPERACION_DE_ALMACEN = { PTAFK: 'PLANTA', GBPTA: 'GBPLANTA', GBGLF: 'GBGOL', GBFDR: 'GBCFR' };

function semanaLima() {
  const t = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' }) + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return { anio: t.getUTCFullYear(), semana: Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7) };
}
const enLotes = async (ids, fn) => { for (let i = 0; i < ids.length; i += 500) await fn(ids.slice(i, i + 500)); };

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const odoo = await OdooClient.conectar();
  const { anio, semana } = semanaLima();
  const periodo = anio * 100 + semana;

  const operaciones = await VentaDiaria.distinct('operacion');
  const almacenes = (await odoo.searchRead('stock.warehouse', [], ['code', 'company_id']))
    .map(w => ({ id: w.id, operacion: OPERACION_DE_ALMACEN[w.code] || w.code, cia: w.company_id[0] }))
    .filter(w => operaciones.includes(w.operacion));

  // Productos y sus códigos (el principal y los alternos de default_code: "8, 3858").
  const productos = await odoo.searchRead('product.product', [['active', 'in', [true, false]]],
    ['default_code', 'default_code_legacy', 'name', 'uom_id', 'active'], { pagina: 2000 });
  // Solo valen como código numérico los de la forma "8" o "8, 3858". Un servicio "13-063" NO es el ítem 13.
  const numeros = v => (/^\s*\d+(\s*,\s*\d+)*\s*$/.test(v || '') ? v.match(/\d+/g) : []);
  const prod = {}, pidDeCodigo = {};
  for (const p of productos.sort((a, b) => Number(a.active) - Number(b.active))) { // los activos pisan a los archivados
    const legacy = String(p.default_code_legacy || '').trim();
    const nums = [...numeros(legacy), ...numeros(p.default_code)];
    const codigos = [...new Set([...nums, legacy].filter(Boolean))];
    if (!codigos.length) continue;
    prod[p.id] = { codigos, nombre: p.name.trim(), uom: p.uom_id ? p.uom_id[1] : '' };
  }
  // Primero los códigos alternos y al final los principales, para que el principal mande.
  const ids = productos.map(p => p.id).filter(id => prod[id]);
  ids.forEach(id => prod[id].codigos.slice(1).forEach(c => { pidDeCodigo[c] = id; }));
  ids.forEach(id => { pidDeCodigo[prod[id].codigos[0]] = id; });

  // Ingreso programado por almacén: RQ de la semana en curso (los que se hicieron la semana anterior).
  const rqs = await odoo.searchRead('requirement.weekly', [['year', '=', anio], ['week_number', '=', semana],
    ['requirement_type', 'in', ['weekly', 'additional']], ['state', 'not in', ['draft', 'cancel', 'denied']],
    ['warehouse_id', 'in', almacenes.map(w => w.id)]], ['warehouse_id', 'purchase_ids']);
  const opDeRq = {}, opDeOc = {};
  for (const r of rqs) {
    const op = almacenes.find(w => w.id === r.warehouse_id[0]).operacion;
    opDeRq[r.id] = op;
    r.purchase_ids.forEach(id => { opDeOc[id] = op; });
  }
  const ingreso = {}; // "op|pid" → cantidad
  const sumar = (op, pid, q) => { if (prod[pid] && q) ingreso[`${op}|${pid}`] = (ingreso[`${op}|${pid}`] || 0) + q; };
  const ocs = Object.keys(opDeOc).map(Number);
  if (ocs.length) {
    for (const l of await odoo.searchRead('purchase.order.line', [['order_id', 'in', ocs], ['state', 'in', ['purchase', 'done']],
      ['product_id', '!=', false]], ['order_id', 'product_id', 'product_uom_qty'])) sumar(opDeOc[l.order_id[0]], l.product_id[0], l.product_uom_qty);
  }
  if (rqs.length) {
    for (const l of await odoo.searchRead('requirement.weekly.line', [['requirement_id', 'in', rqs.map(r => r.id)],
      ['fci_supply_qty', '>', 0], ['product_id', '!=', false]], ['requirement_id', 'product_id', 'fci_supply_qty'])) sumar(opDeRq[l.requirement_id[0]], l.product_id[0], l.fci_supply_qty);
  }

  // Ítems de cada operación: insumos y platos de sus recetas, consumo estimado, conteos e ingresos.
  const items = {}; // op → Set(pid)
  for (const op of new Set(almacenes.map(w => w.operacion))) {
    const [insumos, platos, estimados, conteos] = await Promise.all([
      RecetaCosteoDetalle.distinct('insumo', { operacion: op }),
      RecetaCosteoDetalle.distinct('item', { operacion: op }),
      ConsumoEstimadoOdoo.distinct('item', { operacion: op }),
      InventarioSemanal.distinct('item', { operacion: op, anio: { $gte: anio - 1 } }),
    ]);
    items[op] = new Set([...insumos, ...platos, ...estimados, ...conteos].map(c => pidDeCodigo[String(c)]).filter(Boolean));
  }
  Object.keys(ingreso).forEach(k => { const [op, pid] = k.split('|'); items[op]?.add(+pid); });

  // Última compra por empresa y producto (sin IGV, por unidad del producto) y costo promedio.
  const pids = [...new Set(Object.values(items).flatMap(s => [...s]))];
  const cias = [...new Set(almacenes.map(w => w.cia))];
  const moneda = (await odoo.searchRead('res.currency', [['name', '=', 'PEN']], ['name']))[0]?.id;
  const ultima = {}; // "cia|pid" → { fecha, costo }
  await enLotes(pids, async lote => {
    for (const l of await odoo.searchRead('purchase.order.line', [['product_id', 'in', lote], ['company_id', 'in', cias],
      ['state', 'in', ['purchase', 'done']], ['price_subtotal', '>', 0], ['currency_id', '=', moneda]],
    ['product_id', 'company_id', 'date_order', 'price_subtotal', 'product_uom_qty'])) {
      if (!(l.product_uom_qty > 0)) continue;
      const k = `${l.company_id[0]}|${l.product_id[0]}`;
      if (!ultima[k] || l.date_order > ultima[k].fecha) ultima[k] = { fecha: l.date_order, costo: l.price_subtotal / l.product_uom_qty };
    }
  });
  const promedio = {};
  for (const cia of cias) {
    promedio[cia] = {};
    const contexto = { ...odoo.contexto, allowed_company_ids: [cia, ...odoo.contexto.allowed_company_ids.filter(x => x !== cia)] };
    await enLotes(pids, async lote => {
      for (const p of await odoo.execute('product.product', 'read', [lote], { fields: ['standard_price'], context: contexto })) promedio[cia][p.id] = p.standard_price;
    });
  }

  const ahora = new Date();
  const docs = [];
  for (const [op, set] of Object.entries(items)) {
    const cia = almacenes.find(w => w.operacion === op).cia;
    const vistos = new Map(); // dos productos con el mismo código principal: vale el dueño del código
    for (const pid of set) {
      const p = prod[pid];
      const previo = vistos.get(p.codigos[0]);
      if (previo && pidDeCodigo[p.codigos[0]] !== pid) continue;
      vistos.set(p.codigos[0], {
        operacion: op, item: p.codigos[0], codigos: p.codigos, nombre: p.nombre, uom: p.uom, periodo,
        ingreso: ingreso[`${op}|${pid}`] || 0, ultimoCosto: ultima[`${cia}|${pid}`]?.costo || 0,
        costoPromedio: promedio[cia][pid] || 0, sincronizadoEn: ahora,
      });
    }
    docs.push(...vistos.values());
  }
  console.log(`Semana ${periodo}: ${rqs.length} RQ · ${docs.length} ítems · con ingreso ${docs.filter(d => d.ingreso).length} · con última compra ${docs.filter(d => d.ultimoCosto).length}`);
  if (SIMULAR) console.log('SIMULAR: no se escribe en MongoDB.');
  else if (!docs.length) console.log('⚠ Sin datos — se conserva lo existente.');
  else {
    await FciOdooItem.deleteMany({});
    for (let i = 0; i < docs.length; i += 2000) await FciOdooItem.insertMany(docs.slice(i, i + 2000), { ordered: false });
    console.log('✅ FciOdooItem actualizado.');
  }
  await mongoose.disconnect();
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
