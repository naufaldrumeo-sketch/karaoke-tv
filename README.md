# Karaoke TV Family & Friends

Karaoke untuk Android TV. Lagu dari YouTube, mic memakai HP lewat WiFi. HP tidak perlu memasang aplikasi.

## Memasang

1. Unduh `karaoke-tv.apk` dari halaman Releases, lalu pasang di TV.
2. Buka Karaoke TV dan pindai kode QR dengan HP. HP dan TV harus di WiFi yang sama.
3. Browser memperingatkan soal keamanan karena alamatnya lokal. Pilih Lanjutan, lalu lanjutkan.
4. Isi nama, pilih warna, tekan Nyalakan mic.

## API key YouTube

Pencarian memakai YouTube Data API v3. Buat API key di Google Cloud Console, batasi hanya untuk YouTube Data API v3, lalu isi di HP lewat Cari lagu. Key disimpan di TV, tidak pernah masuk repo. Tanpa key, lagu masih bisa ditambah dengan menempel link YouTube.

## Remote

| Tombol | Fungsi |
| --- | --- |
| OK | Menu lagu (jeda, lewati, ulangi, stop, cari), pilih |
| Panah kiri/kanan | Ganti tema |
| Panah atas/bawah (saat bernyanyi) | Volume musik |
| Panah bawah (saat menunggu) | Pasang versi baru |
| Kembali | Tutup pencarian, keluar dari layar penuh, keluar |

## Ganti TV

Pasang APK di TV baru, buka, lalu pindai QR-nya. API key, tema, dan volume tersimpan per TV, jadi API key diisi sekali lagi. Butuh Android 8 ke atas.

## Struktur

- `app/src/main/java`: `Server` (HTTPS untuk HP, HTTP lokal untuk TV), `Cert`, `Mixer` (efek dan pencampur suara), `MicOutput` (keluaran latensi rendah), `MainActivity`, `InstallReceiver`
- `app/src/main/assets/web`: halaman TV (`tv.*`), HP (`hp.*`), jalur suara cepat (`mic-worker.js`, `mic-worklet.js`), jalur cadangan (`audio.js`), tema (`base.css`)
- `point.md`: catatan keputusan dan status

Merilis: naikkan `version.txt` lalu push ke `main`. GitHub Actions membuat rilisnya. Butuh secret `SIGNING_KEY` (PKCS12 dalam base64); berkas kunci tidak boleh masuk repo.

Font Bodoni Moda, Jost, Limelight, dan Damion: SIL Open Font License 1.1. QR: qrcode-generator, MIT, Kazuhiko Arase.
