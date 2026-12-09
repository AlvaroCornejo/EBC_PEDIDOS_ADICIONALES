/**
 * Importación de "EBC VENTAS POR TURNOS DIA.xlsx" (hoja DOCUMENTOS: un documento de venta por fila)
 * a MongoDB, colección VentaTurnoDia. Agrega por operación + fecha + canal + turno + tipo (VENTA o
 * CORTESIA; venta = TOTAL BRUTA, bruto + redención bruta) y REEMPLAZA todo en cada corrida (el Excel solo trae los días recientes).
 * Solo reemplaza si el Excel trae filas válidas (no borra lo existente con un archivo vacío).
 *
 * Uso: node scripts/importVentasTurnosDia.js [ruta_excel] [--dry]   (--dry: solo muestra el resumen, no toca MongoDB)
 */
require('dotenv').config();
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');
const ExcelJS  = require('exceljs');
const VentaTurnoDia = require('../models/VentaTurnoDia');

const DRY = process.argv.includes('--dry');
const FILE_PATH = process.argv.slice(2).find(a => !a.startsWith('--'))
  || 'C:/Users/CORP.PROCESOS/Box/EBC/EBC AI/EBC AI BASES/EBC VENTAS/EBC VENTAS POR TURNOS DIA.xlsx';

const cellVal = c => (c && typeof c === 'object' && !(c instanceof Date) ? c.result ?? c.text ?? '' : c);
const str  = v => String(cellVal(v) ?? '').trim();
const num  = v => { const n = Number(cellVal(v)); return Number.isFinite(n) ? n : 0; };
const norm = s => String(s ?? '').trim().toUpperCase();

(async () => {
  console.log('Leyendo', FILE_PATH);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE_PATH);
  const ws = wb.getWorksheet('DOCUMENTOS') || wb.worksheets[0];

  const header = {};
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => { header[norm(cellVal(cell.value))] = col; });
  const COL = { operacion: 'OPERACION', canal: 'CANAL', fecha: 'FECHA', turno: 'TURNO', neta: 'TOTAL BRUTA', redencion: 'REDENCION BRUTA', incluir: 'INCLUIR', grupo: 'GRUPO', tipo: 'TIPODOCUMENTO' };
  const falt = Object.entries(COL).filter(([, n]) => header[n] === undefined).map(([, n]) => n);
  if (falt.length) throw new Error(`Faltan columnas en la hoja ${ws.name}: ${falt.join(', ')}`);

  const acc = new Map();
  let leidas = 0, omitidas = 0;
  ws.eachRow((row, i) => {
    if (i === 1) return;
    leidas++;
    const g = n => row.getCell(header[n]).value;
    if (norm(str(g(COL.incluir))) !== 'S') { omitidas++; return; }
    const operacion = norm(str(g(COL.operacion))), canal = norm(str(g(COL.canal))), turno = norm(str(g(COL.turno)));
    const f = cellVal(g(COL.fecha));
    const fecha = f instanceof Date ? f : (f ? new Date(f) : null);
    if (!operacion || !canal || !turno || !fecha || isNaN(fecha)) { omitidas++; return; }
    const esCortesia = norm(str(g(COL.grupo))) === 'CO' || norm(str(g(COL.tipo))) === 'CORTESIA';
    const tipoDocumento = esCortesia ? 'CORTESIA' : 'VENTA';
    const k = [operacion, fecha.toISOString().slice(0, 10), canal, turno, tipoDocumento].join('|');
    const a = acc.get(k) || { operacion, fecha: new Date(fecha.toISOString().slice(0, 10) + 'T00:00:00.000Z'), canal, turno, tipoDocumento, venta: 0, redencion: 0, tickets: 0 };
    a.venta += num(g(COL.neta)); a.redencion += num(g(COL.redencion)); a.tickets += 1;
    acc.set(k, a);
  });

  const docs = [...acc.values()];
  console.log(`Filas leídas: ${leidas} · omitidas: ${omitidas} · grupos a guardar: ${docs.length}`);
  if (!docs.length) { console.log('⚠ Sin filas válidas — se conserva lo existente.'); process.exit(0); }

  if (DRY) {
    const porDia = {};
    docs.forEach(d => { const k = d.fecha.toISOString().slice(0, 10) + ' ' + d.operacion; porDia[k] = (porDia[k] || 0) + (d.tipoDocumento === 'VENTA' ? d.venta : 0); });
    console.log('DRY RUN (no se escribe en MongoDB). Venta por día/operación:', porDia);
    process.exit(0);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  await VentaTurnoDia.deleteMany({});
  await VentaTurnoDia.insertMany(docs, { ordered: false });
  const fechas = [...new Set(docs.map(d => d.fecha.toISOString().slice(0, 10)))].sort();
  console.log(`✅ VentaTurnoDia: ${docs.length} registros · fechas ${fechas[0]} → ${fechas[fechas.length - 1]}`);
  await mongoose.disconnect();
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
