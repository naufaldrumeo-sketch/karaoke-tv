package id.karaoke.tv;
import java.io.*;import java.nio.file.*;import java.util.*;
/** Server TV di komputer. Keluaran suara ditiru: pencampur ditarik tiap 5 ms seperti kartu suara. */
public class Dev{public static void main(String[] a)throws Exception{Map<String,String> m=new java.util.concurrent.ConcurrentHashMap<>();m.put("code","4821");final Mixer mix=new Mixer(48000);
Thread t=new Thread(()->{float[] o=new float[512];long next=System.nanoTime();while(true){mix.render(o,256);float p=0;for(float x:o)p=Math.max(p,Math.abs(x));if(p>.15f&&System.currentTimeMillis()-last>300){last=System.currentTimeMillis();m.put("hit",""+last);}next+=256*1000000000L/48000;long w=next-System.nanoTime();if(w>0)java.util.concurrent.locks.LockSupport.parkNanos(w);}});t.setDaemon(true);t.setPriority(10);t.start();
new Server(new Server.Host(){public InputStream asset(String n)throws IOException{if(n.equals("hit.js"))return new ByteArrayInputStream(m.getOrDefault("hit","0").getBytes());Path p=Paths.get(a[0],n);return Files.exists(p)?Files.newInputStream(p):null;}
public String get(String k){return m.get(k);}public void put(String k,String v){m.put(k,v);}public int version(){return 1;}public Mixer mixer(){return a.length>1?null:mix;}public void install(String u){System.out.println("INSTALL "+u);}},8080,8443).start();Thread.sleep(Long.MAX_VALUE);}static volatile long last;}
