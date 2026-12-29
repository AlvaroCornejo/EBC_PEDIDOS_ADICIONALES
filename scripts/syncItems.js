/**
 * Sincroniza ItemVenta desde data/EBC ITEMS_VENTA.xlsx (catálogo para flujo 86).
 *
 * Uso:
 *   node scripts/syncItems.js
 *
 * La colección Item (maestro de Adicionales) ya no sale de los Excel ADICIONALES: la actualiza
 * scripts/syncKardexOdoo.js desde Odoo.
 */

require('dotenv').config();
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

const ItemVenta = require('../models/ItemVenta');
const { loadWB } = require('../routes/datos');

const ITEMS_VENTA_FILE = path.join(__dirname, '../data/EBC ITEMS_VENTA.xlsx');

async function main() {
  console.log('Conectando a MongoDB...');
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Conectado.\n');

  // El maestro Item ya no se lee de los Excel ADICIONALES (Spring): lo actualiza scripts/syncKardexOdoo.js
  // desde los ítems de Odoo (utils/itemsDesdeOdoo.js). Este script queda solo para ItemVenta.

  // ── ItemVenta (EBC ITEMS_VENTA.xlsx, catálogo para flujo 86) ──
  process.stdout.write('ITEMS_VENTA...');
  if (!fs.existsSync(ITEMS_VENTA_FILE)) {
    console.log(' sin archivo, omitido');
  } else {
    const wb = await loadWB(ITEMS_VENTA_FILE);
    const sh = wb.getWorksheet('ITEMS_VENTA');
    if (!sh) {
      console.log(' sin hoja "ITEMS_VENTA"');
    } else {
      const porClave = new Map();
      sh.eachRow((row, rn) => {
        if (rn === 1) return;
        const operacion = String(row.getCell(1).value || '').trim();
        const item = Number(row.getCell(2).value);
        const nombre = String(row.getCell(3).value || '').trim();
        if (!operacion || !item) return;
        porClave.set(`${operacion}|${item}`, { operacion, item, nombre });
      });
      const ventaItems = [...porClave.values()];
      const ops = ventaItems.map(it => ({
        updateOne: {
          filter: { operacion: it.operacion, item: it.item },
          update: { $set: { nombre: it.nombre } },
          upsert: true
        }
      }));
      const result = await ItemVenta.bulkWrite(ops, { ordered: false });
      const insertados = result.upsertedCount || 0;
      const actualizados = result.modifiedCount || 0;
      console.log(` total ${ventaItems.length}, nuevos ${insertados}, actualizados ${actualizados}`);
    }
  }

  await mongoose.disconnect();
}

main().catch(err => { console.error('Error:', err.message); process.exit(1); });
