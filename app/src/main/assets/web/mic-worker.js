'use strict';
// Pengiriman suara di luar utas tampilan, supaya tidak tersendat saat layar digambar.
let ws, port;
onmessage = ({ data }) => {
  if (data.port) {
    port = data.port;
    port.onmessage = ({ data: pcm }) => {
      // kalau jaringan macet, buang yang basi daripada menumpuk jadi telat
      if (ws && ws.readyState === 1 && ws.bufferedAmount < 6000) ws.send(pcm);
    };
  }
  if (data.url) {
    ws = new WebSocket(data.url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => postMessage('open');
    ws.onclose = () => postMessage('close');
  }
  if (data.stop) { if (ws) ws.close(); close(); }
};
