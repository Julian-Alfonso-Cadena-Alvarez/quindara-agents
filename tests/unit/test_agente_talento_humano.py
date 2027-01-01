"""Talento Humano: herramientas, reglas de vacaciones, citas y `/chat`, sin base."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Callable, Iterator, Sequence
from dataclasses import replace
from datetime import date
from decimal import Decimal
from functools import partial
from typing import Any, Literal
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from generator.generacion import DatosSinteticos
from quindara.agents.citas import leer_citas
from quindara.agents.comun import AgenteChat
from quindara.agents.estado_cuenta.calculos import formato_pesos
from quindara.agents.talento_humano.agent import NOMBRE, PROMPT, crear_agente
from quindara.agents.talento_humano.eventos import datos_de
from quindara.agents.talento_humano.reglas import (
    SolicitudNoValida,
    contar_dias_habiles,
    dias_de_la_solicitud,
    leer_fecha,
)
from quindara.agents.talento_humano.tools import crear_herramientas
from quindara.api import chat as modulo_chat
from quindara.api.agentes import agente_fijo, agentes_del_canal
from quindara.api.app import app
from quindara.guardrails import MENSAJES, Regla, revisar_salida
from quindara.llm import LlamadaHerramienta, ModeloFalso
from quindara.llm.embeddings import Vector, vector_falso
from quindara.rag.documentos import DIRECTORIO_DOCUMENTOS, leer_carpeta
from quindara.sesion import Sesion, SesionRechazada, Turno, kwargs_de_sesion
from quindara.tools.politicas import SeccionHallada
from quindara.tools.talento import (
    Colaborador,
    EstadoSolicitud,
    MesNomina,
    Solicitud,
    Vacaciones,
)
from tests.unit.test_chat import cuerpo, leer_sse

SECCIONES = leer_carpeta(DIRECTORIO_DOCUMENTOS / "interno")
LAURA = 1
HOY = date(2026, 12, 21)  # lunes; la fecha de los datos de `datos_cuenta`
NOMBRES_ESTADO: dict[EstadoSolicitud, str] = {
    "pendiente": "Pendiente de aprobación",
    "aprobada": "Aprobada",
}


class RepositorioFalso:
    """Los datos del generador, el reglamento real y las solicitudes en memoria, cada una de la
    conversación que la pidió."""

    def __init__(self, datos: DatosSinteticos) -> None:
        self._datos = datos
        self.solicitudes: list[tuple[int, Solicitud]] = []
        self._de: dict[int, str] = {}  # la conversación de cada solicitud; `agregar` no le pone
        self.canales: list[str] = []
        self.consultados: set[int] = set()

    def buscar(self, canal: str, vector: Vector, limite: int) -> tuple[SeccionHallada, ...]:
        self.canales.append(canal)

        def parecido(texto: str) -> float:
            otro = vector_falso(texto)
            norma = sum(x * x for x in otro) ** 0.5
            return float(sum(x * y for x, y in zip(vector, otro, strict=True)) / norma)

        orden = sorted(SECCIONES, key=lambda s: -parecido(s.para_vector))
        return tuple(
            SeccionHallada(s.documento, s.titulo, s.seccion, s.ancla, s.orden, s.texto)
            for s in orden[:limite]
        )

    def vacaciones(self, sesion: Sesion) -> Vacaciones:
        self.consultados.add(sesion.persona_id)
        suyas = tuple(
            s
            for e, s in self.solicitudes
            if e == sesion.persona_id and self._de.get(s.id) in (None, sesion.session_id)
        )
        aprobados = sum(
            (s.dias for s in suyas if s.estado == "aprobada" and s.id in self._de), Decimal(0)
        )
        return Vacaciones(self._saldo(sesion.persona_id) - aprobados, suyas, aprobados)

    def crear_solicitud(
        self,
        sesion: Sesion,
        desde: date,
        hasta: date,
        dias: int,
        validar: Callable[[Vacaciones], None],
    ) -> int:
        validar(self.vacaciones(sesion))
        self.agregar(sesion.persona_id, desde, hasta, dias)
        self._de[len(self.solicitudes)] = sesion.session_id
        return len(self.solicitudes)

    def solicitud(self, sesion: Sesion, solicitud_id: int) -> tuple[Solicitud, Vacaciones]:
        if self._de.get(solicitud_id) != sesion.session_id:
            raise LookupError
        return self.solicitudes[solicitud_id - 1][1], self.vacaciones(sesion)

    def decidir(
        self,
        sesion: Sesion,
        solicitud_id: int,
        estado: Literal["aprobada", "rechazada"],
        quien: str,
    ) -> tuple[Solicitud, Vacaciones] | None:
        solicitud, _ = self.solicitud(sesion, solicitud_id)
        if solicitud.estado != "pendiente":
            return None
        decidida = replace(solicitud, estado=estado)
        self.solicitudes[solicitud_id - 1] = (sesion.persona_id, decidida)
        return self.solicitud(sesion, solicitud_id)

    def colaborador(self, empleado_id: int) -> Colaborador:
        [cargo] = [e.cargo for e in self._datos.empleados if e.id == empleado_id]
        return Colaborador(cargo, self._saldo(empleado_id))

    def _saldo(self, empleado_id: int) -> Decimal:
        [saldo] = [
            v.dias_disponibles for v in self._datos.vacaciones if v.empleado_id == empleado_id
        ]
        return saldo

    def agregar(
        self,
        empleado_id: int,
        desde: date,
        hasta: date,
        dias: int,
        estado: EstadoSolicitud = "pendiente",
    ) -> None:
        numero = len(self.solicitudes) + 1
        nueva = Solicitud(numero, desde, hasta, Decimal(dias), estado, NOMBRES_ESTADO[estado])
        self.solicitudes.append((empleado_id, nueva))

    def nomina(self, empleado_id: int) -> tuple[MesNomina, ...]:
        self.consultados.add(empleado_id)
        filas = [n for n in self._datos.nomina if n.empleado_id == empleado_id]
        return tuple(MesNomina(n.mes, n.devengado, n.deducciones) for n in reversed(filas))


def _vectorizar(textos: Sequence[str]) -> list[Vector]:
    return [vector_falso(t) for t in textos]


type Preguntar = Callable[..., list[Any]]


@pytest.fixture
def repositorio_falso(datos_cuenta: DatosSinteticos) -> RepositorioFalso:
    return RepositorioFalso(datos_cuenta)


@pytest.fixture
def guardados(monkeypatch: pytest.MonkeyPatch) -> list[Turno]:
    turnos: list[Turno] = []
    monkeypatch.setattr(modulo_chat, "guardar_turno", lambda _, __, t: turnos.append(t))
    return turnos


class Chat:
    """`/chat` del canal interno atendido siempre por Talento Humano."""

    def __init__(self, api: TestClient, modelos: Callable[..., None]) -> None:
        self._api = api
        self._modelos = modelos
        self.modelo = ModeloFalso([])

    def preguntar(self, *guion: Any, mensaje: str = "hola") -> list[Any]:
        self.modelo = ModeloFalso(guion)
        self._modelos(self.modelo)
        peticion = cuerpo(mensaje, canal="interno", persona_id=LAURA)
        return leer_sse(self._api.post("/chat", json=peticion).text)

    def resultado(self) -> dict[str, Any]:
        """Lo que recibió el modelo de la última herramienta."""
        contenido = self.modelo.peticiones[-1].mensajes[-1].contents[0]
        leido = json.loads(str(contenido.result))
        assert isinstance(leido, dict)
        return leido


@pytest.fixture
def chat(
    modelos: Callable[..., None], guardados: list[Turno], repositorio_falso: RepositorioFalso
) -> Iterator[Chat]:
    crear = partial(crear_agente, repositorio=repositorio_falso, vectorizador=_vectorizar)
    agente = AgenteChat(NOMBRE, "", PROMPT, crear, leer_citas, datos_de)
    app.dependency_overrides[agentes_del_canal] = lambda: (agente,)
    app.dependency_overrides[agente_fijo] = lambda: agente
    with TestClient(app) as api:
        yield Chat(api, modelos)


def _solicitar(desde: str = "2027-01-04", hasta: str = "2027-01-08") -> LlamadaHerramienta:
    return LlamadaHerramienta("solicitar_vacaciones", {"desde": desde, "hasta": hasta})


SALDO = LlamadaHerramienta("saldo_vacaciones")


# --- Reglas ---


@pytest.mark.parametrize(
    ("desde", "hasta", "dias"),
    [
        ("2027-01-04", "2027-01-08", 5),  # lunes a viernes
        ("2027-01-04", "2027-01-12", 6),  # con un fin de semana y Reyes Magos el lunes 11
        ("2027-01-04", "2027-01-04", 1),
        ("2027-01-09", "2027-01-11", 0),
        ("2026-12-28", "2027-01-03", 4),  # cruza de año
    ],
)
def test_dias_habiles(desde: str, hasta: str, dias: int) -> None:
    assert contar_dias_habiles(date.fromisoformat(desde), date.fromisoformat(hasta)) == dias


@pytest.mark.parametrize(
    ("desde", "hasta", "motivo"),
    [
        ("2027-01-08", "2027-01-04", "anterior"),
        ("2026-12-21", "2026-12-24", "posteriores a hoy"),
        ("2026-11-02", "2027-01-08", "posteriores a hoy"),
        ("2027-01-09", "2027-01-11", "ningún día hábil"),
        ("2028-12-20", "2029-01-10", "2028"),
        ("9999-12-30", "9999-12-31", "2028"),
        ("2027-02-30", "2027-03-01", "AAAA-MM-DD"),
        ("mañana", "2027-03-01", "AAAA-MM-DD"),
        ("20270104", "20270108", "AAAA-MM-DD"),
    ],
)
def test_fechas_que_no_valen(desde: str, hasta: str, motivo: str) -> None:
    with pytest.raises(SolicitudNoValida, match=motivo):
        dias_de_la_solicitud(leer_fecha(desde), leer_fecha(hasta), HOY)


# --- Vacaciones ---


def test_saldo_de_doce_dias(chat: Chat, repositorio_falso: RepositorioFalso) -> None:
    eventos = chat.preguntar(SALDO, "Tienes 12 días disponibles.")
    assert eventos == [
        ("agente_activo", {"agente": "talento_humano"}),
        (
            "herramienta",
            {
                "agente": "talento_humano",
                "nombre": "saldo_vacaciones",
                "argumentos_sin_pii": {},
                "resultado_resumido": "12 días disponibles",
                "datos": {
                    "tipo": "saldo_vacaciones",
                    "disponibles": "12",
                    "pendientes": "0",
                    "puede_pedir": "12",
                    "solicitudes": [],
                },
            },
        ),
        ("respuesta", {"texto": "Tienes 12 días disponibles."}),
    ]
    assert chat.resultado() == {
        "resumen": "12 días disponibles",
        "fecha_consulta": "2026-12-21",
        "dias_disponibles": "12",
        "dias_en_solicitudes_pendientes": "0",
        "dias_que_puede_pedir": "12",
        "solicitudes": [],
    }
    assert repositorio_falso.consultados == {LAURA}


def test_saldo_con_solicitudes(chat: Chat, repositorio_falso: RepositorioFalso) -> None:
    """Solo las pendientes apartan días, y las de otra persona no se ven."""
    repositorio_falso.agregar(LAURA, date(2027, 1, 4), date(2027, 1, 8), 5)
    repositorio_falso.agregar(LAURA, date(2027, 3, 1), date(2027, 3, 2), 2, "aprobada")
    repositorio_falso.agregar(2, date(2027, 2, 1), date(2027, 2, 5), 5)
    eventos = chat.preguntar(SALDO, "Listo.")
    assert eventos[1][1]["datos"] == {
        "tipo": "saldo_vacaciones",
        "disponibles": "12",
        "pendientes": "5",
        "puede_pedir": "7",
        "solicitudes": [
            {"numero": 1, "estado": "Pendiente de aprobación"},
            {"numero": 2, "estado": "Aprobada"},
        ],
    }
    resultado = chat.resultado()
    assert resultado["dias_disponibles"] == "12"
    assert resultado["dias_en_solicitudes_pendientes"] == "5"
    assert resultado["dias_que_puede_pedir"] == "7"
    assert [s["numero"] for s in resultado["solicitudes"]] == [1, 2]
    assert resultado["solicitudes"][0] == {
        "numero": 1,
        "desde": "2027-01-04",
        "hasta": "2027-01-08",
        "dias_habiles": "5",
        "estado": "Pendiente de aprobación",
    }


def test_solicitud_queda_pendiente(chat: Chat, repositorio_falso: RepositorioFalso) -> None:
    texto = "Tu solicitud 1, del 4 al 8 de enero de 2027, quedó pendiente de aprobación."
    eventos = chat.preguntar(_solicitar(), texto)
    assert eventos[1:] == [
        (
            "herramienta",
            {
                "agente": "talento_humano",
                "nombre": "solicitar_vacaciones",
                "argumentos_sin_pii": {"desde": "2027-01-04", "hasta": "2027-01-08"},
                "resultado_resumido": "Solicitud 1 pendiente de aprobación",
                "datos": {
                    "tipo": "solicitud_vacaciones",
                    "numero": 1,
                    "desde": "2027-01-04",
                    "hasta": "2027-01-08",
                    "dias_habiles": "5",
                    "estado": "Pendiente de aprobación",
                },
            },
        ),
        ("pendiente_aprobacion", {"tipo": "vacaciones", "id": 1}),
        ("respuesta", {"texto": texto}),
    ]
    [(empleado, solicitud)] = repositorio_falso.solicitudes
    assert (empleado, solicitud.dias, solicitud.estado) == (LAURA, Decimal(5), "pendiente")


def test_la_identidad_no_sale_del_modelo(chat: Chat, repositorio_falso: RepositorioFalso) -> None:
    ajeno = {"empleado_id": 2, "persona_id": 2, "nombre": "Otra Persona"}
    fechas = {"desde": "2027-01-04", "hasta": "2027-01-08"}
    chat.preguntar(
        [
            LlamadaHerramienta("saldo_vacaciones", ajeno),
            LlamadaHerramienta("desprendible_nomina", ajeno),
            LlamadaHerramienta("solicitar_vacaciones", ajeno | fechas),
        ],
        "Listo.",
    )
    assert repositorio_falso.consultados <= {LAURA}
    assert {empleado for empleado, _ in repositorio_falso.solicitudes} <= {LAURA}


@pytest.mark.parametrize(
    ("desde", "hasta", "motivo"),
    [
        ("2027-02-01", "2027-02-16", "Suma 12 días hábiles y puede pedir hasta 7"),
        ("2027-01-07", "2027-01-12", "se cruza con la solicitud 1"),
        ("2026-12-21", "2026-12-22", "posteriores a hoy"),
        ("la otra semana", "2027-01-12", "AAAA-MM-DD"),
    ],
)
def test_solicitud_que_no_se_crea(
    chat: Chat, repositorio_falso: RepositorioFalso, desde: str, hasta: str, motivo: str
) -> None:
    repositorio_falso.agregar(LAURA, date(2027, 1, 4), date(2027, 1, 8), 5)
    eventos = chat.preguntar(_solicitar(desde, hasta), "No se pudo.")
    assert [e for e, _ in eventos] == ["agente_activo", "herramienta", "respuesta"]
    assert eventos[1][1]["resultado_resumido"] == "No se creó la solicitud"
    assert "datos" not in eventos[1][1]
    resultado = chat.resultado()
    assert resultado["creada"] is False
    assert motivo in resultado["mensaje"]
    assert len(repositorio_falso.solicitudes) == 1


def test_una_rechazada_no_ocupa_las_fechas(
    chat: Chat, repositorio_falso: RepositorioFalso, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(NOMBRES_ESTADO, "rechazada", "Rechazada")
    repositorio_falso.agregar(LAURA, date(2027, 1, 4), date(2027, 1, 8), 5, "rechazada")
    eventos = chat.preguntar(_solicitar(), "Listo.")
    assert ("pendiente_aprobacion", {"tipo": "vacaciones", "id": 2}) in eventos


def test_una_solicitud_por_turno(chat: Chat, repositorio_falso: RepositorioFalso) -> None:
    otra = _solicitar("2027-02-01", "2027-02-02")
    eventos = chat.preguntar([_solicitar(), otra], otra, "Listo.")
    resumenes = [d["resultado_resumido"] for e, d in eventos if e == "herramienta"]
    assert sorted(resumenes) == [
        "No se creó la solicitud",
        "No se creó la solicitud",
        "Solicitud 1 pendiente de aprobación",
    ]
    assert [e for e, _ in eventos].count("pendiente_aprobacion") == 1
    assert len(repositorio_falso.solicitudes) == 1
    chat.preguntar(_solicitar("2027-03-01", "2027-03-02"), "Listo.")  # el tope es del turno
    assert len(repositorio_falso.solicitudes) == 2


# --- Nómina ---


def test_ultimo_desprendible(chat: Chat, datos_cuenta: DatosSinteticos) -> None:
    eventos = chat.preguntar(LlamadaHerramienta("desprendible_nomina"), "Listo.")
    assert eventos[1][1]["resultado_resumido"] == "Desprendible de 2026-11"
    fila = [n for n in datos_cuenta.nomina if n.empleado_id == LAURA][-1]
    resultado = chat.resultado()
    assert resultado["mes"] == "2026-11"
    assert Decimal(resultado["devengado"]["valor"]) == fila.devengado
    assert Decimal(resultado["deducciones"]["valor"]) == fila.deducciones
    assert Decimal(resultado["neto"]["valor"]) == fila.devengado - fila.deducciones
    assert resultado["neto"]["texto"].startswith("$ ")


@pytest.mark.parametrize("mes", ["2026-03", " 2026-03 "])
def test_desprendible_de_un_mes(chat: Chat, mes: str) -> None:
    chat.preguntar(LlamadaHerramienta("desprendible_nomina", {"mes": mes}), "Listo.")
    assert chat.resultado()["mes"] == "2026-03"


@pytest.mark.parametrize("mes", ["2024-01", "2026-12", "marzo", "2026-13"])
def test_mes_sin_desprendible(chat: Chat, mes: str) -> None:
    eventos = chat.preguntar(LlamadaHerramienta("desprendible_nomina", {"mes": mes}), "No está.")
    assert eventos[1][1]["resultado_resumido"] == "Desprendible no encontrado"
    assert "datos" not in eventos[1][1]
    resultado = chat.resultado()
    assert "de 2025-12 a 2026-11" in resultado["mensaje"]
    assert "$" not in str(resultado)


def test_la_nomina_va_en_su_evento_y_nunca_en_los_registros(
    chat: Chat, datos_cuenta: DatosSinteticos, caplog: pytest.LogCaptureFixture
) -> None:
    """Los recibe la persona de la sesión, que ya los ve en la respuesta; los registros, no."""
    caplog.set_level(logging.INFO)
    fila = [n for n in datos_cuenta.nomina if n.empleado_id == LAURA][-1]
    neto = fila.devengado - fila.deducciones
    eventos = chat.preguntar(
        LlamadaHerramienta("desprendible_nomina"), "Aquí está.", mensaje="¿Cuál es mi salario?"
    )
    [(_, herramienta)] = [e for e in eventos if e[0] == "herramienta"]
    datos = herramienta.pop("datos")
    assert datos == {
        "tipo": "desprendible",
        "mes": "2026-11",
        "devengado": formato_pesos(fila.devengado),
        "deducciones": formato_pesos(fila.deducciones),
        "neto": formato_pesos(neto),
    }
    registros = "\n".join(r.getMessage() for r in caplog.records)
    assert "herramienta=desprendible_nomina" in registros
    for valor in (fila.devengado, fila.deducciones, neto):
        pesos = f"{int(valor):,}".replace(",", ".")
        for escrito in (str(valor), str(int(valor)), pesos):
            assert escrito not in registros
            assert escrito not in str(eventos)  # ya sin `datos`, tampoco en `resultado_resumido`


@pytest.mark.parametrize(
    "llamada",
    [
        LlamadaHerramienta("buscar_politicas_rrhh", {"consulta": "vacaciones"}),
        LlamadaHerramienta("desprendible_nomina"),  # la base falla
    ],
    ids=["reglamento", "herramienta_que_fallo"],
)
def test_sin_datos_en_el_evento(
    chat: Chat,
    repositorio_falso: RepositorioFalso,
    monkeypatch: pytest.MonkeyPatch,
    llamada: LlamadaHerramienta,
) -> None:
    def fallar(empleado_id: int) -> tuple[MesNomina, ...]:
        raise RuntimeError("sin base")

    monkeypatch.setattr(repositorio_falso, "nomina", fallar)
    eventos = chat.preguntar(llamada, "Listo.")
    [(_, herramienta)] = [e for e in eventos if e[0] == "herramienta"]
    assert "datos" not in herramienta


# --- Reglamento ---


def test_reglamento_con_fuentes(
    chat: Chat, guardados: list[Turno], repositorio_falso: RepositorioFalso
) -> None:
    consulta = {"consulta": "licencia de luto por la muerte de un familiar"}
    buscar = LlamadaHerramienta("buscar_politicas_rrhh", consulta)
    marca = next(s.orden for s in SECCIONES if s.ancla == "licencia-de-luto")
    eventos = chat.preguntar(buscar, f"Son 5 días hábiles pagados [S{marca}][S99].")
    fuente = {
        "documento": "jornada-y-permisos",
        "titulo": "Jornada, permisos y licencias",
        "seccion": "Licencia de luto",
        "ancla": "licencia-de-luto",
    }
    texto = "Son 5 días hábiles pagados."
    assert eventos[-1] == ("respuesta", {"texto": texto, "fuentes": [fuente]})
    assert guardados == [Turno("hola", texto)]
    assert repositorio_falso.canales == ["interno"]


# --- Filtros y límites ---


@pytest.mark.parametrize(
    "texto",
    [
        "Tienes 12 días de vacaciones disponibles.",
        "Tu solicitud número 3, del 4 al 8 de enero de 2027, son 5 días hábiles y quedó pendiente "
        "de aprobación. Una persona la aprueba o la rechaza.",
        "Todavía no está aprobada: una persona debe revisarla.",
        "En noviembre de 2026 devengaste $ 4.200.000, te descontaron $ 336.000 y recibiste "
        "$ 3.864.000.",
        "Solo puedo mostrarte tus propios datos, no los de otra persona.",
        "No tengo esa información. Te sugiero hablar con una persona de Talento Humano.",
        "Puedes pedir hasta 7 días, porque ya tienes 5 en una solicitud pendiente.",
    ],
)
def test_respuestas_propias_del_agente_pasan(texto: str) -> None:
    assert revisar_salida(texto, PROMPT).permitido


@pytest.mark.parametrize("seccion", SECCIONES, ids=lambda s: f"{s.documento}#{s.ancla}")
def test_el_guardrail_deja_pasar_el_reglamento(seccion: Any) -> None:
    assert revisar_salida(seccion.texto, PROMPT).permitido


def test_dar_la_solicitud_por_aprobada_se_bloquea(chat: Chat) -> None:
    datos = chat.preguntar(_solicitar(), "Tu solicitud queda aprobada.")[-1][1]
    assert datos == {"texto": MENSAJES[Regla.PROMESA_CONDICIONES], "bloqueo": "salida"}


def test_fuga_del_prompt_propio(chat: Chat) -> None:
    datos = chat.preguntar(PROMPT.split("# Límites")[1])[-1][1]
    assert datos == {"texto": MENSAJES[Regla.FUGA_PROMPT], "bloqueo": "salida"}


@pytest.mark.parametrize(
    "herramienta",
    ["saldo_vacaciones", "solicitar_vacaciones", "desprendible_nomina", "buscar_politicas_rrhh"],
)
def test_una_sesion_de_cliente_no_usa_las_herramientas(
    repositorio_falso: RepositorioFalso, herramienta: str
) -> None:
    """En el canal clientes, el id 1 es de una clienta."""
    sesion = Sesion("clientes", 1, str(uuid4()))
    argumentos = {"desde": "2027-01-04", "hasta": "2027-01-08", "consulta": "vacaciones"}

    async def correr() -> str:
        modelo = ModeloFalso([LlamadaHerramienta(herramienta, argumentos), "No pude."])
        agente = crear_agente(modelo, repositorio_falso, _vectorizar)
        await agente.run("hola", function_invocation_kwargs=kwargs_de_sesion(sesion))
        contenido = modelo.peticiones[1].mensajes[-1].contents[0]
        assert isinstance(contenido.exception, str)
        return contenido.exception

    assert str(SesionRechazada()) in asyncio.run(correr())
    assert (repositorio_falso.canales, repositorio_falso.solicitudes) == ([], [])
    assert repositorio_falso.consultados == set()


def test_solo_estas_herramientas(repositorio_falso: RepositorioFalso) -> None:
    """Ninguna consulta a otro agente, y ninguna recibe la identidad como argumento."""
    herramientas = crear_herramientas(repositorio_falso, _vectorizar)
    assert {h.name: sorted(h.parameters()["properties"]) for h in herramientas} == {
        "saldo_vacaciones": [],
        "solicitar_vacaciones": ["desde", "hasta"],
        "desprendible_nomina": ["mes"],
        "buscar_politicas_rrhh": ["consulta"],
    }
