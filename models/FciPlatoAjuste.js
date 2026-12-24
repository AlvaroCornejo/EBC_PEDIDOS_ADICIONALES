const mongoose = require('mongoose');

// Ajustes manuales del FCI paso 2 (platos), por operación y semana pronosticada.
const schema = new mongoose.Schema({
  operacion: { type: String, required: true },
  periodo:   { type: Number, required: true },
  ajustes:   { type: mongoose.Schema.Types.Mixed, default: {} }, // { canal: { "PRD-17": { e: evento, o: otros } } }
  updatedBy: { type: String, default: '' },
}, { timestamps: true, minimize: false });
schema.index({ operacion: 1, periodo: 1 }, { unique: true });

module.exports = mongoose.model('FciPlatoAjuste', schema);
