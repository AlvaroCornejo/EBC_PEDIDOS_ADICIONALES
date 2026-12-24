@echo off
echo Importando Detalle FCI (platos) a MongoDB...
cd /d C:\pedidos-app
node scripts\importFciDetalle.js
if %errorlevel%==0 (echo OK: Detalle FCI importado) else (echo ERROR: importFciDetalle.js)
