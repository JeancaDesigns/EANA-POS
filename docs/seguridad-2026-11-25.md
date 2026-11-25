# Revisión de seguridad — 25 de noviembre de 2026

Revisión del POS (Supabase **App-POS**), de EANA Cuentas y de EANA Cloud (Supabase **SOCIAL** + Vercel).
Se hizo con los avisos de seguridad de Supabase y leyendo las reglas de acceso (RLS), las funciones y los permisos.
**Estado:** los puntos 1, 2, 4 y 6 se **aplicaron el 2026-11-25 a las 12:30 p. m.** (antes de abrir el bar), con permiso de
Jeanca: `supabase/migrations/20261125000500_seguridad_anon.sql`. Se probó después: `/pedir`, inicio de sesión y selector
cargan sin errores; costos, correo de reportes, pagos y deudores ya no se leen sin sesión; EANA Cuentas y el puente de
Cloud siguen bien. La app del chef (`social-menu-three`) no lee del POS (solo su Apps Script) y `menu-social` es una
página vacía. Quedan pendientes el 3, el 5 (no se aplicó: los turnos guardan el mismo id en las dos formas y el riesgo no
compensa) y el 8 (activarlo en el panel de Supabase).

## Lo que está bien
- Todas las tablas del POS tienen RLS activado y las reglas separan bien a cada restaurante (`current_restaurant_id()`)
  y por rol (admin / cajero / dev).
- Las funciones que tocan plata o datos delicados (corregir pagos, borrar restaurante, turnos, bajas, compras, conteos)
  revisan el rol y el restaurante por dentro. Borrar un restaurante solo lo puede hacer un dev.
- El pedido por la web (`crear_pedido_publico`) valida nombre, WhatsApp, dirección, cantidades (1–50), tamaño del pedido
  (máx. 50 líneas), horario, caja abierta y máximo 3 pedidos en curso por teléfono.
- Las Edge Functions (`create-user`, `change-password`, `create-restaurant-admin`, `cierre-caja`, `reporte-semanal`)
  verifican la sesión de quien llama y su rol (dev / admin de ese restaurante), o el secreto del cron.
- EANA Cuentas: cada persona solo ve sus restaurantes (`contable_accesos`), los archivos van por carpeta de restaurante
  y las deudas pasan por funciones que revisan el acceso.
- EANA Cloud no tiene la llave maestra del POS: su llave del puente solo abre 3 funciones de **solo lectura**
  (`eana_metricas`, `eana_restaurantes`, `eana_deudas`), y en el POS solo está su huella (sha256).
- Cloud: las tablas solo las usa el servidor (RLS sin políticas, a propósito); llaves de apps guardadas como sha256;
  la publicación de APK solo acepta GitHub Actions de JeancaDesigns en `main`; el cron diario va con secreto.

## Hallazgos y qué hacer

| # | Gravedad | Qué pasa | Corrección |
|---|---|---|---|
| 1 | **Alta** | Cualquiera, sin iniciar sesión, puede leer el **costo** de los productos (`costo`, `costo_extra_pct`; 59 productos con costo). La página `/pedir` pedía `select('*')`. | ✔ Aplicado: el visitante solo ve las columnas de la carta. |
| 2 | **Media** | Cualquiera, sin sesión, puede leer **toda** la tabla `restaurants`: correo de reportes (`reporte_correo`), ubicación y reglas de asistencia, `justificar_descuadre`, etc. | ✔ Aplicado: el visitante solo ve nombre, logo, horario, domicilio, Nequi/Bre-B, WhatsApp, dirección e Instagram. |
| 3 | Media | Cualquier usuario con sesión (de cualquier restaurante, incluso de Cuentas) también lee toda la tabla `restaurants`. | Siguiente paso: separar la política de `authenticated` (dev: todo; los demás: su restaurante + lo público). Va aparte porque el selector de restaurantes y el panel dev dependen de ella. |
| 4 | Baja | El rol anónimo tiene permisos de tabla en todo (solo lo frena la RLS). | ✔ Aplicado: solo puede leer `categories`, `products` y `restaurants`. |
| 5 | Baja | `active_shifts`: la política "modificar propio turno" acepta `user_id = auth.uid()` (id de Auth), que no corresponde a ningún usuario. | Sin aplicar (ver Estado). |
| 6 | Baja | El bucket público `restaurant-logos` no tiene límite de tamaño ni de tipo (solo un dev puede subir). | ✔ Aplicado: 2 MB e imágenes. |
| 7 | Baja | Funciones públicas que dan algo de información: `domiciliario_activo` (nombre del domiciliario en turno) y `estado_pedido_publico` (estado de un pedido por número, solo del día). | Aceptable para el seguimiento del pedido. Revisar si se quiere ocultar el nombre. |
| 8 | Media | **Protección de contraseñas filtradas** apagada en los dos proyectos de Supabase (Auth no revisa contraseñas conocidas en filtraciones). | Supabase → Authentication → Policies (o Providers → Email) → activar *Leaked password protection*. Puede requerir plan Pro. |

## Antes de aplicar la propuesta
1. Revisar si **la app del chef (`social-menu`)** lee productos o restaurantes del POS con la llave pública. Si pide
   `select('*')`, se rompería: habría que pedirle columnas explícitas (o darle una llave de EANA Cloud con métricas).
2. Aplicar fuera del horario del bar y probar enseguida: `/pedir/<slug>` (carta, horario, pago por Nequi), inicio de
   sesión, selector de restaurante, caja, y EANA Cuentas.
3. Para deshacer el punto 1/1b: `grant select on public.restaurants, public.products to anon;`

## Pendiente para después
- Punto 3 (política de `restaurants` para usuarios con sesión).
- Vincular dispositivos de EANA Cuentas por QR (hoy la sesión queda guardada en el APK y en el navegador).
