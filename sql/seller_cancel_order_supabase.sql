-- Actualiza la RPC del vendedor para permitir cancelar pedidos no entregados,
-- restaurar su stock y evitar que se marque entregado sin registrar pago.
-- Ejecutar en proyectos que ya aplicaron sql/seller_workflows_supabase.sql.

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
    select id into estado_destino_id from public.estados_pedido where nombre=p_nuevo_estado;
    if estado_destino_id is null then raise exception 'Estado de pedido desconocido'; end if;
  end if;

  update public.pedidos set estado_id=estado_destino_id, actualizado_en=now()
  where id=p_pedido_id;

  insert into public.historial_pedido(pedido_id,estado_anterior_id,estado_nuevo_id,cambiado_por,comentario)
  select p_pedido_id,anterior.id,estado_destino_id,auth.uid(),
    case when p_nuevo_estado='cancelado' then 'Pedido cancelado por el vendedor asignado' else 'Estado actualizado por el vendedor asignado' end
  from public.estados_pedido anterior where anterior.nombre=estado_actual;

  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
  values(auth.uid(),'vendedor_avanzar_pedido','pedidos',p_pedido_id,
    jsonb_build_object('anterior',estado_actual,'nuevo',p_nuevo_estado));
end;
$$;

revoke all on function public.vendedor_avanzar_pedido(uuid,text) from public;
grant execute on function public.vendedor_avanzar_pedido(uuid,text) to authenticated;
