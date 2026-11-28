-- Corrige el alias usado al comparar campos en registrar_cambio_admin().
-- El alias correcto es `fields`; `keys.key` provocaba que toda actualización
-- de perfiles y otras tablas auditadas fallara con missing FROM-clause.
create or replace function public.registrar_cambio_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nuevo jsonb := '{}'::jsonb;
  anterior jsonb := '{}'::jsonb;
  id_texto text;
  id_registro uuid;
  campos text[];
  operacion text := lower(tg_op);
begin
  if tg_op <> 'DELETE' then nuevo := to_jsonb(new); end if;
  if tg_op <> 'INSERT' then anterior := to_jsonb(old); end if;
  id_texto := coalesce(nuevo->>'id', nuevo->>'familia_id', nuevo->>'comprador_id', nuevo->>'conversacion_id',
                       anterior->>'id', anterior->>'familia_id', anterior->>'comprador_id', anterior->>'conversacion_id');
  if id_texto is not null then id_registro := id_texto::uuid; end if;

  if tg_op = 'INSERT' then
    select coalesce(array_agg(fields.field_name order by fields.field_name), array[]::text[]) into campos
    from jsonb_object_keys(nuevo) as fields(field_name);
  elsif tg_op = 'DELETE' then
    select coalesce(array_agg(fields.field_name order by fields.field_name), array[]::text[]) into campos
    from jsonb_object_keys(anterior) as fields(field_name);
  else
    select coalesce(array_agg(fields.field_name order by fields.field_name), array[]::text[]) into campos
    from (
      select jsonb_object_keys(nuevo) as field_name
      union
      select jsonb_object_keys(anterior) as field_name
    ) as fields
    where nuevo->fields.field_name is distinct from anterior->fields.field_name;
  end if;

  insert into public.registros_auditoria(usuario_id, accion, tabla, registro_id, detalles)
  values (auth.uid(), operacion || '_' || tg_table_name, tg_table_name, id_registro,
          jsonb_build_object('campos', campos,
            'usuario_relacionado', coalesce(nuevo->>'usuario_id', anterior->>'usuario_id')));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.registrar_cambio_admin() from public;
