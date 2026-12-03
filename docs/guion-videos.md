# Guion de videos · PWA Rassa JALA (versión simplificada)

Cada video dura 2-4 minutos. [CAPTURA X] = imagen/pantalla del video.

---

## 1. Introducción e instalación
- Qué es Rassa JALA (PWA para red alimentaria local).
- Cómo instalar la PWA desde el navegador (opción "Instalar aplicación").
- Primer ingreso: correo, contraseña, cambiar contraseña temporal.
- Qué se ve según el rol: admin, vendedor, comprador, agricultor.
[CAPTURA 1: Login] [CAPTURA 2: Instalar PWA] [CAPTURA 3: Paneles por rol]

---

## 2. Admin - Usuarios y roles
- Ir a "Usuarios y roles" en el menú lateral.
- Crear cuenta: correo, rol, nombres, apellidos.
- Contraseña temporal: copiar y entregar en privado.
- Ver lista de usuarios, cambiar rol, activar/desactivar acceso.
- Restablecer contraseña temporal desde la tabla.
[CAPTURA 1: Formulario crear cuenta] [CAPTURA 2: Tabla de usuarios]

---

## 3. Admin - Catálogo
- Pestañas: Productos, Categorías, Unidades, Municipios, Localidades.
- Crear producto: nombre, categoría, descripción, perecedero.
- Crear categoría (Verduras, Frutas, Granos).
- Crear unidad (Kilogramo, Pieza, Litro).
- Crear municipio y localidad.
- Offline: cambios se guardan y sincronizan al reconectar.
[CAPTURA 1: Pestañas del catálogo] [CAPTURA 2: Formulario producto]

---

## 4. Admin - Ciclos semanales
- Seleccionar agricultor, fecha (lunes), estado borrador.
- Agregar productos: producto, unidad, precio, stock.
- Publicar ciclo (solo lunes).
- Cerrar ciclo.
[CAPTURA 1: Crear ciclo] [CAPTURA 2: Agregar producto] [CAPTURA 3: Publicar]

---

## 5. Admin - Pedidos
- Ver lista de pedidos (número, comprador, vendedor, estado, total).
- Administrar pedido: asignar vendedor, cambiar estado (pendiente → entregado).
- Ver detalle: productos, precios, historial de estados.
[CAPTURA 1: Tabla de pedidos] [CAPTURA 2: Detalle de pedido]

---

## 6. Admin - Familias y crédito
- Crear familia: nombre, jefe de familia.
- Agregar integrantes (compradores).
- Asignar límite de crédito por integrante.
[CAPTURA 1: Crear familia] [CAPTURA 2: Límite de crédito]

---

## 7. Admin - Pagos y caja
- Registrar pago: seleccionar pedido, método, monto, referencia. Se genera recibo.
- Abrir corte de caja: monto teórico.
- Cerrar corte: escribir monto real, ver diferencia.
[CAPTURA 1: Registrar pago] [CAPTURA 2: Corte de caja]

---

## 8. Admin - Recolecciones, Mermas y Liquidaciones
- Recolecciones: programar visita (agricultor, fecha, hora), marcar en ruta/cancelada.
- Mermas: producto, decisión (donar/desechar/vender barato/compostar), cantidad, motivo.
- Liquidaciones: generar por periodo, registrar pago al agricultor.
[CAPTURA 1: Recolecciones] [CAPTURA 2: Mermas] [CAPTURA 3: Liquidaciones]

---

## 9. Admin - Conversaciones y Auditoría
- Conversaciones: crear chat privado/grupal, enviar mensaje o imagen (máx. 10 MiB).
- Auditoría: ver eventos (fecha, usuario, acción, tabla), exportar CSV.
[CAPTURA 1: Chat] [CAPTURA 2: Auditoría]

---

## 10. Vendedor - Mis pedidos
- Ingresar como vendedor.
- Ver pedidos asignados con estado.
- Ver detalle de pedido (productos, historial).
- Avanzar estado del pedido (pendiente → confirmado → ... → entregado).
- Offline: cambios se sincronizan al reconectar.
[CAPTURA 1: Panel vendedor] [CAPTURA 2: Avanzar estado]

---

## 11. Comprador - Catálogo, carrito y pedidos
- Ingresar como comprador.
- Ver productos publicados (precio, unidad, stock).
- Buscar y filtrar por stock disponible.
- Agregar al carrito, cambiar cantidades, quitar.
- Confirmar pedido (valida stock en la base de datos).
- Mis pedidos: ver detalle e historial.
- Carrito se guarda offline.
[CAPTURA 1: Catálogo] [CAPTURA 2: Carrito] [CAPTURA 3: Mis pedidos]

---

## 12. Agricultor - Publicaciones, productos y recolecciones
- Ingresar como agricultor.
- Crear ciclo semanal (fecha lunes, borrador).
- Agregar productos al ciclo (producto, unidad, precio, stock).
- Publicar ciclo (solo lunes).
- Cerrar ciclo.
- Programar recolección (fecha, hora, notas), marcar en ruta/cancelada.
[CAPTURA 1: Crear ciclo] [CAPTURA 2: Agregar producto] [CAPTURA 3: Recolección]

---

## 13. Modo offline y sincronización
- Desconectar internet, app sigue funcionando con datos guardados.
- Hacer cambios offline (carrito, avanzar pedido, etc.).
- Reconectar: cambios se envían automáticamente a Supabase.
- Primer inicio de sesión siempre requiere internet.
[CAPTURA 1: Banner sin conexión] [CAPTURA 2: Sincronización]

---

## 14. Mantenimiento y base de datos
- Instalar `supabase_rassa.sql` en Supabase SQL Editor.
- Aplicar migraciones de la carpeta `sql/` en orden.
- Crear primer administrador (Auth Users → asignar rol en perfiles).
- Desplegar en Netlify con variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
- Desplegar Edge Function `admin-users` con claves `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
[CAPTURA 1: SQL Editor] [CAPTURA 2: Netlify variables] [CAPTURA 3: Edge Functions]

---

### Tips rápidos
- No mostrar contraseñas ni claves secretas en pantalla.
- Usar cuentas de prueba, no datos reales.
- Cursor del mouse guiando cada acción.
- Cada video termina con un resumen de 1 frase.
