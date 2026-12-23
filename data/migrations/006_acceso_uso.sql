-- Códigos de acceso al modo en vivo y consumo diario de tokens.

CREATE TABLE codigos_acceso (
    codigo          text        PRIMARY KEY,
    empresa         text        NOT NULL,
    creado_en       timestamptz NOT NULL DEFAULT now(),
    -- Vence a los 7 días de creado.
    vence           timestamptz NOT NULL DEFAULT now() + interval '7 days',
    mensajes_usados integer     NOT NULL DEFAULT 0 CHECK (mensajes_usados >= 0),
    CHECK (vence <= creado_en + interval '7 days')
);

-- El tope diario es configuración de la aplicación; aquí solo se acumula el consumo.
CREATE TABLE uso_diario (
    fecha  date   PRIMARY KEY,
    tokens bigint NOT NULL DEFAULT 0 CHECK (tokens >= 0)
);
