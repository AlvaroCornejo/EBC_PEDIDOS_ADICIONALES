# EBC Pedidos Adicionales — Guía del Proyecto

## Arquitectura general

- **Frontend**: SPA vanilla JS en `public/app.js` + `public/styles.css` + `public/index.html`
- **Backend**: Node.js + Express (`server.js`, `routes/`)
- **Base de datos**: MongoDB Atlas + Mongoose (modelos en `models/`)
- **Datos Excel**: ExcelJS lee archivos en `data/` (sincronizados diariamente con `sync-excel.bat`)
- **Deploy**: GitHub → DigitalOcean App Platform (auto-deploy en push a `main`)
- **URL producción**: https://ebc-pedidos-dxnzn.ondigitalocean.app

## Proyecto relacionado: payment_app

- Ruta local: `C:\Users\alvar\payment_app\`
- Flask/Python/SQLite, corre localmente con `iniciar.bat` (puerto 5000)
- Repo: https://github.com/AlvaroCornejo/payment_app
- Servidor donde corre: CORPSERV-PRUEBA (acceso por RDP)
- Tiene su propio `CLAUDE.md` con detalle de ese proyecto

## Sociedades y Operaciones

Ya **no** son listas fijas en código — viven en las colecciones `Sociedad`
(`models/Sociedad.js`, `{codigo, nombre}`) y `Operacion` (`models/Operacion.js`,
`{codigo, nombre, sociedadCodigo}`, cada operación pertenece a una sociedad). Se
administran desde **Admin → Sociedades y Operaciones** (`routes/sociedades.js`,
`GET/POST/PUT/DELETE /api/sociedades[...]`).

El frontend (`public/app.js`) hace `GET /api/sociedades` al iniciar sesión
(`loadSociedades()`, llamado desde `showApp()`) y puebla `ALL_OPS`/`ALL_SOCS_COMPRA`
(ahora `let`, no `const`) con lo que venga de la base — cualquier sociedad u operación
nueva se agrega desde esa pantalla de Admin, sin tocar código.

Mapeo sociedad → operación cargado en el seed inicial
(`scripts/seedSociedadesOperaciones.js`, correr una sola vez tras el primer deploy):
- **GB**: GBGOL, GBADC, GBSRQ, GBCFR, GBCRP, GBPLANTA, GBCORP
- **ERSAC**: (sin operaciones propias)
- **MUVON**: MUVON
- **QUIASMO**: AASI, CORPQ
- **FACTORIAL K**: CDLAO, CORPFK, PLANTA
- **FRQ1**: CDL28

En **Admin → Usuarios**, ya no se marcan "Operaciones Autorizadas" y "Operaciones
Destino para Transferencias" por separado: se elige la(s) **Sociedad(es)** del usuario
y `operations`/`transferenciaDestinos` se derivan automáticamente como la unión de
todas las operaciones de esas sociedades (ver `showUserModal` en `public/app.js`).

## Roles de usuario

| Clave | Label |
|-------|-------|
| ADMIN | Administrador |
| OPERADOR_SOLICITUD | Solicitador |
| OPERADOR_APROBACION | Aprobador |
| OPERADOR_ATENCION | Compras |
| OPERADOR_PLANTA | Planta |
| OPERADOR_CONSULTA | Consultas |

## Permisos especiales (JWT)
- `puedeVerKardex`: boolean — solo rol CONS, da acceso a vista Kardex
- `puedeVerComparativo`: boolean — acceso a Comparativo OC / Ingresos al Almacén
- `puedeVerCosteoRecetas`: boolean — acceso a Costeo de Recetas (scoped por `operations`)
- `puedeVerBajas`: boolean — acceso a Seguimiento de Bajas
- `sociedadesCompra`: array — sociedades para ver Precios de Compra (códigos del catálogo `Sociedad`, ver sección "Sociedades y Operaciones")
- `operations`: array — operaciones asignadas al usuario

## Fuentes de datos

### Excel (diario via sync-excel.bat)
- Hoja **Items**: col1=ITEM, col2=NOMBRE, col3=GRUPO COMPRA, col4=GESTION
- Hoja **Kardex**: col1=ITEM, col2=TRX, col3=AÑOSEM (YYYYWW), col4=CANTIDAD
- Hoja **Costos**: col1=ITEM, colX=COSTO (detectado dinámicamente desde cabecera)
- Hoja **Requisiciones**: col1=ITEM, col2=SEM ANT, col3=SEM ACT, col4=AJUSTE ACT, col5=AJUSTE ANT
- Ruta Box origen: `C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC ADICIONALES\`
- Destino en servidor sync: `C:\pedidos-app\data\`

### EBC ITEMS_VENTA.xlsx (catálogo para flujo 86, diario via sync-excel.bat)
- Hoja **ITEMS_VENTA**: col1=OPERACION, col2=ITEM, col3=NOMBRE
- Ruta Box origen: `C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC ITEMS\EBC ITEMS_VENTA.xlsx`
- Destino en servidor sync: `C:\pedidos-app\data\EBC ITEMS_VENTA.xlsx`
- Cubre solo 8 de las 13 operaciones (AASI, CDLAO, CDL28, GBADC, GBGOL, GBSRQ, GBCRP, GBCFR)

### MongoDB (colecciones y scripts de importación)

> **Kardex**: `/api/datos/kardex-item` lee **solo** `KardexOdoo` (Odoo, desde la semana 202644 con la carga inicial al 31/10); ya no usa la hoja Kardex del Excel. El saldo final cuadra con `stock.quant` de Odoo. Ajuste del conteo semanal (SOBRANTE/FALTANTE, hora de Lima): registrado de lunes a jueves cuenta en la semana anterior; de viernes a domingo, en su propia semana. El buscador de la vista Kardex (`/datos/items?kardex=1`) incluye además los ítems con movimientos que no están en el RQ Programado.
>
> **Adicionales (Solicitar, item-data, requisiciones-resumen)**: también solo Odoo, desde las colecciones que carga el mismo `syncKardexOdoo.js`: `ItemOdoo` (ítems = productos de los RQ Programados de las últimas 8 semanas; operaciones sin RQ Programado → productos con movimiento en Odoo; grupo = categoría Odoo; costo = `standard_price` de la empresa), `ConsumoEstimadoOdoo` ("Consumo proy semana obj" del RQ Programado, reemplaza la hoja Requisiciones) y `ConsumoDiarioOdoo` (venta + consumo de los últimos 14 días, reemplaza DosSemanas). **Gestión** también sale de Odoo: `ItemOdoo.gestion` = PLANTA si en el RQ Programado el ítem tiene "Planta que abastece" (`fci_producer_wh_id`), si no COMPRAS (además `ItemOdoo.productId` y `plantaAbastece`). El maestro `Item` (Admin → Maestro Items) lo actualiza el mismo sync desde `ItemOdoo` (`utils/itemsDesdeOdoo.js`; nombre, grupo, gestión, ítems nuevos con lote 1); el **lote de compra** es un dato de la app y no se toca. Ya no se lee la hoja Items de los ADICIONALES. "Explotar a Planta" y "Genera Adicional" (recetas de Spring, `EBC JERARQUIA.xlsx`) están apagados (`puedeExplotar = () => false`): la explosión a insumos la hace el corte adicional de Odoo. Si Odoo no deja leer los RQ, el sync conserva ítems/estimado anteriores.

> **Aprobación y envío a Odoo (desde 30/12/2026)**: la auto-aprobación solo pre-aprueba líneas; todo pedido queda SOLICITADO hasta que lo aprueba el **aprobador de Adicionales** (Config `aprobadoresAdicionales`, usernames, por defecto `ALVARO`; también el rol ADMIN). Los demás OPERADOR_APROBACION solo ven. Al quedar APROBADO el pedido se **libera** (`liberadoPor*`, `odoo.estado = PENDIENTE`) y se avisa a Compras/Planta. Pedidos con todas sus líneas auto-aprobadas se liberan juntos (`POST /api/pedidos/liberar`). El pedido lleva `fechaRequerida` (día en que el local lo necesita; define día y semana del RQ): el solicitante debe elegirla (sin valor por defecto) y el aprobador la ve con su día y puede cambiarla antes de aprobar; no se puede liberar sin fecha o con fecha pasada. `scripts/enviarAdicionalesOdoo.js` (vía `enviar-adicionales-odoo.bat`, tarea en CORPSERV cada 5 min, misma cuenta/credencial `odoo-ebc`) crea por pedido un **RQ Adicional** (`requirement.weekly` additional) del almacén de la operación, con la cantidad en la columna del día, solicitante en Motivo/Descripción/historial, y lo envía y aprueba (`action_confirm`, `action_approve`); guarda `odoo.rqNombre` o `odoo.error` (reintento: `POST /api/pedidos/:id/odoo-reintentar`). Idempotente (busca el N° de pedido en el Motivo). `--simular [--pedido id]` no escribe.

| Colección | Script | Fuente | Frecuencia |
|-----------|--------|--------|------------|
| Item | `scripts/syncKardexOdoo.js` (desde `ItemOdoo`, `utils/itemsDesdeOdoo.js`) | Odoo (RQ Programados) | diario |
| ItemVenta | `scripts/syncItems.js` (vía `sync-items.bat`) | data/EBC ITEMS_VENTA.xlsx | diario |
| ~~CompraPareto / CompraRoc~~ (retirado, Sesión 33) | `scripts/importCompras.js` | EBC COMPRAS HISTORICAS.xlsx | semanal |
| ComparativoOC | `scripts/importComparativoOC.js` | COMPARATIVO OC INGRESOS.xlsx | diario |
| KardexBajaVenta | semanas < 202645: `scripts/importBajas.js` (data/*ADICIONALES.xlsx); desde 202645: `scripts/syncKardexOdoo.js` (BAJA + MERMA y VENTA del Kardex de Odoo; con varios códigos legacy vale el primero) | Excel / Odoo | diario |
| RecetaCosteo / RecetaCosteoDetalle | `scripts/importRecetasCosteo.js` (vía `sync-recetas-costeo.bat`) | EBC RECETAS.xlsx | diario |
| FlujoMovimientoBancario / FlujoPagoERP | `scripts/importFlujoCaja.js` (vía `sync-flujo-caja.bat`) | Carpeta "EBC ESTADO DE CUENTA" (un .xlsx por sociedad+banco+moneda) + carpeta "EBC PAGOS ERP" (.csv, todas las sociedades), rutas globales en `Config` | diario |
| TipoCambio | `scripts/syncTipoCambio.js` (vía `sync-tipo-cambio.bat`, paso 14/19 de `sync-master.bat`) | API pública SUNAT `https://api.apis.net.pe/v1/tipo-cambio-sunat?fecha=YYYY-MM-DD` (sin API key), campo `venta`. Rellena desde la fecha del movimiento más antiguo en `FlujoMovimientoBancario` hasta hoy, saltando fechas ya cargadas (idempotente) — usado por Flujo de Caja para "Todo en Soles". Sensible a rate-limit 429; reintenta con backoff. | diario |
| InventarioDiario | `scripts/importInventarioDiario.js` (vía `sync-inventario-diario.bat`, paso 19/21 de `sync-master.bat`) | EBC SALDO AL DIA.xlsx (hoja "CONTEO") | diario, reemplazo completo (sin historia) |
| ItemMaestro / ItemPorOperacion | `scripts/importEbcItems.js` (vía `sync-ebc-items.bat`, paso 20/21 de `sync-master.bat`) | EBC ITEMS.xlsx (hojas "MAESTRO_ITEMS" e "ITEMS_POR_OPERACION") | diario, reemplazo completo |
| InventarioSemanal | `scripts/importInventarioSemanal.js` (vía `sync-inventario-semanal.bat`, paso 21/21 de `sync-master.bat`) | EBC CONTEOS.xlsx (hoja "CONTEO", ya trae varias semanas) | diario, reemplazo completo (sin historia propia) |
| CostoProduccion | `scripts/importCostoProduccion.js` (vía `sync-costo-produccion.bat`, paso 23/23 de `sync-master.bat`) | EBC COSTO DE PRODUCCION.xlsx (hoja "Datos", meses ENERO … DICIEMBRE en columnas) | diario, reemplaza el año actual (años anteriores se conservan) |
| CobranzaEfectivoErp | `scripts/importCobranzaEfectivo.js` (vía `sync-cobranza-efectivo.bat`, paso 23/23 de `sync-master.bat`) | EBC CIERRE CAJA\EBC COBRANZA EFECTIVO.xlsx (hoja "EFECTIVO_VENTA": FechaCobranza/EFECTIVO/OPERACION) | diario, reemplazo completo (sin historia propia) |
| KardexOdoo | `scripts/syncKardexOdoo.js` (vía `sync-kardex-odoo.bat`, paso 24/24 de `sync-master.bat`) | Odoo 18 por XML-RPC (`utils/odooClient.js`, solo lectura; `ODOO_URL`/`ODOO_DB`/`ODOO_USER` en `.env`; la **clave API se lee del Administrador de credenciales de Windows** (servicio `odoo-ebc`, `utils/credencialWindows.js`), nunca en `.env`, git ni el frontend — la tarea programada debe correr con la cuenta que tiene esa credencial y con contraseña guardada, no S4U ni SYSTEM). Movimientos hechos que entran/salen de cada almacén → ITEM (código legacy), TRX, AÑOSEM, CANTIDAD, IMPORTE. Almacén Odoo → operación: PTAFK→PLANTA, GBPTA→GBPLANTA, GBGLF→GBGOL, GBFDR→GBCFR, resto igual. `--simular [--item X --op Y]` no escribe y muestra el cuadre con `stock.quant` | diario, reemplazo completo |

> `RecetaCosteo`/`RecetaCosteoDetalle` (módulo **Costeo de Recetas**, costo de receta vs.
> costo real de producción) es distinto del modelo `Receta` existente (`models/Receta.js`,
> `routes/recetas.js`, montado en `/api/recetas`) — ese otro es el desglose recursivo de
> recetas de planta desde `EBC JERARQUIA.xlsx`, usado en "Solicitud de Adicionales desde
> Desglose". Nombres separados a propósito para no chocar.

- Sync manual de items desde consola del navegador (admin logueado), si se necesita fuera del horario del bat:
```javascript
(async () => {
  const ops = ['AASI','CDLAO','CDL28','PLANTA','GBADC','GBCFR','GBCFR2','GBCRP','GBGOL','GBSRQ','GBPLANTA'];
  for(const op of ops) {
    const r = await fetch(`/api/items/sync?operacion=${op}`, {method:'POST', headers:{Authorization:'Bearer '+localStorage.getItem('ebc_token')}});
    console.log(op, JSON.stringify(await r.json()));
  }
})();
```

## Tarea programada diaria — CORPSERV-PRUEBA

**Tarea**: `EBC Actualizacion Diaria` — 6:00 AM diario  
**Comando**: `cmd.exe /c "C:\pedidos-app\sync-master.bat >> C:\pedidos-app\scripts\sync-master.log 2>&1"`  
**Log**: `C:\pedidos-app\scripts\sync-master.log`

### sync-master.bat — pasos en orden

| # | Bat | Qué hace |
|---|-----|----------|
| 1 | `sync-excel.bat` | Copia 11 ADICIONALES de Box → `data\` + git push |
| 2 | `sync-oc-ingresos.bat` | `python D:\Comparativo_OC\actualizar_oc_ingresos.py` |
| 3 | `sync-comparativo.bat` | `importComparativoOC.js` → MongoDB |
| 4 | `sync-ventas.bat` | `importVentasTip.js` → MongoDB |
| 5 | `sync-bajas.bat` | `importBajas.js` → MongoDB |
| 6 | `scripts\ejecutar-importacion.bat` | `importCompras.js` → MongoDB |
| 7 | `sync-items.bat` | `syncItems.js` → MongoDB (colección Item) |

> **Para agregar una nueva consulta**: crear `sync-nueva.bat` + agregar paso `[N/X]` en `sync-master.bat` antes del bloque de Resumen. Los bats hijos solo hacen `echo` a stdout (sin `>>` internos); el master redirige todo al log con una sola apertura externa.

**Problema recurrente en git pull del servidor**: si `sync-master.bat` u otro bat tiene cambios locales:
```cmd
git checkout -- sync-master.bat
git pull origin main
```

## Flujo de sincronización Excel → DigitalOcean

1. Correr `sync-excel.bat` en servidor CORPSERV-PRUEBA (carpeta `C:\pedidos-app\`)
2. El bat copia xlsx de Box a `data\`, hace `git add data\`, `git commit`, `git push`
3. DigitalOcean detecta el push y redespliega en 1-2 minutos

**Problema recurrente**: el servidor tiene `sync-excel.bat` modificado localmente → conflicto en git pull. Solución:
```powershell
cd C:\pedidos-app
git checkout -- sync-excel.bat
git pull origin main --no-edit
```

## Estructura de navegación

- **Sidebar** (desktop): nav items + footer con Comentarios / Cambiar contraseña / Salir
- **Bottom nav** (móvil ≤768px): mismos nav items + botón ↺ (hard refresh) fijo a la derecha
- **Comentarios**: SOLO en footer del sidebar, NO aparece en el nav principal ni en bottom nav

## Form de mantenimiento de usuarios

- **Operaciones asignadas**: checkboxes de las 13 operaciones (visible para todos los no-admin)
- **Sociedades de Compra**: checkboxes ERSAC / FRQ1 / GB al mismo nivel que Operaciones
- **Permisos de Consulta** (recuadro azul): SOLO visible para rol OPERADOR_CONSULTA
  - Kardex ✅
  - Precios de Compra ✅ (activa las sociedades seleccionadas arriba)
- Para ADMIN: no se muestran Operaciones ni Sociedades ni Permisos

## Form de mantenimiento de usuarios — Permisos de Consulta

Recuadro azul, solo visible para rol `OPERADOR_CONSULTA`:
- Kardex (`puedeVerKardex`)
- OC / Ingresos al Almacén (`puedeVerComparativo`)
- Seguimiento de Bajas (`puedeVerBajas`)
- Precios de Compra — activa las Sociedades Autorizadas (`puedeVerKardex` con `sociedadesCompra`)

## Cambios implementados (historial completo)

### Sesión 1
- Branding login: "EBC" / "EL BIEN COMÚN"
- Bottom nav móvil con botón hard refresh (↺)
- Botón Comentarios en footer sidebar (encima de Cambiar contraseña)
- Item no catalogado en solicitar: flag `esItemNuevo`, requiere descripción y costo unitario
- `readCostos()` detecta columna COSTO dinámicamente desde cabecera
- Bulk upsert en `/api/items/sync` (evita timeout 504)
- Kardex usa `/datos/items` (Excel) para autocomplete, no MongoDB
- 12 operaciones nuevas agregadas con su Excel y en sync-excel.bat

### Sesión 2
- Comentarios removido del nav principal, solo en footer sidebar
- Form usuario rediseñado: Sociedades top-level, Permisos de Consulta solo para CONS
- GBPLANTA agregada (operación 13), PREP movida después de DOSIMETRIA
- Fix sync-excel.bat en servidor: resolver conflicto con `git checkout -- sync-excel.bat`
- CLAUDE.md creado para continuidad de sesiones

### Sesión 3
- Precios de Compra: fix filtro operacion en routes/compras.js (eliminado — acceso por sociedad)
- Endpoint diagnóstico `/api/compras/muestra` para debug de datos importados
- Venta & TIP (módulo borrado por completo en una sesión posterior — ver
  historial al final del archivo): vista con tabs Evolución / Por Sede, granularidad Semanal/Mensual
  - Modelo `VentasTip` con campos `añoN`, `mesN`, `añomes` para agrupación mensual
  - `importVentasTip.js` lee columnas AÑO_N y MES_N del Excel
  - Rutas: `/evolucion`, `/evolucion-mes`, `/por-sede`, `/por-sede-mes`
  - "Ver todo" incluye % TIP; vista renombrada a "Venta & TIP"
- Bajas: nueva vista Seguimiento de Bajas (BAJA vs VENTA del Kardex ADICIONALES)
  - Modelo `KardexBajaVenta`, script `importBajas.js`, ruta `/api/bajas`
  - Tabs Evolución semanal / Por Ítem, KPI % Baja/Venta coloreado
  - Permiso `puedeVerBajas` en User model y form de usuarios
- Tarea programada `EBC Actualizacion Diaria` en CORPSERV-PRUEBA
  - `sync-master.bat` ejecuta los 6 pasos en secuencia
  - Log único en `scripts\sync-master.log` (redirección externa, sin locks)

### Sesión 4
- Nuevo módulo **Bajas / Consumos / Transferencias / 86** (`/api/movimientos`, vista `viewMovimientos`)
  - Modelo `Movimiento` (un solo modelo para los 4 flujos, campo `flujo` discrimina)
  - Permisos por usuario: `rolBCT` (Solicitud/Registro/Consulta), `rol86` (Registro/Consulta),
    `accesoBajas`/`accesoConsumos`/`accesoTransferencias`/`acceso86`
  - Paso 7 de `sync-master.bat` (`sync-items.bat` → `syncItems.js`)
- Fix dropdown de búsqueda de Ítem en Movimientos: usaba `position:absolute` y quedaba clipeado
  por el contenedor `overflow-x:auto` de la tabla; ahora `position:fixed` con coordenadas
  calculadas vía `getBoundingClientRect()`
- Catálogo **ItemVenta** (`EBC ITEMS_VENTA.xlsx`, colección `ItemVenta`) para el flujo 86:
  - Solo cubre 8 de las 13 operaciones; `GET /api/items/venta?operacion=` filtra por operación
  - `buscarNombreItem()` en `routes/movimientos.js` usa `ItemVenta` para 86 e `Item` para el resto
  - Sync incluido en `scripts/syncItems.js` (dedup por `operacion|item`, último gana)
- Rediseño de columnas de la tabla de Movimientos (4 flujos): columnas Fecha/Operación
  (+Destino para Transferencias) separadas, Estado+Creado por combinados, Ítem a 330px
  (+50%) y Comentarios a 450px (x2); clase `.mv-table` agrega `padding-right:24px` entre
  columnas (ancho de "MMM"); botón "+ Nuevo" junto a "Buscar" (sin `margin-left:auto`)

### Sesión 5 — Cierre de Caja
Nuevo módulo para controlar el movimiento de efectivo en operaciones tipo restaurante
(mesas/mozos) o mostrador (venta directa). Cadena de custodia en 3 etapas:

```
Cierre de Caja (diario) → [Envío a Oficina] → Depósito Bancario
```

- **Solo el efectivo contado (físico) viaja** por la cadena; tarjeta/delivery(CxC)/transferencia
  se registran en el Cierre solo para reporte, no generan envío ni depósito.
- Cada combinación **venta/propina × PEN/USD** (4 "combos") tiene su propio estado
  (`PENDIENTE` → `EN_OFICINA` → `DEPOSITADO`) para no enviar/depositar el mismo efectivo dos veces.
  Operaciones sin oficina saltan directo `PENDIENTE` (en Cierre) → `DEPOSITADO`.
- Los depósitos/envíos son por **días completos**: se seleccionan Cierres (o Envíos) enteros,
  nunca una fracción de un día.

**Modelos** (`models/`):
- `CajaConfig` — `{ operacion, tipoNegocio: RESTAURANTE|MOSTRADOR, tieneOficina }`, configurable
  por admin en `Admin → 🧾 Cierre de Caja`.
- `CierreCaja` — `{ operacion, fecha, cobranzas: {efectivo,tarjeta,delivery,transferencia} cada uno
  con {ventaPEN,ventaUSD,propinaPEN,propinaUSD}, efectivoContado (conteo físico), estadoEfectivo,
  estado: ABIERTO|CERRADO }`. Único por `operacion+fecha`.
- `EnvioOficina` — `{ operacion, fecha, cierres: [{cierreId,fecha}], montos, montosRecibidos,
  estadoEfectivo, estado: ENVIADO|RECIBIDO }`.
- `DepositoBancario` — `{ operacion, fecha, moneda, tipo: VENTA|PROPINA, monto, origenTipo:
  CIERRE|ENVIO, origenes: [{id,fecha,monto}] }`.

**Backend** (`routes/caja.js`, montado en `/api/caja`):
`GET/PUT /config(/:operacion)`, `GET /operaciones`, `GET/POST/PUT/DELETE /cierres(/:id)`,
`GET /disponible-envio`, `GET/POST /envios`, `PUT /envios/:id/recibir`,
`GET /disponible-deposito`, `GET/POST /depositos`. Acceso por `rolCaja` (REGISTRO/CONSULTA),
`accesoOficina`, `accesoDepositos` — todos boolean/enum en `User`, scoped por `operations`.

**Frontend** (`public/app.js`): nav `caja` → `viewCierreCaja` con 3 tabs (Cierres/Envíos/Depósitos,
visibles según permiso). Funciones globales prefijo `cj*` y estado módulo-level `_cj*`
(mismo patrón que `_dgls*` de Genera Adicional).

**Refinamientos posteriores**:
- Conteo de Apertura/Cierre por denominación (billetes/monedas, PEN y USD): `CierreCaja.conteoApertura/
  conteoCierre` (`Mixed`, `{denom: qty}`), helpers `cjDenomTableHtml/cjDenomListener/cjDenomTotal/
  cjDenomValores`. La apertura se registra una sola vez (`aperturaRegistrada`, el PUT nunca la acepta)
  y se hace en un **paso previo separado**: `cjAbrirFormApertura` (solo conteo + botón "Grabar Apertura")
  crea el `CierreCaja` vía POST y abre `cjAbrirFormCompleto` (cobranzas/cierre/enviado a oficina/
  comentarios) — la apertura nunca se vuelve a mostrar. `cjAbrirFormCierre` solo enruta entre ambos
  según si hay `existente`. Modal del formulario completo usa ancho `medium` (66vw, clase `.modal-medium`).
- **Turnos**: `CajaConfig.turnos` (array, definible por operación en `Admin → Cierre de Caja`, input
  separado por comas) + `CierreCaja.turno`. Permiten varias cajas por día (una por turno) pero nunca
  simultáneas: `POST /cierres` rechaza abrir un turno si ya hay otro `ABIERTO` en esa operación. Índice
  único cambió de `{operacion,fecha}` a `{operacion,fecha,turno}` (migrado en prod con
  `scripts/migrarTurnosCaja.js`, ya ejecutado — no volver a correr salvo nueva migración de índice).
- **Eliminar cierres**: `DELETE /caja/cierres/:id` ya permitía ADMIN sin restricción (bloquea a
  no-admin si el efectivo ya se movió); botón 🗑️ en la tabla de Cierres solo visible para ADMIN.

### Sesión 6 — Conciliación de Cobranzas (efectivo, en construcción)

Nuevo módulo para conciliar cobranzas registradas vs. lo que ingresa al banco. Por **Sociedades
Autorizadas** (reutiliza `ALL_SOCS_COMPRA`: ERSAC, FRQ1, GB, MUVON, QUIASMO, FACTORIAL K). Primera
etapa: conciliación de efectivo (tarjetas/transferencias se harán después con `Q TC.xlsx`).

**Archivos fuente** (uno por sociedad, configurables en `Admin → Conciliación Cobranzas`):
- `rutaEECC` — `Q EECC BANCOS.xlsx`, una hoja por banco+moneda (ej. `Q_BBVA_SOL`, `Q_BBVA_DOL`),
  columnas: `F. Operación, F. Valor, Código, Nº. Doc., Concepto, Importe, Oficina, BANCO, MONEDA`.
  Un solo archivo cubre soles y dólares (no hace falta separar por moneda).
- `rutaCobranza` — `Q COBRANZA.xlsx` con 2 hojas:
  - `COBRANZA ERP`: `DOCUMENTO, FECHA COBRANZA, MEDIO PAGO, OTRO MEDIO DE PAGO, TC, TARJETA,
    TIPO DE CAMBIO, COBRANZA MONEDA, MONEDA, VENTA, TIP, COBRANZA`. `MEDIO PAGO` ∈ {Efectivo,
    Tarjeta de Crédito, Cheque, Varios}; `MONEDA` ∈ {Soles, Dolares}.
  - `CAJA`: `FECHA, COBRANZA EFECTIVO, TIP EFECTIVO, TIP EFECTIVO CMZ, TIP FACT, TIP FACT CMZ,
    VUELTO EN SOLES, DEPOSITO PEN, COBRANZA EFECTIVO USD, TIP USD, DEPOSITO USD`. `DEPOSITO PEN/USD`
    es disperso (solo aparece el día que se hizo un depósito) y ya viene en negativo.
- `rutaTC` — `Q TC.xlsx` (hoja `Q TC TODAS`), pendiente de usar en la conciliación de tarjetas.

**Modelos** (`models/`): `ConciliacionConfig` (rutas por sociedad), `EeccMovimiento`, `CobranzaErp`,
`CajaDiaria`. Import: `scripts/importConciliacion.js` (`sync-conciliacion.bat`, paso 11/11 de
`sync-master.bat`) — recorre cada `ConciliacionConfig`, hace `deleteMany({sociedad})` + reinserta.

**Backend** (`routes/conciliacion.js`, montado en `/api/conciliacion`). Acceso: `accesoConciliacion`
(boolean) + `sociedadesConciliacion` (array) en `User`, scoping igual a `sociedadesCompra`.
- `GET/PUT /config(/:sociedad)` — rutas de archivos (solo ADMIN).
- `GET /sociedades` — sociedades con config, filtradas por `sociedadesConciliacion` si no es ADMIN.
- `GET /check1` — por día, `COBRANZA ERP` (solo `MEDIO PAGO=Efectivo`) sumado por moneda vs.
  `CAJA.COBRANZA_EFECTIVO` / `COBRANZA_EFECTIVO_USD`. Ambos deben coincidir (confirmado con datos
  reales: coinciden la mayoría de los días, las diferencias son reales y deben investigarse).
- `GET /check2` — valida que `DEPOSITO_PEN`/`DEPOSITO_USD` (cuando aparece) sea igual a la suma de
  `COBRANZA_EFECTIVO + TIP_EFECTIVO (+ VUELTO_EN_SOLES, ya negativo)` de uno o varios días
  **consecutivos** hacia atrás — probando primero incluyendo el día del depósito, luego solo desde
  el día anterior (`matchDeposits` en `routes/conciliacion.js`, ventana `MAX_LOOKBACK=20` días,
  tolerancia `TOL=0.5`). Los días ya consumidos por un depósito no se reutilizan en el siguiente.
- `GET /check3` — por cada depósito de CAJA se agrupan los movimientos EECC con
  `Concepto = "INGRESO EN EFECTIVO"` (confirmado que existe tal cual en el archivo real) que caen
  dentro de la ventana `[fecha del depósito, +MAX_DIAS_BANCO=6 días]`, **día por día**: se toman
  los candidatos del día más cercano, se suman, y si esa suma ya concilia con el depósito
  (`±TOL_DIA_BANCO=1`) se detiene ahí — no sigue tomando días más lejanos solo porque caen dentro
  de la ventana. Solo si el día (o los días) más cercanos no alcanzan a conciliar, sigue sumando
  el siguiente día disponible. El frontend muestra el desglose completo de movimientos agrupados por depósito, con un botón
  "✕" por movimiento para excluirlo manualmente del grupo si quedó mal agrupado (persistido en
  `ConciliacionExclusionEECC`, único por `sociedad+eeccMovimientoId`, vía `POST/DELETE
  /conciliacion/eecc-excluir`) — un movimiento excluido deja de sumarse en cualquier depósito y
  pasa a la lista de pendientes. Los movimientos con ese concepto que ningún depósito reclamó (o
  que se excluyeron a mano) **no se mezclan** con las filas diarias — `agruparEnBanco()` los
  devuelve aparte (`pendientesEecc`), y el frontend los lista en una tabla separada al final de la
  sección (Soles/Dólares), no fusionados en las filas de depósito. Internamente usa
  `calcularCheck3()` (compartida con check4) y `agruparEnBanco(depositos, eeccRows, claimed,
  excluidos)` — el `Set claimed` se pasa explícitamente para que **un movimiento del EECC solo
  pueda pertenecer a UNA conciliación**: se consulta y se llena *durante* cada búsqueda (no solo
  después), y check4 recalcula check3 para heredar el mismo `usadosSol`/`usadosUsd` antes de
  buscar los suyos.
- `GET /check4` — Eventos Comerciales: `COBRANZA ERP` con `MEDIO PAGO = "Cheque"` no pasa por CAJA,
  se busca directamente en el EECC por **importe único** (`cobranzaMoneda`, ya que en la data real
  TIP siempre es 0 para Cheque), excluyendo `INGRESO EN EFECTIVO` y cualquier movimiento ya usado
  por check3. Ventana `MAX_DIAS_EVENTO=15` días (más amplia que check3, ya que transferencias/cheques
  de eventos pueden demorar más en aparecer). No hay un `Concepto` de banco identificable para estos
  pagos (se revisaron: nombres de empresas, "ABONO INMEDIATO", "TIN00X...", sin patrón común), así que
  la única señal confiable es el monto — por eso depende de que los importes de eventos no se repitan.
- `GET /check5` — Tarjeta de Crédito: `COBRANZA ERP` con `MEDIO PAGO = "Tarjeta de Crédito"` y
  `TC` ∈ {IZIPAY, NIUBIZ, AMEX, DINERS} (case-insensitive) vs `TcMovimiento` (import de `Q TC.xlsx`,
  hoja `Q TC TODAS`). Llave de conciliación: `TARJETA` (4 dígitos en COBRANZA, rellenados con
  `padStart(4,'0')` al importar — a veces pierde el cero inicial en Excel, ej. "567" en vez de
  "0567") == últimos 4 dígitos de `TARJETA` en Q TC (`TcMovimiento.tarjetaUlt4`) + `FECHA VENTA`
  de Q TC dentro de `MAX_DIAS_TC=5` días de `FECHA COBRANZA` (no siempre coinciden exacto, confirmado
  con casos reales) + mismo monto (tolerancia `TOL=0.5`). **El monto a comparar es
  `CobranzaErp.cobranza` (VENTA+TIP), no `cobranzaMoneda`** — `Q TC.VENTA` incluye la propina;
  confirmado con datos reales (usar `cobranzaMoneda` daba 434/4689 matches, `cobranza` da ~3200/4689
  con la ventana de fechas). El campo `TC` no se usa como parte de la llave: los nombres de operador
  no coinciden entre ambos orígenes (COBRANZA usa IZIPAY/NIUBIZ/AMEX; Q TC usa NIUBIZ/DINERS
  NIUBIZ/CMD DINERS/AMEX/VISA MC/ALIMENTACION — sin mapeo 1:1 confiable).
  **2da pasada (combinados)**: un solo movimiento de Q TC puede ser la suma de varias cobranzas de
  la misma tarjeta+fecha que el operador liquidó juntas — si una cobranza no matchea individualmente,
  se agrupa con otras sin match de la misma tarjeta+fecha y se busca un Q TC cuyo `VENTA` sea igual
  a la suma del grupo (marcado `combinado:true`, mostrado como "🔗 (combinado)" en el frontend).
  Solo cruza contra Q TC (aún no contra el EECC). **`DEPOSITO`/`FECHA DEPOSITO` de Q TC se reserva
  para una etapa siguiente** (verificar que el fondo entró al banco) — NO se usa para conciliar
  COBRANZA vs TC (se probó usarlo como llave de fecha y da resultados muy pobres: 5/4689 vs
  ~3200/4689 con `FECHA VENTA`).
  **Ventanas**: `MAX_DIAS_TC_TARJETA=15` para las pasadas 1 y 2 (exigen misma tarjeta, más
  confiables); `MAX_DIAS_TC_FALLBACK=5` para la pasada 3 (más conservadora al no exigir tarjeta).
  **3ra pasada (solo importe+fecha)**: si una cobranza sigue sin match (ni individual ni
  combinado), se busca en Q TC SOLO por importe+fecha, sin exigir la misma tarjeta — cada
  movimiento de Q TC solo puede conciliar UNA cobranza (mismo `Set usados` compartido entre
  las 3 pasadas). Se marca `soloImporteFecha:true`; el frontend muestra ambas tarjetas
  (COBRANZA y Q TC) lado a lado en amarillo para verificación visual, ya que no necesariamente
  coinciden. Los movimientos de Q TC que ni así logran conciliar con ninguna cobranza se listan
  aparte en `pendientesTc` (tabla debajo de la principal en el frontend).
  **Conciliación manual** (`models/ConciliacionManualTC.js`, único por `sociedad+documentoCobranza`):
  para cobranzas que ninguna pasada automática concilia, el usuario elige a mano un movimiento
  de `pendientesTc` (dropdown) y lo guarda vía `POST /conciliacion/tc-manual`. Se aplica ANTES
  de las 3 pasadas automáticas en `matchTC` (recibe un `Map` de overrides), así el TC elegido
  queda reservado. Solo debe usarse entre registros que ninguna pasada automática logró
  conciliar (no libera ni reasigna conciliaciones automáticas existentes). Se puede deshacer con
  `DELETE /conciliacion/tc-manual/:documentoCobranza`. Filas conciliadas así muestran 🖐️.

**Frontend**: nav `conciliacion` → `viewConciliacion` (selector sociedad + rango de fechas, 6
tarjetas de reporte con badges ✓/⚠ por fila). Admin: tab `🏦 Conciliación Cobranzas` →
`renderAdminConciliacion` (inputs de ruta por sociedad, guardado on-change vía `PUT /config/:sociedad`).
La UI para CREAR conciliaciones manuales de TC (dropdown + checkbox) se quitó a pedido del
usuario; el botón para eliminar una manual existente y el backend (`ConciliacionManualTC`,
`POST`/`DELETE /tc-manual`) siguen activos.

**Modelo `TcMovimiento`** (`models/TcMovimiento.js`): import vía `rutaTC` en `ConciliacionConfig`
(mismo patrón multi-archivo que EECC/Cobranza). Columnas de `Q TC.xlsx` (hoja `Q TC TODAS`, 14
columnas — la versión anterior traía 3 de más que ya no existen: `EMISOR`, `Neto_Parcial`,
`Fecha y Hora de Operación`): `ESTABLECIMIENTO, TARJETA, FECHA VENTA, VENTA, ESTADO,
COMISION MERCHANT, COMISION EMISOR, IGV COMISION, DEPOSITO, FECHA DEPOSITO, COMISION TOTAL, TC,
AUTORIZACION, MONEDA`.
- `ESTADO` ∈ {SEA, ABONADO, PROCESADO}.
- `TARJETA` viene enmascarada (ej. `0484-3527`); `tarjetaUlt4` = últimos 4 caracteres, calculado
  al importar para conciliar contra `CobranzaErp.tarjeta` (que ya viene como solo 4 dígitos).
- `MONEDA` casi siempre vacía o `Soles`/`SOLES` — no se usa aún para filtrar (todas las cobranzas
  con Tarjeta de Crédito verificadas están en Soles).

- `GET /check6` — Depósitos de Operadores de TC: compara, **por día**, el total de
  `TcMovimiento.deposito` agrupado por `FECHA DEPOSITO` (`ymd(fechaDeposito)`) contra el total de
  movimientos EECC positivos cuyo `Concepto` contiene alguna de estas subcadenas (confirmado en
  data real, no hay un concepto único/exacto): `DINERS`, `COMPAÑIA PERU`, `PROCESOS DE ME`,
  `COMPAÑIA DE SE`, `ABONO VISANET` (`CONCEPTO_DEPOSITO_TC`). No es matching 1:1 como los checks anteriores, es
  una **suma diaria** en cada lado — no requiere ni comparte el `Set usados` con check3/check4
  (concepts disjuntos). `TcMovimiento.moneda` casi nunca viene poblada (data real: 0 filas
  "Dolares"), así que el total de TC se separa Soles/Dólares por ese campo (blanco = Soles) para
  no comparar el total contra el lado de dólares y marcar error en todos los días. Se probó
  alinear por desfase de fecha (±2 días) y no mejora el match — las diferencias que salgan son
  reales, no un problema de desfase. `compararPorDia()` agrupa por **grupos fijos**
  (`GRUPOS_CHECK6`), cada uno emparejando el o los operadores de TC (campo `tc`) que en
  realidad liquida el mismo banco detrás de una categoría de EECC: `DINERS NIUBIZ↔DINERS`,
  `AMEX↔COMPAÑIA DE SE`, `NIUBIZ↔COMPAÑIA PERU+ABONO VISANET`,
  `ALIMENTACION+CMD DINERS+VISA MC↔PROCESOS DE ME`. Un operador o categoría que no calce con
  ningún grupo cae en un grupo catch-all `OTROS` (que solo se incluye en la respuesta si tiene
  datos — evita columnas vacías si otra sociedad usa exactamente estos mismos nombres). Del
  lado TC cada operador tiene su **propia columna** (`grupo.operadores` nombra las columnas,
  `filas[].grupos[i].porOperador` trae el total de cada una, en el mismo orden); del lado EECC
  las categorías de un grupo se siguen sumando juntas en una sola columna `eecc`. No se guarda
  ni se muestra el detalle por movimiento — solo totales. Cada fila trae también
  `tc`/`eecc`/`diferencia` (todos los grupos juntos) — `diferencia = EECC - TC` (no al revés).
  El frontend arma columnas dinámicas por operador dentro de cada grupo, más EECC/Dif. por
  grupo y la Diferencia Total a la derecha de todo. Las diferencias positivas se muestran en
  negro, solo las negativas (`≤ -1`) en rojo.

- `GET /check7` — % Comisión y % IGV cobrados por cada operador de TC, **por mes**: filas =
  año-mes (según `TcMovimiento.fechaVenta`), columnas = operador (campo `tc`). No es una
  conciliación (no compara contra otra fuente), es un reporte de tarifas cobradas.
  `% Comisión = COMISION_TOTAL / VENTA`, `% IGV = IGV_COMISION / COMISION_TOTAL` — ambos
  agregados sumando `venta`/`comisionTotal`/`igvComision` del mes+operador antes de dividir
  (no promedio simple de porcentajes por transacción). Devuelve `null` si el denominador es 0
  (se muestra "—" en vez de dividir por cero). Incluye una columna TOTAL por mes (todos los
  operadores juntos, mismo cálculo agregado).

### Sesión 7 — Pagos Recurrentes (eliminado por completo en la Sesión 13)

Módulo para controlar pagos recurrentes (electricidad, agua, internet, etc.) por
operación, con todo ingresado a mano desde la UI (sin archivos externos). **Se borró
por completo en la Sesión 13** (código y datos, a pedido del usuario) — ver esa sección.
Los modelos `PagoRecurrenteTipo`, `PagoRecurrenteRegla` y `PagoRecurrenteProgramacion`
(y sus colecciones en Mongo), la ruta `/api/pagos-recurrentes` y el permiso
`rolPagoRecurrente` ya no existen.

### Sesión 8 — Aprobación y Seguimiento de Compras (v1, reemplazada en Sesión 10)

Primera versión: Cuadro 1 (aprobación de OC por familia, con Pedido Tienda manual y
snapshot de OC Aprobada) + Cuadro 2 (resumen semanal venta/costo). **Se borró por
completo en la Sesión 10** — ver esa sección para el diseño actual. Los modelos
`SeguimientoCompraOC`, `SeguimientoCompraPedidoTienda` y `SeguimientoCompraAprobacion`
(y sus colecciones en Mongo) ya no existen.

### Sesión 9 — Flujo de Caja (reconstrucción completa)

El módulo anterior (`routes/flujoCaja.js` viejo, 8 colecciones,
~4,786 documentos) se borró por completo — código y datos — a pedido del
usuario, para reconstruirlo con un diseño distinto. **Al hacerlo se detectó
que `models/EstadoCuenta.js` (5 docs) no era exclusivo de ese módulo** —
`routes/pagos.js` lo usa para una función propia de Gestión de Pagos
(`parsearEstadoCuenta`, `POST/GET /api/pagos/estados-cuenta`) — se restauró
de inmediato tras detectarlo por una verificación cruzada post-borrado.
Lección: al borrar un modelo compartido, grepear el nombre del **modelo**,
no solo el del módulo — un nombre genérico como `EstadoCuenta` no contiene
la palabra "FlujoCaja" y por eso no apareció en la primera búsqueda.

**Jerarquía de clasificación**: LINEA → DETALLE → SUBDETALLE → MOVIMIENTO
(4 niveles; el nivel SUBDETALLE se agregó después de la construcción
inicial, a pedido del usuario). Cada `FlujoDetalle` pertenece a una
`FlujoLinea` y tiene un `tipo` (`operacion`/`inversion`/`financiamiento`);
cada `FlujoSubdetalle` (`{codigo, nombre, detalleCodigo}`) pertenece a un
`FlujoDetalle`. Los movimientos bancarios (`FlujoMovimientoBancario`) se
asignan directamente a un `subdetalleCodigo` — LINEA y DETALLE se derivan
de ahí (`FlujoSubdetalle.detalleCodigo` → `FlujoDetalle.lineaCodigo`), no
se guardan por separado en el movimiento para no desincronizar si cambia
el catálogo. La asignación usa 3 métodos, en este orden:
1. **Glosa** (`FlujoGlosaRegla`, `{texto, criterio: exacta|contiene,
   subdetalleCodigo}`) — si la glosa del movimiento coincide, asignación
   automática directa.
2. **Cruce contra el ERP** — si el método 1 no aplicó, se agrupan los pagos
   del ERP (`FlujoPagoERP`) por `(cuentaBancaria, numeroPago)` y se suma
   `montoLocal`/`montoExtranjero` según la moneda del movimiento; si esa
   suma coincide (tolerancia `TOL_IMPORTE=1`) con el `Math.abs(importe)`
   del banco para ese mismo número de operación, se resuelve el
   beneficiario (`pagarA`) contra `FlujoProveedorDetalle` (tabla
   beneficiario→subdetalle, normalizada a mayúsculas). **El número de
   operación del banco puede venir con ceros a la izquierda (BBVA:
   `"0000004569"`) y hay que normalizarlo a entero antes de comparar contra
   `NumeroPago` del ERP** (`normNumOp()` en `utils/flujoCajaReconciliar.js`)
   — bug real encontrado y corregido durante la validación de esta sesión
   (sin la normalización, 0 cruces; con ella, ~90-96% de coincidencia
   validado contra datos reales, re-confirmado tras agregar SUBDETALLE).
3. **Manual** (`PUT /movimientos/:id/asignar`, body `{subdetalleCodigo}`)
   — para lo que ninguno de los dos métodos anteriores resolvió.

**Fuentes de datos** (rediseñado en una sesión posterior — 2 carpetas
globales en Box, ya NO una carpeta por sociedad; rutas configurables en
Admin → Flujo de Caja → Rutas, `Config` keys `flujoCajaRutaEstadoCuenta` /
`flujoCajaRutaPagosERP`, default de servidor
`C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC POSICION DE CAJA\`):
- **`EBC ESTADO DE CUENTA\`** — un `.xlsx` por sociedad+banco+moneda, con el
  nombre de archivo codificando los 3 (`"{SOCIEDAD} {BANCO} {MONEDA}.xlsx"`,
  ej. `"FACTORIAL K BBVA PEN.xlsx"` — la sociedad puede tener espacios, banco
  y moneda son siempre los últimos 2 tokens del nombre sin extensión;
  parseo en `listarArchivosEstadoCuenta()`, `utils/flujoCajaImport.js`).
  4 bancos soportados (BBVA/BCP/BN/IBK, columnas por nombre no posición).
  El archivo de BN usa celdas de **texto enriquecido** (`richText`) —
  `cellVal()` las desenvuelve. IBK tiene una inconsistencia real del propio
  banco en fechas recientes: la columna "Nro. de operación" a veces trae una
  fecha duplicada en vez del número — se descarta (`parseFechaDDMMYYYY()`).
  **Algunos exports del banco (ej. BBVA) anteponen un bloque de metadatos de
  largo variable ("Histórico de Movimientos", "Periodo: de...", "Cuenta
  Actual: ...") antes del encabezado real — `leerEncabezado()` escanea las
  primeras 25 filas buscando la que contenga una columna "señal" (ej.
  `IMPORTE` para BBVA) en vez de asumir que el encabezado está en la fila 1**
  — bug real encontrado en `"FACTORIAL K BBVA USD.xlsx"` (encabezado en la
  fila 11) durante la validación de esta sesión.
- **`EBC PAGOS ERP\`** — uno o más `.csv` (ya no `.xls` legacy) con
  **todas las sociedades juntas**, distinguidas por `CompaniaCodigo` dentro
  del archivo. Parseo CSV propio en `utils/flujoCajaImport.js`
  (`parseCSVLine`/`parseCSV`, con soporte de comas dentro de comillas, ej.
  `"JIMENEZ DIAZ, PABLO CESAR"` — mismo patrón que `parseCSV` en
  `routes/pagos.js`, duplicado a propósito). Columnas: `CuentaBancaria`
  (→ banco+moneda vía `FlujoCuentaBanco`), `NumeroPago` (para el cruce),
  `CompaniaCodigo` (→ sociedad), `PagarA`.
- **Sociedad**: en Pagos ERP sale de `CompaniaCodigo` contra la colección ya
  existente `CompaniaCodigo` (`{codigo, compania}`), rellenando a 6 dígitos
  (`padStart(6,'0')`). En Estado de Cuenta sale directo del nombre del
  archivo. **No hay operación** — se descartó a pedido del usuario.

**Modelos** (`models/`): `FlujoLinea`, `FlujoDetalle`, `FlujoSubdetalle`,
`FlujoCuentaBanco`, `FlujoMovimientoBancario` (snapshot, reemplazo completo
por `sociedad+banco+moneda` en cada import; campo de asignación es
`subdetalleCodigo`), `FlujoPagoERP` (snapshot, reemplazo completo por
`sociedad`), `FlujoGlosaRegla`, `FlujoProveedorDetalle` (ambos apuntan a
`subdetalleCodigo`). `TipoCambio` (ya existía) se reutiliza para "todo en
soles". **`FlujoConfig` (rutas por sociedad) se eliminó** — reemplazado por
2 entradas en el `Config` genérico (`{key,value}`, ya usado para SMTP, etc.).

**Backend**: `utils/flujoCajaImport.js` (parsers + `listarArchivosEstadoCuenta()`/
`listarArchivosPagosERP()`, descubrimiento de archivos por carpeta) +
`utils/flujoCajaSync.js` (capa compartida entre el sync diario y la carga
manual: `obtenerRutas()`/`guardarRutas()` sobre `Config`,
`importarArchivoEstadoCuenta()`, `importarArchivoPagosERP()` — agrupa por
sociedad y reemplaza `FlujoPagoERP` por cada una encontrada en el CSV) +
`utils/flujoCajaReconciliar.js` (sin cambios en esta sesión).
`scripts/importFlujoCaja.js` lista TODOS los archivos de ambas carpetas,
importa todo, reconcilia cada sociedad tocada (`sync-flujo-caja.bat`, paso
16/16 en `sync-master.bat`). `routes/flujoCaja.js`: `GET/PUT /config`
(global, ya no por sociedad), `GET /carga-manual/archivos` (lista lo que
hay en las 2 carpetas — a un no-admin solo le aparecen sus sociedades
autorizadas en Estado de Cuenta y nada de Pagos ERP, ya que ese archivo
mezcla todas las sociedades), `POST /carga-manual/ejecutar` (recibe la
lista de archivos elegidos y los procesa con las mismas funciones del sync
diario, luego reconcilia). **La carga manual dejó de ser "subir un archivo
desde el navegador" (multer) — ahora es "elegir con checkbox cuál de los
archivos que ya están en el servidor procesar ahora"**, a pedido del
usuario. Acceso por `rolPago`/`sociedadesPago`, igual que Gestión de Pagos.

**Frontend**: `viewFlujoCaja` sin cambios en esta sesión (selector Sociedad
+ fechas + modo Nativa/Soles, tabla LINEA→DETALLE→SUBDETALLE, sin asignar
+ Reconciliar). Admin → tab "💵 Flujo de Caja" ahora con 6 sub-secciones:
**Rutas** (2 inputs globales, ya no una tarjeta por sociedad), **Carga
Manual** (nueva — lista de checkboxes por archivo detectado en cada
carpeta + botón "📥 Cargar seleccionados", con resultado y reconciliación
mostrados inline), Líneas/Detalles/Subdetalles, Glosas, Proveedores,
Cuentas ERP↔Banco.

**Validado contra datos reales** (todas las sociedades, sesión de
rediseño): import automático completo en una sola corrida — 6 sociedades
con Estado de Cuenta (FACTORIAL K, FRQ1, GB, MUVON, QUIASMO + ERSAC solo
con Pagos ERP), 4,943 movimientos bancarios + 3,269 filas de Pagos ERP
repartidas en 6 sociedades por `CompaniaCodigo`. Cruce método 2 re-probado
con datos nuevos (7/12 pagos de un proveedor real, confirma que el
mecanismo sigue funcionando con el CSV — la tasa varía por sociedad/rango
de fechas, no es motivo de alarma). Catálogo de
Líneas/Detalles/Glosas/Proveedores sigue vacío a propósito.

### Sesión 10 — Eficiencia de Consumo y Compra de Materiales (reemplaza Sesión 8)

A pedido del usuario, se borró el Cuadro 1 (aprobación de OC por familia) y el Cuadro 2
(resumen semanal) — código, rutas y las 3 colecciones de datos que le eran propias
(`SeguimientoCompraOC`/`PedidoTienda`/`Aprobacion`, 10,351 docs borrados de OC) — y se
reemplazaron por **una sola consulta**: eficiencia de consumo/compra de materiales
contra la Venta Neta AyB, por semana. Las 2 fuentes de datos originales
(`VentaCanalDiaria` y `SeguimientoCompraMovimiento`) se mantienen sin cambios — el
import (`scripts/importSeguimientoCompras.js`, hoja `MOVIMIENTOS` únicamente, ya no
importa la hoja `OC`) y `sync-seguimiento-compras.bat` siguen igual.

**Venta Neta AyB**: se definió, a pedido explícito del usuario, como la suma de **todos**
los canales de `VentaCanalDiaria` (no hay separación AyB vs. no-AyB en la fuente) —
campo `ventaNetaMasRedencion`. Venta Bruta usa `ventaBrutaMasRedencion`. Venta Neta y
Venta Neta AyB son el mismo número (dos columnas iguales a propósito, para que el % use
siempre "Venta Neta AyB" como denominador aunque coincida con Venta Neta).

**Fórmula de Consumo Total** — validada con el usuario con un ejemplo numérico tras
varias rondas de confusión (la lectura literal de "Inv.Inicial + todos los movimientos −
Inv.Final" da 0 siempre, por construcción, ya que Inventario Final YA es Inv.Inicial +
todos los movimientos): **Consumo Total = Inv.Inicial + Ingresos al Almacén − Inv.Final**
(la fórmula clásica de costo de venta, igual que en la v1). Ejemplo confirmado:
Inv.Inicial=100, Compra=50, Inv.Final=103 (100+50−40−5−2 con Venta=−40,Consumos=−5,
Merma=−2) → Consumo Total = 100+50−103 = 47.

**Backend** (`routes/seguimiento-compras.js`, sin cambios de acceso: `rolSeguimientoCompras`,
scoped por `operations`):
- `GET /operaciones` — igual que antes, ahora sobre `SeguimientoCompraMovimiento` únicamente.
- `GET /eficiencia?operacion=&semanaObjetivo=YYYYWW&nSemanas=` — única consulta. Por cada
  semana del rango (`nSemanas`, default 8, hasta `semanaObjetivo` — default semana ISO
  actual): `calcularSemanaEficiencia(docs)` agrupa los movimientos de esa semana por tipo
  (`porTipo`) y calcula:
  - `ingresosAlmacen` = COMPRA + TRANSFERENCIA (con signo).
  - `fcTeorico` = `|VENTA|` (magnitud, la venta viene negativa en la fuente).
  - `otrosDetalle`/`otrosTotal` = todo lo demás **excepto** COMPRA/TRANSFERENCIA/VENTA/
    INICIAL (BAJA, CONSUMOS, CONSUMO TRANSFORMACION, FALTANTE, PRODUCCION, SOBRANTE,
    TRANSFORMACION en los datos reales — el set exacto varía por operación, se calcula
    dinámicamente, no está hardcodeado).
  - `inventarioFinal` = saldo corrido real = `saldoInicialSemana + totalTodos` (TODOS los
    movimientos de la semana, incluido cualquier INICIAL que caiga dentro de ella — mismo
    patrón que la v1: INICIAL no se lista como "movimiento" pero sí afecta el saldo).
  - `consumoTotal` = `saldoInicialSemana + ingresosAlmacen − inventarioFinal`.
  - `%` (solo en Ingresos al Almacén, FC Teórico y Consumo Total) = importe / Venta Neta
    AyB de esa semana. Sin acumulado de 4 semanas esta vez (no se pidió).
  - El saldo inicial de la primera semana mostrada (`saldoInicialBase`) se calcula sumando
    **todo** movimiento anterior a esa semana (mismo patrón de balance encadenado que la
    v1), no solo `nSemanas` — necesita el historial completo para no arrastrar un saldo
    inicial incorrecto.
- **Validado contra datos reales** (CDLAO, 4 semanas): Consumo Total ~28% de Venta Neta
  AyB en semanas completas, valores negativos coherentes en la semana en curso (parcial,
  con Compra ya registrada pero sin Venta/Consumo todavía).

**Frontend**: nav `seguimiento-compras` (relabeleado "Eficiencia Consumo/Compra") →
`viewSeguimientoCompras` — selector Operación + "Hasta la semana" (default semana ISO
actual) + "N° de semanas" (default 8, botón "+8 semanas"). Una sola tabla, **filas =
semanas** (no columnas, a diferencia de Flujo de Caja), columnas fijas: Venta Bruta,
Venta Neta, Venta Neta AyB, Saldo Inicial, Ingresos al Almacén (Importe+%, con header
clickeable `▸/▾` que expande 2 columnas extra Compra/Transferencia solo-importe), FC
Teórico (Importe+%), Otros Movimientos (Importe, header clickeable que expande una
columna por cada tipo presente en el rango — unión dinámica, no fija, para que las
columnas sean consistentes en todas las filas mostradas), Inventario Final, Consumo
Total (Importe+%). Formato: importes sin decimales alineados a la derecha (`fmtN`
redondea con `Math.round`), % a 1 decimal centrado, negativos en rojo.

**Nombre del menú**: relabeleado de nuevo a "Seguimiento de Compras" (el nombre
"Eficiencia Consumo/Compra" duró poco). **FC Teórico ya no invierte el signo de
VENTA** — se muestra tal cual viene en la fuente (negativo), a pedido explícito del
usuario: no se cambia el signo de ningún movimiento en este módulo.

**Grupo Compra Especial** (tabla nueva agregada por el usuario al Excel): **no es una
hoja propia** — es una tabla de Excel (ListObject `GRUPO_COMPRA_ESPECIAL`) dentro de la
hoja `TABLAS` ya existente, que también tiene otras 2 tablas (`TABLA_MOVIMIENTOS` en
B4:E49, `OPERACIONES` en G4:I32) en distintas columnas de la misma hoja — por eso
`importSeguimientoCompras.js` la ubica dinámicamente buscando la celda "GRUPO COMPRA"
seguida a la derecha por "OPERACION"/"OPERACIÓN" (comparación sin tildes vía
`sinTilde()`), en vez de asumir un rango de columnas fijo. Columnas: `GRUPO COMPRA`,
`OPERACIÓN` (con tilde). Modelo `GrupoCompraEspecial` (`{operacion, grupoCompra}`,
único por par — el Excel real trae 24 filas con 4 duplicados exactos, el import los
descarta quedando 20). Uso: en la consulta de Eficiencia hay un checkbox "Incluir Grupo
Compra Especial" (**marcado por defecto** — comportamiento igual al anterior) que,
desmarcado, excluye del cálculo todo movimiento cuyo `(operacion, grupoCompra)` matchee
esa tabla — aplicado tanto al Saldo Inicial base (histórico) como a las semanas
mostradas, para que el saldo corrido no quede inconsistente. Botón "👁 Ver Grupo Compra
Especial" junto al checkbox muestra qué grupos de compra aplican para la operación
seleccionada (`GET /seguimiento-compras/grupos-especiales?operacion=`). Validado con
datos reales: GBCFR tiene 78 de 571 movimientos (CAFE TOSTADO/CAFÉ VERDE) que se
excluirían si se desmarca el checkbox.

**Códigos de movimiento cortos** (fix crítico, el Excel origen cambió su vocabulario):
la columna MOVIMIENTO de la hoja MOVIMIENTOS ya no trae nombres largos (BAJA, CONSUMOS,
FALTANTE, SOBRANTE, TRANSFERENCIA, PRODUCCION, TRANSFORMACION, CONSUMO TRANSFORMACION)
sino códigos cortos: `COMPRA, TRANSF, VENTA, INICIAL, CONSUM, CONS PRD, INGR PRD, BAJA,
MERMA, SOBRA, FALTA` (confirmado leyendo el Excel real y contra Mongo tras el
re-import). El cálculo buscaba `'TRANSFERENCIA'` (ya no existe) — se corrigió a
`'TRANSF'`. "Otros Movimientos" se muestra en orden fijo (`OTROS_ORDEN` en el
frontend): `INGR PRD, CONS PRD, CONSUM, BAJA, MERMA, SOBRA, FALTA` — cualquier tipo
nuevo no contemplado cae al final, ordenado alfabéticamente. La tabla `TABLA_MOVIMIENTOS`
de la hoja TABLAS (TRANSACCION→NOMBRE→SIGNO→MOVIMIENTO, 45 filas) **no sirve para
este mapeo** — su propia columna MOVIMIENTO usa una nomenclatura distinta a la de la
hoja MOVIMIENTOS (mismo nombre de columna, vocabularios distintos) — no hay ninguna
tabla ni fórmula en el Excel que documente la relación; la fuente de verdad es
simplemente lo que trae la columna MOVIMIENTO de la hoja MOVIMIENTOS directamente.
Todos los importes/% se muestran en negro (se quitó el rojo para negativos, a pedido
del usuario) y los % siempre en positivo (`Math.abs`, conservando el signo real solo
internamente).

**Tabla de Eficiencia con scroll**: el contenedor de la tabla usa `max-height:340px`
(~8 filas) con `overflow:auto`; con más semanas mostradas aparece scroll vertical en
vez de estirar la página.

**OC por Grupo de Compra** (segunda consulta, debajo de Eficiencia): se restauró el
modelo `SeguimientoCompraOC` (borrado en la Sesión 10, revivido aquí) y el import de
la hoja OC en `importSeguimientoCompras.js` — a diferencia de la v1 (Sesión 8), ya NO
hay flujo de aprobación/Pedido Tienda, es solo una consulta de solo lectura. `GET
/seguimiento-compras/oc?operacion=&semanaObjetivo=` — **fijo a las últimas 3 semanas**
(no configurable), filas = `grupoCompra` (ordenado alfabéticamente), columnas = una
tripleta (Normal/Adicional/Otra, importeOC) por cada una de las 3 semanas. Comparte el
selector de Operación y "Hasta la semana" de la consulta de Eficiencia (se recarga
junto con ella en `cargar()`).

### Sesión 11 — Pronóstico de Venta: canal manual + Venta Neta Propuesta

**IGV%/RC% por operación**: `Operacion` (`models/Operacion.js`) gana `igvPct`/`rcPct`
(fracción, ej. 0.18), editables inline en Admin → Sociedades y Operaciones (tabla de
operaciones de cada sociedad, 2 columnas nuevas) vía `PUT /sociedades/operaciones/:id`.
Se leen en el cliente desde `S.sociedades` (ya cargado app-wide por `loadSociedades()`,
sin fetch propio) — `operacionSeleccionada()`/`pctIgvRc()` en `viewPronosticoVenta`.

**Venta Neta Propuesta** = `Venta Bruta Propuesta / (1 + igvPct + rcPct)` — fórmula
confirmada explícitamente por el usuario (no es "restar % en cascada", es dividir por
el divisor combinado). Se agrega como columna nueva en "RESUMEN DE LA SEMANA", tanto
por canal como en la fila TOTAL.

**Canal manual COMERCIAL** (sin histórico — a diferencia de los demás canales, que
salen de `VentaCanalDiaria.distinct('canal', ...)` y tienen tablas de regresión por
día): botón "➕ Agregar canal Comercial" en el Resumen agrega una fila donde **solo se
edita el importe de Venta Bruta Propuesta directamente** (sin pax/transacciones ni
ticket — a pedido explícito del usuario). Estado cliente separado (`canalesManuales`,
no mezclado con `proyeccion` que es solo para canales con histórico). Persistencia:
`VentaForecast.canales[]` gana `esManual`/`montoManual` (`models/VentaForecast.js`);
al guardar se concatena a los canales normales con `esManual:true, dias:[]`; al cargar
un forecast existente, `cargar()` separa los `esManual` hacia `canalesManuales` en vez
de `proyeccion`. Solo puede haber un canal "COMERCIAL" a la vez (botón se oculta si ya
existe); se puede quitar con el botón 🗑️ de su fila (mientras no esté bloqueado).

### Sesión 12 — Seguimiento de Compras: sección Ítems SD

Hasta esta sesión `importSeguimientoCompras.js` descartaba toda fila con
`GRUPO !== 'FC'` (comentario "solo se importa FC" en ambos modelos). A
pedido del usuario se agregó una sección nueva en el módulo, en espejo de
la existente, para los ítems con `GRUPO = 'SD'` — que ahora se importan
también (ambos grupos quedan en las mismas colecciones, distinguidos por
el campo `grupo` que ya existía en los modelos).

**Backend** (`routes/seguimiento-compras.js`): `/eficiencia` y `/oc` aceptan
`grupo=FC|SD` (default `FC`) y filtran los movimientos/OC por ese campo.
`calcularSemanaEficiencia(docs, esSD)` cambia de fórmula para SD, a pedido
explícito del usuario: **no separa Transferencia ni FC Teórico** — solo se
aparta la Compra; todo lo demás (incluida VENTA y TRANSF) va junto a
**Otros Movimientos**. El cuadro "OC por Grupo de Compra" es idéntico al de
FC, solo cambia el filtro `grupo`.

**Frontend** (`public/app.js`, `viewSeguimientoCompras`): sección nueva
"🗂️ Ítems SD" debajo de la existente, con su propia tabla de Eficiencia
(`renderTablaSD`, columnas Compra + Otros Movimientos, sin FC Teórico) y su
propio "OC por Grupo de Compra" (`renderTablaOC` generalizada para aceptar
el elemento raíz como parámetro y reusarse en ambas secciones) — comparten
el selector de Operación/Semana/N° semanas de la sección FC.

**Pendiente de ejecutar en el servidor (CORPSERV-PRUEBA)**: `sync-master.bat`
(y su paso `sync-seguimiento-compras.bat`) corre con la copia local del
repo en `C:\pedidos-app\`, que **no se actualiza sola** — ningún bat hace
`git pull` (solo `sync-excel.bat` hace `git push`, en sentido contrario).
Mientras no se corra `git pull origin main` en el servidor, el import
seguirá usando el script viejo (descarta SD) aunque el código ya esté en
GitHub. Confirmado por consulta directa a Mongo: 0 documentos con
`grupo:'SD'` en `SeguimientoCompraMovimiento`/`SeguimientoCompraOC` pese a
que el Excel de origen sí trae filas SD. Acción pendiente: en el servidor,
`cd C:\pedidos-app && git pull origin main && sync-seguimiento-compras.bat`
(o esperar a que alguien lo haga antes de la corrida de las 6 AM — el
`git pull` no está automatizado, así que si no se hace a mano seguirá
desactualizado indefinidamente).

### Sesión 13 — Automatización de Gestión de Pagos (EBC) + borrado de Pagos Recurrentes

**Automatización de 3 de los 4 botones de carga de Paso 1 — Programación** (antes
100% manual desde el navegador, carpeta origen `C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\
EBC AI BASES\EBC PROGRAMACION DE PAGOS\`). El botón **PROGRAMACIÓN** (archivo por
sociedad) ya no es 100% manual — se automatizó también, con guardas (ver abajo); el
resto de la UI (Paso 2 a 5, aprobación/preparación/autorización/pago) sigue siendo
manual como antes.

- **PAGOS** (`EBC PAGOS.csv`) → `scripts/syncPagosPromedios.js` (`sync-pagos-promedios.bat`,
  paso 18/20 de `sync-master.bat`) — replica `POST /api/pagos/cargar-pagos`: calcula
  promedio de pago de las 4 semanas más recientes por beneficiario y actualiza
  `PagoProgramacion.promediosPagos` **solo** de programaciones ya abiertas
  (`borrador`/`pendiente`); si una sociedad no tiene programación abierta, se omite
  (no crea nada).
- **POR RENDIR** (`EBC ADELANTOS.csv`) → `scripts/syncAdelantos.js` (`sync-adelantos.bat`,
  paso 19/20) — replica `POST /api/pagos/adelantos/cargar`: `deleteMany`+`insertMany`
  completo en `PagoAdelanto`, por las sociedades presentes en el archivo (columna
  `CompaniaSocio`, mapeada a nombre de sociedad vía `CompaniaCodigo`, mismo catálogo
  que usa Obligaciones EBC).
- **OBLIGACIONES EBC** (`EBC OBLIGACIONES.csv`) ya estaba automatizado desde antes
  (`sync-obligaciones.bat`, paso 10/20) — sin cambios.
- **PROGRAMACIÓN** (archivo por sociedad: `ERSAC.csv`, `FRQ1.csv`, `MUVON.csv`,
  `GOLDEN_BEAN.csv`, `QUIASMO.csv`, `FK.csv`) → `scripts/syncProgramacion.js`
  (`sync-programacion.bat`, paso 20/20) — replica `POST /api/pagos/cargar` (mismo
  cruce con `PagoBeneficiario`, mismo cálculo de `diasVencido`/`seleccionado`). Dos
  guardas explícitas a pedido del usuario: (1) **solo corre los martes** (`new
  Date().getDay() !== 2` corta el script entero antes de tocar cualquier archivo);
  (2) **por sociedad**, si ya existe una `PagoProgramacion` para esa sociedad+semana
  actual (`año`+`semana` del próximo viernes), no genera nada para esa sociedad (pero
  sigue con las demás) — evita duplicar lo que hoy pasaría si se subiera el mismo
  archivo dos veces a mano. `creadoPor` queda como `"AUTOMATICO (sync-programacion)"`.
  Mapeo archivo→sociedad (`ARCHIVO_POR_COMPANIA` en el script) confirmado contra
  datos reales: `GOLDEN_BEAN.csv`→`GB`, `FK.csv`→`FACTORIAL K`.
- Los 3 archivos por sociedad para el módulo QUIASMO/FACTORIAL K ya existían como
  sociedad en el sistema (dados de alta antes de esta sesión, no en esta) — la base
  local de un proyecto hermano (`payment_app`, Flask, descartado como referencia)
  estaba desactualizada y no las tenía, lo que generó confusión inicial sobre si
  había que crearlas.
- **Validado en producción**: `sync-adelantos.bat` cargó 103 adelantos (6 sociedades);
  `sync-pagos-promedios.bat` actualizó promedios de ERSAC y MUVON (únicas con
  programación abierta ese día, el resto se omitió correctamente);
  `sync-programacion.bat` corrió en martes real y creó programación nueva para las 6
  sociedades (confirmado con el usuario, ej. FACTORIAL K: 433 obligaciones).
- Todos los scripts nuevos siguen el patrón exacto de `scripts/syncObligaciones.js`
  (`dns.setServers(['8.8.8.8','8.8.4.4'])` antes de conectar — mismo workaround de DNS
  que ya usan los scripts existentes en este entorno).

**Borrado completo de Pagos Recurrentes** (código y datos, a pedido del usuario — ver
nota en Sesión 7): se quitaron `routes/pagos-recurrentes.js`, los 3 modelos
(`PagoRecurrenteTipo`/`Regla`/`Programacion`), el mount en `server.js`, el nav item y
la función `viewPagosRecurrentes` completa en `public/app.js`, el campo
`rolPagoRecurrente` en `models/User.js` y sus referencias en `routes/users.js` /
`routes/auth.js` / el form de usuarios. Datos borrados de MongoDB (drop de las 3
colecciones, vía script temporal no commiteado): 1 `PagoRecurrenteTipo`, 3
`PagoRecurrenteRegla`, 21 `PagoRecurrenteProgramacion`.

**Sidebar de Pedidos Adicionales agrupado en tabs**: Solicitar/Mis Pedidos/Aprobar/
Atender pasan de ser 4 items sueltos del sidebar a un solo item **"Pedidos
Adicionales"** que renderiza un tab bar arriba de la pantalla de trabajo (mismo
patrón visual que los Paso 1-5 de Gestión de Pagos, clase `.tabs`/`.tab-btn`).
**Kardex queda como item propio del sidebar**, fuera del grupo (a pedido explícito
del usuario tras una primera versión que lo incluía). Implementado sin tocar las 5
funciones `view*` existentes ni los ~8 call-sites que ya hacían
`navigate('solicitar', {editId...})` / `navigate('mis-pedidos')` / etc. (edición de
pedido, redirect post-login por rol) — en cambio, `navigate()` detecta si el `view`
pedido es uno de `PEDIDOS_TAB_IDS` y en ese caso monta el tab bar (`renderPedidosTabs`)
más un contenedor `#pedidos-tab-content` y le pasa ESE div a la función `view*`
correspondiente, en vez del `#view-container` completo. `setActiveNav` resuelve el id
efectivo del sidebar (`pedidos-adicionales`) cuando el view activo es uno de los 4 sub-
tabs, para que el ítem quede resaltado. Click en el item del sidebar
(`navigate('pedidos-adicionales')`) resuelve al primer tab accesible para el usuario
(`pedidosDefaultTab()`, mismo criterio por rol que ya usa `canSeeNav`).

### Sesión 14 — Admin de Usuarios: Cambio de Receta a dropdown + permiso propio de Flujo de Caja

**`rolCambioReceta` pasa de checkboxes (array) a un solo `<select>`**, mismo patrón
que `rolPago`/`rolCaja`/`rolMaestroItems`/etc. (`CAMBIO_RECETA_ROLES` en `app.js`,
opción `admin` = los 3 pasos a la vez). Verificado contra Mongo antes del cambio:
0 usuarios tenían más de un valor marcado, así que no hubo pérdida de datos en la
migración. **Bug real encontrado de paso**: `routes/auth.js` (`buildPayload`, usado
tanto en login como en refresh de token) nunca incluía `rolCambioReceta` en el JWT
— `req.user.rolCambioReceta` era `undefined` en todo request, así que los permisos
de Solicitante/Aprobador/Registrador de Cambio de Receta **nunca funcionaron** para
nadie que no fuera ADMIN o tuviera `puedeVerCosteoRecetas`, desde que se implementó
en la Sesión 7 original. Se corrigió agregando el campo al payload.

**Flujo de Caja gana un permiso propio** (`accesoFlujoCaja`, boolean, mismo patrón
que `accesoSaldoBanco`/`accesoConciliacion`): antes solo se podía ver teniendo
`rolPago` (heredado de Gestión de Pagos, sin forma de otorgarlo por separado). Ahora
`routes/flujoCaja.js` acepta `role===ADMIN || rolPago || accesoFlujoCaja`, y el nav
item usa `extraPermAny: ['rolPago', 'accesoFlujoCaja']` — no rompe a nadie que ya
tuviera acceso vía `rolPago`. El scoping de sociedades sigue siendo `sociedadesPago`
(mismo campo que ya usa Gestión de Pagos; se llena desde la sección "Sociedades" del
form de usuario, independiente de qué checkbox de función esté marcado — mismo
mecanismo que ya usan Precios de Compra/Conciliación/Maestro de Ítems). Nota: un
usuario con solo `accesoFlujoCaja` (sin `rolPago` en `['programador','admin']`) ve
Flujo de Caja pero no puede asignar/reconciliar movimientos (`puedeAsignar` en
`viewFlujoCaja` sigue exigiendo `rolPago`) — de facto queda como acceso de solo
consulta, que es el caso de uso que se pidió.

**No committeado en esta sesión** (cambios preexistentes del usuario, ajenos a esta
tarea): `public/index.html`/`public/styles.css` tenían modificaciones sin commitear
(mover el botón "Recargar app" al panel deslizante móvil) — se dejaron intactas y
fuera del commit de esta sesión.

### Sesión 15 — Control de Actividades y Calendario de Cierre Contable (eliminado por completo en la Sesión 17)

**Se borró por completo en la Sesión 17** (código y datos, a pedido del usuario) —
ver esa sección. Los modelos `Proceso`/`Actividad`/`CierreMensual`/`ActividadCierre`/
`AsignacionResponsable`/`AsignacionConsulta`/`Adjunto`/`DiaNoLaborable` (y sus
colecciones en Mongo), `routes/cierreContable.js`, `utils/fechaLima.js`,
`utils/boxClient.js` y el nav item `cierreContable` ya no existen.

Nuevo módulo para controlar las actividades del cierre contable mensual: qué hay
que hacer, quién es responsable, cuándo vence, si requiere adjunto, y si ya se
cumplió. Construido en rama `feature/cierre-contable` (no mergeada a `main` a
propósito hasta que el usuario lo apruebe — este módulo toca un flujo nuevo grande,
no vale la pena arriesgar el auto-deploy sin revisión). Reutiliza a propósito los
patrones de Pedidos Adicionales (permisos, notificaciones `sendPush`+`sendEmail`,
catálogos admin estilo Sociedades) en vez de inventar convenciones nuevas.

**Modelos nuevos** (`models/`): `Proceso` (catálogo simple `{codigo,nombre}`, 7
valores seed vía `scripts/seedProcesos.js`), `Actividad` (plantilla del mes
vigente, con `nivelAsignacion: SOCIEDAD|OPERACION` y `reglaVencimiento:
{tipo: FECHA_FIJA|DIA_HABIL, ...}`), `CierreMensual` (histórico congelado por
`periodo` único), `ActividadCierre` (instancia mensual operativa —
`estado: PENDIENTE|CUMPLIDA|REABIERTA`; "Vencida"/"Cumplida a tiempo"/"Cumplida
tarde" **no se persisten**, se derivan al vuelo en `utils/fechaLima.js:
estadoDerivado()` comparando contra la hora actual, ya que esta app no tiene
scheduler interno), `AsignacionResponsable`/`AsignacionConsulta` (usuario × alcance
`TODAS|SOCIEDAD|OPERACION`, resueltas en vivo contra la BD en cada request —
nunca contra el JWT, para no repetir el bug de `buildPayload()` de la Sesión 14),
`Adjunto` (historial nunca se borra), `DiaNoLaborable` (unifica feriados oficiales
y adicionales en un solo modelo con `origen: FERIADO_OFICIAL|ADICIONAL`, a
diferencia del pedido original que los separaba — simplifica el cálculo de día
hábil a una sola consulta).

**Backend** (`routes/cierreContable.js`, montado en `/api/cierre-contable`,
un solo archivo consolidado igual que `routes/caja.js`): CRUD de
procesos/actividades/días no laborables, `POST /cierres/generar` (congela
actividades activas en instancias con fecha ya resuelta), `PUT
/actividades-cierre/:id/cumplir` (bloquea sin adjunto si es obligatorio, solo el
responsable asignado o ADMIN), `POST .../reabrir` (solo ADMIN, notifica),
`POST .../adjuntos` (multer en memoria, sube directo a Box, nunca toca `data/`),
`POST /dias-no-laborables/sincronizar-feriados` (API pública de Nager.Date, Perú).

**Bug real encontrado probando el módulo end-to-end** (antes de cualquier uso
real): el filtro por Sociedad/Operación en `GET /actividades-cierre` comparaba el
campo crudo de la instancia — una actividad de nivel SOCIEDAD (con
`operacionCodigo` vacío) desaparecía al filtrar por una de sus operaciones, y
viceversa. Se corrigió reutilizando la misma función de cobertura
(`asignacionCubreInstancia`) que ya resolvía este caso para las asignaciones de
responsables/consulta — construyendo un "filtro" sintético con la misma forma.

**`utils/fechaLima.js`** (nuevo, sin dependencia externa — Perú no tiene horario de
verano, un helper con `Intl.DateTimeFormat('en-CA', {timeZone:'America/Lima'})`
basta): `hoyLima()`, `diasHabilesDelMes(periodo)` (calculado una sola vez por
periodo al generar el mes, no por actividad), `calcularDiaHabilN()`,
`estadoDerivado()`.

**`utils/boxClient.js`** (nuevo — primera integración real con la API de Box de
todo el repo; hasta ahora Box solo se usaba como carpeta de red sincronizada por
`.bat`): implementado con `fetch` nativo en vez de `box-node-sdk` (cero
dependencias nuevas, mismo criterio que `scripts/syncTipoCambio.js`). Server
Authentication vía Client Credentials Grant. **Nivel de acceso de la app:
"Aplicación + Empresa" (no "Solo aplicación")** — se probó primero con "Solo
aplicación" y requiere `box_subject_type=user` con el ID exacto de la cuenta de
servicio (Box no lo expone en ningún lado fácil de encontrar sin ya tener un
token — problema del huevo y la gallina); con "Aplicación + Empresa" solo hace
falta `box_subject_type=enterprise` + el Enterprise ID, visible en Box Admin
Console → Cuenta y facturación → "ID de empresa". **`dns.setDefaultResultOrder
('ipv4first')`** agregado tras un `ETIMEDOUT` real probando contra la API de Box
(ruta IPv6 poco confiable). Credenciales guardadas en `Config` (reutiliza
`GET/PUT /api/config` genérico, sin ruta nueva) — keys `boxClientId`,
`boxClientSecret`, `boxEnterpriseId`, `cierreContableRutaBoxBase` (el ID de la
carpeta raíz en Box, `0` = raíz del espacio de la Service Account, no una ruta de
texto). **El link compartido de cada adjunto usa `access:'open'` (no
`'company'`)** a pedido explícito del usuario — muchos usuarios de la app no
tienen licencia de Box, así que el link tiene que abrirse sin sesión de Box.

**Frontend** (`public/app.js`, prefijo `_ccm*`/`ccm*` — `cc*` ya lo usa
Conciliación): nav item `cierreContable` (visible para ADMIN o para quien tenga
alguna asignación — `S.user.cierreContableAcceso` se llena con una llamada extra a
`GET /cierre-contable/mi-acceso` en `showApp()`, igual patrón que
`loadSociedades()`; no viaja en el JWT). Tablero matriz Proceso×Operación con
filtros (periodo/sociedad/operación/proceso se re-consultan al servidor;
responsable/estado se filtran en el cliente sobre el último fetch, sin ida extra
al servidor). Una actividad de nivel Sociedad se repite visualmente en cada
columna de operación de esa sociedad (🏢), resuelto en el cliente con la misma
lógica de cobertura que el backend. Admin → pestaña "📅 Cierre Contable"
(estilo multi-sección como `renderAdminFlujoCaja`): Procesos, Actividades,
Días No Laborables + sync feriados, Generar Nuevo Mes, Responsables, Consultas,
Configuración de Box.

**Probado end-to-end contra la base de datos real** (no una de prueba — se
evaluó el riesgo primero: todo lo que escribe el módulo va a colecciones nuevas,
sin `deleteMany`/`updateMany` sin filtro en ningún lado; lo único que toca una
colección compartida es `Config`, solo agregando keys nuevas) con un usuario
ADMIN temporal (borrado al terminar): generación de mes, cálculo de día hábil
cruzando de mes, cumplir/reabrir/re-cumplir, bloqueo de adjunto obligatorio,
asignación de responsables, filtros del tablero, y subida real de un archivo a
Box con link público — todos los datos de prueba (usuario, actividades, cierres,
archivos en Box) se borraron al terminar. Las credenciales de Box configuradas
quedaron guardadas (son las reales, no de prueba).

### Sesión 16 — Borrado completo de 6 módulos (Cierre de Caja, Incluir Pagos,
Pronóstico de Venta, Maestro de Ítems, Seguimiento de Compras, Venta por Canal)

A pedido explícito del usuario se borraron por completo — código y datos — 6
módulos/colecciones que ya no se usaban. Antes de tocar nada se grepearon todos
los modelos por nombre (no solo por nombre de módulo, lección de la Sesión 9)
para descartar dependencias cruzadas:

- **Cierre de Caja** (`CajaConfig`/`CierreCaja`/`EnvioOficina`/`DepositoBancario`,
  `routes/caja.js`, `scripts/migrarTurnosCaja.js`) — autocontenido, sin
  dependencias externas.
- **Incluir Pagos** / Obligaciones EBC (`ObligacionEBC`, `routes/obligacionesEBC.js`,
  `scripts/syncObligaciones.js` + `sync-obligaciones.bat`) — solo *leía*
  `PagoProgramacion` (nunca escribía), así que Gestión de Pagos no se vio afectada.
- **Maestro de Ítems** (9 modelos `Maestro*`, `routes/maestro-items.js`,
  `scripts/importMaestroTablas.js` + `importPlanContable.js` +
  `importar-maestro-items.bat`) — autocontenido; el modelo `MaestroItem` es
  distinto del modelo `Item` general (confirmado antes de borrar, para no
  repetir el error de nombres compartidos).
- **Pronóstico de Venta** (`VentaForecast`, `routes/pronostico-venta.js`) — se
  encontró que `routes/seguimiento-compras.js` leía `VentaForecast` para la fila
  "Pronóstico de Venta" del cuadro "OC por Grupo de Compra". Como el usuario
  decidió borrar también Seguimiento de Compras en la misma sesión, dejó de ser
  un problema.
- **Seguimiento de Compras** (`SeguimientoCompraMovimiento`/`SeguimientoCompraOC`/
  `GrupoCompraEspecial`, `routes/seguimiento-compras.js`,
  `scripts/importSeguimientoCompras.js` + `sync-seguimiento-compras.bat`).
- **Venta por Canal** (`VentaCanalDiaria`, `scripts/importVentaCanalDiaria.js` +
  `sync-venta-canal.bat`) — quedó huérfana tras borrar Pronóstico de Venta y
  Seguimiento de Compras (únicos 2 consumidores), se borró también a pedido del
  usuario en vez de dejarla sincronizando datos que ya nadie consulta.

**Alcance del borrado de código**: 19 modelos, 5 archivos de rutas (+ sus 5
`app.use(...)` en `server.js`), 8 scripts de import/migración + 5 `.bat`, las 5
funciones `view*` completas y sus helpers de nivel-módulo en `public/app.js`
(`cj*`/`_cj*` de Cierre de Caja, `ebc*`/`_ebc*` de Obligaciones), los 5 nav items,
la entrada `renderAdminCierreCaja` + su tab en Admin (las otras 4 no tenían tab
propio de Admin), y los permisos de usuario `rolCaja`/`accesoOficina`/
`accesoDepositos`/`rolObligaciones`/`companiasEBC`/`rolMaestroItems`/
`sociedadesMaestros`/`puedeVerPronosticoVenta`/`rolSeguimientoCompras` en
`models/User.js`, `routes/users.js`, `routes/auth.js` y el form de usuarios
(incluidos los arrays `CAJA_ROLES`/`OBLIG_ROLES`/`MAESTRO_ROLES`/
`SEGUIMIENTO_COMPRAS_ROLES`, que quedaron huérfanos al quitar los `<select>`
que los usaban). `sync-master.bat` se renumeró de 21 a 18 pasos (se quitaron los
pasos de Venta por Canal, EBC Obligaciones y Seguimiento de Compras).

**Borrado de datos en MongoDB**: pendiente de ejecutar — el clasificador de
auto-mode del entorno de desarrollo bloquea escrituras directas a producción,
así que el `deleteMany`/drop de las colecciones (`cajaconfigs`, `cierrecajas`,
`enviooficinas`, `depositobancarios`, `obligacionebcs`, las 9 `maestro*s`,
`ventaforecasts`, `seguimientocompramovimientos`, `seguimientocompraocs`,
`grupocompraespecials`, `ventacanaldiarias`) se dejó como script para correr en
el servidor (CORPSERV-PRUEBA), mismo patrón que otras limpiezas puntuales de
esta app.

### Sesión 17 — Borrado completo de Cierre Contable

A pedido del usuario se borró por completo — código y datos — el módulo Cierre
Contable (Sesión 15), que pese a la nota original de "no mergeado hasta
aprobación" ya estaba en `main` y desplegado en producción. Se verificó primero
que ningún otro módulo dependiera de sus 8 modelos, de `utils/fechaLima.js` ni
de `utils/boxClient.js` (grep del nombre de cada modelo por todo el repo, no
solo del nombre del módulo) — todos exclusivos, sin cruces.

**Borrado**: los 8 modelos (`Proceso`, `Actividad`, `CierreMensual`,
`ActividadCierre`, `AsignacionResponsable`, `AsignacionConsulta`, `Adjunto`,
`DiaNoLaborable`), `routes/cierreContable.js` (+ su `app.use` en `server.js`),
`utils/fechaLima.js`, `utils/boxClient.js`, `scripts/seedProcesos.js`, el nav
item `cierreContable`, la función `viewCierreContable` completa con todos sus
helpers `ccm*`/`_ccm*` (tablero, modales, las 6 sub-secciones de Admin), la
llamada a `cargarAccesoCierreContable()` en `showApp()`, y el tab + panel
"📅 Cierre Contable" de Admin. `cierreContableAcceso` nunca vivió en el JWT
(se resolvía en vivo contra la BD, a propósito, según la Sesión 15) así que no
había nada que quitar de `User`/`auth.js`/`users.js`.

**Datos**: las 4 credenciales de Box (`boxClientId`, `boxClientSecret`,
`boxEnterpriseId`, `cierreContableRutaBoxBase`) vivían como filas sueltas en la
colección genérica `Config` (no un modelo propio) — quedan ahí sin uso salvo
que se borren a mano. Los documentos de las 8 colecciones del módulo se borran
igual que en la Sesión 16, con un script temporal de un solo uso en el
servidor.

También se detectó, sin relación a este borrado, que existe una base de datos
Mongo separada (`cierre_caja`, en el mismo cluster Atlas "PedidosAdicionales")
con colecciones (`cajas`, `mozos`, `sedes`, `turnos`, `sociedads`,
`conteocajaoficinas`, `conciliacioncontables`) que no coinciden con ningún
modelo de este repo ni de `payment_app` — no la usa nada de este proyecto. Se
le informó al usuario para que decida si la borra directamente desde Atlas.

### Sesión 18 — Planillas (Estimado de Sueldos, módulo nuevo)

Módulo nuevo, informativo (no conecta al ERP de RRHH): arma un estimado de
planilla quincenal por Operación, cargado y editado a mano dentro de la app,
reutilizando el catálogo `Sociedad`/`Operacion` ya existente. Flujo de 4
pasos en orden: RRHH carga trabajadores → Manager de la operación registra
ocurrencias y da OK (bloquea) → GAF distribuye la Bolsa → Manager da el VoBo
final. Mismo patrón de "documento con `estado` + timestamps por etapa" que ya
usa `PagoProgramacion` (Gestión de Pagos), y el mismo patrón visual de tabs
Paso 1..N que usa `viewPagos`.

**Modelos** (`models/`): `PlanillaEsperado` (catálogo simple
`{esperado, puntos}`, administrable en Admin → 🧮 Planillas, usado por el GAF
en el Paso 3). `Planilla` — un documento por `operacion+mes+quincena`
(índice único), con las 4 fechas límite, `estado` (`borrador→
pendienteManager→bloqueada→pendienteVoBo→cerrada`), auditoría por etapa
(`managerOkPor/En`, `gafPor/En`, `voboPor/En`), datos de Bolsa
(`tip`/`rc`/`rcPctOperacion`/`descuentosBolsa`), y `trabajadores[]`
(subdocumentos con los datos base de RRHH, hasta 3 rangos de fecha por cada
uno de los 6 tipos de ocurrencia — feriados/faltas/vacaciones/licencia sin
goce/licencia con goce/descanso médico —, extra/descuento con comentario,
observación, y `esperado`/`puntos` asignados por el GAF).

**Nada se persiste calculado** (días por tipo, días brutos/netos, monto
estimado) — se deriva siempre al vuelo en `utils/planillaCalculo.js`
(funciones puras, sin dependencias), mismo criterio que `estadoDerivado()`
del extinto Cierre Contable, para no desincronizar un valor guardado.
Fórmulas confirmadas con el usuario:
- Días de un rango: inclusive en ambos extremos.
- Días brutos trabajados = fecha de pago − fecha de ingreso, **tope 15**.
- Días netos = días brutos − faltas − licencia sin goce de haber (las demás
  ocurrencias no descuentan).
- Bolsa de la operación = TIP × 100% + RC × %RC_operación − descuentos a la
  Bolsa (la Bolsa es **por operación**, no una bolsa única de toda la
  empresa).
- Parte de la Bolsa de cada trabajador = Bolsa_operación ×
  (puntos_trabajador / Σ puntos de esa operación). El "esperado" de cada
  trabajador (para buscar sus puntos) **se asigna a mano** en el Paso 3, no
  se deriva del cargo.
- Monto estimado = (Básico / 15 × días netos) + Asignación Familiar (no se
  prorratea) + parte de la Bolsa + Extra − Descuento.
- Verificado con un script de prueba local contra valores de ejemplo antes
  de darla por buena (ver historial de esta sesión).

**`Sueldo Referencial` se quitó del todo** (modelo, ruta, frontend) poco
después del lanzamiento — el usuario aclaró que era lo mismo que `Esperado`
(ambos se cargaron con el mismo valor desde la columna `ESPERADO` del Excel
de la carga inicial), así que no hacía falta duplicarlo como campo aparte.

**Backend** (`routes/planillas.js`, montado en `/api/planillas`): acceso vía
`rolPlanilla` (`''|rrhh|gaf|admin`, corporativo — ve todas las operaciones,
igual que el GAF en Gestión de Pagos/Flujo de Caja) + `accesoPlanillas`
(boolean, Manager — solo sus `operations` asignadas, mismo criterio que
`accesoBajas`/`accesoConsumos` en Movimientos). `GET/POST/PUT/DELETE
/esperados` (catálogo, solo ADMIN), `GET /operaciones`, `GET /?operacion=&mes=&quincena=`
(trae la planilla con los derivados ya resueltos), `POST /` (crea — RRHH,
autocompleta trabajadores desde la quincena anterior de esa operación
excluyendo cesados vía el campo nuevo `fechaCese`), `PUT /:id/trabajadores`
+ `/pasar-a-manager` (Paso 1, RRHH), `PUT /:id/ocurrencias` (Paso 2, Manager,
solo si `estado='pendienteManager'`) + `/manager-ok` (bloquea), `PUT
/:id/ocurrencias-admin` (mismo body que `/ocurrencias` pero para RRHH/GAF,
sin restricción de `estado` — para corregir algo después del bloqueo, como
pidió el usuario), `PUT /:id/bolsa` (Paso 3, GAF), `PUT /:id/vobo` (Paso 4,
Manager, cierra la planilla).

**Frontend** (`public/app.js`): nav item `planillas` (`extraPermAny:
['rolPlanilla','accesoPlanillas']`) → `viewPlanillas` (selector
Operación/Mes/Quincena + botón crear si no existe, tabs Paso 1-4 igual que
`viewPagos`, cada paso habilitado/bloqueado según rol y `estado` actual).
Admin → nueva pestaña "🧮 Planillas" (`renderAdminPlanillas`, CRUD del
catálogo esperado→puntos). Permisos nuevos en `User`/`auth.js`/`users.js`/
form de usuarios: `rolPlanilla` (select, mismo patrón que `rolPago`) y
`accesoPlanillas` (checkbox en "Módulos Autorizados", junto a Flujo de Caja).

**Pendiente**: verificación funcional end-to-end (crear una planilla real,
pasar por los 4 pasos) la hace el usuario en producción, como en el resto de
módulos de esta app — no fue posible levantar el servidor con Mongo real
desde este entorno de desarrollo.

**Carga real inicial (2Q setiembre 2026)**: 208 trabajadores en las 6
operaciones (CDLAO, PLANTA, CORPFK, CDL28, AASI, CORPQ), desde
`TRABAJDORES VALIDADOS.xlsx` del usuario, vía script temporal (no
commiteado permanentemente). La columna `ESPERADO` del Excel trae un número
por trabajador (no una categoría del catálogo) — se decidió cargarlo
directo como `trabajador.esperado` desde el Paso 1 en vez de que el GAF lo
elija de `PlanillaEsperado` en el Paso 3 (ese catálogo/flujo se mantiene por
si se necesita para otras operaciones sin este dato precargado). Se
multiplicó x2 el `esperado` de estos 208 registros a pedido del usuario
(otro script temporal). `Sueldo Referencial` se quitó del modelo poco
después — era el mismo valor que `Esperado`.

**Aporte AFP**: campo nuevo en el trabajador, `aporteAFP` (Number, editable
en el Paso 1, con botón "↺" que recalcula 13% de Básico + Asig. Familiar
sobre los valores actuales de esas dos celdas — no se recalcula solo,
hay que darle click después de cambiar Básico/Asig. Familiar). Se resta en
la fórmula del Monto Estimado (`utils/planillaCalculo.js`):
`Estimado = prorrateo + Asig.Familiar + Bolsa + Extra − Descuento − Aporte AFP`.
Los 208 trabajadores ya cargados se rellenaron con 13% vía script temporal.

### Sesión 19 — Gestión de Pagos: comentario por obligación, editable en Paso 1/2, solo lectura en 3-5

Campo nuevo `comentario` (String) en `obligacionSchema` (dentro de
`PagoProgramacion.obligaciones[]`) — **por obligación, no por programación**.
Primer intento de la sesión lo puso a nivel de programación entera (un solo
campo para toda la semana); el usuario corrigió que debía ser por línea/
obligación, así que ese diseño se revirtió por completo (modelo, endpoint
dedicado, función compartida `renderComentarioProgramacion` y sus 5 `<div
id="...-comentario-wrap">` — nada de eso quedó) antes de rehacerlo como se
describe abajo.

**Sin endpoint nuevo**: en vez de un `PUT` dedicado, se reutilizó el mismo
mecanismo que ya usan `PUT /programaciones/:id/guardar` (Paso 1, y también
usado por `ap2Guardar` en Paso 2) y `PUT /programaciones/:id/aprobar`
(Paso 2) — ambos ya recibían `selecciones: [{id, seleccionado}]` y hacían
`prog.obligaciones.id(id).seleccionado = ...`; solo se agregó `comentario`
a esa misma forma (`if (comentario !== undefined) ob.comentario = ...`,
tope 500 caracteres). El frontend ya mantenía `progActual.obligaciones`/
`ap2Prog.obligaciones` como la fuente de verdad en memoria (mutada
directamente por los `<select>`/checkboxes existentes, ej. `pgActGrupo`) —
así que un input de comentario por fila que mutara `ob.comentario` de la
misma forma quedaba incluido gratis la próxima vez que se hiciera clic en
"Guardar"/"Aprobar", sin tocar esos botones.

- **Paso 1** (`renderTabla`): columna nueva "Comentario" con `<input>` por
  fila (`oninput="pgActComentario(idx,this.value)"`, mismo patrón de índice
  que ya usa `pgToggleObl`/`data-idx` sobre `obligacionesFiltradas()`).
- **Paso 2** (`ap2RenderGrupos`): columna nueva en la tabla de obligaciones
  por beneficiario, `ap2ActComentario(id, valor)` busca por `_id` en
  `ap2Prog.obligaciones` (no hay índice de fila estable ahí, a diferencia
  de Paso 1).
- **Paso 3/4/5** (`p3RenderGrupos`, `p4ObRow`, `p5TablaObs`): columna
  "Comentario" de solo texto (sin input), junto a "Observaciones" donde
  existe esa columna — nunca se envía de vuelta al backend desde ahí.

### Sesión 20 — Paso 2: ventana de pagos intercompany (QUIASMO/FACTORIAL K/FRQ1)

Botón "🔗 Intercompany" en la barra superior de Paso 2 (`ap2AbrirIntercompany`,
junto a Contraer/Beneficiarios/Obligaciones) abre un modal con una matriz de
3 sociedades fijas (`QUIASMO`, `FACTORIAL K`, `FRQ1` — hardcodeadas, no es
configurable) × columnas: Total a pagar S/, Pago a cada una de las otras 2,
y Neto (= total − pagos a las otras 2), más fila de totales por columna.

**Detección de "pago entre ellas"**: el beneficiario (`PagarA`) de una
obligación **contiene** el nombre de otra de las 3 (comparación
`.trim().toUpperCase().includes(otra)`, no exacta — el `PagarA` real trae
razón social completa, ej. "FACTORIAL K SAC", no "FACTORIAL K" a secas; con
comparación exacta esos pagos nunca se detectaban, bug real encontrado en
producción y corregido) — no hay un catálogo/flag separado para esto.

**Sin endpoint nuevo** — todo el cálculo es client-side dentro de
`ap2AbrirIntercompany`:
1. `GET /pagos/fecha-pago` para la semana/año actual (misma que usa Paso 1).
2. Por cada una de las 3 sociedades: `GET /pagos/programaciones?compania=X`
   y se busca la que tenga ese `semana`+`año` (no la que esté abierta en el
   Paso 2 en ese momento — son 3 sociedades a la vez, independientes de cuál
   programación individual se esté viendo); si no hay ninguna esa semana,
   la fila queda en 0 con nota "Sin programación esta semana".
3. `GET /pagos/programaciones/:id` para el detalle completo de cada una.
4. Solo se suman obligaciones con `seleccionado:true`, convertidas a soles
   con el T/C que trae el propio modal (input `#ic-tc`, precargado con el
   T/C de Paso 2 pero editable y recalculable ahí mismo — botón
   "🔄 Recalcular" — sin afectar el T/C de la vista de Paso 2).

**Limitación conocida, no resuelta**: `GET /pagos/programaciones?compania=`
devuelve 403 si el usuario no tiene esa sociedad en `sociedadesPago` —  si
un aprobador no tiene acceso a las 3, esa fila se muestra igual como "Sin
programación esta semana" (el `catch` no distingue 403 de "no existe"). En
la práctica no fue un problema porque quien usa este botón normalmente
tiene acceso a las 3 sociedades relacionadas.

### Sesión 21 — Inventarios Diarios (módulo nuevo)

Consulta nueva, de solo lectura: conteo físico vs. saldo de sistema por
operación y almacén/área, desde `EBC SALDO AL DIA.xlsx` (hoja "CONTEO",
columnas `ALMACEN`/`AREA`/`IDINVENTARIO`/`ITEM`/`CONTEO`/`SALDO` — `ALMACEN`
es el código de operación, `AREA` es el almacén/área específico dentro de
esa operación, ej. GBSRQ tiene "ALMACEN CENTRAL", "BAR", "CAVA", etc.).
**Se reemplaza por completo en cada import — no guarda historia**, a pedido
explícito del usuario (`deleteMany({}) + insertMany`, mismo patrón que
`importSeguimientoCompras.js` pero sin filtrar por sociedad/operación ya que
el Excel trae todas las operaciones juntas en un solo archivo).

**Modelo** (`models/InventarioDiario.js`): `{operacion, almacen, item, conteo, saldo}`,
sin índice único (se borra y reinserta todo en cada corrida).

**Backend** (`routes/inventarios.js`, montado en `/api/inventarios`). Acceso:
`accesoInventarios` (boolean) + `operations` — el usuario **solo ve las
operaciones que ya tiene autorizadas** (mismo criterio que Bajas/Consumos en
`routes/movimientos.js`), ADMIN ve todas.
- `GET /operaciones` — operaciones autorizadas que tienen inventario cargado.
- `GET /almacenes?operacion=` — almacenes/áreas distintos de esa operación.
- `GET /resumen?operacion=&almacen=` — filas con `item`/`nombre` (join contra
  `Item` por `operacion+item`)/`conteo`/`saldo`/`diferencia` (`conteo-saldo`,
  calculada al vuelo, no se guarda). `almacen` es opcional — sin ese filtro
  trae todos los almacenes de la operación (columna Almacén visible en la
  tabla); con un almacén específico esa columna se oculta.

**Frontend**: nav item `inventarios` → `viewInventarios` (selector Operación
+ Almacén, "— Todos —" por defecto). Diferencias distintas de 0 se resaltan
en rojo.

**Sync**: `scripts/importInventarioDiario.js` (columnas resueltas por
nombre, no posición, mismo criterio que el resto de imports de esta app) +
`sync-inventario-diario.bat`, paso 19/21 de `sync-master.bat`. Ruta por
defecto del servidor:
`C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC SALDOS\EBC SALDO AL DIA.xlsx`.

**Nombre del ítem — cambio de fuente**: al probar el módulo, muchos ítems
del conteo quedaban sin nombre porque la colección `Item` (sincronizada
desde los ADICIONALES por operación) no tenía todos los códigos. El usuario
indicó que ya sube diariamente `EBC ITEMS.xlsx` (2 hojas) a
`C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC ITEMS\` — se agregó
`scripts/importEbcItems.js` (+ `sync-ebc-items.bat`, paso 20/21) que
reemplaza por completo 2 colecciones nuevas: `ItemMaestro` (hoja
"MAESTRO_ITEMS", catálogo global `item→nombre`, sin operación — **esta es
la fuente que ahora usa `GET /inventarios/resumen`** para el nombre, en vez
de `Item`) e `ItemPorOperacion` (hoja "ITEMS_POR_OPERACION", con operación —
importada pero todavía sin usar en ninguna consulta, guardada por si hace
falta más adelante). No confundir estos modelos nuevos con el `Item`
existente (fuente distinta, ADICIONALES) ni con los modelos `Maestro*`
borrados en la Sesión 16 (otro módulo, otro propósito, ya no existen).

**Inventario Semanal** (segunda consulta del mismo módulo, misma sesión):
histórico de conteo/importe por semana, desde `EBC CONTEOS.xlsx` (hoja
"CONTEO", columnas `SOCIEDAD/OPERACION/ALMACEN/ITEM/AÑO/SEMANA/CONTEO/IMPORTE`
— el propio Excel ya trae varias semanas juntas). Mismo criterio de
"reemplaza todo, sin historia propia en Mongo" que Inventarios Diarios.

Modelo `InventarioSemanal` (`{operacion, almacen, item, anio, semana, conteo,
importe}`), importado por `scripts/importInventarioSemanal.js` +
`sync-inventario-semanal.bat`, paso 21/21 de `sync-master.bat` (default
`...\EBC SALDOS\EBC CONTEOS.xlsx`, misma carpeta que `EBC SALDO AL DIA.xlsx`).

**Backend**: `GET /inventarios/semanal/operaciones`, `GET
/inventarios/semanal/almacenes?operacion=`, `GET
/inventarios/semanal/resumen?operacion=&almacen=&modo=cantidad|importe` (en
el mismo `routes/inventarios.js`, comparte `accesoInventarios`+`operations`).
El resumen agrupa por `ItemMaestro.grupoCompra` (reutilizado, no se creó un
campo de grupo propio) — items sin match en `ItemMaestro` caen en
"SIN GRUPO". Sin `almacen` en el query, suma todos los almacenes de la
operación. Devuelve `{semanas:[{clave,anio,semana}], grupos:[{grupoCompra,
porSemana,items:[{item,nombre,porSemana}]}], totalPorSemana}` — todo ya
sumado en el backend, el frontend solo pinta.

**Frontend**: nav item nuevo `inventario-semanal` (mismo permiso
`accesoInventarios` que Inventarios Diarios — se consideró la misma familia
de módulo, no se creó un permiso separado) → `viewInventarioSemanal`:
selector Operación/Almacén/Cantidades-o-Importes, tabla con **filas =
Grupo Compra** (clic para expandir/colapsar a sus Ítems, patrón
`gruposAbiertos` con `Set`, sin pedir nada al servidor de nuevo) y
**columnas = semana** (`S{semana}/{año corto}`), fila TOTAL al final.

### Sesión 22 — Indicadores GAF (eliminado por completo en la Sesión 27)

Módulo de KPIs del back office (Compras, Tesorería, Contabilidad, TI, Proyectos,
Costos/Inventarios) con catálogo y metas versionadas, registro inmutable con auditoría,
evidencia en Box, dashboard con semáforos, avisos y exportación a Excel. Se publicó el
26/09/2026 y **se borró por completo en la Sesión 27** (código y datos, a pedido del
usuario) — ver esa sección. Junto con él se revirtieron las piezas que había introducido
para toda la app: desactivar usuarios (`User.activo`), el filtro de secretos en
`GET /api/config` y la infraestructura de pruebas (`npm test`, `tests/`).

### Sesión 23 — Costo de Producción de planta (módulo nuevo, rama `feature/costo-produccion`)

Dashboard de costo receta vs. costo real de producción por ítem y mes, áreas de planta
PANADERIA / PREP / REPOSTERIA, **operación PLANTA** (el archivo es de esa operación). Distinto de **Costeo de Recetas** (`RecetaCosteo`, desde
EBC RECETAS.xlsx): este lee el Excel mensual que arma Planta.

**Fuente**: `C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC INDICADORES PLANTA\EBC COSTO DE PRODUCCION.xlsx`,
hoja "Datos": fila de cabecera con `COD`/`AREA`/`DescripcionLocal`/`UND` y, encima, "COSTO RECETA"
+ un mes por bloque de 3 columnas (CANTIDAD / COSTO S/ / DESVIACIÓN). Los meses se detectan **por
nombre** (ENERO … DICIEMBRE, SETIEMBRE o SEPTIEMBRE) en `utils/costoProduccionExcel.js`: al agregar
meses no se toca código. Costo receta viene como texto "S/ 0.96" (se parsea); errores de Excel
(#N/A, #DIV/0!) → null. Solo se guardan ítem×mes con cantidad > 0 y costo real > 0 (en el Excel un
mes sin producción figura como 100 % de desviación). Ítems sin costo receta se guardan con
`costoReceta: null` y quedan fuera de totales y semáforo.

**Modelo** `CostoProduccion` `{operacion, anio, mes, area, item, nombre, unidad, costoReceta, cantidad, costoReal,
cargadoEn}`. El Excel no dice el año: `importCostoProduccion.js [ruta] [anio] [operacion]`, default año actual
(Lima) y operación PLANTA; reemplaza solo esa operación + año (`deleteMany({operacion, anio})`). Si
más adelante llega el Excel de otra planta (ej. GBPLANTA), basta otra línea en el bat con su ruta y
su código de operación.

**Permisos**: `User.accesoCostoProduccion` + la operación en `User.operations` (mismo criterio que
Inventarios: sin PLANTA asignada no ve nada) + `User.areasCostoProduccion` ([] = todas). En el JWT solo
viaja `accesoCostoProduccion` (para el nav); `routes/costoProduccion.js` resuelve acceso, operaciones y áreas **en
vivo contra la base** en cada request (un cambio rige sin re-login). ADMIN ve todo. Form de usuario:
checkbox "🏭 Costo de Producción (planta)" + checkboxes de área (catálogo desde
`GET /costo-produccion/areas`, solo ADMIN).

**Rutas** (`/api/costo-produccion`): `GET /datos?operacion=&anio=` → `{operaciones, operacion, anios, anio, meses, areas, items:[{item,
nombre, area, unidad, costoReceta, meses:{[mes]:{cantidad,costoReal}}}], cargadoEn}` ya filtrado por
operaciones y áreas (operación no autorizada → 403); `GET /areas`.

**Frontend**: `public/costoProduccion.js` (prefijo `cp*`, cargado tras `app.js`, con su propio `cpFmtFecha`),
nav `costo-produccion`. Todo se calcula en el navegador (~200 ítems × ≤12 meses): desviación
ponderada = (Σ cant×receta − Σ cant×real) / Σ cant×receta; semáforo del Excel (verde ≥ 10 %,
amarillo 0–9.99 %, rojo < 0). KPIs, tendencia por área (+ planta total), semáforo apilado por mes
(clic en un mes filtra), top 8 sobrecostos / ahorros en S/, tabla ordenable con franja por mes.

**Pruebas**: tenía `tests/costoProduccion.test.js` y carga en `tests/servidor-demo.js`; se
borraron en la Sesión 27 junto con toda la infraestructura de pruebas (a pedido del usuario).

**Pendiente en la fuente**: en el Excel actual la columna CANTIDAD de AGOSTO trae el **valor en S/**
(fórmula contra la columna F de AGOSTO.xlsx en vez de la de unidades) → agosto sale inflado en costo
y en impacto S/ (la desviación % por ítem no se afecta). Se corrige en el Excel de Planta.

**Puesta en producción**: mergear a `main`; en CORPSERV-PRUEBA `git pull origin main` (paso 23 del
`sync-master.bat`, hoy 21/22 tras la Sesión 27); dar el permiso en Admin → Usuarios.

### Sesión 24 — sync-programacion-manual: correr Programación por sociedad cualquier día

`sync-programacion.bat` (paso 20 de `sync-master.bat`) solo genera `PagoProgramacion`
los martes. El usuario pidió lo mismo pero ejecutable a mano, cualquier día, desde CMD,
**sin** agregarlo a `sync-master.bat`.

En vez de duplicar los ~190 líneas de parseo/lógica, se extrajo todo a
`utils/programacionSync.js` (mismo patrón que `utils/flujoCajaSync.js`: capa
compartida entre el sync diario y la carga manual) — exporta `syncProgramacion(creadoPor)`
y `ARCHIVO_POR_COMPANIA`. Ambos scripts quedan como wrappers finos:
- `scripts/syncProgramacion.js` — conserva el filtro de martes, llama
  `syncProgramacion('AUTOMATICO (sync-programacion)')`.
- `scripts/syncProgramacionManual.js` (nuevo) — sin filtro de día, llama
  `syncProgramacion('MANUAL (sync-programacion-manual)')`. El `creadoPor` distinto
  permite diferenciar en Mongo qué programaciones se crearon por cuál vía.

`sync-programacion-manual.bat` (nuevo, en la raíz) — **no está referenciado en
`sync-master.bat`**, se corre a mano: `cd C:\pedidos-app && sync-programacion-manual.bat`.
Mantiene la única protección real contra duplicados: por sociedad, si ya existe
`PagoProgramacion` para la semana actual, no genera nada (esto no se tocó).

### Sesión 25 — Borrado completo de Venta & TIP

A pedido del usuario se borró por completo — código y datos — el módulo
**Venta & TIP por Operación** (Sesión 3: evolución semanal/mensual de venta y
% TIP, tabs Evolución/Por Sede). Se verificó primero que el modelo `VentasTip`
solo lo usara `routes/ventas.js`, sin cruces con otros módulos.

**Borrado**: `models/VentasTip.js`, `routes/ventas.js` (+ su `app.use` en
`server.js`), `scripts/importVentasTip.js` + `sync-ventas.bat` (era el paso
4/23 de `sync-master.bat`, ahora renumerado a 22 pasos), el nav item "Venta &
TIP", la función `viewVentasTip` completa, y el permiso `puedeVerVentas` en
`models/User.js`/`routes/users.js`/`routes/auth.js`/el checkbox del form de
usuarios. `EBC VENTAS TIP RESUMEN.xlsx` (carpeta `EBC VENTAS` en Box) ya no
se lee desde ningún lado del código.

**Datos**: la colección `VentasTip` en MongoDB se borra con un script
temporal de un solo uso en el servidor, mismo patrón que los borrados
anteriores (Sesiones 16, 17).

### Sesión 26 — Ventas (módulo nuevo, reemplaza a Venta & TIP de la Sesión 25)

Dashboard de ventas por operación, diseñado a partir de un reporte Excel real
que el usuario ya usa a diario (`CDLAO - Reporte de Ventas.xlsm`, hoja
"REPORTE") — se tomó como referencia de **qué** consultas mostrar, no de qué
canales usar (ese Excel desglosa delivery en RAPPI/PEDIDOS YA/OTROS
DELIVERIES; la base real ya los trae agrupados en "DELIVERY" — se usan los
canales tal como vienen en `EBC VENTAS.xlsx`).

**Fuente de datos** — `EBC VENTAS.xlsx` (ruta servidor `...\EBC VENTAS\`),
**se reemplaza todo en cada import, sin historia propia en Mongo** (el Excel
ya trae el histórico completo desde 2020, mismo patrón que
`InventarioSemanal`):
- Hoja **VENTA**: `OPERACION, CANAL, FECHA, TIPODOCUMENTO (VENTA|CORTESIA),
  TURNO (AL|CE|DE|LO), PAX, TICKETS, VENTA, PERMANENCIA`. La columna
  `PERMANENCIA` la agregó el usuario durante esta sesión — suma de
  permanencia en fracción de día por fila; se divide entre PAX o TICKETS
  para el promedio (vacía en ~30% de filas donde no aplica — delivery/llevar).
- Hoja **TIP**: `OPERACION, FECHA, TIP_EFE_SOL, TIP_TC_SOL, TIP_EFE_DOL` —
  sin desglose por canal.

**Reglas de negocio confirmadas con el usuario:**
- **PAX vs. TICKETS**: `EN EL LOCAL` y `HABERES` usan PAX como divisor
  (ticket promedio, permanencia promedio); todos los demás canales
  (incluido OTROS) usan TICKETS.
- **OTROS y CORTESIAS**: dos filas especiales al final de cada desglose por
  canal. `OTROS` es un canal real de la base. `CORTESIAS` no es un canal —
  es la suma de todas las filas con `TIPODOCUMENTO=CORTESIA` de cualquier
  canal; los demás canales (incluido OTROS) solo suman `TIPODOCUMENTO=VENTA`.
  El TOTAL no incluye ni OTROS ni CORTESIAS.
- **Autorización por Operación** — `accesoVentas` (boolean) + `operations`,
  mismo patrón que `accesoInventarios`.

**Comparativos de período** (`utils/ventasRangos.js`, funciones puras sin
dependencias): Semana/Mes/Año son siempre **"a la fecha"** (WTD/MTD/YTD), no
el período completo. Para Día y Semana, "año anterior" usa como referencia
`fecha − 364 días` (52 semanas exactas, para caer en el mismo día de la
semana) — igual que el Excel de referencia (confirmado celda por celda: AD6/
AE6/AF6/AG6/AH6/AI6 del reporte real calzan exacto con `rangoDia`/
`rangoSemana`). Para Mes y Año, "año anterior" usa el mismo mes/día
calendario del año pasado (sin ajustar por día de semana) — **esto se
confirmó explícitamente con el usuario**, ya que el Excel de referencia no
dejaba claro cuál de los dos criterios usar en esos dos casos. La semana
empieza en lunes.

**Modelos** (`models/`): `VentaDiaria` (`{operacion, canal, fecha,
tipoDocumento, turno, pax, tickets, venta, permanencia}`) y `TipDiario`
(`{operacion, fecha, tipEfeSol, tipTcSol, tipEfeDol}`). Sin índice único —
reemplazo completo en cada import.

**Backend** (`routes/ventas.js`, mismo mount `/api/ventas` del módulo
borrado). Todos los cálculos (sumas, ratios, % variación) se hacen en Node
sobre `.find().lean()` + `reduce`, sin pipelines de agregación Mongo — mismo
estilo que `routes/inventarios.js`.
- `GET /operaciones`
- `GET /dia?operacion=&fecha=` — Resumen del Día: por canal, Venta/Cantidad
  (PAX o Tickets)/Ticket Promedio/Permanencia × Día/Semana/Mes/Año, cada uno
  con % variación vs. anterior y vs. año anterior; más TIP/Tasa TIP (sin
  canal) y Venta por Turno del día (S/ y %, mapeo `AL=ALMUERZO, CE=CENA,
  DE=DESAYUNO, LO=LONCHE`). Trae de Mongo un solo rango amplio (400 días
  atrás) y recorta todos los sub-rangos en memoria, en vez de 11 queries.
- `GET /semanas?operacion=&semanas=` (default 12) — serie semanal por canal.
- `GET /semanal-comparativo?operacion=&fecha=` — semana que contiene la
  fecha vs. misma semana (mismo mes/día calendario) del año anterior.
- `GET /mensual?operacion=` — histórico mensual por canal y año completo
  (el frontend filtra qué canal mostrar, sin pedir de nuevo al servidor).

**Frontend**: nav item `ventas` (recuperado) → `viewVentas` — selector
Operación/Fecha/N° Semanas, página con tarjetas apiladas en el mismo orden
que el Excel de referencia: Resumen del Día (4 sub-tablas: Venta/Cantidad/
Ticket Promedio/Permanencia, cada una con las 4 columnas de período ×
valor+2 variaciones), TIP + Tasa TIP, Venta por Turno, Últimas Semanas,
Semanal Comparativo Año Anterior, Mensual (con selector de Canal).

**Sync**: `scripts/importVentas.js` + `sync-ventas.bat`, paso 23/23 de
`sync-master.bat` (nuevo, antes eran 22 pasos; hoy 22/22 tras la Sesión 27). Columnas resueltas por
nombre, no posición, mismo criterio que el resto de imports de esta app.

### Sesión 27 — Borrado completo de Indicadores GAF (Sesión 22)

A pedido del usuario se borró todo el módulo — código y datos — y además se revirtieron
las 3 piezas que había agregado para toda la app (decisión explícita del usuario):
- **Desactivar usuarios**: fuera `User.activo`, `utils/usuariosInactivos.js` y el chequeo en
  `middleware/auth.js`/login. `DELETE /api/users/:id` vuelve a **borrar físicamente** y
  Admin → Usuarios vuelve al botón ✕ "¿Eliminar usuario?".
- **Filtro de secretos en `GET /api/config`**: revertido — vuelve a devolver toda la
  colección `Config` (incluidos `smtpPass` y `boxClientSecret`) a cualquier usuario
  autenticado, como antes de la Sesión 22. Riesgo conocido y aceptado por el usuario.
- **Pruebas**: se eliminó `tests/` completo (incluidas `tests/costoProduccion.test.js` y la
  demo de Costo de Producción), el script `npm test` y las devDependencies `supertest` /
  `mongodb-memory-server-core`. `server.js` vuelve a conectar y escuchar al cargarse.

**Código borrado**: 6 modelos `Kpi*`, `routes/kpis.js` + `routes/kpiRegistros.js` (y su
`app.use`), `utils/kpi*.js` (acceso, periodo, semáforo, metas, seed, tablero,
notificaciones, excel), `utils/boxClient.js` (era exclusivo del módulo; ninguna otra
ruta lo usaba), `public/kpis.js` (+ `<script>` en `index.html` y entrada en `sw.js`),
`scripts/seedKpis.js`, `scripts/kpiNotificaciones.js`, `sync-kpi-notificaciones.bat`
(fuera de `sync-master.bat`, que pasa de 23 a 22 pasos), el nav item `indicadores`, la
sección "🎯 Indicadores GAF" del form de usuarios y los campos `kpiRol`/`kpiAreas`.
`utils/emailTemplate.js` volvió a su versión original (sin `sistema`/`icono` ni tipos kpi*).

**Dependencia cruzada encontrada antes de borrar** (lección de la Sesión 9: grepear por
nombre de función, no solo de módulo): `public/costoProduccion.js` usaba `kpiFmtFecha` de
`public/kpis.js`; ahora tiene su propio `cpFmtFecha` (mismo formato dd/mm/aaaa, hora Lima).

**Datos borrados en MongoDB (producción)**: colecciones `kpiareas`, `kpidefinicions`,
`kpimetaversions`, `kpiregistros` (0 docs), `kpiauditorias` (0), `kpinotificacions`, y
`$unset` de `activo`/`kpiRol`/`kpiAreas` en `users`. No había evidencia subida a Box.

**Atlas lleno durante el borrado (05/10/2026)**: al limpiar los datos apareció que el
clúster M0 estaba en **512 MB de 512 MB y Atlas bloqueaba TODAS las escrituras** de la app
(ajeno a este módulo). Causa principal: colecciones de módulos ya borrados (Sesiones 7, 9,
10, 15, 16, 17) que se habían vaciado con `deleteMany` pero **nunca se dropearon**, y un
`deleteMany` no devuelve el espacio en disco. Con autorización del usuario se dropearon las
36 colecciones con 0 documentos y sin modelo en el código (~101 MB; ej.
`seguimientocompramovimientos` 74 MB, `ventacanaldiarias` 10.7 MB): la base bajó de ~454 a
~353 MB en disco y Atlas desbloqueó las escrituras a los ~2 minutos. **Lección: al borrar un
módulo, dropear sus colecciones (`db.collection(x).drop()`), no solo vaciarlas.** No se
tocaron `itemsmaestros` (10,131 docs), `itemsrefs` ni `itemssolicituds`: tienen datos y no
tienen modelo en este repo (posiblemente de otra app); revisar con el usuario.

### Sesión 28 — Cierre de Caja (nuevo, reemplaza al módulo de la Sesión 5 borrado en la 16)

> **Todo lo descrito en esta sección fue borrado por completo en una sesión posterior**
> (commits `1617e67`/`de30a45`, 28/10/2026, junto con la introducción del módulo
> Presupuesto) — código, rutas y campos de usuario. Esa sesión no documentó el borrado
> aquí. El módulo se reconstruyó desde cero con reglas de negocio distintas — ver
> **Sesión 32**.

Flujo nuevo, con reglas de negocio distintas al módulo viejo (moneda dual PEN/USD
explícita, cambio de moneda por vueltos, 4 roles separados, venta por canal y TIP
facturado como reporte). No se reutilizó nada del código viejo.

**Cadena de custodia**: `Caja → Oficina → Banco` (si la operación tiene oficina) o
`Caja → Banco` (directo) — lo decide `CajaEfectivoConfig.tieneOficina`, no el usuario.
Caja opera por **turno** (conteo físico de denominación al abrir y al cerrar, nunca 2
turnos simultáneos abiertos en la misma operación); Oficina opera en **ciclo diario**
(sin turnos), con su propio conteo de cierre. Los envíos (`EnvioEfectivo`) requieren
confirmación de quien recibe: Oficina confirma lo recibido de Caja, y **Back Office**
confirma el depósito final al banco en todos los casos (asunción: no existe un perfil
"Banco" separado).

**Modelos** (`models/`): `CajaEfectivoConfig` (`{operacion, tieneOficina, turnos}`,
admin), `TurnoCaja` (ciclo de Caja, único por `operacion+fecha+turno`),
`MovimientoEfectivoCaja` (ingresos: VENTA/TIP_COMERCIAL/TIP_TIENDA de una sola moneda,
o CAMBIO_MONEDA con `monedaIngreso/montoIngreso` + `monedaEgreso/montoEgreso` en un solo
registro — valida que ambas monedas sean distintas), `EnvioEfectivo` (transferencias de
custodia, `estado: ENVIADO|CONFIRMADO`; quien envía cierra su propia custodia con
`montoEnviado`, la confirmación solo afecta el lado de quien recibe), `CierreOficinaDiario`
(único por `operacion+fecha`).

**Backend** (`routes/cajaEfectivo.js`, montado en `/api/caja-efectivo`): `GET/PUT
/config(/:operacion)` (admin), `GET /operaciones`, `GET /config/propio`, `GET/POST
/turnos`, `POST /turnos/:id/movimientos`, `DELETE /movimientos/:id`, `PUT
/turnos/:id/cerrar`, `POST /envios`, `GET /envios/pendientes`, `PUT
/envios/:id/confirmar`, `GET /oficina/dia`, `PUT /oficina/dia/cerrar`, `GET
/control/turno/:id`, `GET /control/oficina`, `GET /backoffice/resumen`. Acceso por
`rolCajaEfectivo` (`CAJA`/`OFICINA`/`CONTROL`/`BACKOFFICE`, un solo rol por usuario,
mismo patrón que `rolBCT`) scoped por el `operations` ya existente — sin array propio.

**Frontend** (`public/app.js`): nav `caja-efectivo` → `viewCajaEfectivo` despacha por
rol a `viewCajaEfectivoCaja`/`Oficina`/`Control`/`Backoffice` (ADMIN sin rol propio ve
Control, de solo lectura). Helpers de conteo por denominación `cje*` (PEN:
200/100/50/20/10/5/2/1/0.5/0.2/0.1, USD: 100/50/20/10/5/1 — ajustable si el usuario pide
otra lista, no hay nada que migrar). Admin → tab "🧾 Cierre de Caja" →
`renderAdminCajaEfectivo` (checkbox tieneOficina + turnos por operación, mismo patrón
que `renderAdminConciliacion`).

**No probado en vivo**: este entorno de desarrollo no tiene salida de red hacia el
Atlas de producción (ni con el sandbox de red desactivado) — se verificó solo con
`node -c` en todos los archivos y una revisión manual de la lógica. Probar el flujo
completo (abrir turno → movimientos → cerrar → enviar → confirmar → Back Office) en el
servidor real antes de dar el módulo por validado.

**Refinamientos posteriores (misma sesión, probando en el servidor):**
- Se quitó "Venta por canal" del modal de Cerrar Turno (campo `TurnoCaja.ventaPorCanal`
  eliminado del modelo, de `PUT /turnos/:id/cerrar` y del resumen de Back Office). Queda
  solo TIP Facturado por día.
- Back Office: nuevo cuadre de efectivo por día **y por moneda** (tablas separadas PEN/USD):
  apertura + ingresos − enviado = saldo calculado, comparado contra el conteo de cierre
  (diferencia en rojo si no cuadra, `null`/"—" si algún turno del día sigue abierto).
- `rolCajaEfectivo` (un solo rol por usuario) → **`rolesCajaEfectivo`** (array): un usuario
  puede tener varios roles a la vez (ej. Oficina + Control). `models/User.js` ahora guarda
  `[String]` con enum `CAJA/OFICINA/CONTROL/BACKOFFICE`; `routes/cajaEfectivo.js` usa
  `tieneRol(user, ...roles)` (si cumple AL MENOS UNO) en vez de comparar un solo valor.
  Frontend: checkboxes en el form de usuario (antes `<select>`), y `viewCajaEfectivo`
  muestra la vista directa si el usuario tiene un solo rol, o un selector de pestañas
  (`viewCajaEfectivoMultiRol`) si tiene varios — ADMIN sigue viendo las 4 pestañas.
- `scripts/limpiarCajaEfectivoPrueba.js`: borra `turnocajas`/`movimientoefectivocajas`/
  `envioefectivos`/`cierreoficinadiarios` (no toca `cajaefectivoconfigs`), para correr en
  el servidor después de las pruebas manuales.

### Sesión 29 — Cumplimiento de Actividades (módulo nuevo; evidencia/Box retirados en la Sesión 30)

Seguimiento semanal de actividades por área: cada área tiene un único responsable: el
ADMIN define qué actividades hay que hacer cada semana (y si requieren evidencia), el
responsable las cierra subiendo evidencia si corresponde, y el ADMIN revisa y marca
Cumplida/No cumplida. Al abrir una nueva semana se clonan las actividades de la semana
anterior (reabiertas, sin evidencia), recalculando `fecha` a partir del mismo
`diaSemana` sobre la semana nueva.

**Modelos** (`models/`), con prefijo `Cumplimiento*` a propósito (evita el problema de
nombre genérico documentado en la Sesión 9 — "Area" podría chocar con otro módulo
futuro): `CumplimientoArea` (`{nombre, responsableUserId, activo}`) y
`CumplimientoActividad` — un documento por semana, no hay plantilla separada: "abrir
semana" literalmente clona estos documentos (`{areaId, semana 'YYYYWW' ISO, nombre,
descripcion, diaSemana 1-7, fecha, requiereEvidencia, estado ABIERTA|CERRADA,
cumplimiento ''|CUMPLIDA|NO_CUMPLIDA, evidencias:[{boxFileId,nombre,subidoEn}],
comentarioCierre, cerradoPor/cerradoEn, comentarioAdmin, revisadoPor/revisadoEn}`).
`User.accesoCumplimiento` (boolean) es solo gate de nav para no-admin — la autorización
real por área sale de `CumplimientoArea.responsableUserId`, no de este flag. **Se
agregó al whitelist de campos de `routes/users.js` (POST y PUT) y a `buildPayload()` en
`routes/auth.js`** — sin esto el checkbox del form de usuarios no se habría guardado ni
viajado en el JWT/`S.user` del frontend (se detectó y corrigió durante esta sesión).

**Evidencia → Box** (no local disk: DigitalOcean redespliega seguido — cada push del
sync diario — y su disco es efímero). `utils/boxService.js` usa `box-node-sdk` con
**Server Authentication (Client Credentials Grant / Service Account)** — más simple que
JWT (sin par de llaves ni passphrase) y es lo que Box recomienda ahora por defecto en el
Developer Console. Credenciales en 3 variables de entorno nuevas `BOX_CLIENT_ID/
CLIENT_SECRET/ENTERPRISE_ID` (documentadas sin valores en `.env.example`), **pendientes
de crear por el usuario** en Box Developer Console (Create New App → Servidor →
Concesión de credenciales de cliente → Configuration: App Access Level = "App +
Enterprise Access" + scopes Read/Write all files and folders → Authorization: Authorize
o Submit → compartir la carpeta raíz con el email del Service Account que aparece en
General Settings). La carpeta raíz (no secreta) se guarda en `Config`
(`cumplimientoBoxFolderId`), editable desde Admin → Cumplimiento. Subida con
`multer.memoryStorage()` (igual que `routes/pagos.js`): el archivo nunca toca disco
local, va del buffer directo a Box, en una subcarpeta `Area/Semana/` creada/reusada por
`ensureSubfolder()`.

**`box-node-sdk` v10 cambió por completo su API respecto a versiones anteriores** (ya
no es la clase `BoxSDK`/`getAppAuthClient`/`client.files.uploadFile(folderId, name,
buffer)` de la documentación "clásica" de Box — ahora reexporta el SDK generado nuevo:
`BoxClient`, `BoxCcgAuth`, `CcgConfig`, con managers tipo `client.folders.getFolderItems/
createFolder`, `client.uploads.uploadFile({attributes:{name,parent:{id}}, file:
Readable.from(buffer)})`, `client.downloads.downloadFile(fileId)` → devuelve un
`Readable` de Node directamente (o `undefined` si Box todavía está generando la
descarga). **`utils/boxService.js` se reescribió para esta API nueva** tras detectar
—tarde, tras escribir la primera versión contra la API vieja— que v10.17.0 (la que
instala `npm install box-node-sdk` hoy) no tiene esas clases/métodos; se verificó
leyendo directamente el código fuente instalado en `node_modules/box-node-sdk/lib/`, no
solo la documentación pública. **Como las credenciales de Box todavía no existen, la
subida real de evidencia no se pudo probar contra la API real de Box** — sí se validó
que el módulo carga, que `isConfigured()` detecta correctamente la ausencia de
variables, y que el endpoint rechaza el cierre de una actividad `requiereEvidencia:true`
sin archivo adjunto.

**Backend** (`routes/cumplimiento.js`, montado en `/api/cumplimiento`): `GET/POST/PUT/
DELETE /areas(/:id)` (DELETE hace soft-delete si tiene actividades, borrado real si
no), `GET/PUT /config` (carpeta Box), `GET/POST/PUT/DELETE /actividades(/:id)`, `POST
/actividades/:id/cerrar` (multipart, responsable o ADMIN), `PUT
/actividades/:id/revisar` (ADMIN), `GET /actividades/:id/evidencias/:boxFileId` (proxy
de descarga, Box no es público), `POST /semanas/:semana/abrir-siguiente` (ADMIN,
idempotente — rechaza si la semana destino ya tiene actividades). Semana ISO
(`getISOWeek`/`mondayOfISOWeek`) duplicado localmente en el archivo, mismo patrón que
`parseCSV`/`getISOWeek` en otros módulos del repo (documentado como intencional).

**Frontend** (`public/app.js`): nav `cumplimiento` (`extraPerm: accesoCumplimiento`) →
`viewCumplimiento` (selector de semana ◀▶, tabla por área; ADMIN ve todas con botones
+Nueva actividad/Editar/Eliminar/Revisar/Abrir nueva semana, responsable ve solo sus
áreas con botón Cerrar que sube evidencia vía `FormData`). Descarga de evidencia vía
`fetch` + blob (el link no puede ser un `href` directo porque la ruta exige
`Authorization`). Admin → tab "✅ Cumplimiento" → `renderAdminCumplimiento` (CRUD de
áreas + input de carpeta Box, mismo patrón que `renderAdminSociedades`). Checkbox
`accesoCumplimiento` en el form de usuarios, sección "Módulos Autorizados" (junto a
Flujo de Caja).

**Probado en vivo** (a diferencia de la Sesión 28, esta vez sí hubo salida de red hacia
el Atlas de producción): flujo completo validado por HTTP contra el server local
apuntando al Atlas real — usuario responsable de prueba, área, 2 actividades (con y sin
evidencia requerida), cierre, rechazo de cierre duplicado y de cierre sin evidencia
requerida, rechazo de acceso de un usuario ajeno al área, revisión ADMIN, apertura de
semana siguiente (fecha recalculada +7 días exactos, estado reabierto, evidencias
vacías), rechazo de reabrir una semana ya abierta — 17/17 verificaciones OK, todos los
datos de prueba (marcados `ZZ_TEST_*`) borrados al final. UI verificada visualmente
(nav, vista por semana, modal "Nueva área" con el selector real de responsables) con
una sesión de ADMIN sintética (JWT firmado localmente con el `JWT_SECRET` de
`.env`, sin usar ninguna contraseña real).

**Pendiente para el usuario**: ~~crear la Box App...~~ — **obsoleto, ver Sesión 30**: se
descartó la evidencia/Box por completo. Sigue pendiente crear desde Admin →
Cumplimiento las áreas reales con su responsable.

### Sesión 30 — Cumplimiento de Actividades: se retira la evidencia (Box)

A pedido del usuario, tras la fricción real de configurar la Box App (Client
Credentials Grant autorizado, pero no se logró ubicar fácilmente el email del Service
Account para compartirle la carpeta — ni buscando por nombre de la app en el diálogo de
compartir, ni en Usuarios y grupos del Admin Console), **se quitó la opción de subir
evidencia al cerrar una actividad**. Cerrar una actividad ahora es solo: comentario
opcional, sin archivo adjunto.

**Removido por completo**: `requiereEvidencia` y `evidencias` de
`CumplimientoActividad` (modelo y todos los endpoints), `utils/boxService.js`
(archivo borrado), la dependencia `box-node-sdk` (`npm uninstall`), las 3 variables
`BOX_CLIENT_ID/CLIENT_SECRET/ENTERPRISE_ID` de `.env.example`, el endpoint `GET/PUT
/cumplimiento/config` (carpeta raíz de Box) y su UI en Admin → Cumplimiento, el
endpoint de descarga `GET /actividades/:id/evidencias/:boxFileId`, el input de archivo
y la validación "requiere evidencia" en el modal de cerrar (ahora `POST
.../cerrar` es JSON normal `{comentario}`, ya no `multipart/form-data` — se quitó
`multer` de `routes/cumplimiento.js`), el checkbox "Requiere evidencia" al crear/editar
actividad, la columna "Evidencia" de la tabla y el ícono 📎.

**Las variables `BOX_*` que el usuario alcanzó a configurar en DigitalOcean durante el
intento se pueden borrar** (ya no las lee ningún código del repo) — no es urgente, solo
quedan sin uso.

**Nota para si se retoma evidencia más adelante**: la fricción real no fue el código
(la integración con `box-node-sdk` v10 vía Client Credentials Grant llegó a probarse
hasta el punto de tener credenciales autorizadas) sino **ubicar el email del Service
Account en la UI de Box** para compartirle una carpeta — Box no lo expone de forma
obvia en el Developer Console ni en "Compartir por nombre de app"; la vía documentada
(Admin Console → Usuarios y grupos, buscar por nombre de la app) tampoco lo encontró en
este caso. La alternativa más confiable sería autenticarse con las credenciales CCG ya
válidas y llamar a `GET /2.0/users/me` (vía `client.users.getUserMe()` en el SDK) para
que el propio Service Account diga su correo — no se llegó a intentar porque el usuario
prefirió cancelar la función en vez de seguir insistiendo.

### Sesión 31 — Paso 1 (Programación): fix hover verde→blanco en filas seleccionadas

Bug visual: la regla global `tr:hover td { background: #fafbff; }` (styles.css)
pintaba cada `<td>` al pasar el cursor, tapando el `background` puesto en el `<tr>`
— una obligación programada (fila verde `#bbf7d0`) se veía blanca al pasar el
cursor por encima, como si se hubiera desprogramado.

Fix **scoped solo a Paso 1** (`#pg-tabla-wrap`), no es un cambio global de hover:
clase `pg-row-sel` en el `<tr>` cuando `checked && !esParcial` (filas parciales
siguen en amarillo `#fef9c3` sin esta clase, vía `data-esparcial="1"`), más la
regla `#pg-tabla-wrap tr.pg-row-sel:hover td { background: #86efac; }` (verde más
oscuro que el `#bbf7d0` base, en vez de blanco). `pgToggleObl`/`pgToggleAll`
(togglean el fondo sin re-renderizar toda la tabla, para no perder el scroll)
también actualizan la clase con `classList.toggle`, no solo el `style.background`
inline — si no, el hover se hubiera desincronizado después del primer click en un
checkbox sin pasar por `renderTabla()`.

### Sesión 32 — Cierre de Caja (reconstrucción completa, reemplaza a la Sesión 28)

El módulo de la Sesión 28 fue borrado por completo en una sesión intermedia (ver nota
en esa sección). El usuario pidió "olvidar todo lo anterior" y describió el proceso de
negocio real por primera vez: grupo de restaurantes/cafeterías, 1-2 turnos de caja al
día por operación, fondo fijo de referencia, moneda dual PEN/USD independiente, y un
proceso formal de conteo de supervisor + 2 consultas de solo lectura (Contabilidad,
Gerencia). Reconstruido desde cero — nada del código anterior se reutilizó.

**Patrón de archivo satélite**: a diferencia de la v1 (todo en `app.js`), el frontend
va en **`public/cajaEfectivo.js`** (cargado en `index.html` después de `app.js`, usa
sus helpers globales) — mismo patrón que introdujo el módulo Presupuesto en la sesión
que borró la v1 (`public/presupuesto.js`). Solo el tab de Admin (botón + div +
llamada a `renderAdminCajaEfectivo`) vive en `app.js`, la función en sí está en el
archivo nuevo — `viewAdmin` la invoca sin problema porque `cajaEfectivo.js` carga
antes de que el usuario pueda navegar a Admin.

**Negocio**:
- Tienda → [Oficina central] → Banco, o Tienda → Banco directo (`CajaEfectivoConfig.tieneOficina`).
- Ambas "cajas" (Tienda y Oficina) tienen **fondo fijo** de referencia (PEN/USD,
  configurado por Admin) — el cajero/oficina IGUAL cuenta físicamente al abrir cada
  turno/día (puede haber diferencia si quedó efectivo sin enviar del turno anterior).
- Ingresos de Tienda: VENTA y TIP (PEN o USD cada uno). Único egreso-movimiento:
  VUELTO, siempre PEN (el negocio solo vende en soles; un pago en USD se registra
  como una VENTA en USD normal, y el vuelto como un VUELTO en PEN aparte — **no** es
  un movimiento combinado de cambio de moneda como en la v1).
- Egreso de custodia de Tienda: "Enviar a Oficina" (si tieneOficina, simple, 1 turno)
  o el depósito directo al banco (si no tiene oficina) — **ambos restan del saldo
  calculado del turno por igual** (bug real encontrado y corregido durante esta
  sesión: al principio solo se restaba el depósito directo y no el envío a oficina).
- **Depósito al banco por selección manual** (`DepositoBanco`, nuevo): quien deposita
  (Tienda si no hay oficina, Oficina si la hay) elige de una lista los turnos/envíos
  **completos** (nunca una fracción) que ese depósito cubre — recupera el principio
  del módulo pre-2026 (Sesión 5, borrado en la 16). El backend calcula el monto de
  cada ítem seleccionado (no confía en el cliente) y marca cada turno/envío como
  reclamado (`TurnoCaja.depositoPenId`/`depositoUsdId`, `EnvioEfectivo.depositoId`,
  por moneda porque un depósito es de una sola moneda) para que no se pueda reusar.
  `diferencia = montoDepositado − Σcubre[].monto` es el cuadre.
- **Conteo de supervisor** (`SupervisorConteo`, nuevo): independiente del conteo de
  cierre que ya hace el cajero/oficina (ese es solo operativo) — un conteo por
  `TurnoCaja` o por `CierreOficinaDiario`, que es el que usa Gerencia para comparar
  contra el saldo calculado (no el conteo del cajero).

**Modelos** (`models/`): `CajaEfectivoConfig` (`{tieneOficina, turnos, fondoFijoCaja,
fondoFijoOficina}`), `TurnoCaja`, `MovimientoEfectivoCaja` (`VENTA|TIP|VUELTO`),
`EnvioEfectivo` (solo Tienda→Oficina), `CierreOficinaDiario` (ahora con apertura,
no solo cierre), `DepositoBanco`, `SupervisorConteo`.

**Backend** (`routes/cajaEfectivo.js`, `/api/caja-efectivo`): `tieneRol(user, ...roles)`
cumple si el usuario tiene AL MENOS UNO de los roles pedidos (reemplaza la comparación
de un solo valor de la v1 — ver más abajo). Endpoints por bloque: config (ADMIN),
turnos/movimientos/cerrar (CAJA), envíos + oficina/día (OFICINA), depósitos
(CAJA sin oficina / OFICINA con oficina, mismo endpoint `POST /depositos` deriva el
`origen` del lado del servidor según `tieneOficina`, nunca del cliente), supervisor
(SUPERVISOR), contabilidad/gerencia (solo lectura).

**5 roles** (`User.rolesCajaEfectivo`, array — un usuario puede tener varios a la vez,
ej. Oficina + Supervisor, checkboxes en el form en vez de `<select>`): `CAJA`,
`OFICINA`, `SUPERVISOR`, `CONTABILIDAD`, `GERENCIA`. Solo los 3 primeros escriben.

**Bugs reales encontrados y corregidos en la revisión manual de esta sesión** (sin
poder probar en vivo — sigue sin haber salida de red a Atlas desde este entorno):
1. El saldo teórico de Gerencia no restaba "enviado a Oficina", solo el depósito
   directo — corregido en `/gerencia/teorico` (`routes/cajaEfectivo.js`).
2. El cuadre de depósitos de Gerencia filtraba por `fechaDeposito` (cuándo se llevó
   al banco) en vez de por si el depósito **cubre** la fecha consultada (`cubre[].fecha`)
   — un depósito hecho el día 15 que cubre turnos del 10-14 no aparecía al consultar
   el día 12. Corregido trayendo todos los depósitos y filtrando por `cubre[]` en el
   frontend (`public/cajaEfectivo.js`).

**Pendiente**: correr `scripts/dropCierreCajaEfectivo.js --confirmar` en el servidor
si no se corrió ya (limpia las 5 colecciones viejas de la v1, que ya no tienen
`fondoFijo`/etc. y podrían confundirse con las nuevas). Probar el flujo completo en
el servidor real antes de dar el módulo por validado.

**Refinamientos posteriores (misma sesión, probando en el servidor):**
- Rol de un solo valor (`rolCajaEfectivo`) → `rolesCajaEfectivo` (array): un usuario
  puede tener varios roles a la vez (ej. Oficina + Supervisor). `tieneRol(user,
  ...roles)` en el backend cumple si tiene AL MENOS UNO de los pedidos.
- Envío a Oficina ahora captura desglose físico por denominación (una sola moneda) y
  separa cuánto es venta y cuánto TIP (`EnvioEfectivo.montoVenta/montoTip`,
  validado contra el desglose). El depósito al banco también separa venta/TIP
  (`DepositoBanco.montoVenta/montoTip`), pero **sin** desglose de billetaje — se
  calcula solo a partir de lo que cubre cada turno/envío seleccionado.
- Comprobantes imprimibles (`cjeImprimirRecibo`/`cjeImprimirEnvio`/`cjeImprimirDeposito`
  en `public/cajaEfectivo.js`) tras registrar un envío o depósito, más botones de
  impresión en las tablas de Contabilidad/Gerencia (reusa `imprimirVista()` de `app.js`).
- Bug: la fecha de los ítems disponibles para depositar (y la guardada en
  `DepositoBanco.cubre[].fecha`) usaba `fechaConfirmacion` (cuándo Oficina confirmó)
  o `fechaCierre` del turno, no el día real en que se generó el efectivo — corregido
  para usar siempre `TurnoCaja.fecha` (resuelto vía `origenTurnoId` para los envíos
  de Oficina).
- `GET /gerencia/teorico` generalizado para aceptar un rango (`desde`/`hasta`, no solo
  un día) y abierto también a `CONTABILIDAD` (antes solo `GERENCIA`) — Contabilidad
  ahora tiene su propia tabla "Saldo teórico vs. conteo real" para el rango de fechas
  elegido, con una fila por turno/día. Gerencia sigue mostrando un solo día, pidiendo
  el mismo endpoint con `desde=hasta=fecha`.
- La comparación contra el conteo real se hace contra **ambos** conteos: el del
  cajero/oficina al cerrar (operativo, campo `conteoCajero`/`diferenciaCajero`) Y el
  del supervisor (independiente, `conteoSupervisor`/`diferenciaSupervisor`) — antes
  solo se comparaba contra el del supervisor.
- **Cobranza Efectivo ERP** (nuevo, `models/CobranzaEfectivoErp.js`): el usuario pasó
  un Excel que se actualiza a diario, `EBC CIERRE CAJA\EBC COBRANZA EFECTIVO.xlsx`
  (hoja "EFECTIVO_VENTA": FechaCobranza/EFECTIVO/OPERACION — venta en efectivo del
  ERP, sin TIP; confirmado con el archivo real, cubre solo 3 operaciones a la fecha:
  AASI/CDL28/CDLAO, histórico desde 2020). `scripts/importCobranzaEfectivo.js` (mismo
  patrón que `importVentas.js`: reemplazo completo, no acumula historia propia),
  `sync-cobranza-efectivo.bat`, paso 23/23 nuevo en `sync-master.bat` (antes 22 pasos).
  `GET /contabilidad/movimientos` ahora también trae `cobranzaErp`/`diferenciaErp`
  por día (cruce por operación+fecha contra `VENTA_PEN` de Caja, incluye días que el
  ERP trae pero no tienen turno registrado en el módulo, en 0, para que la diferencia
  quede visible igual) — columnas nuevas en la tabla de Contabilidad, y una tarjeta
  aparte "Cobranza efectivo vs. ERP" en Gerencia (mismo endpoint, un solo día).
- `importCobranzaEfectivo.js` solo carga filas desde `FECHA_MINIMA = 2026-11-01` (el
  módulo recién arrancó ese mes, el histórico del Excel desde 2020 no tiene nada que
  cruzar). Como el import reemplaza todo, para que el filtro aplique hay que volver a
  correr `sync-cobranza-efectivo.bat` después de actualizar el código en el servidor
  (`git pull`) — no basta con desplegar el código solo.
- Borrado (ADMIN) de un turno/día que ya fue reclamado por un depósito: antes se
  bloqueaba; ahora el backend responde `409` + `requiereConfirmarDeposito`, el
  frontend pide una segunda confirmación explícita, y si se confirma
  (`?confirmarDeposito=true`) se borra también el `DepositoBanco` — liberando
  (desreclamando) los demás turnos/envíos que cubría, que vuelven a quedar
  disponibles para un depósito nuevo (`borrarDepositoYLiberar()` en el backend,
  `cjeBorrarConDeposito()` compartido en el frontend).
- **TIP_FACTURADO** (nuevo tipo de movimiento, `models/MovimientoEfectivoCaja.js`):
  dato informativo — NO es efectivo, siempre en PEN, y **no entra en ningún cálculo**
  de saldo/cuadre (`netoVentaTip`/`netoIngresos` lo ignoran por construcción, sin
  necesidad de un caso especial — simplemente no hay ningún `if` que lo capture).
  Se registra desde el mismo form "Registrar Venta, TIP o Vuelto" de Caja. Visible en
  Supervisor (columna en la lista de turnos pendientes de contar, vía
  `GET /supervisor/pendientes`), Contabilidad y Gerencia (columna `TIP_FACTURADO_PEN`
  en `GET /contabilidad/movimientos`, mismo endpoint que usan ambas pantallas).
- **Editar envío/depósito hasta antes de cerrar el turno**: ambos registros pasaron
  de ser inmutables una vez creados a editables mientras el turno (o el día de
  Oficina) sigue abierto.
  - `EnvioEfectivo`: `PUT /envios/:id` — solo si `estado === 'ENVIADO'` (Oficina
    todavía no confirmó) Y el turno de origen sigue `ABIERTO`. Reusa el mismo modal
    "Enviar a Oficina" (botón ✏️ en la tabla de envíos del turno, solo visible para
    envíos aún `ENVIADO`).
  - `DepositoBanco`: antes solo se podía crear contra turnos ya `CERRADO` (en
    operaciones sin oficina) — ahora `/depositos/disponibles` y `POST /depositos`
    también aceptan turnos `ABIERTO`, para poder depositar y seguir editando antes
    de cerrar. Nuevo `PUT /depositos/:id` + `GET /depositos/editables`.
    **Corrección post-prueba del usuario**: un depósito puede cubrir plata de un
    turno YA CERRADO de días anteriores (se deposita recién cuando se abre un
    turno nuevo) — la ventana de edición depende del turno/día que estaba
    **abierto al momento de registrar el depósito**, no de los turnos/envíos que
    cubre. Nuevos campos `DepositoBanco.turnoVigenteId`/`diaVigenteId` (resueltos
    en `POST /depositos` vía `vigenteDe()`), usados por `depositoEsEditable()` en
    vez de mirar `cubre[]`. Depósitos creados antes de este cambio (sin esos
    campos) caen a un fallback de compatibilidad que sí compara contra los
    turnos/envíos cubiertos (criterio anterior, más restrictivo). La sección
    "Depósitos al Banco" (Caja/Oficina) muestra, además de lo pendiente de
    depositar, una lista aparte de depósitos ya registrados pero todavía
    editables, con botón ✏️ que reabre el mismo modal precargado. Se
    refactorizó el cálculo/reclamo de `cubre[]` en helpers compartidos
    (`calcularCubre`, `reclamarCubre`, `liberarCubre`) para reusarlo entre crear
    y editar sin duplicar la lógica.
- El modal de depósito ya no pregunta "Fecha del depósito" — se usa automáticamente
  la fecha de apertura del turno/día actualmente abierto (fallback a hoy si no hay
  nada abierto), pasada como parámetro (`fechaApertura`) desde la vista Caja/Oficina.
- `POST /turnos` valida explícitamente (`findOne` antes de `create`, no solo el
  catch de `11000`) que no exista ya un turno con la misma operación/fecha/turno,
  por si el índice único no llegó a crearse en la colección reusada.
- **Eliminar envío a Oficina** (`DELETE /envios/:id`, nuevo): CAJA solo mientras
  siga `ENVIADO` y el turno de origen siga `ABIERTO` (mismo criterio que
  editarlo); ADMIN puede borrar cualquiera. Si ya fue reclamado por un depósito,
  mismo patrón `409`/`requiereConfirmarDeposito` que borrar un turno/día — de
  confirmarse, borra también ese depósito (`borrarDepositoYLiberar`). Botón 🗑️
  en la tabla de envíos, reusa `cjeBorrarConDeposito`.
- **ADMIN edita cualquier dato, en cualquier estado, en cualquier caja**: se
  quitaron las restricciones de estado (turno/día abierto, envío sin confirmar,
  depósito "editable") para `req.user.role === 'ADMIN'` en todos los endpoints
  de escritura del módulo — `POST /turnos/:id/movimientos`, `PUT /envios/:id`,
  `PUT /envios/:id/confirmar` (puede re-confirmar), `PUT /depositos/:id` y
  `GET /depositos/editables` (ADMIN ve/edita todos, no solo los editables por
  regla normal). Nuevos endpoints solo-ADMIN: `PUT /movimientos/:id` (antes
  solo se podía borrar y recrear), `PUT /turnos/:id` (fecha/nombre/estado/
  conteos/comentario directos, incluye reabrir un turno cerrado — sigue
  bloqueando 2 turnos `ABIERTO` a la vez por operación) y `PUT /oficina/dia/:id`
  (ídem para el día, con un campo explícito `cerrado` — no inferido de si
  mandaron `conteoCierre`, que siempre viaja desde el form de edición aunque
  esté vacío, para no cerrar un día por error al solo guardar sus conteos).
  Frontend: botón ✏️ (ADMIN) en el historial de turnos (Caja) abre un modal con
  todos los campos del turno + movimientos (editar/eliminar inline) + envíos
  (editar/eliminar/corregir monto confirmado); botón ✏️ "Editar día" análogo en
  Oficina. `cjeDenomTableHtml` ahora acepta valores iniciales (antes solo
  `cjeDenomTableUnaMoneda` los soportaba) para precargar los conteos.
- El modal de depósito (crear o editar) le muestra a ADMIN la "Fecha del
  depósito" como campo editable (`input type="date"`) — para el resto de
  roles sigue sin pedirse (se usa la fecha de apertura del turno/día, sin
  mostrar el input). El backend (`PUT /depositos/:id`) ya aceptaba cualquier
  fecha para ADMIN; solo faltaba exponerlo en el frontend.
- La lista de depósitos editables (sección "Depósitos al Banco") mostraba
  `fechaRegistro` (cuándo se creó el documento) en la columna "Fecha
  registro" — confundía al no coincidir con la fecha real del depósito.
  Cambiada a `fechaDeposito`, columna "Fecha depósito".
- **Bug: saldo calculado (Gerencia/Contabilidad) mostraba el de apertura, no
  el de cierre**, en turnos ya depositados directo (operaciones sin
  oficina). `saldoTurno()` aproximaba "depositado directo" como el ingreso
  neto ACTUAL del turno con solo verificar que estuviera reclamado
  (`depositoPenId`/`depositoUsdId` seteado) — válido en el modelo viejo
  (depósito solo tras cerrar el turno, ya no cambiaba), pero desde que se
  puede depositar contra un turno abierto y seguir agregando movimientos o
  editar el depósito, el ingreso neto actual y lo realmente depositado
  pueden divergir; cuando coincidían por casualidad, egreso cancelaba
  ingreso y el saldo quedaba == apertura. Corregido para usar el monto real
  de `DepositoBanco.cubre[]` de ese turno específico, no una aproximación.
  **Importante**: ese "quedar == apertura" también pasa legítimamente cuando
  un turno SÍ fue depositado por completo y no hubo movimientos nuevos
  después (ingreso neto − egreso = 0) — no es en sí un bug. Para que el
  usuario pueda distinguir ambos casos sin tener que preguntar, la celda
  "Saldo calculado" ahora tiene un tooltip con el desglose completo
  (`saldo[mon].detalle` en `/gerencia/teorico`: apertura/venta/tip/vuelto/
  enviado-oficina/depositado-directo para Tienda; apertura/recibido/
  depositado para Oficina), vía `cjeDetalleTitle()` en el frontend.
- **Bug real confirmado con el tooltip anterior**: el egreso de un depósito
  de Caja se restaba del turno que CUBRE (`cubre[]`), no del turno durante
  el cual se REGISTRÓ el depósito — un depósito puede cubrir plata de un
  turno ya cerrado de días antes (recién se deposita al abrir un turno
  nuevo), y esa plata sigue físicamente en caja hasta que se deposita de
  verdad. Restarla del turno viejo dejaba su saldo calculado == apertura
  (sin sumar venta/TIP de ese día) y el turno donde sí se depositó no
  reflejaba el egreso. Corregido en `montoDepositadoDeTurno()` para usar
  `DepositoBanco.turnoVigenteId` (el turno ABIERTO al momento de registrar
  el depósito) en vez de `cubre[]`; depósitos de antes de ese campo
  mantienen el criterio viejo como compatibilidad.

### Sesión 33 — Ventas por Turno (módulo nuevo) + ajustes de Ventas/PL + retiro de Compras Históricas

**Ventas por Turno** — consulta nueva, de solo lectura, que muestra la venta de **ayer y hoy por
canal y turno**. Fuente: `EBC VENTAS POR TURNOS DIA.xlsx` (hoja `DOCUMENTOS`, **un documento de
venta por fila**, solo los días recientes), servidor
`C:\Users\CORP.PROCESOS\Box\EBC\EBC AI\EBC AI BASES\EBC VENTAS\`. Columnas usadas (por
nombre, no posición): `OPERACION, CANAL, FECHA, TURNO, TOTAL NETA, INCLUIR, GRUPO, TIPODOCUMENTO`.
- **Qué se suma**: `TOTAL NETA` = Neto (sin IGV ni recargo) + redención neta. Solo filas con `INCLUIR = S`.
  Una fila es **CORTESIA** si `GRUPO = CO` o `TIPODOCUMENTO = CORTESIA`; el resto es VENTA.
- **Turnos**: `DE` Desayuno, `AL` Almuerzo, `AL1`/`AL2` Almuerzo 1 y 2 (hoy solo AASI), `LO` Lonche, `CE` Cena —
  orden fijo `DE, AL, AL1, AL2, LO, CE`; un código nuevo cae al final sin tocar código.
- **Filas de la tabla**: canales reales, `TOTAL` (**sin OTROS ni CORTESIAS**, mismo criterio que la
  consulta Ventas), `OTROS` y `CORTESIAS` (de otro color, al final).
- **Modelo** `VentaTurnoDia` `{operacion, fecha, canal, turno, tipoDocumento: VENTA|CORTESIA, venta, tickets}` —
  se guarda **ya agregado** (~100 registros por 3 días; no las 1,500 filas) y se **reemplaza todo** en cada
  import (sin historia propia). `fecha` = medianoche UTC del día.
- **Import**: `scripts/importVentasTurnosDia.js` (+ `sync-ventas-turnos-dia.bat`, **paso 25/25 de
  `sync-master.bat`**; los pasos pasaron de `/24` a `/25`). `--dry` muestra el resumen sin tocar MongoDB. No
  reemplaza si el Excel no trae filas válidas. **La ruta por defecto usa `/` (`C:/Users/CORP.PROCESOS/...`)**:
  con backslashes dentro de un string JS (`'C:\Users...'`) se pierden y el script no encuentra el archivo
  (bug real encontrado en el primer despliegue).
- **Backend**: se agregó a `routes/ventas.js` (mismo mount `/api/ventas`, **mismo acceso que Ventas**:
  `accesoVentas` + `operations`, ADMIN ve todo): `GET /turnos-dia/operaciones` y `GET /turnos-dia?operacion=A,B`
  → `{turnos, canales, ayer:{fecha,hayDatos,filas}, hoy:{...}}`. "Hoy"/"ayer" se calculan con la
  **fecha de Lima** (`Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima'})`), no la del servidor (UTC en
  DigitalOcean).
- **Frontend** (`public/app.js`): nav `ventas-turnos` ("Ventas por Turno", ⏱️, grupo Otros, mismo `extraPerm:
  accesoVentas`) → `viewVentasTurnos`: selector de Operación (multi; con una sola se marca sola) + dos
  tarjetas, Hoy y Ayer, canal × turno + Total. Un día sin datos muestra "Sin ventas cargadas".
- **Limitación conocida**: `sync-master.bat` corre una vez al día (6 AM), así que a esa hora "Hoy" sale
  vacío o casi. Para ver el día en curso hay que programar `sync-ventas-turnos-dia.bat` en una tarea más
  frecuente (el Excel sí se actualiza durante el día).
- Puesta en producción: en CORPSERV-PRUEBA `git pull origin main` + `sync-ventas-turnos-dia.bat`
  (validado: 1,491 filas → 108 registros, fechas 2026-12-05 → 2026-12-07).

**Otros cambios de esta sesión**
- **Ventas**: se quitaron los gráficos (solo tablas; `vistaDe()` devuelve siempre `'tabla'`, el código de
  gráficos y `ventasCharts.js` siguen porque Pronóstico los usa). Las etiquetas de semana usan **getters UTC**:
  el servidor manda el lunes como medianoche UTC y en hora de Lima `getDate()` daba el domingo anterior (la
  semana del 23/11 salía "22/11"). Bug **TDZ** corregido: `viewVentas` esperaba la carga inicial (usuarios
  con una sola operación) *antes* de declarar `estiloFila`, y fallaba con "can't access lexical declaration
  'estiloFila' before initialization"; la carga inicial ahora se dispara al final de la función (mismo
  patrón en `viewVentasTurnos`).
- **PL — botón "📥 Base detallada"**: `GET /api/eerr/base?periodoDesde&periodoHasta&unidades` genera en el
  servidor (exceljs, **streaming**) un .xlsx con **cada asiento sin agrupar** de `Eerr` (Periodo, Sociedad, Sede,
  Unidad, Grupo, Cuenta, Nombre cuenta, AD, Descripción AD, Persona, Factura, Soles) para el período y las sedes
  marcadas. Mismo scoping de sedes que `/resumen`; sin sedes → 400.
- **Compras Históricas retiradas**: el paso 5 de `sync-master.bat` (`scripts/ejecutar-importacion.bat` →
  `importCompras.js`) se quitó y la colección **`comprarocs` se dropeó** en MongoDB (139,523 docs, 64 MB; la
  base pasó de 374 a ~308 MB de los 512 MB de Atlas). **Precios de Compra ya no tiene historial de precios**
  (leía solo esa colección) y `CompraPareto`/`ITEMS` de ese Excel dejan de actualizarse (conservan lo último
  importado). El modelo `CompraRoc` y `routes/compras.js` siguen en el código: la colección se recrea vacía al
  arrancar. Si se retoma, hay que volver a poner el paso en `sync-master.bat` y correr `importCompras.js`.
- **Uso de espacio en Atlas (03/12/2026)**: ~374 MB de 512 MB antes del drop; los **índices pesan más que los
  datos** (265 vs 110 MB). Mayores: `comprarocs` 64 MB (ya dropeada), `ventadiarias` 48 MB (120 mil docs, 34 MB de
  índices), **`costoventas` 38 MB con 0 documentos** (alimenta el detalle por operación/ítem del PL — revisar
  `sync-costoventa.bat`), `eerrs` 34 MB. `itemsmaestros` (20 MB, 10,131 docs) sigue sin modelo en este repo.

## FCI — Paso 1: Ingresos (solo ADMIN)

Pronóstico de venta de la semana que viene (pedidos). `public/fci.js` (prefijo `fci*`), `routes/fci.js` (`/api/fci`),
`models/FciIngreso.js`. Fuente: `VentaDiaria` (`tipoDocumento: VENTA`, sin `OTROS`); `venta` es bruta + redención
(no se calculan netos). Pax en EN EL LOCAL y HABERES, transacciones (`tickets`) en los demás. Muestra las 8 semanas completas previas y el año anterior. Base: siempre las 4
semanas completas previas (la semana en curso no entra); cantidad por día = promedio de las 4; ticket = venta/cantidad
de las 4. COMERCIAL es un importe total ingresado a mano. Solo se guardan los cambios del usuario (por operación y
semana ISO); la propuesta se recalcula.

**Paso 2 (Platos)**: `scripts/importFciDetalle.js` (`sync-fci-detalle.bat`, paso 26 de sync-master) carga
`EBC VENTAS DETALLE FCI.xlsx` en `FciPlatoVenta` (hoja DETALLE_FCI) y `FciPlato` (hoja HOMOLOGACIONES; `CDLA` = CDLAO).
Ratio por canal = platos de las 4 semanas base / pax o transacciones × 1000; esperado = ratio × proyección del paso 1
+ ajuste evento + otros ajustes (`FciPlatoAjuste`). El detalle no trae HABERES: se suma a EN EL LOCAL.
COMERCIAL solo admite ajustes.

**Paso 3 (RQ)**: `scripts/syncFciOdoo.js` (`sync-fci-odoo.bat`, paso 27 de sync-master, solo lectura) deja en
`FciOdooItem` el ingreso programado de la semana (OC confirmadas de los RQ Programado/Adicional + despacho de planta),
última compra y costo promedio. Explosión: platos del paso 2 → `RecetaCosteoDetalle` por el código SPRING
(canal mesa/llevar/delivery solo en el plato; las subrecetas se abren hasta un ítem que se pide en el RQ).
Saldo = conteo (`InventarioSemanal`) + ingreso − consumo estimado (`ConsumoEstimadoOdoo`), mínimo 0.
RQ = explosión × 1.2 − saldo + ajuste, mínimo 0; reparto MAR–DOM a mano, LUN = complemento (`FciRqAjuste`).
Cabecera: venta neta estimada = venta bruta del paso 1 / (1 + IGV+recargo%, 20.5 por defecto, editable) y % RQ / venta neta.
En `syncFciOdoo` solo son códigos numéricos los "8" o "8, 3858": un servicio "13-063" no es el ítem 13.

**Real vs Pronóstico (Consulta de Ventas)**: desde la semana 202645 (`VentaPronostico.PRIMER_PERIODO_FCI`) el pronóstico es la venta estimada bruta del FCI de Odoo: `scripts/syncPronosticoFci.js` (`sync-pronostico-fci.bat`, paso 28 de sync-master, solo lectura) carga en `VentaPronostico` (`fuente: 'FCI'`) la "Venta estimada (S/)" por canal de la Estimación de clientes (`ersac_fci.customers_estimate`) que usa la Estimación de ventas validada (si no hay, la validada con venta > 0 más reciente); LLEVAR = PARA LLEVAR. Las semanas anteriores siguen del Excel (`importVentas.js`, que ya no toca `fuente: 'FCI'`). El FCI no proyecta COMERCIAL (AASI).

**Conciliación**: desde dic-2026 `importConciliacion.js` ya no carga `CobranzaErp` ni `TcMovimiento` (colecciones vacías, por espacio).
