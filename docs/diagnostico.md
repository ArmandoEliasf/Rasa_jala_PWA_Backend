# Diagnóstico Fase 1 · PWA Rassa JALA

**Rama de trabajo:** `diagnostico-fase1` (no afecta a `main`)
**Estado:** Pendiente de aprobación del usuario antes de iniciar la Fase 2.

---

## 1. Qué hace cada PWA y su estado actual

En el repositorio hay **una sola PWA** (React + TypeScript + Vite + Supabase), no dos como menciona el requisito de entregables. La aplicación usa navegación por rol desde un mismo código fuente.

### PWA administrativa — Rassa JALA (la que está en este repositorio)

**Rol administrador — PANEL COMPLETO (implementado)**
- Inicio de sesión con Supabase Auth y sesión en `sessionStorage` (30 min inactividad).
- Perfil editable (nombre, apellidos, teléfono, domicilio).
- Dashboard con contadores de usuarios, productos, pedidos y conversaciones.
- Módulos del menú lateral: Usuarios y roles, Catálogo, Ciclos semanales, Pedidos, Familias y crédito, Pagos y caja, Recolecciones, Mermas, Liquidaciones, Conversaciones, Auditoría.
- Offline: catálogo con IndexedDB, cola de escrituras y sincronización al reconectar.
- PWA con service worker (vite-plugin-pwa / Workbox) y manifest.

**Rol vendedor — PANEL PARCIAL (implementado)**
- Solo ve pedidos asignados a su cuenta.
- Consulta detalle, historial y avance de estados (pendiente → confirmado → en_preparación → listo_para_retirar → entregado).
- Offline: pedidos y totales en caché; avances se encolan y sincronizan al reconectar.

**Rol comprador — PANTALLA DE ESPERA (faltante / placeholder)**
- Solo muestra un mensaje de "Este módulo se habilitará en una siguiente etapa".
- No tiene catálogo de productos, carrito, ni creación de pedidos.

**Rol agricultor — PANTALLA DE ESPERA (faltante / placeholder)**
- Solo muestra un mensaje de "Este módulo se habilitará en una siguiente etapa".
- No tiene publicaciones semanales, stock, ni recolecciones propias.

**Estado general:** la base de datos **no está instalada** en ningún proyecto Supabase remoto (según `CAPTURAS_SUPABASE.md`). Las migraciones en `sql/` tampoco se han aplicado. El código referencia funciones RPC y tablas que requieren esas migraciones, por lo que la app no funcionará completamente hasta que se instale el esquema y se ejecuten las migraciones en el orden indicado en el README.

---

## 2. Tabla de módulos: estado, evidencia y qué falta

| PWA | Módulo | Estado | Evidencia (archivo o tabla) | Qué falta | Prioridad |
|-----|--------|--------|----------------------------|-----------|-----------|
| Rassa JALA | Login y sesión | Implementado | `src/App.tsx` (signIn, sesionStorage) | Nada | Alta |
| Rassa JALA | Perfil de usuario | Implementado | `src/App.tsx` (ProfilePage) | Nada | Alta |
| Rassa JALA | Dashboard / Resumen | Implementado | `src/App.tsx` (Dashboard) | Nada | Media |
| Rassa JALA | Usuarios y roles | Implementado | `src/AdminOperations.tsx` (UsersAdmin) | Nada | Alta |
| Rassa JALA | Catálogo (productos, categorías, unidades, municipios, localidades) | Implementado con offline | `src/App.tsx` (CatalogAdmin), `src/lib/offline.ts` | Gestión de imágenes de producto (`imagenes_producto`) no tiene UI | Alta |
| Rassa JALA | Ciclos semanales | Implementado | `src/App.tsx` (WeeklyCyclesAdmin) | Nada | Alta |
| Rassa JALA | Pedidos (admin) | Implementado | `src/App.tsx` (OrdersAdmin) | Nada | Alta |
| Rassa JALA | Pedidos (vendedor) | Implementado | `src/SellerPortal.tsx` | Nada | Alta |
| Rassa JALA | Familias y crédito | Implementado | `src/App.tsx` (FamiliesAdmin) | Nada | Media |
| Rassa JALA | Pagos y caja | Implementado | `src/AdminOperations.tsx` (PaymentsAdmin) | Nada | Media |
| Rassa JALA | Recolecciones | Implementado | `src/AdminOperations.tsx` (PickupsAdmin) | Nada | Media |
| Rassa JALA | Mermas | Implementado | `src/AdminOperations.tsx` (WasteAdmin) | Nada | Media |
| Rassa JALA | Liquidaciones | Implementado | `src/AdminOperations.tsx` (SettlementsAdmin) | Nada | Media |
| Rassa JALA | Conversaciones / chat | Implementado con offline | `src/AdminOperations.tsx` (ChatAdmin) | Nada | Media |
| Rassa JALA | Auditoría | Implementado | `src/AdminOperations.tsx` (AuditAdmin) | Nada | Media |
| Rassa JALA | Comprador (catálogo, carrito, pedidos) | **FALTANTE** | `src/App.tsx` (RoleLanding placeholder) | Catálogo de productos publicados, carrito, checkout, mis pedidos, historial de compras | Alta (según equipo decida) |
| Rassa JALA | Agricultor (publicaciones, stock) | **FALTANTE** | `src/App.tsx` (RoleLanding placeholder) | Crear publicaciones semanales, gestionar productos publicados, ver stock, recolecciones propias | Alta (según equipo decida) |
| Rassa JALA | Imágenes de producto | **FALTANTE UI** | Tabla `imagenes_producto` en `supabase_rassa.sql` | Pantalla para subir/asignar imágenes a productos | Baja |
| Rassa JALA | Segunda PWA | **NO EXISTE** | Requisito dice "las dos PWA"; repo tiene una sola | Definir si es una PWA separada para comprador/agricultor o si se deja como una sola | Alta (requisito del proyecto) |

**Leyenda de estado:** Implementado = código presente y funcional (sujeto a BD instalada). Faltante = no hay pantalla ni lógica. Placeholder = solo aviso de "en desarrollo".

---

## 3. Tecnologías que se van a usar

Se mantiene lo que el proyecto ya usa. No se propone cambiar el stack.

| Capa | Tecnología | Motivo |
|------|-----------|--------|
| Frontend | React 19 + TypeScript + Vite | Ya está en el proyecto y funciona. |
| Estilos | CSS plano (`src/styles.css`) | Ya está en el proyecto. |
| Iconos | lucide-react | Ya está en el proyecto. |
| Backend / BD | Supabase (PostgreSQL, Auth, Storage, Realtime) | Ya está en el proyecto y es requisito. |
| SDK | `@supabase/supabase-js` 2.100.0 | Ya instalado. |
| Service Worker / PWA | vite-plugin-pwa (Workbox) | Ya configurado en `vite.config.ts`. |
| Almacenamiento offline | IndexedDB (`src/lib/offline.ts`) | Ya implementado. |
| Despliegue frontend | Netlify (`netlify.toml`) | Ya configurado. |
| Edge Function | Deno + Supabase Edge Functions (`supabase/functions/admin-users`) | Ya existe. |
| Variables de entorno | `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` | Ya documentado. |

**No se recomienda añadir librerías nuevas** para no romper la arquitectura del equipo. Si en la Fase 2 se necesita manejo de estado de servidor más avanzado, se puede evaluar `@tanstack/react-query`, pero no es obligatorio.

---

## 4. Cambios necesarios en la base de datos

**No se inventan cambios.** Los cambios necesarios son las **migraciones ya escritas en la carpeta `sql/`** que aún no se han aplicado. Deben ejecutarse en este orden (según el README):

1. `sql/admin_workflows_supabase.sql`
2. `sql/admin_operations_supabase.sql`
3. `sql/admin_security_accounting.sql`
4. `sql/admin_managed_accounts_supabase.sql`
5. `sql/seller_workflows_supabase.sql`

### Justificación
El código del frontend referencia funciones RPC y tablas que solo existen tras aplicar estas migraciones. Sin ellas, los módulos de pedidos, pagos, caja, mermas, liquidaciones y vendedor fallarán con errores de "función no encontrada" o "tabla no encontrada".

### Ejemplos de lo que agregan las migraciones
- `admin_cambiar_estado_pedido`, `admin_asignar_vendedor` (admin_workflows)
- `admin_registrar_pago`, `admin_abrir_corte_caja`, `admin_cerrar_corte_caja`, `admin_registrar_merma`, `admin_generar_liquidaciones`, `admin_pagar_liquidacion`, tabla `ventas_liquidacion` (admin_operations)
- Tabla `pagos_liquidacion` (admin_security_accounting)
- Tabla `altas_admin_pendientes` y columna `debe_cambiar_password` en `perfiles` (admin_managed_accounts)
- Función `vendedor_avanzar_pedido` (seller_workflows)

**Regla del equipo:** No ejecutar migraciones ni borrar datos sin permiso del usuario. Esta sección solo documenta qué se necesitará aplicar cuando se dé la autorización.

---

## 5. Lo que el usuario debe conseguir (accesos, claves, archivos)

| Elemento | Para qué | Cómo obtenerlo |
|----------|----------|----------------|
| Proyecto Supabase (URL y clave publicable / anon) | Conectar la PWA a Auth, PostgreSQL y Storage | Panel de Supabase, Settings → API |
| Clave `service_role` de Supabase | Configurar en la Edge Function `admin-users` (NUNCA en el frontend) | Panel de Supabase, Settings → API (secreto) |
| Netlify cuenta y sitio | Desplegar la PWA | netlify.toml ya está listo |
| Variables de entorno en Netlify | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Site configuration → Environment variables |
| Acceso a SQL Editor de Supabase | Ejecutar `supabase_rassa.sql` y las migraciones `sql/` | Panel de Supabase → SQL Editor |
| Cuenta de administrador activa | Crear otros usuarios, roles y probar módulos | Crearse tras instalar la BD; cambiar `rol_id` a `administrador` desde SQL Editor |

---

## 6. Preguntas para el equipo

1. ¿Cuáles de los módulos faltantes (comprador y agricultor) me corresponden a mí, y cuáles a otros compañeros?
2. ¿El requisito de "las dos PWA" significa que deben entregarse dos repositorios/aplicaciones separadas, o una sola PWA con roles está bien?
3. ¿Quién tiene acceso al proyecto Supabase y a Netlify? ¿O debo pedirlo al docente?
4. ¿Ya existe una base de datos entregada por el docente, o instalamos nosotros `supabase_rassa.sql` en un proyecto vacío?
5. ¿Hay un diseño (Figma, capturas) que deba respetar para los módulos de comprador y agricultor, o uso el mismo estilo del admin?
6. ¿Hay plazos internos para cada módulo antes de la exposición?

---

## 7. Orden de trabajo propuesto (Fase 2, tras aprobación)

1. **Semana 1:** Instalar base de datos (`supabase_rassa.sql`) y aplicar migraciones `sql/` en orden. Crear primera cuenta admin. Verificar variables de entorno y despliegue en Netlify.
2. **Semana 2:** Módulo comprador — catálogo de productos publicados, carrito, checkout (RPC `crear_pedido`), mis pedidos.
3. **Semana 3:** Módulo agricultor — publicaciones semanales, productos publicados, stock, recolecciones propias.
4. **Semana 4:** Revisar UI de imágenes de producto (`imagenes_producto`) y ajustes finales. Pruebas online/offline.
5. **Semana 5:** Documentación (manual técnico con capturas, guiones de video) y preparación de la exposición.

---

## 8. Qué está comprobado vs qué se supone

**Comprobado (leído del código y archivos):**
- Un solo PWA en el repositorio, no dos.
- Roles: administrador, vendedor, comprador, agricultor.
- Comprador y agricultor solo tienen `RoleLanding` (placeholder).
- Las migraciones `sql/` existen pero no se sabe si se aplicaron (la BD no está instalada remota según `CAPTURAS_SUPABASE.md`).
- El código referencia RPCs y tablas que requieren esas migraciones.
- Offline con IndexedDB ya implementado para catálogo, pedidos vendedor y chat.
- PWA/service worker ya configurado con `vite-plugin-pwa`.

**Supones (no verificadas, por confirmar):**
- Que el docente entregó una BD base distinta a `supabase_rassa.sql`.
- Que el usuario debe hacerse cargo de los módulos comprador y agricultor.
- Que "las dos PWA" significa dos aplicaciones separadas.
- Que no hay diseño Figma para los módulos faltantes.

---

## Próximo paso

Espero tu aprobación para pasar a la Fase 2 (desarrollo). También dime cuáles módulos son tuyos para trabajar solo en esos y no duplicar esfuerzo del equipo.
