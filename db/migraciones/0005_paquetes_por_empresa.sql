-- 0005 · Paquetes (modulos) por empresa — SOLO DEMO por ahora
-- empresas.paquetes: lista de paquetes activos. NULL = los de por defecto (nucleo + prestamos).
-- Solo el dueno de la plataforma (servidor, service role) crea empresas o cambia sus paquetes.

alter table empresas add column if not exists paquetes text[];

alter table empresas drop constraint if exists empresas_paquetes_validos;
alter table empresas add constraint empresas_paquetes_validos check (
  paquetes is null or (
    'nucleo' = any(paquetes)
    and paquetes <@ array['nucleo','prestamos','tenencia','segmentacion']::text[]
  )
);

-- Alta de empresa completa: organizacion + empresa + roles base + primer administrador.
create or replace function crear_empresa(p_nombre text, p_slug text, p_paquetes text[], p_admin uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  v_org uuid;
  v_emp uuid;
begin
  if btrim(coalesce(p_nombre, '')) = '' or char_length(p_nombre) > 80 then
    raise exception 'Nombre de empresa invalido';
  end if;
  if p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug) > 40 then
    raise exception 'Codigo de empresa invalido';
  end if;

  insert into organizaciones (nombre, slug) values (btrim(p_nombre), 'org-' || p_slug) returning id into v_org;
  insert into empresas (nombre, slug, organizacion_id, paquetes)
  values (btrim(p_nombre), p_slug, v_org, p_paquetes) returning id into v_emp;

  perform crear_roles_base(v_emp);
  insert into usuarios_empresas (usuario_id, empresa_id, rol) values (p_admin, v_emp, 'admin');
  return v_emp;
end $$;

revoke all on function crear_empresa(text, text, text[], uuid) from public, anon, authenticated;
