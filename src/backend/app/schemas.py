from typing import Literal, Optional

from pydantic import BaseModel

ModelState = Literal["empty", "training", "ready", "error"]
ErrorCode = Literal[
    "INVALID_IMAGE",
    "INVALID_K",
    "INVALID_REQUEST",
    "INVALID_SUBJECT",
    "SUBJECT_NOT_FOUND",
    "SUBJECT_EXISTS",
    "FILE_TOO_LARGE",
    "MODEL_NOT_READY",
    "UPDATE_IN_PROGRESS",
    "INTERNAL_ERROR",
]

class ModelStatus(BaseModel):
    state: ModelState
    phase: Optional[str] = None
    version: Optional[int] = None  # None sebelum model pertama selesai dibangun
    k: Optional[int] = None
    n_components: Optional[int] = None
    build_time_s: Optional[float] = None
    n_images: int
    n_subjects: int
    message: Optional[str] = None
    model_config = {
        "json_schema_extra": {
            "example": {
                "state": "ready",
                "phase": None,
                "version": 1,
                "k": 5,
                "n_components": 10,
                "build_time_s": 120.0,
                "n_images": 100,
                "n_subjects": 10,
                "message": None
            }
        }
    }

class SubjectOut(BaseModel):
    id: str
    n_images: int
    images: list[str]
    model_config = {
        "json_schema_extra": {
            "example": {
                "id": "s01",
                "n_images": 5,
                "images": [
                    "/api/images/train/s01_01.jpg",
                    "/api/images/train/s01_02.jpg",
                    "/api/images/train/s01_03.jpg",
                    "/api/images/train/s01_04.jpg",
                    "/api/images/train/s01_05.jpg"
                ]
            }
        }
    }

class RecognizeOut(BaseModel):
    status: Literal["recognized", "unknown"]
    label: Optional[str] = None
    distance: float
    matched_image: Optional[str] = None
    k: int
    model_version: int
    elapsed_ms: float
    threshold: Optional[float] = None
    # data URL PNG 64x80
    processed_image: Optional[str] = None
    reconstructed_image: Optional[str] = None
    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "recognized",
                "label": "s01",
                "distance": 0.123,
                "matched_image": "/api/images/train/s01_01.jpg",
                "k": 5,
                "model_version": 1,
                "elapsed_ms": 50.0,
                "threshold": None,
                "processed_image": "data:image/png;base64,iVBORw0KGgo...",
                "reconstructed_image": "data:image/png;base64,iVBORw0KGgo..."
            }
        }
    }

class EigenfaceOut(BaseModel):
    index: int  # 1 = nilai singular terbesar
    image: str  # data URL PNG
    sigma: float


class EigenfacesOut(BaseModel):
    model_version: int
    k: int
    mean_face: str  # data URL PNG
    eigenfaces: list[EigenfaceOut]  # maksimal 16
    singular_values: list[float]  # semua r, menurun
    model_config = {
        "json_schema_extra": {
            "example": {
                "model_version": 1,
                "k": 50,
                "mean_face": "data:image/png;base64,iVBORw0KGgo...",
                "eigenfaces": [{"index": 1, "image": "data:image/png;base64,iVBORw0KGgo...", "sigma": 42.1}],
                "singular_values": [42.1, 30.5, 21.7]
            }
        }
    }


class SubjectFaceOut(BaseModel):
    subject: str
    model_version: int
    k: int
    image: str  # data URL PNG, mu + U_k * rata-rata bobot citra subjek
    model_config = {
        "json_schema_extra": {
            "example": {
                "subject": "s01",
                "model_version": 1,
                "k": 50,
                "image": "data:image/png;base64,iVBORw0KGgo...",
            }
        }
    }


class AddImagesOut(BaseModel):
    state: ModelState
    added: int
    subject: str
    model_config = {
        "json_schema_extra": {
            "example": {
                "state": "training",
                "added": 3,
                "subject": "s01"
            }
        }
    }

class RemoveSubjectOut(BaseModel):
    state: ModelState
    removed: int
    subject: str
    model_config = {
        "json_schema_extra": {
            "example": {
                "state": "training",
                "removed": 7,
                "subject": "budi"
            }
        }
    }

class ErrorBody(BaseModel):
    code: ErrorCode
    message: str

class ErrorOut(BaseModel):
    error: ErrorBody
    model_config = {
        "json_schema_extra": {
            "example": {
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "Terjadi kesalahan internal."
                }
            }
        }
    }