-- Migracion 0002: prestamos con pagos en dias fijos de la semana (ej. miercoles y domingo).
-- Estado: aplicada en demo (tgrhvulycllolrvenowu) y en produccion (cyyxthyfltuxnaaxwwqc).
-- Es aditiva: columna opcional; los prestamos existentes quedan con dias_semana = NULL.
-- Reversion: alter table prestamos drop constraint prestamos_dias_semana_valido; alter table prestamos drop column dias_semana;

begin;

alter table prestamos add column if not exists dias_semana smallint[];

alter table prestamos drop constraint if exists prestamos_dias_semana_valido;
alter table prestamos add constraint prestamos_dias_semana_valido
  check (dias_semana is null or (cardinality(dias_semana) between 1 and 7 and dias_semana <@ array[0,1,2,3,4,5,6]::smallint[]));

commit;
