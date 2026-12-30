package cn.mathdesk;

import java.io.*;
import java.util.*;
import java.security.MessageDigest;
import org.apache.poi.hwpf.*;
import org.apache.poi.hwpf.usermodel.*;
import org.apache.poi.poifs.filesystem.POIFSFileSystem;

/** Word binary importer. Embedded OLE code is never executed; only stored preview images are read. */
public final class LegacyDocImport {
 public interface Media extends DocxImport.Media { String saveVector(byte[] bytes,String extension)throws Exception; }
 public static boolean matches(byte[] b){byte[] signature={(byte)0xd0,(byte)0xcf,0x11,(byte)0xe0,(byte)0xa1,(byte)0xb1,0x1a,(byte)0xe1};if(b.length<8)return false;for(int i=0;i<8;i++)if(b[i]!=signature[i])return false;return true;}
 public static DocxImport.Result read(byte[] data,Media media)throws Exception{
  if(!matches(data))throw new IOException("不是有效的二进制 Word 文件");
  media.check();
  try(POIFSFileSystem fs=new POIFSFileSystem(new ByteArrayInputStream(data))){
   if(!fs.getRoot().hasEntry("WordDocument"))throw new IOException("此文件不是 Word 文档，或已加密");
   HWPFDocumentCore doc;
   try{doc=new HWPFDocument(fs);}catch(org.apache.poi.hwpf.OldWordFileFormatException old){doc=new HWPFOldDocument(fs);}
   try(HWPFDocumentCore opened=doc){return extract(opened,media);}
  }catch(org.apache.poi.EncryptedDocumentException e){throw new IOException("此 Word 文件已加密，请解除密码后直接导入",e);}
 }
 private static DocxImport.Result extract(HWPFDocumentCore doc,Media media)throws Exception{
  Range range=doc.getRange();if(range.numParagraphs()>10000||range.text().length()>500000)throw new IOException("Word 正文过长，请拆分文件");
  DocxImport.Result out=new DocxImport.Result();DocxImport.Part current=new DocxImport.Part();
  Map<String,String> saved=new HashMap<>();Map<String,Integer> counters=new HashMap<>();
  Deque<Boolean> fieldResults=new ArrayDeque<>();
  HWPFDocument modern=doc instanceof HWPFDocument?(HWPFDocument)doc:null;
  for(int i=0;i<range.numParagraphs();i++){
   media.check();Paragraph p=range.getParagraph(i);DocxImport.Part block=new DocxImport.Part();boolean embedded=false;
   if(modern!=null&&p.isInList()){
    HWPFList list=p.getList();char level=(char)p.getIlvl();String key=p.getIlfo()+":"+(int)level;
    int n=counters.containsKey(key)?counters.get(key)+1:list.getStartAt(level);counters.put(key,n);
    for(int deeper=level+1;deeper<9;deeper++)counters.remove(p.getIlfo()+":"+deeper);
    block.text+="[自动编号：层级 "+((int)level+1)+"，序号 "+n+"，格式 "+list.getNumberFormat(level)+"] ";
   }
   for(int j=0;j<p.numCharacterRuns();j++){
    CharacterRun run=p.getCharacterRun(j);media.check();if(run.isMarkedDeleted())continue;
    String text=run.text();
    // A field's instruction is hidden; its cached result and equation preview remain visible.
    if(run.isOle2()||run.isObj())embedded=true;
    for(int k=0;k<text.length();k++){
     char c=text.charAt(k);
     if(c==0x13){fieldResults.push(false);continue;}
     if(c==0x14){if(!fieldResults.isEmpty()){fieldResults.pop();fieldResults.push(true);}continue;}
     if(c==0x15){if(!fieldResults.isEmpty())fieldResults.pop();continue;}
     if(fieldResults.contains(false))continue;
     if(c==1||c==8){
      byte[] picture=null;String extension="";
      if(modern!=null){
       if(c==1&&modern.getPicturesTable().hasPicture(run)){Picture pic=modern.getPicturesTable().extractPicture(run,true);picture=pic.getContent();extension=pic.suggestFileExtension();}
       else if(c==8){OfficeDrawing drawing=modern.getOfficeDrawingsMain().getOfficeDrawingAt(run.getStartOffset()+k);if(drawing!=null)picture=drawing.getPictureData();}
      }
      if(picture==null||picture.length==0)throw new IOException("第 "+(i+1)+" 段含没有可读取预览的绘图或对象，未继续导入以免遗漏条件");
      String path=saveImage(picture,extension,media,saved);if(!block.images.contains(path))block.images.add(path);block.text+="[题图 "+path+"]";continue;
     }
     if(c==7){block.text+=" | ";continue;}
     if(c=='\r'||c==11||c==12){block.text+='\n';continue;}
     if(c<32&&c!='\t')continue;
     if(run.isSymbol())throw new IOException("第 "+(i+1)+" 段含无法可靠解码的符号字体，请核对原文");
     short position=run.getSubSuperScriptIndex();
     block.text+=(position==1?"[上标]":position==2?"[下标]":"")+String.valueOf(c)+(position>0?"[/上下标]":"");
    }
   }
   if(embedded&&block.images.isEmpty())throw new IOException("第 "+(i+1)+" 段的嵌入公式/对象没有可读取的预览，未忽略其内容");
   if(block.text.trim().isEmpty()&&block.images.isEmpty())continue;
   if(block.text.length()>24000||block.images.size()>8)throw new IOException("Word 单段过大，请拆分文件");
   if(!current.text.isEmpty()&&(current.text.length()+block.text.length()>6000||current.images.size()+block.images.size()>8)){out.parts.add(current);current=new DocxImport.Part();}
   current.text+=block.text+"\n";for(String image:block.images)if(!current.images.contains(image))current.images.add(image);
   if(out.parts.size()>=40)throw new IOException("Word 超过 40 个内容段，请拆分文件");
  }
  if(!current.text.trim().isEmpty()||!current.images.isEmpty())out.parts.add(current);
  if(out.parts.isEmpty())throw new IOException("Word 中没有可读取的正文");
  return out;
 }
 private static String saveImage(byte[] bytes,String extension,Media media,Map<String,String> cache)throws Exception{
  if(bytes.length>8*1024*1024)throw new IOException("Word 单张题图过大");
  String hash=java.util.Arrays.toString(MessageDigest.getInstance("SHA-256").digest(bytes));if(cache.containsKey(hash))return cache.get(hash);
  // Inline equation previews are commonly EMF/WMF; rasterise these in the WebView.
  boolean emf="emf".equals(extension)||(bytes.length>44&&bytes[40]==0x20&&bytes[41]==0x45&&bytes[42]==0x4d&&bytes[43]==0x46);
  boolean wmf="wmf".equals(extension)||(bytes.length>4&&(bytes[0]&255)==0xd7&&(bytes[1]&255)==0xcd&&(bytes[2]&255)==0xc6&&(bytes[3]&255)==0x9a);
  String path=emf||wmf?media.saveVector(bytes,emf?"emf":"wmf"):media.save(bytes);cache.put(hash,path);return path;
 }
}
