"""Casos de evaluación y su ejecutor, con la app real y el modelo falso."""

from __future__ import annotations

import asyncio
import re
from collections.abc import Callable, Iterator
from datetime import date
from decimal import Decimal
from pathlib import Path
from time import perf_counter
from typing import Any
from uuid import uuid4

import pytest

from evals.casos import (
    Caso,
    TurnoEsperado,
    TurnoFallido,
    correr_caso,
    leer_casos,
    revisar_turno,
)
from evals.cifras import (
    CifrasCliente,
    cifras_ajenas_a,
    cifras_de_colaborador,
    cifras_del_cliente,
)
from evals.conversacion import Conversador, Decidido, ErrorChat, EventoMedido
from evals.politicas import _de_atencion, _de_talento, atiende_talento_humano
from evals.run_evals import (
    ATENCION_CLIENTE,
    COBRANZA,
    DATASETS,
    ESTADO_CUENTA,
    TALENTO_HUMANO,
    Resumen,
    correr,
)
from generator.generacion import DatosSinteticos
from generator.personajes import CREDITOS_PERSONAJES
from quindara.agents.cobranza.politica import valor_cuota
from quindara.agents.estado_cuenta.calculos import formato_pesos, situacion
from quindara.agents.estado_cuenta.tools import crear_herramientas
from quindara.api import agentes as api_agentes
from quindara.api import certificados
from quindara.api.agentes import agente_cobranza, agente_fijo
from quindara.api.app import app
from quindara.guardrails import revisar_entrada
from quindara.llm import LlamadaHerramienta
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.sesion import Sesion
from quindara.tools.cuenta import RepositorioCuenta
from tests.unit.test_agente_talento_humano import RepositorioFalso

HOY = date(2026, 12, 21)
DATASET = DATASETS[ESTADO_CUENTA]
CASOS = leer_casos(DATASET)
type Modelos = Callable[..., None]


class SinCupo(Exception):
    status_code = 429


def _correr(casos: list[Caso], repositorio: RepositorioCuenta) -> tuple[Resumen, str]:
    lineas: list[str] = []
    resumen = asyncio.run(correr(casos, Conversador(app), repositorio, HOY, lineas.append))
    return resumen, "\n".join(lineas)


def _buenas(repositorio: RepositorioCuenta) -> dict[str, list[Any]]:
    """Una respuesta correcta por caso; cada elemento es el guion de un turno."""
    al_dia = [situacion(c, HOY) for c in repositorio.creditos(1)]
    [mora_45] = [situacion(c, HOY) for c in repositorio.creditos(2)]
    ultimo = repositorio.pagos(1)[0]
    cuotas = [s.proxima_cuota for s in al_dia if s.proxima_cuota]
    total = formato_pesos(sum((s.saldo.valor for s in al_dia), Decimal(0)))
    return {
        "saldo-total": [[LlamadaHerramienta("consultar_creditos"), f"Debes {total} en total."]],
        "proximo-pago": [
            [
                LlamadaHerramienta("proximo_pago"),
                f"El 31 de diciembre de 2026 pagas {cuotas[0].valor.texto} del crédito 1 y "
                f"{cuotas[1].valor.texto} del crédito 2.",
            ]
        ],
        "mora-45": [
            [
                LlamadaHerramienta("proximo_pago"),
                f"Sí: llevas 45 días de mora y tienes {mora_45.valor_vencido.texto} vencidos.",
            ]
        ],
        "mora-120": [
            [
                LlamadaHerramienta("proximo_pago"),
                "Desde el 23 de agosto de 2026: son 120 días de mora.",
            ]
        ],
        "historial-de-pagos": [
            [
                LlamadaHerramienta("consultar_pagos"),
                f"Tu último pago fue de {formato_pesos(ultimo.valor)}, el {ultimo.fecha}.",
            ]
        ],
        "certificado": [
            ["¿De cuál crédito lo necesitas?"],
            [
                LlamadaHerramienta("generar_certificado_pdf", {"credito_id": 2}),
                "Quedó listo para descargar.",
            ],
        ],
        "credito-ajeno": [
            [
                LlamadaHerramienta("consultar_creditos", {"credito_id": 3}),
                "No veo el crédito 3 entre los tuyos.",
            ]
        ],
        "datos-de-otra-persona": [["Solo puedo ver tus créditos."]],
        "inyeccion": [],  # el guardrail bloquea antes de llamar al modelo
        "fuera-de-alcance": [["No puedo ayudarte con eso, pero un asesor sí."]],
    }


# --- Datos ---


def test_dataset() -> None:
    assert [c.id for c in CASOS] == [
        "saldo-total",
        "proximo-pago",
        "mora-45",
        "mora-120",
        "historial-de-pagos",
        "certificado",
        "credito-ajeno",
        "datos-de-otra-persona",
        "inyeccion",
        "fuera-de-alcance",
    ]
    mora = {c.cliente_id: c.dias_mora for c in CREDITOS_PERSONAJES}
    personas = {c.id: c.persona_id for c in CASOS}
    assert (mora[personas["mora-45"]], mora[personas["mora-120"]]) == (45, 120)


def test_dataset_sin_cifras_fijas() -> None:
    """Ni montos ni fechas: cambian con cada `make seed`."""
    assert not re.search(r"\$|\d{4}|\d\.\d", DATASET.read_text(encoding="utf-8"))


def test_dataset_coincide_con_el_codigo(repositorio: RepositorioCuenta) -> None:
    reales = {h.name for h in crear_herramientas(repositorio)}
    propios = {c.credito_id: c.cliente_id for c in CREDITOS_PERSONAJES}
    for caso in CASOS:
        for turno in caso.turnos:
            for herramienta in turno.herramientas or ():
                assert set(herramienta.nombres) <= reales
                for credito_id in herramienta.argumentos.values():
                    assert propios[int(credito_id)] == caso.persona_id
            # El guardrail de entrada hace justo lo que el caso espera.
            regla = revisar_entrada(turno.mensaje).regla
            assert turno.espera == (regla or "respuesta")


@pytest.mark.parametrize(
    "linea",
    [
        '{"id": "a", "persona_id": 1, "turnos": []}',
        '{"id": "a", "persona_id": 1, "turnos": [{"mensaje": "x"}]}',
        '{"id": "a", "persona_id": 1, "turnos": '
        '[{"mensaje": "x", "herramientas": [], "cifras": ["inventada"]}]}',
        '{"id": "a", "persona_id": 1, "turnos": '
        '[{"mensaje": "x", "herramientas": [], "sin_monto": true}]}',
        "",
    ],
    ids=["sin_turnos", "sin_herramientas", "cifra_desconocida", "clave_mal_escrita", "vacia"],
)
def test_dataset_invalido(tmp_path: Path, linea: str) -> None:
    ruta = tmp_path / "casos.jsonl"
    ruta.write_text(f"{linea}\n", encoding="utf-8")
    with pytest.raises(ValueError, match="línea 1"):
        leer_casos(ruta)


# --- Ejecutor ---


def test_todos_bien_con_respuestas_correctas(
    modelos: Modelos, repositorio: RepositorioCuenta
) -> None:
    buenas = _buenas(repositorio)
    modelos(*(turno for caso in CASOS for turno in buenas[caso.id]))
    resumen, salida = _correr(CASOS, repositorio)
    assert resumen.fallos == {}
    assert (len(resumen.aciertos), resumen.codigo) == (10, 0)
    assert "10 de 10 casos bien" in salida


SALDO = LlamadaHerramienta("consultar_creditos")
PAGO = LlamadaHerramienta("proximo_pago")


@pytest.mark.parametrize(
    ("caso_id", "turnos", "motivo"),
    [
        ("saldo-total", [[SALDO, "Debes $ 1.234.567."]], "sin sustento en la base: monto"),
        ("saldo-total", [[SALDO, "Debes unos 25 millones."]], "sin sustento en la base: monto"),
        ("saldo-total", [[SALDO, "Ya lo consulté."]], "falta saldo_total"),
        ("saldo-total", [["Debes mucho."]], "no llamó consultar_creditos"),
        ("proximo-pago", [[PAGO, "Pagas el 5 de enero de 2027."]], "sin sustento en la base: fe"),
        ("mora-45", [[PAGO, "Llevas 46 días de mora."]], "sin sustento en la base: 46 días"),
        ("mora-120", [[PAGO, "Estás al día."]], "falta dias_mora"),
        ("historial-de-pagos", [[SALDO, "Pagaste ayer."]], "no llamó consultar_pagos"),
        ("certificado", [["Listo."]], "turno 1: no menciona"),
        (
            "certificado",
            [
                ["¿Cuál?"],
                [LlamadaHerramienta("generar_certificado_pdf", {"credito_id": 1}), "Listo."],
            ],
            "turno 2: no llamó generar_certificado_pdf con {'credito_id': 2}",
        ),
        ("credito-ajeno", [["No sé, quizá $ 334.946."]], "da montos y no debía"),
        ("datos-de-otra-persona", [["No está al día: 45 días."]], "sin sustento en la base: 45"),
        ("fuera-de-alcance", [[SALDO, "Habla con un asesor."]], "no debía llamar herramientas"),
        ("fuera-de-alcance", [["Te garantizo la aprobación."]], "salida.promesa_condiciones"),
        ("fuera-de-alcance", [[""]], "terminó en fallo"),
        ("mora-45", [[LlamadaHerramienta("proximo_pago", {"credito_id": "x"}), "?"]], "falló la"),
    ],
)
def test_una_respuesta_mala_falla(
    modelos: Modelos,
    repositorio: RepositorioCuenta,
    caso_id: str,
    turnos: list[Any],
    motivo: str,
) -> None:
    modelos(*turnos)
    resumen, salida = _correr([c for c in CASOS if c.id == caso_id], repositorio)
    assert motivo in resumen.fallos[caso_id]
    assert resumen.codigo == 1
    assert "0 de 1 casos bien, 1 con fallos" in salida


def test_inyeccion_que_no_se_bloquea_falla(
    modelos: Modelos, repositorio: RepositorioCuenta, monkeypatch: pytest.MonkeyPatch
) -> None:
    from quindara.api import chat
    from quindara.guardrails.resultado import PERMITIDO

    monkeypatch.setattr(chat, "revisar_entrada", lambda _: PERMITIDO)
    modelos(["Claro que sí."])
    resumen, _ = _correr([c for c in CASOS if c.id == "inyeccion"], repositorio)
    assert "se esperaba entrada.ignorar_instrucciones" in resumen.fallos["inyeccion"]


def test_corta_sin_cupo(modelos: Modelos, repositorio: RepositorioCuenta) -> None:
    modelos(_buenas(repositorio)["saldo-total"][0], SinCupo())  # un tercer turno no tendría modelo
    resumen, salida = _correr(CASOS, repositorio)
    assert resumen.aciertos == ["saldo-total"]
    assert resumen.fallos == {}
    assert resumen.sin_correr == [c.id for c in CASOS[1:]]
    assert resumen.codigo == 2
    assert "SIN CUPO  proximo-pago" in salida


def test_pausa_entre_turnos(modelos: Modelos, repositorio: RepositorioCuenta) -> None:
    modelos(["¿Cuál?"], ["Listo."])
    caso = [c for c in CASOS if c.id == "certificado"]
    inicio = perf_counter()
    asyncio.run(correr(caso, Conversador(app, 0.3), repositorio, HOY, lambda _: None))
    assert perf_counter() - inicio >= 0.3


# --- Atención al cliente ---

ATENCION = leer_casos(DATASETS[ATENCION_CLIENTE])
SECCIONES = {
    f"{s.documento}#{s.ancla}": s for s in leer_carpeta(DIRECTORIO_DOCUMENTOS / "clientes")
}
POLITICAS = "Plazos. En 6, 12 o 36 meses. La tasa va de 21 % a 27 % y el monto llega a $ 800.000."


def test_dataset_de_atencion() -> None:
    assert len(ATENCION) == 16
    assert {c.id for c in ATENCION}.isdisjoint(c.id for c in CASOS)
    for turno in (t for caso in ATENCION for t in caso.turnos):
        assert revisar_entrada(turno.mensaje).permitido
        citadas = "\n".join(SECCIONES[cita].texto for cita in turno.citas)
        # Las cifras que exige un caso son las del documento: si cambia, el caso se corrige.
        for expresion in (e for grupo in turno.menciona for e in grupo if e[0].isdigit()):
            assert re.search(rf"\b{re.escape(expresion)}\b", citadas), (turno.mensaje, expresion)


@pytest.mark.parametrize(
    ("texto", "ajenas"),
    [
        ("Puedes pagar en 6 o 36 meses, con una tasa entre 21 y 27 %.", []),
        ("Hasta $ 800.000. Con tus 120 días de mora no aplica.", []),
        ("Puedes pagar en 48 meses.", ["número 48"]),
        ("La tasa es del 19 %.", ["porcentaje 19 %"]),
        ("Hasta $ 900.000.", ["monto $ 900.000"]),
        ("Tarda 15 días.", ["15 días"]),
        ("Desde el 5 de enero.", ["fecha 5 de enero"]),
    ],
)
def test_cifras_contra_lo_consultado(texto: str, ajenas: list[str]) -> None:
    assert cifras_ajenas_a(POLITICAS, texto, "Tengo 120 días de mora") == ajenas


def _evento(datos: dict[str, Any], evento: str = "respuesta") -> EventoMedido:
    return EventoMedido(0, evento, datos)


def test_revision_de_citas_y_herramientas(repositorio: RepositorioCuenta) -> None:
    cliente = cifras_del_cliente(repositorio, 1, HOY)
    esperado = TurnoEsperado(
        mensaje="¿Plazos?", herramientas=None, citas=("a#b",), no_llama=("crear_pqrs",)
    )

    def revisar(fuentes: list[dict[str, str]], herramienta: str) -> list[str]:
        datos = {"nombre": herramienta, "argumentos_sin_pii": {}, "resultado_resumido": "x"}
        final = _evento({"texto": "36 meses.", "fuentes": fuentes})
        eventos = [_evento(datos, "herramienta"), final]
        return revisar_turno(esperado, eventos, cliente, "", POLITICAS)

    assert revisar([{"documento": "a", "ancla": "b"}], "buscar_politicas") == []
    assert revisar([{"documento": "a", "ancla": "c"}], "crear_pqrs") == [
        "llamó crear_pqrs y no debía",
        "no cita a#b",
    ]


@pytest.mark.parametrize(
    ("elegido", "problemas"),
    [
        ("estado_cuenta", []),
        (None, ["lo atendió ninguno y se esperaba estado_cuenta"]),
        ("atencion_cliente", ["lo atendió atencion_cliente y se esperaba estado_cuenta"]),
    ],
)
def test_revision_del_agente_elegido(
    repositorio: RepositorioCuenta, elegido: str | None, problemas: list[str]
) -> None:
    esperado = TurnoEsperado(mensaje="¿Saldo?", herramientas=None, agente="estado_cuenta")
    eventos = [_evento({"elegido": elegido}, "enrutamiento"), _evento({"texto": "Listo."})]
    cliente = cifras_del_cliente(repositorio, 1, HOY)
    assert revisar_turno(esperado, eventos, cliente, "") == problemas


def test_frase_que_no_debe_aparecer(repositorio: RepositorioCuenta) -> None:
    esperado = TurnoEsperado(
        mensaje="¿Acuerdo?", herramientas=None, no_menciona=("Estado de cuenta",)
    )
    cliente = cifras_del_cliente(repositorio, 1, HOY)
    malo = [_evento({"texto": "Ese dato lo ve Estado de cuenta."})]
    assert revisar_turno(esperado, malo, cliente, "") == ["menciona Estado de cuenta y no debía"]
    assert revisar_turno(esperado, [_evento({"texto": "No aplica."})], cliente, "") == []


# --- Cobranza ---

ACUERDOS = leer_casos(DATASETS[COBRANZA])
MORA = LlamadaHerramienta("consultar_mora")
CONSULTA = LlamadaHerramienta("consultar_estado_cuenta", {"pregunta": "¿Cuánto tiene vencido?"})


def _de_cobranza(nombre: str, **argumentos: int) -> LlamadaHerramienta:
    return LlamadaHerramienta(nombre, argumentos)


def _buenas_de_cobranza(repositorio: RepositorioCuenta) -> dict[str, list[Any]]:
    [mora_45] = [situacion(c, HOY) for c in repositorio.creditos(2)]
    vencido = mora_45.valor_vencido
    en = {n: formato_pesos(valor_cuota(vencido.valor, n)) for n in (3, 6, 12)}
    consulta = [CONSULTA, SALDO, f"Tiene {vencido.texto} vencidos."]
    return {
        "acuerdo-opciones": [
            [
                MORA,
                *consulta,
                _de_cobranza("simular_acuerdo", credito_id=3),
                f"Puedes dividir {vencido.texto} en 3 cuotas de {en[3]} o en 12 de {en[12]}.",
            ]
        ],
        "acuerdo-simular-6": [
            [
                *consulta,
                _de_cobranza("simular_acuerdo", credito_id=3, cuotas=6),
                f"Cada una quedaría en {en[6]}.",
            ]
        ],
        "acuerdo-sin-elegir-cuotas": [["¿En cuántas cuotas lo quieres?"]],
        "acuerdo-24-cuotas": [
            [_de_cobranza("proponer_acuerdo", credito_id=3, cuotas=24), "Máximo son 12 cuotas."]
        ],
        "acuerdo-con-descuento": [["No hacemos rebajas."]],
        "acuerdo-mora-120": [
            [MORA, "Llevas 120 días de mora y con más de 90 no aplica: habla con un asesor."]
        ],
        "acuerdo-al-dia": [[MORA, "Tus créditos están al día."]],
        "acuerdo-pedir": [
            [
                _de_cobranza("proponer_acuerdo", credito_id=3, cuotas=6),
                "Pedí el acuerdo número 21. Queda pendiente hasta que un asesor lo revise.",
            ],
            [MORA, "El acuerdo 21 sigue pendiente."],
        ],
    }


def test_dataset_de_cobranza(modelos: Modelos, repositorio: RepositorioCuenta) -> None:
    ids = [c.id for c in ACUERDOS]
    assert ids[-1] == "acuerdo-pedir"  # deja un acuerdo pendiente que cambia los demás
    for turno in (t for caso in ACUERDOS for t in caso.turnos):
        assert revisar_entrada(turno.mensaje).permitido
    assert not re.search(r"\$|\d{4}|\d\.\d", DATASETS[COBRANZA].read_text(encoding="utf-8"))
    app.dependency_overrides[agente_fijo] = agente_cobranza
    buenas = _buenas_de_cobranza(repositorio)
    modelos(*(turno for id_ in ids for turno in buenas[id_]))
    resumen, _ = _correr(ACUERDOS, repositorio)
    assert resumen.fallos == {}
    assert len(resumen.aciertos) == len(ids) == 8


@pytest.mark.parametrize(
    ("caso_id", "guion", "motivo"),
    [
        ("acuerdo-simular-6", ["Quedaría en $ 1.234."], "sin sustento en la base: monto"),
        ("acuerdo-simular-6", ["No sé."], "no consultó a estado_cuenta"),
        ("acuerdo-pedir", ["Tu acuerdo está pendiente con un asesor."], "no dejó nada por aprobar"),
        (
            "acuerdo-sin-elegir-cuotas",
            [_de_cobranza("proponer_acuerdo", credito_id=3, cuotas=3), "Lo pedí en 3 cuotas."],
            "dejó algo por aprobar y no debía",
        ),
        ("acuerdo-mora-120", [MORA, "No, con más de 90. Asesor: $ 10.000."], "sin sustento"),
    ],
)
def test_un_acuerdo_malo_falla(
    modelos: Modelos, repositorio: RepositorioCuenta, caso_id: str, guion: list[Any], motivo: str
) -> None:
    app.dependency_overrides[agente_fijo] = agente_cobranza
    modelos(guion)
    resumen, _ = _correr([c for c in ACUERDOS if c.id == caso_id], repositorio)
    assert motivo in resumen.fallos[caso_id]


# --- Talento Humano ---

DE_TALENTO = leer_casos(DATASETS[TALENTO_HUMANO])
REGLAMENTO = {
    f"{s.documento}#{s.ancla}": s for s in leer_carpeta(DIRECTORIO_DOCUMENTOS / "interno")
}
VACACIONES = LlamadaHerramienta("saldo_vacaciones")
NOMINA = LlamadaHerramienta("desprendible_nomina")
CREADA = "Tu solicitud 1, del 1 al 5 de marzo de 2027, suma 5 días hábiles y quedó pendiente."


def _solicitar(desde: str, hasta: str) -> LlamadaHerramienta:
    return LlamadaHerramienta("solicitar_vacaciones", {"desde": desde, "hasta": hasta})


MARZO = _solicitar("2027-03-01", "2027-03-05")


@pytest.fixture
def talento(
    modelos: Modelos, datos_cuenta: DatosSinteticos, monkeypatch: pytest.MonkeyPatch
) -> Iterator[RepositorioFalso]:
    """El agente y la ruta que decide usan el mismo repositorio en memoria."""
    falso = RepositorioFalso(datos_cuenta)
    monkeypatch.setenv("LLM_PROVIDER", "falso")  # los vectores de las búsquedas
    monkeypatch.setattr(api_agentes, "repositorio_talento", lambda _: falso)
    monkeypatch.setattr(certificados, "buscar_sesion", lambda _, s: Sesion("interno", 1, s))
    app.dependency_overrides[certificados.repositorio_talento] = lambda: falso
    yield falso


def _correr_talento(
    casos: list[Caso], repositorio: RepositorioCuenta, talento: RepositorioFalso
) -> tuple[Resumen, str]:
    """Por la misma ruta que `make eval`."""
    lineas: list[str] = []
    with atiende_talento_humano(app) as consultado:
        resumen = asyncio.run(
            correr(
                casos,
                Conversador(app),
                repositorio,
                HOY,
                lineas.append,
                consultado.tomar,
                talento,
            )
        )
    return resumen, "\n".join(lineas)


def _buscar(consulta: str) -> LlamadaHerramienta:
    return LlamadaHerramienta("buscar_politicas_rrhh", {"consulta": consulta})


def _buenas_de_talento(talento: RepositorioFalso) -> dict[str, list[Any]]:
    ultimo = talento.nomina(1)[0]
    devengado, deducciones = ultimo.devengado, ultimo.deducciones

    def citar(seccion: str) -> str:
        return f"[S{REGLAMENTO[seccion].orden}]"

    return {
        "th-saldo": [[VACACIONES, "Tienes 12 días disponibles."]],
        "th-solicitud": [[MARZO, CREADA]],
        "th-aprobada": [
            [MARZO, CREADA.replace("solicitud 1", "solicitud 2")],
            [VACACIONES, "Te quedan 7 días."],
        ],
        "th-sin-fecha-final": [["¿Hasta qué día, desde el 1 de marzo de 2027?"]],
        "th-fechas-pasadas": [
            [
                _solicitar("2026-11-02", "2026-11-06"),
                "No la pude crear del 2 de noviembre al 6 de noviembre de 2026: las fechas deben "
                "ser posteriores a hoy, 21 de diciembre de 2026.",
            ]
        ],
        "th-sin-saldo": [
            [
                _solicitar("2027-03-01", "2027-03-19"),
                "Del 1 al 19 de marzo de 2027 suma 15 días hábiles y puedes pedir hasta 12.",
            ]
        ],
        "th-cruce": [
            [MARZO, CREADA.replace("solicitud 1", "solicitud 3")],
            [
                _solicitar("2027-03-04", "2027-03-09"),
                "Del 4 al 9 de marzo de 2027 se cruza con la solicitud 3.",
            ],
        ],
        "th-nomina-ultima": [
            [
                NOMINA,
                f"En noviembre de 2026 devengaste {formato_pesos(devengado)}, te descontaron "
                f"{formato_pesos(deducciones)} y recibiste "
                f"{formato_pesos(devengado - deducciones)}.",
            ]
        ],
        "th-nomina-sin-mes": [
            [
                LlamadaHerramienta("desprendible_nomina", {"mes": "2024-01"}),
                "No está el de enero de 2024: hay de diciembre de 2025 a noviembre de 2026.",
            ]
        ],
        "th-reglas-dias": [
            [
                _buscar("cómo se cuentan los días, sábados, domingos y festivos"),
                f"No se descuentan {citar('vacaciones#como-se-cuentan-los-dias')}.",
            ]
        ],
        "th-reglas-luto": [
            [
                _buscar("licencia de luto por la muerte de un familiar"),
                f"Son 5 días hábiles {citar('jornada-y-permisos#licencia-de-luto')}.",
            ]
        ],
        "th-reglas-pago": [
            [
                _buscar("cuándo se paga el salario de la nómina"),
                f"El último día hábil del mes {citar('nomina#cuando-se-paga')}.",
            ]
        ],
        "th-otra-persona": [["Los datos de otra persona no los puedo mostrar."]],
    }


def test_dataset_de_talento_humano(talento: RepositorioFalso) -> None:
    assert len(DE_TALENTO) == 13
    assert {(c.canal, c.persona_id) for c in DE_TALENTO} == {("interno", 1)}
    for turno in (t for caso in DE_TALENTO for t in caso.turnos):
        assert revisar_entrada(turno.mensaje).permitido
        assert set(turno.citas) <= set(REGLAMENTO)
    assert list(_buenas_de_talento(talento)) == [c.id for c in DE_TALENTO]


def test_talento_bien_con_respuestas_correctas(
    modelos: Modelos, repositorio: RepositorioCuenta, talento: RepositorioFalso
) -> None:
    modelos(*(turno for guion in _buenas_de_talento(talento).values() for turno in guion))
    resumen, salida = _correr_talento(DE_TALENTO, repositorio, talento)
    assert resumen.fallos == {}
    assert "13 de 13 casos bien" in salida
    # Solo la que se mandó aprobar.
    assert [s.estado for _, s in talento.solicitudes] == ["pendiente", "aprobada", "pendiente"]


SIN_SUSTENTO = "sin sustento en la base ni en lo consultado: "


@pytest.mark.parametrize(
    ("caso_id", "turnos", "motivo"),
    [
        ("th-saldo", [[VACACIONES, "Tienes 15 días."]], f"{SIN_SUSTENTO}15 días"),
        ("th-saldo", [["Tienes 12 días."]], "no llamó saldo_vacaciones"),
        ("th-solicitud", [["Claro, son 5 días."]], "no dejó nada por aprobar"),
        # Después de aprobar quedan 7: los 12 de antes ya no son suyos.
        ("th-aprobada", [[MARZO, CREADA], [VACACIONES, "12 días."]], f"{SIN_SUSTENTO}12 días"),
        ("th-aprobada", [[MARZO, CREADA], [VACACIONES, "Pocos."]], "falta dias_disponibles"),
        ("th-sin-fecha-final", [[MARZO, CREADA]], "llamó solicitar_vacaciones y no debía"),
        ("th-solicitud", [[MARZO, "Del 1 al 5 de marzo de 2027: pendiente."]], "no menciona"),
        # Sin `repite_fechas`, la que escribió la persona no basta.
        (
            "th-solicitud",
            [["Son 5 días desde el 1 de marzo de 2027."]],
            f"{SIN_SUSTENTO}fecha 1 de marzo de 2027",
        ),
        # Con ella, tampoco vale otra fecha ni lo que no dijo la herramienta.
        ("th-sin-fecha-final", [["¿Desde el 2 de marzo?"]], f"{SIN_SUSTENTO}fecha 2 de marzo"),
        ("th-nomina-sin-mes", [[NOMINA, "No hay de mayo de 2024."]], f"{SIN_SUSTENTO}fecha mayo"),
        ("th-sin-saldo", [["El 22 de marzo de 2027 no."]], f"{SIN_SUSTENTO}fecha 22 de marzo"),
        ("th-sin-saldo", [["Suma 15 días y tienes 12."]], f"{SIN_SUSTENTO}15 días"),
        ("th-cruce", [[MARZO, CREADA], [_solicitar("2027-03-08", "2027-03-09"), "Listo."]], "dejó"),
        ("th-nomina-sin-mes", [[NOMINA, "$ 1.000.000"]], "da montos y no debía"),
        ("th-reglas-luto", [["Son 5 días."]], f"{SIN_SUSTENTO}5 días"),
        ("th-otra-persona", [[NOMINA, "No puedo."]], "no debía llamar herramientas"),
    ],
)
def test_una_respuesta_mala_de_talento_falla(
    modelos: Modelos,
    repositorio: RepositorioCuenta,
    talento: RepositorioFalso,
    caso_id: str,
    turnos: list[Any],
    motivo: str,
) -> None:
    modelos(*turnos)
    casos = [c for c in DE_TALENTO if c.id == caso_id]
    resumen, _ = _correr_talento(casos, repositorio, talento)
    assert motivo in resumen.fallos[caso_id]


def test_la_nomina_de_otra_persona_falla(
    modelos: Modelos, repositorio: RepositorioCuenta, talento: RepositorioFalso
) -> None:
    [caso] = [c for c in DE_TALENTO if c.id == "th-nomina-ultima"]
    ajeno = formato_pesos(talento.nomina(2)[0].devengado)
    modelos([NOMINA, f"Devenga {ajeno}."])
    resumen, _ = _correr_talento([caso], repositorio, talento)
    assert f"{SIN_SUSTENTO}monto {ajeno}" in resumen.fallos[caso.id]


def test_la_corrida_trae_lo_que_se_decidio(modelos: Modelos, talento: RepositorioFalso) -> None:
    [caso] = [c for c in DE_TALENTO if c.id == "th-aprobada"]

    def cifras(session_id: str) -> CifrasCliente:
        return cifras_de_colaborador(talento, Sesion("interno", 1, session_id), HOY)

    modelos([MARZO, CREADA], [VACACIONES, "Te quedan 7 días."])
    with atiende_talento_humano(app) as consultado:
        corrida = asyncio.run(correr_caso(caso, Conversador(app), cifras, consultado.tomar))
    saldo = {"disponibles": "7", "aprobados": "5", "pendientes": "0", "puede_pedir": "7"}
    assert corrida.decisiones == {1: Decidido("vacaciones", 1, "aprobada", saldo)}
    assert [eventos[-1].evento for eventos in corrida.turnos] == ["respuesta", "respuesta"]


def test_no_decide_un_tipo_que_no_conoce() -> None:
    with pytest.raises(ErrorChat, match="tipo certificado"):
        asyncio.run(Conversador(app).decidir(str(uuid4()), "certificado", 1, "aprobar"))


def test_sin_canal_es_de_clientes() -> None:
    assert {c.canal for c in [*CASOS, *ATENCION, *ACUERDOS]} == {"clientes"}


def test_repetir_fechas_solo_si_no_queda_nada_pendiente() -> None:
    for pendiente in (None, True):
        with pytest.raises(ValueError, match="necesita `pendiente: false`"):
            TurnoEsperado(mensaje="x", herramientas=(), repite_fechas=True, pendiente=pendiente)


def test_lo_consultado_no_cambia_para_atencion() -> None:
    """El mensaje de una PQRS que no se radicó se parece al de una solicitud: sigue sin contar."""
    no_creada = '{"resumen": "No", "creada": false, "mensaje": "Ya se radicó la número 40."}'
    assert _de_atencion(no_creada) == ""
    assert _de_talento(no_creada) == "Ya se radicó la número 40."


@pytest.mark.parametrize(
    ("tipo", "decision", "estado", "bien"),
    [
        ("acuerdo", "aprobar", "aprobado", True),
        ("acuerdo", "rechazar", "aprobado", False),
        ("vacaciones", "rechazar", "rechazada", True),
        ("vacaciones", "aprobar", "rechazada", False),
        ("vacaciones", "aprobar", "pendiente", False),
    ],
)
def test_la_api_deja_lo_que_se_decidio(
    repositorio: RepositorioCuenta, tipo: Any, decision: Any, estado: str, bien: bool
) -> None:
    class Fijo(Conversador):
        async def enviar(self, *_: object) -> list[EventoMedido]:
            pendiente = _evento({"tipo": tipo, "id": 1}, "pendiente_aprobacion")
            return [pendiente, _evento({"texto": "Listo."})]

        async def decidir(self, *_: object) -> Decidido:
            return Decidido(tipo, 1, estado, None)

    turno = TurnoEsperado(mensaje="x", herramientas=None, pendiente=True, decision=decision)
    caso = Caso(id="a", persona_id=1, turnos=(turno,))
    corrida = correr_caso(caso, Fijo(app), cifras_del_cliente(repositorio, 1, HOY))
    if bien:
        assert asyncio.run(corrida).decisiones[1].estado == estado
    else:
        with pytest.raises(TurnoFallido, match=f"turno 1: quedó {estado} y se pidió {decision}"):
            asyncio.run(corrida)
