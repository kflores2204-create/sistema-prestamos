-- Migracion 0020: Productos como IDPOS (clase, datos avanzados, precios por catalogo, imagenes e historial)
-- Estado: SOLO DEMO. NO aplicar en produccion sin aprobacion de Kevin. Depende de 0009, 0018 y 0019.
--  * Clase IDPOS: producto, servicio, topping o combo (el campo tipo sigue diciendo simple/variantes/receta/combo).
--  * Datos de IDPOS: alias, marca, tags, numero de serie, codigo SAP, codigo de producto SUNAT, detraccion,
--    maximo por orden, incrementar en, tipo y politica de inventario, tiempo de preparacion, capacidad,
--    exportacion de servicio, ID externo, imagenes y descripciones adicionales.
--  * Precios por catalogo y moneda (precio, precio a comparar, descuento). El precio del catalogo por defecto
--    (el primero activo creado, PRINCIPAL) se copia a productos.precio, que es el que usa la venta.
--  * Historial de productos: que campo cambio, valor anterior y nuevo, quien y cuando.
--  * Bucket de Storage "productos" (lectura publica; escritura solo con catalogo.editar en su empresa).
--  * SKU de categoria e importar_productos (plantillas Excel de IDPOS, todo o nada).
-- Reversion: drop function importar_productos; drop trigger t_sku_categoria on categorias; alter table categorias drop column sku;
--   drop table producto_historial, producto_precios, codigos_producto_sunat; drop function ...;
--   alter table productos drop column clase, alias, marca, ... ; delete from storage.buckets where id = 'productos'.

alter table productos add column if not exists clase text not null default 'producto' check (clase in ('producto','servicio','topping','combo'));
alter table productos add column if not exists alias text check (length(alias) <= 70);
alter table productos add column if not exists marca text check (length(marca) <= 60);
alter table productos add column if not exists tags text[] not null default '{}';
alter table productos add column if not exists numero_serie text check (length(numero_serie) <= 60);
alter table productos add column if not exists codigo_sap text check (length(codigo_sap) <= 60);
alter table productos add column if not exists codigo_sunat text;
alter table productos add column if not exists detraccion text check (detraccion ~ '^[0-9]{3}$');
alter table productos add column if not exists max_por_orden numeric(10,2) not null default 100 check (max_por_orden > 0);
alter table productos add column if not exists incrementar_en numeric(10,3) not null default 1 check (incrementar_en > 0);
alter table productos add column if not exists tipo_inventario text not null default 'none' check (tipo_inventario in ('none','simple','compound'));
alter table productos add column if not exists politica_inventario text not null default 'continue' check (politica_inventario in ('deny','continue'));
alter table productos add column if not exists tiempo_preparacion int not null default 10 check (tiempo_preparacion between 0 and 600);
alter table productos add column if not exists capacidad numeric(12,3) not null default 1 check (capacidad > 0);
alter table productos add column if not exists exportacion_servicio boolean not null default false;
alter table productos add column if not exists impuestos_personalizados boolean not null default false;
alter table productos add column if not exists id_externo text check (length(id_externo) <= 80);
alter table productos add column if not exists imagenes text[] not null default '{}';
alter table productos add column if not exists descripciones_extra jsonb not null default '[]';
alter table productos add column if not exists eliminado_en timestamptz;
do $$ begin
  alter table productos add constraint productos_nombre_largo check (length(nombre) <= 120);
exception when duplicate_object then null; end $$;
update productos set clase = 'servicio' where duracion_min is not null and clase = 'producto';
update productos set impuestos_personalizados = true where igv_id is not null or cardinality(impuestos) > 0 or not afecto_igv;

-- Codigos de producto SUNAT (lista de la plantilla de IDPOS)
create table if not exists codigos_producto_sunat (
  codigo text primary key,
  descripcion text not null,
  rubro text,
  anexo text
);
insert into codigos_producto_sunat (codigo, descripcion, rubro, anexo) values
  ('50151513', 'Aceites vegetales o de planta comestibles', 'Aceites y grasas comestibles', '25.1'),
  ('50192401', 'Mermeladas o preservativos de fruta', 'Alimentos preparados y conservados', '25.1'),
  ('50192901', 'Pasta sencilla o fideos', 'Alimentos preparados y conservados', '25.1'),
  ('50193107', 'Puré de papa instantáneo', 'Alimentos preparados y conservados', '25.1'),
  ('53131626', 'Desinfectante de manos', 'Artículos de tocador y cuidado personal', '25.1'),
  ('53131608', 'Jabones', 'Artículos de tocador y cuidado personal', '25.1'),
  ('50201712', 'Bebidas de té', 'Bebidas', '25.1'),
  ('50201713', 'Bolsas de té', 'Bebidas', '25.1'),
  ('50202207', 'Cocteles de alcohol o bebidas mixtas', 'Bebidas', '25.1'),
  ('50202801', 'Concentrado de crema de coco', 'Bebidas', '25.1'),
  ('50202304', 'Jugos de repisa', 'Bebidas', '25.1'),
  ('50202206', 'Licor destilado', 'Bebidas', '25.1'),
  ('50201711', 'Té instantáneo', 'Bebidas', '25.1'),
  ('50202203', 'Vino', 'Bebidas', '25.1'),
  ('50202204', 'Vino fortificado', 'Bebidas', '25.1'),
  ('50161512', 'Almíbar', 'Chocolates, azúcares, edulcorantes y productos de confitería', '25.1'),
  ('15101505', 'Combustible diésel', 'Combustible', '25.1'),
  ('15101506', 'Gasolina', 'Combustible', '25.1'),
  ('15100000', 'Otros combustibles', 'Combustible', '25.1'),
  ('50171550', 'Especies o extractos', 'Condimentos y conservantes', '25.1'),
  ('50171552', 'Mezcla para adobar', 'Condimentos y conservantes', '25.1'),
  ('50171551', 'Sal de mesa', 'Condimentos y conservantes', '25.1'),
  ('50171830', 'Salsas o condimentos o cremas de untar o marinados', 'Condimentos y conservantes', '25.1'),
  ('50171831', 'Salsas para cocinar', 'Condimentos y conservantes', '25.1'),
  ('50171832', 'Salsas para ensaladas o dips', 'Condimentos y conservantes', '25.1'),
  ('50171707', 'Vinagres', 'Condimentos y conservantes', '25.1'),
  ('50151600', 'Aceite de pescado', 'Detracción', '25.2'),
  ('11111700', 'Arena', 'Detracción', '25.2'),
  ('11111111', 'Bienes gravados con el IGV por renuncia a la exoneración', 'Detracción', '25.2'),
  ('50111500', 'Carnes y despojos comestibles', 'Detracción', '25.2'),
  ('11140000', 'Chatarra y materiales de desecho', 'Detracción', '25.2'),
  ('10171503', 'Harina, polvo y pellets de pescado, crustáceos, moluscos y demás invertebrados acuáticos', 'Detracción', '25.2'),
  ('50203205', 'Leche cruda entera', 'Detracción', '25.2'),
  ('11121600', 'Madera', 'Detracción', '25.2'),
  ('50403200', 'Maíz amarillo', 'Detracción', '25.2'),
  ('11101600', 'Minerales metálicos no auríferos', 'Detracción', '25.2'),
  ('11111600', 'Piedra', 'Detracción', '25.2'),
  ('11101714', 'Plomo', 'Detracción', '25.2'),
  ('50171500', 'Páprika', 'Detracción', '25.2'),
  ('50120000', 'Recursos hidrobiológicos', 'Detracción', '25.2'),
  ('47121701', 'Bolsas de basura', 'Equipo de aseo', '25.1'),
  ('47121803', 'Esponjas o esponjillas', 'Equipo de aseo', '25.1'),
  ('60124402', 'Hoja fina de metal de aluminio', 'Equipo, accesorios y suministros de arte y manualidades', '25.1'),
  ('55121606', 'Etiquetas auto adhesivas', 'Etiquetado y accesorios', '25.1'),
  ('12131504', 'Cargas explosivas', 'Explosivos', '25.1'),
  ('12131502', 'Cartuchos explosivos', 'Explosivos', '25.1'),
  ('12131501', 'Dinamita', 'Explosivos', '25.1'),
  ('12131500', 'Explosivos', 'Explosivos', '25.1'),
  ('12131506', 'Explosivos aluminizados', 'Explosivos', '25.1'),
  ('12131507', 'Explosivos de nitrato de amonio', 'Explosivos', '25.1'),
  ('12131508', 'Explosivos de polvo de nitroglicerina', 'Explosivos', '25.1'),
  ('12131505', 'Explosivos plásticos', 'Explosivos', '25.1'),
  ('12131503', 'Explosivos propelentes', 'Explosivos', '25.1'),
  ('12131509', 'Nitrato de amonio y fuel oil', 'Explosivos', '25.1'),
  ('40161504', 'Filtros de aceite', 'Filtrado y purificación industrial', '25.1'),
  ('50365600', 'Piñas en lata o en frasco', 'Fruta en lata o en frasco', '25.1'),
  ('50307200', 'Aceitunas', 'Fruta fresca', '25.1'),
  ('50301700', 'Bananos', 'Fruta fresca', '25.1'),
  ('50307046', 'Carambola', 'Fruta fresca', '25.1'),
  ('50302500', 'Cerezas', 'Fruta fresca', '25.1'),
  ('50304100', 'Limones', 'Fruta fresca', '25.1'),
  ('50301500', 'Manzanas', 'Fruta fresca', '25.1'),
  ('50305200', 'Maracuyás', 'Fruta fresca', '25.1'),
  ('50306100', 'Membrillos', 'Fruta fresca', '25.1'),
  ('50305011', 'Naranja california navel', 'Fruta fresca', '25.1'),
  ('50305600', 'Piñas', 'Fruta fresca', '25.1'),
  ('50323500', 'Uvas pasas secas', 'Fruta seca', '25.1'),
  ('12352117', 'Cianuros o isocianuros', 'Insumos químicos', '25.1'),
  ('12141726', 'Mercurio (Hg)', 'Insumos químicos', '25.1'),
  ('22101505', 'Aplanadoras', 'Maquinaria y equipos', '25.1'),
  ('40151530', 'Bombas de dragado', 'Maquinaria y equipos', '25.1'),
  ('22101713', 'Brazo de retroexcavadora o secciones del brazo', 'Maquinaria y equipos', '25.1'),
  ('22101522', 'Buldóceres de orugas', 'Maquinaria y equipos', '25.1'),
  ('22101523', 'Buldóceres de ruedas', 'Maquinaria y equipos', '25.1'),
  ('22101532', 'Cargadores de orugas', 'Maquinaria y equipos', '25.1'),
  ('22101528', 'Cargadores de ruedas', 'Maquinaria y equipos', '25.1'),
  ('22101501', 'Cargadores frontales', 'Maquinaria y equipos', '25.1'),
  ('22101529', 'Cargadores sobre patines con dirección', 'Maquinaria y equipos', '25.1'),
  ('22101511', 'Compactadores', 'Maquinaria y equipos', '25.1'),
  ('39121013', 'Convertidores rotativos eléctricos', 'Maquinaria y equipos', '25.1'),
  ('20101504', 'Cortadores de roca', 'Maquinaria y equipos', '25.1'),
  ('20101600', 'Cribas y equipos de alimentación', 'Maquinaria y equipos', '25.1'),
  ('22101513', 'Dragalíneas', 'Maquinaria y equipos', '25.1'),
  ('22101514', 'Dragas', 'Maquinaria y equipos', '25.1'),
  ('22101602', 'Equipo de apisonamiento', 'Maquinaria y equipos', '25.1'),
  ('22101534', 'Excavadoras de campaña', 'Maquinaria y equipos', '25.1'),
  ('22101516', 'Excavadoras de fosos', 'Maquinaria y equipos', '25.1'),
  ('22101526', 'Excavadoras de orugas', 'Maquinaria y equipos', '25.1'),
  ('22101525', 'Excavadoras de ruedas', 'Maquinaria y equipos', '25.1'),
  ('22101524', 'Excavadoras móviles', 'Maquinaria y equipos', '25.1'),
  ('26111600', 'Generadores de potencia', 'Maquinaria y equipos', '25.1'),
  ('26111603', 'Generadores eólicos', 'Maquinaria y equipos', '25.1'),
  ('22101714', 'Kits de reparación o piezas de apisonadora', 'Maquinaria y equipos', '25.1'),
  ('20111601', 'Maquinaria de sondeo o de perforación', 'Maquinaria y equipos', '25.1'),
  ('20111607', 'Maquinaria para hacer túneles', 'Maquinaria y equipos', '25.1'),
  ('22101519', 'Máquina giratoria con cazoleta de rastrillos abiertas', 'Maquinaria y equipos', '25.1'),
  ('22101520', 'Máquina giratoria con rastrillos elevadores', 'Maquinaria y equipos', '25.1'),
  ('22101502', 'Niveladoras', 'Maquinaria y equipos', '25.1'),
  ('25181709', 'Pala cargadora', 'Maquinaria y equipos', '25.1'),
  ('22101701', 'Palas excavadoras', 'Maquinaria y equipos', '25.1'),
  ('22101702', 'Palas mecánicas para movimiento de tierra (o piezas/accesorios)', 'Maquinaria y equipos', '25.1'),
  ('22101530', 'Raspadores abiertos', 'Maquinaria y equipos', '25.1'),
  ('22101518', 'Raspadores elevadores', 'Maquinaria y equipos', '25.1'),
  ('22101521', 'Rastrilladora arrastrada', 'Maquinaria y equipos', '25.1'),
  ('22101509', 'Retroexcavadoras', 'Maquinaria y equipos', '25.1'),
  ('31191501', 'Papeles abrasivos', 'Materiales de afilado pulido y alisado', '25.1'),
  ('12131707', 'Encendedores', 'Materiales explosivos', '25.1'),
  ('11101616', 'Mineral de oro', 'Oro', '25.1'),
  ('11101801', 'Oro', 'Oro', '25.1'),
  ('12352104', 'Alcoholes o sus sustitutos', 'Otros bienes', '25.1'),
  ('50161509', 'Caña de azúcar', 'Otros bienes', '25.1, 25.2'),
  ('50221101', 'Grano de cereal', 'Otros bienes', '25.1'),
  ('14121807', 'Papel mantequilla', 'Papel para uso industrial', '25.1'),
  ('50202300', 'Agua (incluida mineral) y demás bebidas no alcohólicas', 'Percepción', '25.3'),
  ('24122000', 'Bombonas, botellas, frascos, envases de vidrio; tapones y cierres de vidrio', 'Percepción', '25.3'),
  ('50202201', 'Cerveza de malta', 'Percepción', '25.3'),
  ('15101509', 'Combustible de uso marino (bunker)', 'Percepción', '25.3'),
  ('15101504', 'Combustible para aviación', 'Percepción', '25.3'),
  ('12142104', 'Dióxido de carbono', 'Percepción', '25.3'),
  ('13102020', 'Envases o preformas de PET', 'Percepción', '25.3'),
  ('15111510', 'Gas licuado de petróleo', 'Percepción', '25.3'),
  ('50221002', 'Harina de trigo o de morcajo (tranquillón)', 'Percepción', '25.3'),
  ('15101502', 'Kerosene', 'Percepción', '25.3'),
  ('13111039', 'Poli (tereftalato de etileno) sin adición de dióxido de titanio, en formas primarias', 'Percepción', '25.3'),
  ('24122004', 'Tapones, tapas, cápsulas y demás dispositivos de cierre', 'Percepción', '25.3'),
  ('50221110', 'Trigo y morcajo (tranquillón)', 'Percepción', '25.3'),
  ('50121538', 'Pescado almacenado en repisa', 'Pescados y mariscos', '25.1'),
  ('50111513', 'Carne, mínimamente procesada sin aditivos', 'Productos de carne y aves de corral', '25.1'),
  ('50111514', 'Cerdo, mínimamente procesado sin aditivos', 'Productos de carne y aves de corral', '25.1'),
  ('50112009', 'Cerdo, procesado con aditivos', 'Productos de carne y aves de corral', '25.1'),
  ('50111515', 'Pollo, mínimamente procesado sin aditivos', 'Productos de carne y aves de corral', '25.1'),
  ('50221001', 'Granos', 'Productos de cereales y legumbres', '25.1'),
  ('50221301', 'Harina vegetal', 'Productos de cereales y legumbres', '25.1'),
  ('50221201', 'Listo para comer o cereal caliente', 'Productos de cereales y legumbres', '25.1'),
  ('50181905', 'Galletas de dulce', 'Productos de panadería', '25.1'),
  ('50181902', 'Pan congelado', 'Productos de panadería', '25.1'),
  ('50181904', 'Pan seco o cascaras de pan o pan tostado ( crotones)', 'Productos de panadería', '25.1'),
  ('50182001', 'Ponqués pasteles o biscochos frescos', 'Productos de panadería', '25.1'),
  ('14111704', 'Papel higiénico', 'Productos de papel', '25.1'),
  ('14111705', 'Servilletas de papel', 'Productos de papel', '25.1'),
  ('14111703', 'Toallas de papel', 'Productos de papel', '25.1'),
  ('50131612', 'Huevos en la cascara de gallina', 'Productos lácteos y huevos', '25.1'),
  ('50131702', 'Productos de leche o mantequilla de estante', 'Productos lácteos y huevos', '25.1'),
  ('50131701', 'Productos de leche o mantequilla frescos', 'Productos lácteos y huevos', '25.1'),
  ('50131801', 'Queso natural', 'Productos lácteos y huevos', '25.1'),
  ('50131802', 'Queso procesado', 'Productos lácteos y huevos', '25.1'),
  ('24111503', 'Bolsas plásticas', 'Recipientes y almacenamiento', '25.1'),
  ('10151607', 'Semillas de linaza', 'Semillas, bulbos, plántulas y esquejes', '25.1'),
  ('72141702', 'Alquiler o leasing de equipo para construcción', 'Servicios', '25.1'),
  ('72141701', 'Alquiler o leasing de maquinaria para construcción', 'Servicios', '25.1'),
  ('71101710', 'Alquiler o leasing de maquinaria y equipo para minería', 'Servicios', '25.1'),
  ('73121613', 'Fundición de metales', 'Servicios', '25.1'),
  ('73121500', 'Procesos de fundición, refinación y formado de metales', 'Servicios', '25.1'),
  ('73121509', 'Purificación de metales', 'Servicios', '25.1'),
  ('47131602', 'Almohadillas para restregar', 'Suministros de aseo y limpieza', '25.1'),
  ('47131807', 'Blanqueadores', 'Suministros de aseo y limpieza', '25.1'),
  ('47131605', 'Cepillos de limpieza', 'Suministros de aseo y limpieza', '25.1'),
  ('47131803', 'Desinfectantes para uso doméstico', 'Suministros de aseo y limpieza', '25.1'),
  ('47131604', 'Escobas', 'Suministros de aseo y limpieza', '25.1'),
  ('47131805', 'Limpiadores de propósito general', 'Suministros de aseo y limpieza', '25.1'),
  ('47131824', 'Limpiadores de vidrio o ventanas', 'Suministros de aseo y limpieza', '25.1'),
  ('47131502', 'Pañitos o toallas para limpiar', 'Suministros de aseo y limpieza', '25.1'),
  ('47131810', 'Productos para el lavaplatos', 'Suministros de aseo y limpieza', '25.1'),
  ('47131611', 'Recogedor de basura', 'Suministros de aseo y limpieza', '25.1'),
  ('47131618', 'Traperos húmedos', 'Suministros de aseo y limpieza', '25.1'),
  ('47131501', 'Trapos', 'Suministros de aseo y limpieza', '25.1'),
  ('52151505', 'Agitadores desechables para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('52151506', 'Contenedores de alimentos desechables para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('52151503', 'Cubiertos desechables para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('52151605', 'Destapadores o abrelatas para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('52151507', 'Pitillos desechables para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('52151502', 'Platos desechables para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('52151504', 'Tazas o vasos o tapas desechables para uso doméstico', 'Utensilios de cocina domésticos', '25.1'),
  ('50404101', 'Albahaca', 'Vegetales frescos', '25.1'),
  ('50402702', 'Apio', 'Vegetales frescos', '25.1'),
  ('50406400', 'Batatas', 'Vegetales frescos', '25.1'),
  ('50405300', 'Cebollas', 'Vegetales frescos', '25.1'),
  ('50403101', 'Cebollín chino', 'Vegetales frescos', '25.1'),
  ('50406201', 'Espinaca americana', 'Vegetales frescos', '25.1'),
  ('50401853', 'Frijoles peruanos canario', 'Vegetales frescos', '25.1'),
  ('50401800', 'Fríjoles', 'Vegetales frescos', '25.1'),
  ('50404003', 'Guisante de jardín', 'Vegetales frescos', '25.1'),
  ('50404100', 'Hierbas', 'Vegetales frescos', '25.1'),
  ('50405710', 'Papa peruanita', 'Vegetales frescos', '25.1'),
  ('50405702', 'Papa redonda blanca', 'Vegetales frescos', '25.1'),
  ('50405600', 'Pimientos', 'Vegetales frescos', '25.1'),
  ('50401900', 'Remolachas', 'Vegetales frescos', '25.1'),
  ('50406500', 'Tomates', 'Vegetales frescos', '25.1'),
  ('50407070', 'Yuca', 'Vegetales frescos', '25.1'),
  ('50402500', 'Zanahorias', 'Vegetales frescos', '25.1')
on conflict (codigo) do nothing;
alter table codigos_producto_sunat enable row level security;
create policy cps_lectura on codigos_producto_sunat for select to authenticated using (true);
revoke all on codigos_producto_sunat from anon, authenticated;
grant select on codigos_producto_sunat to authenticated;

-- Precios por catalogo
create table if not exists producto_precios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  producto_id uuid not null references productos(id) on delete cascade,
  catalogo_id uuid not null references catalogos(id) on delete cascade,
  moneda text not null default 'PEN' check (moneda in ('PEN','USD')),
  precio numeric(12,2) not null default 0 check (precio >= 0),
  precio_comparar numeric(12,2) check (precio_comparar >= 0),
  descuento numeric(12,2) not null default 0 check (descuento >= 0),
  activo boolean not null default true,
  actualizado_en timestamptz not null default now(),
  unique (producto_id, catalogo_id, moneda),
  check (descuento <= precio)
);
create index if not exists producto_precios_producto on producto_precios (producto_id);

create or replace function catalogo_principal(p_empresa uuid) returns uuid
language sql stable security definer set search_path to 'public' as $$
  select id from catalogos where empresa_id = p_empresa and activo order by (nombre = 'PRINCIPAL') desc, creado_en limit 1
$$;

create or replace function _validar_precio_producto() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from productos where id = new.producto_id and empresa_id = new.empresa_id) then raise exception 'Producto invalido'; end if;
  if not exists (select 1 from catalogos where id = new.catalogo_id and empresa_id = new.empresa_id) then raise exception 'Catalogo invalido'; end if;
  new.actualizado_en := now();
  return new;
end $$;
create or replace trigger t_validar_precio before insert or update on producto_precios for each row execute function _validar_precio_producto();

-- El precio PEN del catalogo principal (con su descuento) es el precio de venta del producto
create or replace function _sincronizar_precio() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.moneda = 'PEN' and new.activo and new.catalogo_id = catalogo_principal(new.empresa_id) then
    update productos set precio = new.precio - new.descuento where id = new.producto_id and precio is distinct from new.precio - new.descuento;
  end if;
  return new;
end $$;
create or replace trigger t_sincronizar_precio after insert or update on producto_precios for each row execute function _sincronizar_precio();

-- Los productos existentes tienen su precio en el catalogo principal
insert into producto_precios (empresa_id, producto_id, catalogo_id, moneda, precio)
select p.empresa_id, p.id, catalogo_principal(p.empresa_id), 'PEN', p.precio from productos p
where catalogo_principal(p.empresa_id) is not null
on conflict do nothing;

-- Historial de productos
create table if not exists producto_historial (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  producto_id uuid not null references productos(id) on delete cascade,
  tipo text not null check (tipo in ('creado','editado','eliminado')),
  clasificacion text not null default 'producto' check (clasificacion in ('producto','precio','impuestos','receta','toppings','variantes')),
  campos text[] not null default '{}',
  antes jsonb,
  despues jsonb,
  usuario_id uuid references auth.users(id),
  usuario_nombre text,
  creado_en timestamptz not null default now()
);
create index if not exists producto_historial_idx on producto_historial (empresa_id, creado_en desc);

create or replace function _usuario_nombre() returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(btrim(raw_user_meta_data->>'nombre'), ''), nullif(btrim(raw_user_meta_data->>'full_name'), ''), email) from auth.users where id = auth.uid()
$$;

create or replace function _historial_producto() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare a jsonb; d jsonb; k text; cambios text[] := '{}'; ignorar text[] := array['actualizado_en','creado_en','id','empresa_id','orden','precio'];
begin
  if tg_op = 'INSERT' then
    insert into producto_historial (empresa_id, producto_id, tipo, usuario_id, usuario_nombre) values (new.empresa_id, new.id, 'creado', auth.uid(), _usuario_nombre());
    return new;
  end if;
  a := to_jsonb(old); d := to_jsonb(new);
  for k in select jsonb_object_keys(d) loop
    if not (k = any(ignorar)) and (a->k) is distinct from (d->k) then cambios := cambios || k; end if;
  end loop;
  if cardinality(cambios) = 0 then return new; end if;
  insert into producto_historial (empresa_id, producto_id, tipo, clasificacion, campos, antes, despues, usuario_id, usuario_nombre)
  values (new.empresa_id, new.id, case when new.eliminado_en is not null and old.eliminado_en is null then 'eliminado' else 'editado' end,
          case when cambios <@ array['afecto_igv','igv_id','impuestos','impuestos_personalizados'] then 'impuestos'
               when cambios <@ array['precio'] then 'precio' else 'producto' end,
          cambios, (select jsonb_object_agg(x, a->x) from unnest(cambios) x), (select jsonb_object_agg(x, d->x) from unnest(cambios) x), auth.uid(), _usuario_nombre());
  return new;
end $$;
create or replace trigger t_historial_producto after insert or update on productos for each row execute function _historial_producto();

create or replace function _historial_precio() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare c text;
begin
  if tg_op = 'UPDATE' and old.precio = new.precio and old.descuento = new.descuento and old.activo = new.activo
     and old.precio_comparar is not distinct from new.precio_comparar then return new; end if;
  select 'Precio ' || nombre || ' (' || new.moneda || ')' into c from catalogos where id = new.catalogo_id;
  insert into producto_historial (empresa_id, producto_id, tipo, clasificacion, campos, antes, despues, usuario_id, usuario_nombre)
  values (new.empresa_id, new.producto_id, 'editado', 'precio', array[c],
          case when tg_op = 'UPDATE' then jsonb_build_object(c, jsonb_build_object('precio', old.precio, 'descuento', old.descuento, 'activo', old.activo)) end,
          jsonb_build_object(c, jsonb_build_object('precio', new.precio, 'descuento', new.descuento, 'activo', new.activo)), auth.uid(), _usuario_nombre());
  return new;
end $$;
create or replace trigger t_historial_precio after insert or update on producto_precios for each row execute function _historial_precio();

-- Eliminar: si el producto ya se vendio se marca como eliminado (no se borra); si no, se borra.
create or replace function eliminar_producto(p_producto uuid) returns text
language plpgsql security definer set search_path to 'public' as $$
declare p productos%rowtype;
begin
  select * into p from productos where id = p_producto;
  if not found or not tiene_permiso(p.empresa_id, 'catalogo.editar') then raise exception 'Producto no encontrado'; end if;
  if exists (select 1 from orden_items where producto_id = p.id) then
    update productos set eliminado_en = now(), activo = false where id = p.id;
    return 'archivado';
  end if;
  begin
    delete from producto_historial where producto_id = p.id;
    delete from productos where id = p.id;
    return 'eliminado';
  exception when foreign_key_violation then
    update productos set eliminado_en = now(), activo = false where id = p.id;
    return 'archivado';
  end;
end $$;

revoke all on function _validar_precio_producto(), _sincronizar_precio(), _usuario_nombre(), _historial_producto(), _historial_precio() from public, anon, authenticated;
revoke all on function catalogo_principal(uuid), eliminar_producto(uuid) from public, anon;
grant execute on function catalogo_principal(uuid), eliminar_producto(uuid) to authenticated;

alter table producto_precios enable row level security;
alter table producto_historial enable row level security;
create policy pp_lectura on producto_precios for select to authenticated using (es_miembro_empresa(empresa_id));
create policy pp_gestion on producto_precios for all to authenticated using (tiene_permiso(empresa_id, 'catalogo.editar')) with check (tiene_permiso(empresa_id, 'catalogo.editar'));
create policy ph_lectura on producto_historial for select to authenticated using (es_miembro_empresa(empresa_id));
revoke all on producto_precios, producto_historial from anon, authenticated;
grant select, insert, update, delete on producto_precios to authenticated;
grant select on producto_historial to authenticated;


-- ---------- SKU de categoria (columna "SKU Categoria" de las plantillas de IDPOS) ----------
alter table categorias add column if not exists sku text constraint categorias_sku_formato check (sku ~ '^\S(.{0,58}\S)?$');
create unique index if not exists categorias_sku on categorias (empresa_id, lower(sku));

create or replace function _sku_categoria() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare base text; candidato text; n int := 1;
begin
  if new.sku is not null and btrim(new.sku) <> '' then return new; end if;
  base := lower(regexp_replace(translate(new.nombre, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'), '[^A-Za-z0-9]+', '-', 'g'));
  base := nullif(trim(both '-' from left(base, 50)), '');
  base := coalesce(base, 'categoria');
  candidato := base;
  while exists (select 1 from categorias where empresa_id = new.empresa_id and lower(sku) = candidato and id <> new.id) loop
    n := n + 1; candidato := base || '-' || n;
  end loop;
  new.sku := candidato;
  return new;
end $$;
create or replace trigger t_sku_categoria before insert or update of nombre, sku on categorias for each row execute function _sku_categoria();
update categorias set sku = null where sku is null;

-- ---------- Importacion masiva (plantillas Excel de IDPOS) ----------
-- p = { modo: 'crear'|'actualizar'|'precios', categorias: [{ruta: 'A > B', sku}], productos: [{fila, id?, sku, ...solo las columnas que trae el archivo}] }
-- Todo o nada: si una fila falla, no se guarda ninguna.
create or replace function importar_productos(p_empresa uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  modo text := coalesce(p->>'modo', 'actualizar');
  c jsonb; r jsonb; x jsonb; partes text[]; raiz uuid; sub uuid; cat uuid; v_id uuid; v_cat uuid; v_catalogo uuid;
  existe boolean; fila text; creados int := 0; actualizados int := 0; cats_creadas int := 0; v_igv uuid; v_imps uuid[]; v_nombre text; t impuestos%rowtype;
begin
  if not tiene_permiso(p_empresa, 'catalogo.editar') then raise exception 'No tienes permiso para editar el catalogo'; end if;
  if modo not in ('crear','actualizar','precios') then raise exception 'Modo de importacion invalido'; end if;
  if jsonb_array_length(coalesce(p->'productos', '[]')) > 3000 then raise exception 'Maximo 3000 productos por archivo'; end if;

  for c in select * from jsonb_array_elements(coalesce(p->'categorias', '[]')) loop
    continue when coalesce(btrim(c->>'ruta'), '') = '';
    if exists (select 1 from categorias where empresa_id = p_empresa and lower(sku) = lower(c->>'sku')) then continue; end if;
    partes := regexp_split_to_array(btrim(c->>'ruta'), '\s*>\s*');
    if array_length(partes, 1) > 2 then raise exception 'La categoria "%" tiene mas de dos niveles', c->>'ruta'; end if;
    select id into raiz from categorias where empresa_id = p_empresa and padre_id is null and lower(nombre) = lower(partes[1]);
    if raiz is null then
      insert into categorias (empresa_id, nombre, sku) values (p_empresa, partes[1], case when array_length(partes, 1) = 1 then nullif(c->>'sku', '') end) returning id into raiz;
      cats_creadas := cats_creadas + 1;
      continue when array_length(partes, 1) = 1;
    elsif array_length(partes, 1) = 1 then
      update categorias set sku = c->>'sku' where id = raiz and nullif(c->>'sku', '') is not null;
      continue;
    end if;
    select id into sub from categorias where empresa_id = p_empresa and padre_id = raiz and lower(nombre) = lower(partes[2]);
    if sub is null then
      insert into categorias (empresa_id, padre_id, nombre, sku) values (p_empresa, raiz, partes[2], nullif(c->>'sku', ''));
      cats_creadas := cats_creadas + 1;
    elsif nullif(c->>'sku', '') is not null then
      update categorias set sku = c->>'sku' where id = sub;
    end if;
    raiz := null; sub := null;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p->'productos', '[]')) loop
    fila := coalesce(r->>'fila', '?');
    if coalesce(btrim(r->>'sku'), '') = '' then raise exception 'Fila %: falta el SKU', fila; end if;
    v_id := null;
    if nullif(r->>'id', '') is not null then
      select id into v_id from productos where empresa_id = p_empresa and id::text = r->>'id' and eliminado_en is null;
    end if;
    if v_id is null then
      select id into v_id from productos where empresa_id = p_empresa and upper(sku) = upper(btrim(r->>'sku')) and eliminado_en is null;
    end if;
    existe := v_id is not null;
    if modo = 'crear' and existe then raise exception 'Fila %: el SKU % ya existe', fila, r->>'sku'; end if;
    if modo = 'precios' and not existe then raise exception 'Fila %: no existe un producto con SKU %', fila, r->>'sku'; end if;

    v_cat := null;
    if r ? 'categoria_sku' and nullif(r->>'categoria_sku', '') is not null then
      select id into v_cat from categorias where empresa_id = p_empresa and lower(sku) = lower(r->>'categoria_sku');
      if v_cat is null then raise exception 'Fila %: la categoria % no existe', fila, r->>'categoria_sku'; end if;
    end if;
    if r ? 'unidad_codigo' and not exists (select 1 from unidades_medida where codigo = r->>'unidad_codigo') then
      raise exception 'Fila %: unidad % no reconocida', fila, r->>'unidad_codigo';
    end if;
    if r ? 'codigo_sunat' and nullif(r->>'codigo_sunat', '') is not null and not exists (select 1 from codigos_producto_sunat where codigo = r->>'codigo_sunat') then
      raise exception 'Fila %: codigo de producto SUNAT % no reconocido', fila, r->>'codigo_sunat';
    end if;

    -- impuestos marcados (por nombre, como las columnas "Impuesto IGV 18")
    v_igv := null; v_imps := '{}';
    if r ? 'impuestos' then
      for v_nombre in select jsonb_array_elements_text(r->'impuestos') loop
        select * into t from impuestos where empresa_id = p_empresa and upper(nombre) = upper(v_nombre);
        if not found then raise exception 'Fila %: el impuesto % no existe', fila, v_nombre; end if;
        if t.tipo = 'igv' then v_igv := t.id; else v_imps := v_imps || t.id; end if;
      end loop;
    end if;

    if not existe then
      if coalesce(btrim(r->>'nombre'), '') = '' then raise exception 'Fila %: falta el nombre', fila; end if;
      insert into productos (empresa_id, sku, nombre, precio) values (p_empresa, upper(btrim(r->>'sku')), btrim(r->>'nombre'), 0) returning id into v_id;
      creados := creados + 1;
    else
      actualizados := actualizados + 1;
    end if;

    update productos set
      sku = upper(btrim(r->>'sku')),
      nombre = case when r ? 'nombre' and coalesce(btrim(r->>'nombre'), '') <> '' then btrim(r->>'nombre') else nombre end,
      alias = case when r ? 'alias' then nullif(btrim(r->>'alias'), '') else alias end,
      orden = case when r ? 'orden' then coalesce((r->>'orden')::int, orden) else orden end,
      numero_serie = case when r ? 'numero_serie' then nullif(btrim(r->>'numero_serie'), '') else numero_serie end,
      codigo_barras = case when r ? 'codigo_barras' then nullif(btrim(r->>'codigo_barras'), '') else codigo_barras end,
      codigo_sap = case when r ? 'codigo_sap' then nullif(btrim(r->>'codigo_sap'), '') else codigo_sap end,
      codigo_sunat = case when r ? 'codigo_sunat' then nullif(r->>'codigo_sunat', '') else codigo_sunat end,
      descripcion = case when r ? 'descripcion' then nullif(btrim(r->>'descripcion'), '') else descripcion end,
      clase = case when r ? 'clase' then r->>'clase' else clase end,
      max_por_orden = case when r ? 'max_por_orden' then (r->>'max_por_orden')::numeric else max_por_orden end,
      marca = case when r ? 'marca' then nullif(btrim(r->>'marca'), '') else marca end,
      costo = case when r ? 'costo' then (r->>'costo')::numeric else costo end,
      incrementar_en = case when r ? 'incrementar_en' then (r->>'incrementar_en')::numeric else incrementar_en end,
      tipo_inventario = case when r ? 'tipo_inventario' then r->>'tipo_inventario' else tipo_inventario end,
      politica_inventario = case when r ? 'politica_inventario' then r->>'politica_inventario' else politica_inventario end,
      tiempo_preparacion = case when r ? 'tiempo_preparacion' then (r->>'tiempo_preparacion')::int else tiempo_preparacion end,
      activo = case when r ? 'activo' then (r->>'activo')::boolean else activo end,
      precio_editable = case when r ? 'precio_editable' then (r->>'precio_editable')::boolean else precio_editable end,
      exportacion_servicio = case when r ? 'exportacion_servicio' then (r->>'exportacion_servicio')::boolean else exportacion_servicio end,
      categoria_id = case when r ? 'categoria_sku' then v_cat else categoria_id end,
      capacidad = case when r ? 'capacidad' then (r->>'capacidad')::numeric else capacidad end,
      unidad_codigo = case when r ? 'unidad_codigo' then r->>'unidad_codigo' else unidad_codigo end,
      impuestos_personalizados = case when r ? 'impuestos_personalizados' then (r->>'impuestos_personalizados')::boolean else impuestos_personalizados end,
      afecto_igv = case when r ? 'impuestos_personalizados' and (r->>'impuestos_personalizados')::boolean and r ? 'impuestos' then v_igv is not null
                        when r ? 'impuestos_personalizados' and not (r->>'impuestos_personalizados')::boolean then true else afecto_igv end,
      igv_id = case when r ? 'impuestos_personalizados' and (r->>'impuestos_personalizados')::boolean and r ? 'impuestos' then v_igv
                    when r ? 'impuestos_personalizados' and not (r->>'impuestos_personalizados')::boolean then null else igv_id end,
      impuestos = case when r ? 'impuestos_personalizados' and (r->>'impuestos_personalizados')::boolean and r ? 'impuestos' then v_imps
                       when r ? 'impuestos_personalizados' and not (r->>'impuestos_personalizados')::boolean then '{}' else impuestos end
    where id = v_id;

    for x in select * from jsonb_array_elements(coalesce(r->'precios', '[]')) loop
      select id into v_catalogo from catalogos where empresa_id = p_empresa and upper(nombre) = upper(x->>'catalogo');
      if v_catalogo is null then raise exception 'Fila %: el catalogo % no existe', fila, x->>'catalogo'; end if;
      if nullif(x->>'precio', '') is null then
        update producto_precios set activo = false where producto_id = v_id and catalogo_id = v_catalogo and moneda = coalesce(x->>'moneda', 'PEN');
      else
        insert into producto_precios (empresa_id, producto_id, catalogo_id, moneda, precio, precio_comparar, descuento, activo)
        values (p_empresa, v_id, v_catalogo, coalesce(x->>'moneda', 'PEN'), (x->>'precio')::numeric, nullif((x->>'precio_comparar')::numeric, 0), 0, true)
        on conflict (producto_id, catalogo_id, moneda) do update
          set precio = excluded.precio, precio_comparar = excluded.precio_comparar, activo = true;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('creados', creados, 'actualizados', actualizados, 'categorias', cats_creadas);
end $$;
revoke all on function _sku_categoria() from public, anon, authenticated;
revoke all on function importar_productos(uuid, jsonb) from public, anon;
grant execute on function importar_productos(uuid, jsonb) to authenticated;

-- Imagenes de productos (Storage): ruta "<empresa_id>/<archivo>"
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('productos', 'productos', true, 8388608, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;
create policy productos_img_subir on storage.objects for insert to authenticated
  with check (case when bucket_id = 'productos' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' then tiene_permiso(((storage.foldername(name))[1])::uuid, 'catalogo.editar') else false end);
create policy productos_img_cambiar on storage.objects for update to authenticated
  using (case when bucket_id = 'productos' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' then tiene_permiso(((storage.foldername(name))[1])::uuid, 'catalogo.editar') else false end);
create policy productos_img_borrar on storage.objects for delete to authenticated
  using (case when bucket_id = 'productos' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' then tiene_permiso(((storage.foldername(name))[1])::uuid, 'catalogo.editar') else false end);
