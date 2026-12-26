-- Chat en vivo público: códigos de 30 días, topes por mensajes y datos que se renuevan cada día.

-- "codigo" guarda el SHA-256 del código: el código solo se ve al crearlo.
ALTER TABLE codigos_acceso DROP CONSTRAINT codigos_acceso_check;
ALTER TABLE codigos_acceso ALTER COLUMN vence SET DEFAULT now() + interval '30 days';
ALTER TABLE codigos_acceso
    ADD CONSTRAINT codigos_acceso_vence_check CHECK (vence <= creado_en + interval '30 days');

-- El cupo gratis del modelo se cuenta por llamadas: el tope diario es de mensajes, no de tokens.
ALTER TABLE uso_diario ADD COLUMN mensajes integer NOT NULL DEFAULT 0 CHECK (mensajes >= 0);

CREATE TABLE uso_conversaciones (
    session_id text    PRIMARY KEY,
    codigo     text    NOT NULL REFERENCES codigos_acceso (codigo) ON DELETE CASCADE,
    mensajes   integer NOT NULL DEFAULT 0 CHECK (mensajes >= 0)
);

-- Una sola fila: el día para el que se generaron los datos sintéticos.
CREATE TABLE datos_del_dia (
    unica boolean PRIMARY KEY DEFAULT true CHECK (unica),
    fecha date    NOT NULL
);
