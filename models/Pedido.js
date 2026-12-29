const mongoose = require('mongoose');

const lineaSchema = new mongoose.Schema({
  id: String,
  item: String,
  itemNombre: String,
  grupoCompra: String,
  cantidadSolicitada: Number,
  comentarios: { type: String, default: '' },
  semanaAnterior: mongoose.Schema.Types.Mixed,
  semanaActual: mongoose.Schema.Types.Mixed,
  saldo: Number,
  costoUnitario: Number,
  gestion:             { type: String, default: 'COMPRAS' },
  loteCompra:          { type: Number, default: 0 },
  autoAprobado:        { type: Boolean, default: false },
  autoOrigen:          { type: String, default: '' },   // 'ANTERIOR' | 'ACTUAL': qué comparación auto-aprobó la línea
  estadoLinea:         { type: String, default: 'PENDIENTE' },
  comentarioAprobador: { type: String, default: '' },
  estadoAtencion:      { type: String, default: 'PENDIENTE' },
  despachoEnExceso:    { type: Boolean, default: false },
  compraOportunidad:   { type: Boolean, default: false },
  esItemNuevo:         { type: Boolean, default: false }
}, { _id: false });

const pedidoSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  operacion: { type: String, required: true },
  fechaPedido: String,                 // día en que se pidió (registro)
  fechaRequerida: { type: String, default: null },   // día en que el local lo necesita: día y semana del RQ en Odoo
  estado: { type: String, default: 'SOLICITADO' },
  solicitadoPorId: String,
  solicitadoPorNombre: String,
  aprobadoPorId: { type: String, default: null },
  aprobadoPorNombre: { type: String, default: null },
  atendidoPorId: { type: String, default: null },
  atendidoPorNombre: { type: String, default: null },
  createdAt: String,
  updatedAt: String,
  liberadoPorId:     { type: String, default: null },   // aprobador que lo liberó a Compras/Planta/Odoo
  liberadoPorNombre: { type: String, default: null },
  liberadoEn:        { type: String, default: null },
  // RQ Adicional en Odoo (lo crea scripts/enviarAdicionalesOdoo.js en CORPSERV)
  odoo: {
    estado:    { type: String, default: '' },   // '' (no aplica) | PENDIENTE | ENVIANDO | ENVIADO | ERROR
    rqId:      { type: Number, default: null },
    rqNombre:  { type: String, default: '' },
    rqEstado:  { type: String, default: '' },   // estado del RQ en Odoo (approved, …)
    error:     { type: String, default: '' },
    intentos:  { type: Number, default: 0 },
    enviadoEn: { type: String, default: null },
    tomadoEn:  { type: String, default: null },   // la corrida que lo está enviando (estado ENVIANDO)
  },
  lineas: [lineaSchema]
});

module.exports = mongoose.model('Pedido', pedidoSchema);
