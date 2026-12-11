-- Migracion 0008: modo DEMO / PRODUCCION por local (tienda).
-- Estado: SOLO DEMO (tgrhvulycllolrvenowu). NO aplicar en produccion sin aprobacion de Kevin.
-- Reglas:
--  * Todo local nuevo nace en 'demo'. Solo se pasa a 'produccion' llamando pasar_a_produccion().
--  * La app no puede escribir `modo` directo (ni al crear ni al editar).
--  * En demo se configura y se prueba todo, pero NO se emiten comprobantes reales: siguiente_correlativo() lo rechaza.
--  * Para pasar a produccion hacen falta los campos SUNAT del local, una caja activa y una serie activa.
--  * El paso es de un solo sentido desde la app (volver a demo solo lo hace el servidor).
-- Los locales que ya existen (empresas en uso) quedan en 'produccion' para no cambiar su comportamiento.
-- Depende de 0003 y 0007.
-- Reversion: alter table locales drop column modo, drop column direccion_fiscal, drop column ubigeo,
--            drop column codigo_anexo, drop column modo_cambiado_en, drop column modo_cambiado_por;
--            drop function pasar_a_produccion(uuid), forzar_modo_demo(); y restaurar siguiente_correlativo (0007).

begin;

alter table locales add column if not exists modo text not null default 'produccion'
  check (modo in ('demo','produccion'));
alter table locales alter column modo set default 'demo';

alter table locales add column if not exists direccion_fiscal text;
alter table locales add column if not exists ubigeo text check (ubigeo is null or ubigeo ~ '^[0-9]{6}$');
alter table locales add column if not exists codigo_anexo text not null default '0000' check (codigo_anexo ~ '^[0-9]{4}$');
alter table locales add column if not exists modo_cambiado_en timestamptz;
alter table locales add column if not exists modo_cambiado_por uuid references auth.users(id);

-- La app nunca crea un local ya en produccion
create or replace function forzar_modo_demo() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.modo := 'demo';
  end if;
  return new;
end $$;

drop trigger if exists locales_modo_demo on locales;
create trigger locales_modo_demo before insert on locales for each row execute function forzar_modo_demo();

-- La app solo edita estos campos de un local (modo y auditoria del cambio quedan fuera)
revoke update on locales from authenticated;
grant update (nombre, codigo, activo, direccion_fiscal, ubigeo, codigo_anexo) on locales to authenticated;

-- Pasar a produccion: valida requisitos y deja registro de quien y cuando
create or replace function pasar_a_produccion(p_local uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  l locales%rowtype;
  faltan text[] := '{}';
begin
  select * into l from locales where id = p_local for update;
  if not found then raise exception 'Local no encontrado'; end if;
  if not tiene_permiso(l.empresa_id, 'configuracion.editar', l.id) then
    raise exception 'Sin permiso para pasar este local a produccion';
  end if;
  if l.modo = 'produccion' then return; end if;

  if coalesce(btrim(l.direccion_fiscal), '') = '' then faltan := array_append(faltan, 'direccion fiscal'); end if;
  if l.ubigeo is null then faltan := array_append(faltan, 'ubigeo'); end if;
  if not exists (select 1 from cajas c where c.local_id = l.id and c.activo) then faltan := array_append(faltan, 'una caja activa'); end if;
  if not exists (select 1 from series_comprobante s where s.local_id = l.id and s.activo) then faltan := array_append(faltan, 'una serie de comprobantes activa'); end if;

  if array_length(faltan, 1) is not null then
    raise exception 'Faltan datos para pasar a produccion: %', array_to_string(faltan, ', ');
  end if;

  update locales set modo = 'produccion', modo_cambiado_en = now(), modo_cambiado_por = auth.uid() where id = l.id;
end $$;

revoke all on function pasar_a_produccion(uuid) from public, anon;
grant execute on function pasar_a_produccion(uuid) to authenticated;

-- En demo no se emiten comprobantes reales
create or replace function siguiente_correlativo(p_serie uuid)
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare
  s series_comprobante%rowtype;
  l locales%rowtype;
  v bigint;
begin
  select * into s from series_comprobante where id = p_serie and activo for update;
  if not found then raise exception 'Serie no encontrada o inactiva'; end if;
  if not (es_miembro_local(s.local_id) and tiene_permiso(s.empresa_id, 'comprobantes.emitir', s.local_id)) then
    raise exception 'Sin permiso para emitir con esta serie';
  end if;
  select * into l from locales where id = s.local_id;
  if l.modo <> 'produccion' then
    raise exception 'El local esta en modo demo: pasalo a produccion para emitir comprobantes';
  end if;
  if s.caja_id is not null and not puede_ver_caja(s.caja_id) then
    raise exception 'Esta serie pertenece a otra caja';
  end if;
  update series_comprobante set ultimo_correlativo = ultimo_correlativo + 1 where id = s.id returning ultimo_correlativo into v;
  return v;
end $$;

commit;
