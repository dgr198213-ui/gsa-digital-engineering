from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CadEntity(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    id: str = Field(min_length=1, max_length=128)
    layer: str = Field(default="0", min_length=1, max_length=255)
    kind: Literal["line", "circle", "polyline"]
    points: list[tuple[float, float]] = Field(default_factory=list, max_length=10000)
    center: tuple[float, float] | None = None
    radius: float | None = Field(default=None, gt=0)
    closed: bool = False


class CadExportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    name: str = Field(default="GSA CAD drawing", min_length=1, max_length=255)
    units: Literal["mm"] = "mm"
    entities: list[CadEntity] = Field(default_factory=list, max_length=50000)


class DxfInspectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    content_base64: str = Field(min_length=1, max_length=14_000_000)


class DxfInspectResponse(BaseModel):
    format: str
    units_code: int
    units_name: str
    entity_count: int
    entity_types: dict[str, int]
    layers: list[str]
    extents: dict[str, float] | None
    warnings: list[str]


class DxfExportResponse(BaseModel):
    filename: str
    content_base64: str
    entity_count: int
    units: Literal["mm"]
