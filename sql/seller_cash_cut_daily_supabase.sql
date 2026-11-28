-- Conserva la regla del backend anterior: un corte por vendedor y día local.
-- También evita duplicar en varios cortes los pagos en efectivo del mismo día.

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
  if exists(select 1 from public.cortes_caja where abierto_por=auth.uid() and fecha_corte=fecha_operacion) then
    raise exception 'Ya existe un corte de caja para hoy';
  end if;
  select coalesce(sum(pg.monto),0)::numeric(12,2) into teorico
    from public.pagos pg join public.tipos_pago tp on tp.id=pg.tipo_pago_id
    where pg.registrado_por=auth.uid() and pg.estado='registrado' and tp.nombre='efectivo'
      and pg.creado_en >= (fecha_operacion::timestamp at time zone 'America/Mazatlan')
      and pg.creado_en < ((fecha_operacion+1)::timestamp at time zone 'America/Mazatlan');
  insert into public.cortes_caja(abierto_por,monto_teorico,fecha_corte)
    values(auth.uid(),teorico,fecha_operacion) returning id into nuevo;
  insert into public.registros_auditoria(usuario_id,accion,tabla,registro_id,detalles)
    values(auth.uid(),'vendedor_abrir_corte','cortes_caja',nuevo,jsonb_build_object('monto_teorico',teorico,'fecha_corte',fecha_operacion));
  return nuevo;
end;
$$;
revoke all on function public.vendedor_abrir_corte_caja() from public;
grant execute on function public.vendedor_abrir_corte_caja() to authenticated;
