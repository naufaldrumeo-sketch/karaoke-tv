# Karaoke TV: catatan diskusi

Update: 31 Des 2026. Status: versi pertama selesai dibangun, lolos uji otomatis di browser, BELUM diuji di TV dan HP asli.

## Keputusan user
- Untuk pribadi/keluarga. TV Android/Google TV, HP campur Android dan iPhone
- Mic lewat WiFi, bukan Bluetooth. Bisa lebih dari 1 HP (batas 8)
- Lagu dari YouTube versi karaoke, bisa dicari dari HP dan dari TV
- Tampilan mewah, bukan "AI slop". Versi biru/kuning ditolak; dipakai gaya lounge, font Bodoni Moda + Jost
- Tema bisa diganti: Beludru, Zamrud, Samudra, Kawung, Gading (dari tab Tema di HP, atau panah kiri/kanan di remote)
- Kode dan update lewat GitHub: naufaldrumeo-sketch/karaoke-tv (publik)
- Setiap poin diskusi dicatat di berkas ini

## Fitur yang sudah ada
- HP masuk lewat QR (nama, warna), kode 4 angka, bisa masuk tanpa mic
- Efek mic: Asli, Studio, Konser, Radio, Robot + Volume, Echo, Delay, Gema, Bass, Treble
  - Echo = pengulangan suara; Delay = jarak antar pengulangan; Gema = reverb/kesan ruangan
- Cari lagu, tempel link YouTube, antrean bersama, jeda, ulangi, lewati, volume musik
- Lagu berikutnya mulai sendiri; video yang tidak bisa diputar dilewati
- HP menyambung sendiri kalau terputus; perkiraan delay tampil di tab Mic
- TV mengecek versi baru di GitHub Releases, panah bawah untuk memasang

## Teknis
- Satu APK Java tanpa pustaka tambahan: WebView + server kecil. HTTPS 8443 untuk HP, HTTP 8080 khusus localhost untuk halaman TV
- Suara WebRTC (Opus mono, paket 10 ms) dari HP ke TV, dicampur dengan Web Audio
- Sertifikat dibuat sendiri per alamat IP dan disimpan. Kalau IP TV berubah, peringatan browser muncul lagi
- API key YouTube diisi lewat HP, disimpan di TV, tidak ada di repo/APK
- Batas default search.list: 100 pencarian per hari, hasil disimpan di memori selama aplikasi terbuka
- Rilis: `rilis.sh` merakit, menandatangani, dan menerbitkan APK ke GitHub Releases. Dijalankan Claude, user tidak perlu mengatur secret di GitHub
- Kunci: berkas SIGNING_KEY.txt milik user. Wajib dipakai terus. Kalau lanjut di akun/obrolan lain, lampirkan berkas itu. Jangan masuk repo
- GitHub Actions hanya mengecek bahwa kode bisa di-build

## Belum dipastikan (perlu uji di perangkat asli)
- Delay suara sebenarnya di TV
- Izin mic di Safari iPhone dengan sertifikat buatan sendiri
- Pemutaran YouTube di WebView TV, termasuk iklan
- Dengung kalau mic dekat speaker TV

## Langkah berikutnya
1. User memasang APK di TV dan membuat API key YouTube
2. Uji di TV + 1 Android + 1 iPhone, catat angka delay
3. Perbaiki berdasarkan hasil uji
