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
