const mongoose = require('mongoose');

// Hoja DETALLE_FCI: cantidad vendida por plato, canal y semana (se reemplaza en cada import).
const schema = new mongoose.Schema({
  operacion: { type: String, required: true },
  tipo:      { type: String, default: '' },
  inforest:  { type: Number, required: true },
  nombre:    { type: String, default: '' },
  canal:     { type: String, required: true },
  periodo:   { type: Number, required: true }, // AAAASS (semana ISO)
  cantidad:  { type: Number, default: 0 },
}, { versionKey: false });
schema.index({ operacion: 1, periodo: 1 });

module.exports = mongoose.model('FciPlatoVenta', schema);
