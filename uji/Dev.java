package id.karaoke.tv;
import java.io.*;import java.nio.file.*;import java.util.*;
public class Dev{public static void main(String[] a)throws Exception{Map<String,String> m=new java.util.concurrent.ConcurrentHashMap<>();m.put("code","4821");
new Server(new Server.Host(){public InputStream asset(String n)throws IOException{Path p=Paths.get(a[0],n);return Files.exists(p)?Files.newInputStream(p):null;}
public String get(String k){return m.get(k);}public void put(String k,String v){m.put(k,v);}public int version(){return 1;}public void install(String u){System.out.println("INSTALL "+u);}},8080,8443).start();Thread.sleep(Long.MAX_VALUE);}}
