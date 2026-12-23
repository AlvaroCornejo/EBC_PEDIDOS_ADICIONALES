/* ═══════════════════════════════════════════════════════════════
   FCI — fci.js. Módulo separado de app.js (usa sus helpers:
   GET, PUT, esc, toast). Prefijo fci*. Solo ADMIN.
   Paso 1 (Ingresos): pax/transacciones por día de la semana que viene =
   promedio de las 4 semanas previas; venta = cantidad × ticket promedio.
   El usuario puede cambiar cantidades, ticket y el importe de COMERCIAL.
═══════════════════════════════════════════════════════════════ */

const FCI_DIAS = ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'];
const FCI_NOMBRE = { 'EN EL LOCAL': 'LOCAL', 'PARA LLEVAR': 'TO GO' };
const fciN = v => v ? Math.round(v).toLocaleString('en-US') : '-';
const fciS = v => v ? 'S/ ' + Math.round(v).toLocaleString('en-US') : '-';
const fciT = v => v ? 'S/ ' + v.toFixed(2) : '-';
const fciSuma = a => a.reduce((s, v) => s + v, 0);

async function viewFci(container) {
  let data = null, edit = null, sucio = false;
  container.innerHTML = `
    <style>
      .fci-t td,.fci-t th{text-align:right;white-space:nowrap}
      .fci-t td:first-child,.fci-t th:first-child{text-align:left}
      .fci-t input{width:90px;text-align:right;padding:2px 6px;background:#e0f2fe}
      .fci-t input.fci-edit{background:#fef08a}
      .fci-t tr.fci-tot td{font-weight:700;border-top:2px solid var(--border)}
      .fci-t .fci-p{background:#eef2ff;font-weight:600}
    </style>
    <div class="page-header"><div class="page-title">🧮 FCI — Paso 1: Ingresos</div></div>
    <div class="page-body">
      <div class="card mb-16" style="padding:14px">
        <div class="filter-bar" style="flex-wrap:wrap;gap:12px;align-items:flex-end">
          <div><label class="form-label">Operación</label><select id="fci-op" class="form-control" style="width:160px"></select></div>
          <div><label class="form-label">Semana a pronosticar</label><input type="date" id="fci-semana" class="form-control" style="width:170px"></div>
          <button class="btn btn-primary" id="fci-guardar" disabled>💾 Guardar</button>
          <button class="btn btn-outline" id="fci-restaurar" disabled title="Vuelve al promedio de las 4 semanas">↺ Restaurar propuesta</button>
          <span id="fci-info" class="text-muted" style="font-size:12px"></span>
        </div>
      </div>
      <div id="fci-res"></div>
    </div>`;
  const $ = id => document.getElementById(id);
  const res = $('fci-res');

  const base = () => data.semanas.filter(s => s.tipo === 'base');
  const de = (s, c) => s.datos[c] || { qty: Array(7).fill(0), venta: Array(7).fill(0) };
  const propQty = (c, d) => Math.round(fciSuma(base().map(s => de(s, c).qty[d])) / base().length);
  const propTicket = c => {
    const q = fciSuma(base().map(s => fciSuma(de(s, c).qty)));
    return q ? Math.round(fciSuma(base().map(s => fciSuma(de(s, c).venta))) / q * 100) / 100 : 0;
  };
  const qty = (c, d) => edit.qty[c]?.[d] ?? propQty(c, d);
  const ticket = c => edit.ticket[c] ?? propTicket(c);
  const qtySem = c => fciSuma(FCI_DIAS.map((_, d) => qty(c, d)));
  const venta = c => qtySem(c) * ticket(c);
  const ventaTotal = () => fciSuma(data.canales.map(venta)) + edit.comercial;
  const nombre = c => esc(FCI_NOMBRE[c] || c);
  const unidad = c => data.canalesPax.includes(c) ? 'Pax' : 'Transacciones';
  const fecha = s => s.split('-').reverse().slice(0, 2).join('/');
  const tituloSem = s => s.tipo === 'anioAnt' ? `AÑO ANT<br><small>SEM ${s.periodo}</small>`
    : `SEM ${s.periodo % 100}<br><small>${s.tipo === 'curso' ? 'en curso' : fecha(s.lunes)}</small>`;
  const inp = (attrs, val, editado, paso = 1) =>
    `<input type="number" min="0" step="${paso}" class="form-control ${editado ? 'fci-edit' : ''}" value="${val}" ${attrs}>`;
  const tabla = (titulo, cab, filas) => `<div class="card mb-16" style="padding:14px">
      <div style="font-weight:700;margin-bottom:8px">${titulo}</div>
      <div class="table-wrap"><table class="data-table fci-t" style="font-size:12px"><thead><tr>${cab}</tr></thead><tbody>${filas}</tbody></table></div></div>`;

  function resumen() {
    const cab = `<th>Canal</th>${data.semanas.map(s => `<th>${tituloSem(s)}</th>`).join('')}<th class="fci-p">PRONÓST.</th>`;
    const fila = (label, vals, pron, fmt, cls = '') =>
      `<tr class="${cls}"><td>${label}</td>${vals.map(v => `<td>${fmt(v)}</td>`).join('')}<td class="fci-p">${fmt(pron)}</td></tr>`;
    const q = (s, c) => fciSuma(de(s, c).qty), v = (s, c) => fciSuma(de(s, c).venta);
    const pax = data.canales.map(c => fila(nombre(c), data.semanas.map(s => q(s, c)), qtySem(c), fciN)).join('');
    const soles = data.canales.map(c => fila(nombre(c), data.semanas.map(s => v(s, c)), venta(c), fciS)).join('')
      + fila('COMERCIAL', data.semanas.map(s => v(s, 'COMERCIAL')), edit.comercial, fciS)
      + fila('TOTAL', data.semanas.map(s => fciSuma([...data.canales, 'COMERCIAL'].map(c => v(s, c)))), ventaTotal(), fciS, 'fci-tot');
    const tkt = data.canales.map(c => fila(nombre(c), data.semanas.map(s => q(s, c) ? v(s, c) / q(s, c) : 0), ticket(c), fciT)).join('');
    return tabla('Pax / Transacciones', cab, pax) + tabla('Venta bruta (S/)', cab, soles) + tabla('Ticket promedio', cab, tkt);
  }

  function pronostico() {
    const filas = data.canales.map(c => `<tr><td>${nombre(c)} <small class="text-muted">${unidad(c)}</small></td>
        <td>${fciN(qtySem(c))}</td>
        <td>${inp(`data-ticket="${esc(c)}"`, ticket(c).toFixed(2), edit.ticket[c] != null, '0.01')}</td>
        <td>${fciS(venta(c))}</td></tr>`).join('')
      + `<tr><td>COMERCIAL <small class="text-muted">importe total</small></td><td>-</td><td>-</td>
          <td>${inp('data-comercial="1"', edit.comercial || '', edit.comercial > 0, '0.01')}</td></tr>
        <tr class="fci-tot"><td>TOTAL</td><td></td><td></td><td>${fciS(ventaTotal())}</td></tr>`;
    return tabla(`Pronóstico semana ${data.periodo % 100} (${fecha(data.lunes)} al ${fecha(data.hasta)})`,
      '<th>Canal</th><th>Pax / Trans.</th><th>Ticket promedio</th><th>Venta bruta esperada</th>', filas);
  }

  function diario(c) {
    const cab = `<th>Día</th>${data.semanas.map(s => `<th>${tituloSem(s)}</th>`).join('')}<th class="fci-p">PRONÓST.</th>`;
    const filas = FCI_DIAS.map((dia, d) => `<tr><td>${dia}</td>
        ${data.semanas.map(s => `<td>${fciN(de(s, c).qty[d])}</td>`).join('')}
        <td class="fci-p">${inp(`data-canal="${esc(c)}" data-dia="${d}"`, qty(c, d), edit.qty[c]?.[d] != null)}</td></tr>`).join('')
      + `<tr class="fci-tot"><td>TOTAL</td>${data.semanas.map(s => `<td>${fciN(fciSuma(de(s, c).qty))}</td>`).join('')}<td class="fci-p">${fciN(qtySem(c))}</td></tr>`;
    return tabla(`${unidad(c)} — ${nombre(c)}`, cab, filas);
  }

  function pintar() {
    if (!data.canales.length) { res.innerHTML = '<div class="card" style="padding:14px">No hay venta en las semanas de referencia.</div>'; return; }
    res.innerHTML = pronostico() + resumen() + data.canales.map(diario).join('');
  }

  function marcarSucio(v) {
    sucio = v;
    $('fci-guardar').disabled = !v;
    const g = data?.guardado;
    $('fci-info').textContent = v ? 'Hay cambios sin guardar'
      : g ? `Guardado por ${g.updatedBy} el ${new Date(g.updatedAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })}` : 'Propuesta: promedio de las 4 semanas previas';
  }

  async function cargar() {
    const op = $('fci-op').value;
    if (!op) return;
    res.innerHTML = '<div class="text-muted text-center py-24">⏳ Cargando...</div>';
    $('fci-guardar').disabled = $('fci-restaurar').disabled = true;
    try {
      const d = await GET(`/fci/ingresos?operacion=${encodeURIComponent(op)}&semana=${$('fci-semana').value}`);
      if (op !== $('fci-op').value) return;
      data = d;
      $('fci-semana').value = d.lunes;
      edit = { qty: structuredClone(d.guardado?.qty || {}), ticket: { ...(d.guardado?.ticket || {}) }, comercial: d.guardado?.comercial || 0 };
      pintar();
      marcarSucio(false);
      $('fci-restaurar').disabled = false;
    } catch (e) { res.innerHTML = `<div class="card" style="padding:14px;color:red">${esc(e.message)}</div>`; }
  }

  // Al cambiar un dato: se recalcula todo y se devuelve el foco a la casilla que seguía.
  res.addEventListener('change', e => {
    const el = e.target;
    const val = el.value === '' ? null : Math.max(0, Number(el.value) || 0);
    if (el.dataset.canal) {
      const c = el.dataset.canal, d = el.dataset.dia;
      edit.qty[c] = edit.qty[c] || {};
      if (val == null) delete edit.qty[c][d]; else edit.qty[c][d] = Math.round(val);
    } else if (el.dataset.ticket) {
      if (val == null) delete edit.ticket[el.dataset.ticket]; else edit.ticket[el.dataset.ticket] = val;
    } else if (el.dataset.comercial) edit.comercial = val || 0;
    else return;
    marcarSucio(true);
    setTimeout(() => {
      const a = document.activeElement;
      const sel = a?.dataset?.canal ? `[data-canal="${a.dataset.canal}"][data-dia="${a.dataset.dia}"]`
        : a?.dataset?.ticket ? `[data-ticket="${a.dataset.ticket}"]` : a?.dataset?.comercial ? '[data-comercial]' : null;
      const y = window.scrollY;
      pintar();
      window.scrollTo(0, y);
      if (sel) { const n = res.querySelector(sel); n?.focus({ preventScroll: true }); n?.select(); }
    }, 0);
  });

  const confirmarSalida = () => !sucio || confirm('Hay cambios sin guardar. ¿Descartarlos?');
  let opAnterior = '', semAnterior = '';
  const alCambiarFiltro = () => {
    if (!confirmarSalida()) { $('fci-op').value = opAnterior; $('fci-semana').value = semAnterior; return; }
    opAnterior = $('fci-op').value; semAnterior = $('fci-semana').value;
    sucio = false;
    cargar().then(() => { semAnterior = $('fci-semana').value; });
  };
  $('fci-op').addEventListener('change', alCambiarFiltro);
  $('fci-semana').addEventListener('change', alCambiarFiltro);
  $('fci-restaurar').addEventListener('click', () => {
    edit = { qty: {}, ticket: {}, comercial: edit.comercial };
    pintar();
    marcarSucio(true);
  });
  $('fci-guardar').addEventListener('click', async () => {
    try {
      await PUT('/fci/ingresos', { operacion: data.operacion, semana: data.lunes, ...edit });
      data.guardado = { updatedBy: S.user.username, updatedAt: new Date().toISOString() };
      marcarSucio(false);
      toast('Pronóstico guardado', 'success');
    } catch (e) { toast(e.message, 'error'); }
  });

  try {
    const ops = await GET('/fci/operaciones');
    $('fci-op').innerHTML = ops.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
    if (ops.includes('CDLAO')) $('fci-op').value = 'CDLAO';
    opAnterior = $('fci-op').value;
    await cargar();
    semAnterior = $('fci-semana').value;
  } catch (e) { res.innerHTML = `<div class="card" style="padding:14px;color:red">${esc(e.message)}</div>`; }
}
