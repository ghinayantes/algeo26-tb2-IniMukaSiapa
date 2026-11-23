"""Tes kontrak API Fase 2 (main.py + schemas.py).

endpoint atau ModelStore yang belum ada di branch ini
di-skip, tapi kalau sudah ada dan bentuknya beda dari kontrak, tesnya gagal.

Setiap tes memakai dataset kecil buatan di tmp_path (6 subjek x 3 citra, k = 3),
bukan data asli, supaya cepat dan tidak mengotori src/backend/data.
"""
import importlib
import io
import threading
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from starlette.routing import Mount
from starlette.staticfiles import StaticFiles

from app import config
from app.config import IMG_H, IMG_W
from app.main import app

# folder data asli, dicatat sebelum ada yang di-monkeypatch
DATA_ASLI = config.TRAIN_DIR.parent

K_UJI = 3
N_SUBJEK = 6
PER_SUBJEK = 3
N_CITRA = N_SUBJEK * PER_SUBJEK
BATAS_BERKAS = 5 * 1024 * 1024  # 5 MB per berkas
BATAS_JUMLAH = 20               # berkas per permintaan

KUNCI_STATUS = {"state", "phase", "version", "k", "n_components", "build_time_s",
                "n_images", "n_subjects", "message"}
KUNCI_RECOGNIZE = {"status", "label", "distance", "matched_image", "k", "model_version",
                   "elapsed_ms", "threshold"}
KUNCI_SUBJEK = {"id", "n_images", "images"}
STATE_SAH = {"empty", "training", "ready", "error"}


def modul(nama):
    try:
        return importlib.import_module(f"app.{nama}")
    except ModuleNotFoundError as e:
        if e.name == f"app.{nama}":
            return None
        raise


# cek endpoint sudah ada atau belum

def ada_route(path, method):
    for r in app.routes:
        if getattr(r, "path", None) == path and method in (getattr(r, "methods", None) or ()):
            return True
    return False


def butuh(method, path):
    if not ada_route(path, method):
        pytest.skip(f"{method} {path} belum ada di main.py")


def butuh_images():
    for r in app.routes:
        if getattr(r, "path", "").startswith("/api/images"):
            return
    pytest.skip("/api/images belum dipasang di main.py")


def butuh_store():
    m = modul("model")
    if m is None or not hasattr(m, "ModelStore"):
        pytest.skip("ModelStore belum ada di model.py")
    return m


# dataset buatan

def citra_subjek(s, i, seed=0):
    # tiap subjek punya pola dasar sendiri, tiap citra ditambah sedikit derau
    rng = np.random.default_rng(1000 * seed + s)
    dasar = rng.integers(0, 256, size=(IMG_H, IMG_W))
    derau = np.random.default_rng(1000 * seed + 100 * s + i + 1).normal(0, 6, size=dasar.shape)
    return Image.fromarray(np.clip(dasar + derau, 0, 255).astype(np.uint8), mode="L")


def ke_bytes(img, fmt="PNG"):
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def png_baru(seed):
    return ke_bytes(citra_subjek(99, 0, seed=seed))


def buat_dataset(root):
    train = root / "train"
    for s in range(1, N_SUBJEK + 1):
        for i in range(1, PER_SUBJEK + 1):
            p = train / f"s{s:02d}" / f"s{s:02d}_{i:02d}.jpg"
            p.parent.mkdir(parents=True, exist_ok=True)
            citra_subjek(s, i).convert("RGB").save(p, format="JPEG", quality=95)
    # validation berisi subjek yang tidak ada di train, supaya kebocoran gampang ketahuan
    for nama in ("s99/s99_01.jpg", "s01/s01_99.jpg"):
        p = root / "validation" / nama
        p.parent.mkdir(parents=True, exist_ok=True)
        citra_subjek(9, 9).convert("RGB").save(p, format="JPEG")


def berkas_added(root):
    added = root / "added"
    return sorted(p for p in added.rglob("*") if p.is_file()) if added.exists() else []


# fixture

@pytest.fixture
def data_uji(tmp_path, monkeypatch):
    """Arahkan semua path data dan cache ke tmp_path, dan paksa k = K_UJI."""
    model_mod = butuh_store()
    root = tmp_path / "data"
    buat_dataset(root)
    cache = root / "cache" / "model.npz"

    pengganti = {
        "DATA_DIR": root,
        "TRAIN_DIR": root / "train",
        "VALIDATION_DIR": root / "validation",
        "ADDED_DIR": root / "added",
        "CACHE_DIR": root / "cache",
        "DEFAULT_K": K_UJI,
    }
    for m in filter(None, (config, modul("dataset"), model_mod, modul("main"), modul("schemas"))):
        for nama, nilai in pengganti.items():
            if hasattr(m, nama):
                monkeypatch.setattr(m, nama, nilai)

    StoreAsli = model_mod.ModelStore

    class StoreUji(StoreAsli):
        def __init__(self, *a, **kw):
            super().__init__(k=K_UJI, cache_path=cache)

    monkeypatch.setattr(model_mod, "ModelStore", StoreUji)
    main_mod = modul("main")
    if hasattr(main_mod, "ModelStore"):
        monkeypatch.setattr(main_mod, "ModelStore", StoreUji)
    # kalau store dibuat di level modul (bukan di lifespan), ganti juga
    for nama, nilai in list(vars(main_mod).items()):
        if isinstance(nilai, StoreAsli):
            monkeypatch.setattr(main_mod, nama, StoreUji())

    # StaticFiles sudah terpasang saat import, jadi folder yang dilayani juga dialihkan
    for r in app.routes:
        if isinstance(r, Mount) and isinstance(r.app, StaticFiles):
            folder = []
            for d in r.app.all_directories:
                try:
                    folder.append(root / Path(d).resolve().relative_to(DATA_ASLI.resolve()))
                except ValueError:
                    folder.append(d)
            monkeypatch.setattr(r.app, "all_directories", folder)
            monkeypatch.setattr(r.app, "directory", folder[0] if folder else None)
    return root


def tunggu_selesai(c, batas=60):
    akhir = time.monotonic() + batas
    while True:
        st = c.get("/api/model/status").json()
        if st["state"] != "training":
            return st
        if time.monotonic() > akhir:
            pytest.fail(f"model masih training setelah {batas} detik: {st}")
        time.sleep(0.02)


@pytest.fixture
def klien(data_uji):
    butuh("GET", "/api/model/status")
    with TestClient(app, raise_server_exceptions=False) as c:
        st = tunggu_selesai(c)
        assert st["state"] == "ready", f"model gagal dibangun dari dataset uji: {st}"
        yield c


@pytest.fixture
def tahan_build(monkeypatch):
    """Tahan build_model sampai gate dibuka, untuk mensimulasikan retrain yang lama."""
    model_mod = butuh_store()
    gate = threading.Event()
    asli = model_mod.build_model

    def lambat(*a, **kw):
        gate.wait(30)
        return asli(*a, **kw)

    def pasang():
        monkeypatch.setattr(model_mod, "build_model", lambat)

    yield pasang, gate
    gate.set()


# helper request dan cek

def cek_error(res, status, code=None):
    assert res.status_code == status, f"harusnya {status}, dapat {res.status_code}: {res.text}"
    body = res.json()
    assert isinstance(body, dict) and set(body) == {"error"}, \
        f"error harus berbentuk {{'error': {{'code', 'message'}}}}, dapat {body}"
    err = body["error"]
    assert {"code", "message"} <= set(err), f"error kurang field: {err}"
    assert isinstance(err["message"], str) and err["message"].strip(), "pesan error kosong"
    if code is not None:
        assert err["code"] == code, f"kode error harusnya {code}, dapat {err['code']}"
    return err


def kenali(c, data, nama="kueri.png", ctype="image/png"):
    butuh("POST", "/api/recognize")
    return c.post("/api/recognize", files={"file": (nama, data, ctype)})


def tambah(c, mode, subject, berkas):
    butuh("POST", "/api/dataset/images")
    return c.post(
        "/api/dataset/images",
        data={"mode": mode, "subject": subject},
        files=[("files", (nama, isi, "image/png")) for nama, isi in berkas],
    )


def status(c):
    return c.get("/api/model/status").json()


def subjek(c):
    butuh("GET", "/api/subjects")
    return {s["id"]: s for s in c.get("/api/subjects").json()}


# /api/health

def test_health():
    res = TestClient(app).get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


# /api/model/status

def test_status_bentuk_sesuai_kontrak(klien):
    st = status(klien)
    assert KUNCI_STATUS <= set(st), f"field kurang: {KUNCI_STATUS - set(st)}"
    assert st["state"] == "ready" and st["phase"] is None and st["message"] is None
    assert st["version"] == 1
    assert st["k"] == K_UJI
    assert st["n_images"] == N_CITRA, "validation tidak boleh ikut dihitung"
    assert st["n_subjects"] == N_SUBJEK
    assert st["n_components"] == N_CITRA - 1, "n_components = rank setelah centering = N - 1"
    assert isinstance(st["build_time_s"], float) and st["build_time_s"] > 0


def test_status_saat_model_belum_siap(data_uji, tahan_build):
    butuh("GET", "/api/model/status")
    pasang, gate = tahan_build
    pasang()
    with TestClient(app, raise_server_exceptions=False) as c:
        st = status(c)
        assert st["state"] in STATE_SAH
        assert st["state"] == "training", "initialize() harus jalan di background, server langsung menyala"
        assert isinstance(st["phase"], str) and st["phase"]
        assert st["version"] is None and st["n_images"] == 0
        if ada_route("/api/recognize", "POST"):
            cek_error(kenali(c, png_baru(1)), 503, "MODEL_NOT_READY")
        gate.set()
        assert tunggu_selesai(c)["state"] == "ready"


# /api/subjects

def test_subjects_bentuk_sesuai_kontrak(klien):
    butuh("GET", "/api/subjects")
    res = klien.get("/api/subjects")
    assert res.status_code == 200
    isi = res.json()
    assert isinstance(isi, list) and len(isi) == N_SUBJEK
    for s in isi:
        assert KUNCI_SUBJEK <= set(s), f"field subjek kurang: {s}"
        assert s["n_images"] == len(s["images"]) == PER_SUBJEK
        for url in s["images"]:
            assert url.startswith("/api/images/train/"), f"URL citra tidak sesuai kontrak: {url}"
    assert {s["id"] for s in isi} == {f"s{i:02d}" for i in range(1, N_SUBJEK + 1)}


def test_subjects_tanpa_validation(klien):
    semua = subjek(klien)
    assert "s99" not in semua, "subjek dari validation/ ikut muncul"
    urls = [u for s in semua.values() for u in s["images"]]
    assert not any("validation" in u for u in urls)


# /api/images

def test_images_dari_subjects_bisa_diunduh(klien):
    butuh_images()
    for s in subjek(klien).values():
        url = s["images"][0]
        res = klien.get(url)
        assert res.status_code == 200, f"{url} -> {res.status_code}"
        assert res.headers["content-type"].startswith("image/")
        Image.open(io.BytesIO(res.content)).verify()


def test_images_tidak_membuka_cache_dan_validation(klien, data_uji):
    butuh_images()
    assert any((data_uji / "cache").glob("*")), "cache model harus tersimpan setelah build pertama"
    for f in (data_uji / "cache").glob("*"):
        res = klien.get(f"/api/images/cache/{f.name}")
        assert res.status_code != 200, f"berkas cache {f.name} bisa diunduh dari luar"
    res = klien.get("/api/images/validation/s99/s99_01.jpg")
    assert res.status_code != 200, "citra validation bisa diunduh lewat /api/images"


# /api/recognize

def test_recognize_bentuk_sesuai_kontrak(klien, data_uji):
    p = data_uji / "train" / "s04" / "s04_02.jpg"
    res = kenali(klien, p.read_bytes(), "x.jpg", "image/jpeg")
    assert res.status_code == 200, res.text
    out = res.json()
    assert KUNCI_RECOGNIZE <= set(out), f"field kurang: {KUNCI_RECOGNIZE - set(out)}"
    assert out["status"] == "recognized"
    assert out["label"] == "s04"
    assert out["matched_image"] == "/api/images/train/s04/s04_02.jpg"
    assert out["distance"] == pytest.approx(0.0, abs=1e-6)
    assert out["k"] == K_UJI and out["model_version"] == 1
    assert isinstance(out["elapsed_ms"], (int, float)) and out["elapsed_ms"] > 0
    assert out["threshold"] is None, "threshold default harus null (penolakan unknown face mati)"


def test_recognize_citra_baru_subjek_terdaftar(klien):
    for s in range(1, N_SUBJEK + 1):
        data = ke_bytes(citra_subjek(s, 7))  # belum pernah dilihat model
        out = kenali(klien, data).json()
        assert out["label"] == f"s{s:02d}"
        assert out["distance"] > 0


def test_recognize_matched_image_bisa_diunduh(klien):
    butuh_images()
    out = kenali(klien, ke_bytes(citra_subjek(2, 8))).json()
    assert klien.get(out["matched_image"]).status_code == 200


def test_recognize_tidak_menambah_data_training(klien, data_uji):
    kenali(klien, ke_bytes(citra_subjek(3, 8)))
    st = status(klien)
    assert st["n_images"] == N_CITRA and st["version"] == 1
    assert berkas_added(data_uji) == [], "kueri tidak boleh otomatis masuk training"


@pytest.mark.parametrize("nama, isi, ctype", [
    ("catatan.txt", b"ini teks biasa", "text/plain"),
    ("rusak.png", b"\x89PNG\r\n\x1a\nrusak", "image/png"),
    ("kosong.png", b"", "image/png"),
    ("animasi.gif", ke_bytes(Image.new("L", (10, 10)), "GIF"), "image/gif"),
    ("gambar.bmp", ke_bytes(Image.new("L", (10, 10)), "BMP"), "image/bmp"),
])
def test_recognize_tolak_bukan_png_jpeg(klien, nama, isi, ctype):
    cek_error(kenali(klien, isi, nama, ctype), 400, "INVALID_IMAGE")


def test_recognize_tidak_percaya_content_type(klien):
    # format ditentukan Pillow, bukan header dari klien
    png = ke_bytes(citra_subjek(1, 5))
    assert kenali(klien, png, "foto.txt", "text/plain").status_code == 200
    cek_error(kenali(klien, b"bukan gambar", "foto.png", "image/png"), 400, "INVALID_IMAGE")


def test_recognize_tolak_berkas_terlalu_besar(klien):
    cek_error(kenali(klien, b"\x00" * (BATAS_BERKAS + 1)), 413, "FILE_TOO_LARGE")


def test_recognize_tanpa_berkas(klien):
    butuh("POST", "/api/recognize")
    res = klien.post("/api/recognize")
    cek_error(res, 400)


def test_recognize_threshold_dari_pengguna(klien, data_uji):
    data = (data_uji / "train" / "s04" / "s04_02.jpg").read_bytes()
    berkas = {"file": ("q.jpg", data, "image/jpeg")}

    ok = klien.post("/api/recognize", params={"threshold": 1e-4}, files=berkas).json()
    assert ok["status"] == "recognized" and ok["label"] == "s04"
    assert ok["threshold"] == pytest.approx(1e-4)

    asing = {"file": ("q.png", ke_bytes(citra_subjek(2, 8)), "image/png")}
    res = klien.post("/api/recognize", params={"threshold": 1e-4}, files=asing).json()
    assert res["status"] == "unknown"
    assert res["label"] is None and res["matched_image"] is None
    assert res["distance"] > 0.001 and res["threshold"] == pytest.approx(1e-4)

@pytest.mark.parametrize("nilai", ["-1", "nan", "inf"])
def test_recognize_threshold_tidak_valid(klien, nilai):
    berkas = {"file": ("q.png", ke_bytes(citra_subjek(2, 8)), "image/png")}
    cek_error(klien.post("/api/recognize", params={"threshold": nilai}, files=berkas), 400, "INVALID_REQUEST")

def test_error_tak_terduga_jadi_500_tanpa_jejak(klien, monkeypatch):
    rahasia = "RAHASIA_INTERNAL /home/server/app/model.py line 42"

    def meledak(*a, **kw):
        raise RuntimeError(rahasia)

    model_mod = butuh_store()
    monkeypatch.setattr(model_mod, "project", meledak)
    main_mod = modul("main")
    if hasattr(main_mod, "project"):
        monkeypatch.setattr(main_mod, "project", meledak)
    res = kenali(klien, ke_bytes(citra_subjek(1, 6)))
    err = cek_error(res, 500, "INTERNAL_ERROR")
    for bocor in ("RAHASIA", "Traceback", "line 42", ".py"):
        assert bocor not in res.text, f"respons 500 membocorkan detail internal: {err}"
    # server tetap hidup
    assert klien.get("/api/health").status_code == 200


# /api/dataset/images

def test_tambah_subjek_lama(klien, data_uji):
    res = tambah(klien, "existing", "s02", [("a.png", png_baru(1)), ("b.png", png_baru(2))])
    assert res.status_code == 202, res.text
    assert res.json() == {"state": "training", "added": 2, "subject": "s02"}
    st = tunggu_selesai(klien)
    assert st["state"] == "ready" and st["version"] == 2
    assert st["n_images"] == N_CITRA + 2 and st["n_subjects"] == N_SUBJEK
    s02 = subjek(klien)["s02"]
    assert s02["n_images"] == PER_SUBJEK + 2
    assert sum(u.startswith("/api/images/added/s02/") for u in s02["images"]) == 2


def test_tambah_subjek_baru_langsung_dipakai(klien):
    data = png_baru(3)
    res = tambah(klien, "new", "budi_01", [("x.png", data)])
    assert res.status_code == 202, res.text
    assert res.json()["subject"] == "budi_01"
    st = tunggu_selesai(klien)
    assert st["state"] == "ready" and st["n_subjects"] == N_SUBJEK + 1
    out = kenali(klien, data).json()
    assert out["label"] == "budi_01" and out["model_version"] == 2
    assert out["matched_image"].startswith("/api/images/added/budi_01/")


def test_tambah_nama_berkas_klien_tidak_dipakai(klien, data_uji):
    res = tambah(klien, "new", "s50", [("../../../evil.png", png_baru(4))])
    assert res.status_code == 202, res.text
    tunggu_selesai(klien)
    tulis = berkas_added(data_uji)
    assert len(tulis) == 1
    assert tulis[0].parent == data_uji / "added" / "s50"
    assert "evil" not in tulis[0].name
    assert not (data_uji.parent / "evil.png").exists()


def test_tambah_subjek_baru_yang_sudah_ada(klien, data_uji):
    cek_error(tambah(klien, "new", "s01", [("a.png", png_baru(1))]), 409, "SUBJECT_EXISTS")
    assert berkas_added(data_uji) == []


def test_tambah_ke_subjek_yang_tidak_ada(klien, data_uji):
    cek_error(tambah(klien, "existing", "s77", [("a.png", png_baru(1))]), 404, "SUBJECT_NOT_FOUND")
    assert berkas_added(data_uji) == []


def test_tambah_ke_subjek_validation_tidak_dianggap_ada(klien):
    # s99 cuma ada di validation/, jadi bukan subjek training
    cek_error(tambah(klien, "existing", "s99", [("a.png", png_baru(1))]), 404, "SUBJECT_NOT_FOUND")


@pytest.mark.parametrize("nama", ["../x", "a b", "x" * 33, "s01/../s02", "ñama", "s01\n"])
def test_tambah_nama_subjek_tidak_valid(klien, data_uji, nama):
    cek_error(tambah(klien, "new", nama, [("a.png", png_baru(1))]), 400, "INVALID_SUBJECT")
    assert berkas_added(data_uji) == []


def test_tambah_nama_subjek_kosong(klien, data_uji):
    cek_error(tambah(klien, "new", "", [("a.png", png_baru(1))]), 400)
    assert berkas_added(data_uji) == []


def test_tambah_mode_tidak_valid(klien, data_uji):
    cek_error(tambah(klien, "hapus", "s01", [("a.png", png_baru(1))]), 400)
    assert berkas_added(data_uji) == []


def test_tambah_satu_berkas_rusak_tolak_semua(klien, data_uji):
    res = tambah(klien, "new", "s60", [("ok.png", png_baru(1)), ("rusak.png", b"bukan gambar")])
    err = cek_error(res, 400, "INVALID_IMAGE")
    assert "rusak.png" in err["message"], "pesan harus menyebut berkas yang bermasalah"
    assert berkas_added(data_uji) == [], "semua-atau-tidak-sama-sekali"
    assert status(klien)["version"] == 1


def test_tambah_berkas_terlalu_besar(klien, data_uji):
    res = tambah(klien, "existing", "s01", [("a.png", png_baru(1)), ("besar.png", b"\x00" * (BATAS_BERKAS + 1))])
    cek_error(res, 413, "FILE_TOO_LARGE")
    assert berkas_added(data_uji) == []


def test_tambah_terlalu_banyak_berkas(klien, data_uji):
    berkas = [(f"{i}.png", png_baru(i)) for i in range(BATAS_JUMLAH + 1)]
    res = tambah(klien, "existing", "s01", berkas)
    assert res.status_code in (400, 413), res.text
    cek_error(res, res.status_code)
    assert berkas_added(data_uji) == []


def test_tambah_tanpa_berkas(klien, data_uji):
    butuh("POST", "/api/dataset/images")
    res = klien.post("/api/dataset/images", data={"mode": "existing", "subject": "s01"})
    cek_error(res, 400)
    assert berkas_added(data_uji) == []


# retrain di background

def test_retrain_lama_pakai_model_lama_dan_tolak_unggahan_kedua(klien, data_uji, tahan_build):
    pasang, gate = tahan_build
    pasang()
    assert tambah(klien, "existing", "s01", [("a.png", png_baru(1))]).status_code == 202

    st = status(klien)
    assert st["state"] == "training" and isinstance(st["phase"], str) and st["phase"]
    assert st["version"] == 1, "selama retrain, status tetap melaporkan model lama"

    # pengenalan tetap jalan pakai model lama
    out = kenali(klien, ke_bytes(citra_subjek(5, 9)))
    assert out.status_code == 200 and out.json()["model_version"] == 1

    # unggahan kedua ditolak 409 dan berkasnya tidak tertinggal
    cek_error(tambah(klien, "new", "s70", [("b.png", png_baru(2))]), 409, "UPDATE_IN_PROGRESS")
    assert not (data_uji / "added" / "s70").exists()
    assert len(berkas_added(data_uji)) == 1

    gate.set()
    st = tunggu_selesai(klien)
    assert st["state"] == "ready" and st["version"] == 2 and st["n_images"] == N_CITRA + 1
    assert kenali(klien, png_baru(1)).json()["model_version"] == 2


def test_retrain_gagal_rollback_dan_model_lama_tetap(klien, data_uji, monkeypatch):
    model_mod = butuh_store()
    asli = model_mod.build_model

    def gagal(*a, **kw):
        raise RuntimeError("dipaksa gagal")

    monkeypatch.setattr(model_mod, "build_model", gagal)
    assert tambah(klien, "new", "s80", [("a.png", png_baru(1))]).status_code == 202
    st = tunggu_selesai(klien)
    assert st["state"] == "error" and st["message"]
    assert st["version"] == 1, "model lama harus tetap dipakai"
    assert not (data_uji / "added" / "s80").exists(), "berkas baru harus dihapus saat retrain gagal"
    assert "s80" not in subjek(klien)

    out = kenali(klien, ke_bytes(citra_subjek(1, 9)))
    assert out.status_code == 200 and out.json()["model_version"] == 1

    # setelah error, penambahan berikutnya boleh dicoba lagi
    monkeypatch.setattr(model_mod, "build_model", asli)
    assert tambah(klien, "new", "s80", [("a.png", png_baru(1))]).status_code == 202
    st = tunggu_selesai(klien)
    assert st["state"] == "ready" and st["version"] == 2 and st["message"] is None


# dokumentasi otomatis

def test_openapi_memuat_semua_endpoint():
    paths = TestClient(app).get("/openapi.json").json()["paths"]
    for method, path in [("get", "/api/health"), ("get", "/api/model/status"), ("get", "/api/subjects"),
                         ("post", "/api/recognize"), ("post", "/api/dataset/images")]:
        if not ada_route(path, method.upper()):
            continue
        assert method in paths.get(path, {}), f"{method.upper()} {path} tidak muncul di /docs"


# gambar hasil konversi (/api/recognize) dan /api/eigenfaces

def dari_data_url(url):
    import base64
    assert isinstance(url, str) and url.startswith("data:image/png;base64,"), f"bukan data URL PNG: {str(url)[:40]}"
    img = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1])))
    assert img.format == "PNG" and img.mode == "L"
    assert img.size == (IMG_W, IMG_H), f"ukuran gambar harus {IMG_W}x{IMG_H}, dapat {img.size}"
    return np.asarray(img, dtype=np.float64)


def test_recognize_menyertakan_gambar_konversi(klien):
    from app.preprocessing import load_image, vector_to_image
    data = ke_bytes(citra_subjek(2, 8))
    out = kenali(klien, data).json()
    olah = dari_data_url(out["processed_image"])
    # toleransi 1 untuk pembulatan
    harapan = np.rint(vector_to_image(load_image(data)) * 255)
    assert np.abs(olah - harapan).max() <= 1
    rekon = dari_data_url(out["reconstructed_image"])
    assert not np.array_equal(rekon, olah), "rekonstruksi dari k < r komponen tidak mungkin identik dengan aslinya"


def test_rekonstruksi_konsisten_dengan_proyeksi():
    from app.linalg.pca import project
    from app.model import build_model
    from app.visual import reconstruct
    X = np.column_stack([np.asarray(citra_subjek(s, i), dtype=np.float64).flatten(order="F") / 255
                         for s in range(1, 5) for i in range(1, 4)])
    model = build_model(X, [f"s{s}" for s in range(1, 5) for _ in range(3)], k=3)
    x = X[:, 0]
    c = project(x, model.mu, model.U_k)
    assert np.allclose(project(reconstruct(model, x), model.mu, model.U_k), c)


def test_eigenfaces_bentuk(klien):
    butuh("GET", "/api/eigenfaces")
    res = klien.get("/api/eigenfaces")
    assert res.status_code == 200, res.text
    out = res.json()
    assert {"model_version", "k", "mean_face", "eigenfaces", "singular_values"} <= set(out)
    assert out["k"] == K_UJI and out["model_version"] == 1
    dari_data_url(out["mean_face"])
    assert [e["index"] for e in out["eigenfaces"]] == list(range(1, min(16, K_UJI) + 1))
    for e in out["eigenfaces"]:
        dari_data_url(e["image"])
    sv = out["singular_values"]
    assert len(sv) == N_CITRA - 1, "nilai singular harus semua r = N - 1"
    assert sv == sorted(sv, reverse=True) and sv[-1] > 0
    assert [e["sigma"] for e in out["eigenfaces"]] == pytest.approx(sv[: len(out["eigenfaces"])])


def test_eigenfaces_saat_model_belum_siap(data_uji, tahan_build):
    butuh("GET", "/api/eigenfaces")
    pasang, gate = tahan_build
    pasang()
    with TestClient(app, raise_server_exceptions=False) as c:
        cek_error(c.get("/api/eigenfaces"), 503, "MODEL_NOT_READY")
        gate.set()
        assert tunggu_selesai(c)["state"] == "ready"
        assert c.get("/api/eigenfaces").status_code == 200


def test_wajah_subjek_bentuk(klien):
    butuh("GET", "/api/subjects/{subject}/face")
    nama = klien.get("/api/subjects").json()[0]["id"]
    res = klien.get(f"/api/subjects/{nama}/face")
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["subject"] == nama and out["k"] == K_UJI and out["model_version"] == 1
    dari_data_url(out["image"])


def test_wajah_subjek_tidak_ada(klien):
    butuh("GET", "/api/subjects/{subject}/face")
    cek_error(klien.get("/api/subjects/tidak_ada/face"), 404, "SUBJECT_NOT_FOUND")


def test_wajah_subjek_saat_model_belum_siap(data_uji, tahan_build):
    butuh("GET", "/api/subjects/{subject}/face")
    pasang, gate = tahan_build
    pasang()
    with TestClient(app, raise_server_exceptions=False) as c:
        cek_error(c.get("/api/subjects/s01/face"), 503, "MODEL_NOT_READY")
        gate.set()
        assert tunggu_selesai(c)["state"] == "ready"


# DELETE /api/subjects/{subject}

def hapus(c, nama):
    butuh("DELETE", "/api/subjects/{subject}")
    return c.delete(f"/api/subjects/{nama}")


def test_hapus_subjek_tambahan(klien, data_uji):
    assert tambah(klien, "new", "budi", [("a.png", png_baru(1)), ("b.png", png_baru(2))]).status_code == 202
    tunggu_selesai(klien)
    res = hapus(klien, "budi")
    assert res.status_code == 202, res.text
    assert res.json() == {"state": "training", "removed": 2, "subject": "budi"}
    st = tunggu_selesai(klien)
    assert st["state"] == "ready" and st["version"] == 3
    assert st["n_subjects"] == N_SUBJEK and st["n_images"] == N_CITRA
    assert "budi" not in subjek(klien)
    assert berkas_added(data_uji) == []
    assert not list(data_uji.glob(".trash_*")), "folder sampah harus dibersihkan"


def test_hapus_foto_tambahan_subjek_bawaan_tidak_sentuh_train(klien, data_uji):
    assert tambah(klien, "existing", "s02", [("a.png", png_baru(1))]).status_code == 202
    tunggu_selesai(klien)
    assert hapus(klien, "s02").status_code == 202
    tunggu_selesai(klien)
    s02 = subjek(klien)["s02"]
    assert s02["n_images"] == PER_SUBJEK
    assert len(list((data_uji / "train" / "s02").iterdir())) == PER_SUBJEK


def test_hapus_subjek_bawaan_ditolak(klien, data_uji):
    cek_error(hapus(klien, "s01"), 404, "SUBJECT_NOT_FOUND")
    assert len(list((data_uji / "train" / "s01").iterdir())) == PER_SUBJEK
    assert status(klien)["version"] == 1


def test_hapus_subjek_tidak_ada(klien):
    cek_error(hapus(klien, "s77"), 404, "SUBJECT_NOT_FOUND")


@pytest.mark.parametrize("nama", ["..", "a b", "x" * 33, "%2e%2e"])
def test_hapus_nama_tidak_valid(klien, data_uji, nama):
    res = hapus(klien, nama)
    assert res.status_code in (400, 404, 405), res.text
    assert len(list((data_uji / "train").rglob("*.jpg"))) == N_CITRA


def test_hapus_retrain_gagal_foto_dipulihkan(klien, data_uji, monkeypatch):
    model_mod = butuh_store()
    assert tambah(klien, "new", "budi", [("a.png", png_baru(1))]).status_code == 202
    tunggu_selesai(klien)

    def gagal(*a, **kw):
        raise RuntimeError("dipaksa gagal")

    monkeypatch.setattr(model_mod, "build_model", gagal)
    assert hapus(klien, "budi").status_code == 202
    st = tunggu_selesai(klien)
    assert st["state"] == "error" and st["version"] == 2
    assert len(berkas_added(data_uji)) == 1, "foto harus dikembalikan saat retrain gagal"
    assert "budi" in subjek(klien)
    assert not list(data_uji.glob(".trash_*"))


def test_hapus_saat_retrain_ditolak(klien, data_uji, tahan_build):
    pasang, gate = tahan_build
    assert tambah(klien, "new", "budi", [("a.png", png_baru(1))]).status_code == 202
    tunggu_selesai(klien)
    pasang()
    assert tambah(klien, "existing", "s01", [("a.png", png_baru(2))]).status_code == 202
    cek_error(hapus(klien, "budi"), 409, "UPDATE_IN_PROGRESS")
    gate.set()
    tunggu_selesai(klien)
    assert "budi" in subjek(klien)
