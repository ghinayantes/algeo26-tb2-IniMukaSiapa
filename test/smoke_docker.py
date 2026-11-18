"""Smoke test aplikasi yang sudah jalan lewat `docker compose up` (dipakai CI, bisa juga lokal).

Semua permintaan lewat frontend (nginx), jadi proxy /api, batas ukuran unggahan nginx,
dan fallback rute React ikut teruji. Hanya pakai pustaka standar.

    python test/smoke_docker.py http://localhost:3000            # cek utama + tambah subjek ci_smoke
    python test/smoke_docker.py http://localhost:3000 --persisten # setelah down/up: ci_smoke masih ada
"""
import argparse
import json
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATION = ROOT / "src" / "backend" / "data" / "validation"
SUBJEK_UJI = "ci_smoke"


def minta(base, path, method="GET", body=None, headers=None, timeout=30):
    req = urllib.request.Request(base + path, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, res.headers, res.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()
    except (urllib.error.URLError, ConnectionError, TimeoutError):
        return 0, {}, b""  # server belum bisa dihubungi


def json_dari(isi):
    try:
        return json.loads(isi)
    except ValueError:
        gagal(f"respons bukan JSON: {isi[:200]!r}")


def multipart(fields, files):
    batas = uuid.uuid4().hex
    bagian = []
    for nama, nilai in fields.items():
        bagian.append(f'--{batas}\r\nContent-Disposition: form-data; name="{nama}"\r\n\r\n{nilai}\r\n'.encode())
    for nama, (namafile, isi, ctype) in files:
        kepala = (f'--{batas}\r\nContent-Disposition: form-data; name="{nama}"; filename="{namafile}"\r\n'
                  f"Content-Type: {ctype}\r\n\r\n").encode()
        bagian.append(kepala + isi + b"\r\n")
    bagian.append(f"--{batas}--\r\n".encode())
    return b"".join(bagian), {"Content-Type": f"multipart/form-data; boundary={batas}"}


def kirim(base, path, fields, files):
    body, headers = multipart(fields, files)
    return minta(base, path, "POST", body, headers, timeout=60)


def gagal(pesan):
    print(f"GAGAL: {pesan}")
    sys.exit(1)


def cek(kondisi, pesan):
    if not kondisi:
        gagal(pesan)
    print(f"ok  {pesan}")


def tunggu_siap(base, batas):
    akhir = time.monotonic() + batas
    st = None
    while time.monotonic() < akhir:
        kode, _, isi = minta(base, "/api/model/status")
        if kode == 200:
            st = json_dari(isi)
            if st["state"] != "training":
                cek(st["state"] == "ready", f"model siap (state={st['state']}, message={st.get('message')})")
                return st
        time.sleep(2)
    gagal(f"model belum siap setelah {batas} detik: {st}")


def daftar_subjek(base):
    kode, _, isi = minta(base, "/api/subjects")
    cek(kode == 200, "GET /api/subjects 200")
    return {s["id"]: s for s in json_dari(isi)}


def tunggu_hidup(base, batas=120):
    akhir = time.monotonic() + batas
    while time.monotonic() < akhir:
        kode, _, isi = minta(base, "/api/health")
        if kode == 200:
            cek(json_dari(isi) == {"status": "ok"}, "GET /api/health lewat nginx")
            return
        time.sleep(2)
    gagal(f"/api/health tidak menjawab 200 setelah {batas} detik (kode terakhir {kode})")


def cek_utama(base, batas):
    tunggu_hidup(base)

    st = tunggu_siap(base, batas)
    cek(st["n_images"] > 0 and st["n_subjects"] > 0, f"model memuat {st['n_images']} citra, {st['n_subjects']} subjek")

    subjek = daftar_subjek(base)
    cek(len(subjek) == st["n_subjects"], "jumlah subjek sama dengan status")
    cek(not any("validation" in u for s in subjek.values() for u in s["images"]), "validation tidak ikut training")

    contoh = next(iter(subjek.values()))["images"][0]
    kode, headers, _ = minta(base, contoh)
    cek(kode == 200 and headers.get("Content-Type", "").startswith("image/"), f"GET {contoh}")
    kode, _, _ = minta(base, "/api/images/cache/model.npz")
    cek(kode != 200, "cache model tidak bisa diunduh")

    kueri = sorted(VALIDATION.rglob("*.jpg"))[0]
    kode, _, isi = kirim(base, "/api/recognize", {}, [("file", (kueri.name, kueri.read_bytes(), "image/jpeg"))])
    cek(kode == 200, f"POST /api/recognize {kueri.name} -> {kode}")
    hasil = json_dari(isi)
    cek(hasil["label"] in subjek, f"label {hasil['label']} adalah subjek terdaftar (jarak {hasil['distance']:.4f})")
    kode, _, _ = minta(base, hasil["matched_image"])
    cek(kode == 200, "matched_image bisa diunduh")

    # 2 MB: harus lolos nginx (client_max_body_size) dan ditolak backend sebagai gambar rusak
    kode, _, isi = kirim(base, "/api/recognize", {}, [("file", ("besar.png", b"\x00" * (2 * 1024 * 1024), "image/png"))])
    cek(kode == 400 and json_dari(isi)["error"]["code"] == "INVALID_IMAGE",
        f"unggahan 2 MB sampai ke backend (bukan 413 dari nginx), dapat {kode}")
    kode, _, isi = kirim(base, "/api/recognize", {}, [("file", ("besar.png", b"\x00" * (6 * 1024 * 1024), "image/png"))])
    cek(kode == 413 and json_dari(isi)["error"]["code"] == "FILE_TOO_LARGE", f"unggahan 6 MB ditolak backend 413, dapat {kode}")

    kode, headers, isi = minta(base, "/rute-react-yang-tidak-ada")
    cek(kode == 200 and b"<div id=\"root\"" in isi, "rute React di-fallback ke index.html")

    # tambah subjek baru, model diperbarui tanpa restart
    mode = "existing" if SUBJEK_UJI in subjek else "new"
    kode, _, isi = kirim(base, "/api/dataset/images", {"mode": mode, "subject": SUBJEK_UJI},
                         [("files", (kueri.name, kueri.read_bytes(), "image/jpeg"))])
    cek(kode == 202, f"POST /api/dataset/images -> {kode} {isi[:200]!r}")
    st2 = tunggu_siap(base, batas)
    cek(st2["version"] == st["version"] + 1, f"versi model naik ke {st2['version']}")
    cek(SUBJEK_UJI in daftar_subjek(base), f"subjek {SUBJEK_UJI} muncul di galeri")


def cek_persisten(base, batas):
    tunggu_hidup(base)
    tunggu_siap(base, batas)
    cek(SUBJEK_UJI in daftar_subjek(base), f"subjek {SUBJEK_UJI} masih ada setelah docker compose down/up")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("base", help="URL frontend, misalnya http://localhost:3000")
    p.add_argument("--persisten", action="store_true", help="hanya cek data bertahan setelah restart")
    p.add_argument("--batas", type=int, default=600, help="batas tunggu model siap (detik)")
    a = p.parse_args()
    base = a.base.rstrip("/")
    (cek_persisten if a.persisten else cek_utama)(base, a.batas)
    print("smoke test lulus")


if __name__ == "__main__":
    main()
