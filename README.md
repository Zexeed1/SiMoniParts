# SiMoniParts V2.1.6 - Aplikasi Monitor HLO

   

> **Aplikasi monitoring Part Hotline Order (HLO) berbasis web & mobile yang ringan, aman, dan siap pakai untuk multi-cabang.**\
> **Powered by Andra Surya Kurniawan**

---

## Salam Perkenalan

Halo dan selamat datang di repository **SiMoniParts V2.1.6 - Aplikasi Monitor HLO**!

Terima kasih sudah mampir. Aplikasi ini dirancang dan dikembangkan sebagai solusi praktis untuk membantu tim bengkel—khususnya **Kepala Bengkel**, **Service Advisor (SA)**, **Partman**, dan **Admin**—dalam memantau pesanan *Part Hotline Order (HLO)*, stok part, jadwal janji pasang, Claim C2, hingga laporan PDF resmi cabang dalam satu antarmuka yang rapi, cepat, dan nyaman dipakai di komputer maupun HP.

Dengan arsitektur *serverless* berbasis **Google Sheets + Google Apps Script**, cabang mana pun bisa langsung memakai aplikasi ini secara gratis tanpa sewa server atau VPS tambahan.

---

## Latar Belakang

Dalam operasional bengkel sehari-hari, proses monitoring *Part Hotline Order* sering menghadapi beberapa kendala yang berulang:

1. **Data pesanan tersebar dan sulit dilacak** — daftar PRQ, nomor telepon konsumen, nilai panjar, dan status part sering dicatat di banyak file atau chat terpisah.
2. **Part berstatus `None` luput dari *follow up*** — tanpa indikator umur order (*aging*), pesanan yang sudah lama menggantung berisiko terlambat di-*follow up* ke Main Dealer maupun konsumen.
3. **Jadwal janji pasang & Claim C2 mudah terlewat** — tanpa pengingat terpusat, koordinasi antara gudang part, SA, dan mekanik menjadi kurang sinkron.
4. **Pembuatan laporan & cetak PDF masih manual** — memakan waktu untuk menyusun kop cabang, logo, alamat, hingga rekap bulanan secara berulang.
5. **Kebutuhan replikasi multi-cabang** — saat aplikasi dipakai di cabang lain, pengaturan nama cabang, alamat, nomor WhatsApp resmi, dan logo seharusnya bisa langsung diubah dari dalam aplikasi dan tersimpan di database tanpa mengedit kode sumber.

**SiMoniParts** lahir untuk menjawab seluruh masalah tersebut dalam satu aplikasi terpadu yang ringan, aman, *mobile-friendly*, dan mudah diadopsi oleh cabang mana pun.

---

## Fitur Utama

### Monitoring & Operasional HLO

* **Dashboard Interaktif** — ringkasan jumlah PRQ aktif/selesai, distribusi status part (`None`, `Pending`, `Ready`, `Complete`), panjar aktif, serta kartu **SLA & Tren Aging**.
* **Hotline Berjalan (CRUD & View)** — pencarian cepat, filter status (`ALL`, `None`, `Pending`, `Ready`, `Aging None`, `No WA`, `Has Appt`, `Has Claim`), *sorting* kolom, mode tampilan per order / per item, dan pencatatan *follow up* WhatsApp.
* **Paste PRQ (Input Cepat)** — tempel teks mentah data PRQ agar otomatis terurai menjadi pesanan dan daftar part tanpa mengetik satu per satu.
* **Konsumen Selesai (HLO Complete)** — arsip khusus pesanan yang seluruh part-nya sudah *Complete* agar tabel aktif tetap bersih.
* **Data Claim C2** — pemisahan dan pelacakan khusus PRQ yang memiliki nomor Claim C2.
* **Stok Part** — pengelolaan data stok (`Awal`, `Masuk`, `Keluar`, `Akhir`, `Keterangan`) yang otomatis dicocokkan dengan kode part pada hotline aktif.
* **Jadwal Janji Pasang** — pencatatan tanggal pasang dan PIT untuk koordinasi kedatangan konsumen.

### Branding Multi-Cabang & PDF Resmi

* **Pengaturan Cabang CSC (Multi-Cabang)** — khusus Kepala Bengkel untuk mengubah **Kode Cabang, Nama Cabang, Alamat Cabang, Nomor WA Resmi, dan Logo** (otomatis dikompresi `<= 30 KB` dan tersimpan di database).
* **Tampil Otomatis di Aplikasi & PDF** — logo, nama, alamat, dan nomor WA cabang langsung tampil di halaman Login, Sidebar, Footer, serta **seluruh 6 output cetak PDF** (*Detail Part, Rekap Follow Up, Jadwal Janji Pasang, Claim C2, Laporan Bulanan*, dan *Footer PDF*).

### Keamanan & Manajemen Akun

* **Server-Side Login (`apiLogin`)** — verifikasi password dilakukan di sisi server (`Code.gs`); hash password tidak pernah dikirim ke browser saat *bootstrap*.
* **Password Hash SHA-256 (Salted)** — format `sha256:<hex>` pada frontend dan backend.
* **OTP Email Sisi Server** — *Lupa Password* dan *Ganti Password* mengirim OTP 6 digit ke email yang terdaftar pada akun terkait, disimpan sementara dengan masa berlaku 10 menit melalui `PropertiesService.getScriptProperties()`.
* **Manajemen Akun Lengkap (10 kolom)** — mendukung status akun **Aktif / Nonaktif**, opsi **Wajib Ganti Password** saat login pertama, pencatatan waktu perubahan password, serta **Audit Log**.

### Otomasi Database & Kenyamanan Pengguna

* **Sinkronisasi Row-Level (`upsert_order`)** — memperbarui baris PRQ tertentu secara langsung tanpa menghapus ulang seluruh isi sheet.
* **Backup Otomatis ke Google Drive** — jalankan backup manual kapan saja dari menu aplikasi melalui `backupDatabaseToDrive()`.
* **Pengingat Email H-1 & Aging Otomatis** — kirim ringkasan jadwal janji pasang besok dan part `None` melalui `sendDailyReminderEmail()` + `setupDailyReminderTrigger()`.
* **Asisten SiMoni (Chatbot Avatar)** — asisten *rule-based* beravatar CS perempuan ramah yang bisa menjawab data PRQ/stok/ringkasan, memahami panduan fitur aplikasi, dan **langsung melompat serta menyorot baris data di tabel**.
* **Tampilan Mobile-First** — dilengkapi **Mobile Bottom Navigation Bar**, ukuran input ramah HP (`16px` agar tidak auto-zoom), dan tata letak responsif.
* **Mode Gelap Lembut (13 Tab)** — seluruh tab, badge kuning/amber, riwayat versi, dan efek sorot chatbot sudah disesuaikan agar nyaman di mata.

---

## Struktur File Repository

| File | Keterangan |
| :--- | :--- |
| `monitor_hotline.html` | Kode aplikasi frontend lengkap (single-file HTML + CSS + JS). Saat dipasang ke Apps Script, salin isinya ke file **`index.html`**. |
| `Code.gs` | Kode backend Google Apps Script (Web App `HtmlService`, API JSON/JSONP `?api=1`, RPC `google.script.run`, autentikasi, OTP, backup Drive, dan email pengingat). |
| `README.md` | Dokumentasi lengkap, panduan instalasi, tutorial penggunaan, dan referensi fitur repository. |

---

## Struktur Database Google Sheets

Saat `setupDatabase()` dijalankan, `Code.gs` otomatis membuat dan menyiapkan **11 sheet** berikut:

 1. `Monitor Hotline` — data utama PRQ dan rincian part pesanan (22 kolom).
 2. `Laporan Hotline` — data rekap laporan hotline.
 3. `Jadwal Janji Pasang` — jadwal kedatangan & PIT pemasangan konsumen.
 4. `Claim C2` — data khusus pesanan berstatus Claim C2.
 5. `Dashboard Ringkasan` — ringkasan angka monitoring.
 6. `Stock Part` — stok part gudang (`Awal`, `Masuk`, `Keluar`, `Akhir`, `Keterangan`).
 7. `Riwayat Hapus` — arsip sementara data yang dihapus (*soft delete / trash*).
 8. `Audit Log` — catatan aktivitas perubahan data, akun, dan pengaturan cabang (6 kolom).
 9. `Profil User` — profil dan preferensi pengguna (8 kolom).
10. `Akun User` — data akun login, role, hash SHA-256, email OTP, status Aktif/Nonaktif, dan flag wajib ganti password (10 kolom).
11. `Pengaturan Cabang` — kode cabang, nama cabang, alamat, no WA resmi, email OTP default, dan logo Base64 (7 kolom).

---

## Tutorial Instalasi & Deployment

Ikuti langkah berikut untuk memasang **SiMoniParts V2.1.6** di Google Sheets milik cabang Anda:

### 1. Buat Spreadsheet Baru

1. Buka [Google Sheets](https://www.google.com/search?q=https%3A%2F%2Fsheets.google.com) dan buat spreadsheet kosong baru.
2. Beri nama sesuai cabang, misalnya: `Database SiMoniParts - [Nama Cabang]`.

### 2. Pasang Kode Backend (`Code.gs`)

1. Dari menu Google Sheets, klik **Extensions → Apps Script**.
2. Hapus kode default di `Code.gs`, lalu salin seluruh isi file `Code.gs` dari repository ini dan simpan (`Ctrl + S`).

### 3. Pasang Kode Frontend (`index.html`)

1. Di editor Apps Script, klik ikon **`+`** di samping *Files* → pilih **HTML**.
2. Beri nama file **`index`** (nanti otomatis menjadi `index.html`).
3. Hapus kode HTML bawaan, lalu salin seluruh isi file `monitor_hotline.html` dari repository ini dan simpan (`Ctrl + S`).

### 4. Inisialisasi Database

1. Pada dropdown fungsi di toolbar Apps Script, pilih **`setupDatabase`**.
2. Klik **Run** (ikon segitiga).
3. Saat diminta izin (*Review permissions*), pilih akun Google Anda → klik **Advanced** → **Go to \[Nama Project\] (unsafe)** → **Allow**.
4. Kembali ke Google Sheets Anda—11 sheet akan otomatis terbentuk lengkap dengan header dan warna rapi.

### 5. Deploy sebagai Web App

1. Di editor Apps Script, klik tombol **Deploy → New deployment**.
2. Klik ikon gir di samping *Select type* → pilih **Web app**.
3. Isi konfigurasi:
   * **Description**: `SiMoniParts V2.1.6`
   * **Execute as**: `Me` (akun pemilik spreadsheet)
   * **Who has access**: `Anyone` *(agar staf dengan email berbeda maupun akses dari HP bisa login menggunakan akun yang terdaftar di sheet `Akun User`)*
4. Klik **Deploy**, lalu salin URL Web App yang berakhiran **`/exec`**.

### 6. Login Awal & Amankan Akun

1. Buka URL `/exec` di browser desktop atau HP.
2. Login menggunakan akun default bawaan:
   * **User ID**: `kabeng`
   * **Password**: `12345`
3. **Wajib segera lakukan:**
   * Ganti **Email OTP** dan **Password** akun `kabeng` melalui menu **Setting Profile**.
   * Sesuaikan **Kode Cabang, Nama Cabang, Alamat, No WA Resmi, dan Logo** di **Pengaturan Cabang CSC**.

### Cara Update Aplikasi (Saat Ada Perubahan Kode)

Setiap kali Anda memperbarui isi `Code.gs` atau `index.html` di Apps Script:

1. Klik **Deploy → Manage deployments**.
2. Klik ikon pensil (**Edit**) pada deployment aktif.
3. Pada kolom *Version*, pilih **New version**.
4. Klik **Deploy**.\
   *(URL `/exec` akan tetap sama, tidak perlu membagikan link baru ke tim.)*

---

## Tutorial Penggunaan Harian

### 1. Mengatur Identitas Cabang (Multi-Cabang)

Masuk sebagai **Kepala Bengkel** → buka **Setting Profile → Pengaturan Cabang CSC** → ubah kode cabang, nama cabang, alamat, nomor WA resmi, dan unggah logo cabang → klik **Simpan**. Perubahan langsung tersimpan di sheet `Pengaturan Cabang` dan otomatis diterapkan ke seluruh aplikasi serta kop PDF.

### 2. Menambah / Mengimpor PRQ

* **Input Cepat**: Buka tab **Paste PRQ**, tempel data PRQ, periksa hasil uraian otomatis, lalu simpan.
* **Manual / Edit**: Dari tab **Hotline Berjalan**, klik tombol tambah atau **Edit** pada baris PRQ untuk memperbarui status part (`None` / `Pending` / `Ready` / `Complete`), ETA, panjar, nomor Claim C2, catatan, atau jadwal janji pasang.

### 3. Follow Up Konsumen & Jadwal Pasang

* Gunakan filter **`No WA`** atau **`Aging None`** di **Hotline Berjalan** untuk menemukan pesanan yang paling mendesak.
* Klik tombol WhatsApp untuk mengirim pesan ke konsumen; waktu *follow up* akan otomatis tercatat di kolom `lastWaAt`.
* Isi tanggal **Janji Pasang** dan **PIT** agar muncul pada daftar H-1 dan email pengingat otomatis.

### 4. Kelola Data Claim C2 & Konsumen Selesai

* Setiap PRQ yang diberi **No Claim C2** otomatis muncul di tab **Data Claim**.
* Pesanan yang seluruh part-nya berstatus **Complete** otomatis berpindah ke tab **Konsumen Selesai (HLO Complete)** sehingga daftar aktif tetap fokus pada pekerjaan berjalan.

### 5. Cek Stok & Cetak Laporan PDF

* Buka tab **Stok Part** untuk mencari part berdasarkan kode, nama, atau keterangan dan melihat kecocokannya dengan hotline aktif.
* Cetak PDF langsung dari masing-masing tab (Detail Part, Rekap Follow Up, Jadwal Janji Pasang, Claim C2) atau cetak **Laporan Bulanan** dari **Dashboard**.

### 6. Manajemen Akun Staf (Khusus Kepala Bengkel)

* **Buat Akun**: Menu **Setting Profile → Buat Akun**. Anda bisa mencentang **Wajib Ganti Password** agar staf mengganti password saat login pertama.
* **Reset / Nonaktifkan Akun**: Menu **Setting Profile → Reset Akun** untuk mereset password atau mengubah status akun menjadi *Nonaktif* tanpa menghapus histori.

### 7. Backup Drive & Pengingat H-1 Otomatis

Buka menu **Google Script & Database**:

* Klik **Backup Drive** untuk menyimpan salinan spreadsheet secara manual ke Google Drive (`backupDatabaseToDrive()`).
* Aktifkan **Pengingat Harian** untuk menjalankan *trigger* otomatis pengiriman email pengingat janji pasang H-1 dan aging part `None` (`setupDailyReminderTrigger()`).

---

## Panduan Asisten SiMoni (Chatbot)

Setelah login, tombol avatar **Asisten SiMoni** muncul di pojok kanan bawah layar. Klik untuk membuka panel chat, gunakan tombol cepat (*quick chips*), atau ketik perintah berikut:

| Perintah / Kata Kunci | Fungsi |
| :--- | :--- |
| `ringkasan` | Menampilkan total PRQ aktif/selesai, jumlah part per status, aging `None`, belum WA, Claim C2, dan total panjar aktif. |
| `cek [No PRQ / nama / HP / nopol / kode part]` | Menampilkan kartu detail lengkap lengkap dengan tombol **Sorot di Tabel**, **Edit**, dan **Claim C2**. |
| `stok [kode / nama part]` | Menampilkan stok **Awal, Masuk, Keluar, Akhir**, keterangan, dan tombol **Sorot di Stok**. |
| `none >3 hari` | Menampilkan daftar PRQ aktif dengan part `None` berumur `>= 3` hari beserta tombol **Sorot**. |
| `belum wa` | Menampilkan daftar PRQ aktif yang belum tercatat di-WA beserta tombol **Sorot**. |
| `jadwal besok` | Menampilkan jadwal janji pasang H-1 (besok) atau jadwal terdekat berikutnya. |
| `claim c2` | Menampilkan daftar PRQ Claim C2 lengkap dengan tombol **Sorot**. |
| `panjar` | Menampilkan total panjar mengendap dan 3 PRQ dengan panjar terbesar. |
| Pertanyaan panduan (mis. *cara ganti logo*, *backup drive*, *buat akun*, *pdf*, *dark mode*) | Memberikan panduan singkat beserta tombol langsung **Buka Menu**. |
| `bantuan` | Menampilkan ringkasan perintah yang tersedia. |

---

## Catatan Keamanan & Tips Multi-Cabang

* **Password & OTP**: Password disimpan dalam bentuk hash **SHA-256 salted**; OTP reset/ganti password berlaku 10 menit di sisi server.
* **Akun Default**: Segera ganti password `kabeng` (`12345`) dan email OTP bawaan setelah deployment pertama.
* **Untuk Cabang Baru**: Cukup *Make a copy* spreadsheet database → buka **Extensions → Apps Script** → Deploy sebagai Web App baru → ubah identitas cabang di **Pengaturan Cabang CSC**. Tidak perlu mengubah kode sumber.

---

## Teknologi yang Digunakan

* **Frontend**: HTML5, CSS3, JavaScript (ES6+), [Tailwind CSS 3.4](https://www.google.com/search?q=https%3A%2F%2Ftailwindcss.com%2F), [Chart.js 4.4](https://www.google.com/search?q=https%3A%2F%2Fwww.chartjs.org%2F), [Lucide Icons](https://www.google.com/search?q=https%3A%2F%2Flucide.dev%2F).
* **Backend & Database**: Google Sheets & Google Apps Script (`HtmlService`, `SpreadsheetApp`, `PropertiesService`, `DriveApp`, `MailApp`, `Utilities.computeDigest`).
* **Distribusi**: Single-file web app (ringan, tanpa proses build `npm`/`webpack`).

---

## Riwayat Versi

### V2.1.6 — Enterprise, Mobile-Ready & Multi-Cabang

* Server-side login (`apiLogin`), OTP server-side, dan peningkatan kolom `Akun User` (`Status`, `Wajib Ganti Password`, `Password Changed At`).
* Penyimpanan **Logo Base64, Alamat Cabang, & No WA Resmi** di database `Pengaturan Cabang` serta integrasi ke aplikasi & 6 jenis cetak PDF.
* Row-level update (`upsert_order`), Backup Drive otomatis, Email Pengingat H-1, label *Last Sync*, dan kartu *SLA & Aging Trend*.
* Judul resmi **`SiMoniParts V2.1.6 - Aplikasi Monitor HLO`**, favicon SVG kustom, tampilan mobile dengan *Bottom Nav*, dan penyempurnaan mode gelap lembut di seluruh 13 tab.
* **Asisten SiMoni** (chatbot *rule-based* beravatar CS perempuan) dengan kartu detail lengkap, panduan fitur aplikasi, dan fitur langsung **Sorot Data di Tabel**.

### V2.1.5 — Security & Universal Multi-Cabang

* Migrasi password ke hash **SHA-256 salted** dan pengiriman OTP ke email terdaftar per akun.
* Pembersihan identitas cabang agar universal & siap dikustomisasi Kepala Bengkel.
* Panduan setup 5 langkah bergambar di tab **FAQ & Tutorial**.

---

## Penutup & Kredit

Dikembangkan untuk membantu operasional bengkel menjadi lebih rapi, cepat, transparan, dan mudah dikembangkan ke banyak cabang.\
Jika aplikasi ini bermanfaat untuk cabang Anda, silakan berikan ⭐ **Star** pada repository ini!

**SiMoniParts V2.1.6 - Aplikasi Monitor HLO**\
**Powered by Andra Surya Kurniawan**
