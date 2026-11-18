# algeo26-tb2-IniMukaSiapa

## Menjalankan dengan Docker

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

### Penyimpanan data

Folder `src/backend/data` di host dipasang ke `/app/data` di dalam container, sehingga data tetap ada walaupun container dihapus atau di-build ulang.

| Folder | Isi |
| --- | --- |
| `data/train/` | Dataset training dari asisten |
| `data/validation/` | Data uji, tidak pernah dipakai untuk training |
| `data/added/<subjek>/` | Citra yang ditambahkan pengguna lewat aplikasi (tidak di-commit) |
| `data/cache/model.npz` | Cache model, otomatis dibangun ulang jika dataset atau parameter berubah (tidak di-commit) |

Untuk mencadangkan data pengguna, cukup salin `src/backend/data/added/`.

### Smoke test

Setelah aplikasi berjalan:

```bash
python3 test/smoke_docker.py http://localhost:8080
```

Skrip ini menambahkan subjek uji `ci_smoke`. Hapus `src/backend/data/added/ci_smoke/` setelah pengujian, lalu jalankan `docker compose restart backend`.

## Deployment

Aplikasi dapat di-deploy ke VM Linux apa pun yang memiliki disk persisten, misalnya Azure VM dengan Ubuntu 24.04 (ukuran B2s atau setara, port 22 dan 80 terbuka).

```bash
# di dalam VM
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER   # keluar lalu masuk SSH lagi

git clone -b develop https://github.com/ghinayantes/algeo26-tb2-IniMukaSiapa.git app
cd app
PORT=80 docker compose up --build -d
```

Container menyala kembali secara otomatis saat VM di-restart (`restart: unless-stopped`).

Untuk memperbarui aplikasi:

```bash
git pull
PORT=80 docker compose up --build -d
```

Tautan aplikasi: _(menyusul)_
