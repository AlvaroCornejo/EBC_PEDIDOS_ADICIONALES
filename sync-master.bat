@echo off
:: ============================================================
::  EBC - Actualizacion Diaria Completa
::  CORPSERV-PRUEBA  C:\pedidos-app\
::  Tarea: "EBC Actualizacion Diaria" - 06:00 AM SYSTEM
::
::  Orden:
::    1.  Sync Excel ADICIONALES     (copia xlsx de Box + git push)
::    2.  OC Ingresos Actualizacion
::    3.  Comparativo OC             -> MongoDB
::    4.  Bajas                      -> MongoDB
::    5.  Compras (EBC COMPRAS SPRING ODOO.xlsx, ultimas 6 semanas de ROC) -> MongoDB
::    6.  Items                      -> MongoDB
::    7.  Recetas Planta             -> MongoDB
::    8.  EBC EERR (Estado de Resultados) -> MongoDB
::    9.  (retirado) EBC EERR Costo de Venta - ya no se importa; coleccion costoventas eliminada
::    10. Conciliacion de Cobranzas (EECC + Cobranza + TC) -> MongoDB
::    11. Costeo de Recetas (desde Odoo)    -> MongoDB
::    12. Flujo de Caja                     -> MongoDB
::    13. Tipo de Cambio (SUNAT)            -> MongoDB
::    14. EBC Pagos (promedios)             -> MongoDB
::    15. EBC Adelantos (Por Rendir)        -> MongoDB
::    16. EBC Programacion (por sociedad, solo martes) -> MongoDB
::    17. Saldos Bancarios (carpeta Descargas, "movimiento*" de hoy) -> MongoDB
::    18. Inventarios Diarios (EBC SALDO AL DIA.xlsx, reemplaza todo) -> MongoDB
::    19. EBC Items (Maestro + Por Operacion, reemplaza todo)     -> MongoDB
::    20. Inventario Semanal (EBC CONTEOS.xlsx, reemplaza todo)   -> MongoDB
::    21. Costo de Produccion planta (EBC COSTO DE PRODUCCION.xlsx, reemplaza el anio) -> MongoDB
::    22. Ventas (EBC VENTAS.xlsx, reemplaza todo)                 -> MongoDB
::    23. Cobranza Efectivo ERP (EBC COBRANZA EFECTIVO.xlsx, reemplaza todo) -> MongoDB
::    24. Kardex desde Odoo (XML-RPC, solo lectura, reemplaza todo) -> MongoDB
::    25. Ventas por Turnos del dia (EBC VENTAS POR TURNOS DIA.xlsx, reemplaza todo) -> MongoDB
::    26. FCI detalle de platos (EBC VENTAS DETALLE FCI.xlsx, reemplaza todo) -> MongoDB
::    27. FCI datos de Odoo (ingreso programado y costos, solo lectura, reemplaza todo) -> MongoDB
::    28. Pronostico de Venta FCI (Odoo, venta estimada bruta desde W45-2026) -> MongoDB
:: ============================================================

setlocal
set APP=C:\pedidos-app
set LOG=%APP%\scripts\sync-master.log
set ERRORES=0

:: Redirigir toda la salida al log (eliminar primero para evitar bloqueos)
if not exist "%APP%\scripts" mkdir "%APP%\scripts"
if exist "%LOG%" del /f /q "%LOG%"
call :run > "%LOG%" 2>&1
exit /b %ERRORLEVEL%

:run
echo.
echo ============================================================
echo  Inicio: %DATE% %TIME%
echo ============================================================

:: -- 1. Sync Excel ADICIONALES --
echo.
echo [1/28] Sync Excel Pedidos (ADICIONALES + git push)
call "%APP%\sync-excel.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-excel & set ERRORES=1) else echo  OK

:: -- 2. OC Ingresos Actualizacion --
echo.
echo [2/28] OC Ingresos Actualizacion
call "%APP%\sync-oc-ingresos.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-oc-ingresos & set ERRORES=1) else echo  OK

:: -- 3. Comparativo OC -> MongoDB --
echo.
echo [3/28] Comparativo OC
call "%APP%\sync-comparativo.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-comparativo & set ERRORES=1) else echo  OK

:: -- 4. Bajas -> MongoDB --
echo.
echo [4/28] Bajas
call "%APP%\sync-bajas.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-bajas & set ERRORES=1) else echo  OK

:: -- 5. Compras (Spring + Odoo, ultimas 6 semanas) -> MongoDB --
echo.
echo [5/28] Compras (Spring + Odoo)
call "%APP%\scripts\ejecutar-importacion.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en ejecutar-importacion & set ERRORES=1) else echo  OK

:: -- 6. Items -> MongoDB --
echo.
echo [6/28] Items
call "%APP%\sync-items.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-items & set ERRORES=1) else echo  OK

:: -- 7. Recetas Planta -> MongoDB --
echo.
echo [7/28] Recetas Planta
call "%APP%\sync-recetas.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-recetas & set ERRORES=1) else echo  OK

:: -- 8. EBC EERR (Estado de Resultados) -> MongoDB --
echo.
echo [8/28] EBC EERR - Estado de Resultados
call "%APP%\sync-eerr.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-eerr ^& set ERRORES=1) else echo  OK

:: -- 9. (retirado) EBC EERR Costo de Venta (Detalle): ya no se importa a MongoDB --

:: -- 10. Conciliacion de Cobranzas (EECC + Cobranza + TC) -> MongoDB --
echo.
echo [10/28] Conciliacion de Cobranzas
call "%APP%\sync-conciliacion.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-conciliacion ^& set ERRORES=1) else echo  OK

:: -- 11. Costeo de Recetas (Odoo, solo lectura) -> MongoDB --
echo.
echo [11/28] Costeo de Recetas
call "%APP%\sync-recetas-costeo.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-recetas-costeo & set ERRORES=1) else echo  OK

:: -- 12. Flujo de Caja -> MongoDB --
echo.
echo [12/28] Flujo de Caja
call "%APP%\sync-flujo-caja.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-flujo-caja & set ERRORES=1) else echo  OK

:: -- 13. Tipo de Cambio (SUNAT) -> MongoDB --
echo.
echo [13/28] Tipo de Cambio
call "%APP%\sync-tipo-cambio.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-tipo-cambio & set ERRORES=1) else echo  OK

:: -- 14. EBC Pagos (promedios) -> MongoDB --
echo.
echo [14/28] EBC Pagos - Promedios
call "%APP%\sync-pagos-promedios.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-pagos-promedios & set ERRORES=1) else echo  OK

:: -- 15. EBC Adelantos (Por Rendir) -> MongoDB --
echo.
echo [15/28] EBC Adelantos - Por Rendir
call "%APP%\sync-adelantos.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-adelantos & set ERRORES=1) else echo  OK

:: -- 16. EBC Programacion (por sociedad, solo martes) -> MongoDB --
echo.
echo [16/28] EBC Programacion - por sociedad (solo martes)
call "%APP%\sync-programacion.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-programacion & set ERRORES=1) else echo  OK

:: -- 17. Saldos Bancarios (carpeta Descargas, archivos "movimiento*" de hoy) -> MongoDB --
echo.
echo [17/28] Saldos Bancarios
call "%APP%\sync-saldo-banco.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-saldo-banco & set ERRORES=1) else echo  OK

:: -- 18. Inventarios Diarios (reemplaza todo) -> MongoDB --
echo.
echo [18/28] Inventarios Diarios
call "%APP%\sync-inventario-diario.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-inventario-diario & set ERRORES=1) else echo  OK

:: -- 19. EBC Items (Maestro + Por Operacion, reemplaza todo) -> MongoDB --
echo.
echo [19/28] EBC Items
call "%APP%\sync-ebc-items.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-ebc-items & set ERRORES=1) else echo  OK

:: -- 20. Inventario Semanal (reemplaza todo) -> MongoDB --
echo.
echo [20/28] Inventario Semanal
call "%APP%\sync-inventario-semanal.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-inventario-semanal & set ERRORES=1) else echo  OK

:: -- 21. Costo de Produccion planta (reemplaza el anio) -> MongoDB --
echo.
echo [21/28] Costo de Produccion
call "%APP%\sync-costo-produccion.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-costo-produccion & set ERRORES=1) else echo  OK

:: -- 22. Ventas (reemplaza todo) -> MongoDB --
echo.
echo [22/28] Ventas
call "%APP%\sync-ventas.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-ventas & set ERRORES=1) else echo  OK

:: -- 23. Cobranza Efectivo ERP (reemplaza todo) -> MongoDB --
echo.
echo [23/28] Cobranza Efectivo ERP
call "%APP%\sync-cobranza-efectivo.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-cobranza-efectivo & set ERRORES=1) else echo  OK

:: -- 24. Kardex desde Odoo (solo lectura, reemplaza todo) -> MongoDB --
echo.
echo [24/28] Kardex Odoo
call "%APP%\sync-kardex-odoo.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-kardex-odoo & set ERRORES=1) else echo  OK

:: -- 25. Ventas por Turnos del dia (reemplaza todo) -> MongoDB --
echo.
echo [25/28] Ventas por Turnos (dia)
call "%APP%\sync-ventas-turnos-dia.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-ventas-turnos-dia & set ERRORES=1) else echo  OK

:: -- 26. FCI - detalle de platos (reemplaza todo) -> MongoDB --
echo.
echo [26/28] FCI Detalle de Platos
call "%APP%\sync-fci-detalle.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-fci-detalle & set ERRORES=1) else echo  OK

:: -- 27. FCI - datos de Odoo (solo lectura, reemplaza todo) -> MongoDB --
echo.
echo [27/28] FCI Datos de Odoo
call "%APP%\sync-fci-odoo.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-fci-odoo & set ERRORES=1) else echo  OK

:: -- 28. Pronostico de venta del FCI de Odoo (solo lectura, reemplaza el pronostico FCI) -> MongoDB --
echo.
echo [28/28] Pronostico de Venta FCI
call "%APP%\sync-pronostico-fci.bat"
if %ERRORLEVEL% NEQ 0 (echo  ERROR en sync-pronostico-fci & set ERRORES=1) else echo  OK

:: -- Resumen --
echo.
echo ============================================================
if %ERRORES% EQU 0 (echo  RESULTADO: TODO OK) else echo  RESULTADO: CON ERRORES (ver arriba)
echo  Fin: %DATE% %TIME%
echo ============================================================

exit /b %ERRORES%
