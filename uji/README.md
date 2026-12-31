Uji otomatis di komputer: server TV asli dijalankan di JVM, halaman TV dan 3 HP dibuka di Chromium dengan mic tiruan. YouTube ditiru.

    mkdir -p /tmp/jvm && javac -d /tmp/jvm app/src/main/java/id/karaoke/tv/{Server,Cert}.java uji/Dev.java
    java -cp /tmp/jvm id.karaoke.tv.Dev $PWD/app/src/main/assets/web &
    node uji/uji.cjs     # butuh playwright, sesuaikan jalur require di baris pertama
    node uji/delay.cjs   # mengukur delay jalur suara
