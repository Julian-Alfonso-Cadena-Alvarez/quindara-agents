"""Certificado de deuda en PDF. Función pura: recibe los datos y devuelve los bytes."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from quindara.agents.estado_cuenta.calculos import EstadoCredito, SituacionCredito
from quindara.config import ZONA
from quindara.tools.cuenta import Titular

LEYENDA = "Documento de demostración con datos sintéticos, sin validez legal"

_ESTADOS: dict[EstadoCredito, str] = {
    "al_dia": "Al día",
    "en_mora": "En mora",
    "cancelado": "Cancelado",
}
_MESES = (
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
)


@dataclass(frozen=True, slots=True)
class DatosCertificado:
    titular: Titular
    credito: SituacionCredito
    fecha_expedicion: date


def fecha_larga(fecha: date) -> str:
    return f"{fecha.day} de {_MESES[fecha.month - 1]} de {fecha.year}"


def _filas(credito: SituacionCredito) -> list[tuple[str, str]]:
    proxima = credito.proxima_cuota
    return [
        ("Crédito número", str(credito.credito_id)),
        ("Producto", credito.producto),
        ("Estado", _ESTADOS[credito.estado]),
        ("Monto desembolsado", credito.monto.texto),
        ("Tasa", credito.tasa),
        ("Plazo", f"{credito.plazo_meses} meses"),
        ("Cuotas pagadas", str(credito.cuotas_pagadas)),
        ("Cuotas por vencer", str(credito.cuotas_pendientes)),
        ("Cuotas vencidas", str(len(credito.vencidas))),
        ("Valor vencido", credito.valor_vencido.texto),
        ("Días de mora", str(credito.dias_mora)),
        (
            "Próxima cuota",
            f"{proxima.valor.texto}, vence el {fecha_larga(proxima.vence)}"
            if proxima
            else "No tiene",
        ),
    ]


def generar_pdf(datos: DatosCertificado) -> bytes:
    """Una página A4. Las fuentes estándar de PDF cubren las tildes y la ñ."""
    pdf = FPDF(format="A4")
    pdf.set_margin(25)
    pdf.set_title("Certificado de deuda")
    pdf.set_lang("es-CO")
    # La fecha del archivo es la de expedición: los mismos datos dan siempre los mismos bytes.
    pdf.set_creation_date(datetime.combine(datos.fecha_expedicion, time(), tzinfo=ZONA))
    pdf.add_page()

    def linea(texto: str, tamano: int, estilo: str = "", alto: float = 7) -> None:
        pdf.set_font("Helvetica", "B" if estilo == "B" else "", tamano)
        pdf.multi_cell(0, alto, texto, align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    linea("Quindara Financiera", 11)
    linea("Certificado de deuda", 20, "B", 11)
    linea(f"Fecha de expedición: {fecha_larga(datos.fecha_expedicion)}", 11)
    pdf.ln(8)
    linea("Titular", 9)
    linea(datos.titular.nombre, 12, "B")
    linea(f"Documento {datos.titular.documento_enmascarado}", 11)
    pdf.ln(6)
    linea("Saldo a la fecha de expedición", 9)
    linea(datos.credito.saldo.texto, 18, "B", 10)
    linea("Suma de las cuotas sin pagar, vencidas y por vencer.", 9)
    pdf.ln(6)

    pdf.set_draw_color(200)
    for nombre, valor in _filas(datos.credito):
        pdf.set_font("Helvetica", "", 11)
        pdf.cell(60, 9, nombre, border="B")
        pdf.cell(0, 9, valor, border="B", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(12)
    linea(LEYENDA, 10, "B")
    return bytes(pdf.output())
