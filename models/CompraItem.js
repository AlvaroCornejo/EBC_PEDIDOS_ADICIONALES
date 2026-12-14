const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  item:        { type: String, required: true, unique: true },   // texto: Odoo trae códigos compuestos ("100, 8114") o alfanuméricos
  nombre:      { type: String },
  grupoCompra: { type: String },
  grupo:       { type: String },
  grupoFamilia:{ type: String },
});
schema.index({ grupoCompra: 1 });

module.exports = mongoose.model('CompraItem', schema);
