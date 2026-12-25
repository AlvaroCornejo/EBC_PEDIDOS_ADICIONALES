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

// Contenedor del FCI: una pestaña por paso.
function viewFci(container) {
  const pasos = [['ingresos', '1. Ingresos', viewFciIngresos], ['platos', '2. Platos', viewFciPlatos], ['rq', '3. RQ', viewFciRq]];
  container.innerHTML = `<div style="display:flex;gap:6px;padding:8px 16px 0">${pasos.map(p => `<button class="btn btn-outline btn-sm" data-paso="${p[0]}">Paso ${p[1]}</button>`).join('')}</div><div id="fci-paso"></div>`;
  const botones = [...container.querySelectorAll('[data-paso]')];
  const ir = id => {
    const actual = document.getElementById('fci-paso');
    if (actual.dataset.sucio === '1' && !confirm('Hay cambios sin guardar. ¿Descartarlos?')) return;
    const nuevo = document.createElement('div');   // nodo nuevo: descarta los eventos del paso anterior
    nuevo.id = 'fci-paso';
    actual.replaceWith(nuevo);
    botones.forEach(b => { b.classList.toggle('btn-primary', b.dataset.paso === id); b.classList.toggle('btn-outline', b.dataset.paso !== id); });
    pasos.find(p => p[0] === id)[2](nuevo);
  };
  botones.forEach(b => b.addEventListener('click', () => ir(b.dataset.paso)));
  ir('ingresos');
}

async function viewFciIngresos(container) {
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
    : `SEM ${s.periodo % 100}<br><small>${fecha(s.lunes)}</small>`;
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
    container.dataset.sucio = v ? '1' : '';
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

// ── Paso 2: platos esperados = ratio (4 semanas, por 1,000 pax/trans.) × proyección del paso 1 + ajustes ──
async function viewFciPlatos(container) {
  let data = null, ajustes = {}, canal = '', sucio = false;
  container.innerHTML = `
    <style>
      .fci-t td,.fci-t th{text-align:right;white-space:nowrap}
      .fci-t .fci-l{text-align:left}
      .fci-t input{width:80px;text-align:right;padding:2px 6px;background:#e0f2fe}
      .fci-t input.fci-edit{background:#fef08a}
      .fci-t tfoot td{font-weight:700;border-top:2px solid var(--border)}
      .fci-t .fci-p{background:#eef2ff;font-weight:600}
      .fci-t thead th{position:sticky;top:0;z-index:1}
    </style>
    <div class="page-header"><div class="page-title">🧮 FCI — Paso 2: Platos</div></div>
    <div class="page-body">
      <div class="card mb-16" style="padding:14px">
        <div class="filter-bar" style="flex-wrap:wrap;gap:12px;align-items:flex-end">
          <div><label class="form-label">Operación</label><select id="fcp-op" class="form-control" style="width:160px"></select></div>
          <div><label class="form-label">Semana a pronosticar</label><input type="date" id="fcp-semana" class="form-control" style="width:170px"></div>
          <div><label class="form-label">Buscar plato</label><input type="text" id="fcp-buscar" class="form-control" style="width:220px" placeholder="Nombre o código"></div>
          <label style="font-size:13px;display:flex;gap:6px;align-items:center"><input type="checkbox" id="fcp-solo"> Solo con venta o ajuste</label>
          <button class="btn btn-primary" id="fcp-guardar" disabled>💾 Guardar</button>
          <span id="fcp-info" class="text-muted" style="font-size:12px"></span>
        </div>
        <div id="fcp-canales" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px"></div>
      </div>
      <div id="fcp-res"></div>
    </div>`;
  const $ = id => document.getElementById(id);
  const res = $('fcp-res');
  const dec = v => v ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '-';

  // c = canal; sin indicar, el de la pestaña activa. La pestaña TOTAL no es un canal.
  const info = (c = canal) => data.canales.find(x => x.canal === c);
  const semanas = (p, c = canal) => p.ventas[c] || data.periodos.map(() => 0);
  const vendido = (p, c = canal) => fciSuma(semanas(p, c));
  const ratio = (p, c = canal) => info(c).historico ? vendido(p, c) / info(c).historico * 1000 : 0;
  const proy = (p, c = canal) => ratio(p, c) * info(c).proyectado / 1000;
  const aj = (p, c = canal) => ajustes[c]?.[p.k] || {};
  const total = (p, c = canal) => Math.round(proy(p, c)) + (aj(p, c).e || 0) + (aj(p, c).o || 0);
  const totalCanales = p => fciSuma(data.canales.map(c => total(p, c.canal)));
  const tieneDato = (p, c) => vendido(p, c) || aj(p, c).e || aj(p, c).o;
  const esTotal = () => canal === 'TOTAL';

  function marcarSucio(v) {
    sucio = v;
    container.dataset.sucio = v ? '1' : '';
    $('fcp-guardar').disabled = !v;
    const g = data?.guardado;
    $('fcp-info').textContent = v ? 'Hay cambios sin guardar'
      : g ? `Guardado por ${g.updatedBy} el ${new Date(g.updatedAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })}` : '';
  }

  function visibles() {
    const q = $('fcp-buscar').value.trim().toLowerCase();
    const solo = $('fcp-solo').checked;
    return data.platos.filter(p => (!q || p.nombre.toLowerCase().includes(q) || String(p.inforest) === q)
      && (!solo || (esTotal() ? data.canales.some(c => tieneDato(p, c.canal)) : tieneDato(p))));
  }

  function totales(lista) {
    const s = f => fciSuma(lista.map(p => f(p)));
    const tf = res.querySelector('tfoot');
    if (tf) tf.innerHTML = `<tr><td class="fci-l" colspan="3">TOTAL (${lista.length} platos)</td>
      ${data.periodos.map((_, i) => `<td>${dec(s(p => semanas(p)[i]))}</td>`).join('')}
      <td>${dec(s(vendido))}</td><td>${dec(s(ratio))}</td><td>${dec(s(p => Math.round(proy(p))))}</td>
      <td>${dec(s(p => aj(p).e || 0))}</td><td>${dec(s(p => aj(p).o || 0))}</td><td class="fci-p">${dec(s(total))}</td></tr>`;
  }

  // Pestaña TOTAL: platos esperados de cada canal y la suma, solo lectura.
  function pintarTotal() {
    const lista = visibles().map(p => ({ p, t: totalCanales(p) })).sort((a, b) => b.t - a.t || a.p.nombre.localeCompare(b.p.nombre));
    const suma = f => fciSuma(lista.map(x => f(x.p)));
    res.innerHTML = `<div class="card" style="padding:14px">
      <div style="margin-bottom:8px;font-size:13px"><b>Semana ${data.periodo % 100}</b> · platos esperados por canal</div>
      <div class="table-wrap" style="max-height:65vh;overflow:auto"><table class="data-table fci-t" style="font-size:12px">
        <thead><tr><th class="fci-l">Tipo</th><th class="fci-l">Código</th><th class="fci-l">Plato</th>
          ${data.canales.map(c => `<th>${esc(FCI_NOMBRE[c.canal] || c.canal)}</th>`).join('')}<th class="fci-p">TOTAL</th></tr></thead>
        <tbody>${lista.map(({ p, t }) => `<tr><td class="fci-l">${esc(p.tipo)}</td><td class="fci-l">${p.inforest}</td><td class="fci-l">${esc(p.nombre)}</td>
          ${data.canales.map(c => `<td>${dec(total(p, c.canal))}</td>`).join('')}<td class="fci-p">${dec(t)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td class="fci-l" colspan="3">TOTAL (${lista.length} platos)</td>
          ${data.canales.map(c => `<td>${dec(suma(p => total(p, c.canal)))}</td>`).join('')}<td class="fci-p">${dec(suma(totalCanales))}</td></tr></tfoot></table></div></div>`;
  }

  function pintar() {
    const boton = (id, texto) => `<button class="btn btn-sm ${id === canal ? 'btn-primary' : 'btn-outline'}" data-c="${esc(id)}">${esc(texto)}</button>`;
    $('fcp-canales').innerHTML = data.canales.map(c => boton(c.canal, FCI_NOMBRE[c.canal] || c.canal)).join('')
      + (data.canales.length ? boton('TOTAL', 'TOTAL') : '');
    if (esTotal() && data.canales.length) return pintarTotal();
    const c = info();
    if (!c) { res.innerHTML = '<div class="card" style="padding:14px">No hay canales con venta para esta operación.</div>'; return; }
    const lista = visibles().sort((a, b) => vendido(b) - vendido(a) || a.nombre.localeCompare(b.nombre));
    const unidad = canal === 'EN EL LOCAL' ? 'Pax' : 'Transacciones';
    const avisos = [];
    const faltan = data.periodos.filter(p => !data.conDetalle.includes(p));
    if (faltan.length) avisos.push(`Sin detalle de platos en la(s) semana(s) ${faltan.map(p => p % 100).join(', ')}`);
    if (canal === 'COMERCIAL') avisos.push('Comercial no tiene pax: solo se usan los ajustes');
    const inp = (p, campo) => `<input type="number" step="1" class="form-control ${aj(p)[campo] ? 'fci-edit' : ''}" data-k="${p.k}" data-campo="${campo}" value="${aj(p)[campo] || ''}">`;
    res.innerHTML = `<div class="card" style="padding:14px">
      <div style="margin-bottom:8px;font-size:13px"><b>Semana ${data.periodo % 100}</b> ·
        ${canal === 'COMERCIAL' ? '' : `${unidad} proyectados: <b>${fciN(c.proyectado)}</b>${c.incluyeHaberes ? ' (Local + Haberes)' : ''} · base 4 semanas: <b>${fciN(c.historico)}</b>`}
        ${avisos.map(a => `<span style="color:#b45309;font-weight:600">⚠ ${a}</span>`).join(' ')}</div>
      <div class="table-wrap" style="max-height:65vh;overflow:auto"><table class="data-table fci-t" style="font-size:12px">
        <thead><tr><th class="fci-l">Tipo</th><th class="fci-l">Código</th><th class="fci-l">Plato</th>
          ${data.periodos.map(p => `<th>SEM ${p % 100}</th>`).join('')}
          <th>Total 4 sem</th><th>Ratio x 1,000</th><th>Proyección</th><th>Ajuste evento</th><th>Otros ajustes</th><th class="fci-p">Esperado</th></tr></thead>
        <tbody>${lista.map(p => `<tr><td class="fci-l">${esc(p.tipo)}</td><td class="fci-l">${p.inforest}</td><td class="fci-l">${esc(p.nombre)}</td>
          ${semanas(p).map(v => `<td>${dec(v)}</td>`).join('')}
          <td>${dec(vendido(p))}</td><td>${dec(ratio(p))}</td><td>${dec(Math.round(proy(p)))}</td>
          <td>${inp(p, 'e')}</td><td>${inp(p, 'o')}</td><td class="fci-p" id="fcp-t-${p.k}">${dec(total(p))}</td></tr>`).join('')}</tbody>
        <tfoot></tfoot></table></div></div>`;
    totales(lista);
  }

  async function cargar() {
    const op = $('fcp-op').value;
    if (!op) return;
    res.innerHTML = '<div class="text-muted text-center py-24">⏳ Cargando...</div>';
    $('fcp-guardar').disabled = true;
    try {
      const d = await GET(`/fci/platos?operacion=${encodeURIComponent(op)}&semana=${$('fcp-semana').value}`);
      if (op !== $('fcp-op').value) return;
      data = d;
      $('fcp-semana').value = d.lunes;
      ajustes = structuredClone(d.ajustes);
      if (canal !== 'TOTAL' && !d.canales.some(c => c.canal === canal)) canal = d.canales[0]?.canal || '';
      pintar();
      marcarSucio(false);
    } catch (e) { res.innerHTML = `<div class="card" style="padding:14px;color:red">${esc(e.message)}</div>`; }
  }

  // Solo se actualiza la fila y los totales: la lista puede tener miles de platos.
  res.addEventListener('change', e => {
    const { k, campo } = e.target.dataset;
    if (!k) return;
    const porCanal = ajustes[canal] || (ajustes[canal] = {});
    const a = porCanal[k] || (porCanal[k] = {});
    a[campo] = Math.round(Number(e.target.value) || 0);
    e.target.classList.toggle('fci-edit', !!a[campo]);
    const p = data.platos.find(x => x.k === k);
    $(`fcp-t-${k}`).textContent = dec(total(p));
    totales(visibles());
    marcarSucio(true);
  });
  $('fcp-canales').addEventListener('click', e => { const c = e.target.dataset.c; if (c) { canal = c; pintar(); } });
  let espera;
  $('fcp-buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => data && pintar(), 250); });
  $('fcp-solo').addEventListener('change', () => data && pintar());

  let opAnterior = '', semAnterior = '';
  const alCambiarFiltro = async () => {
    if (sucio && !confirm('Hay cambios sin guardar. ¿Descartarlos?')) { $('fcp-op').value = opAnterior; $('fcp-semana').value = semAnterior; return; }
    sucio = false;
    opAnterior = $('fcp-op').value;
    await cargar();
    semAnterior = $('fcp-semana').value;
  };
  $('fcp-op').addEventListener('change', alCambiarFiltro);
  $('fcp-semana').addEventListener('change', alCambiarFiltro);
  $('fcp-guardar').addEventListener('click', async () => {
    try {
      await PUT('/fci/platos', { operacion: data.operacion, semana: data.lunes, ajustes });
      data.guardado = { updatedBy: S.user.username, updatedAt: new Date().toISOString() };
      marcarSucio(false);
      toast('Ajustes guardados', 'success');
    } catch (e) { toast(e.message, 'error'); }
  });

  try {
    const ops = await GET('/fci/operaciones');
    $('fcp-op').innerHTML = ops.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
    if (ops.includes('AASI')) $('fcp-op').value = 'AASI';
    opAnterior = $('fcp-op').value;
    await cargar();
    semAnterior = $('fcp-semana').value;
  } catch (e) { res.innerHTML = `<div class="card" style="padding:14px;color:red">${esc(e.message)}</div>`; }
}

// ── Paso 3: RQ = explosión + 20% − saldo estimado + ajuste; reparto a mano de martes a domingo ──
async function viewFciRq(container) {
  let data = null, items = {}, sucio = false;
  const DIAS = ['MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'];
  container.innerHTML = `
    <style>
      .fci-t td,.fci-t th{text-align:right;white-space:nowrap}
      .fci-t .fci-l{text-align:left}
      .fci-t input{width:64px;text-align:right;padding:2px 4px;background:#e0f2fe}
      .fci-t input.fci-edit{background:#fef08a}
      .fci-t tfoot td{font-weight:700;border-top:2px solid var(--border)}
      .fci-t .fci-p{background:#eef2ff;font-weight:600}
      .fci-t .fci-mal{color:#b91c1c;font-weight:700}
      .fci-t thead th{position:sticky;top:0;z-index:1}
    </style>
    <div class="page-header"><div class="page-title">🧮 FCI — Paso 3: RQ de insumos</div></div>
    <div class="page-body">
      <div class="card mb-16" style="padding:14px">
        <div class="filter-bar" style="flex-wrap:wrap;gap:12px;align-items:flex-end">
          <div><label class="form-label">Operación</label><select id="fcr-op" class="form-control" style="width:160px"></select></div>
          <div><label class="form-label">Semana a pronosticar</label><input type="date" id="fcr-semana" class="form-control" style="width:170px"></div>
          <div><label class="form-label">Buscar insumo</label><input type="text" id="fcr-buscar" class="form-control" style="width:220px" placeholder="Nombre o código"></div>
          <label style="font-size:13px;display:flex;gap:6px;align-items:center"><input type="checkbox" id="fcr-solo" checked> Solo con RQ o ajuste</label>
          <button class="btn btn-primary" id="fcr-guardar" disabled>💾 Guardar</button>
          <span id="fcr-info" class="text-muted" style="font-size:12px"></span>
        </div>
      </div>
      <div id="fcr-res"></div>
    </div>`;
  const $ = id => document.getElementById(id);
  const res = $('fcr-res');
  const r2 = v => Math.round(v * 100) / 100;
  const num = v => v ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-';
  const soles = v => v ? 'S/ ' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-';

  const aj = f => items[f.item]?.a || 0;
  const dias = f => items[f.item]?.d || [0, 0, 0, 0, 0, 0];
  const rq = f => r2(Math.max(0, f.explosion + f.seguridad - f.saldo + aj(f)));
  const lunes = f => r2(rq(f) - fciSuma(dias(f)));       // negativo = el reparto excede la RQ
  const valor = f => rq(f) * f.costo;
  const ventaNeta = () => data.ventaBruta / (1 + data.recargos / 100);
  function cabecera() {
    const total = fciSuma(data.filas.map(valor)), neta = ventaNeta();
    $('fcr-total').textContent = soles(total);
    $('fcr-neta').textContent = soles(neta);
    $('fcr-pct').textContent = neta ? (total / neta * 100).toFixed(1) + '%' : '-';
  }

  function marcarSucio(v) {
    sucio = v;
    container.dataset.sucio = v ? '1' : '';
    $('fcr-guardar').disabled = !v;
    const g = data?.guardado;
    $('fcr-info').textContent = v ? 'Hay cambios sin guardar'
      : g ? `Guardado por ${g.updatedBy} el ${new Date(g.updatedAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })}` : '';
  }

  function visibles() {
    const q = $('fcr-buscar').value.trim().toLowerCase();
    const solo = $('fcr-solo').checked;
    return data.filas.filter(f => (!q || f.nombre.toLowerCase().includes(q) || f.item === q)
      && (!solo || rq(f) || aj(f) || fciSuma(dias(f))));
  }

  const celdaLunes = f => lunes(f) < 0 ? `<span class="fci-mal" title="El reparto excede la RQ">excede ${num(-lunes(f))}</span>` : num(lunes(f));

  function totales() {
    const lista = visibles();
    const tf = res.querySelector('tfoot');
    if (tf) tf.innerHTML = `<tr><td class="fci-l" colspan="10">TOTAL (${lista.length} insumos)</td><td></td><td></td>
      <td colspan="${DIAS.length + 1}"></td><td></td><td class="fci-p">${soles(fciSuma(lista.map(valor)))}</td></tr>`;
    cabecera();
  }

  function pintar() {
    const lista = visibles().sort((a, b) => valor(b) - valor(a) || a.nombre.localeCompare(b.nombre));
    const avisos = [];
    if (!data.semanaConteo) avisos.push('No hay conteo: el inventario inicial va en cero');
    else if (data.semanaConteo % 100 !== data.semanaActual % 100 - 1 && data.semanaConteo !== data.semanaActual) avisos.push(`El último conteo es de la semana ${data.semanaConteo % 100}`);
    if (!data.hayIngreso) avisos.push('Sin datos de Odoo de esta semana: el ingreso programado va en cero');
    if (data.sinReceta.length) avisos.push(`${data.sinReceta.length} plato(s) sin receta no entran al cálculo`);
    const inp = (f, campo, v) => `<input type="number" step="any" ${campo === 'a' ? '' : 'min="0"'} class="form-control ${v ? 'fci-edit' : ''}" data-item="${esc(f.item)}" data-campo="${campo}" value="${v || ''}">`;
    res.innerHTML = `<div class="card" style="padding:14px">
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        ${[['Venta neta estimada', 'fcr-neta'], ['RQ valorizada (sin IGV)', 'fcr-total'], ['Compra / venta neta', 'fcr-pct']].map(([t, id]) =>
          `<div class="card" style="padding:8px 16px;min-width:170px"><div style="font-size:11px;color:var(--text-muted)">${t}</div><div id="${id}" style="font-weight:700;font-size:18px"></div></div>`).join('')}
        <div style="font-size:11px;color:var(--text-muted);align-self:flex-end">Venta bruta ${soles(data.ventaBruta)} sin IGV + recargo
          <input type="number" id="fcr-recargos" step="0.5" min="0" max="100" value="${data.recargos}" style="width:60px;text-align:right"> %</div>
      </div>
      <div style="margin-bottom:8px;font-size:13px"><b>Semana ${data.periodo % 100}</b>
        ${data.semanaConteo ? ` · conteo semana ${data.semanaConteo % 100}` : ''}
        ${avisos.map(a => `<div style="color:#b45309;font-weight:600">⚠ ${a}</div>`).join('')}
        ${data.sinReceta.length ? `<details style="margin-top:4px"><summary style="cursor:pointer">Ver platos sin receta</summary>${data.sinReceta.map(p => `${esc(p.nombre)} (${num(p.cantidad)})`).join(' · ')}</details>` : ''}</div>
      <div class="table-wrap" style="max-height:65vh;overflow:auto"><table class="data-table fci-t" style="font-size:12px">
        <thead><tr><th class="fci-l">Código</th><th class="fci-l">Insumo</th><th class="fci-l">UM</th>
          <th>Conteo</th><th>Ingreso prog.</th><th>Consumo est.</th><th>Saldo est.</th><th>Explosión</th><th>Seguridad 20%</th>
          <th>Ajuste</th><th class="fci-p">RQ</th><th>LUN</th>${DIAS.map(d => `<th>${d}</th>`).join('')}<th>Costo</th><th class="fci-p">Valor RQ</th></tr></thead>
        <tbody>${lista.map(f => `<tr data-fila="${esc(f.item)}"><td class="fci-l">${esc(f.item)}</td><td class="fci-l">${esc(f.nombre)}</td><td class="fci-l">${esc(f.uom)}</td>
          <td>${num(f.conteo)}</td><td>${num(f.ingreso)}</td><td>${num(f.consumo)}</td><td>${num(f.saldo)}</td><td>${num(f.explosion)}</td><td>${num(f.seguridad)}</td>
          <td>${inp(f, 'a', aj(f))}</td><td class="fci-p" data-c="rq">${num(rq(f))}</td><td data-c="lun">${celdaLunes(f)}</td>
          ${DIAS.map((_, i) => `<td>${inp(f, i, dias(f)[i])}</td>`).join('')}
          <td title="${f.origenCosto ? 'Costo ' + (f.origenCosto === 'última' ? 'de la última compra' : 'promedio') : 'Sin costo'}">${soles(f.costo)}${f.origenCosto === 'promedio' ? ' *' : ''}</td>
          <td class="fci-p" data-c="val">${soles(valor(f))}</td></tr>`).join('')}</tbody>
        <tfoot></tfoot></table></div>
      <div class="text-muted" style="font-size:11px;margin-top:6px">* costo promedio (sin compra previa). El lunes es la RQ menos lo repartido de martes a domingo.</div></div>`;
    totales();
  }

  async function cargar() {
    const op = $('fcr-op').value;
    if (!op) return;
    res.innerHTML = '<div class="text-muted text-center py-24">⏳ Calculando...</div>';
    $('fcr-guardar').disabled = true;
    try {
      const d = await GET(`/fci/rq?operacion=${encodeURIComponent(op)}&semana=${$('fcr-semana').value}`);
      if (op !== $('fcr-op').value) return;
      data = d;
      $('fcr-semana').value = d.lunes;
      items = structuredClone(d.items);
      pintar();
      marcarSucio(false);
    } catch (e) { res.innerHTML = `<div class="card" style="padding:14px;color:red">${esc(e.message)}</div>`; }
  }

  res.addEventListener('change', e => {
    if (e.target.id === 'fcr-recargos') {
      data.recargos = Math.min(100, Math.max(0, Number(e.target.value) || 0));
      cabecera();
      return marcarSucio(true);
    }
    const { item, campo } = e.target.dataset;
    if (item == null) return;
    const f = data.filas.find(x => x.item === item);
    const it = items[item] || (items[item] = { a: 0, d: [0, 0, 0, 0, 0, 0] });
    let v = r2(Number(e.target.value) || 0);
    if (campo === 'a') it.a = v;
    else {
      // El lunes no puede quedar negativo: se topa a lo que falta por repartir.
      const libre = r2(Math.max(0, rq(f) - (fciSuma(it.d) - it.d[campo])));
      v = Math.max(0, v);
      if (v > libre) { v = libre; toast(`Solo quedan ${num(libre)} por repartir`, 'warning'); }
      it.d[campo] = v;
    }
    e.target.value = v || '';
    e.target.classList.toggle('fci-edit', !!v);
    const tr = e.target.closest('tr');
    tr.querySelector('[data-c="rq"]').textContent = num(rq(f));
    tr.querySelector('[data-c="lun"]').innerHTML = celdaLunes(f);
    tr.querySelector('[data-c="val"]').textContent = soles(valor(f));
    totales();
    marcarSucio(true);
  });
  let espera;
  $('fcr-buscar').addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => data && pintar(), 250); });
  $('fcr-solo').addEventListener('change', () => data && pintar());

  let opAnterior = '', semAnterior = '';
  const alCambiarFiltro = async () => {
    if (sucio && !confirm('Hay cambios sin guardar. ¿Descartarlos?')) { $('fcr-op').value = opAnterior; $('fcr-semana').value = semAnterior; return; }
    sucio = false;
    opAnterior = $('fcr-op').value;
    await cargar();
    semAnterior = $('fcr-semana').value;
  };
  $('fcr-op').addEventListener('change', alCambiarFiltro);
  $('fcr-semana').addEventListener('change', alCambiarFiltro);
  $('fcr-guardar').addEventListener('click', async () => {
    if (data.filas.some(f => lunes(f) < 0)) return toast('Hay insumos cuyo reparto excede la RQ (lunes negativo)', 'error');
    try {
      await PUT('/fci/rq', { operacion: data.operacion, semana: data.lunes, items, recargos: data.recargos });
      data.guardado = { updatedBy: S.user.username, updatedAt: new Date().toISOString() };
      marcarSucio(false);
      toast('RQ guardada', 'success');
    } catch (e) { toast(e.message, 'error'); }
  });

  try {
    const ops = await GET('/fci/operaciones');
    $('fcr-op').innerHTML = ops.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
    if (ops.includes('AASI')) $('fcr-op').value = 'AASI';
    opAnterior = $('fcr-op').value;
    await cargar();
    semAnterior = $('fcr-semana').value;
  } catch (e) { res.innerHTML = `<div class="card" style="padding:14px;color:red">${esc(e.message)}</div>`; }
}
