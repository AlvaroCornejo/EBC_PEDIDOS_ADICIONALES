const mongoose = require('mongoose');

// Venta de los últimos días por operación/canal/turno, desde "EBC VENTAS POR TURNOS DIA.xlsx"
// (hoja DOCUMENTOS, un documento de venta por fila). Se guarda ya agregada y se REEMPLAZA por
// completo en cada import (el Excel solo trae los días recientes, no hay historia propia).
// venta = TOTAL NETA (neto de IGV y recargo + redención neta). tipoDocumento: VENTA | CORTESIA.
const schema = new mongoose.Schema({
  operacion:     { type: String, index: true },
  fecha:         { type: Date,   index: true },
  canal:         String,
  turno:         String,
  tipoDocumento: String,
  venta:         { type: Number, default: 0 },
  redencion:     { type: Number, default: 0 },   // parte de `venta` que es redención bruta (para poder excluirla)
  tickets:       { type: Number, default: 0 },
});
schema.index({ operacion: 1, fecha: 1 });

module.exports = mongoose.model('VentaTurnoDia', schema);
