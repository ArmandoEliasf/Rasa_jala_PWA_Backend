-- Permite al vendedor editar fecha, horario, agricultor y comentarios mientras
-- la recolección siga pendiente y pertenezca a su agenda.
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
