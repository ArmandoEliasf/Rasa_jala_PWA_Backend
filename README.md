# Rassa JALA · PWA

PWA administrativa construida con React, TypeScript y Vite. Supabase proporciona Auth, PostgreSQL y Storage. La interfaz incluye inicio de sesión de administradora, perfil editable, tema claro/oscuro, resumen y navegación a las áreas indicadas en el documento técnico.

## Requisitos

- Node.js 20.19+ o 22.12+.
- Un proyecto Supabase con el esquema de `supabase_rassa.sql` instalado.
- Una cuenta creada en Supabase Auth cuyo perfil tenga rol `administrador`.

## Preparar la base de datos

Usa un proyecto Supabase vacío y ejecuta `supabase_rassa.sql` en SQL Editor. Ese SQL crea el perfil nuevo con rol `comprador`; para habilitar la primera cuenta administradora, después de crearla en Auth, cambia su `rol_id` a la fila `administrador` desde SQL Editor. El trigger de protección permite ese cambio administrativo desde SQL Editor y no deja que una persona eleve su propio rol desde la app.

El documento de diccionario asociado explica el esquema y sus reglas. La clave `service_role` no se utiliza en el frontend.

### Actualizar la base de datos del panel

En una base que ya contiene datos, **no vuelvas a ejecutar** `supabase_rassa.sql`: crea el esquema inicial. Aplica en SQL Editor, en este orden, las migraciones que aún no estén instaladas:

1. `sql/admin_workflows_supabase.sql`
2. `sql/admin_operations_supabase.sql`
3. `sql/admin_security_accounting.sql`
4. `sql/admin_managed_accounts_supabase.sql`

Las migraciones de seguridad protegen al último administrador activo, registran cambios administrativos sin guardar valores personales en auditoría, crean `pagos_liquidacion` y exigen cambio de contraseña para cuentas temporales.

### Cuentas creadas por administración

El registro público está deshabilitado. Administración crea usuarios desde **Usuarios y roles** con una contraseña temporal; no se envían correos. La PWA y el trigger de Auth rechazan altas públicas, y la tabla `perfiles` no puede elegir roles sin la Edge Function.

1. El CLI ya está fijado como dependencia de desarrollo en `package.json`; ejecuta `npx supabase login` para autenticarte.
2. Vincula el repositorio al proyecto con `npx supabase link --project-ref <project-ref>`.
3. Ejecuta `sql/admin_managed_accounts_supabase.sql` en Supabase SQL Editor.
4. Despliega la función segura `admin-users`:

   ```powershell
   npx supabase functions deploy admin-users --use-api
   ```

5. En **Authentication → Sign In / Providers → Email**, desactiva **Allow new users to sign up**. Aunque el trigger también bloquea el registro público, configura ambos controles.
6. Inicia sesión como administrador, abre **Usuarios y roles**, captura correo, rol y nombre. La clave temporal aparecerá una sola vez; compártela con la persona por un canal privado.
7. En el primer inicio, el usuario debe cambiar esa clave antes de entrar al módulo. Administración puede generar otra contraseña temporal desde la tabla de cuentas.

Para preparar cuentas de prueba, sigue [`README_USUARIOS_DE_PRUEBA.md`](README_USUARIOS_DE_PRUEBA.md). Crea cuentas y roles desde el panel de administración, no con SQL.

`sql/public_registration_supabase.sql` se conserva como archivo legado sin operaciones; no lo uses para habilitar altas públicas. La recuperación de contraseña por correo requiere SMTP, así que por ahora la persona debe pedir a administración una nueva contraseña temporal.

## Configuración local

```powershell
npm install
Copy-Item .env.example .env.local
```

En `.env.local`, establece la URL y la clave publicable de Supabase:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
```

## Desplegar en Netlify

El repositorio incluye `netlify.toml` con el comando `npm run build`, la carpeta de publicación `dist`, Node.js 22 y una regla de fallback para que las rutas de la PWA funcionen al recargar. También se incluye `public/_redirects` como respaldo para el enrutamiento SPA.

1. Sube este proyecto a un repositorio Git y, desde el equipo de Netlify, crea un sitio importándolo desde ese repositorio.
2. Conserva los valores de build detectados o establece **Build command** `npm run build` y **Publish directory** `dist`.
3. En **Site configuration → Environment variables**, añade `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` con los valores de tu proyecto Supabase. Usa la clave publicable (`publishable`/`anon`), nunca `service_role` ni una clave secreta.
4. Ejecuta el deploy. Cada cambio que subas a la rama conectada iniciará un nuevo deploy.

Vite incorpora las variables `VITE_*` durante la compilación, por lo que, después de cambiarlas en Netlify, hay que volver a desplegar el sitio. Para probar solo el diseño sin Supabase configurado, la app puede abrirse, pero el login y los datos administrativos requieren un proyecto y credenciales válidos.

Inicia la aplicación con:

```powershell
npm run dev
```

## Alcance actual

- Inicio de sesión con correo y contraseña mediante Supabase Auth.
- Permite iniciar sesión a todos los perfiles activos y muestra un espacio distinto por rol: panel admin, pedidos de vendedor y pantallas de bienvenida para comprador/agricultor mientras se completan esos módulos.
- Solo administración crea usuarios desde una Supabase Edge Function protegida; la clave temporal se cambia obligatoriamente en el primer acceso.
- Los perfiles vendedor activos entran a un espacio separado con sus pedidos asignados, detalle, historial y avance seguro de estados.
- La sesión de autenticación se guarda en `sessionStorage` y el panel cierra la sesión después de 30 minutos sin actividad. La opción del navegador para restaurar pestañas puede restaurar también su sesión; la expiración por inactividad se aplica al volver a abrirla.
- Edición del perfil personal (nombre, apellidos, teléfono y domicilio); el correo se muestra desde Auth y se cambia desde un flujo separado de Auth.
- Resumen con conteos de perfiles, productos, pedidos y conversaciones.
- Panel adaptable con navegación para usuarios, catálogo, ciclos, pedidos, familias/crédito, pagos/caja, recolecciones, mermas, liquidaciones, conversaciones y auditoría.
- Restablecimiento administrativo de contraseña con una nueva clave temporal, sin depender de SMTP.
- Cambios de rol/estado con protección atómica del último administrador activo; desactivar una cuenta también suspende su acceso de Supabase Auth.
- Auditoría automática de cambios en cuentas y operaciones, sin almacenar valores personales modificados.
- Pagos de liquidación asociados al método, monto y referencia antes de cambiar su estado a pagada.
- Tema claro y oscuro, recordado en el dispositivo.
- Manifiesto y service worker PWA; cachea los recursos de la interfaz y las imágenes públicas para volver a abrir la app sin conexión.
- El catálogo administrativo (productos, categorías, unidades, municipios y localidades) guarda datos localmente y encola altas, ediciones y cambios de estado sin conexión. Los UUID locales permiten referenciar categorías y municipios creados en el mismo dispositivo antes de sincronizar.
- El módulo vendedor conserva pedidos, totales, productos e historial consultados previamente; permite encolar avances y cancelaciones para validarlos en Supabase al recuperar la conexión.
- El chat administrativo conserva conversaciones y mensajes consultados previamente. Permite redactar mensajes e imágenes de hasta 10 MiB sin conexión; el envío se completa al reconectar.
- El perfil se guarda localmente para abrir una sesión ya autenticada cuando la red falla. El primer inicio de sesión requiere conexión.

Las operaciones de pagos, caja, recolecciones y mermas requieren conexión para confirmar su resultado. El acceso offline a chat está disponible para admin y vendedor solo en conversaciones previamente cargadas y donde el usuario es participante; mensajes e imágenes pendientes se guardan en IndexedDB de ese navegador y se sincronizan al reconectar, no se comparten entre dispositivos.

### Módulo vendedor

Después de actualizar el esquema base y `sql/admin_workflows_supabase.sql`, ejecuta [`sql/seller_workflows_supabase.sql`](sql/seller_workflows_supabase.sql) en Supabase SQL Editor; ya incluye los cambios de ubicación Postalia y chat en tiempo real. Si ya habías ejecutado una versión anterior de ese archivo, ejecuta solamente [`sql/seller_postalia_chat_realtime_supabase.sql`](sql/seller_postalia_chat_realtime_supabase.sql) para sustituir los RPC de recolección y agregar las columnas. Si tu base también tenía versiones antiguas de otros flujos del vendedor, aplica además [`sql/seller_cancel_order_supabase.sql`](sql/seller_cancel_order_supabase.sql), [`sql/seller_cash_cut_daily_supabase.sql`](sql/seller_cash_cut_daily_supabase.sql) y [`sql/seller_pickup_edit_supabase.sql`](sql/seller_pickup_edit_supabase.sql).

- **Pedidos:** consulta los pedidos asignados, productos, totales sin IVA e historial. Puede confirmar, preparar o cancelar pedidos no entregados. El paso a entregado requiere registrar el pago; la RPC también impide saltarse ese control.
- **Pagos y caja:** al marcarse listo para retirar, se registra el total exacto con método y referencia opcional, se genera un recibo y el pedido pasa a entregado en la misma transacción. También puede abrir y cerrar un corte diario; el teórico suma sus pagos en efectivo del día y se muestra la diferencia.
- **Mermas:** el vendedor elige uno de sus pedidos activos y producto, especifica decisión/cantidad/motivo. La función vuelve a validar asignación y stock, descuenta existencia y deja auditoría.
- **Recolecciones:** agenda y edita recolecciones pendientes de agricultores activos, consulta colonias por código postal con Postalia, guarda la ubicación como parte de la cita, evita duplicar agricultor/fecha y gestiona las transiciones pendiente → en ruta → recolectada, con cancelación antes de recolectar.
- **Chat:** puede abrir conversaciones donde ya figura como integrante, recibir mensajes e imágenes en tiempo real, enviar mensajes e imágenes y conservar envíos pendientes sin conexión. Un administrador debe agregar al vendedor a la conversación; el vendedor no puede crear chats ni unirse a conversaciones por su cuenta.
- **Sin conexión:** conserva pedidos y datos consultados y permite encolar avances y cancelaciones. Cobros, cortes, mermas y cambios de recolección requieren conexión para no fingir operaciones financieras o de inventario que el servidor aún no ha validado. Mensajes e imágenes sí se encolan.

Prueba cada flujo con un usuario vendedor activo: que vea solo sus pedidos, avance uno, cancele otro sin pago y compruebe la devolución del stock, cobre uno listo para retirar y compruebe recibo + estado entregado, abra/cierre el corte diario y compare diferencia, registre una merma válida y otra superior al stock, programe una recolección evitando la fecha duplicada, y envíe texto e imagen en un chat creado por admin. Ejecuta primero el SQL de vendedor y las correcciones indicadas antes de probar las operaciones.

#### Configurar Postalia y Realtime

1. Rota el token de Postalia si se compartió en un chat o canal no privado. Guarda el nuevo token como secreto de Edge Functions, con nombre `POSTALIA_API_TOKEN`; nunca lo pongas en `VITE_*` ni en el código del navegador.
2. Si la PWA local apunta a tu proyecto remoto, abre **Edge Functions → Secrets** en ese proyecto y agrega `POSTALIA_API_TOKEN`. Solo si ejecutas también Supabase local, crea `supabase/functions/.env` (excluido de Git) con `POSTALIA_API_TOKEN=<token-nuevo>`.
3. Despliega la función desde la raíz del proyecto: `npx supabase functions deploy postalia-cp --use-api`. Si guardaste el secreto en `supabase/functions/.env`, también puedes subirlo con `npx supabase secrets set --env-file supabase/functions/.env`.
4. Aplica `sql/seller_postalia_chat_realtime_supabase.sql` en SQL Editor. Activa `mensajes` y `adjuntos_mensaje` en la publicación `supabase_realtime` si el SQL no tiene permisos para hacerlo.
5. Ejecuta `npm run dev`; en **Recolecciones**, ingresa un código postal de cinco dígitos, pulsa **Buscar localidad**, elige la colonia y captura domicilio/referencias. En **Chat**, abre la misma conversación en dos sesiones y comprueba que un mensaje o una imagen aparezcan sin pulsar Actualizar.

La función `postalia-cp` valida la sesión y el rol de vendedor/administrador, limita el formato a CP de cinco dígitos y solo envía la consulta al host fijo de Postalia. La publicación Realtime no sustituye RLS: la app sigue dependiendo de las políticas de lectura existentes para conversaciones y adjuntos.

El backend anterior documenta un endpoint público `POST /api/auth/register/` para comprador y vendedor. Agricultor se creaba mediante un endpoint protegido por rol administrador, y admin no era una opción del registro público. En la PWA el login carga el perfil asociado a Auth y dirige según su rol; el endpoint anterior también consultaba `/api/auth/me/` después de obtener los tokens para leer ese rol.

## Probar el modo sin conexión

1. Abre la PWA con internet e inicia sesión. Visita las categorías y demás pestañas de catálogo, abre los pedidos que quieras consultar y entra a las conversaciones e imágenes que necesites tener disponibles.
2. En Netlify, instala la PWA desde el navegador. Para probar en desarrollo, inicia `npm run dev -- --port 5174 --strictPort` y usa localhost; el service worker de desarrollo está habilitado.
3. Desconecta la red desde el sistema o las herramientas del navegador. El shell de la app, los datos guardados, la creación y edición de categorías y el avance de pedidos del vendedor siguen disponibles. Los mensajes y las imágenes se muestran como pendientes.
4. Vuelve a conectar la red. La app envía los cambios pendientes a Supabase automáticamente. Los avances de pedido vuelven a validarse en el servidor y no reservan ni modifican stock mientras el dispositivo está desconectado.

La sesión y los datos locales pertenecen al navegador/dispositivo donde se guardaron. Un inicio de sesión nuevo necesita internet, y los datos administrativos que no se hayan consultado previamente no están disponibles sin conexión.
