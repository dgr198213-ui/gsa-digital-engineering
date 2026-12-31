import base64
import io

import ezdxf
from fastapi.testclient import TestClient

from gsa.api.main import app
from gsa.cad.contracts import CadEntity, CadExportRequest
from gsa.cad.dxf import export_dxf

client = TestClient(app)


def test_export_dxf_declares_millimetres_and_preserves_geometry() -> None:
    request = CadExportRequest(
        entities=[
            CadEntity(
                id="beam-1",
                layer="RACK_BEAMS",
                kind="line",
                points=[(0, 0), (2700, 0)],
            ),
            CadEntity(
                id="upright-1",
                layer="RACK_FRAMES",
                kind="polyline",
                points=[(0, 0), (0, 6000), (100, 6000)],
            ),
            CadEntity(
                id="anchor-1",
                layer="SYMBOLS",
                kind="circle",
                center=(50, 50),
                radius=8,
            ),
        ]
    )
    raw = export_dxf(request)
    document = ezdxf.read(io.StringIO(raw.decode("utf-8")))
    assert document.header["$INSUNITS"] == 4
    assert len(document.modelspace()) == 3
    assert document.modelspace()[0].dxf.layer == "RACK_BEAMS"
    assert tuple(document.modelspace()[0].dxf.start) == (0.0, 0.0, 0.0)
    assert tuple(document.modelspace()[0].dxf.end) == (2700.0, 0.0, 0.0)


def test_inspect_exported_dxf_reports_entities_and_mm() -> None:
    request = CadExportRequest(
        entities=[
            CadEntity(
                id="l1",
                kind="line",
                points=[(0, 0), (1000, 500)],
            )
        ]
    )
    raw = export_dxf(request)
    encoded = base64.b64encode(raw).decode("ascii")
    response = client.post("/cad/dxf/inspect", json={"content_base64": encoded})
    assert response.status_code == 200
    data = response.json()
    assert data["units_code"] == 4
    assert data["units_name"] == "millimetres"
    assert data["entity_count"] == 1
    assert data["entity_types"] == {"LINE": 1}


def test_inspect_rejects_invalid_base64() -> None:
    response = client.post("/cad/dxf/inspect", json={"content_base64": "not-base64!"})
    assert response.status_code == 422


def test_export_rejects_invalid_line_geometry() -> None:
    response = client.post(
        "/cad/dxf/export",
        json={"entities": [{"id": "bad-line", "kind": "line", "points": [[0, 0]]}]},
    )
    assert response.status_code == 422
