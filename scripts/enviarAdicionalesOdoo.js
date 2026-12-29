/**
 * Pedidos Adicionales liberados → RQ Adicional en Odoo (requirement.weekly, tipo "additional").
 *
 * Corre en CORPSERV (la clave de Odoo está en el Administrador de credenciales de Windows; ver
 * utils/odooClient.js), cada pocos minutos con una tarea programada (enviar-adicionales-odoo.bat).
 * Toma los pedidos que el aprobador liberó en la app (Pedido.odoo.estado = PENDIENTE) y por cada uno:
 *
 *   1. arma un RQ Adicional del almacén de la operación, con date_required = fecha requerida del
 *      pedido (eso fija la semana) y la cantidad de cada línea aprobada en la columna de ese día
 *      (lun..dom). Producto = productId de ItemOdoo (o el producto con ese código legacy).
 *   2. "Motivo" (note) = solicitante, N° de pedido de la app, aprobador y fecha; cada línea lleva en
 *      "Descripción" el solicitante y su comentario; y queda una nota en el historial del RQ.
 *   3. lo envía (action_confirm) y lo aprueba (action_approve), igual que se aprueba a mano.
 *   4. guarda en el pedido la referencia del RQ (odoo.rqNombre) o el error.
 *
 * No crea dos veces el mismo RQ: antes de crear busca en Odoo un RQ cuyo Motivo tenga el N° del
 * pedido; si existe, sigue desde donde quedó (p.ej. creado pero sin aprobar).
 *
 * Uso:
 *   node scripts/enviarAdicionalesOdoo.js                    envía los pedidos pendientes
 *   node scripts/enviarAdicionalesOdoo.js --simular          muestra qué RQ crearía; no escribe nada
 *   node scripts/enviarAdicionalesOdoo.js --simular --pedido <id>   (o un pedido cualquiera, aunque no esté pendiente)
 *   node scripts/enviarAdicionalesOdoo.js --solo-borrador --pedido <id>   prueba: crea el RQ en borrador (Motivo con
 *                                                        "PRUEBA"), sin enviarlo ni aprobarlo y sin tocar MongoDB;
 *                                                        sirve con pedidos aún sin aprobar (entran las líneas no rechazadas)
 */
require('dotenv').config({ quiet: true });
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');

const OdooClient = require('../utils/odooClient');
const Pedido = require('../models/Pedido');
const ItemOdoo = require('../models/ItemOdoo');

// Operación de la app → almacén de Odoo (las que no están aquí usan el mismo código). Inverso del
// mapeo de scripts/syncKardexOdoo.js.
const ALMACEN_DE_OPERACION = { PLANTA: 'PTAFK', GBPLANTA: 'GBPTA', GBGOL: 'GBGLF', GBCFR: 'GBFDR' };
const DIAS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const LIMA_MS = 5 * 3600 * 1000;
const RECLAMO_VENCIDO_MS = 30 * 60 * 1000;   // un ENVIANDO de hace más de 30 min se considera caído

const args = process.argv.slice(2);
const SIMULAR = args.includes('--simular');
// Prueba: crea el RQ en borrador (cabecera, líneas, Motivo, nota) y se detiene: no lo envía ni lo aprueba
// ni marca el pedido. Un borrador se puede borrar; un RQ aprobado no se puede anular.
const SOLO_BORRADOR = args.includes('--solo-borrador');
const argVal = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const PEDIDO = argVal('--pedido');

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const fmtFecha = f => f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : '';
function semanaIso(fecha) {
  const t = new Date(fecha + 'T00:00:00Z');   // medianoche UTC: el cálculo cuenta días enteros
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const jan1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((t - jan1) / 86400000 + 1) / 7) };
}
// Algunos métodos de Odoo devuelven None y XML-RPC responde con este error aunque la acción se hizo
const esNoneMarshal = err => /marshal None|cannot marshal/i.test(err.detalle || err.message || '');

async function llamarAccion(odoo, ctx, metodo, rqId) {
  try { await odoo.execute('requirement.weekly', metodo, [[rqId]], { context: ctx }); }
  catch (err) { if (!esNoneMarshal(err)) throw err; }
}

/** Arma el RQ (cabecera + líneas) de un pedido. Lanza un error legible si falta algo. */
async function armarRq(p, almacenes, odoo) {
  const code = ALMACEN_DE_OPERACION[p.operacion] || p.operacion;
  const wh = almacenes.find(w => w.code === code);
  if (!wh) throw new Error(`La operación ${p.operacion} no tiene almacén en Odoo (${code})`);
  const fecha = p.fechaRequerida || String(p.fechaPedido || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('El pedido no tiene fecha requerida');
  const dia = DIAS[new Date(fecha + 'T12:00:00Z').getUTCDay()];

  // En --solo-borrador el pedido puede no estar aprobado aún: entran también las líneas pendientes
  const lineas = p.lineas.filter(l => (l.estadoLinea === 'APROBADO' || (SOLO_BORRADOR && l.estadoLinea !== 'RECHAZADO'))
    && (l.cantidadSolicitada || 0) > 0);
  if (!lineas.length) throw new Error('El pedido no tiene líneas aprobadas con cantidad');
  const nuevos = lineas.filter(l => l.esItemNuevo || !String(l.item || '').trim());
  if (nuevos.length) throw new Error(`Ítems nuevos sin código de Odoo: ${nuevos.map(l => l.itemNombre || '(sin nombre)').join(', ')} — créalos en Odoo o rechaza esas líneas`);

  // Producto de Odoo de cada ítem: el de ItemOdoo; si no, el producto con ese código legacy
  const fichas = await ItemOdoo.find({ operacion: p.operacion, item: { $in: lineas.map(l => String(l.item)) } },
    { item: 1, productId: 1, _id: 0 }).lean();
  const pid = Object.fromEntries(fichas.filter(f => f.productId).map(f => [f.item, f.productId]));
  const faltan = [...new Set(lineas.map(l => String(l.item)).filter(i => !pid[i]))];
  for (const cod of faltan) {
    // Código legacy exacto, o uno de varios ("11317, 10419")
    const prods = await odoo.execute('product.product', 'search_read', [['|', '|', '|',
      ['default_code_legacy', '=', cod], ['default_code_legacy', '=like', `${cod},%`],
      ['default_code_legacy', '=like', `%, ${cod}`], ['default_code_legacy', '=like', `%, ${cod},%`]]],
      { fields: ['default_code_legacy'], order: 'active desc, id' });
    const pr = prods.find(x => String(x.default_code_legacy).split(',').map(t => t.trim()).includes(cod));
    if (pr) pid[cod] = pr.id;
  }
  const sinProducto = [...new Set(lineas.map(l => String(l.item)).filter(i => !pid[i]))];
  if (sinProducto.length) throw new Error(`Ítems sin producto en Odoo: ${sinProducto.join(', ')}`);

  // Mismo producto en varias líneas → una sola línea del RQ con la suma
  const porProducto = new Map();
  for (const l of lineas) {
    const k = pid[String(l.item)];
    const e = porProducto.get(k) || { product_id: k, cantidad: 0, notas: [], item: String(l.item), nombre: l.itemNombre };
    e.cantidad += l.cantidadSolicitada;
    if (l.comentarios) e.notas.push(l.comentarios);
    porProducto.set(k, e);
  }
  const quien = p.solicitadoPorNombre || 'solicitante';
  const lineasRq = [...porProducto.values()].map(e => ({
    product_id: e.product_id, [dia]: Math.round(e.cantidad * 1e6) / 1e6,
    description: `${quien}${e.notas.length ? ': ' + e.notas.join(' / ') : ''}`.slice(0, 250),
    _item: e.item, _nombre: e.nombre,
  }));

  const note = `${SOLO_BORRADOR ? 'PRUEBA (borrador, se borra): ' : ''}Solicitado por ${quien} en la App de Adicionales (pedido ${p.id}) el ${fmtFecha(String(p.fechaPedido || '').slice(0, 10))}. ` +
    (SOLO_BORRADOR && !p.liberadoEn ? 'Aún sin aprobar' :
    `Aprobado y liberado por ${p.liberadoPorNombre || p.aprobadoPorNombre || 'el aprobador'}` +
    `${p.liberadoEn ? ` el ${ahoraLimaDe(p.liberadoEn)}` : ''}`) + `. Fecha requerida: ${fmtFecha(fecha)}.`;
  return { wh, fecha, dia, lineasRq, note, semana: semanaIso(fecha) };
}
function ahoraLimaDe(iso) {
  const d = new Date(new Date(iso).getTime() - LIMA_MS).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`;
}

/** Crea (o retoma), envía y aprueba el RQ de un pedido. Devuelve { rqId, rqNombre, rqEstado }. */
async function enviarPedido(p, almacenes, odoo) {
  const rq = await armarRq(p, almacenes, odoo);
  const cid = rq.wh.company_id[0];
  const ctx = { ...odoo.contexto, allowed_company_ids: [cid, ...odoo.contexto.allowed_company_ids.filter(x => x !== cid)] };

  // ¿Ya existe (corrida anterior que se cortó)?
  const previos = await odoo.execute('requirement.weekly', 'search_read',
    [[['note', 'ilike', p.id], ['state', 'not in', ['cancel', 'denied']]]], { fields: ['name', 'state'], context: ctx });
  let rqId;
  if (previos.length) {
    rqId = previos[0].id;
    log(`  ya existe ${previos[0].name} (${previos[0].state}); se retoma`);
  } else {
    const r = await odoo.execute('requirement.weekly', 'create', [{
      requirement_type: 'additional', company_id: cid, warehouse_id: rq.wh.id,
      fci_order_mode: 'weekly', date_required: rq.fecha, note: rq.note,
    }], { context: ctx });
    rqId = Array.isArray(r) ? r[0] : r;
    for (const l of rq.lineasRq) {
      const { _item, _nombre, ...vals } = l;
      await odoo.execute('requirement.weekly.line', 'create', [{ requirement_id: rqId, ...vals }], { context: ctx });
    }
    try {
      await odoo.execute('requirement.weekly', 'message_post', [[rqId]], {
        body: `App de Adicionales: ${rq.note}`, message_type: 'comment', subtype_xmlid: 'mail.mt_note', context: ctx });
    } catch (err) { if (!esNoneMarshal(err)) log(`  aviso: no se pudo dejar la nota en el historial: ${err.message}`); }
  }

  let [cab] = await odoo.execute('requirement.weekly', 'read', [[rqId]], { fields: ['name', 'state', 'year', 'week_number'], context: ctx });
  if (cab.year !== rq.semana.year || cab.week_number !== rq.semana.week) {
    log(`  aviso: ${cab.name} quedó en la semana ${cab.week_number}/${cab.year}; la fecha requerida es de la ${rq.semana.week}/${rq.semana.year}`);
  }
  if (SOLO_BORRADOR) return { rqId, rqNombre: cab.name, rqEstado: cab.state };
  if (cab.state === 'draft') {
    await llamarAccion(odoo, ctx, 'action_confirm', rqId);
    [cab] = await odoo.execute('requirement.weekly', 'read', [[rqId]], { fields: ['name', 'state'], context: ctx });
  }
  if (cab.state === 'confirmed') {
    await llamarAccion(odoo, ctx, 'action_approve', rqId);
    [cab] = await odoo.execute('requirement.weekly', 'read', [[rqId]], { fields: ['name', 'state'], context: ctx });
  }
  if (cab.state !== 'approved') {
    const e = new Error(`${cab.name} quedó en estado ${cab.state} (no se pudo aprobar)`);
    e.rq = { rqId, rqNombre: cab.name, rqEstado: cab.state };
    throw e;
  }
  return { rqId, rqNombre: cab.name, rqEstado: cab.state };
}

async function main() {
  console.log(`\nAdicionales liberados → RQ Adicional en Odoo${SIMULAR ? ' — SIMULACIÓN (no escribe nada)' : ''}`);
  await mongoose.connect(process.env.MONGODB_URI);
  const odoo = await OdooClient.conectar();
  const almacenes = await odoo.searchRead('stock.warehouse', [], ['code', 'name', 'company_id']);

  const vencido = new Date(Date.now() - RECLAMO_VENCIDO_MS).toISOString();
  const filtro = PEDIDO ? { id: PEDIDO } : {
    estado: { $in: ['APROBADO', 'ATENDIDO'] },
    $or: [{ 'odoo.estado': 'PENDIENTE' }, { 'odoo.estado': 'ENVIANDO', 'odoo.tomadoEn': { $lt: vencido } }],
  };
  const pedidos = await Pedido.find(filtro).sort({ liberadoEn: 1 }).lean();
  log(`Pedidos por enviar: ${pedidos.length}`);

  let ok = 0, errores = 0;
  for (const p of pedidos) {
    log(`Pedido ${p.id} · ${p.operacion} · ${p.solicitadoPorNombre} · requerido ${p.fechaRequerida || '(sin fecha)'}`);
    if (SIMULAR) {
      try {
        const rq = await armarRq(p, almacenes, odoo);
        log(`  crearía RQ Adicional en ${rq.wh.code} (${rq.wh.company_id[1]}), semana ${rq.semana.week}/${rq.semana.year}, columna ${rq.dia}`);
        log(`  Motivo: ${rq.note}`);
        for (const l of rq.lineasRq) log(`   - [${l._item}] ${l._nombre}: ${l[rq.dia]} (producto ${l.product_id}) · ${l.description}`);
        ok++;
      } catch (err) { log(`  ERROR: ${err.message}`); errores++; }
      continue;
    }
    if (SOLO_BORRADOR) {   // prueba: no reclama ni marca el pedido en MongoDB
      if (!PEDIDO) { log('  --solo-borrador requiere --pedido'); break; }
      const r = await enviarPedido(p, almacenes, odoo);
      log(`  borrador creado: ${r.rqNombre} (id ${r.rqId}, ${r.rqEstado}); el pedido no se marca`);
      ok++;
      continue;
    }
    // Reclamar el pedido (evita que dos corridas lo envíen a la vez)
    const tomado = await Pedido.findOneAndUpdate({ id: p.id, 'odoo.estado': p.odoo?.estado || 'PENDIENTE' },
      { $set: { 'odoo.estado': 'ENVIANDO', 'odoo.tomadoEn': new Date().toISOString() } });
    if (!tomado) { log('  lo tomó otra corrida; se omite'); continue; }
    try {
      const r = await enviarPedido(p, almacenes, odoo);
      await Pedido.updateOne({ id: p.id }, { $set: {
        'odoo.estado': 'ENVIADO', 'odoo.rqId': r.rqId, 'odoo.rqNombre': r.rqNombre, 'odoo.rqEstado': r.rqEstado,
        'odoo.error': '', 'odoo.enviadoEn': new Date().toISOString() }, $inc: { 'odoo.intentos': 1 } });
      log(`  ✔ ${r.rqNombre} (${r.rqEstado})`);
      ok++;
    } catch (err) {
      const set = { 'odoo.estado': 'ERROR', 'odoo.error': err.message.slice(0, 500) };
      if (err.rq) Object.assign(set, { 'odoo.rqId': err.rq.rqId, 'odoo.rqNombre': err.rq.rqNombre, 'odoo.rqEstado': err.rq.rqEstado });
      await Pedido.updateOne({ id: p.id }, { $set: set, $inc: { 'odoo.intentos': 1 } });
      log(`  ✘ ${err.message}`);
      errores++;
    }
  }
  log(`Listo: ${ok} ${SIMULAR ? 'simulados' : 'enviados'}, ${errores} con error${SIMULAR ? ' (simulación: no se escribió en Odoo ni en MongoDB)' : ''}`);
  await mongoose.disconnect();
  if (errores && !SIMULAR) process.exitCode = 2;
}

main().catch(err => { console.error('ERROR:', err.message); process.exit(1); });
