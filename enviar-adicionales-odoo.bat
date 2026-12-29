@echo off
rem Pedidos Adicionales liberados en la app -> RQ Adicional en Odoo (crea, envia y aprueba).
rem Programar en CORPSERV cada 5 minutos con la cuenta que tiene la credencial "odoo-ebc"
rem (no S4U ni SYSTEM). Log: scripts\enviar-adicionales-odoo.log
cd /d C:\pedidos-app
node scripts\enviarAdicionalesOdoo.js >> scripts\enviar-adicionales-odoo.log 2>&1
exit /b %errorlevel%
