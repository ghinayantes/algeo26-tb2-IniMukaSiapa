import logging
import time
import math
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, UploadFile, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError

from .config import ADDED_DIR, DEFAULT_K, TRAIN_DIR, DEFAULT_THRESHOLD
from .dataset import read_upload, InvalidImageError, InvalidSubjectError, SubjectExistsError, SubjectNotFoundError, list_subjects
from .model import ModelNotReadyError, ModelStore, UpdateInProgressError, recognize, decide
from .schemas import AddImagesOut, EigenfacesOut, ErrorBody, ErrorOut, ModelStatus, RecognizeOut, RemoveSubjectOut, SubjectFaceOut, SubjectOut
from .visual import eigenfaces_payload, query_images, subject_faces

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_FILES_PER_REQUEST = 20

class FileTooLargeError(Exception):
    pass

class InvalidRequestError(Exception):
    pass

ERROR_TABLE = {
    InvalidImageError: (400, "INVALID_IMAGE"),
    InvalidSubjectError: (400, "INVALID_SUBJECT"),
    InvalidRequestError: (400, "INVALID_REQUEST"),
    SubjectNotFoundError: (404, "SUBJECT_NOT_FOUND"),
    SubjectExistsError: (409, "SUBJECT_EXISTS"),
    UpdateInProgressError: (409, "UPDATE_IN_PROGRESS"),
    ModelNotReadyError: (503, "MODEL_NOT_READY"),
    FileTooLargeError: (413, "FILE_TOO_LARGE"),
}

@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.store = ModelStore(k=DEFAULT_K)
    app.state.store.initialize()
    yield

app = FastAPI(title="EigenTsar API", lifespan=lifespan)

from fastapi.openapi.utils import get_openapi

EXAMPLE_ERROR = {
    "400": {"error": {"code": "INVALID_REQUEST", "message": "Field subject tidak valid, wajib diisi."}},
    "404": {"error": {"code": "SUBJECT_NOT_FOUND", "message": "Subjek dengan ID s99 tidak ditemukan."}},
    "409": {"error": {"code": "SUBJECT_EXISTS", "message": "Subjek dengan ID s01 sudah ada."}},
    "413": {"error": {"code": "FILE_TOO_LARGE", "message": "Berkas s01_01.jpg lebih dari 5 MB."}},
    "503": {"error": {"code": "MODEL_NOT_READY", "message": "Model belum siap. Silakan coba lagi nanti."}},
}

def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    openapi_schema = get_openapi(title=app.title, version=app.version, description="API untuk pengenalan wajah berbasis Eigenfaces.", routes=app.routes)
    for path in openapi_schema["paths"].values():
        for method in path.values():
            method["responses"].pop("422", None)  # hapus default validation error
            for kode, contoh in EXAMPLE_ERROR.items():
                if kode in method["responses"]:
                    method["responses"][kode]["content"] = {"application/json": {"example": contoh}}
    for nama in ["INVALID_IMAGE", "INVALID_K", "INVALID_REQUEST", "INVALID_SUBJECT", "SUBJECT_NOT_FOUND", "SUBJECT_EXISTS", "FILE_TOO_LARGE", "MODEL_NOT_READY", "UPDATE_IN_PROGRESS", "INTERNAL_ERROR"]:
        openapi_schema["components"]["schemas"][nama] = {"type": "object", "properties": {"error": {"$ref": "#/components/schemas/ErrorBody"}}}
    app.openapi_schema = openapi_schema
    return app.openapi_schema

app.openapi = custom_openapi

app.mount("/api/images/train", StaticFiles(directory=TRAIN_DIR, check_dir=False), name="img-train")
app.mount("/api/images/added", StaticFiles(directory=ADDED_DIR, check_dir=False), name="img-added")

def error_response(status: int, code: str, message: str) -> JSONResponse:
    body = ErrorOut(error=ErrorBody(code=code, message=message)).model_dump()
    return JSONResponse(status_code=status, content=body)

async def app_error_handler(request: Request, exc: Exception):
    status, code = ERROR_TABLE.get(type(exc), (500, "INTERNAL_ERROR"))
    return error_response(status, code, str(exc))

for _cls in ERROR_TABLE:
    app.add_exception_handler(_cls, app_error_handler)

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    bagian = []
    for e in exc.errors():
        nama = str(e["loc"][-1]) if e.get("loc") else "masukan"
        if e["type"] == "missing":
            bagian.append(f"Field {nama} hilang, wajib diisi.")
        else:
            bagian.append(f"Field {nama} tidak valid: {e['msg']}")
    return error_response(400, "INVALID_REQUEST", " ".join(bagian))

@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception):
    logging.exception("Unhandled exception: %s", exc)
    return error_response(500, "INTERNAL_ERROR", "Terjadi kesalahan internal. Silakan coba lagi nanti.")

@app.get("/api/health")
def health():
    return {"status": "ok"}

@app.get("/api/model/status", response_model=ModelStatus)
async def model_status(request: Request):
    store = request.app.state.store
    status = store.status()
    return status

@app.get("/api/subjects", response_model=list[SubjectOut])
async def subjects(request: Request):
    hasil = []
    for s in list_subjects():
        hasil.append({"id": s["id"], "n_images": s["n_images"], "images": ["/api/images/" + p for p in s["images"]]})
    return hasil

@app.post(
        "/api/recognize", 
        response_model=RecognizeOut,
        responses={
            400: {"model": ErrorOut, "description": "Permintaan tidak valid (misal: berkas bukan gambar, atau lebih dari 5 MB)"},
            413: {"model": ErrorOut, "description": "Berkas terlalu besar"},
            503: {"model": ErrorOut, "description": "Layanan tidak tersedia"},
        },
    )
async def recognize_endpoint(request: Request, file: UploadFile = File(...), threshold: float | None = None):
    if threshold is None:
        threshold = DEFAULT_THRESHOLD
    if threshold is not None and (not math.isfinite(threshold) or threshold < 0):
        raise InvalidRequestError("Threshold harus bilangan tidak negatif.")
    data = await file.read(MAX_FILE_BYTES + 1)  # +1 byte untuk mendeteksi berkas yang melebihi batas
    if len(data) > MAX_FILE_BYTES:
        raise FileTooLargeError(f"Berkas {file.filename} lebih dari 5 MB.")
    store = request.app.state.store
    x, _ = read_upload(data)
    model = store.require_model()
    time_start = time.perf_counter()
    label, idx, dist = recognize(model, x)
    ms = (time.perf_counter() - time_start) * 1000.
    # dibuat setelah pengukuran agar elapsed_ms murni waktu pengenalan
    processed, reconstructed = query_images(model, x)
    status = decide(dist, threshold)
    unknown = status == "unknown"
    return RecognizeOut(status= status, label=None if unknown else label, matched_image=None if unknown else "/api/images/" + model.paths[idx], k=model.k, model_version=model.version, threshold=threshold, elapsed_ms=ms, distance=dist, processed_image=processed, reconstructed_image=reconstructed)


@app.get(
        "/api/eigenfaces",
        response_model=EigenfacesOut,
        responses={503: {"model": ErrorOut, "description": "Model belum siap"}},
    )
async def eigenfaces(request: Request):
    model = request.app.state.store.require_model()
    return eigenfaces_payload(model)

@app.get(
        "/api/subjects/{subject}/face",
        response_model=SubjectFaceOut,
        responses={
            404: {"model": ErrorOut, "description": "Subjek belum ada di model"},
            503: {"model": ErrorOut, "description": "Model belum siap"},
        },
    )
async def subject_face(request: Request, subject: str):
    """Wajah subjek dalam ruang eigenface: mu + U_k dikali rata-rata bobot semua citranya."""
    model = request.app.state.store.require_model()
    face = subject_faces(model).get(subject)
    if face is None:
        raise SubjectNotFoundError(f"Subjek dengan ID {subject} tidak ditemukan di model.")
    return SubjectFaceOut(subject=subject, model_version=model.version, k=model.k, image=face)

@app.post("/api/dataset/images", response_model=AddImagesOut, status_code=202)
async def add_dataset_images(
    request: Request,
    mode: str = Form(...),
    subject: str = Form(...),
    files: list[UploadFile] = File(...),
):
    if mode not in ("new", "existing"):
        raise InvalidRequestError("Mode harus 'new' atau 'existing'.")
    if len(files) > MAX_FILES_PER_REQUEST:
        raise InvalidRequestError(f"Jumlah berkas per permintaan maksimal {MAX_FILES_PER_REQUEST}.")

    files_data = []
    for f in files:
        data = await f.read(MAX_FILE_BYTES + 1)
        if len(data) > MAX_FILE_BYTES:
            raise FileTooLargeError(f"Berkas {f.filename} lebih dari 5 MB.")
        files_data.append((f.filename, data))

    result = request.app.state.store.add_and_update(mode, subject, files_data)
    return result

@app.delete(
        "/api/subjects/{subject}",
        response_model=RemoveSubjectOut,
        status_code=202,
        responses={
            400: {"model": ErrorOut, "description": "Nama subjek tidak valid"},
            404: {"model": ErrorOut, "description": "Subjek tidak memiliki foto tambahan"},
            409: {"model": ErrorOut, "description": "Pembaruan model sedang berjalan"},
        },
    )
async def remove_subject(request: Request, subject: str):
    """Hapus semua foto tambahan milik subjek lalu latih ulang model. Foto bawaan dataset tidak ikut terhapus."""
    return request.app.state.store.remove_and_update(subject)
