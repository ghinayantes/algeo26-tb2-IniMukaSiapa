import io
import numpy as np
import pytest
import os

from PIL import Image
from app import dataset

def img_bytes(seed = 0, fmt = "PNG"):
    arr = (np.random.default_rng(seed).random((20, 16))*255).astype("uint8")
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format=fmt)
    return buf.getvalue()

@pytest.fixture
def data(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    train = data_dir / "train"
    train.mkdir(parents = True)
    for s in ("s01", "s02"):
        sub_dir = train / s
        sub_dir.mkdir(parents = True)
        for i in range(1,4):
            (sub_dir / f"{s}_{i:02d}.jpg").write_bytes(img_bytes(i, "JPEG"))

    sub_val = data_dir / "validation" / "s01"
    sub_val.mkdir(parents=True)
    (sub_val / "s01_099.jpg").write_bytes(img_bytes(9, "JPEG"))
    monkeypatch.setattr(dataset, "DATA_DIR", data_dir)
    monkeypatch.setattr(dataset, "TRAIN_DIR", train)
    monkeypatch.setattr(dataset, "ADDED_DIR", data_dir / "added")
    return data_dir

def test_list_subjects_tanpa_validation(data):
    subs = dataset.list_subjects()
    assert [s["id"] for s in subs] == ["s01", "s02"]
    assert subs[0]["n_images"] == 3
    assert subs[0]["images"][0] == "train/s01/s01_01.jpg"
    assert not any("validation" in p for s in subs for p in s["images"])

def test_subjek_baru_dan_lama(data):
    w = dataset.add_images("new", "s09", [("a.png", img_bytes(1)), ("b.jpg", img_bytes(2, "JPEG"))])
    assert len(w) == 2 and all (p.parent.name == "s09" for p in w)
    assert [s for s in dataset.list_subjects() if s["id"] == "s09"][0]["n_images"] == 2
    dataset.add_images("existing", "s01", [("x.png", img_bytes(3))])
    assert [s for s in dataset.list_subjects() if s["id"] == "s01"][0]["n_images"] == 4

def test_kontrak_error(data):
    with pytest.raises(dataset.SubjectExistsError):
        dataset.add_images("new", "s01", [("a.png", img_bytes())])
    with pytest.raises(dataset.SubjectNotFoundError):
        dataset.add_images("existing", "s77", [("a.png", img_bytes())])
    for bad in ("../x", "a b", "", "s01\n", "x" * 33):
        with pytest.raises(dataset.InvalidSubjectError):
            dataset.add_images("new", bad, [("a.png", img_bytes())])

def test_semua_atau_tidak_sama_sekali(data):
    with pytest.raises(dataset.InvalidImageError) as e:
        dataset.add_images("new", "s09", [("ok.png", img_bytes()), ("rusak.png", b"bukan gambar")])
    assert "rusak.png" in str(e.value)
    assert not (data / "added" / "s09").exists()

def test_nama_klien_tidak_dipercaya(data):
    w = dataset.add_images("new", "s09", [("../../evil.png", img_bytes())])
    assert w[0].parent == data / "added" / "s09"
    assert w[0].name.startswith("s09") and w[0].suffix == ".png"

def test_rollback(data):
    w = dataset.add_images("new", "s09", [("a.png", img_bytes())])
    dataset.rollback_added(w)
    assert not (data / "added" / "s09").exists()
    assert "s09" not in [s["id"] for s in dataset.list_subjects()]

def test_add_images_gagal_di_tengah(data, monkeypatch):
    real, n = os.replace, {"c": 0}

    def flaky(a, b):
        n["c"] += 1
        if n["c"] == 2:
            raise OSError("disk penuh")
        return real(a, b)

    monkeypatch.setattr(dataset.os, "replace", flaky)
    with pytest.raises(OSError):
        dataset.add_images("new", "s09", [("a.png", img_bytes(1)), ("b.png", img_bytes(2))])
    assert not (data / "added" / "s09").exists()
    assert list(data.glob(".upload_*")) == []

def test_rollback_subjek_lama_tidak_menghapus_data_asli(data):
    w = dataset.add_images("existing", "s01", [("a.png", img_bytes(1))])
    dataset.rollback_added(w)
    s01 = [s for s in dataset.list_subjects() if s["id"] == "s01"][0]
    assert s01["n_images"] == 3

def test_cleanup_temp(data):
    (data / ".upload_sisa").mkdir()
    (data / ".upload_sisa" / "x.png").write_bytes(b"x")
    dataset.cleanup_temp()
    assert not (data / ".upload_sisa").exists()