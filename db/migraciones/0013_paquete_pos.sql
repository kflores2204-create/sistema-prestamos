-- Migracion 0013: paquete 'pos' (ordenes de venta, catalogo y cajas) permitido por empresa.
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin.
begin;
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'empresas' and column_name = 'paquetes') then
    alter table empresas drop constraint if exists empresas_paquetes_validos;
    alter table empresas add constraint empresas_paquetes_validos check (
      paquetes is null or ('nucleo' = any(paquetes) and paquetes <@ array['nucleo','prestamos','tenencia','segmentacion','reservas','pos']::text[]));
  end if;
end $$;
-- NI Lashes (demo) usa POS para cobrar sus citas
update empresas set paquetes = array_append(paquetes, 'pos') where slug = 'ni-lashes' and not ('pos' = any(paquetes));
commit;
