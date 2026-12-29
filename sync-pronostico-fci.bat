@echo off
echo Importando el pronostico de venta del FCI de Odoo a MongoDB...
cd /d C:\pedidos-app
node scripts\syncPronosticoFci.js
if %errorlevel%==0 (echo OK: Pronostico FCI) else (echo ERROR: syncPronosticoFci.js & exit /b 1)
