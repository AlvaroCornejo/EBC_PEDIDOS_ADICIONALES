const mongoose = require('mongoose');

// FCI paso 1 (Ingresos): solo lo que el usuario cambia sobre la proyección calculada.
// La propuesta (promedio de las 4 semanas previas) no se guarda: se recalcula desde VentaDiaria.
const fciIngresoSchema = new mongoose.Schema({
  operacion: { type: String, required: true },
  periodo:   { type: Number, required: true },               // AAAASS (semana ISO) pronosticada
  qty:       { type: mongoose.Schema.Types.Mixed, default: {} }, // { canal: { "0".."6": pax/transacciones } }
  ticket:    { type: mongoose.Schema.Types.Mixed, default: {} }, // { canal: ticket promedio }
  comercial: { type: Number, default: 0 },                    // importe total del canal COMERCIAL (manual)
  updatedBy: { type: String, default: '' },
}, { timestamps: true, minimize: false });
fciIngresoSchema.index({ operacion: 1, periodo: 1 }, { unique: true });

module.exports = mongoose.model('FciIngreso', fciIngresoSchema);
