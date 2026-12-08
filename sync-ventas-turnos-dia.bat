@echo off
echo Importando Ventas por Turnos (dia) a MongoDB...
cd /d C:\pedidos-app
node scripts\importVentasTurnosDia.js
if %errorlevel%==0 (echo OK: Ventas por turnos importadas) else (echo ERROR: importVentasTurnosDia.js)
