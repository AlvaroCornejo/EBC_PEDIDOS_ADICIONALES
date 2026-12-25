const mongoose = require('mongoose');

// FCI paso 3: ajustes manuales a la RQ y reparto de martes a domingo (el lunes es el complemento).
const schema = new mongoose.Schema({
  operacion: { type: String, required: true },
  periodo:   { type: Number, required: true },               // semana pronosticada
  items:     { type: mongoose.Schema.Types.Mixed, default: {} }, // { item: { a: ajuste, d: [mar..dom] } }
  recargos:  { type: Number },                               // IGV + recargo (%) para la venta neta
  updatedBy: { type: String, default: '' },
}, { timestamps: true, minimize: false });
schema.index({ operacion: 1, periodo: 1 }, { unique: true });

module.exports = mongoose.model('FciRqAjuste', schema);
