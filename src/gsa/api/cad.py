import base64

import ezdxf
from fastapi import APIRouter, HTTPException

from gsa.cad.contracts import (
    CadExportRequest,
    DxfExportResponse,
    DxfInspectRequest,
    DxfInspectResponse,
)
from gsa.cad.dxf import DxfInputError, export_dxf, inspect_dxf_base64

router = APIRouter(prefix="/cad", tags=["cad"])


@router.post("/dxf/inspect", response_model=DxfInspectResponse)
def inspect_dxf(payload: DxfInspectRequest) -> DxfInspectResponse:
    try:
        return inspect_dxf_base64(payload.content_base64)
    except DxfInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/dxf/export", response_model=DxfExportResponse)
def create_dxf(payload: CadExportRequest) -> DxfExportResponse:
    try:
        content = export_dxf(payload)
    except DxfInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (ValueError, TypeError, ezdxf.DXFError) as exc:
        raise HTTPException(
            status_code=422,
            detail="La geometría CAD contiene valores no válidos.",
        ) from exc
    return DxfExportResponse(
        filename="gsa-cad-export.dxf",
        content_base64=base64.b64encode(content).decode("ascii"),
        entity_count=len(payload.entities),
        units="mm",
    )
