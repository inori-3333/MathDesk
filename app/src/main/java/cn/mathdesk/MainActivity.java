package cn.mathdesk;
import android.app.*;import android.os.*;import android.content.*;import android.net.*;import android.webkit.*;import android.view.*;import android.print.*;import android.graphics.*;import android.graphics.pdf.PdfRenderer;import android.provider.OpenableColumns;import android.security.keystore.*;import android.util.*;
import org.json.*;import java.io.*;import java.net.*;import java.nio.charset.StandardCharsets;import java.security.*;import javax.crypto.*;import javax.crypto.spec.GCMParameterSpec;import java.util.*;import java.util.concurrent.*;import java.util.zip.*;

public class MainActivity extends Activity {
 // Full textual solutions can make a valid offline bank exceed the old 50 MiB limit.
 static final int MAX_STATE_BYTES=128*1024*1024;
 WebView web,printWeb; ExecutorService worker=Executors.newSingleThreadExecutor(); String importMode=""; byte[] pending; String pendingMime,pendingName;
 String paperId=""; volatile String cancelledPaper=""; String photoId=""; File cameraFile; Uri cameraUri;
 String studentExcelId="";
 static final class SavedExport {
  final String id=UUID.randomUUID().toString(),mime;final Uri uri;
  SavedExport(Uri uri,String mime){this.uri=uri;this.mime=mime;}
  Intent viewIntent(String type){
   Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
   intent.setClipData(ClipData.newRawUri("导出文件",uri));return intent;
  }
 }
 volatile SavedExport savedExport;
 static class APIJob { volatile boolean cancelled; volatile HttpURLConnection connection; }
 final Map<String,APIJob> apiJobs=new ConcurrentHashMap<>();
 final ExecutorService apiWorker=Executors.newFixedThreadPool(2);
 public void onCreate(Bundle b){super.onCreate(b);getWindow().setStatusBarColor(Color.rgb(245,247,244));getWindow().setNavigationBarColor(Color.WHITE);getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
 // Apply insets to a parent: WebView's page viewport does not reliably follow View padding.
 if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
 android.widget.FrameLayout viewport=new android.widget.FrameLayout(this);
 viewport.setBackgroundColor(Color.WHITE);
 web=new WebView(this);
 viewport.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));
 viewport.setOnApplyWindowInsetsListener((v,i)->{
  int left,top,right,bottom;
  if(Build.VERSION.SDK_INT>=30){
   android.graphics.Insets bars=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
   android.graphics.Insets ime=i.getInsets(WindowInsets.Type.ime());
   left=bars.left;top=bars.top;right=bars.right;bottom=Math.max(bars.bottom,ime.bottom);
  }else{left=i.getSystemWindowInsetLeft();top=i.getSystemWindowInsetTop();right=i.getSystemWindowInsetRight();bottom=i.getSystemWindowInsetBottom();}
  v.setPadding(left,top,right,bottom);
  return Build.VERSION.SDK_INT>=30?WindowInsets.CONSUMED:i.consumeSystemWindowInsets();
 });
 setContentView(viewport);viewport.requestApplyInsets();
 web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);web.setWebChromeClient(new WebChromeClient());web.addJavascriptInterface(new Bridge(),"Native");web.setWebViewClient(client());web.loadUrl("https://app.local/index.html"); }
 WebViewClient client(){return new WebViewClient(){public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !"app.local".equals(r.getUrl().getHost());}public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){try{Uri u=r.getUrl();if(!"app.local".equals(u.getHost()))return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));String p=u.getPath().substring(1);String mime=p.endsWith(".js")?"application/javascript":p.endsWith(".css")?"text/css":p.endsWith(".png")?"image/png":p.endsWith(".jpg")?"image/jpeg":p.endsWith(".json")?"application/json":"text/html";return new WebResourceResponse(mime,"UTF-8",readPath(p));}catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));}}};}
 InputStream readPath(String p)throws Exception {if(p.contains("..")||p.startsWith("/")||p.contains(":"))throw new IOException("路径无效");if(p.startsWith("local/"))return new FileInputStream(new File(getFilesDir(),p));return getAssets().open(p);}
 byte[] bytes(InputStream in,int limit)throws IOException{try(InputStream i=in;ByteArrayOutputStream o=new ByteArrayOutputStream()){byte[] b=new byte[8192];int n;while((n=i.read(b))!=-1){if(o.size()+n>limit)throw new IOException("文件超过容量限制");o.write(b,0,n);}return o.toByteArray();}}
 void js(String name,Object o){runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("if(typeof window["+JSONObject.quote(name)+"]==='function')window["+JSONObject.quote(name)+"]("+JSONObject.quote(String.valueOf(o))+")",null);});}
 void msg(String s){js("nativeMessage",s);}
 void atomic(File f,byte[] data)throws Exception{AtomicFile af=new AtomicFile(f);FileOutputStream os=af.startWrite();try{os.write(data);af.finishWrite(os);}catch(Exception e){af.failWrite(os);throw e;}}
 String load()throws IOException{
  File file=new File(getFilesDir(),"state.json");
  try{return new String(bytes(new AtomicFile(file).openRead(),MAX_STATE_BYTES),StandardCharsets.UTF_8);}
  catch(FileNotFoundException e){
   if(!file.exists()&&!new File(file.getPath()+".bak").exists())return "";
   throw e;
  }
 }
 class Bridge {
  @JavascriptInterface public void openSavedFile(String id){runOnUiThread(()->{
   SavedExport saved=savedExport;
   if(saved==null||!saved.id.equals(id)){msg("文件已更新，请从保存位置打开文件");return;}
   try{startActivity(saved.viewIntent(saved.mime));}
   catch(ActivityNotFoundException e){
    // Generic text readers often do not register text/markdown.
    if("text/markdown".equals(saved.mime)){
     try{startActivity(saved.viewIntent("text/plain"));return;}
     catch(ActivityNotFoundException ignored){}
     catch(Exception failed){msg("打开失败，请从保存位置打开文件");return;}
    }
    msg("未找到能打开此格式的应用，请先安装对应的文件阅读器");
   }catch(Exception e){msg("打开失败，请从保存位置打开文件");}
  });}
  @JavascriptInterface public void openDeepSeekConsole(){runOnUiThread(()->{
   try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://platform.deepseek.com/api_keys")));}
   catch(Exception e){msg("未找到浏览器，请打开 platform.deepseek.com/api_keys");}
  });}
  @JavascriptInterface public String copyText(String text){
   try{
    if(text==null||text.trim().isEmpty())return "empty";
    ClipboardManager clipboard=(ClipboardManager)getSystemService(Context.CLIPBOARD_SERVICE);
    clipboard.setPrimaryClip(ClipData.newPlainText("MathDesk 题目",text));
    return "ok";
   }catch(Exception e){return "error";}
  }
  @JavascriptInterface public String loadState(){try{return load();}catch(Exception e){return "{\"stateLoadError\":\"读取本机题库失败，原数据已保留，请恢复备份或重试\"}";}}
  @JavascriptInterface public synchronized String saveState(String s){try{byte[] data=s.getBytes(StandardCharsets.UTF_8);if(data.length>MAX_STATE_BYTES)return "题库超过本机保存容量，原数据已保留，请先导出备份";JSONObject j=new JSONObject(s);if(j.getInt("schema")!=1)throw new Exception();atomic(new File(getFilesDir(),"state.json"),data);return "ok";}catch(Exception e){return "保存失败，请立即导出备份";}}
  @JavascriptInterface public String hasKey(){return getPreferences(0).contains("key")?"yes":"no";}
  @JavascriptInterface public String setKey(String v){try{storeKey(v);return "ok";}catch(Exception e){return "密钥保存失败";}}
  @JavascriptInterface public String storeCropped(String base64){try{if(base64.length()>16000000)throw new Exception("图片过大");return saveImport(android.util.Base64.decode(base64,2),".jpg");}catch(Exception e){return "裁剪保存失败";}}
  @JavascriptInterface public void pick(String mode){runOnUiThread(()->{importMode=mode;Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType(mode.equals("image")?"image/*":mode.equals("backup")?"application/zip":"*/*");i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,101);});}
  @JavascriptInterface public void pickQuestionImage(String id,boolean camera){runOnUiThread(()->{
   if(!photoId.isEmpty()){photoResult(id,"","已有图片选择正在进行",false);return;}
   photoId=id;
   try{
    Intent intent;
    if(camera){
     File dir=new File(getCacheDir(),"camera");dir.mkdirs();
     cameraFile=new File(dir,UUID.randomUUID()+".jpg");
     if(!cameraFile.createNewFile())throw new IOException("无法创建照片文件");
     cameraUri=Uri.parse("content://cn.mathdesk.camera/"+cameraFile.getName());
     intent=new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
     intent.putExtra(android.provider.MediaStore.EXTRA_OUTPUT,cameraUri);
     intent.setClipData(ClipData.newRawUri("题目照片",cameraUri));
     intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }else intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
    startActivityForResult(intent,camera?103:104);
   }catch(Exception e){photoId="";clearCamera();photoResult(id,"",camera?"无法打开相机，请从相册选择图片":"无法打开相册，请重试",false);}
  });}
  @JavascriptInterface public void pickPaper(String id){runOnUiThread(()->{
   if(!paperId.isEmpty()){paperResult(id,null,"已有文件选择正在进行",false);return;}
   paperId=id;
   try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/pdf","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/msword"}).addCategory(Intent.CATEGORY_OPENABLE),105);}
   catch(Exception e){paperId="";paperResult(id,null,"无法打开文件选择器",false);}
  });}
  @JavascriptInterface public void cancelPaper(String id){cancelledPaper=id;}
  @JavascriptInterface public void pickStudentExcel(String id){runOnUiThread(()->{
   if(!studentExcelId.isEmpty()){studentExcelResult(id,"","","已有 Excel 选择正在进行",false);return;}
   studentExcelId=id;
   try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
    .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})
    .addCategory(Intent.CATEGORY_OPENABLE),106);}
   catch(Exception e){studentExcelId="";studentExcelResult(id,"","","无法打开文件选择器，请重试",false);}
  });}
  @JavascriptInterface public void cancelAPI(String id){
   APIJob job=apiJobs.get(id);if(job==null)return;job.cancelled=true;
   HttpURLConnection connection=job.connection;
   if(connection!=null)new Thread(connection::disconnect).start();
  }
  @JavascriptInterface public void openSource(String path,String name){worker.execute(()->{try{File dir=new File(getCacheDir(),"share");dir.mkdirs();File f=new File(dir,name.replaceAll("[/\\\\]","_"));try(InputStream in=readPath(path);OutputStream out=new FileOutputStream(f)){copy(in,out);}runOnUiThread(()->{Intent i=new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://cn.mathdesk.files/"+Uri.encode(f.getName())),name.toLowerCase(Locale.ROOT).endsWith(".pdf")?"application/pdf":name.toLowerCase(Locale.ROOT).endsWith(".doc")?"application/msword":"application/vnd.openxmlformats-officedocument.wordprocessingml.document").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);try{startActivity(i);}catch(Exception e){msg("请安装 WPS 或 PDF 阅读器打开原件");}});}catch(Exception e){msg("打开失败："+e.getMessage());}});}
  @JavascriptInterface public void pdfPage(String path,int page){worker.execute(()->{try{File f=new File(getCacheDir(),"page.pdf");try(InputStream in=readPath(path);OutputStream out=new FileOutputStream(f)){copy(in,out);}try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(f,ParcelFileDescriptor.MODE_READ_ONLY);PdfRenderer r=new PdfRenderer(fd)){if(page<1||page>r.getPageCount())throw new Exception("共 "+r.getPageCount()+" 页，请重新输入页码");try(PdfRenderer.Page p=r.openPage(page-1)){float scale=1600f/p.getWidth();Bitmap b=Bitmap.createBitmap(1600,(int)(p.getHeight()*scale),Bitmap.Config.ARGB_8888);b.eraseColor(Color.WHITE);p.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);ByteArrayOutputStream o=new ByteArrayOutputStream();b.compress(Bitmap.CompressFormat.PNG,100,o);b.recycle();String dest=saveImport(o.toByteArray(),".png");js("nativeImage",dest);}}}catch(Exception e){msg("页面导入失败："+e.getMessage());}});}
  @JavascriptInterface public void apiRequest(String request){
   final JSONObject p;final String id;
   try{p=new JSONObject(request);id=p.getString("id");}catch(Exception e){return;}
   final APIJob job=new APIJob();
   if(apiJobs.putIfAbsent(id,job)!=null)return;
   apiWorker.execute(()->{
    try {
     if(job.cancelled)return;
     URL url=new URL(p.getString("endpoint"));
     if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||url.getQuery()!=null||url.getRef()!=null)throw new Exception("接口必须使用纯 HTTPS 地址");
     String key=readKey();if(key.isEmpty())throw new Exception("请先填写 API Key");
     HttpURLConnection c=(HttpURLConnection)url.openConnection();job.connection=c;
     try {
      if(job.cancelled)return;
      c.setInstanceFollowRedirects(false);c.setConnectTimeout(20000);c.setReadTimeout(120000);
      JSONObject body=p.optJSONObject("body");
      boolean streaming=body!=null&&body.optBoolean("stream",false);
      c.setRequestProperty("Authorization","Bearer "+key);c.setRequestProperty("Accept",streaming?"text/event-stream, application/json":"application/json");
      c.setRequestMethod(body==null?"GET":"POST");
      apiProgress(id,job,"preparing",null);
      JSONArray images=p.optJSONArray("images");
      if(body!=null&&images!=null&&images.length()>0){
       JSONArray messages=body.getJSONArray("messages");JSONObject last=messages.getJSONObject(messages.length()-1);
       JSONArray parts=new JSONArray().put(new JSONObject().put("type","text").put("text",last.getString("content")));
       for(int i=0;i<images.length();i++){
        if(job.cancelled)return;
        String path=images.getString(i);byte[] image=bytes(readPath(path),8*1024*1024);
        parts.put(new JSONObject().put("type","image_url").put("image_url",new JSONObject().put("url","data:image/"+(path.endsWith(".png")?"png":"jpeg")+";base64,"+android.util.Base64.encodeToString(image,2))));
       }
       last.put("content",parts);
      }
      apiProgress(id,job,"connecting",null);
      if(body!=null){c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");byte[] payload=body.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(payload.length);try(OutputStream out=c.getOutputStream()){apiProgress(id,job,"uploading",null);for(int offset=0;offset<payload.length;offset+=16384){if(job.cancelled)return;out.write(payload,offset,Math.min(16384,payload.length-offset));}}}
      apiProgress(id,job,"waiting",null);
      int status=c.getResponseCode();
      if(status<200||status>=300)throw new Exception("HTTP "+status+"（"+url.getPath()+"）"+(status==404?"：接口路径或模型不存在，请核对服务商的 Base URL 与模型 ID":status==401||status==403?"：请检查密钥及权限":status==429?"：服务商限流或额度不足":status==400&&streaming?"：请求参数被拒绝，请确认模型支持流式 Chat Completions":"：服务请求失败"));
      JSONObject data;
      String contentType=c.getContentType();
      if(streaming&&contentType!=null&&contentType.toLowerCase(Locale.ROOT).contains("text/event-stream")){
       try(Reader reader=new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8)){
        data=ChatStream.read(reader,(delta,thinking)->{
         if(job.cancelled)throw new IOException("已取消");
         apiProgress(id,job,delta.isEmpty()?"thinking":"streaming",delta);
        });
       }
      }else{
       if(streaming)apiProgress(id,job,"buffered",null);
       data=new JSONObject(new String(bytes(c.getInputStream(),4*1024*1024),StandardCharsets.UTF_8));
      }
      if(!job.cancelled)js("nativeAPI",new JSONObject().put("id",id).put("data",data).toString());
     }finally{c.disconnect();}
    }catch(Exception e){if(!job.cancelled)try{js("nativeAPI",new JSONObject().put("id",id).put("error",e.getMessage()==null?"网络请求失败":e.getMessage()).toString());}catch(Exception ignored){}
    }finally{apiJobs.remove(id,job);}
   });
  }
  @JavascriptInterface public void exportDocx(String data){worker.execute(()->{try{byte[] b=Docx.make(new JSONObject(data),MainActivity.this);saveDialog(b,"application/vnd.openxmlformats-officedocument.wordprocessingml.document","数学讲义.docx");}catch(Exception e){msg("导出失败："+e.getMessage());}});}
  @JavascriptInterface public void exportMarkdown(String text){worker.execute(()->{try{saveDialog(text.getBytes(StandardCharsets.UTF_8),"text/markdown","数学讲义.md");}catch(Exception e){msg("导出失败："+e.getMessage());}});}
  @JavascriptInterface public void printPdf(String html){runOnUiThread(()->{
   if(printWeb!=null){msg("已有 PDF 导出正在进行，请先完成或关闭打印窗口");return;}
   final WebView view=new WebView(MainActivity.this);printWeb=view;
   view.getSettings().setJavaScriptEnabled(true);
   view.getSettings().setAllowFileAccess(false);view.getSettings().setAllowContentAccess(false);
   view.getSettings().setBlockNetworkLoads(true);
   view.setWebViewClient(new WebViewClient(){
    boolean started=false;
    public void onPageFinished(WebView v,String u){
     if(started)return;started=true;
     // onPageFinished alone does not guarantee that image decoding and font
     // layout have completed. Never open print preview on a half-loaded page.
     v.evaluateJavascript("window.__printReady='loading';Promise.all([document.fonts.ready,...Array.from(document.images).map(i=>i.decode())]).then(()=>{document.body.getBoundingClientRect();window.__printReady='ready';}).catch(()=>window.__printReady='error');",null);
     awaitPrintReady(v,0);
    }
   });
   view.loadDataWithBaseURL("https://app.local/",html,"text/html","UTF-8",null);
  });}
  @JavascriptInterface public String dataImage(String path){try{return "data:image/"+(path.endsWith(".png")?"png":"jpeg")+";base64,"+android.util.Base64.encodeToString(bytes(readPath(path),12*1024*1024),2);}catch(Exception e){return "";}}
  @JavascriptInterface public void backup(boolean includeApiKey){worker.execute(()->{try{ByteArrayOutputStream b=new ByteArrayOutputStream();try(ZipOutputStream z=new ZipOutputStream(b)){zip(z,"state.json",load().getBytes(StandardCharsets.UTF_8));if(includeApiKey)zip(z,BackupCredentials.ENTRY,BackupCredentials.encode(readKey()));File dir=new File(getFilesDir(),"local");File[] files=dir.listFiles();if(files!=null)for(File f:files)zip(z,"local/"+f.getName(),bytes(new FileInputStream(f),30*1024*1024));}saveDialog(b.toByteArray(),"application/zip","MathDesk备份.zip");}catch(Exception e){msg("备份失败："+e.getMessage());}});}
 }
 void apiProgress(String id,APIJob job,String stage,String delta)throws JSONException{
  if(!job.cancelled)js("nativeAPI",new JSONObject().put("id",id).put("event","progress").put("stage",stage).put("delta",delta).toString());
 }
 SecretKey secret()throws Exception{KeyStore k=KeyStore.getInstance("AndroidKeyStore");k.load(null);if(!k.containsAlias("api")){KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder("api",KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}return (SecretKey)k.getKey("api",null);}
 String readKey()throws Exception{String s=getPreferences(0).getString("key","");if(s.isEmpty())return "";String[] p=s.split(":");Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,android.util.Base64.decode(p[0],2)));return new String(c.doFinal(android.util.Base64.decode(p[1],2)),StandardCharsets.UTF_8);}
 static void copy(InputStream in,OutputStream out)throws IOException{byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1)out.write(b,0,n);}
 static void zip(ZipOutputStream z,String n,byte[] b)throws Exception{z.putNextEntry(new ZipEntry(n));z.write(b);z.closeEntry();}
 String saveImport(byte[] b,String ext)throws Exception{File dir=new File(getFilesDir(),"local");dir.mkdirs();String n=UUID.randomUUID()+ext;atomic(new File(dir,n),b);return "local/"+n;}
 void saveDialog(byte[] b,String mime,String name){runOnUiThread(()->{pending=b;pendingMime=mime;pendingName=name;Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name);startActivityForResult(i,102);});}
 protected void onActivityResult(int req,int result,Intent data){super.onActivityResult(req,result,data);if(req==106){receiveStudentExcel(result,data);return;}if(req==105){receivePaper(result,data);return;}if(req==103||req==104){receivePhoto(req,result,data);return;}if(req==102){receiveSavedExport(result,data);return;}if(result!=RESULT_OK||data==null)return;Uri uri=data.getData();if(req==101){String mode=importMode;worker.execute(()->{try{byte[] b=bytes(getContentResolver().openInputStream(uri),mode.equals("backup")?200*1024*1024:30*1024*1024);String name="导入资料";try(android.database.Cursor c=getContentResolver().query(uri,null,null,null,null)){if(c!=null&&c.moveToFirst())name=c.getString(c.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME));}if(mode.equals("backup")){restore(b);return;}if(mode.equals("image")){js("nativeImage",normalizePhoto(b));}else{String ext=name.toLowerCase().endsWith(".pdf")?".pdf":name.toLowerCase().endsWith(".docx")?".docx":name.toLowerCase().endsWith(".doc")?".doc":"";if(ext.isEmpty())throw new Exception("请选择 PDF、DOC 或 DOCX 文件");String path=saveImport(b,ext);js("nativeSource",new JSONObject().put("id",UUID.randomUUID().toString()).put("name",name).put("path",path).put("folder","我的导入").put("status","待拆题校对").toString());}}catch(Exception e){msg("导入失败："+e.getMessage());}});}}

 void receiveSavedExport(int result,Intent data){
  final byte[] out=pending;final String mime=pendingMime;
  pending=null;pendingMime=null;pendingName=null;
  if(result!=RESULT_OK||data==null)return;
  final Uri uri=data.getData();
  if(uri==null||out==null||mime==null){msg("保存失败，请重试");return;}
  worker.execute(()->{
   try{
    // Notify only after the stream closes successfully, so the viewer can
    // immediately read the complete file when the user presses Open.
    try(OutputStream stream=getContentResolver().openOutputStream(uri,"wt")){
     if(stream==null)throw new IOException("无法写入文件");
     stream.write(out);
    }
    SavedExport saved=new SavedExport(uri,mime);savedExport=saved;
    js("nativeFileSaved",new JSONObject().put("id",saved.id).toString());
   }catch(Exception e){msg("保存失败，请重试");}
  });
 }

 void studentExcelResult(String id,String name,String base64,String error,boolean cancelled){
  try{js("nativeStudentExcel",new JSONObject().put("id",id).put("name",name).put("base64",base64).put("error",error).put("cancelled",cancelled).toString());}catch(Exception ignored){}
 }
 void receiveStudentExcel(int result,Intent data){
  final String id=studentExcelId;studentExcelId="";
  if(id.isEmpty())return;
  if(result!=RESULT_OK||data==null||data.getData()==null){studentExcelResult(id,"","","",true);return;}
  final Uri uri=data.getData();
  worker.execute(()->{
   try{
    String name="";
    try(android.database.Cursor c=getContentResolver().query(uri,null,null,null,null)){
     if(c!=null&&c.moveToFirst())name=c.getString(c.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME));
    }
    String lower=name==null?"":name.toLowerCase(Locale.ROOT);
    if(!lower.endsWith(".xlsx")&&!lower.endsWith(".xls"))throw new IOException("请选择 .xlsx 或 .xls 格式的 Excel 表格");
    byte[] content=bytes(getContentResolver().openInputStream(uri),5*1024*1024);
    studentExcelResult(id,name,android.util.Base64.encodeToString(content,android.util.Base64.NO_WRAP),"",false);
   }catch(Exception e){studentExcelResult(id,"","","Excel 读取失败："+e.getMessage(),false);}
  });
 }
 void paperResult(String id,JSONObject document,String error,boolean cancelled){
  try{js("nativePaper",new JSONObject().put("id",id).put("document",document).put("error",error).put("cancelled",cancelled).toString());}catch(Exception ignored){}
 }
 void receivePaper(int result,Intent data){
  final String id=paperId;paperId="";
  if(result!=RESULT_OK||data==null||data.getData()==null){paperResult(id,null,"",true);return;}
  final Uri uri=data.getData();
  worker.execute(()->{
   ArrayList<String> created=new ArrayList<>();boolean success=false;
   try{
    if(cancelledPaper.equals(id))throw new IOException("已取消");
    String name="导入试卷.pdf";
    try(android.database.Cursor c=getContentResolver().query(uri,null,null,null,null)){if(c!=null&&c.moveToFirst())name=c.getString(c.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME));}
    byte[] raw=bytes(getContentResolver().openInputStream(uri),30*1024*1024);
    if(raw.length>2&&raw[0]=='P'&&raw[1]=='K'){
     String path=saveImport(raw,".docx");created.add(path);
     DocxImport.Result content=DocxImport.read(raw,new DocxImport.Media(){
      public void check()throws Exception{if(cancelledPaper.equals(id))throw new IOException("已取消");}
      public String save(byte[] bytes)throws Exception{check();String image=normalizePhoto(bytes);created.add(image);return image;}
      public String saveVector(byte[] bytes,String extension)throws Exception{check();String image=saveImport(bytes,"."+extension);created.add(image);return image;}
     });
     JSONArray parts=new JSONArray();for(DocxImport.Part part:content.parts)parts.put(new JSONObject().put("text",part.text).put("images",new JSONArray(part.images)));
     if(cancelledPaper.equals(id))throw new IOException("已取消");
     paperResult(id,new JSONObject().put("id",UUID.randomUUID().toString()).put("name",name).put("path",path).put("format","docx").put("numbering",content.numbering).put("pages",parts),"",false);success=true;return;
    }
    if(LegacyDocImport.matches(raw)){
     String path=saveImport(raw,".doc");created.add(path);
     DocxImport.Result content=LegacyDocImport.read(raw,new LegacyDocImport.Media(){
      public void check()throws Exception{if(cancelledPaper.equals(id))throw new IOException("已取消");}
      public String save(byte[] bytes)throws Exception{check();String image=normalizePhoto(bytes);created.add(image);return image;}
      public String saveVector(byte[] bytes,String extension)throws Exception{check();String image=saveImport(bytes,"."+extension);created.add(image);return image;}
     });
     JSONArray parts=new JSONArray();for(DocxImport.Part part:content.parts)parts.put(new JSONObject().put("text",part.text).put("images",new JSONArray(part.images)));
     if(cancelledPaper.equals(id))throw new IOException("已取消");
     paperResult(id,new JSONObject().put("id",UUID.randomUUID().toString()).put("name",name).put("path",path).put("format","doc").put("numbering","").put("pages",parts),"",false);success=true;return;
    }
    if(raw.length<5||raw[0]!='%'||raw[1]!='P'||raw[2]!='D'||raw[3]!='F'||raw[4]!='-')throw new IOException("请选择有效的 PDF、DOC 或 DOCX 文件");
    String path=saveImport(raw,".pdf");created.add(path);
    JSONArray pages=new JSONArray();
    try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(new File(getFilesDir(),path),ParcelFileDescriptor.MODE_READ_ONLY);PdfRenderer renderer=new PdfRenderer(fd)){
     int count=renderer.getPageCount();
     if(count<1||count>40)throw new IOException("支持 1–40 页试卷，请拆分后导入");
     for(int i=0;i<count;i++){
      if(cancelledPaper.equals(id))throw new IOException("已取消");
      try(PdfRenderer.Page page=renderer.openPage(i)){
       float scale=2200f/Math.max(page.getWidth(),page.getHeight());
       Bitmap bitmap=Bitmap.createBitmap(Math.max(1,Math.round(page.getWidth()*scale)),Math.max(1,Math.round(page.getHeight()*scale)),Bitmap.Config.ARGB_8888);
       try{
        bitmap.eraseColor(Color.WHITE);page.render(bitmap,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
        ByteArrayOutputStream out=new ByteArrayOutputStream();bitmap.compress(Bitmap.CompressFormat.JPEG,90,out);
        String image=saveImport(out.toByteArray(),".jpg");created.add(image);pages.put(image);
       }finally{bitmap.recycle();}
      }
      js("nativePaper",new JSONObject().put("id",id).put("progress",i+1).put("total",count).toString());
     }
    }
    if(cancelledPaper.equals(id))throw new IOException("已取消");
    paperResult(id,new JSONObject().put("id",UUID.randomUUID().toString()).put("name",name).put("path",path).put("pages",pages),"",false);success=true;
   }catch(Exception e){paperResult(id,null,"文件读取失败："+e.getMessage(),cancelledPaper.equals(id));}
   finally{if(!success)for(String path:created)new File(getFilesDir(),path).delete();}
  });
 }
 void photoResult(String id,String path,String error,boolean cancelled){
  try{js("nativePhoto",new JSONObject().put("id",id).put("path",path).put("error",error).put("cancelled",cancelled).toString());}catch(Exception ignored){}
 }
 void clearCamera(){
  if(cameraUri!=null)revokeUriPermission(cameraUri,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
  if(cameraFile!=null)cameraFile.delete();cameraUri=null;cameraFile=null;
 }
 void receivePhoto(int request,int result,Intent data){
  final String id=photoId;photoId="";
  final File captured=cameraFile;final Uri grant=cameraUri;cameraFile=null;cameraUri=null;
  if(grant!=null)revokeUriPermission(grant,Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
  if(result!=RESULT_OK){if(captured!=null)captured.delete();photoResult(id,"","",true);return;}
  final Uri picked=data==null?null:data.getData();
  worker.execute(()->{
   try{
    InputStream in;
    if(request==103){if(captured==null)throw new IOException("拍照结果已丢失，请重新拍摄");in=new FileInputStream(captured);}
    else{if(picked==null)throw new IOException("未选择图片");in=getContentResolver().openInputStream(picked);}
    String path=normalizePhoto(bytes(in,30*1024*1024));photoResult(id,path,"",false);
   }catch(Exception e){photoResult(id,"","图片导入失败："+e.getMessage(),false);}
   finally{if(captured!=null)captured.delete();}
  });
 }
 String normalizePhoto(byte[] data)throws Exception{
  BitmapFactory.Options options=new BitmapFactory.Options();options.inJustDecodeBounds=true;
  BitmapFactory.decodeByteArray(data,0,data.length,options);
  if(options.outWidth<1||options.outHeight<1)throw new IOException("图片无法解码");
  options.inSampleSize=1;
  while(Math.max(options.outWidth,options.outHeight)/options.inSampleSize>2400)options.inSampleSize*=2;
  options.inJustDecodeBounds=false;
  Bitmap bitmap=BitmapFactory.decodeByteArray(data,0,data.length,options);
  if(bitmap==null)throw new IOException("图片无法解码");
  try{
   int orientation=1;
   try{android.media.ExifInterface exif=new android.media.ExifInterface(new ByteArrayInputStream(data));orientation=exif.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,1);}catch(IOException ignored){}
   Matrix matrix=new Matrix();
   switch(orientation){
    case 2:matrix.setScale(-1,1);break;
    case 3:matrix.setRotate(180);break;
    case 4:matrix.setScale(1,-1);break;
    case 5:matrix.setRotate(90);matrix.postScale(-1,1);break;
    case 6:matrix.setRotate(90);break;
    case 7:matrix.setRotate(-90);matrix.postScale(-1,1);break;
    case 8:matrix.setRotate(-90);break;
   }
   if(!matrix.isIdentity()){
    Bitmap rotated=Bitmap.createBitmap(bitmap,0,0,bitmap.getWidth(),bitmap.getHeight(),matrix,true);
    if(rotated!=bitmap){bitmap.recycle();bitmap=rotated;}
   }
   // Flatten transparency on white and re-encode without location/EXIF metadata.
   Bitmap rgb=Bitmap.createBitmap(bitmap.getWidth(),bitmap.getHeight(),Bitmap.Config.ARGB_8888);
   try{
    Canvas canvas=new Canvas(rgb);canvas.drawColor(Color.WHITE);canvas.drawBitmap(bitmap,0,0,null);
    ByteArrayOutputStream out=new ByteArrayOutputStream();
    if(!rgb.compress(Bitmap.CompressFormat.JPEG,90,out))throw new IOException("图片压缩失败");
    return saveImport(out.toByteArray(),".jpg");
   }finally{rgb.recycle();}
  }finally{bitmap.recycle();}
 }
 void storeKey(String value)throws Exception {
  String encrypted="";
  if(!value.isEmpty()){
   Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,secret());
   encrypted=android.util.Base64.encodeToString(cipher.getIV(),2)+":"+android.util.Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),2);
  }
  storeEncryptedKey(encrypted);
 }
 void storeEncryptedKey(String encrypted)throws IOException {
  android.content.SharedPreferences.Editor edit=getPreferences(0).edit();
  if(encrypted.isEmpty())edit.remove("key");else edit.putString("key",encrypted);
  if(!edit.commit())throw new IOException("密钥保存失败");
 }
 void restore(byte[] data)throws Exception {
  Map<String,byte[]> all=new HashMap<>();int total=0;
  try(ZipInputStream z=new ZipInputStream(new ByteArrayInputStream(data))){
   ZipEntry e;while((e=z.getNextEntry())!=null){
    String n=e.getName();
    if(!n.equals("state.json")&&!n.equals(BackupCredentials.ENTRY)&&!n.matches("local/[a-zA-Z0-9][a-zA-Z0-9_.-]*"))throw new Exception("备份包含非法路径");
    if(all.containsKey(n))throw new Exception("备份包含重复文件");
    byte[] b=bytesNoClose(z,n.equals(BackupCredentials.ENTRY)?64*1024:n.equals("state.json")?MAX_STATE_BYTES:30*1024*1024);
    total+=b.length;if(total>200*1024*1024)throw new Exception("备份过大");all.put(n,b);
   }
  }
  if(!all.containsKey("state.json"))throw new Exception("缺少题库数据");
  JSONObject j=new JSONObject(new String(all.get("state.json"),StandardCharsets.UTF_8));
  if(j.getInt("schema")!=1||j.optJSONArray("questions")==null||j.optJSONArray("papers")==null)throw new Exception("备份格式不兼容");
  validateRestore(j,all);
  final String restoredKey=BackupCredentials.decode(all.get(BackupCredentials.ENTRY));
  String keyNotice=restoredKey==null?"此备份不含 API Key，保留当前密钥；未配置时需重新填写。":restoredKey.isEmpty()?"备份中未设置 API Key，将清除当前密钥。":"API Key 将随接口设置一起恢复，导入后无需重新填写。";
  runOnUiThread(()->new AlertDialog.Builder(this).setTitle("恢复 "+j.optJSONArray("questions").length()+" 道题及 "+(j.optJSONArray("stagedQuestions")==null?0:j.optJSONArray("stagedQuestions").length())+" 道暂存题目？")
   .setMessage("恢复将覆盖当前题库、暂存区、组卷和设置。建议先取消并导出当前备份。"+keyNotice)
   .setNegativeButton("取消",null).setPositiveButton("确认覆盖",(d,w)->worker.execute(()->{
    String previousKey=getPreferences(0).getString("key","");boolean keyChanged=false;
    try{
     for(Map.Entry<String,byte[]> e:all.entrySet())if(e.getKey().startsWith("local/")){
      File f=new File(getFilesDir(),e.getKey());f.getParentFile().mkdirs();atomic(f,e.getValue());
     }
     if(restoredKey!=null){keyChanged=true;storeKey(restoredKey);}
     atomic(new File(getFilesDir(),"state.json"),all.get("state.json"));
     runOnUiThread(()->web.reload());
    }catch(Exception e){
     if(keyChanged)try{storeEncryptedKey(previousKey);}catch(Exception rollback){msg("恢复失败，密钥回退失败，请检查 API 设置");return;}
     msg("恢复失败，题库和 API Key 未替换，请重试");
    }
   })).show());
 }
 void validateRestore(JSONObject state,Map<String,byte[]> files)throws Exception{
  JSONArray qs=state.getJSONArray("questions"),papers=state.getJSONArray("papers"),sources=state.getJSONArray("sources");state.getJSONArray("basket");state.getJSONObject("settings");state.getJSONArray("logs");state.getJSONArray("usage");
  for(int i=0;i<qs.length();i++)validateQuestion(qs.getJSONObject(i),files,0);
  if(state.has("stagedQuestions")){JSONArray staged=state.getJSONArray("stagedQuestions");for(int i=0;i<staged.length();i++)validateQuestion(staged.getJSONObject(i),files,0);}
  for(int i=0;i<papers.length();i++){JSONArray a=papers.getJSONObject(i).getJSONArray("questions");for(int k=0;k<a.length();k++)validateQuestion(a.getJSONObject(k),files,0);}
  HandoutMistakesValidation.validate(state,q->validateQuestion(q,files,0));
  for(int i=0;i<sources.length();i++){JSONObject o=sources.getJSONObject(i);if(!o.getString("id").matches("[A-Za-z0-9_-]+"))throw new Exception("资料编号无效");validatePath(o.getString("path"),files);}
 }
 void validateQuestion(JSONObject q,Map<String,byte[]> files,int depth)throws Exception{
  if(depth>100||!q.getString("id").matches("[A-Za-z0-9_-]+"))throw new Exception("题目结构无效");q.getString("stem");q.getJSONArray("tags");q.getJSONArray("methods");JSONArray images=q.getJSONArray("images");for(int i=0;i<images.length();i++)validatePath(images.getString(i),files);
  for(String key:new String[]{"answerImages","analysisImages"})if(q.has(key)){
   JSONArray response=q.getJSONArray(key);
   for(int i=0;i<response.length();i++){String path=response.getString(i);if(!path.matches("(local|questions)/[A-Za-z0-9][A-Za-z0-9_.-]*\\.(jpg|png)"))throw new Exception("答案解析图片路径无效");validatePath(path,files);}
  }
  if(q.has("sourceContextImages")){JSONArray context=q.getJSONArray("sourceContextImages");for(int i=0;i<context.length();i++)validatePath(context.getString(i),files);}
  if(q.has("diagrams")){
   JSONArray diagrams=q.getJSONArray("diagrams");if(diagrams.length()>8)throw new Exception("配图过多");
   for(int i=0;i<diagrams.length();i++){
    JSONObject d=diagrams.getJSONObject(i);
    for(String key:new String[]{"path","source"}){String path=d.getString(key);if(!path.matches("(local|questions)/[A-Za-z0-9][A-Za-z0-9_.-]*\\.(jpg|png)"))throw new Exception("配图路径无效");validatePath(path,files);}
    JSONArray bounds=d.getJSONArray("bounds");if(bounds.length()!=4)throw new Exception("配图范围无效");
    for(int k=0;k<4;k++){Object n=bounds.get(k);if(!(n instanceof Number)||!Double.isFinite(((Number)n).doubleValue())||((Number)n).doubleValue()<0||((Number)n).doubleValue()>1000)throw new Exception("配图范围无效");}
    if(bounds.getDouble(2)-bounds.getDouble(0)<5||bounds.getDouble(3)-bounds.getDouble(1)<5)throw new Exception("配图范围无效");
   }
  }
  for(String k:new String[]{"sourcePath","answerSourcePath"})if(q.has(k)&&!q.optString(k).isEmpty())validatePath(q.getString(k),files);
  JSONArray hs=q.optJSONArray("history");if(hs!=null)for(int i=0;i<hs.length();i++)validateQuestion(hs.getJSONObject(i).getJSONObject("value"),files,depth+1);
 }
 void validatePath(String p,Map<String,byte[]> files)throws Exception{
  if(!p.matches("(local|questions|sources)/[A-Za-z0-9][A-Za-z0-9_.-]*"))throw new Exception("附件路径无效");
  if(p.startsWith("local/")){if(!files.containsKey(p))throw new Exception("备份缺少附件："+p);}else{try(InputStream in=getAssets().open(p)){}catch(Exception e){throw new Exception("安装包中缺少内置附件");}}
 }
 byte[] bytesNoClose(InputStream in,int limit)throws Exception{ByteArrayOutputStream b=new ByteArrayOutputStream();byte[] a=new byte[8192];int n;while((n=in.read(a))!=-1){if(b.size()+n>limit)throw new Exception("文件过大");b.write(a,0,n);}return b.toByteArray();}
 void closePrint(WebView view){if(printWeb==view)printWeb=null;view.destroy();}
 void awaitPrintReady(WebView view,int attempt){
  if(isDestroyed()||printWeb!=view)return;
  view.evaluateJavascript("window.__printReady",state->{
   if(isDestroyed()||printWeb!=view)return;
   if("\"ready\"".equals(state)){
    final PrintDocumentAdapter delegate=view.createPrintDocumentAdapter("数学讲义");
    PrintDocumentAdapter adapter=new PrintDocumentAdapter(){
     public void onStart(){delegate.onStart();}
     public void onLayout(PrintAttributes oldAttributes,PrintAttributes newAttributes,CancellationSignal cancellation,LayoutResultCallback callback,Bundle extras){delegate.onLayout(oldAttributes,newAttributes,cancellation,callback,extras);}
     public void onWrite(PageRange[] pages,ParcelFileDescriptor destination,CancellationSignal cancellation,WriteResultCallback callback){delegate.onWrite(pages,destination,cancellation,callback);}
     public void onFinish(){try{delegate.onFinish();}finally{closePrint(view);}}
    };
    try{((PrintManager)getSystemService(PRINT_SERVICE)).print("数学讲义",adapter,new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).setMinMargins(PrintAttributes.Margins.NO_MARGINS).setResolution(new PrintAttributes.Resolution("pdf","PDF",300,300)).build());}
    catch(Exception e){closePrint(view);msg("PDF 导出失败，请重试");}
   }else if("\"error\"".equals(state)||attempt>=120){closePrint(view);msg("PDF 内容未完整加载，请检查题图后重试");}
   else view.postDelayed(()->awaitPrintReady(view,attempt+1),100);
  });
 }
 public void onBackPressed(){web.evaluateJavascript("goBack()",null);}
 protected void onDestroy(){
  for(APIJob job:apiJobs.values()){
   job.cancelled=true;HttpURLConnection c=job.connection;if(c!=null)new Thread(c::disconnect).start();
  }
  apiWorker.shutdownNow();worker.shutdown();
  if(isFinishing())clearCamera();
  if(printWeb!=null)closePrint(printWeb);
  super.onDestroy();
 }
}
