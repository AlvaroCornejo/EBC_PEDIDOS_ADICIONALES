const express = require('express');
const auth = require('../middleware/auth');
const VentaDiaria = require('../models/VentaDiaria');
const FciIngreso = require('../models/FciIngreso');
const FciPlato = require('../models/FciPlato');
const FciPlatoVenta = require('../models/FciPlatoVenta');
const FciPlatoAjuste = require('../models/FciPlatoAjuste');
const FciOdooItem = require('../models/FciOdooItem');
const FciRqAjuste = require('../models/FciRqAjuste');
const RecetaCosteoDetalle = require('../models/RecetaCosteoDetalle');
const ConsumoEstimadoOdoo = require('../models/ConsumoEstimadoOdoo');
const InventarioSemanal = require('../models/InventarioSemanal');

const router = express.Router();
router.use(auth);
// Por ahora el FCI es solo para administradores.
router.use((req, res, next) => req.user.role === 'ADMIN' ? next() : res.status(403).json({ error: 'Solo administradores' }));

const DIA = 86400000;
const SEMANAS_BASE = 4;   // promedio para la propuesta
const SEMANAS_VISTA = 8;  // historia que se muestra
const ORDEN = ['EN EL LOCAL', 'HABERES', 'DELIVERY', 'PARA LLEVAR'];
const CANALES_PAX = new Set(['EN EL LOCAL', 'HABERES']); // los demás usan transacciones (tickets)

// VentaDiaria guarda las fechas a medianoche UTC: todo el cálculo va en UTC.
const lunesDe = d => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DIA);
const sumar = (d, n) => new Date(d.getTime() + n * DIA);
const iso = d => d.toISOString().slice(0, 10);
function periodoDe(lunes) {
  const jue = sumar(lunes, 3);
  const anio = jue.getUTCFullYear();
  return anio * 100 + 1 + Math.floor((jue - Date.UTC(anio, 0, 1)) / (7 * DIA));
}
const hoyLima = () => new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' }) + 'T00:00:00.000Z');

/** Lunes pedido (cualquier fecha de la semana); por defecto, el de la semana que viene. */
function lunesObjetivo(q) {
  const f = /^\d{4}-\d{2}-\d{2}$/.test(q || '') ? new Date(q + 'T00:00:00.000Z') : sumar(hoyLima(), 7);
  return isNaN(f) ? null : lunesDe(f);
}

router.get('/operaciones', async (req, res) => {
  try { res.json((await VentaDiaria.distinct('operacion')).sort()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/ingresos', async (req, res) => {
  try {
    const operacion = String(req.query.operacion || '');
    const lunes = lunesObjetivo(req.query.semana);
    if (!operacion || !lunes) return res.status(400).json({ error: 'Falta operación o semana' });

    // Las 8 últimas semanas COMPLETAS antes de la pronosticada (la semana en curso no entra);
    // las 4 más recientes son la base de la propuesta.
    const lunesActual = lunesDe(hoyLima());
    const corte = lunes < lunesActual ? lunes : lunesActual;
    const semanas = [];
    for (let i = SEMANAS_VISTA; i >= 1; i--) semanas.push({ tipo: i <= SEMANAS_BASE ? 'base' : 'hist', lunes: sumar(corte, -7 * i) });
    semanas.push({ tipo: 'anioAnt', lunes: sumar(lunes, -364) });

    const docs = await VentaDiaria.find({
      operacion, tipoDocumento: 'VENTA', canal: { $ne: 'OTROS' },
      $or: semanas.map(s => ({ fecha: { $gte: s.lunes, $lt: sumar(s.lunes, 7) } })),
    }, 'canal fecha pax tickets venta').lean();

    const canales = new Set();
    const salida = semanas.map(s => ({ tipo: s.tipo, periodo: periodoDe(s.lunes), lunes: iso(s.lunes), datos: {} }));
    docs.forEach(d => {
      const i = semanas.findIndex(s => d.fecha >= s.lunes && d.fecha < sumar(s.lunes, 7));
      if (i < 0) return;
      const c = salida[i].datos[d.canal] || (salida[i].datos[d.canal] = { qty: Array(7).fill(0), venta: Array(7).fill(0) });
      const dia = Math.floor((d.fecha - semanas[i].lunes) / DIA);
      c.qty[dia] += CANALES_PAX.has(d.canal) ? d.pax : d.tickets;
      c.venta[dia] += d.venta;
      if (d.canal !== 'COMERCIAL') canales.add(d.canal);
    });

    const pos = c => { const i = ORDEN.indexOf(c); return i < 0 ? ORDEN.length : i; };
    const periodo = periodoDe(lunes);
    res.json({
      operacion, periodo, lunes: iso(lunes), hasta: iso(sumar(lunes, 6)),
      canales: [...canales].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b)),
      canalesPax: [...CANALES_PAX],
      semanas: salida,
      guardado: await FciIngreso.findOne({ operacion, periodo }, '-_id qty ticket comercial updatedBy updatedAt').lean(),
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/ingresos', async (req, res) => {
  try {
    const { operacion, semana, qty, ticket, comercial } = req.body || {};
    const lunes = semana && lunesObjetivo(semana);
    if (!operacion || !lunes) return res.status(400).json({ error: 'Falta operación o semana' });
    const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
    // Claves limpias: nombres de canal sin "." ni "$", días 0..6.
    const canalOk = c => /^[^.$]{1,40}$/.test(c);
    const qtyOk = {}, ticketOk = {};
    Object.entries(qty || {}).filter(([c]) => canalOk(c)).forEach(([c, dias]) => {
      Object.entries(dias || {}).forEach(([d, v]) => {
        if (/^[0-6]$/.test(d) && num(v) != null) (qtyOk[c] = qtyOk[c] || {})[d] = num(v);
      });
    });
    Object.entries(ticket || {}).filter(([c, v]) => canalOk(c) && num(v) != null).forEach(([c, v]) => { ticketOk[c] = num(v); });
    await FciIngreso.updateOne(
      { operacion: String(operacion), periodo: periodoDe(lunes) },
      { $set: { qty: qtyOk, ticket: ticketOk, comercial: num(comercial) || 0, updatedBy: req.user.username || '' } },
      { upsert: true },
    );
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Paso 2: platos ──────────────────────────────────────────────
// Ratio = platos vendidos en las 4 semanas base / pax o transacciones de esas semanas × 1000, por canal.
// Proyección = ratio × pax/transacciones del paso 1 (propuesta + cambios guardados).
async function calcularPlatos(operacion, lunes) {
    const periodo = periodoDe(lunes);
    const lunesActual = lunesDe(hoyLima());
    const corte = lunes < lunesActual ? lunes : lunesActual;
    const base = Array.from({ length: SEMANAS_BASE }, (_, i) => sumar(corte, -7 * (SEMANAS_BASE - i)));
    const periodos = base.map(periodoDe);

    const [venta, filas, platos, ingreso, guardado] = await Promise.all([
      VentaDiaria.find({ operacion, tipoDocumento: 'VENTA', canal: { $ne: 'OTROS' }, fecha: { $gte: base[0], $lt: corte } },
        'canal fecha pax tickets').lean(),
      FciPlatoVenta.find({ operacion, periodo: { $in: periodos }, canal: { $ne: 'OTROS' } }, '-_id').lean(),
      FciPlato.find({ operacion }, '-_id').lean(),
      FciIngreso.findOne({ operacion, periodo }).lean(),
      FciPlatoAjuste.findOne({ operacion, periodo }).lean(),
    ]);
    // Semanas base que sí traen detalle de platos (si falta alguna, no debe diluir el ratio).
    const conDetalle = periodos.filter(p => filas.some(f => f.periodo === p));

    const qty = {}; // canal -> semana -> día
    venta.forEach(d => {
      const s = base.findIndex(l => d.fecha >= l && d.fecha < sumar(l, 7));
      const c = qty[d.canal] || (qty[d.canal] = base.map(() => Array(7).fill(0)));
      c[s][Math.floor((d.fecha - base[s]) / DIA)] += CANALES_PAX.has(d.canal) ? d.pax : d.tickets;
    });
    // El detalle no separa HABERES: sus platos vienen dentro de EN EL LOCAL.
    const juntar = !filas.some(f => f.canal === 'HABERES');
    const origen = canal => canal === 'EN EL LOCAL' && juntar ? ['EN EL LOCAL', 'HABERES'] : [canal];
    const nombres = new Set([...Object.keys(qty), ...filas.map(f => f.canal)]);
    if (juntar) nombres.delete('HABERES');

    const pos = c => { const i = ORDEN.indexOf(c); return i < 0 ? ORDEN.length : i; };
    const canales = [...nombres].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b)).map(canal => {
      // COMERCIAL se pronostica en importe: no tiene pax, solo ajustes manuales.
      const fuentes = canal === 'COMERCIAL' ? [] : origen(canal).filter(c => qty[c]);
      let historico = 0, proyectado = 0;
      fuentes.forEach(c => {
        historico += qty[c].reduce((t, dias, s) => t + (conDetalle.includes(periodos[s]) ? dias.reduce((a, b) => a + b, 0) : 0), 0);
        for (let d = 0; d < 7; d++) {
          proyectado += ingreso?.qty?.[c]?.[d] ?? Math.round(qty[c].reduce((a, dias) => a + dias[d], 0) / SEMANAS_BASE);
        }
      });
      return { canal, historico, proyectado, incluyeHaberes: fuentes.includes('HABERES') && canal === 'EN EL LOCAL' };
    });

    const porPlato = new Map();
    const plato = (tipo, inforest, nombre, spring) => {
      const k = `${tipo}-${inforest}`;
      if (!porPlato.has(k)) porPlato.set(k, { k, tipo, inforest, nombre, spring: spring || 0, ventas: {} });
      return porPlato.get(k);
    };
    platos.forEach(p => plato(p.tipo, p.inforest, p.nombre, p.spring));
    filas.forEach(f => {
      const p = plato(f.tipo, f.inforest, f.nombre);
      const v = p.ventas[f.canal] || (p.ventas[f.canal] = periodos.map(() => 0));
      v[periodos.indexOf(f.periodo)] += f.cantidad;
    });

    return {
      operacion, periodo, lunes: iso(lunes), hasta: iso(sumar(lunes, 6)),
      periodos, conDetalle, canales, platos: [...porPlato.values()],
      ajustes: guardado?.ajustes || {},
      guardado: guardado ? { updatedBy: guardado.updatedBy, updatedAt: guardado.updatedAt } : null,
    };
}

router.get('/platos', async (req, res) => {
  try {
    const operacion = String(req.query.operacion || '');
    const lunes = lunesObjetivo(req.query.semana);
    if (!operacion || !lunes) return res.status(400).json({ error: 'Falta operación o semana' });
    res.json(await calcularPlatos(operacion, lunes));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/platos', async (req, res) => {
  try {
    const { operacion, semana, ajustes } = req.body || {};
    const lunes = semana && lunesObjetivo(semana);
    if (!operacion || !lunes || !ajustes) return res.status(400).json({ error: 'Faltan datos' });
    const limpio = {};
    Object.entries(ajustes).filter(([c]) => /^[^.$]{1,40}$/.test(c)).forEach(([c, platos]) => {
      Object.entries(platos || {}).filter(([k]) => /^[A-Z]*-\d+$/.test(k)).forEach(([k, v]) => {
        const e = Number(v?.e) || 0, o = Number(v?.o) || 0;
        if (e || o) (limpio[c] = limpio[c] || {})[k] = { e, o };
      });
    });
    await FciPlatoAjuste.updateOne(
      { operacion: String(operacion), periodo: periodoDe(lunes) },
      { $set: { ajustes: limpio, updatedBy: req.user.username || '' } },
      { upsert: true },
    );
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Venta bruta estimada del paso 1: cantidad (propuesta + cambios) × ticket, más el importe de COMERCIAL.
async function ventaEstimada(operacion, lunes) {
  const lunesActual = lunesDe(hoyLima());
  const corte = lunes < lunesActual ? lunes : lunesActual;
  const desde = sumar(corte, -7 * SEMANAS_BASE);
  const [docs, ingreso] = await Promise.all([
    VentaDiaria.find({ operacion, tipoDocumento: 'VENTA', canal: { $nin: ['OTROS', 'COMERCIAL'] }, fecha: { $gte: desde, $lt: corte } },
      'canal fecha pax tickets venta').lean(),
    FciIngreso.findOne({ operacion, periodo: periodoDe(lunes) }).lean(),
  ]);
  const canales = {};
  docs.forEach(d => {
    const c = canales[d.canal] || (canales[d.canal] = { dias: Array(7).fill(0), venta: 0 });
    c.dias[(d.fecha.getUTCDay() + 6) % 7] += CANALES_PAX.has(d.canal) ? d.pax : d.tickets;
    c.venta += d.venta;
  });
  return Object.entries(canales).reduce((total, [canal, c]) => {
    const cantidad = c.dias.reduce((s, q, d) => s + (ingreso?.qty?.[canal]?.[d] ?? Math.round(q / SEMANAS_BASE)), 0);
    const base = c.dias.reduce((a, b) => a + b, 0);
    const ticket = ingreso?.ticket?.[canal] ?? (base ? Math.round(c.venta / base * 100) / 100 : 0);
    return total + cantidad * ticket;
  }, ingreso?.comercial || 0);
}

// ── Paso 3: RQ de insumos ───────────────────────────────────────
// Platos esperados (paso 2) → explosión de recetas. Saldo al cierre = conteo + ingreso − consumo (mínimo 0).
// RQ = explosión + seguridad (20%) − saldo + ajuste (mínimo 0); el ajuste y el reparto se aplican en pantalla.
const SEGURIDAD = 0.20;
const RECARGOS = 20.5; // IGV + recargo al consumo (%) que se quita a la venta bruta; editable en pantalla
const CANAL_RECETA = { 'PARA LLEVAR': 'llevar', DELIVERY: 'delivery' }; // los demás canales usan "mesa"

router.get('/rq', async (req, res) => {
  try {
    const operacion = String(req.query.operacion || '');
    const lunes = lunesObjetivo(req.query.semana);
    if (!operacion || !lunes) return res.status(400).json({ error: 'Falta operación o semana' });
    const datos = await calcularPlatos(operacion, lunes);
    const periodo = datos.periodo;
    const semanaActual = periodoDe(lunesDe(hoyLima()));

    const [odooItems, recetas, estimados, itemsRq, ultimoConteo, guardado] = await Promise.all([
      FciOdooItem.find({ operacion }, '-_id').lean(),
      RecetaCosteoDetalle.find({ operacion }, '-_id item insumo nombreInsumo cantidad batch mesa llevar delivery').lean(),
      ConsumoEstimadoOdoo.find({ operacion, añosem: semanaActual }, '-_id item cantidad').lean(),
      ConsumoEstimadoOdoo.distinct('item', { operacion }),
      InventarioSemanal.aggregate([
        { $match: { operacion } },
        { $group: { _id: { $add: [{ $multiply: ['$anio', 100] }, '$semana'] } } },
        { $match: { _id: { $lte: semanaActual } } }, { $sort: { _id: -1 } }, { $limit: 1 },
      ]),
      FciRqAjuste.findOne({ operacion, periodo }).lean(),
    ]);
    const ventaBruta = await ventaEstimada(operacion, lunes);

    // Un producto puede tener varios códigos: todo se suma en su código principal.
    const principal = new Map(), ficha = new Map();
    odooItems.forEach(o => { ficha.set(o.item, o); o.codigos.forEach(c => principal.set(c, o.item)); });
    const cod = c => principal.get(String(c)) || String(c);

    const receta = new Map(); // ítem → sus líneas
    recetas.forEach(r => { const k = cod(r.item); (receta.get(k) || receta.set(k, []).get(k)).push(r); });
    const sePide = new Set(itemsRq.map(cod)); // ítems que van en el RQ: ahí se detiene la explosión

    const explosion = new Map(), nombres = new Map(), sinReceta = new Map();
    const agregar = (item, q) => explosion.set(item, (explosion.get(item) || 0) + q);
    const explotar = (item, q, canal, camino) => {
      // El canal (mesa/llevar/delivery) filtra solo la receta del plato; las subrecetas van completas.
      receta.get(item).filter(l => !canal || l[canal]).forEach(l => {
        const insumo = cod(l.insumo), necesario = q * l.cantidad / (l.batch || 1);
        if (!nombres.has(insumo)) nombres.set(insumo, l.nombreInsumo);
        if (receta.has(insumo) && !sePide.has(insumo) && !camino.has(insumo)) explotar(insumo, necesario, null, new Set([...camino, insumo]));
        else agregar(insumo, necesario);
      });
    };

    const platoDe = new Map(datos.platos.map(p => [p.k, p]));
    datos.canales.forEach(c => {
      datos.platos.forEach(p => {
        const venta = (p.ventas[c.canal] || []).reduce((a, b) => a + b, 0);
        const a = datos.ajustes[c.canal]?.[p.k] || {};
        const q = Math.max(0, Math.round(c.historico ? venta / c.historico * c.proyectado : 0) + (a.e || 0) + (a.o || 0));
        if (!q) return;
        const item = cod(platoDe.get(p.k).spring);
        if (receta.has(item)) explotar(item, q, CANAL_RECETA[c.canal] || 'mesa', new Set([item]));
        else if (sePide.has(item)) agregar(item, q); // se compra y se vende tal cual
        else sinReceta.set(p.nombre, (sinReceta.get(p.nombre) || 0) + q);
      });
    });

    const semanaConteo = ultimoConteo[0]?._id || 0;
    const conteos = semanaConteo ? await InventarioSemanal.find(
      { operacion, anio: Math.floor(semanaConteo / 100), semana: semanaConteo % 100 }, '-_id item conteo').lean() : [];
    const acumular = (filas, campo) => filas.reduce((m, f) => m.set(cod(f.item), (m.get(cod(f.item)) || 0) + f[campo]), new Map());
    const conteo = acumular(conteos, 'conteo'), consumo = acumular(estimados, 'cantidad');
    const hayIngreso = odooItems.some(o => o.periodo === semanaActual);

    const todos = new Set([...explosion.keys(), ...consumo.keys(), ...Object.keys(guardado?.items || {})]);
    const filas = [...todos].map(item => {
      const o = ficha.get(item);
      const exp = explosion.get(item) || 0, inv = conteo.get(item) || 0, con = consumo.get(item) || 0;
      const ing = hayIngreso ? (o?.ingreso || 0) : 0;
      return {
        item, nombre: o?.nombre || nombres.get(item) || '', uom: o?.uom || '',
        explosion: exp, seguridad: exp * SEGURIDAD, conteo: inv, ingreso: ing, consumo: con,
        saldo: Math.max(0, inv + ing - con),
        costo: o?.ultimoCosto || o?.costoPromedio || 0,
        origenCosto: o?.ultimoCosto ? 'última' : o?.costoPromedio ? 'promedio' : '',
      };
    });

    res.json({
      operacion, periodo, lunes: datos.lunes, hasta: datos.hasta, semanaActual, semanaConteo,
      sincronizadoEn: odooItems[0]?.sincronizadoEn || null, hayIngreso,
      sinReceta: [...sinReceta].sort((a, b) => b[1] - a[1]).map(([nombre, cantidad]) => ({ nombre, cantidad })),
      filas, items: guardado?.items || {},
      ventaBruta, recargos: guardado?.recargos ?? RECARGOS,
      guardado: guardado ? { updatedBy: guardado.updatedBy, updatedAt: guardado.updatedAt } : null,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.put('/rq', async (req, res) => {
  try {
    const { operacion, semana, items, recargos } = req.body || {};
    const lunes = semana && lunesObjetivo(semana);
    if (!operacion || !lunes || !items) return res.status(400).json({ error: 'Faltan datos' });
    const limpio = {};
    Object.entries(items).filter(([k]) => /^[^.$]{1,30}$/.test(k)).forEach(([k, v]) => {
      const a = Number(v?.a) || 0;
      const d = Array.from({ length: 6 }, (_, i) => Math.max(0, Number(v?.d?.[i]) || 0));
      if (a || d.some(Boolean)) limpio[k] = { a, d };
    });
    await FciRqAjuste.updateOne(
      { operacion: String(operacion), periodo: periodoDe(lunes) },
      { $set: { items: limpio, recargos: Math.min(100, Math.max(0, Number(recargos) || 0)), updatedBy: req.user.username || '' } },
      { upsert: true },
    );
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
