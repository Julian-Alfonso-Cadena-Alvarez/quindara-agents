-- En la demo varias personas conversan a la vez como la misma colaboradora. Cada solicitud queda
-- atada a la conversación que la pidió, igual que los acuerdos (009). NULL: de ninguna conversación.
ALTER TABLE solicitudes_vacaciones ADD COLUMN IF NOT EXISTS session_id text;
CREATE INDEX IF NOT EXISTS solicitudes_vacaciones_conversacion_idx
    ON solicitudes_vacaciones (empleado_id, session_id);
