"""Tes untuk eigen.py, svd.py, dan pca.py.

Fungsi eigen/SVD bawaan numpy tidak boleh dipakai, jadi yang dicek sifat-sifatnya
saja, plus beberapa matriks yang nilai eigennya sudah kita tahu dari awal.

Modul yang belum ada di branch ini akan di-skip.
Kalau filenya ada tapi nama fungsinya beda dari rancangan, tesnya gagal.
"""
import importlib
from pathlib import Path

import numpy as np
import pytest

LINALG_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "app" / "linalg"


def ambil(modul, nama):
    # ambil fungsi dari app.linalg.<modul>, skip kalau modulnya belum ada
    file = LINALG_DIR / f"{modul}.py"
    if not file.exists() or not file.read_text().strip():
        pytest.skip(f"linalg/{modul}.py belum ada / masih kosong di branch ini")
    try:
        mod = importlib.import_module(f"app.linalg.{modul}")
    except ModuleNotFoundError as e:
        if e.name and e.name.startswith("app.linalg."):
            pytest.skip(f"linalg/{modul}.py butuh {e.name}, yang belum ada di branch ini")
        raise
    fn = getattr(mod, nama, None)
    if fn is None:
        pytest.fail(f"linalg/{modul}.py tidak punya fungsi {nama}() sesuai kontrak di rancangan.md")
    return fn


def ortogonal(n, seed):
    # matriks ortogonal acak, dibuat dari refleksi Householder
    rng = np.random.default_rng(seed)
    Q = np.eye(n)
    for _ in range(n):
        v = rng.normal(size=(n, 1))
        Q = Q - 2.0 * (Q @ v) @ v.T / (v.T @ v)
    return Q


def simetris_dengan_spektrum(lam, seed=0):
    # B = Q diag(lam) Q^T, jadi nilai eigennya pasti lam
    lam = np.asarray(lam, dtype=float)
    Q = ortogonal(len(lam), seed)
    B = (Q * lam) @ Q.T
    return (B + B.T) / 2


def matriks_dengan_sigma(d, N, sigma, seed=0):
    # A = P diag(sigma) R^T, jadi nilai singularnya pasti sigma
    r = len(sigma)
    P = ortogonal(d, seed)[:, :r]
    R = ortogonal(N, seed + 1)[:, :r]
    return (P * np.asarray(sigma, dtype=float)) @ R.T


def cek_ortonormal(M, atol, nama):
    k = M.shape[1]
    np.testing.assert_allclose(
        M.T @ M, np.eye(k), atol=atol,
        err_msg=f"kolom {nama} tidak ortonormal ({nama}.T @ {nama} != I)",
    )


# eigen.py

@pytest.fixture
def jacobi_eigen():
    return ambil("eigen", "jacobi_eigen")


def cek_eigen(B, hasil, atol=1e-8):
    # cek Q ortonormal dan B Q = Q diag(lam)
    assert isinstance(hasil, tuple) and len(hasil) == 2, "harus mengembalikan (lam, Q)"
    lam, Q = (np.asarray(x, dtype=float) for x in hasil)
    n = B.shape[0]
    assert lam.shape == (n,), f"bentuk lam {lam.shape}, harusnya ({n},)"
    assert Q.shape == (n, n), f"bentuk Q {Q.shape}, harusnya ({n}, {n})"
    assert np.all(np.isfinite(lam)) and np.all(np.isfinite(Q)), "ada NaN/inf"
    cek_ortonormal(Q, atol, "Q")
    skala = max(1.0, float(np.abs(B).max()))
    np.testing.assert_allclose(
        B @ Q, Q * lam, atol=atol * skala,
        err_msg="B @ Q != Q @ diag(lam): pasangan nilai/vektor eigen salah",
    )
    return np.sort(lam)


def test_eigen_1x1(jacobi_eigen):
    B = np.array([[5.0]])
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, [5.0])


def test_eigen_2x2_hitungan_manual(jacobi_eigen):
    B = np.array([[2.0, 1.0], [1.0, 2.0]])          # nilai eigen 1 dan 3
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, [1.0, 3.0], atol=1e-10)


def test_eigen_matriks_diagonal(jacobi_eigen):
    B = np.diag([3.0, -1.0, 7.0, 0.0])
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, [-1.0, 0.0, 3.0, 7.0], atol=1e-12)


def test_eigen_matriks_nol(jacobi_eigen):
    B = np.zeros((4, 4))
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, np.zeros(4), atol=1e-12)


def test_eigen_kelipatan_identitas(jacobi_eigen):
    B = 2.5 * np.eye(5)
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, np.full(5, 2.5), atol=1e-12)


def test_eigen_nilai_kembar(jacobi_eigen):
    target = [1.0, 1.0, 1.0, 4.0, 4.0]
    B = simetris_dengan_spektrum(target, seed=1)
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, target, atol=1e-8)


def test_eigen_spektrum_diketahui_dengan_negatif(jacobi_eigen):
    target = [-5.0, -1.0, 0.0, 2.0, 9.0, 9.5]
    B = simetris_dengan_spektrum(target, seed=2)
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam, target, atol=1e-8)


def test_eigen_acak_30x30(jacobi_eigen):
    M = np.random.default_rng(3).normal(size=(30, 30))
    B = (M + M.T) / 2
    lam = cek_eigen(B, jacobi_eigen(B))
    np.testing.assert_allclose(lam.sum(), np.trace(B), atol=1e-8)


def test_eigen_gram_semidefinit_rank_kurang(jacobi_eigen):
    # rank paling banyak 5, jadi minimal 7 nilai eigen hampir 0
    A = np.random.default_rng(4).normal(size=(5, 12))
    G = A.T @ A
    lam = cek_eigen(G, jacobi_eigen(G))
    tol = 1e-8 * lam[-1]
    assert np.all(lam >= -tol), f"Gram matrix tidak boleh punya eigen negatif besar: {lam[:3]}"
    assert np.sum(np.abs(lam) <= tol) >= 7


def test_eigen_skala_piksel_besar(jacobi_eigen):
    # mirip data asli: piksel 0-255 yang sudah dikurangi rata-rata
    X = np.random.default_rng(5).uniform(0, 255, size=(300, 20))
    A = X - X.mean(axis=1, keepdims=True)
    G = A.T @ A
    cek_eigen(G, jacobi_eigen(G))


def test_eigen_ukuran_sedang_80x80(jacobi_eigen):
    M = np.random.default_rng(6).normal(size=(80, 80))
    B = (M + M.T) / 2
    cek_eigen(B, jacobi_eigen(B))


def test_eigen_tidak_mengubah_input(jacobi_eigen):
    B = simetris_dengan_spektrum([1.0, 2.0, 3.0], seed=7)
    salinan = B.copy()
    jacobi_eigen(B)
    np.testing.assert_array_equal(B, salinan, err_msg="input B ikut berubah")


def test_eigen_input_integer(jacobi_eigen):
    # input int harus tetap jalan, jangan sampai hasilnya ikut dibulatkan
    B = np.array([[2, 1], [1, 2]])
    lam = cek_eigen(B.astype(float), jacobi_eigen(B))
    np.testing.assert_allclose(lam, [1.0, 3.0], atol=1e-10)


def test_eigen_tolak_bukan_persegi(jacobi_eigen):
    with pytest.raises(ValueError):
        jacobi_eigen(np.ones((2, 3)))


def test_eigen_tolak_tidak_simetris(jacobi_eigen):
    with pytest.raises(ValueError):
        jacobi_eigen(np.array([[1.0, 2.0], [0.0, 1.0]]))


def test_eigen_tolak_input_1d(jacobi_eigen):
    with pytest.raises(ValueError):
        jacobi_eigen(np.ones(3))


def test_eigen_tidak_konvergen(jacobi_eigen):
    # sapuan sengaja dibatasi 1, harusnya error, bukan diam-diam balikin hasil salah
    M = np.random.default_rng(0).normal(size=(30, 30))
    with pytest.raises(ArithmeticError):
        jacobi_eigen((M + M.T) / 2, max_sweeps=1)


def test_eigen_konvergen_di_sapuan_terakhir(jacobi_eigen):
    # matriks yang sudah diagonal langsung selesai, max_sweeps=1 tidak boleh error
    lam, _ = jacobi_eigen(np.diag([1.0, 2.0]), max_sweeps=1)
    np.testing.assert_allclose(np.sort(lam), [1.0, 2.0])


# svd.py

@pytest.fixture
def svd_via_gram():
    return ambil("svd", "svd_via_gram")


def cek_svd(A, hasil, atol=1e-7):
    # cek semua poin definition of done SVD
    assert isinstance(hasil, tuple) and len(hasil) == 3, "harus mengembalikan (U, sigma, V)"
    U, s, V = (np.asarray(x, dtype=float) for x in hasil)
    d, N = A.shape
    assert s.ndim == 1, f"sigma harus 1D, dapat bentuk {s.shape}"
    r = s.shape[0]
    assert U.shape == (d, r), f"bentuk U {U.shape}, harusnya ({d}, {r})"
    assert V.shape == (N, r), f"bentuk V {V.shape}, harusnya ({N}, {r})"
    assert r <= min(d, N), f"rank {r} melebihi min(d, N) = {min(d, N)}"
    for nama, M in (("U", U), ("sigma", s), ("V", V)):
        assert np.all(np.isfinite(M)), f"{nama} berisi NaN/inf (pembagian dengan nol?)"
    assert np.all(s > 0), "sigma yang dikembalikan harus > 0 (yang ~0 dibuang)"
    assert np.all(s[:-1] >= s[1:]), f"sigma tidak terurut menurun: {s}"
    cek_ortonormal(U, atol, "U")
    cek_ortonormal(V, atol, "V")
    skala = max(1.0, float(np.abs(A).max()))
    np.testing.assert_allclose(
        (U * s) @ V.T, A, atol=atol * skala,
        err_msg="U @ diag(sigma) @ V.T tidak kembali ke A",
    )
    return U, s, V


def test_svd_acak_tinggi(svd_via_gram):
    A = np.random.default_rng(10).normal(size=(50, 10))
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 10
    np.testing.assert_allclose(np.sum(s**2), np.sum(A**2), rtol=1e-9)


def test_svd_acak_lebar(svd_via_gram):
    A = np.random.default_rng(11).normal(size=(8, 20))
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 8


def test_svd_sigma_diketahui(svd_via_gram):
    target = [10.0, 5.0, 2.0, 0.5]
    A = matriks_dengan_sigma(30, 12, target, seed=12)
    _, s, _ = cek_svd(A, svd_via_gram(A))
    np.testing.assert_allclose(s, target, atol=1e-8)


def test_svd_sigma_kembar(svd_via_gram):
    target = [3.0, 3.0, 3.0, 1.0]
    A = matriks_dengan_sigma(20, 6, target, seed=13)
    _, s, _ = cek_svd(A, svd_via_gram(A))
    np.testing.assert_allclose(s, target, atol=1e-8)


def test_svd_rank_satu(svd_via_gram):
    u = np.array([1.0, 2.0, 2.0])
    v = np.array([3.0, 0.0, 4.0, 0.0])
    A = np.outer(u, v)
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 1, f"rank seharusnya 1, dapat {len(s)}"
    np.testing.assert_allclose(s, [15.0])  # |u| * |v| = 3 * 5


def test_svd_kolom_duplikat(svd_via_gram):
    B = np.random.default_rng(14).normal(size=(15, 3))
    A = np.hstack([B, B, B[:, :1]])  # 7 kolom tapi rank 3
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 3


def test_svd_ada_kolom_nol(svd_via_gram):
    A = np.random.default_rng(15).normal(size=(10, 5))
    A[:, 1] = 0
    A[:, 3] = 0
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 3


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_svd_centering_skala_piksel(svd_via_gram, seed):
    # citra 64x64 setelah centering, rank harus N - 1.
    # nilai eigen yang harusnya 0 bisa keluar sekitar 1e-9, jadi kalau pakai
    # gam > tol biasa dia lolos dan U jadi rusak. pakai gam > tol * gam[0].
    N = 60
    X = np.random.default_rng(seed).uniform(0, 255, size=(4096, N))
    A = X - X.mean(axis=1, keepdims=True)
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == N - 1, f"rank setelah centering harus N-1 = {N - 1}, dapat {len(s)}"


def test_svd_centering_lebih_banyak_data_dari_dimensi(svd_via_gram):
    X = np.random.default_rng(17).uniform(0, 255, size=(10, 30))
    A = X - X.mean(axis=1, keepdims=True)
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 10  # min(d, N-1)


def test_svd_matriks_nol(svd_via_gram):
    U, s, V = cek_svd(np.zeros((6, 4)), svd_via_gram(np.zeros((6, 4))))
    assert U.shape == (6, 0) and s.shape == (0,) and V.shape == (4, 0)


def test_svd_satu_kolom(svd_via_gram):
    A = np.array([[3.0], [0.0], [4.0]])
    _, s, V = cek_svd(A, svd_via_gram(A))
    np.testing.assert_allclose(s, [5.0])
    np.testing.assert_allclose(np.abs(V), [[1.0]])


def test_svd_satu_kolom_setelah_centering_jadi_nol(svd_via_gram):
    X = np.array([[10.0], [20.0], [30.0]])
    A = X - X.mean(axis=1, keepdims=True)  # cuma 1 data, jadi nol semua
    _, s, _ = cek_svd(A, svd_via_gram(A))
    assert len(s) == 0


def test_svd_satu_baris(svd_via_gram):
    A = np.array([[1.0, 2.0, 2.0]])
    _, s, _ = cek_svd(A, svd_via_gram(A))
    np.testing.assert_allclose(s, [3.0])


def test_svd_tidak_mengubah_input(svd_via_gram):
    A = np.random.default_rng(18).normal(size=(12, 5))
    salinan = A.copy()
    svd_via_gram(A)
    np.testing.assert_array_equal(A, salinan, err_msg="input A ikut berubah")


def test_svd_input_integer(svd_via_gram):
    A = np.array([[3, 0], [4, 0], [0, 2]])
    _, s, _ = cek_svd(A.astype(float), svd_via_gram(A))
    np.testing.assert_allclose(s, [5.0, 2.0])


# input yang salah harus ditolak dengan ValueError (nanti jadi HTTP 400 di API)

@pytest.mark.parametrize("A", [np.zeros((0, 3)), np.zeros((3, 0)), np.ones(3), np.ones((2, 2, 2))])
def test_svd_tolak_bentuk_salah(svd_via_gram, A):
    with pytest.raises(ValueError):
        svd_via_gram(A)


@pytest.mark.parametrize("nilai", [np.nan, np.inf, -np.inf])
def test_svd_tolak_nan_dan_inf(svd_via_gram, nilai):
    A = np.ones((3, 2))
    A[1, 0] = nilai
    with pytest.raises(ValueError):
        svd_via_gram(A)


@pytest.mark.parametrize("tol", [0.0, 1.0, -1e-3, 2.0])
def test_svd_tolak_tol_salah(svd_via_gram, tol):
    with pytest.raises(ValueError):
        svd_via_gram(np.eye(3), tol=tol)


# eigen palsu, supaya bisa ngetes svd kalau jacobi_eigen balikin nilai aneh

def pakai_eigen_palsu(monkeypatch, svd_via_gram, lam):
    modul_svd = importlib.import_module(svd_via_gram.__module__)
    monkeypatch.setattr(modul_svd, "jacobi_eigen", lambda G, *a, **k: (np.array(lam), np.eye(len(lam))))


def test_svd_tolak_eigen_negatif_besar(svd_via_gram, monkeypatch):
    pakai_eigen_palsu(monkeypatch, svd_via_gram, [4.0, -1.0])
    with pytest.raises(ArithmeticError):
        svd_via_gram(np.eye(2))


def test_svd_eigen_negatif_kecil_dianggap_nol(svd_via_gram, monkeypatch):
    # sisa pembulatan kecil masih wajar, cukup dibuang
    pakai_eigen_palsu(monkeypatch, svd_via_gram, [4.0, -1e-14])
    U, s, V = svd_via_gram(np.eye(2))
    np.testing.assert_allclose(s, [2.0])
    assert U.shape == (2, 1) and V.shape == (2, 1)


# pca.py

def test_pca_mean_face_contoh_spek():
    mean_face = ambil("pca", "mean_face")
    X = np.array([[10.0, 30.0], [20.0, 40.0]])  # x1 = [10, 20], x2 = [30, 40]
    mu = np.asarray(mean_face(X))
    assert mu.shape == (2,), f"mu harus vektor (d,), dapat {mu.shape}"
    np.testing.assert_allclose(mu, [20.0, 30.0])


def test_pca_center():
    mean_face = ambil("pca", "mean_face")
    center = ambil("pca", "center")
    X = np.random.default_rng(20).uniform(0, 255, size=(30, 6))
    salinan = X.copy()
    A = np.asarray(center(X, mean_face(X)))
    assert A.shape == X.shape
    np.testing.assert_allclose(A.mean(axis=1), 0.0, atol=1e-10)
    np.testing.assert_allclose(A, X - X.mean(axis=1, keepdims=True))
    np.testing.assert_array_equal(X, salinan, err_msg="center() mengubah X")


def test_pca_energy_ratio_contoh_spek():
    energy_ratio = ambil("pca", "energy_ratio")
    eta = np.asarray(energy_ratio(np.array([4.0, 2.0, 1.0])))
    np.testing.assert_allclose(eta, [16 / 21, 20 / 21, 1.0])


def test_pca_energy_ratio_monoton_dan_berakhir_di_1():
    energy_ratio = ambil("pca", "energy_ratio")
    eta = np.asarray(energy_ratio(np.array([9.0, 5.0, 5.0, 0.1, 0.01])))
    assert np.all(np.diff(eta) >= 0)
    np.testing.assert_allclose(eta[-1], 1.0)


@pytest.mark.parametrize("target, k", [(0.5, 1), (0.76, 1), (0.77, 2), (0.95, 2), (1.0, 3)])
def test_pca_choose_k(target, k):
    choose_k = ambil("pca", "choose_k")
    assert choose_k(np.array([4.0, 2.0, 1.0]), target) == k


def test_pca_choose_k_tepat_di_batas():
    energy_ratio = ambil("pca", "energy_ratio")
    choose_k = ambil("pca", "choose_k")
    sigma = np.array([4.0, 2.0, 1.0])
    target = energy_ratio(sigma)[1]  # pas di eta(2)
    assert choose_k(sigma, target) == 2, "eta(k) >= target harus pakai >=, bukan >"


def test_pca_choose_k_satu_sigma():
    choose_k = ambil("pca", "choose_k")
    assert choose_k(np.array([7.0]), 0.9) == 1


def test_pca_fit_dan_rekonstruksi_k_sama_dengan_rank():
    fit_pca = ambil("pca", "fit_pca")
    project_matrix = ambil("pca", "project_matrix")
    X = np.random.default_rng(21).uniform(0, 255, size=(60, 8))
    mu, U, s = (np.asarray(x) for x in fit_pca(X))
    np.testing.assert_allclose(mu, X.mean(axis=1))
    assert len(s) == 7, "rank setelah centering harus N - 1"
    cek_ortonormal(U, 1e-7, "U")
    Z = np.asarray(project_matrix(X, mu, U))
    assert Z.shape == (7, 8)
    # kalau k = rank, mu + U c harus balik lagi ke x
    np.testing.assert_allclose(mu[:, None] + U @ Z, X, atol=1e-6)


def test_pca_project_konsisten_dengan_project_matrix():
    fit_pca = ambil("pca", "fit_pca")
    project = ambil("pca", "project")
    project_matrix = ambil("pca", "project_matrix")
    X = np.random.default_rng(22).uniform(0, 255, size=(40, 6))
    mu, U, _ = fit_pca(X)
    Uk = np.asarray(U)[:, :3]
    Z = np.asarray(project_matrix(X, mu, Uk))
    for j in range(X.shape[1]):
        c = np.asarray(project(X[:, j], mu, Uk))
        assert c.shape == (3,)
        np.testing.assert_allclose(c, Z[:, j], atol=1e-9)
        np.testing.assert_allclose(c, Uk.T @ (X[:, j] - mu), atol=1e-9)


def test_pca_data_identik_semua():
    # semua citra sama, setelah centering jadi nol.
    # boleh balikin r = 0 atau ValueError dengan pesan jelas, asal tidak crash/NaN
    fit_pca = ambil("pca", "fit_pca")
    X = np.tile(np.array([[1.0], [2.0], [3.0]]), (1, 4))
    try:
        mu, U, s = (np.asarray(x) for x in fit_pca(X))
    except ValueError:
        return
    np.testing.assert_allclose(mu, [1.0, 2.0, 3.0])
    assert len(s) == 0 and U.shape == (3, 0)


def test_pca_nearest_contoh_spek():
    nearest = ambil("pca", "nearest")
    cq = np.array([2.0, 1.0])
    Z = np.array([[1.0, 5.0], [1.0, 5.0]])  # c1 = [1, 1], c2 = [5, 5]
    label, idx, jarak = nearest(cq, Z, ["s1", "s2"])
    assert (label, idx) == ("s1", 0)
    np.testing.assert_allclose(jarak, 1.0)
    # d2 = |[2, 1] - [5, 5]| = 5
    np.testing.assert_allclose(np.linalg.norm(cq - Z[:, 1]), 5.0)


def test_pca_nearest_tie_break_indeks_terkecil():
    nearest = ambil("pca", "nearest")
    Z = np.array([[3.0, 1.0, -1.0], [0.0, 0.0, 0.0]])  # indeks 1 dan 2 sama-sama berjarak 1
    label, idx, jarak = nearest(np.array([0.0, 0.0]), Z, ["a", "b", "c"])
    assert (label, idx) == ("b", 1)
    np.testing.assert_allclose(jarak, 1.0)
