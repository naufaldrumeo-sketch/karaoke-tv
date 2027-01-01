# Karaoke TV: catatan diskusi

## Cara melanjutkan di akun Claude lain
1. Hubungkan GitHub yang sama, lalu minta Claude membaca `point.md` di repo naufaldrumeo-sketch/karaoke-tv
2. Kode ada di `app/src/main`. Halaman TV: `assets/web/tv.*`, HP: `assets/web/hp.*`, suara: `audio.js`, tema: `base.css`
3. Merilis: naikkan angka di `version.txt`, push ke `main`. GitHub membuat APK, versi tampil sebagai 1.<angka>
4. Uji otomatis (TV + 3 HP tiruan di browser) ada di folder `uji/`
5. Gaya jawaban: bahasa Indonesia, singkat, langsung ke solusi, catat tiap keputusan di berkas ini

Update: 31 Des 2026. Status: versi pertama selesai dibangun, lolos uji otomatis di browser, sudah jalan di TV asli dengan HP Android, delay mic sedang diperbaiki.

## Sesi 1 Jan 2027: hasil uji 1.23 di TV asli
- Jalur "langsung berbagi" (AAudio MMAP) aktif. Delay 109 ms (WiFi 3, proses 64, TV 42) dan 133 ms (WiFi 22, proses 61, TV 50); sebelumnya 200 ms
- Keluhan: masih delay, dan dengung kalau volume mic dibesarkan. Hitungan "dengung" di layar 0 (pemotong dengung tidak terpicu); "jaringan putus" 5 lalu 10
- Dicoba di simulasi, TIDAK dipakai: geser frekuensi 5 Hz (lebih sering mendengung di ruangan tiruan) dan pemotong dengung yang lebih cepat (nada panjang lembut ikut terpotong ~11 dB). Kode tidak diubah, versi tetap 1.23
- Saran: HP 3-5 cm dari mulut, bagian bawah HP tidak menghadap TV, penyanyi jangan dekat speaker, kecilkan slider Mic
- Ditanyakan ke user: bentuk dengungnya (siulan nyaring, dengung rendah, atau gema)
- Sesi chat ini tidak bisa push ke GitHub. User minta dihubungkan langsung: pakai tab Code di aplikasi Claude (hubungkan GitHub, pilih repo karaoke-tv), lalu minta salin catatan ini ke point.md

## Sesi 1 Jan 2027 (pagi, laptop)
- Dibahas: beda mode Chat dan Code, cara hubungkan GitHub, pemakaian token (kuota sama, Code cenderung lebih boros)
- Repo karaoke-tv ternyata bisa dipasang di chat biasa dengan akses push (berhasil 09:56). Catatan di atas soal "tidak bisa push" sudah tidak berlaku. point.md di-push ke main

## Versi 1.24: lampu di sekeliling video (sudah dikerjakan, BELUM di-push)
- User memilih mockup: A bohlam teater, kerlip acak, kecepatan sedang. Warna ikut tema
- Di luar video, tidak tampil di layar penuh dan layar cari; hanya opacity 3 lapisan yang dianimasikan supaya ringan
- Perlu dicek di TV asli: apakah angka delay "proses" naik atau suara tersendat karena animasi

## Keputusan user
- Untuk pribadi/keluarga. TV Android/Google TV, HP campur Android dan iPhone
- Mic lewat WiFi, bukan Bluetooth. Bisa lebih dari 1 HP (batas 8)
- Lagu dari YouTube versi karaoke, bisa dicari dari HP dan dari TV
- Tampilan mewah, bukan "AI slop". Versi biru/kuning ditolak; dipakai gaya lounge, font Bodoni Moda + Jost
- Tema bisa diganti: Beludru, Zamrud, Samudra, Kawung, Gading (dari tab Tema di HP, atau panah kiri/kanan di remote)
- Kode dan update lewat GitHub: naufaldrumeo-sketch/karaoke-tv (publik)
- Setiap poin diskusi dicatat di berkas ini
- Nama aplikasi: Karaoke TV Family & Friends (sejak versi 1.4). Logo: Karaoke = Bodoni Moda, "TV" besar = Limelight (papan teater art deco), "Family & Friends" = Damion (tulisan tangan santai). User minta ketiganya beda font (versi 1.6)

## Fitur yang sudah ada
- HP masuk lewat QR (nama, warna), kode 4 angka, bisa masuk tanpa mic
- Efek mic: Asli, Studio, Konser, Radio, Robot + Echo, Delay, Gema, Bass, Treble
  - Echo = pengulangan suara; Delay = jarak antar pengulangan; Gema = reverb/kesan ruangan
- Cari lagu, tempel link YouTube, antrean bersama, jeda, ulangi, lewati, volume musik
- Lagu berikutnya mulai sendiri; video yang tidak bisa diputar dilewati
- HP menyambung sendiri kalau terputus; perkiraan delay tampil di tab Mic
- TV mengecek versi baru di GitHub Releases, panah bawah untuk memasang
- Volume mic dan volume musik terpisah (permintaan user, versi 1.8): slider Mic dan Musik di tab Mic, atau panah atas/bawah di remote untuk musik. Bawaan musik 60, mic 75; mic di atas 75 dikuatkan sampai 4x
- Menu pemutar (versi 1.9): OK di remote saat lagu jalan membuka Jeda, Lewati, Ulangi, Stop, Cari lagu. Di HP ada di tab Mic (jeda, lewati) dan Antrean. Antrean tidak terhapus
- Ornamen tema dan bingkai video di layar bernyanyi, cari, dan HP (versi 1.9)
- Thumbnail di hasil cari HP dan TV, ketuk di HP untuk memperbesar, label Karaoke / Belum tentu karaoke dari judul asli (versi 1.10)
- Tambah orang: menu OK > Tambah orang (QR besar di kolom kanan, video tetap jalan). Pembaruan bisa dimulai dari HP di tab Tema (versi 1.10)
- Font kolom cari di HP dikecilkan (versi 1.11)
- Judul yang tidak muat otomatis jadi teks berjalan di TV dan HP; nomor versi tampil di layar awal TV dan tab Tema di HP (versi 1.12)
- Ganti TV: pasang APK yang sama, isi ulang API key (tersimpan per TV), pindai QR baru. Minimal Android 8

- Versi 1.23: hasil 1.22 menunjukkan mmap 2/2 (TV mengaku mendukung), delay 200 ms (WiFi 21, proses 53, TV 126), user masih mengeluh delay dan storing. Dibuat keluaran AAudio native (app/src/main/cpp/keluaran.c + Direct.java, NDK 27.2.12479018). TV menguji saat dibuka; dipakai hanya kalau MMAP benar-benar aktif, selain itu kembali ke AudioTrack. Kalau mic tidak bersuara: tab Tema > "Pakai suara biasa". Belum diuji di TV asli
- Versi 1.23: rincian menampilkan "jaringan putus" (kresek karena WiFi) dan "dengung" (berapa kali dengung dipotong) untuk membedakan jenis storing. Jalur uji G+/M/G dibuang karena selalu lebih lambat
- Usul user: cast supaya musik dan mic sama-sama dari HP. Kesimpulan: cast ke TV tidak mengurangi delay mic (suara tetap lewat pemroses TV, ditambah delay cast). Varian yang masuk akal: satu HP disambung kabel ke soundbar, HP itu memutar musik + mic, TV hanya menampilkan video tanpa suara. Belum dikerjakan; tunggu hasil uji soundbar lewat colokan 3,5 mm TV dan jawaban user soal AUX/adaptor
- TV = Xiaomi Mi TV Q1 75 (MiTV-MOOQ1), Android 10, MediaTek MT9611. Hasil 1.21: 173 ms (WiFi 4, proses 41, TV 128). Antrean aplikasi di TV hanya 18 ms dan jalur cepat sudah diberikan; sekitar 110 ms ada di pemroses suara TV, tidak bisa dihapus dari aplikasi. Uji jalur: M+ 140, G+ 151, M 197, G 197
- Jalan berikutnya: (1) matikan Dolby/DTS dan Digital Output Delay di TV, (2) soundbar lewat colokan 3,5 mm TV (bukan Bluetooth), (3) kalau 1.22 menunjukkan mmap 2 atau 3, buat keluaran AAudio native
- Versi 1.22: rincian suara menampilkan keluaran yang aktif dan dukungan mmap
- Versi 1.21:
  - Hasil 1.20 di TV asli: 193 ms (WiFi 3, proses 37, TV 153) lewat iPhone dengan jalur cepat; port pindah ke 8444, jadi dugaan 8443 terpakai benar. Soundbar tidak dipakai
  - TV menguji 4 jalur keluaran suara saat aplikasi dibuka (M+, G+, M, G) dan memakai yang delay-nya terpendek; antrean memendek sendiri. Rincian (merek TV, jalur, antre, uji) tampil kecil di bawah angka delay pada tab Mic
  - Penahan storing (Mixer.Guard): gerbang desis + pemotong nada dengung otomatis, tanpa menambah delay. Uji: uji/Storing.java. Dengung rendah (<1200 Hz) yang sangat keras baru sebagian tertahan, sengaja supaya nada panjang penyanyi tidak terpotong
  - Mic iPhone kadang mati diam-diam (iOS memutus tanpa pemberitahuan): HP mendeteksi data nol/terputus, menyalakan ulang sendiri sampai 3 kali, lalu meminta ketukan. Satu AudioContext saja
  - iPhone tidak punya layar penuh untuk web: halaman dibuat bergulir supaya bilah browser mengecil saat digeser ke atas
  - Kartu antrean bisa diketuk: Putar sekarang, Jadikan berikutnya, Hapus. Teks tidak bisa diseleksi supaya panel pencarian Google tidak muncul
- Versi 1.20: bawaan mic = Asli murni (echo, gema 0; bass, treble netral). Setelan lama di semua HP dikembalikan sekali ke Asli. Menggeser efek membuat tanda Asli mati; ketuk Asli untuk kembali murni
- Versi 1.20: di TV asli muncul "TV belum tersambung ke WiFi" padahal WiFi menyala. Pesan itu dulu juga keluar saat port 8443 gagal dibuka. Penyebab pasti di TV belum dipastikan; dugaan: port masih dipegang sesi lama. Perbaikan: server lama dimatikan dulu, port cadangan 8444 sampai 8448, cara kedua membaca IP, pesan galat sesuai penyebab, coba lagi tiap 2 detik
- Terlihat soundbar di bawah TV (user sempat bilang memakai speaker TV). Kalau soundbar dipakai, bisa menambah delay; perlu dipastikan
- Versi 1.19: web HP otomatis layar penuh di ketukan pertama (aturan browser: harus ada sentuhan; bisa dimatikan di tab Tema; Safari iPhone kemungkinan tidak mendukung) dan zoom dikunci
- Delay di TV asli dengan mesin 1.16+: 158 ms (WiFi 3, proses 61, TV 94), dibanding 165 ms sebelumnya. Angka TV sekarang diukur, dulu taksiran browser, jadi tidak setara. 1.19: penyangga keluaran tidak lagi melar permanen; tab Tema menampilkan rincian "Suara TV" untuk diagnosis
- Menu pemutar di TV dibuat kaca transparan seperti kartu HP (versi 1.18)
- Layar penuh (versi 1.17): video 100% polos tanpa equalizer (keputusan user setelah melihat mockup A sampai H, karena pemutar YouTube tidak boleh ditimpa). Masuk: OK > Layar penuh, atau tombol di tab Antrean HP. Keluar: Kembali. OK = keluar lalu buka menu. Atas/bawah tetap volume musik. Pesan di TV disembunyikan saat layar penuh

## Teknis
- Satu APK Java tanpa pustaka tambahan: WebView + server kecil. HTTPS 8443 untuk HP, HTTP 8080 khusus localhost untuk halaman TV
- Suara WebRTC (Opus mono, paket 10 ms) dari HP ke TV, dicampur dengan Web Audio
- Sertifikat dibuat sendiri per alamat IP dan disimpan. Kalau IP TV berubah, peringatan browser muncul lagi
- API key YouTube diisi lewat HP, disimpan di TV, tidak ada di repo/APK
- Batas default search.list: 100 pencarian per hari, hasil disimpan di memori selama aplikasi terbuka
- Rilis: naikkan `version.txt`, push ke main, GitHub Actions menandatangani dan menerbitkan
- Secret SIGNING_KEY di repo sudah diisi user (31 Des 2026). Sesi Claude ditolak GitHub untuk mengatur secret maupun membuat rilis, sudah dicoba 31 Des 2026
- Berkas SIGNING_KEY.txt dipegang user, wajib dipakai terus, jangan masuk repo

## Hasil uji di TV asli
- 31 Des 2026, versi 1.x di layar ASUS: tampilan ter-zoom (WebView melaporkan innerWidth 1920 padahal layar 960). Diperbaiki di versi 1.3
- Versi 1.8 di TV asli: tampilan pas, video YouTube jalan, mic masuk tapi terasa delay. Diukur di simulasi: jalur aplikasi sekitar 60 ms sebelum keluar ke speaker. Versi 1.9: WiFi lock latensi rendah, buffer suara terkecil, compressor 6 ms diganti, preset bawaan Asli, rincian delay (WiFi/proses/TV) tampil di tab Mic. Hasil di TV asli belum diketahui
- API key YouTube sudah dibuat dan pencarian jalan di perangkat asli (31 Des 2026)
- Suara keluar lewat speaker bawaan TV (bukan Bluetooth), jadi delay bukan dari Bluetooth. Menunggu rincian angka delay versi 1.9 dari user
- Angka dari perangkat asli (versi 1.11, efek Studio): Delay 83 ms = WiFi 3, proses 45, TV 35. WiFi bagus. User masih merasa delay. Sisa di luar hitungan: mic HP dan pemroses suara TV
- Sambung ulang HP dipercepat (dulu bisa >18 detik), tab ganda tidak lagi berebut sambungan (versi 1.12)
- Temuan: di HP user slider Echo ~65 dan Delay ~73, jadi suara mengulang hampir 0,5 detik. Slider Delay diganti nama jadi "Jeda echo" (versi 1.12)
- Bug 1.12-1.13: tab karaoke lama di HP yang sama merebut sambungan, tab baru terlempar dengan pesan "dibuka di tab lain". Diperbaiki di 1.14: sambung otomatis tidak boleh merebut, hanya tombol Nyalakan mic
- Stop tetap di layar bernyanyi, tidak ke layar awal (permintaan user, versi 1.15). Kembali setelah Stop = ke layar awal. Memilih lagu saat berhenti = langsung diputar
- Thumbnail juga di daftar Berikutnya, di HP dan TV (versi 1.13)
- Kartu transparan di semua tab HP (permintaan user, versi 1.12)
- Usul user: video diputar di HP lalu dikirim ke TV bersama suara mic. Belum bisa: browser HP tidak boleh merekam isi pemutar YouTube, dan iPhone tidak mendukung perekaman layar dari browser. Ditanyakan lagi 31 Des 23:33. Alasan utama tidak dipakai: penyanyi mengikuti musik dari speaker TV yang sudah telat, jadi suaranya tetap telat sebesar itu terhadap musik di HP. Hanya pas kalau penyanyi mendengar musik langsung dari HP (earphone kabel)
- Angka asli versi 1.14 saat lagu diputar, efek Asli: Delay 165 ms = WiFi 3, proses 127, TV 35. Penyangga WebRTC membesar karena WiFi TV berebut dengan video YouTube. User tidak mau pakai kabel LAN
- Versi 1.16: mesin suara Android. HP mengirim PCM lewat WebSocket (/mic) ke `Mixer.java`, keluar lewat `MicOutput.java` (AudioTrack latensi rendah). Efek dikerjakan di Java. Simulasi: 42 ms (dulu 59-66); saat WiFi tersendat penyangga sekitar 35 ms. Kalau WebSocket ditolak (kemungkinan iPhone), otomatis kembali ke WebRTC. Tab Mic menulis "jalur cepat" kalau aktif. BELUM diuji di TV asli
- Kalau suara putus-putus di 1.16: naikkan batas cushion/MARGIN di `Mixer.Strip`
- Ikon baru sejak 1.3: banner dan ikon adaptif, mikrofon emas di tirai beludru

## Belum dipastikan (perlu uji di perangkat asli)
- Izin mic di Safari iPhone dengan sertifikat buatan sendiri
- Dengung kalau mic dekat speaker TV

## Langkah berikutnya
1. User memasang APK di TV dan membuat API key YouTube
2. Uji di TV + 1 Android + 1 iPhone, catat angka delay
3. Perbaiki berdasarkan hasil uji

## 1.25 (1 Jan 2027)
- Aturan user: setiap update diterapkan ke versi Windows dan Android TV
- TV: lampu (model, gerak, kecepatan), 4 model equalizer, tombol QR dari HP, panel Berikutnya, tombol volume, ikon tombol pemutar, peredam dengung kuat
- Khusus Windows: mic receiver, Delay rendah, port cadangan, ikon jendela
- Belum diuji di TV
- 1.26: nama channel kecil di atas judul lagu
- 1.27: menu bawah HP pakai ikon
- 1.28: pilihan Subtitle YouTube di menu Tema
- 1.29/1.30: tombol menu HP naik saat layar penuh, ruang bawah diisi hiasan (pilihan A)
- Aturan user: setiap update Android TV langsung dirilis tanpa menunggu diminta
- 1.31: logo KaraokeTV Family & Friends di bawah menu HP
- 1.32: tombol QR pindah ke tab Mic (di bawah kartu judul), logo bawah menu dilonggarkan
- 1.33: tombol di tab Mic diberi nama "Tambah penyanyi"
- 1.34: latar tema di HP diteruskan sampai bawah (di belakang menu dan logo)
- 1.35: Cari lagu di HP punya saklar Karaoke / Lagu asli (&asli=1)
- 1.36: menu bawah HP jadi kartu melayang efek kaca
- 1.37: gaya menu bawah disamakan dengan kartu lain, tidak menimpa isi
- 1.38: info delay di HP disembunyikan di balik tombol "Info delay"
- 1.39: tab efek Custom; geser slider efek otomatis pindah ke Custom, template tetap asli
- 1.40: tombol efek jadi grid 3x2
- 1.41: kurangi kresek: cadangan otomatis & perata saat paket telat (Windows), pembatas volume, peredam kuat tidak memotong suara pelan
- 1.42: desis mic laptop (Windows) dibisukan saat tidak bernyanyi
- 1.43: suara keras tidak pecah: pembatas volume utuh menggantikan pemotongan puncak (distorsi uji 4,7% -> 0,06%)
- 1.44: cadangan suara Windows maks 8 ms dan cepat menyusut (delay kembali rendah)
- 1.45: Windows menguras penyangga berlebih (delay tidak menumpuk)
- 1.46: default anti delay/dengung (Asli, Mic 75, peredam kuat, delay rendah); card lagu tetap di atas pada tab Mic
- 1.47: card lagu punya pembatas seperti menu bawah; isi tab Mic digulir di antaranya
- 1.48: anti-storing ala panggung: geser frekuensi 4 Hz saat Peredam dengung kuat menyala; ambang peredam diturunkan (suara pelan tidak hilang)
