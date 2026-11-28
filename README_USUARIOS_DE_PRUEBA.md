# Cuentas de prueba · Rassa JALA

No hay contraseñas de prueba guardadas en el repositorio. Una persona con acceso administrador puede crear cuentas desde **Usuarios y roles** para probar cada perfil.

## Crear y probar una cuenta

1. Inicia sesión con una cuenta activa de administrador.
2. En **Usuarios y roles**, captura el correo que se usará como identificador, el rol, nombre y apellido paterno. El correo debe tener formato válido y no estar registrado previamente en Supabase Auth; el sistema no envía correo ni verifica que la dirección pertenezca a la persona.
3. Guarda la contraseña temporal que muestra la app y entrégala por un canal privado. No la copies a este archivo ni al repositorio.
4. La persona inicia sesión con correo y contraseña temporal. En su primer acceso, la PWA exige definir una contraseña nueva; después vuelve a iniciar sesión con esa contraseña.
5. Para volver a probar, administración puede generar una contraseña temporal nueva desde la fila de la cuenta.

## Cuentas sugeridas

Usa correos de prueba controlados por el equipo y crea una cuenta por rol que se vaya a evaluar:

| Perfil | Módulos disponibles |
|---|---|
| Administrador | Gestión general y usuarios |
| Vendedor | Pedidos asignados, pagos/caja, mermas, recolecciones y chat |
| Agricultor | Pantalla de perfil en desarrollo |
| Comprador | Pantalla de perfil en desarrollo |

La política actual requiere que las cuentas sean creadas desde la aplicación por un administrador. No ejecutes SQL para crear usuarios ni para asignar roles. La función segura de Supabase crea la cuenta y el perfil, y mantiene la clave de servicio fuera del navegador.

## Seguridad

- Comparte contraseñas temporales por un canal privado y evita capturas que las muestren.
- Las cuentas no reciben notificaciones ni recuperación por correo hasta configurar SMTP.
- Administración debe verificar a quién entrega una cuenta, ya que el correo no se confirma durante el alta.
- No guardes contraseñas, claves `service_role` ni secretos en archivos versionados.
