import base64
import binascii
import io
from collections import Counter

import ezdxf
from ezdxf import bbox

from gsa.cad.contracts import CadExportRequest, DxfInspectResponse

MAX_DXF_BYTES = 10 * 1024 * 1024
_UNIT_NAMES = {
    0: "unitless / unspecified",
    1: "inches",
    2: "feet",
    4: "millimetres",
    5: "centimetres",
    6: "metres",
    14: "decimetres",
    15: "decametres",
    16: "hectometres",
    17: "kilometres",
}


class DxfInputError(ValueError):
    """Raised when a DXF payload is malformed or exceeds the supported limits."""


def inspect_dxf_base64(content_base64: str) -> DxfInspectResponse:
    try:
        raw = base64.b64decode(content_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise DxfInputError("El contenido no es Base64 válido.") from exc
    if not raw:
        raise DxfInputError("El fichero DXF está vacío.")
    if len(raw) > MAX_DXF_BYTES:
        raise DxfInputError("El fichero supera el límite de 10 MiB.")
    try:
        document = ezdxf.read(io.StringIO(raw.decode("utf-8-sig")))
    except (UnicodeDecodeError, ezdxf.DXFError, ValueError) as exc:
        raise DxfInputError(
            "No se ha podido interpretar el contenido como DXF ASCII."
        ) from exc

    modelspace = document.modelspace()
    counts = Counter(entity.dxftype() for entity in modelspace)
    units_code = int(document.header.get("$INSUNITS", 0) or 0)
    warnings: list[str] = []
    if units_code == 0:
        warnings.append(
            "El DXF no declara unidades; no se debe asumir que sus coordenadas son milímetros."
        )
    elif units_code != 4:
        unit_name = _UNIT_NAMES.get(units_code, "unidades no identificadas")
        warnings.append(
            f"El DXF declara {unit_name}; requiere conversión explícita "
            "antes de combinarlo con geometría en mm."
        )

    extents_result = bbox.extents(modelspace, fast=True)
    extents = None
    if extents_result.has_data:
        extents = {
            "min_x": float(extents_result.extmin.x),
            "min_y": float(extents_result.extmin.y),
            "max_x": float(extents_result.extmax.x),
            "max_y": float(extents_result.extmax.y),
        }
    return DxfInspectResponse(
        format=f"DXF {document.dxfversion}",
        units_code=units_code,
        units_name=_UNIT_NAMES.get(units_code, f"code {units_code}"),
        entity_count=sum(counts.values()),
        entity_types=dict(sorted(counts.items())),
        layers=sorted(layer.dxf.name for layer in document.layers),
        extents=extents,
        warnings=warnings,
    )


def export_dxf(request: CadExportRequest) -> bytes:
    document = ezdxf.new("R2000")
    document.header["$INSUNITS"] = 4
    document.header["$MEASUREMENT"] = 1
    document.header["$LUNITS"] = 2
    modelspace = document.modelspace()
    for entity in request.entities:
        if entity.kind == "line":
            if len(entity.points) != 2:
                raise DxfInputError(
                    f"La entidad {entity.id}: una línea requiere exactamente dos puntos."
                )
            modelspace.add_line(
                entity.points[0],
                entity.points[1],
                dxfattribs={"layer": entity.layer},
            )
        elif entity.kind == "circle":
            if entity.center is None or entity.radius is None:
                raise DxfInputError(
                    f"La entidad {entity.id}: un círculo requiere centro y radio."
                )
            modelspace.add_circle(
                entity.center,
                entity.radius,
                dxfattribs={"layer": entity.layer},
            )
        elif entity.kind == "polyline":
            if len(entity.points) < 2:
                raise DxfInputError(
                    f"La entidad {entity.id}: una polilínea requiere al menos dos puntos."
                )
            modelspace.add_lwpolyline(
                entity.points,
                close=entity.closed,
                dxfattribs={"layer": entity.layer},
            )
    stream = io.StringIO()
    document.write(stream)
    return stream.getvalue().encode("utf-8")
