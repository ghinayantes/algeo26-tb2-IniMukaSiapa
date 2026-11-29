<div align="center">

<img src="src/frontend/public/favicon.svg" alt="Logo EigenTsar" width="140" />

# EigenTsar: Ini Muka Siapa?

Pengenalan wajah berbasis Eigenfaces dengan PCA dan SVD yang diimplementasikan sendiri.

![Python](https://img.shields.io/badge/Python-18181B?style=for-the-badge&logo=python&logoColor=3776AB)
![FastAPI](https://img.shields.io/badge/FastAPI-18181B?style=for-the-badge&logo=fastapi&logoColor=009688)
![NumPy](https://img.shields.io/badge/NumPy-18181B?style=for-the-badge&logo=numpy&logoColor=4DABCF)
![React](https://img.shields.io/badge/React-18181B?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-18181B?style=for-the-badge&logo=typescript&logoColor=3178C6)
![Vite](https://img.shields.io/badge/Vite-18181B?style=for-the-badge&logo=vite&logoColor=646CFF)
![Docker](https://img.shields.io/badge/Docker-18181B?style=for-the-badge&logo=docker&logoColor=2496ED)
![Nginx](https://img.shields.io/badge/Nginx-18181B?style=for-the-badge&logo=nginx&logoColor=009639)
![Azure](https://img.shields.io/badge/Azure-18181B?style=for-the-badge&logo=microsoftazure&logoColor=0078D4)

[Aplikasi](https://inimukasiapa.duckdns.org) • [Laporan](docs/IniMukaSiapa.pdf) • [Video demonstrasi](https://www.youtube.com/watch?v=jRuLfuaeCgc)

</div>

## Tentang

EigenTsar adalah aplikasi web untuk mengenali wajah dari foto. Aplikasi membentuk ruang *eigenfaces* dari dataset sistem dengan *Principal Component Analysis* (PCA) melalui *Singular Value Decomposition* (SVD). Wajah kueri kemudian dicocokkan dengan wajah terdaftar yang memiliki jarak Euclidean terkecil di ruang tersebut.

Aplikasi berbasis web ini adalah pemenuhan Tugas Besar 2 IF2123 Aljabar Linier dan Geometri 2026/2027, kelompok 5: **IniMukaSiapa**.

| Nama | NIM |
| --- | --- |
| Cynthia Winda Wijaya | 13525066 |
| Khasya Nurul Amini | 13525108 |
| Ghina Emelia Yantes | 13525119 |

## Cara Kerja

1. **Prapemrosesan.** Awalnya, citra diubah ke *grayscale* lalu diubah ukurannya menjadi 64 × 80 piksel, dinormalisasi ke rentang 0–1, kemudian di-*flatten* menjadi vektor.
2. **Pelatihan.** Program kemudian menghitung data *mean face*, melakukan *mean-centering*, lalu mengambil *k* *eigenfaces* pertama melalui perhitungan SVD.
3. **Proyeksi.** Seluruh citra *training* diproyeksikan ke ruang *eigenfaces*. Model disimpan di `data/cache/model.npz`.
4. **Pengenalan.** Citra kueri diproyeksikan dengan cara yang sama, lalu dibandingkan dengan setiap proyeksi *training*. Subjek dengan jarak terkecil menjadi hasil pengenalan.
5. **Pembaruan.** Foto baru disimpan di `data/added/`, lalu model dilatih ulang di latar belakang tanpa memulai ulang server.

Jika beberapa citra memiliki jarak yang sama persis, program akan memilih citra yang lebih dulu muncul pada matriks data (fungsi `nearest` di `src/backend/app/linalg/pca.py`).

## Fitur

- **Pengenalan wajah** dari unggahan PNG/JPEG atau kamera, lengkap dengan identitas subjek, citra pembanding, jarak Euclidean, nilai *k*, dan waktu pemrosesan.
- **Galeri subjek** yang menampilkan seluruh subjek beserta fotonya.
- **Tambah data** untuk subjek lama maupun baru dengan status pembaruan model secara langsung.
- **Pesan kesalahan yang jelas**, misalnya untuk berkas bukan gambar atau berukuran lebih dari 5 MB.

Fitur bonus:

- **Docker dan deployment** di https://inimukasiapa.duckdns.org.
- **Galeri Eigenfaces** di halaman `/eigenfaces`, termasuk hasil rekonstruksi citra kueri.
- **Antarmuka responsif** dan halaman `/teori` yang menjelaskan cara kerja Eigenfaces.

## Memulai

Prasyarat: [Docker](https://docs.docker.com/get-docker/) dengan Docker Compose.

```bash
git clone https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa.git
cd algeo26-tb2-IniMukaSiapa
docker compose up --build -d
```

Buka `http://localhost:8080`. Saat pertama dijalankan, backend membangun model selama sekitar 10 detik.

Tidak ada kunci API atau berkas `.env` yang perlu disiapkan. Dataset sudah tersedia di `src/backend/data/`.

| Tujuan | Perintah |
| --- | --- |
| Melihat log | `docker compose logs -f` |
| Menghentikan | `docker compose down` |
| Memakai port lain | `PORT=3000 docker compose up --build -d` |

## Pengembangan

Kebutuhan: Python 3.12+ dan Node.js 22+.

**Backend** (terminal pertama):

```bash
cd src/backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend** (terminal kedua):

```bash
cd src/frontend
npm ci
npm run dev
```

Buka `http://localhost:5173`. Dokumentasi API tersedia di `http://localhost:8000/docs`. Gunakan `npm run dev:mock` untuk menjalankan frontend dengan data tiruan tanpa backend.

### Pengujian

Dari folder root, dengan *virtual environment* backend aktif:

```bash
pip install -r src/backend/requirements-dev.txt
pytest
```

### Deployment

Aplikasi berjalan di Azure VM (Ubuntu 24.04) dengan [Caddy](https://caddyserver.com/) untuk HTTPS dan [DuckDNS](https://www.duckdns.org/) untuk domain. Pastikan port 22, 80, dan 443 terbuka, lalu jalankan di dalam VM:

```bash
git clone -b develop https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa.git app
cd app
docker compose -f docker-compose.yml -f docker-compose.https.yml up --build -d
```

Untuk memperbarui aplikasi, jalankan `git pull` lalu perintah `docker compose` yang sama. Selalu sertakan kedua berkas compose agar Caddy ikut berjalan.

## Konfigurasi

Parameter model diatur di `src/backend/app/config.py`. Jalankan ulang backend setelah mengubahnya; cache model akan dibangun ulang otomatis.

| Parameter | Bawaan | Keterangan |
| --- | --- | --- |
| `DEFAULT_K` | `80` | Jumlah *eigenfaces* yang dipakai, dengan `1 ≤ k ≤ r` |
| `IMG_W`, `IMG_H` | `64`, `80` | Ukuran citra setelah diubah, dalam piksel |
| `RESAMPLE` | `BICUBIC` | Metode interpolasi saat mengubah ukuran citra |
| `PORT` | `8080` | Port host untuk Docker Compose (variabel lingkungan) |

Folder `src/backend/data/` dipasang ke container sehingga data tetap tersimpan walaupun container di-build ulang.

| Folder | Isi |
| --- | --- |
| `data/train/` | Dataset *training* |
| `data/validation/` | Data uji |
| `data/added/` | Foto tambahan dari pengguna |
| `data/cache/` | Cache model |

## Kontribusi

1. Buat branch dari `develop`, misalnya `feat/nama-fitur`.
2. Gunakan *semantic commit message*, misalnya `feat: add eigenfaces gallery`.
3. Buka *pull request* ke `develop` (Branch `main` hanya untuk rilis).

## Tautan

- Aplikasi: https://inimukasiapa.duckdns.org
- Repositori: https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa
- Video Demonstrasi: https://www.youtube.com/watch?v=jRuLfuaeCgc
- Dataset Training: [Georgia Tech Face Database](https://www.anefian.com/research/face_reco.htm)

## Lisensi

Proyek ini dilisensikan di bawah MIT License. Lihat [LICENSE](LICENSE).
