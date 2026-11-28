-- Corrige las altas administradas: Supabase Auth ejecuta el trigger antes de
-- que app_metadata esté disponible. La Edge Function crea una autorización
-- efímera de un solo uso, visible solo para service_role y el trigger.

create table if not exists public.altas_admin_pendientes (
  email text primary key,
  token text not null,
  creado_en timestamptz not null default now()
);

revoke all on table public.altas_admin_pendientes from public, anon, authenticated;
grant select, insert, update, delete on table public.altas_admin_pendientes to service_role;

create or replace function public.crear_perfil_comprador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuevo_rol smallint;
  nombre_rol text;
  email_autorizado text;
begin
  delete from public.altas_admin_pendientes a
  where a.email = new.email
    and a.token = coalesce(new.raw_user_meta_data->>'rassa_admin_creation_token', '')
  returning a.email into email_autorizado;

  if email_autorizado is null then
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
