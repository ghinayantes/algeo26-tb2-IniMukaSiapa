from dataclasses import FrozenInstanceError
from pathlib import Path

import numpy as np
import pytest

from app.model import build_model, recognize, save_model, load_model, CACHE_FORMAT_VERSION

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