-- Una fila por sección de los documentos de políticas, con lo necesario para citarla.
-- La tabla está vacía hasta el primer `make index`: por eso las columnas no llevan valor por
-- defecto, y con filas previas esta migración falla en vez de inventarlo.

ALTER TABLE documentos
    ADD COLUMN documento text    NOT NULL,  -- slug del archivo: productos-y-tasas
    ADD COLUMN seccion   text    NOT NULL,  -- título de la sección
    ADD COLUMN ancla     text    NOT NULL,  -- título en minúsculas, sin tildes y con guiones
    ADD COLUMN orden     integer NOT NULL CHECK (orden > 0),  -- posición dentro del canal
    ADD CONSTRAINT documentos_ancla_unica UNIQUE (canal, documento, ancla),
    -- El agente cita con este número, así que no se puede repetir.
    ADD CONSTRAINT documentos_orden_unico UNIQUE (canal, orden);
