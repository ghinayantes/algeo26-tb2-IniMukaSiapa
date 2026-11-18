# EigenTsar: Ini Muka Siapa?

> Pengenalan wajah berbasis Eigenfaces dengan PCA dan SVD yang diimplementasikan sendiri.

Tugas Besar 2 IF2123 Aljabar Linier dan Geometri 2026/2027, kelompok **IniMukaSiapa**.

EigenTsar adalah aplikasi web untuk mengenali wajah dari foto yang Anda unggah. Aplikasi membentuk ruang *eigenfaces* dari Georgia Tech Face Database menggunakan *Principal Component Analysis* (PCA) melalui *Singular Value Decomposition* (SVD), lalu mencari wajah terdaftar yang paling mirip berdasarkan jarak Euclidean di ruang tersebut. Anda juga dapat menambahkan foto untuk subjek lama maupun subjek baru, dan model akan diperbarui otomatis tanpa memulai ulang server.

Seluruh perhitungan nilai dan vektor eigen (metode Jacobi), SVD, dan PCA ditulis sendiri di `src/backend/app/linalg/`. NumPy hanya dipakai untuk operasi dasar matriks.

- Aplikasi: https://inimukasiapa.duckdns.org
- Video demonstrasi: _(menyusul)_

| Nama | NIM |
| --- | --- |
| Cynthia Winda Wijaya | 13525066 |
| Khasya Nurul Amini | 13525108 |
| Ghina Emelia Yantes | 13525119 |

## Alur program

1. **Prapemrosesan.** Setiap citra diubah menjadi *grayscale* (`I = 0.299R + 0.587G + 0.114B`), diubah ukurannya menjadi 64 × 80 piksel dengan interpolasi bikubik, diskalakan ke rentang 0 sampai 1, lalu di-*flatten* menjadi vektor kolom.
2. **Pembentukan model.** Vektor citra *training* disusun menjadi matriks data, lalu program menghitung *mean face* dan melakukan *mean-centering*. Matriks hasilnya didekomposisi dengan SVD melalui matriks Gram dan metode Jacobi, sehingga diperoleh *k* *eigenfaces* pertama.
3. **Proyeksi.** Seluruh citra *training* diproyeksikan ke ruang *eigenfaces* berdimensi *k*. Hasil model disimpan di `data/cache/model.npz` dan dibangun ulang otomatis jika dataset atau parameter berubah.
4. **Pengenalan.** Citra kueri diproses dengan cara yang sama, diproyeksikan menggunakan *mean face* dan basis *eigenfaces* dari data *training*, lalu dibandingkan dengan setiap proyeksi *training* menggunakan jarak Euclidean. Subjek dengan jarak terkecil menjadi hasil pengenalan.
5. **Pembaruan dataset.** Foto yang ditambahkan lewat halaman Tambah Data disimpan di `data/added/`, lalu model dilatih ulang di latar belakang. Pengenalan berikutnya langsung memakai model terbaru.

**Aturan jarak yang sama.** Jika beberapa citra *training* memiliki jarak yang persis sama, program memilih citra dengan indeks terkecil pada matriks data, yaitu citra yang lebih dulu muncul menurut urutan subjek dan nama berkas. Aturan ini diterapkan di fungsi `nearest` (`src/backend/app/linalg/pca.py`).

## Memulai

Cara termudah menjalankan aplikasi adalah dengan Docker.

Prasyarat: [Docker](https://docs.docker.com/get-docker/) dengan Docker Compose. Di macOS dan Windows, pastikan Docker Desktop sudah berjalan.

Dari folder root repositori:

```bash
docker compose up --build -d
```

Buka aplikasi di `http://localhost:8080`. Saat pertama dijalankan, backend membangun model PCA dari dataset (sekitar 10 detik). Selama proses ini, status model masih `training`.

| Tujuan | Perintah |
| --- | --- |
| Menjalankan tanpa build ulang | `docker compose up -d` |
| Melihat log | `docker compose logs -f` |
| Menghentikan | `docker compose down` |
| Memakai port lain | `PORT=3000 docker compose up --build -d` |

Aplikasi terdiri atas dua layanan:

- `frontend`: nginx yang menyajikan hasil build React dan meneruskan `/api/` ke backend.
- `backend`: FastAPI. Layanan ini hanya bisa diakses lewat frontend.

### Konfigurasi awal

Tidak ada kunci API atau berkas `.env` yang perlu disiapkan. Dataset *train* dan *validation* sudah tersedia di `src/backend/data/`.

## Pengembangan

### Kebutuhan perangkat lunak

| Perangkat lunak | Versi |
| --- | --- |
| Python | 3.12 atau lebih baru |
| Node.js | 22 atau lebih baru (beserta npm) |
| Docker dan Docker Compose | Opsional, untuk menjalankan dengan container |

Dependensi backend tercantum di `src/backend/requirements.txt` (antara lain FastAPI, Uvicorn, NumPy, dan Pillow). Dependensi frontend tercantum di `src/frontend/package.json` (antara lain React 19, React Router, Vite, dan TypeScript).

### Menjalankan tanpa Docker

```bash
git clone https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa.git
cd algeo26-tb2-IniMukaSiapa
```

**Backend**, di terminal pertama:

```bash
cd src/backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Dokumentasi API tersedia di `http://localhost:8000/docs`.

**Frontend**, di terminal kedua:

```bash
cd src/frontend
npm ci
npm run dev
```

Buka `http://localhost:5173`. Vite meneruskan permintaan `/api` ke backend di port 8000. Untuk mengerjakan tampilan tanpa backend, jalankan `npm run dev:mock`, yang memakai data tiruan.

### Pengujian

Dari folder root repositori, dengan *virtual environment* backend aktif:

```bash
pip install -r src/backend/requirements-dev.txt
pytest
```

Untuk menguji aplikasi yang sudah berjalan di Docker:

```bash
python3 test/smoke_docker.py http://localhost:8080
```

Skrip ini menambahkan subjek uji `ci_smoke`. Hapus `src/backend/data/added/ci_smoke/` setelah pengujian, lalu jalankan `docker compose restart backend`.

### Build

```bash
cd src/frontend
npm run build
```

Hasil build tersimpan di `src/frontend/dist/`. Saat memakai Docker, langkah ini dijalankan otomatis di dalam image frontend.

### Deployment

Aplikasi di-deploy ke Azure VM dengan Ubuntu 24.04. HTTPS diurus oleh [Caddy](https://caddyserver.com/), yang mengambil dan memperpanjang sertifikat Let's Encrypt secara otomatis. Domainnya memakai subdomain gratis dari [DuckDNS](https://www.duckdns.org/).

Prasyarat:

- VM Linux dengan disk persisten.
- Port 22, 80, dan 443 terbuka (di Azure lewat *Network settings → Inbound port rules*).
- Domain yang sudah diarahkan ke IP publik VM.

```bash
# di dalam VM
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # keluar lalu masuk SSH lagi

git clone -b develop https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa.git app
cd app
docker compose -f docker-compose.yml -f docker-compose.https.yml up --build -d
```

Domain diatur di `docker-compose.https.yml`. File ini menambahkan layanan `caddy` di port 80 dan 443, serta menutup port 8080 milik frontend. Container menyala kembali secara otomatis saat VM di-restart (`restart: unless-stopped`).

Untuk memperbarui aplikasi:

```bash
git pull
docker compose -f docker-compose.yml -f docker-compose.https.yml up --build -d
```

Selalu sertakan kedua file compose. Jika hanya menjalankan `docker compose up`, Caddy tidak ikut berjalan.

## Fitur

Fitur wajib:

- **Pengenalan wajah.** Unggah foto PNG atau JPEG, atau ambil langsung dari kamera. Foto dapat dipotong lebih dulu, lalu ditampilkan kembali sebelum dikenali. Hasilnya menampilkan foto kueri, identitas subjek, citra pembanding, jarak Euclidean, nilai *k*, dan waktu pengenalan.
- **Galeri subjek.** Daftar seluruh subjek beserta foto-fotonya.
- **Tambah data.** Tambahkan foto ke subjek yang sudah ada atau buat subjek baru, dengan status pembaruan model yang ditampilkan langsung. Foto tambahan juga dapat dihapus kembali.
- **Pesan kesalahan yang jelas,** misalnya untuk berkas yang bukan gambar, berkas lebih dari 5 MB, atau model yang belum siap.

Fitur bonus yang dikerjakan:

- **Kontainerisasi dengan Docker dan deployment.** Seluruh layanan berjalan dengan `docker compose up --build`, dan aplikasi dapat diakses di https://inimukasiapa.duckdns.org.
- **Galeri Eigenfaces.** Halaman `/eigenfaces` menampilkan *mean face* dan *eigenfaces* hasil PCA. Halaman pengenalan juga menampilkan citra kueri setelah prapemrosesan dan hasil rekonstruksinya dari *k* komponen.
- **Beautiful UI/UX.** Tampilan responsif dengan status pemrosesan dan pesan kesalahan yang konsisten, ditambah halaman `/teori` yang menjelaskan cara kerja Eigenfaces.

## Konfigurasi

Parameter model diatur di `src/backend/app/config.py`. Setelah nilainya diubah, jalankan ulang backend. Cache model akan dibangun ulang otomatis.

#### `DEFAULT_K`
Tipe: `int`
Nilai bawaan: `80`

Jumlah komponen utama (*eigenfaces*) yang dipakai. Nilainya harus bilangan bulat dengan `1 ≤ k ≤ r`, dengan `r` adalah banyaknya komponen yang tersedia. Nilai di luar rentang ini ditolak dengan pesan kesalahan. Nilai *k* yang sedang dipakai ditampilkan pada hasil pengenalan.

#### `IMG_W`, `IMG_H`
Tipe: `int`
Nilai bawaan: `64`, `80`

Lebar dan tinggi citra setelah diubah ukurannya, dalam piksel.

#### `RESAMPLE`
Tipe: `PIL.Image.Resampling`
Nilai bawaan: `BICUBIC`

Metode interpolasi saat mengubah ukuran citra.

#### `PORT` (variabel lingkungan Docker Compose)
Tipe: `int`
Nilai bawaan: `8080`

Port di host untuk mengakses aplikasi. Contoh: `PORT=3000 docker compose up --build -d`.

### Penyimpanan data

Folder `src/backend/data` di host dipasang ke `/app/data` di dalam container, sehingga data tetap ada walaupun container dihapus atau di-build ulang.

| Folder | Isi |
| --- | --- |
| `data/train/` | Dataset training dari asisten |
| `data/validation/` | Data uji, tidak pernah dipakai untuk training |
| `data/added/<subjek>/` | Citra yang ditambahkan pengguna lewat aplikasi (tidak di-commit) |
| `data/cache/model.npz` | Cache model, otomatis dibangun ulang jika dataset atau parameter berubah (tidak di-commit) |

Untuk mencadangkan data pengguna, cukup salin `src/backend/data/added/`.

## Kontribusi

Repositori ini dikerjakan oleh anggota kelompok sebagai tugas besar. Alur kerjanya:

1. Buat branch dari `develop`, misalnya `feat/nama-fitur`.
2. Gunakan *semantic commit message*, misalnya `feat: add eigenfaces gallery` atau `fix: handle empty upload`.
3. Buka *pull request* ke `develop`. Branch `main` hanya untuk rilis.

## Tautan

- Aplikasi: https://inimukasiapa.duckdns.org
- Repositori: https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa
- Laporan: `docs/IniMukaSiapa.pdf`
- Video demonstrasi: _(menyusul)_
- Dataset: [Georgia Tech Face Database](https://www.anefian.com/research/face_reco.htm)

## Lisensi

Kode dalam proyek ini dilisensikan di bawah MIT License. Lihat [LICENSE](LICENSE).
