const express = require('express');
const auth = require('../middleware/auth');
const VentaDiaria = require('../models/VentaDiaria');
const FciIngreso = require('../models/FciIngreso');
const FciPlato = require('../models/FciPlato');
const FciPlatoVenta = require('../models/FciPlatoVenta');
const FciPlatoAjuste = require('../models/FciPlatoAjuste');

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
router.get('/platos', async (req, res) => {
  try {
    const operacion = String(req.query.operacion || '');
    const lunes = lunesObjetivo(req.query.semana);
    if (!operacion || !lunes) return res.status(400).json({ error: 'Falta operación o semana' });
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
    const plato = (tipo, inforest, nombre) => {
      const k = `${tipo}-${inforest}`;
      if (!porPlato.has(k)) porPlato.set(k, { k, tipo, inforest, nombre, ventas: {} });
      return porPlato.get(k);
    };
    platos.forEach(p => plato(p.tipo, p.inforest, p.nombre));
    filas.forEach(f => {
      const p = plato(f.tipo, f.inforest, f.nombre);
      const v = p.ventas[f.canal] || (p.ventas[f.canal] = periodos.map(() => 0));
      v[periodos.indexOf(f.periodo)] += f.cantidad;
    });

    res.json({
      operacion, periodo, lunes: iso(lunes), hasta: iso(sumar(lunes, 6)),
      periodos, conDetalle, canales, platos: [...porPlato.values()],
      ajustes: guardado?.ajustes || {},
      guardado: guardado ? { updatedBy: guardado.updatedBy, updatedAt: guardado.updatedAt } : null,
    });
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

module.exports = router;
