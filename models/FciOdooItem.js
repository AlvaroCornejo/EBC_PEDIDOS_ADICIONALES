const mongoose = require('mongoose');

// Datos de Odoo para el FCI paso 3, por operación e ítem (scripts/syncFciOdoo.js reemplaza todo).
const schema = new mongoose.Schema({
  operacion:     { type: String, required: true, index: true },
  item:          { type: String, required: true },        // código principal (default_code_legacy)
  codigos:       { type: [String], default: [] },         // todos los códigos del producto (recetas, conteos)
  nombre:        { type: String, default: '' },
  uom:           { type: String, default: '' },
  periodo:       { type: Number, required: true },        // semana AAAASS del ingreso programado
  ingreso:       { type: Number, default: 0 },            // OC confirmadas de los RQ de la semana + despacho de planta
  ultimoCosto:   { type: Number, default: 0 },            // última OC (sin IGV, por unidad del producto)
  costoPromedio: { type: Number, default: 0 },            // standard_price de la empresa
  sincronizadoEn: { type: Date },
}, { versionKey: false });

module.exports = mongoose.model('FciOdooItem', schema);
