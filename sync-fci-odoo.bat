@echo off
echo Importando datos de Odoo para el FCI a MongoDB...
cd /d C:\pedidos-app
node scripts\syncFciOdoo.js
if %errorlevel%==0 (echo OK: FCI Odoo) else (echo ERROR: syncFciOdoo.js)
