import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Tex } from '../components/Tex'
import { Reveal } from '../components/ui'

const r = String.raw

const SECTIONS = [
  { id: 'persiapan', n: '01', t: 'Persiapan data citra' },
  { id: 'pemusatan', n: '02', t: 'Pemusatan data' },
  { id: 'eigen', n: '03', t: 'Nilai dan vektor eigen' },
  { id: 'svd', n: '04', t: 'Singular Value Decomposition' },
  { id: 'pca', n: '05', t: 'Principal Component Analysis' },
  { id: 'eigenfaces', n: '06', t: 'Eigenfaces' },
  { id: 'pencocokan', n: '07', t: 'Proyeksi dan pencocokan' },
  { id: 'pembaruan', n: '08', t: 'Pembaruan model' },
  { id: 'penolakan', n: '09', t: 'Penolakan wajah tak dikenal' },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

function Part({ id, children }: { id: SectionId; children: ReactNode }) {
  const s = SECTIONS.find((x) => x.id === id)!
  return (
    <article id={id} className="theory-part">
      <p className="step-num">{s.n}</p>
      <h2 className="theory-title">{s.t}</h2>
      {children}
    </article>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <aside className="theory-note">{children}</aside>
}

export default function Theory() {
  return (
    <>
      <section className="page-head">
        <div className="container">
          <Reveal>
            <p className="eyebrow">Dasar teori</p>
            <h1 className="headline">
              Dari piksel ke <em>identitas.</em>
            </h1>
            <p className="lede">
              Sebuah foto wajah hanyalah kumpulan angka intensitas piksel. Karena itu, mengenali wajah bisa diubah
              menjadi soal menyusun dan membandingkan vektor. Metode eigenfaces memakai Principal Component Analysis
              (PCA) untuk membentuk ruang berdimensi kecil yang menangkap variasi antarwajah. Foto masukan
              diproyeksikan ke ruang itu, lalu dibandingkan dengan foto yang sudah terdaftar.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="section section-tight">
        <div className="container theory-layout">
          <nav className="theory-toc" aria-label="Daftar isi teori">
            <p className="theory-toc-title">Daftar isi</p>
            <ol>
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`}>
                    <span>{s.n}</span> {s.t}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="theory-body">
            <Note>
              <strong>Notasi.</strong> Ada <Tex>N</Tex> citra training, masing-masing berukuran{' '}
              <Tex>{r`h \times w`}</Tex> piksel setelah praproses. Setiap citra punya <Tex>{r`d = hw`}</Tex> fitur.
              Notasi ini dipakai di semua persamaan berikut.
            </Note>

            <Part id="persiapan">
              <p>
                Tiap piksel citra RGB punya komponen merah, hijau, dan biru. Pada citra 8 bit per kanal, setiap
                komponen bernilai 0 sampai 255. Citra diubah ke <em>grayscale</em> supaya setiap piksel cukup
                diwakili satu nilai intensitas. Rumus konversi yang umum dipakai:
              </p>
              <Tex block>{r`I = 0.299R + 0.587G + 0.114B`}</Tex>
              <p>
                Setelah itu ukuran semua citra diseragamkan. Ukuran dan metode interpolasi harus sama untuk setiap
                citra. Urutan kanal yang dibaca pustaka juga perlu diperhatikan, karena RGB dan BGR berbeda.
              </p>
              <p>
                Citra grayscale adalah matriks <Tex>{r`I \in \mathbb{R}^{h \times w}`}</Tex>. Vektor{' '}
                <Tex>{r`x \in \mathbb{R}^d`}</Tex> dibentuk dengan menyambung kolom-kolom matriks secara berurutan.
                Proses ini disebut vektorisasi atau <em>flatten</em>:
              </p>
              <Tex block>{r`I = \begin{bmatrix} 10 & 40 \\ 20 & 50 \\ 30 & 60 \end{bmatrix} \;\longrightarrow\; x = \begin{bmatrix} 10 & 20 & 30 & 40 & 50 & 60 \end{bmatrix}^T`}</Tex>
              <p>Semua citra training lalu disusun menjadi matriks data</p>
              <Tex block>{r`X = \big[\, x_1 \mid x_2 \mid \cdots \mid x_N \,\big] \in \mathbb{R}^{d \times N}`}</Tex>
              <p>
                Identitas subjek disimpan sebagai label <Tex>{r`\ell_i`}</Tex> yang berpasangan dengan kolom{' '}
                <Tex>{r`x_i`}</Tex>. Citra training, validation, dan kueri wajib memakai ukuran, konversi warna, skala
                intensitas, dan urutan vektorisasi yang sama. Jika intensitas dibagi 255 agar berada di{' '}
                <Tex>{r`[0, 1]`}</Tex>, pembagian itu juga berlaku untuk semua citra. Semua pengurangan rata-rata
                memakai bilangan pecahan, karena hasilnya bisa negatif.
              </p>
            </Part>

            <Part id="pemusatan">
              <p>
                Wajah rata-rata atau <em>mean face</em> didapat dengan merata-ratakan setiap posisi piksel di seluruh
                citra training:
              </p>
              <Tex block>{r`\mu = \frac{1}{N} \sum_{i=1}^{N} x_i \in \mathbb{R}^d`}</Tex>
              <p>
                Setiap citra lalu dipusatkan melalui <em>mean-centering</em>:
              </p>
              <Tex block>{r`a_i = x_i - \mu, \qquad A = \big[\, a_1 \mid a_2 \mid \cdots \mid a_N \,\big] \in \mathbb{R}^{d \times N}`}</Tex>
              <p>
                Akibatnya, rata-rata setiap baris <Tex>A</Tex> mendekati nol. Contoh: jika{' '}
                <Tex>{r`x_1 = [10, 20]^T`}</Tex> dan <Tex>{r`x_2 = [30, 40]^T`}</Tex>, maka{' '}
                <Tex>{r`\mu = [20, 30]^T`}</Tex>, <Tex>{r`a_1 = [-10, -10]^T`}</Tex>, dan{' '}
                <Tex>{r`a_2 = [10, 10]^T`}</Tex>.
              </p>
              <p>
                Pemusatan membuat analisis berfokus pada variasi terhadap wajah rata-rata. Langkah ini tidak
                menyamakan variansi tiap piksel, dan tidak dilakukan dengan mengurangi rata-rata piksel masing-masing
                citra secara terpisah. <Tex>{r`\mu`}</Tex> hanya dihitung dari data training; citra validation dan
                kueri memakai <Tex>{r`\mu`}</Tex> yang sama.
              </p>
            </Part>

            <Part id="eigen">
              <p>
                Untuk matriks persegi <Tex>B</Tex>, vektor tak nol <Tex>v</Tex> disebut vektor eigen jika
              </p>
              <Tex block>{r`Bv = \lambda v`}</Tex>
              <p>
                Nilai <Tex>{r`\lambda`}</Tex> disebut nilai eigen. Artinya, transformasi <Tex>B</Tex> memetakan{' '}
                <Tex>v</Tex> menjadi kelipatan dirinya sendiri. Pada matriks simetris riil, vektor eigennya bisa
                dipilih ortonormal, sehingga
              </p>
              <Tex block>{r`B = Q \Lambda Q^T, \qquad Q^T Q = I`}</Tex>
              <p>
                Sifat ini dipakai untuk matriks simetris seperti <Tex>{r`A^T A`}</Tex>. Nilai dan vektor eigennya bisa
                dihitung dengan metode iteratif, salah satunya <strong>metode rotasi Jacobi</strong> (berbeda dari
                iterasi Jacobi untuk menyelesaikan SPL). Garis besarnya:
              </p>
              <ol className="theory-steps">
                <li>
                  Inisialisasi <Tex>{r`D = B`}</Tex> dan <Tex>{r`Q = I`}</Tex>.
                </li>
                <li>
                  Pilih pasangan indeks <Tex>{r`p \neq q`}</Tex> dengan elemen luar diagonal <Tex>{r`D_{pq}`}</Tex>{' '}
                  yang belum cukup kecil. Jika elemennya sudah nol, pasangan itu dilewati.
                </li>
                <li>
                  Hitung sudut dan koefisien rotasi:
                  <Tex block>{r`\theta = \tfrac{1}{2} \operatorname{atan2}(2D_{pq},\, D_{qq} - D_{pp}), \qquad c = \cos\theta, \qquad s = \sin\theta`}</Tex>
                </li>
                <li>
                  Bentuk <Tex>J</Tex> yang sama dengan identitas, kecuali blok baris dan kolom <Tex>{r`p, q`}</Tex>:
                  <Tex block>{r`J_{\{p,q\},\{p,q\}} = \begin{bmatrix} c & s \\ -s & c \end{bmatrix}`}</Tex>
                </li>
                <li>
                  Perbarui <Tex>{r`D \leftarrow J^T D J`}</Tex> dan <Tex>{r`Q \leftarrow QJ`}</Tex>, lalu ulangi hingga
                  elemen luar diagonal cukup kecil atau batas iterasi tercapai.
                </li>
              </ol>
              <p>Salah satu kriteria penghentiannya:</p>
              <Tex block>{r`\sqrt{\sum_{p \neq q} D_{pq}^2} \;\le\; \varepsilon_{\text{abs}} + \varepsilon_{\text{rel}} \, \|B\|_F, \qquad \|B\|_F = \sqrt{\textstyle\sum_{i,j} B_{ij}^2}`}</Tex>
              <p>
                Diagonal akhir <Tex>D</Tex> memberi pendekatan nilai eigen, sedangkan kolom <Tex>Q</Tex> memberi
                vektor eigen yang bersesuaian. Agar efisien, pembaruan cukup dilakukan pada baris dan kolom yang
                terlibat, tanpa membentuk dan mengalikan matriks <Tex>J</Tex> penuh setiap kali. Program harus
                memeriksa konvergensi, bukan sekadar berhenti setelah sejumlah iterasi.
              </p>
            </Part>

            <Part id="svd">
              <p>
                <em>Singular Value Decomposition</em> memfaktorkan matriks <Tex>A</Tex> menjadi
              </p>
              <Tex block>{r`A = U \Sigma V^T`}</Tex>
              <p>
                Dalam bentuk penuh, <Tex>U</Tex> berukuran <Tex>{r`d \times d`}</Tex>, <Tex>{r`\Sigma`}</Tex>{' '}
                berukuran <Tex>{r`d \times N`}</Tex>, dan <Tex>V</Tex> berukuran <Tex>{r`N \times N`}</Tex>. Kolom{' '}
                <Tex>U</Tex> dan <Tex>V</Tex> ortonormal. Diagonal <Tex>{r`\Sigma`}</Tex> berisi nilai singular tak
                negatif, terurut dari terbesar ke terkecil. Jika <Tex>{r`r = \operatorname{rank}(A)`}</Tex>, bentuk
                ringkasnya:
              </p>
              <Tex block>{r`A = U_r \Sigma_r V_r^T, \qquad U_r \in \mathbb{R}^{d \times r},\; \Sigma_r \in \mathbb{R}^{r \times r},\; V_r \in \mathbb{R}^{N \times r}`}</Tex>
              <p>Hubungan SVD dengan dekomposisi eigen:</p>
              <Tex block>{r`A^T A v_i = \sigma_i^2 v_i, \qquad A A^T u_i = \sigma_i^2 u_i`}</Tex>
              <p>
                Pada citra, umumnya <Tex>d</Tex> jauh lebih besar dari <Tex>N</Tex>, sehingga membentuk{' '}
                <Tex>{r`AA^T`}</Tex> berukuran <Tex>{r`d \times d`}</Tex> butuh memori besar. Sebagai gantinya,
                dibentuk matriks Gram
              </p>
              <Tex block>{r`G = A^T A \in \mathbb{R}^{N \times N}`}</Tex>
              <p>
                Setelah pasangan <Tex>{r`(\gamma_i, v_i)`}</Tex> dari <Tex>{r`Gv_i = \gamma_i v_i`}</Tex> didapat,
                hitung
              </p>
              <Tex block>{r`\sigma_i = \sqrt{\gamma_i}, \qquad u_i = \frac{A v_i}{\sigma_i}, \qquad \gamma_i > 0`}</Tex>
              <Note>
                Untuk citra <Tex>{r`64 \times 80`}</Tex> dan 550 citra training, <Tex>{r`AA^T`}</Tex> berukuran{' '}
                <Tex>{r`5120 \times 5120`}</Tex>, sedangkan <Tex>G</Tex> hanya <Tex>{r`550 \times 550`}</Tex>.
              </Note>
              <p>
                Nilai eigen <Tex>{r`\gamma_i`}</Tex> diurutkan menurun, dan urutan yang sama diterapkan pada{' '}
                <Tex>{r`v_i`}</Tex>, <Tex>{r`\sigma_i`}</Tex>, dan <Tex>{r`u_i`}</Tex>. Nilai singular nol atau terlalu
                kecil tidak dipakai sebagai pembagi. Nilai eigen negatif yang sangat kecil akibat pembulatan dianggap
                nol sesuai toleransi, tetapi nilai negatif yang besar menandakan ada masalah perhitungan.
              </p>
              <p>
                Pendekatan Gram menghemat ukuran soal eigen, tetapi bisa mengurangi ketelitian nilai singular yang
                sangat kecil. Ketelitian diperiksa dengan memastikan <Tex>{r`U_r^T U_r \approx I`}</Tex> dan{' '}
                <Tex>{r`A \approx U_r \Sigma_r V_r^T`}</Tex>.
              </p>
            </Part>

            <Part id="pca">
              <p>
                PCA mencari arah-arah ortogonal yang menangkap variansi terbesar dari data yang sudah dipusatkan. Arah
                pertama menangkap variansi terbesar, arah kedua menangkap variansi terbesar berikutnya dengan syarat
                tegak lurus terhadap arah pertama, dan seterusnya. Matriks kovariansinya:
              </p>
              <Tex block>{r`C = \frac{1}{N} A A^T = U_r \frac{\Sigma_r^2}{N} U_r^T`}</Tex>
              <p>
                Jadi kolom <Tex>{r`U_r`}</Tex> adalah arah komponen utama, dan variansi pada arah ke-<Tex>i</Tex>{' '}
                adalah <Tex>{r`\lambda_i = \sigma_i^2 / N`}</Tex>. Beberapa referensi memakai pembagi{' '}
                <Tex>{r`N-1`}</Tex>; ini hanya mengubah skala nilai eigen, bukan arah atau urutan komponen. Untuk
                mengambil <Tex>k</Tex> komponen teratas:
              </p>
              <Tex block>{r`U_k = \big[\, u_1 \mid u_2 \mid \cdots \mid u_k \,\big] \in \mathbb{R}^{d \times k}, \qquad U_k^T U_k = I_k`}</Tex>
              <p>
                Karena <Tex>{r`\sum_i a_i = 0`}</Tex>, kolom-kolom <Tex>A</Tex> bergantung linear, sehingga
              </p>
              <Tex block>{r`1 \le k \le r \le \min(d,\, N-1)`}</Tex>
              <p>
                dengan <Tex>r</Tex> diperkirakan dari toleransi numerik. Jika semua citra identik sehingga{' '}
                <Tex>{r`A = 0`}</Tex>, tidak ada komponen dengan variansi positif dan program perlu memberi pesan yang
                sesuai. Proporsi variansi yang dipertahankan:
              </p>
              <Tex block>{r`\eta(k) = \frac{\sum_{i=1}^{k} \sigma_i^2}{\sum_{i=1}^{r} \sigma_i^2}`}</Tex>
              <Note>
                Contoh: nilai singular 4, 2, 1 memberi <Tex>{r`\eta(2) = 20/21 \approx 95{,}24\%`}</Tex>. Angka ini
                adalah variansi yang dipertahankan, <strong>bukan</strong> akurasi pengenalan. Nilai <Tex>k</Tex> tetap
                perlu dievaluasi dengan data validation, karena menambah komponen tidak selalu meningkatkan ketepatan.
              </Note>
            </Part>

            <Part id="eigenfaces">
              <p>
                Setiap kolom <Tex>{r`u_i`}</Tex> punya <Tex>d</Tex> elemen, jadi bisa dikembalikan menjadi citra{' '}
                <Tex>{r`h \times w`}</Tex> dengan membalik urutan vektorisasi. Citra ini disebut{' '}
                <em>eigenface</em>: pola perubahan terhadap mean face, bukan foto orang tertentu. Sebuah citra dapat
                didekati sebagai kombinasi linear
              </p>
              <Tex block>{r`x_i \approx \mu + \sum_{j=1}^{k} c_{ij}\, u_j, \qquad c_i = U_k^T (x_i - \mu)`}</Tex>
              <p>
                Elemen <Tex>{r`u_i`}</Tex> bisa negatif. Untuk ditampilkan sebagai gambar, salah satu normalisasinya:
              </p>
              <Tex block>{r`\tilde{u}_i[p] = 255 \cdot \frac{u_i[p] - \min(u_i)}{\max(u_i) - \min(u_i)}`}</Tex>
              <p>
                dengan <Tex>p</Tex> indeks piksel. Jika penyebutnya nol, citra ditampilkan dengan intensitas konstan.
                Normalisasi ini hanya untuk salinan tampilan; perhitungan tetap memakai nilai asli yang ortonormal.
              </p>
              <p>
                Vektor eigen bisa bertanda berlawanan di dua implementasi berbeda. Pembalikan tanda yang konsisten
                pada basis dan semua proyeksi tidak mengubah jarak Euclidean. Karena itu, tampilan eigenface tidak
                harus identik piksel demi piksel untuk menunjukkan perhitungan yang benar.{' '}
                <Link to="/eigenfaces" className="link-arrow">
                  Lihat eigenface model ini
                </Link>
              </p>
            </Part>

            <Part id="pencocokan">
              <p>Setelah basis didapat, seluruh citra training diproyeksikan menjadi</p>
              <Tex block>{r`Z = U_k^T A \in \mathbb{R}^{k \times N}`}</Tex>
              <p>
                Kolom <Tex>{r`c_i`}</Tex> pada <Tex>Z</Tex> adalah koordinat citra ke-<Tex>i</Tex> di ruang eigenfaces.
                Untuk citra kueri <Tex>{r`x_q`}</Tex>, dengan rata-rata dan basis dari model yang sama:
              </p>
              <Tex block>{r`a_q = x_q - \mu, \qquad c_q = U_k^T a_q \in \mathbb{R}^k`}</Tex>
              <p>Jarak ke citra training ke-<Tex>i</Tex>:</p>
              <Tex block>{r`d_i = \|c_q - c_i\|_2 = \sqrt{\sum_{j=1}^{k} (c_{qj} - c_{ij})^2}`}</Tex>
              <p>Citra terdekat menentukan identitas prediksi:</p>
              <Tex block>{r`i^* = \underset{1 \le i \le N}{\arg\min}\; d_i, \qquad \hat{\ell} = \ell_{i^*}`}</Tex>
              <Note>
                Contoh: <Tex>{r`c_q = [2, 1]^T`}</Tex>, <Tex>{r`c_1 = [1, 1]^T`}</Tex>, <Tex>{r`c_2 = [5, 5]^T`}</Tex>{' '}
                memberi <Tex>{r`d_1 = 1`}</Tex> dan <Tex>{r`d_2 = 5`}</Tex>, jadi label citra pertama dipilih. Jika
                jaraknya sama, dipakai aturan deterministik. Jarak ini bukan probabilitas atau persentase keyakinan.
              </Note>
              <p>Akurasi pada data validation dihitung sebagai</p>
              <Tex block>{r`\text{akurasi} = \frac{\text{jumlah kueri validation dengan identitas benar}}{\text{jumlah seluruh kueri validation}} \times 100\%`}</Tex>
              <p>
                Citra validation tidak dimasukkan ke model training. Saat membandingkan beberapa nilai <Tex>k</Tex>,
                gunakan data dan cara pengukuran waktu yang sama. Waktu membangun model dipisahkan dari waktu
                mengenali satu kueri.
              </p>
            </Part>

            <Part id="pembaruan">
              <p>
                Menambah citra mengubah data pembentuk model. Jika ada <Tex>m</Tex> citra baru{' '}
                <Tex>{r`z_1, \dots, z_m`}</Tex>, rata-rata barunya:
              </p>
              <Tex block>{r`\mu_{\text{baru}} = \frac{N\mu + \sum_{j=1}^{m} z_j}{N + m}`}</Tex>
              <p>
                Selanjutnya matriks terpusat dibentuk ulang dari seluruh citra training, SVD dihitung lagi, basis
                dipilih, dan semua citra diproyeksikan ulang. <Tex>A</Tex>, <Tex>{r`U_k`}</Tex>, dan <Tex>Z</Tex> ikut
                berubah.
              </p>
              <p>
                Proyeksi lama tidak boleh digabung langsung dengan proyeksi model baru, karena rata-rata dan basisnya
                bisa berbeda. Rata-rata, basis, nilai singular, proyeksi, label, parameter praproses, dan{' '}
                <Tex>k</Tex> disimpan sebagai satu versi model yang konsisten. Model baru baru dipakai setelah seluruh
                perhitungannya selesai.
              </p>
              <p>
                Perhitungan ulang hanya terjadi saat citra ditambahkan lewat halaman{' '}
                <Link to="/tambah">Tambah Data</Link>. Mengunggah foto untuk dikenali tidak otomatis menambah data
                training.
              </p>
            </Part>

            <Part id="penolakan">
              <p>
                Tanpa mekanisme penolakan, pencarian tetangga terdekat selalu memilih salah satu identitas terdaftar.
                Bonus ini menambahkan ambang <Tex>{r`\tau`}</Tex> pada jarak terdekat{' '}
                <Tex>{r`d_{\min} = \min_i d_i`}</Tex>:
              </p>
              <Tex block>{r`\text{hasil}(x_q) = \begin{cases} \ell_{i^*}, & d_{\min} \le \tau \\ \text{wajah tidak dikenali}, & d_{\min} > \tau \end{cases}`}</Tex>
              <p>
                Ambang yang terlalu kecil bisa menolak subjek yang sebenarnya terdaftar. Ambang yang terlalu besar bisa
                menerima wajah orang yang belum terdaftar. Nilai <Tex>{r`\tau`}</Tex> dipilih dengan
                mempertimbangkan citra validation untuk identitas terdaftar dan citra identitas lain yang disiapkan
                sendiri (tidak dimasukkan ke data training).
              </p>
              <p>
                Evaluasi melaporkan dua hal: proporsi kueri dikenal yang diidentifikasi benar, dan proporsi kueri tak
                dikenal yang berhasil ditolak. Misalnya, jika 18 dari 20 wajah tak dikenal ditolak, tingkat
                penolakannya 90%. Keduanya perlu diuji agar ambang tidak tampak bagus hanya karena program menolak
                semua masukan.
              </p>
              <p>
                Nilai ambang bergantung pada skala intensitas, ukuran citra, jumlah komponen, dan model yang dipakai,
                jadi perlu dievaluasi ulang jika konfigurasi berubah. Mekanisme ini menolak identitas berdasarkan
                jarak; ia tidak menjamin bahwa masukan benar-benar foto wajah.
              </p>
            </Part>
          </div>
        </div>
      </section>
    </>
  )
}
