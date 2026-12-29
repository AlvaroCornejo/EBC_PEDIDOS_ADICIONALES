const mongoose = require('mongoose');

// Pronóstico semanal de venta (bruta) por operación/canal.
// - Hasta la semana 202644: EBC PRONOSTICO VENTAS.xlsx (hoja "PRONOSTICO"), fuente 'EXCEL',
//   que scripts/importVentas.js reemplaza junto con la venta real.
// - Desde PRIMER_PERIODO_FCI (202645): venta estimada del FCI de Odoo, fuente 'FCI',
//   que reemplaza scripts/syncPronosticoFci.js.
const ventaPronosticoSchema = new mongoose.Schema({
  operacion: { type: String, required: true },
  periodo:   { type: Number, required: true },   // AAAASS (semana ISO), ej. 202642
  anio:      { type: Number, default: 0 },
  semana:    { type: Number, default: 0 },
  canal:     { type: String, required: true },   // tal como viene en el Excel (LOCAL, TO GO, ...)
  pax:       { type: Number, default: 0 },
  ticket:    { type: Number, default: 0 },
  venta:     { type: Number, default: 0 },
  fuente:    { type: String, default: 'EXCEL' },   // EXCEL | FCI
});
ventaPronosticoSchema.index({ operacion: 1, periodo: 1 });

module.exports = mongoose.model('VentaPronostico', ventaPronosticoSchema);
module.exports.PRIMER_PERIODO_FCI = 202645;
