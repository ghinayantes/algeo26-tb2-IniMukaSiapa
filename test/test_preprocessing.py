"""Tes untuk preprocessing.py: load_image, vector_to_image, load_dataset."""
import io
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from app import preprocessing
from app.config import IMG_H, IMG_W, PIXEL_SCALE, RESAMPLE, TRAIN_DIR, VALIDATION_DIR
from app.preprocessing import (
    ImageLoadError,
    flatten_image,
    load_dataset,
    load_image,
    vector_to_image,
)

D = IMG_H * IMG_W


def simpan(path, img=None, fmt=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    if img is None:
        img = Image.new("L", (30, 40), color=100)
    img.save(path, format=fmt)
    return path


def ke_bytes(img, fmt="PNG"):
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


# load_image

def test_load_image_bentuk_dan_tipe(tmp_path):
    v = load_image(simpan(tmp_path / "a.png"))
    assert v.shape == (D,)
    assert v.dtype == np.float64


def test_load_image_skala_piksel(tmp_path):
    v = load_image(simpan(tmp_path / "a.png", Image.new("L", (IMG_W, IMG_H), color=128)))
    np.testing.assert_allclose(v, 128 / PIXEL_SCALE)
    hitam = load_image(simpan(tmp_path / "h.png", Image.new("L", (IMG_W, IMG_H), color=0)))
    putih = load_image(simpan(tmp_path / "p.png", Image.new("L", (IMG_W, IMG_H), color=255)))
    np.testing.assert_allclose(hitam, 0.0)
    np.testing.assert_allclose(putih, 1.0)


@pytest.mark.parametrize("ukuran", [(10, 10), (200, 150), (IMG_W * 3, IMG_H * 3), (IMG_W, IMG_H)])
def test_load_image_ukuran_apa_pun_jadi_sama(tmp_path, ukuran):
    v = load_image(simpan(tmp_path / "a.png", Image.new("L", ukuran, color=50)))
    assert v.shape == (D,)


def test_load_image_warna_jadi_grayscale(tmp_path):
    rgb = Image.new("RGB", (IMG_W, IMG_H), color=(200, 100, 50))
    v = load_image(simpan(tmp_path / "rgb.png", rgb))
    abu = np.asarray(rgb.convert("L"), dtype=np.float64).flatten(order="F") / PIXEL_SCALE
    np.testing.assert_allclose(v, abu)


def test_load_image_rgba_dan_jpeg(tmp_path):
    rgba = Image.new("RGBA", (50, 60), color=(10, 20, 30, 128))
    assert load_image(simpan(tmp_path / "a.png", rgba)).shape == (D,)
    jpg = Image.new("RGB", (50, 60), color=(10, 20, 30))
    assert load_image(simpan(tmp_path / "b.jpg", jpg)).shape == (D,)


def test_load_image_path_bytes_dan_filelike_sama(tmp_path):
    rng = np.random.default_rng(0)
    img = Image.fromarray(rng.integers(0, 256, size=(97, 71), dtype=np.uint8), mode="L")
    path = simpan(tmp_path / "a.png", img)
    data = path.read_bytes()
    dari_path = load_image(path)
    dari_str = load_image(str(path))
    dari_bytes = load_image(data)
    dari_bytearray = load_image(bytearray(data))
    dari_file = load_image(io.BytesIO(data))
    for v in (dari_str, dari_bytes, dari_bytearray, dari_file):
        np.testing.assert_array_equal(v, dari_path)


def test_flatten_image_contoh_spek():
    I = np.array([[10, 40], [20, 50], [30, 60]])
    np.testing.assert_array_equal(flatten_image(I), [10, 20, 30, 40, 50, 60])


def test_flatten_image_hasil_float_dan_1d():
    v = flatten_image(np.array([[1, 2], [3, 4]], dtype=np.uint8))
    assert v.shape == (4,)
    assert v.dtype == np.float64


@pytest.mark.parametrize("bentuk", [(3,), (2, 2, 2)])
def test_flatten_image_tolak_bukan_2d(bentuk):
    with pytest.raises(ValueError):
        flatten_image(np.zeros(bentuk))


def test_load_image_flatten_kolom_ke_kolom(tmp_path):
    # ukuran sudah pas, jadi resize tidak mengubah piksel
    arr = (np.arange(D) % 256).astype(np.uint8).reshape(IMG_H, IMG_W)
    v = load_image(ke_bytes(Image.fromarray(arr, mode="L")))
    np.testing.assert_allclose(v[:IMG_H], arr[:, 0] / PIXEL_SCALE)  # kolom pertama dulu
    np.testing.assert_allclose(v[IMG_H:2 * IMG_H], arr[:, 1] / PIXEL_SCALE)
    np.testing.assert_allclose(v, flatten_image(arr) / PIXEL_SCALE)
    np.testing.assert_allclose(vector_to_image(v), arr / PIXEL_SCALE)


def test_vector_to_image_kebalikan_flatten():
    v = np.arange(D, dtype=np.float64)
    M = vector_to_image(v)
    assert M.shape == (IMG_H, IMG_W)
    np.testing.assert_array_equal(flatten_image(M), v)
    np.testing.assert_array_equal(M[:, 0], v[:IMG_H])  # kolom pertama = IMG_H elemen pertama


def test_vector_to_image_tolak_panjang_salah():
    with pytest.raises(ValueError):
        vector_to_image(np.zeros(D + 1))


@pytest.mark.parametrize("isi", [b"bukan gambar", b"", b"\x89PNG\r\n\x1a\nrusak"])
def test_load_image_tolak_bytes_bukan_gambar(isi):
    with pytest.raises(ImageLoadError):
        load_image(isi)


def test_load_image_tolak_file_rusak(tmp_path):
    p = tmp_path / "rusak.jpg"
    p.write_bytes(b"ini teks, bukan jpeg")
    with pytest.raises(ImageLoadError, match="tidak dapat dibaca"):
        load_image(p)


def test_load_image_tolak_file_tidak_ada(tmp_path):
    with pytest.raises(ImageLoadError):
        load_image(tmp_path / "tidak_ada.png")


def test_image_load_error_turunan_value_error():
    # supaya API cukup menangkap ValueError untuk balas HTTP 400
    assert issubclass(ImageLoadError, ValueError)


# orientasi EXIF

def citra_asimetris():
    # tinggi != lebar dan pola tidak simetris, supaya rotasi yang salah ketahuan
    rng = np.random.default_rng(42)
    arr = rng.integers(0, 256, size=(60, 40), dtype=np.uint8)
    arr[:10, :] = 255  # pita putih di atas
    return Image.fromarray(arr, mode="L")


def dengan_orientasi(img, orientasi):
    exif = Image.Exif()
    exif[0x0112] = orientasi  # tag Orientation
    buf = io.BytesIO()
    img.save(buf, format="PNG", exif=exif)
    return buf.getvalue()


@pytest.mark.parametrize("orientasi, transpos", [
    (2, Image.Transpose.FLIP_LEFT_RIGHT),
    (3, Image.Transpose.ROTATE_180),
    (4, Image.Transpose.FLIP_TOP_BOTTOM),
    (5, Image.Transpose.TRANSPOSE),
    (6, Image.Transpose.ROTATE_270),
    (7, Image.Transpose.TRANSVERSE),
    (8, Image.Transpose.ROTATE_90),
])
def test_load_image_ikuti_orientasi_exif(orientasi, transpos):
    img = citra_asimetris()
    hasil = load_image(dengan_orientasi(img, orientasi))
    harapan = load_image(ke_bytes(img.transpose(transpos)))
    np.testing.assert_array_equal(hasil, harapan)


def test_load_image_orientasi_1_tidak_berubah():
    img = citra_asimetris()
    np.testing.assert_array_equal(load_image(dengan_orientasi(img, 1)), load_image(ke_bytes(img)))


def test_load_image_exif_dari_path_juga_diterapkan(tmp_path):
    img = citra_asimetris()
    p = tmp_path / "hp.png"
    p.write_bytes(dengan_orientasi(img, 6))
    harapan = load_image(ke_bytes(img.transpose(Image.Transpose.ROTATE_270)))
    np.testing.assert_array_equal(load_image(p), harapan)


def test_load_image_exif_jpeg_berwarna():
    # kasus nyata: JPEG RGB dari kamera dengan orientasi 6
    img = citra_asimetris().convert("RGB")
    exif = Image.Exif()
    exif[0x0112] = 6
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif, quality=100)
    data = buf.getvalue()
    tegak = Image.open(io.BytesIO(data)).transpose(Image.Transpose.ROTATE_270)
    np.testing.assert_array_equal(load_image(data), load_image(ke_bytes(tegak)))


# interpolasi resize 

def citra_bertekstur(ukuran=(123, 157), seed=3):
    # pola acak supaya metode interpolasi yang berbeda pasti memberi hasil berbeda
    rng = np.random.default_rng(seed)
    w, h = ukuran
    return Image.fromarray(rng.integers(0, 256, size=(h, w), dtype=np.uint8), mode="L")


def pipeline_manual(img, resample):
    kecil = img.convert("L").resize((IMG_W, IMG_H), resample=resample)
    return flatten_image(np.asarray(kecil, dtype=np.float64)) / PIXEL_SCALE


def test_resample_ditulis_eksplisit_bicubic():
    assert RESAMPLE == Image.Resampling.BICUBIC


@pytest.mark.parametrize("ukuran", [(123, 157), (IMG_W * 2, IMG_H * 2), (20, 25)])
def test_load_image_memakai_interpolasi_dari_config(ukuran):
    img = citra_bertekstur(ukuran)
    np.testing.assert_array_equal(load_image(ke_bytes(img)), pipeline_manual(img, RESAMPLE))


def test_load_image_benar_benar_meneruskan_resample(monkeypatch):
    # kalau RESAMPLE diganti, hasilnya harus ikut berubah. Ini memastikan
    # load_image memang meneruskan nilainya ke resize, bukan memakai bawaan Pillow.
    img = citra_bertekstur()
    data = ke_bytes(img)
    monkeypatch.setattr(preprocessing, "RESAMPLE", Image.Resampling.NEAREST)
    hasil = load_image(data)
    np.testing.assert_array_equal(hasil, pipeline_manual(img, Image.Resampling.NEAREST))
    assert not np.array_equal(hasil, pipeline_manual(img, Image.Resampling.BICUBIC))


# load_dataset

def buat_dataset(root, isi):
    """isi: {subjek: jumlah_citra}. Tiap citra beda warna supaya kolom X beda."""
    nilai = 0
    for subjek, n in isi.items():
        for i in range(n):
            simpan(root / subjek / f"{subjek}_{i:02d}.png", Image.new("L", (40, 50), color=nilai))
            nilai += 10
    return root


def test_load_dataset_bentuk_dan_label(tmp_path):
    root = buat_dataset(tmp_path / "train", {"s01": 3, "s02": 2})
    X, labels, paths = load_dataset(root)
    assert X.shape == (D, 5)
    assert X.dtype == np.float64
    assert labels == ["s01", "s01", "s01", "s02", "s02"]
    assert len(paths) == 5


def test_load_dataset_kolom_sesuai_path(tmp_path):
    root = buat_dataset(tmp_path / "train", {"s01": 2, "s02": 2})
    X, labels, paths = load_dataset(root)
    for j, p in enumerate(paths):
        np.testing.assert_array_equal(X[:, j], load_image(p))
        assert Path(p).parent.name == labels[j]


def test_load_dataset_urutan_deterministik(tmp_path):
    root = buat_dataset(tmp_path / "train", {"s02": 2, "s01": 2})
    _, labels1, paths1 = load_dataset(root)
    _, labels2, paths2 = load_dataset(root)
    assert paths1 == paths2 == sorted(paths1)
    assert labels1 == labels2 == ["s01", "s01", "s02", "s02"]


def test_load_dataset_ekstensi_campur_dan_huruf_besar(tmp_path):
    root = tmp_path / "train"
    simpan(root / "s01" / "a.png")
    simpan(root / "s01" / "b.jpg", Image.new("RGB", (30, 30)), fmt="JPEG")
    simpan(root / "s01" / "c.JPEG", Image.new("RGB", (30, 30)), fmt="JPEG")
    X, labels, _ = load_dataset(root)
    assert X.shape == (D, 3) and labels == ["s01"] * 3


def test_load_dataset_abaikan_file_bukan_gambar(tmp_path):
    root = buat_dataset(tmp_path / "train", {"s01": 2})
    (root / "labels.csv").write_text("path,subject\n")
    (root / "README.md").write_text("# info\n")
    (root / "s01" / ".DS_Store").write_bytes(b"\x00\x00")
    X, labels, _ = load_dataset(root)
    assert X.shape == (D, 2) and labels == ["s01", "s01"]


def test_load_dataset_lewati_gambar_rusak(tmp_path, capsys):
    root = buat_dataset(tmp_path / "train", {"s01": 2})
    (root / "s01" / "rusak.jpg").write_bytes(b"bukan jpeg")
    X, labels, paths = load_dataset(root)
    assert X.shape == (D, 2)
    assert not any("rusak" in p for p in paths)
    assert "rusak.jpg" in capsys.readouterr().out


def test_load_dataset_label_dari_nama_file_kalau_tanpa_subfolder(tmp_path):
    root = tmp_path / "flat"
    simpan(root / "s07_01.png")
    simpan(root / "s07_02.png")
    simpan(root / "s09_01.png")
    _, labels, _ = load_dataset(root)
    assert labels == ["s07", "s07", "s09"]


def test_load_dataset_subfolder_bersarang_pakai_folder_teratas(tmp_path):
    root = tmp_path / "train"
    simpan(root / "budi" / "sesi1" / "x.png")
    _, labels, _ = load_dataset(root)
    assert labels == ["budi"]


def test_load_dataset_tolak_folder_tidak_ada(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_dataset(tmp_path / "tidak_ada")


def test_load_dataset_tolak_folder_tanpa_gambar(tmp_path):
    root = tmp_path / "kosong"
    root.mkdir()
    (root / "catatan.txt").write_text("x")
    with pytest.raises(ValueError):
        load_dataset(root)


def test_load_dataset_tolak_semua_gambar_rusak(tmp_path):
    root = tmp_path / "train"
    (root / "s01").mkdir(parents=True)
    (root / "s01" / "a.jpg").write_bytes(b"x")
    (root / "s01" / "b.png").write_bytes(b"y")
    with pytest.raises(ValueError, match="gagal"):
        load_dataset(root)


# dataset asli dari asisten

@pytest.mark.skipif(not TRAIN_DIR.is_dir(), reason="dataset train tidak ada")
def test_dataset_train_asli():
    X, labels, _ = load_dataset(TRAIN_DIR)
    assert X.shape == (D, 550)
    assert len(set(labels)) == 50
    assert all(labels.count(s) == 11 for s in set(labels))
    assert np.all((X >= 0) & (X <= 1))


@pytest.mark.skipif(not VALIDATION_DIR.is_dir(), reason="dataset validation tidak ada")
def test_dataset_validation_asli_subjeknya_ada_di_train():
    Xv, labels_v, _ = load_dataset(VALIDATION_DIR)
    _, labels_t, _ = load_dataset(TRAIN_DIR)
    assert Xv.shape == (D, 100)
    assert set(labels_v) <= set(labels_t)
