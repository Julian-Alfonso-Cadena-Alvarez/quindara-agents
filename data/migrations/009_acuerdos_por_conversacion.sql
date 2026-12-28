-- En la demo varias personas conversan a la vez como el mismo cliente. Cada acuerdo queda atado a la
-- conversación que lo pidió: solo ella lo ve y solo desde ella se aprueba o se rechaza.
-- NULL: acuerdo del historial sintético, anterior a cualquier conversación.
-- Sin clave foránea, como uso_conversaciones: las sesiones se vacían con los datos del día.
ALTER TABLE acuerdos ADD COLUMN session_id text;

DROP INDEX acuerdos_un_pendiente_por_credito;
-- Solo un acuerdo pendiente por crédito en cada conversación.
CREATE UNIQUE INDEX acuerdos_un_pendiente_por_conversacion
    ON acuerdos (credito_id, session_id) NULLS NOT DISTINCT WHERE estado = 'pendiente';
