"""Listas propias del repo para armar datos sintéticos.

Nombres y apellidos comunes en Colombia combinados al azar; cargos, áreas, salarios y textos
escritos para este repo. Nada se copió de una empresa real.
"""

from __future__ import annotations

from decimal import Decimal

NOMBRES_FEMENINOS: tuple[str, ...] = (
    "Adriana",
    "Alejandra",
    "Ana María",
    "Ángela",
    "Camila",
    "Carolina",
    "Catalina",
    "Claudia",
    "Daniela",
    "Diana",
    "Estefanía",
    "Gloria",
    "Isabella",
    "Juliana",
    "Liliana",
    "Lina",
    "Luisa Fernanda",
    "Manuela",
    "María José",
    "Natalia",
    "Paola",
    "Sandra",
    "Sara",
    "Sofía",
    "Tatiana",
    "Valeria",
    "Viviana",
    "Yolanda",
)

NOMBRES_MASCULINOS: tuple[str, ...] = (
    "Alejandro",
    "Andrés",
    "Camilo",
    "Carlos",
    "Cristian",
    "Daniel",
    "David",
    "Diego",
    "Esteban",
    "Felipe",
    "Fernando",
    "Gustavo",
    "Hernán",
    "Javier",
    "Jhon Jairo",
    "Juan Pablo",
    "Julián",
    "Luis Eduardo",
    "Mateo",
    "Mauricio",
    "Miguel Ángel",
    "Nicolás",
    "Óscar",
    "Ricardo",
    "Santiago",
    "Sebastián",
    "Sergio",
    "Wilson",
)

APELLIDOS: tuple[str, ...] = (
    "Acosta",
    "Aguirre",
    "Álvarez",
    "Arango",
    "Benítez",
    "Bermúdez",
    "Botero",
    "Cardona",
    "Castaño",
    "Castro",
    "Duque",
    "Echeverri",
    "Escobar",
    "Franco",
    "Galeano",
    "García",
    "Giraldo",
    "Gómez",
    "Henao",
    "Hernández",
    "Jaramillo",
    "Londoño",
    "López",
    "Marín",
    "Martínez",
    "Montoya",
    "Muñoz",
    "Naranjo",
    "Orozco",
    "Osorio",
    "Ospina",
    "Patiño",
    "Pérez",
    "Quintero",
    "Ramírez",
    "Restrepo",
    "Rincón",
    "Rodríguez",
    "Salazar",
    "Sánchez",
    "Suárez",
    "Torres",
    "Valencia",
    "Vargas",
    "Velásquez",
    "Zapata",
)

# Productos de crédito: código, monto mínimo y máximo (COP), tasa EA mínima y máxima (fracción).
PRODUCTOS: dict[str, tuple[int, int, Decimal, Decimal]] = {
    "consumo": (800_000, 12_000_000, Decimal("0.2100"), Decimal("0.2700")),
    "libre_inversion": (3_000_000, 45_000_000, Decimal("0.1800"), Decimal("0.2500")),
}

# Plazos posibles en meses y su peso relativo.
PLAZOS_MESES: tuple[int, ...] = (6, 12, 18, 24, 36)
PESOS_PLAZOS: tuple[int, ...] = (1, 3, 3, 3, 2)

# Canales de pago (códigos de `canales_pago`) y su peso relativo.
CANALES_PAGO: tuple[str, ...] = ("pse", "efectivo", "tarjeta", "debito_automatico", "corresponsal")
PESOS_CANALES_PAGO: tuple[int, ...] = (5, 2, 2, 3, 2)

# Canales de contacto (códigos de `canales_contacto`).
CANALES_CONTACTO: tuple[str, ...] = ("sms", "email", "whatsapp", "llamada")

RESULTADOS_GESTION: tuple[str, ...] = (
    "Sin respuesta",
    "Mensaje entregado",
    "Cliente promete pagar esta semana",
    "Cliente solicita información de acuerdo de pago",
    "Cliente informa dificultades económicas",
    "Número no contesta",
    "Cliente pide ser contactado más tarde",
)

TIPOS_PQRS: tuple[str, ...] = ("peticion", "queja", "reclamo", "sugerencia")
ESTADOS_PQRS: tuple[str, ...] = ("radicada", "en_tramite", "resuelta", "cerrada")
PESOS_ESTADOS_PQRS: tuple[int, ...] = (2, 3, 3, 2)

DESCRIPCIONES_PQRS: dict[str, tuple[str, ...]] = {
    "peticion": (
        "Solicito certificado de deuda actualizado.",
        "Solicito el plan de pagos de mi crédito.",
        "Quiero actualizar mis datos de contacto.",
        "Solicito paz y salvo del crédito cancelado.",
    ),
    "queja": (
        "La atención en la oficina fue demorada.",
        "Recibí demasiados mensajes de cobro en un mismo día.",
        "No me respondieron por el chat.",
    ),
    "reclamo": (
        "El pago por PSE no se ve reflejado en mi crédito.",
        "Me cobraron un valor distinto al de la cuota pactada.",
        "El débito automático se aplicó dos veces.",
    ),
    "sugerencia": (
        "Sería útil recibir un recordatorio antes del vencimiento.",
        "Propongo habilitar más corresponsales bancarios.",
        "Me gustaría descargar el certificado desde la página.",
    ),
}

# Áreas internas, su peso relativo y sus cargos con salario mensual base (COP).
AREAS: dict[str, tuple[int, tuple[tuple[str, int], ...]]] = {
    "Cobranza": (
        4,
        (
            ("Asesor de cobranza", 2_100_000),
            ("Analista de cobranza", 3_200_000),
            ("Coordinador de cobranza", 5_400_000),
        ),
    ),
    "Servicio al cliente": (
        4,
        (
            ("Asesor de servicio", 1_900_000),
            ("Analista de PQRS", 2_900_000),
            ("Coordinador de servicio", 4_800_000),
        ),
    ),
    "Comercial": (
        3,
        (
            ("Asesor comercial", 2_300_000),
            ("Ejecutivo comercial", 3_600_000),
            ("Gerente comercial", 9_500_000),
        ),
    ),
    "Riesgo": (
        2,
        (
            ("Analista de crédito", 3_400_000),
            ("Analista de riesgo", 4_200_000),
            ("Jefe de riesgo", 8_200_000),
        ),
    ),
    "Operaciones": (
        2,
        (
            ("Auxiliar de operaciones", 1_800_000),
            ("Analista de operaciones", 3_000_000),
        ),
    ),
    "Tecnología": (
        2,
        (
            ("Desarrollador", 5_800_000),
            ("Analista de soporte", 3_100_000),
            ("Líder de tecnología", 10_500_000),
        ),
    ),
    "Finanzas": (
        1,
        (
            ("Auxiliar contable", 2_000_000),
            ("Contador", 4_900_000),
        ),
    ),
    "Talento Humano": (
        1,
        (
            ("Analista de talento humano", 3_000_000),
            ("Jefe de talento humano", 7_000_000),
        ),
    ),
}
