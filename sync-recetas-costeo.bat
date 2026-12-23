@echo off
echo ============================================================
echo   Costeo de Recetas desde Odoo - %date% %time%
echo ============================================================
:: Lee las recetas de Odoo (solo lectura) y reemplaza RecetaCosteo / RecetaCosteoDetalle en MongoDB.
:: Antes se cargaba de EBC RECETAS.xlsx (Spring); esa carga sigue disponible a mano con:
::   node scripts\importRecetasCosteo.js "<ruta>\EBC RECETAS.xlsx"

set APP=C:\pedidos-app
cd /d "%APP%"

node scripts\syncRecetasCosteoOdoo.js
if %errorlevel%==0 (
  echo OK: Recetas de Odoo cargadas
) else (
  echo ERROR: Fallo syncRecetasCosteoOdoo.js
  exit /b 1
)

echo.
echo Listo.
