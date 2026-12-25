const mongoose = require('mongoose');

// Platos de la hoja HOMOLOGACIONES de EBC VENTAS DETALLE FCI.xlsx (se reemplaza en cada import).
const schema = new mongoose.Schema({
  operacion: { type: String, required: true, index: true },
  tipo:      { type: String, default: '' },   // PRD / PRP
  inforest:  { type: Number, required: true },
  nombre:    { type: String, default: '' },
  spring:    { type: Number, default: 0 },    // código de la receta (RecetaCosteo.item)
}, { versionKey: false });

module.exports = mongoose.model('FciPlato', schema);
