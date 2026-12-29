/**
 * Maestro de ítems de Adicionales (colección Item) desde los ítems de Odoo (ItemOdoo, que carga
 * scripts/syncKardexOdoo.js). Actualiza nombre, grupo y gestión (PLANTA/COMPRAS según el RQ
 * Programado) y crea los ítems nuevos con lote 1. El lote de compra es un dato de la app: no se toca.
 * Reemplaza la lectura de la hoja "Items" de los Excel ADICIONALES (Spring).
 */
const Item = require('../models/Item');
const ItemOdoo = require('../models/ItemOdoo');

async function actualizarItemsDesdeOdoo(operacion) {
  const filtro = operacion ? { operacion } : {};
  const odoo = await ItemOdoo.find(filtro, { operacion: 1, item: 1, nombre: 1, grupoCompra: 1, gestion: 1, _id: 0 }).lean();
  if (!odoo.length) return { total: 0, insertados: 0, actualizados: 0 };
  let insertados = 0, actualizados = 0;
  for (let i = 0; i < odoo.length; i += 2000) {
    const r = await Item.bulkWrite(odoo.slice(i, i + 2000).map(it => ({
      updateOne: {
        filter: { operacion: it.operacion, item: it.item },
        update: {
          $set: { nombre: it.nombre, grupoCompra: it.grupoCompra, gestion: it.gestion || 'COMPRAS', activo: true },
          $setOnInsert: { loteCompra: 1 },
        },
        upsert: true,
      },
    })), { ordered: false });
    insertados += r.upsertedCount || 0;
    actualizados += r.modifiedCount || 0;
  }
  return { total: odoo.length, insertados, actualizados };
}

module.exports = { actualizarItemsDesdeOdoo };
