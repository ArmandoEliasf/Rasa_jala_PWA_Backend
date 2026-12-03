-- Rassa JALA · Operación segura de pedidos por vendedor
-- Ejecutar después de supabase_rassa.sql y sql/admin_workflows_supabase.sql.
-- El vendedor autenticado solo puede avanzar pedidos que están asignados a su cuenta.

-- Endurece instalaciones existentes: vendedores cambian pedidos e historial únicamente
-- mediante la RPC de abajo, que verifica asignación y transición de estado.
drop policy if exists pedido_update_staff on public.pedidos;
create policy pedido_update_staff on public.pedidos for update to authenticated
  using (public.tiene_rol(array['administrador']))
  with check (public.tiene_rol(array['administrador']));
drop policy if exists historial_staff_write on public.historial_pedido;
create policy historial_staff_write on public.historial_pedido for insert to authenticated
  with check (public.tiene_rol(array['administrador']));

create or replace function public.vendedor_avanzar_pedido(
  p_pedido_id uuid,
  p_nuevo_estado text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  estado_actual text;
  estado_destino_id smallint;
  vendedor_asignado uuid;
  siguiente text;
  linea record;
begin
  if not public.tiene_rol(array['vendedor']) then
    raise exception 'Solo una cuenta vendedora activa puede actualizar pedidos';
  end if;

  select e.nombre, p.vendedor_id into estado_actual, vendedor_asignado
  from public.pedidos p
  join public.estados_pedido e on e.id = p.estado_id
  where p.id = p_pedido_id
  for update of p;

  if not found then raise exception 'El pedido no existe'; end if;
  if vendedor_asignado is distinct from auth.uid() then
    raise exception 'Este pedido no está asignado a tu cuenta';
  end if;
  -- Reintentos de sincronización y operaciones ya completadas no duplican
  -- cambios ni movimientos de existencia.
  if estado_actual = p_nuevo_estado then return; end if;
  if p_nuevo_estado = 'cancelado' then
    if estado_actual in ('entregado','cancelado') then raise exception 'El pedido ya está en un estado final'; end if;
    if exists(select 1 from public.pagos where pedido_id=p_pedido_id and estado='registrado') then
      raise exception 'No se puede cancelar un pedido con un pago registrado';
    end if;
    select id into estado_destino_id from public.estados_pedido where nombre='cancelado';
    if estado_destino_id is null then raise exception 'Estado de pedido desconocido'; end if;
    for linea in
      select producto_publicado_id,cantidad from public.detalles_pedido
      where pedido_id=p_pedido_id order by producto_publicado_id
    loop
      update public.productos_publicados
      set stock_disponible=least(stock_inicial,stock_disponible+linea.cantidad)
      where id=linea.producto_publicado_id;
    end loop;
  else
  siguiente := case estado_actual
    when 'pendiente' then 'confirmado'
    when 'confirmado' then 'en_preparacion'
    when 'en_preparacion' then 'listo_para_retirar'
    else null
  end;
  if siguiente is null or p_nuevo_estado is distinct from siguiente then
    raise exception 'Transición no permitida: desde % solo se puede avanzar a %', estado_actual, coalesce(siguiente, 'ninguno');
  end if;

  select id into estado_destino_id from public.estados_pedido where nombre = p_nuevo_estado;
  if estado_destino_id is null then raise exception 'Estado de pedido desconocido'; end if;
  end if;

  update public.pedidos set estado_id = estado_destino_id, actualizado_en = now()
  where id = p_pedido_id;

  insert into public.historial_pedido(pedido_id, estado_anterior_id, estado_nuevo_id, cambiado_por, comentario)
  select p_pedido_id, anterior.id, estado_destino_id, auth.uid(),
         case when p_nuevo_estado='cancelado' then 'Pedido cancelado por el vendedor asignado' else 'Estado actualizado por el vendedor asignado' end
  from public.estados_pedido anterior where anterior.nombre = estado_actual;

  insert into public.registros_auditoria(usuario_id, accion, tabla, registro_id, detalles)
  values (auth.uid(), 'vendedor_avanzar_pedido', 'pedidos', p_pedido_id,
          jsonb_build_object('anterior', estado_actual, 'nuevo', p_nuevo_estado));
end;
$$;

revoke all on function public.vendedor_avanzar_pedido(uuid, text) from public;
grant execute on function public.vendedor_avanzar_pedido(uuid, text) to authenticated;

-- El pedido queda "listo_para_retirar" hasta registrar el pago. El pago exacto
-- genera recibo y cierra el pedido en una sola transacción (sin IVA).
create or replace function public.vendedor_registrar_pago(
  p_pedido_id uuid, p_tipo_pago_id smallint, p_referencia text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  monto_total numeric(14,2);
  nombre_estado text;
  tipo text;
  nuevo_pago uuid;
  estado_entregado smallint;
  estado_listo smallint;
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede registrar pagos'; end if;
  select ep.nombre into nombre_estado from public.pedidos p join public.estados_pedido ep on ep.id=p.estado_id
    where p.id=p_pedido_id and p.vendedor_id=auth.uid() for update of p;
  if not found then raise exception 'El pedido no existe o no está asignado a tu cuenta'; end if;
  if nombre_estado <> 'listo_para_retirar' then raise exception 'El pago solo se registra cuando el pedido está listo para retirar'; end if;
  if exists(select 1 from public.pagos where pedido_id=p_pedido_id and estado='registrado') then raise exception 'Este pedido ya tiene un pago registrado'; end if;
  select total into monto_total from public.totales_pedido where pedido_id=p_pedido_id;
  if monto_total is null or monto_total <= 0 then raise exception 'El pedido no tiene un total válido'; end if;
  select nombre into tipo from public.tipos_pago where id=p_tipo_pago_id and activo;
  if tipo is null then raise exception 'El método de pago no está activo'; end if;
  insert into public.pagos(pedido_id,tipo_pago_id,registrado_por,monto,referencia)
    values(p_pedido_id,p_tipo_pago_id,auth.uid(),monto_total,nullif(trim(p_referencia),'')) returning id into nuevo_pago;
  insert into public.recibos(pago_id,folio) values(nuevo_pago,'RASSA-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(nuevo_pago::text,'-',''),1,8)));
  select id into estado_entregado from public.estados_pedido where nombre='entregado';
  select id into estado_listo from public.estados_pedido where nombre='listo_para_retirar';
  update public.pedidos set estado_id=estado_entregado,actualizado_en=now() where id=p_pedido_id;
  insert into public.historial_pedido(pedido_id,estado_anterior_id,estado_nuevo_id,cambiado_por,comentario)
    values(p_pedido_id,estado_listo,estado_entregado,auth.uid(),'Pago registrado por el vendedor; recibo generado');
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_registrar_pago','pagos',nuevo_pago,jsonb_build_object('pedido_id',p_pedido_id,'monto',monto_total,'metodo',tipo));
  return nuevo_pago;
end; $$;
revoke all on function public.vendedor_registrar_pago(uuid,smallint,text) from public;
grant execute on function public.vendedor_registrar_pago(uuid,smallint,text) to authenticated;

-- Un solo corte por vendedor y día local evita contar los mismos pagos varias veces.
alter table public.cortes_caja add column if not exists fecha_corte date;
update public.cortes_caja
set fecha_corte=(abierto_en at time zone 'America/Mazatlan')::date
where fecha_corte is null;
alter table public.cortes_caja alter column fecha_corte set not null;
create unique index if not exists cortes_caja_vendedor_fecha_uq
  on public.cortes_caja(abierto_por,fecha_corte);

create or replace function public.vendedor_abrir_corte_caja()
returns uuid language plpgsql security definer set search_path = '' as $$
declare nuevo uuid; teorico numeric(12,2); fecha_operacion date;
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede abrir caja'; end if;
  fecha_operacion := (now() at time zone 'America/Mazatlan')::date;
  perform 1 from public.perfiles where id=auth.uid() for update;
  if exists(select 1 from public.cortes_caja where abierto_por=auth.uid() and fecha_corte=fecha_operacion) then raise exception 'Ya existe un corte de caja para hoy'; end if;
  select coalesce(sum(pg.monto),0)::numeric(12,2) into teorico
    from public.pagos pg join public.tipos_pago tp on tp.id=pg.tipo_pago_id
    where pg.registrado_por=auth.uid() and pg.estado='registrado' and tp.nombre='efectivo'
      and pg.creado_en >= (fecha_operacion::timestamp at time zone 'America/Mazatlan')
      and pg.creado_en < ((fecha_operacion+1)::timestamp at time zone 'America/Mazatlan');
  insert into public.cortes_caja(abierto_por,monto_teorico,fecha_corte) values(auth.uid(),teorico,fecha_operacion) returning id into nuevo;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_abrir_corte','cortes_caja',nuevo,jsonb_build_object('monto_teorico',teorico));
  return nuevo;
end; $$;
revoke all on function public.vendedor_abrir_corte_caja() from public;
grant execute on function public.vendedor_abrir_corte_caja() to authenticated;

create or replace function public.vendedor_cerrar_corte_caja(p_corte_id uuid,p_monto_real numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare teorico numeric(12,2);
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede cerrar caja'; end if;
  if p_monto_real is null or p_monto_real<0 or p_monto_real<>round(p_monto_real,2) then raise exception 'El monto real debe ser válido y tener máximo dos decimales'; end if;
  select monto_teorico into teorico from public.cortes_caja where id=p_corte_id and abierto_por=auth.uid() and estado='abierto' for update;
  if not found then raise exception 'La caja no está abierta en tu cuenta'; end if;
  update public.cortes_caja set monto_real=p_monto_real,estado=case when teorico=p_monto_real then 'cuadrado' else 'cerrado' end,
    cerrado_por=auth.uid(),cerrado_en=now() where id=p_corte_id;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_cerrar_corte','cortes_caja',p_corte_id,jsonb_build_object('monto_teorico',teorico,'monto_real',p_monto_real,'diferencia',p_monto_real-teorico));
end; $$;
revoke all on function public.vendedor_cerrar_corte_caja(uuid,numeric) from public;
grant execute on function public.vendedor_cerrar_corte_caja(uuid,numeric) to authenticated;

create or replace function public.vendedor_registrar_merma(
  p_producto_publicado_id uuid,p_decision_id smallint,p_cantidad numeric,p_motivo text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare disponible numeric(12,3); nuevo uuid;
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede registrar mermas'; end if;
  if p_cantidad is null or p_cantidad<=0 or p_cantidad<>round(p_cantidad,3) or length(trim(coalesce(p_motivo,'')))=0 then raise exception 'Indica una cantidad válida y un motivo'; end if;
  if not exists(select 1 from public.detalles_pedido d join public.pedidos p on p.id=d.pedido_id where p.vendedor_id=auth.uid() and p.estado_id in (select id from public.estados_pedido where nombre not in ('entregado','cancelado')) and d.producto_publicado_id=p_producto_publicado_id) then
    raise exception 'El producto no pertenece a uno de tus pedidos activos';
  end if;
  select stock_disponible into disponible from public.productos_publicados where id=p_producto_publicado_id and activo for update;
  if not found then raise exception 'El producto ya no está activo'; end if;
  if p_cantidad>disponible then raise exception 'La cantidad supera el stock disponible (%)',disponible; end if;
  if not exists(select 1 from public.decisiones_merma where id=p_decision_id) then raise exception 'Decisión de merma desconocida'; end if;
  update public.productos_publicados set stock_disponible=stock_disponible-p_cantidad where id=p_producto_publicado_id;
  insert into public.mermas(producto_publicado_id,registrado_por,decision_id,cantidad,motivo)
    values(p_producto_publicado_id,auth.uid(),p_decision_id,p_cantidad,trim(p_motivo)) returning id into nuevo;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_registrar_merma','mermas',nuevo,jsonb_build_object('producto_publicado_id',p_producto_publicado_id,'cantidad',p_cantidad));
  return nuevo;
end; $$;
revoke all on function public.vendedor_registrar_merma(uuid,smallint,numeric,text) from public;
grant execute on function public.vendedor_registrar_merma(uuid,smallint,numeric,text) to authenticated;

-- Recolecciones: la tabla existente asocia el evento con agricultor; agregamos
-- quién lo programó para delimitar al vendedor responsable sin duplicar la cita.
alter table public.recolecciones add column if not exists agendado_por uuid references public.perfiles(id) on delete set null;
create unique index if not exists recoleccion_agricultor_fecha_activa_uq
  on public.recolecciones(agricultor_id,fecha) where estado <> 'cancelada';
drop policy if exists recoleccion_staff_read on public.recolecciones;
create policy recoleccion_staff_read on public.recolecciones for select to authenticated
  using (agricultor_id=(select auth.uid()) or agendado_por=(select auth.uid()) or public.tiene_rol(array['administrador']));
drop policy if exists recoleccion_staff_write on public.recolecciones;
create policy recoleccion_staff_write on public.recolecciones for all to authenticated
  using (public.tiene_rol(array['administrador'])) with check (public.tiene_rol(array['administrador']));

create or replace function public.vendedor_listar_agricultores()
returns table(id uuid,nombres text,apellido_paterno text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede consultar agricultores'; end if;
  return query select p.id,p.nombres,p.apellido_paterno from public.perfiles p join public.roles r on r.id=p.rol_id
    where p.activo and r.nombre='agricultor' order by p.nombres,p.apellido_paterno;
end; $$;
revoke all on function public.vendedor_listar_agricultores() from public;
grant execute on function public.vendedor_listar_agricultores() to authenticated;

create or replace function public.vendedor_agendar_recoleccion(
  p_agricultor_id uuid,p_fecha date,p_hora_inicio time,p_hora_fin time,p_comentarios text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare nuevo uuid;
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede programar recolecciones'; end if;
  if p_fecha is null or p_fecha<current_date then raise exception 'La fecha debe ser hoy o posterior'; end if;
  if (p_hora_inicio is null)<>(p_hora_fin is null) or (p_hora_inicio is not null and p_hora_fin<=p_hora_inicio) then raise exception 'Indica un rango horario válido'; end if;
  if length(trim(coalesce(p_comentarios,'')))>1000 then raise exception 'Los comentarios no pueden superar 1000 caracteres'; end if;
  if not exists(select 1 from public.perfiles p join public.roles r on r.id=p.rol_id where p.id=p_agricultor_id and p.activo and r.nombre='agricultor') then raise exception 'El agricultor no existe o está inactivo'; end if;
  insert into public.recolecciones(agricultor_id,fecha,hora_inicio,hora_fin,comentarios,agendado_por)
    values(p_agricultor_id,p_fecha,p_hora_inicio,p_hora_fin,nullif(trim(p_comentarios),''),auth.uid()) returning id into nuevo;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_agendar_recoleccion','recolecciones',nuevo,jsonb_build_object('agricultor_id',p_agricultor_id,'fecha',p_fecha));
  return nuevo;
exception when unique_violation then raise exception 'Ese agricultor ya tiene una recolección activa para esa fecha';
end; $$;
revoke all on function public.vendedor_agendar_recoleccion(uuid,date,time,time,text) from public;
grant execute on function public.vendedor_agendar_recoleccion(uuid,date,time,time,text) to authenticated;

create or replace function public.vendedor_editar_recoleccion(
  p_id uuid,p_agricultor_id uuid,p_fecha date,p_hora_inicio time,p_hora_fin time,p_comentarios text default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede editar recolecciones'; end if;
  perform 1 from public.recolecciones where id=p_id and agendado_por=auth.uid() and estado='pendiente' for update;
  if not found then raise exception 'La recolección no existe, no está asignada a tu cuenta o ya inició'; end if;
  if p_fecha is null or p_fecha<(now() at time zone 'America/Mazatlan')::date then raise exception 'La fecha debe ser hoy o posterior'; end if;
  if (p_hora_inicio is null)<>(p_hora_fin is null) or (p_hora_inicio is not null and p_hora_fin<=p_hora_inicio) then raise exception 'Indica un rango horario válido'; end if;
  if length(trim(coalesce(p_comentarios,'')))>1000 then raise exception 'Los comentarios no pueden superar 1000 caracteres'; end if;
  if not exists(select 1 from public.perfiles p join public.roles r on r.id=p.rol_id where p.id=p_agricultor_id and p.activo and r.nombre='agricultor') then raise exception 'El agricultor no existe o está inactivo'; end if;
  update public.recolecciones set agricultor_id=p_agricultor_id,fecha=p_fecha,hora_inicio=p_hora_inicio,hora_fin=p_hora_fin,
    comentarios=nullif(trim(p_comentarios),'') where id=p_id;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_editar_recoleccion','recolecciones',p_id,jsonb_build_object('agricultor_id',p_agricultor_id,'fecha',p_fecha));
exception when unique_violation then raise exception 'Ese agricultor ya tiene una recolección activa para esa fecha';
end; $$;
revoke all on function public.vendedor_editar_recoleccion(uuid,uuid,date,time,time,text) from public;
grant execute on function public.vendedor_editar_recoleccion(uuid,uuid,date,time,time,text) to authenticated;

create or replace function public.vendedor_cambiar_estado_recoleccion(p_id uuid,p_estado text)
returns void language plpgsql security definer set search_path = '' as $$
declare actual text;
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede actualizar recolecciones'; end if;
  select estado into actual from public.recolecciones where id=p_id and agendado_por=auth.uid() for update;
  if not found then raise exception 'No encontré esa recolección en tu agenda'; end if;
  if not ((actual='pendiente' and p_estado in ('en_ruta','cancelada')) or (actual='en_ruta' and p_estado in ('recolectada','cancelada'))) then raise exception 'Transición de estado no permitida'; end if;
  update public.recolecciones set estado=p_estado where id=p_id;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_cambiar_estado_recoleccion','recolecciones',p_id,jsonb_build_object('anterior',actual,'nuevo',p_estado));
end; $$;
revoke all on function public.vendedor_cambiar_estado_recoleccion(uuid,text) from public;
grant execute on function public.vendedor_cambiar_estado_recoleccion(uuid,text) to authenticated;

-- Consultas de pagos, caja y mermas siguen limitadas al vendedor propietario.
drop policy if exists cortes_admin_vendedor on public.cortes_caja;
create policy cortes_admin_vendedor on public.cortes_caja for select to authenticated
  using (public.tiene_rol(array['administrador']) or abierto_por=(select auth.uid()));

drop policy if exists mermas_staff_read on public.mermas;
create policy mermas_staff_read on public.mermas for select to authenticated
  using (public.tiene_rol(array['administrador']) or registrado_por=(select auth.uid()) or exists(
    select 1 from public.productos_publicados pp join public.publicaciones_semanales ps on ps.id=pp.publicacion_id
    where pp.id=producto_publicado_id and ps.agricultor_id=(select auth.uid())));

-- Los vendedores solo pueden escribir mensajes en conversaciones donde ya sean
-- integrantes. La incorporación de participantes queda en manos del administrador.
drop policy if exists integrantes_conversacion_create on public.integrantes_conversacion;
create policy integrantes_conversacion_create on public.integrantes_conversacion for insert to authenticated
  with check (public.tiene_rol(array['administrador']));

-- Ubicación de recolecciones, consulta segura a Postalia y chat en tiempo real.
-- Aplicar una vez en Supabase SQL Editor después de seller_workflows_supabase.sql.

alter table public.recolecciones
  add column if not exists codigo_postal text,
  add column if not exists estado_ubicacion text,
  add column if not exists municipio text,
  add column if not exists localidad text,
  add column if not exists domicilio_recoleccion text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'recolecciones_cp_formato_chk') then
    alter table public.recolecciones add constraint recolecciones_cp_formato_chk
      check (codigo_postal is null or codigo_postal ~ '^[0-9]{5}$');
  end if;
end $$;

-- Las versiones con ubicación sustituyen los RPC anteriores. Se revocan los
-- antiguos para impedir que clientes desactualizados omitan la dirección.
revoke all on function public.vendedor_agendar_recoleccion(uuid,date,time,time,text) from public, authenticated;
revoke all on function public.vendedor_editar_recoleccion(uuid,uuid,date,time,time,text) from public, authenticated;

create or replace function public.vendedor_agendar_recoleccion(
  p_agricultor_id uuid,p_fecha date,p_hora_inicio time,p_hora_fin time,p_comentarios text,
  p_codigo_postal text,p_estado_ubicacion text,p_municipio text,p_localidad text,p_domicilio text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare nuevo uuid;
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede programar recolecciones'; end if;
  if p_fecha is null or p_fecha<(now() at time zone 'America/Mazatlan')::date then raise exception 'La fecha debe ser hoy o posterior'; end if;
  if (p_hora_inicio is null)<>(p_hora_fin is null) or (p_hora_inicio is not null and p_hora_fin<=p_hora_inicio) then raise exception 'Indica un rango horario válido'; end if;
  if length(trim(coalesce(p_comentarios,'')))>1000 then raise exception 'Los comentarios no pueden superar 1000 caracteres'; end if;
  if coalesce(p_codigo_postal,'') !~ '^[0-9]{5}$' or length(trim(coalesce(p_estado_ubicacion,'')))=0 or length(trim(coalesce(p_municipio,'')))=0 or length(trim(coalesce(p_localidad,'')))=0 then
    raise exception 'Consulta el código postal y selecciona una localidad';
  end if;
  if length(trim(coalesce(p_domicilio,'')))<5 or length(trim(p_domicilio))>250 then raise exception 'Indica un domicilio válido (5 a 250 caracteres)'; end if;
  if not exists(select 1 from public.perfiles p join public.roles r on r.id=p.rol_id where p.id=p_agricultor_id and p.activo and r.nombre='agricultor') then raise exception 'El agricultor no existe o está inactivo'; end if;
  insert into public.recolecciones(agricultor_id,fecha,hora_inicio,hora_fin,comentarios,agendado_por,codigo_postal,estado_ubicacion,municipio,localidad,domicilio_recoleccion)
    values(p_agricultor_id,p_fecha,p_hora_inicio,p_hora_fin,nullif(trim(p_comentarios),''),auth.uid(),trim(p_codigo_postal),trim(p_estado_ubicacion),trim(p_municipio),trim(p_localidad),trim(p_domicilio)) returning id into nuevo;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_agendar_recoleccion','recolecciones',nuevo,jsonb_build_object('agricultor_id',p_agricultor_id,'fecha',p_fecha,'codigo_postal',p_codigo_postal));
  return nuevo;
exception when unique_violation then raise exception 'Ese agricultor ya tiene una recolección activa para esa fecha';
end; $$;
revoke all on function public.vendedor_agendar_recoleccion(uuid,date,time,time,text,text,text,text,text,text) from public;
grant execute on function public.vendedor_agendar_recoleccion(uuid,date,time,time,text,text,text,text,text,text) to authenticated;

create or replace function public.vendedor_editar_recoleccion(
  p_id uuid,p_agricultor_id uuid,p_fecha date,p_hora_inicio time,p_hora_fin time,p_comentarios text,
  p_codigo_postal text,p_estado_ubicacion text,p_municipio text,p_localidad text,p_domicilio text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.tiene_rol(array['vendedor']) then raise exception 'Solo un vendedor activo puede editar recolecciones'; end if;
  perform 1 from public.recolecciones where id=p_id and agendado_por=auth.uid() and estado='pendiente' for update;
  if not found then raise exception 'La recolección no existe, no está asignada a tu cuenta o ya inició'; end if;
  if p_fecha is null or p_fecha<(now() at time zone 'America/Mazatlan')::date then raise exception 'La fecha debe ser hoy o posterior'; end if;
  if (p_hora_inicio is null)<>(p_hora_fin is null) or (p_hora_inicio is not null and p_hora_fin<=p_hora_inicio) then raise exception 'Indica un rango horario válido'; end if;
  if length(trim(coalesce(p_comentarios,'')))>1000 then raise exception 'Los comentarios no pueden superar 1000 caracteres'; end if;
  if coalesce(p_codigo_postal,'') !~ '^[0-9]{5}$' or length(trim(coalesce(p_estado_ubicacion,'')))=0 or length(trim(coalesce(p_municipio,'')))=0 or length(trim(coalesce(p_localidad,'')))=0 then raise exception 'Consulta el código postal y selecciona una localidad'; end if;
  if length(trim(coalesce(p_domicilio,'')))<5 or length(trim(p_domicilio))>250 then raise exception 'Indica un domicilio válido (5 a 250 caracteres)'; end if;
  if not exists(select 1 from public.perfiles p join public.roles r on r.id=p.rol_id where p.id=p_agricultor_id and p.activo and r.nombre='agricultor') then raise exception 'El agricultor no existe o está inactivo'; end if;
  update public.recolecciones set agricultor_id=p_agricultor_id,fecha=p_fecha,hora_inicio=p_hora_inicio,hora_fin=p_hora_fin,
    comentarios=nullif(trim(p_comentarios),''),codigo_postal=trim(p_codigo_postal),estado_ubicacion=trim(p_estado_ubicacion),municipio=trim(p_municipio),
    localidad=trim(p_localidad),domicilio_recoleccion=trim(p_domicilio) where id=p_id;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_editar_recoleccion','recolecciones',p_id,jsonb_build_object('agricultor_id',p_agricultor_id,'fecha',p_fecha));
end; $$;
revoke all on function public.vendedor_editar_recoleccion(uuid,uuid,date,time,time,text,text,text,text,text,text) from public;
grant execute on function public.vendedor_editar_recoleccion(uuid,uuid,date,time,time,text,text,text,text,text,text) to authenticated;

-- Realtime requiere publicación explícita. Las políticas RLS existentes limitan
-- qué filas puede leer cada integrante de una conversación.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='mensajes') then
      alter publication supabase_realtime add table public.mensajes;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='adjuntos_mensaje') then
      alter publication supabase_realtime add table public.adjuntos_mensaje;
    end if;
  end if;
end $$;
