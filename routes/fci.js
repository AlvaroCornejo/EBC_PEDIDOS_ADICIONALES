const express = require('express');
const auth = require('../middleware/auth');
const VentaDiaria = require('../models/VentaDiaria');
const FciIngreso = require('../models/FciIngreso');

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

module.exports = router;
