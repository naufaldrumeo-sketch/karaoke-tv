// ukur delay nyata: HP mengirim bunyi "tik", TV mencatat kapan terdengar di dalam pencampur
const {chromium}=require('/opt/npm-tools/node_modules/playwright');const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const tv=await(await b.newContext({viewport:{width:1280,height:720}})).newPage();await tv.route('https://www.youtube.com/**',r=>r.abort());await tv.goto('http://localhost:8080/');await wait(1200);
const c=await b.newContext({ignoreHTTPSErrors:true,permissions:['microphone']});const p=await c.newPage();
await p.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>{const x=new AudioContext({sampleRate:48000});const d=x.createMediaStreamDestination();window.tik=()=>{const o=x.createOscillator(),g=x.createGain();o.frequency.value=1500;g.gain.value=.9;o.connect(g).connect(d);const t=x.currentTime+.05;o.start(t);o.stop(t+.03);return performance.timeOrigin+performance.now()+50};const k=x.createConstantSource();k.offset.value=.0001;k.connect(d);k.start();return d.stream}});
await p.goto('https://localhost:8443/#4821');await p.fill('#nama','Uji');await p.click('#mulai');await p.waitForSelector('#app:not([hidden])');await p.click('#preset >> text=Asli');await wait(6000);
await tv.waitForTimeout(3000);console.log('native',await tv.evaluate('[...peers.values()].map(p=>p.native+" "+p.fill)'));
const d=[];for(let i=0;i<12;i++){const t=await p.evaluate('tik()');await wait(700);const h=Number(await tv.evaluate("fetch('/hit.js').then(r=>r.text())"));d.push(Math.round(h-t))}
console.log('terukur ms:',d.join(' '),'| median',d.slice().sort((a,b)=>a-b)[6]);
console.log(await tv.evaluate(async()=>{const o={ctx:[Mixer.ctx.baseLatency,Mixer.ctx.outputLatency,Mixer.ctx.sampleRate]};(await [...peers.values()][0].pc.getStats()).forEach(s=>{if(s.type=='inbound-rtp')o.jb=[s.jitterBufferDelay/s.jitterBufferEmittedCount*1000,s.jitterBufferTargetDelay/s.jitterBufferEmittedCount*1000,s.jitterBufferMinimumDelay/s.jitterBufferEmittedCount*1000,s.packetsReceived];if(s.type=='media-playout')o.po=s.totalPlayoutDelay/s.totalSamplesCount*1000});return JSON.stringify(o)}));
console.log('paket/dtk',await p.evaluate(async()=>{const n=async()=>{let v;(await pc.getStats()).forEach(s=>{if(s.type=='outbound-rtp')v=s.packetsSent});return v};const a=await n();await new Promise(r=>setTimeout(r,2000));return (await n()-a)/2}));
await b.close()})()
