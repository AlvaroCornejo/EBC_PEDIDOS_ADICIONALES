/**
 * Importación de "EBC VENTAS DETALLE FCI.xlsx" (hojas DETALLE_FCI y HOMOLOGACIONES) a MongoDB.
 * Reemplaza FciPlatoVenta y FciPlato; solo si ambas hojas traen filas válidas.
 *
 * Uso: node scripts/importFciDetalle.js [ruta_excel] [--dry]   (--dry: solo resumen, no toca MongoDB)
 */
require('dotenv').config();
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');
const ExcelJS  = require('exceljs');
const FciPlato = require('../models/FciPlato');
const FciPlatoVenta = require('../models/FciPlatoVenta');

const DRY = process.argv.includes('--dry');
const FILE_PATH = process.argv.slice(2).find(a => !a.startsWith('--'))
  || 'C:/Users/CORP.PROCESOS/Box/EBC/EBC AI/EBC AI BASES/EBC VENTAS/EBC VENTAS DETALLE FCI.xlsx';

// En este Excel CDLAO viene como CDLA.
const OPERACION = { CDLA: 'CDLAO' };
const cellVal = c => (c && typeof c === 'object' ? c.result ?? c.text ?? '' : c);
const str  = v => String(cellVal(v) ?? '').trim();
const num  = v => { const n = Number(cellVal(v)); return Number.isFinite(n) ? n : 0; };
const norm = s => str(s).toUpperCase();
const op   = v => OPERACION[norm(v)] || norm(v);
// Canales que en este Excel tienen otro nombre que en la venta diaria.
const CANAL = { 'CAMP HABERES': 'HABERES' };

function hoja(wb, nombre, columnas) {
  const ws = wb.getWorksheet(nombre);
  if (!ws) throw new Error(`No se encontró la hoja "${nombre}"`);
  const header = {};
  ws.getRow(1).eachCell((cell, col) => { header[norm(cell.value)] = col; });
  const falt = columnas.filter(c => !header[c]);
  if (falt.length) throw new Error(`"${nombre}": faltan columnas: ${falt.join(', ')}`);
  const filas = [];
  ws.eachRow((row, i) => { if (i > 1) filas.push(c => row.values[header[c]]); });
  return filas;
}

(async () => {
  console.log('Leyendo', FILE_PATH);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE_PATH);

  const ventas = new Map();
  hoja(wb, 'DETALLE_FCI', ['OPERACION', 'INFOREST', 'PRODUCTO', 'TIPO', 'CANAL', 'AÑO', 'SEMANA', 'CANTIDAD']).forEach(g => {
    const d = { operacion: op(g('OPERACION')), tipo: norm(g('TIPO')), inforest: num(g('INFOREST')), nombre: str(g('PRODUCTO')),
      canal: CANAL[norm(g('CANAL'))] || norm(g('CANAL')), periodo: num(g('AÑO')) * 100 + num(g('SEMANA')), cantidad: num(g('CANTIDAD')) };
    if (!d.operacion || !d.inforest || !d.canal || !num(g('AÑO')) || !num(g('SEMANA'))) return;
    const k = [d.operacion, d.tipo, d.inforest, d.canal, d.periodo].join('|');
    if (ventas.has(k)) ventas.get(k).cantidad += d.cantidad; else ventas.set(k, d);
  });

  const platos = new Map();
  hoja(wb, 'HOMOLOGACIONES', ['OPERACION', 'TIPO', 'INFOREST', 'NOMBRE', 'SPRING']).forEach(g => {
    const p = { operacion: op(g('OPERACION')), tipo: norm(g('TIPO')), inforest: num(g('INFOREST')), nombre: str(g('NOMBRE')), spring: num(g('SPRING')) };
    if (p.operacion && p.inforest) platos.set([p.operacion, p.tipo, p.inforest].join('|'), p);
  });

  console.log(`DETALLE_FCI: ${ventas.size} filas · HOMOLOGACIONES: ${platos.size} platos`);
  if (!ventas.size || !platos.size) { console.log('⚠ Sin filas válidas — se conserva lo existente.'); process.exit(0); }
  if (DRY) { console.log('DRY RUN (no se escribe en MongoDB).'); process.exit(0); }

  await mongoose.connect(process.env.MONGODB_URI);
  for (const [Modelo, docs] of [[FciPlatoVenta, [...ventas.values()]], [FciPlato, [...platos.values()]]]) {
    await Modelo.deleteMany({});
    for (let i = 0; i < docs.length; i += 2000) await Modelo.insertMany(docs.slice(i, i + 2000), { ordered: false });
  }
  console.log('✅ Detalle FCI importado.');
  await mongoose.disconnect();
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
