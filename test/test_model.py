from dataclasses import FrozenInstanceError
from pathlib import Path

import numpy as np
import pytest
import io
import threading

from PIL import Image
from app import dataset as ds
from app import model as model_mod
from app.model import build_model, recognize, save_model, load_model, CACHE_FORMAT_VERSION, ModelStore, UpdateInProgressError, ModelNotReadyError

def data_acak(d=60, per_subjek=3, subjek=4, seed=0):
    rng = np.random.default_rng(seed)
    pusat = rng.uniform(0, 1, size=(d, subjek))
    kolom, labels = [], []
    for s in range(subjek):
        for _ in range(per_subjek):
            kolom.append(pusat[:, s] + rng.normal(scale=0.02, size=d))
            labels.append(f"s{s:02d}")
    return np.column_stack(kolom), labels


def test_training_kenal_diri_sendiri():
    X, labels = data_acak()
    model = build_model(X, labels, k=11)
    for j in range(X.shape[1]):
        label, idx, jarak = recognize(model, X[:, j])
        assert idx == j and label == labels[j]
        assert jarak < 1e-8


def test_kenal_subjek_dari_citra_baru():
    X, labels = data_acak()
    model = build_model(X, labels, k=5)
    rng = np.random.default_rng(1)
    for j in range(0, X.shape[1], 3):
        label, _, _ = recognize(model, X[:, j] + rng.normal(scale=0.01, size=X.shape[0]))
        assert label == labels[j]


def test_bentuk_isi_model():
    X, labels = data_acak()
    model = build_model(X, labels, k=4, paths=[f"p{j}" for j in range(X.shape[1])])
    assert model.k == 4
    assert model.mu.shape == (X.shape[0],)
    assert model.U_k.shape == (X.shape[0], 4)
    assert model.Z.shape == (4, X.shape[1])
    assert len(model.sigma) == X.shape[1] - 1
    assert model.paths[0] == "p0"


def test_k_default_dibatasi_rank():
    X, labels = data_acak()
    model = build_model(X, labels)
    assert model.k == X.shape[1] - 1


def test_k_dari_target():
    X, labels = data_acak()
    model = build_model(X, labels, target=0.9)
    eta = np.cumsum(model.sigma**2) / np.sum(model.sigma**2)
    assert eta[model.k - 1] >= 0.9
    assert model.k == 1 or eta[model.k - 2] < 0.9


@pytest.mark.parametrize("k", [0, -1, 100, 2.5, "5"])
def test_tolak_k_salah(k):
    X, labels = data_acak()
    with pytest.raises(ValueError):
        build_model(X, labels, k=k)


def test_tolak_k_dan_target_sekaligus():
    X, labels = data_acak()
    with pytest.raises(ValueError):
        build_model(X, labels, k=3, target=0.9)


def test_tolak_jumlah_label_beda():
    X, labels = data_acak()
    with pytest.raises(ValueError):
        build_model(X, labels[:-1])


def test_tolak_ukuran_kueri_beda():
    X, labels = data_acak()
    model = build_model(X, labels, k=3)
    with pytest.raises(ValueError):
        recognize(model, np.zeros(X.shape[0] + 1))


def test_tolak_jumlah_path_beda():
    X, labels = data_acak()
    with pytest.raises(ValueError):
        build_model(X, labels, paths=["a"])


@pytest.mark.parametrize("target", [0.0, -0.5, 1.5])
def test_tolak_target_salah(target):
    X, labels = data_acak()
    with pytest.raises(ValueError):
        build_model(X, labels, target=target)


@pytest.mark.parametrize("N", [0, 1])
def test_tolak_dataset_terlalu_kecil(N):
    X, labels = data_acak()
    with pytest.raises(ValueError):
        build_model(X[:, :N], labels[:N])


def test_tolak_semua_citra_identik():
    X = np.tile(np.linspace(0, 1, 20)[:, None], (1, 5))
    with pytest.raises(ValueError):
        build_model(X, ["a"] * 5)


def test_model_tidak_bisa_diubah():
    X, labels = data_acak()
    model = build_model(X, labels, k=3)
    with pytest.raises(FrozenInstanceError):
        model.k = 5
    with pytest.raises(ValueError):
        model.Z[0, 0] = 1.0
    with pytest.raises(TypeError):
        model.labels[0] = "x"


def test_recognize_tidak_mengubah_model():
    X, labels = data_acak()
    model = build_model(X, labels, k=3)
    Z_awal = model.Z.copy()
    recognize(model, X[:, 0] + 0.1)
    assert len(model.labels) == X.shape[1]
    np.testing.assert_array_equal(model.Z, Z_awal)


def test_U_k_bukan_view_dari_U_penuh():
    X, labels = data_acak()
    model = build_model(X, labels, k=3)
    assert model.U_k.base is None or model.U_k.base.shape == model.U_k.shape


def test_version_dari_luar():
    X, labels = data_acak()
    assert build_model(X, labels, k=3, version=7).version == 7

def test_save_load_identik(tmp_path):
    rng = np.random.default_rng(0)
    X = rng.random((64, 18))
    labels = [f"s{i//3:02d}" for i in range(18)]
    m = build_model(X, labels, k=5)

    save_model(m, tmp_path / "m.npz", "fp1")
    m2 = load_model(tmp_path / "m.npz", "fp1")

    assert m2 is not None
    for a in ("mu", "U_k", "sigma", "Z"):
        assert np.array_equal(getattr(m, a), getattr(m2, a))
    assert m.labels == m2.labels and m.k == m2.k
    assert m.version == m2.version
    assert m.build_time_s == m2.build_time_s

def test_cache_basi(tmp_path):
    X = np.random.default_rng(0).random((64, 18))
    m = build_model(X, ["a"]*9 + ["b"]*9, k = 5)
    save_model(m, tmp_path / "m.npz", "fp1")
    assert load_model(tmp_path / "m.npz", "fp-lain") is None
    assert load_model(tmp_path / "tidak_ada.npz", "fp1") is None

def img_bytes(seed=0, fmt="PNG"):
    arr = (np.random.default_rng(seed).random((20, 16))*255).astype("uint8")
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format=fmt)
    return buf.getvalue()

@pytest.fixture
def data(tmp_path, monkeypatch):
    root = tmp_path / "data"
    train = root / "train"
    train.mkdir(parents=True)
    for s in range(6):
        sub = train / f"s{s:02d}"
        sub.mkdir(parents=True)
        for i in range(1, 4):
            (sub / f"s{s:02d}_{i:02d}.jpg").write_bytes(img_bytes(s*10+i, "JPEG"))
    monkeypatch.setattr(ds, "DATA_DIR", root)
    monkeypatch.setattr(ds, "TRAIN_DIR", train)
    monkeypatch.setattr(ds, "ADDED_DIR", root / "added")
    return root

def make_store(data, k=5):
    return ModelStore(k=k, cache_path=data / "cache" / "model.npz")

def ready_store(data, **kw):
    s = make_store(data, **kw)
    s.initialize(); s.wait(60)
    assert s.status()["state"] == "ready"
    return s

def test_initialize_dan_status(data):
    s = make_store(data)
    with pytest.raises(ModelNotReadyError):
        s.require_model()
    s.initialize(); s.wait(60)
    st = s.status()
    assert st["state"] == "ready" and st["version"] == 1 and st["k"] == 5
    assert st["n_images"] == 18 and st["n_subjects"] == 6
    assert st["n_components"] >= 5 and st["build_time_s"] > 0

def test_cache_dipakai_dan_basi(data, monkeypatch):
    calls = []
    real = model_mod.build_model
    monkeypatch.setattr(model_mod, "build_model", lambda *a, **kw: (calls.append(1), real(*a, **kw))[1])
    ready_store(data)
    assert len(calls) == 1
    s2 = ready_store(data)
    assert len(calls) == 1 and s2.status()["version"] == 1
    ready_store(data, k = 4)
    assert len(calls) == 2
    (data / "train" / "s00" / "s00_00.jpg").write_bytes(img_bytes(99, "JPEG"))
    ready_store(data, k=4)
    assert len(calls) == 3

def test_tambah_citra_versi_dan_mean(data):
    s = ready_store(data)
    m1 = s.get_model()
    new = img_bytes(123)
    s.add_and_update("existing", "s01", [("a.png", new)]); s.wait(60)
    m2 = s.get_model()
    assert m2.version == m1.version + 1 and len(m2.labels) == 19
    z = ds.read_upload(new)[0]
    assert np.allclose(m2.mu, (18*m1.mu + z) / 19)

def test_retrain_gagal_rollback(data, monkeypatch):
    s = ready_store(data)
    m1 = s.get_model()

    def boom(*a, **kw):
        raise RuntimeError("dipaksa gagal")
    monkeypatch.setattr(model_mod, "build_model", boom)
    s.add_and_update("new", "s09", [("a.png", img_bytes(5))]); s.wait(60)
    assert s.status()["state"] == "error" and s.status()["message"]
    assert s.get_model() is m1
    assert not (data / "added" / "s09").exists()

def test_update_dua_kali(data, monkeypatch):
    s = ready_store(data)
    gate, real = threading.Event(), model_mod.build_model

    def slow(*a, **kw):
        gate.wait(10)
        return real(*a, **kw)
    monkeypatch.setattr(model_mod, "build_model", slow)

    s.request_update([])
    with pytest.raises(UpdateInProgressError):
        s.request_update([])
    with pytest.raises(UpdateInProgressError):
        s.add_and_update("new", "s09", [("a.png", img_bytes())])
    assert not (data / "added").exists()
    assert s.status()["state"] == "training"
    gate.set(); s.wait(60)
    assert s.status()["state"] == "ready"

def test_k_konfigurasi_tidak_valid(data):
    for bad in (0, -3, 1000):
        s = make_store(data, k = bad)
        s.initialize(); s.wait(60)
        assert s.status()["state"] == "error" and s.status()["message"]
        with pytest.raises(ModelNotReadyError):
            s.require_model()

def test_pulih_setelah_error(data, monkeypatch):
    s = ready_store(data)
    m1, real = s.get_model(), model_mod.build_model

    monkeypatch.setattr(model_mod, "build_model", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("paksa gagal")))
    s.add_and_update("new", "s09", [("a.png", img_bytes(5))]); s.wait(60)
    assert s.status()["state"] == "error"

    monkeypatch.setattr(model_mod, "build_model", real)
    s.add_and_update("new", "s09", [("a.png", img_bytes(5))]); s.wait(60)
    st = s.status()
    assert st["state"] == "ready" and st["message"] is None
    assert st["version"] == m1.version + 1
    assert st["n_subjects"] == 7

def slow_build(monkeypatch, gate):
    real = model_mod.build_model
    monkeypatch.setattr(model_mod, "build_model", lambda *a, **kw: (gate.wait(10), real(*a, **kw))[1])

def test_request_update_serentak_hanya_satu_lolos(data, monkeypatch):
    s = ready_store(data)
    gate = threading.Event()
    slow_build(monkeypatch, gate)

    n, hasil = 8, []
    barrier = threading.Barrier(n)
    def go():
        barrier.wait()
        try:
            s.request_update([]); hasil.append("ok")
        except UpdateInProgressError:
            hasil.append("409")

    ts = [threading.Thread(target=go) for _ in range(n)]
    [t.start() for t in ts]; [t.join() for t in ts]
    assert hasil.count("ok") == 1 and hasil.count("409") == n-1
    gate.set(); s.wait(60)
    assert s.status()["state"] == "ready"

def test_status_dan_recognize_saat_retrain(data, monkeypatch):
    s = ready_store(data)
    x = ds.read_upload(img_bytes(1))[0]
    gate = threading.Event()
    slow_build(monkeypatch, gate)
    s.request_update([])

    stop, errors, versi, states = threading.Event(), [], [], set()

    def poll():
        while not stop.is_set():
            try:
                st = s.status()
                states.add(st["state"]); versi.append(st["version"])
                m = s.get_model()
                assert m is not None
                assert m.Z.shape[0] == m.k and m.U_k.shape[1] == m.k
                recognize(m, x)
            except Exception as e:
                errors.append(e); return

    ts = [threading.Thread(target=poll) for _ in range(4)]
    [t.start() for t in ts]
    threading.Event().wait(0.3)
    gate.set(); s.wait(60)
    threading.Event().wait(0.2)
    stop.set(); [t.join() for t in ts]

    assert errors == []
    assert "training" in states and "ready" in states
    assert versi == sorted(versi)
    assert s.status()["version"] == 2

@pytest.mark.parametrize("nama,nilai", [
    ("IMG_H", 99),
    ("IMG_W", 99),
    ("PIXEL_SCALE", 1.0),
    ("RESAMPLE", Image.Resampling.NEAREST),
])

def test_sidik_jari_berubah_saat_config_berubah(data, monkeypatch, nama, nilai):
    files = ds.collect_training_files()
    fp1 = model_mod.dataset_fingerprint(files, ds.DATA_DIR)
    monkeypatch.setattr(model_mod, nama, nilai)
    fp2 = model_mod.dataset_fingerprint(files, ds.DATA_DIR)
    assert fp1 != fp2

def test_cache_dibangun_ulang_saat_resample_berubah(data, monkeypatch):
    calls, real = [], model_mod.build_model
    monkeypatch.setattr(model_mod, "build_model", lambda *a, **kw: (calls.append(1), real(*a, **kw))[1])
    ready_store(data)
    ready_store(data)
    assert len(calls) == 1
    monkeypatch.setattr(model_mod, "RESAMPLE", Image.Resampling.NEAREST)
    ready_store(data)
    assert len(calls) == 2

def test_k_numpy_integer_diterima(data):
    s = ready_store(data, k=np.int64(5))
    assert s.status()["k"] == 5 and type(s.status()["k"]) is int 

def test_decide():
    assert model_mod.decide(9.5, 9.5) == "recognized"   
    assert model_mod.decide(9.51, 9.5) == "unknown"
    assert model_mod.decide(1e9, None) == "recognized" 