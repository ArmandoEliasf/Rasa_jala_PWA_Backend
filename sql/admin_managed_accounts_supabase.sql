-- Rassa JALA · Altas administradas y cambio obligatorio de contraseña
-- Ejecutar en Supabase SQL Editor después de supabase_rassa.sql.
-- Las cuentas deben crearse desde la función Edge admin-users con la marca
-- rassa_created_by_admin en app_metadata. El trigger rechaza altas públicas.

alter table public.perfiles add column if not exists debe_cambiar_password boolean not null default false;

create or replace function public.crear_perfil_comprador()
returns trigger language plpgsql security definer set search_path = '' as $$
declare nuevo_rol smallint; nombre_rol text;
begin
  if coalesce(new.raw_app_meta_data->>'rassa_created_by_admin','false') <> 'true' then
    raise exception 'El registro está cerrado. Solicita al administrador que cree tu cuenta.';
  end if;
  nombre_rol := coalesce(nullif(new.raw_user_meta_data->>'rol_publico',''), 'comprador');
  if nombre_rol not in ('comprador','vendedor') then
    nombre_rol := 'comprador';
  end if;
  select id into nuevo_rol from public.roles where nombre=nombre_rol;
  if nuevo_rol is null then raise exception 'No se encontró el rol inicial de la cuenta'; end if;
  insert into public.perfiles(id,rol_id,nombres,apellido_paterno,apellido_materno,telefono,domicilio)
  values(new.id,nuevo_rol,
    coalesce(nullif(new.raw_user_meta_data->>'nombres',''),'Pendiente'),
    coalesce(nullif(new.raw_user_meta_data->>'apellido_paterno',''),'Pendiente'),
    nullif(new.raw_user_meta_data->>'apellido_materno',''),
    nullif(new.raw_user_meta_data->>'telefono',''),
    nullif(new.raw_user_meta_data->>'domicilio',''));
  return new;
end;
$$;
revoke all on function public.crear_perfil_comprador() from public, anon, authenticated;

-- Las políticas que dependen de tiene_rol dejan sin acceso a la aplicación a
-- las sesiones con contraseña temporal hasta que la Edge Function quite la marca.
create or replace function public.tiene_rol(roles_permitidos text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p join public.roles r on r.id=p.rol_id
    where p.id=(select auth.uid()) and p.activo and not p.debe_cambiar_password and r.nombre=any(roles_permitidos)
  );
$$;
revoke all on function public.tiene_rol(text[]) from public;
grant execute on function public.tiene_rol(text[]) to authenticated;

create or replace function public.es_integrante(conversacion uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.integrantes_conversacion i join public.perfiles p on p.id=i.usuario_id
    where i.conversacion_id=conversacion and i.usuario_id=(select auth.uid()) and not p.debe_cambiar_password
  );
$$;
revoke all on function public.es_integrante(uuid) from public;
grant execute on function public.es_integrante(uuid) to authenticated;

create or replace function public.proteger_cambio_password_temporal()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.debe_cambiar_password is distinct from old.debe_cambiar_password
     and coalesce(auth.role(),'') not in ('service_role','supabase_admin')
     and current_user not in ('postgres','supabase_admin')
     and not public.tiene_rol(array['administrador']) then
    raise exception 'Solo el administrador puede cambiar el estado de contraseña temporal';
  end if;
  return new;
end;
$$;
drop trigger if exists perfiles_proteger_password_temporal on public.perfiles;
create trigger perfiles_proteger_password_temporal before update of debe_cambiar_password on public.perfiles
for each row execute function public.proteger_cambio_password_temporal();

