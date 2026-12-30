package cn.mathdesk;

import org.json.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;
import android.graphics.BitmapFactory;

/** Editable text, lossless source images and vector formulas with PNG fallbacks. */
public final class Docx {
 static final double PAGE_WIDTH = 174 * 96 / 25.4, IMAGE_HEIGHT = 190 * 96 / 25.4, DIAGRAM_HEIGHT = 85 * 96 / 25.4;
 static final String FONT = "<w:rFonts w:ascii=\"Times New Roman\" w:hAnsi=\"Times New Roman\" w:eastAsia=\"宋体\" w:cs=\"Times New Roman\"/>";
 static String esc(String s) { return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replaceAll("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]",""); }
 static String textRun(String text, int size, boolean bold) {
  StringBuilder o = new StringBuilder("<w:r><w:rPr>"+FONT+"<w:sz w:val=\""+size+"\"/><w:szCs w:val=\""+size+"\"/>"+(bold?"<w:b/>":"")+"</w:rPr>");
  String[] lines=text.replace("\r\n","\n").replace('\r','\n').split("\n",-1);
  for(int i=0;i<lines.length;i++) {
   if(i>0)o.append("<w:br/>");
   String[] tabs=lines[i].split("\t",-1);
   for(int j=0;j<tabs.length;j++){if(j>0)o.append("<w:tab/>");o.append("<w:t xml:space=\"preserve\">").append(esc(tabs[j])).append("</w:t>");}
  }
  return o.append("</w:r>").toString();
 }
 static String paragraph(String runs, String properties) {
  return "<w:p><w:pPr>"+properties+"<w:widowControl/><w:kinsoku/><w:spacing w:after=\"0\" w:line=\"360\" w:lineRule=\"atLeast\"/></w:pPr>"+runs+"</w:p>";
 }
 static String heading(String text,int size,int after,boolean pageBreak) {
  return "<w:p><w:pPr><w:keepNext/><w:keepLines/>"+(pageBreak?"<w:pageBreakBefore/>":"")+"<w:spacing w:after=\""+after+"\" w:line=\""+(size*13)+"\" w:lineRule=\"atLeast\"/></w:pPr>"+textRun(text,size,true)+"</w:p>";
 }
 static String p(String text,boolean bold){return p(text,bold,24);}
 static String p(String text,boolean bold,int size){return paragraph(textRun(text,size,bold),"");}
 static int fontSize(JSONObject data,String key,int fallback){
  double value=data.optDouble(key,fallback);
  return (int)Math.round(Math.max(8,Math.min(72,Double.isFinite(value)&&value>0?value:fallback)))*2;
 }

 static final class Rich {
  final ZipOutputStream zip;
  final StringBuilder rel;
  final Map<String,String> media=new HashMap<>();
  int nextMedia=0,nextDrawing=0;
  int bodySize=24,answerSize=24;
  int sizeFor(String key){return key.equals("stem")?bodySize:answerSize;}
  Rich(ZipOutputStream zip,StringBuilder rel){this.zip=zip;this.rel=rel;}
  String imagePart(String key,String ext,byte[] bytes)throws Exception {
   if(media.containsKey(key))return media.get(key);
   String id="rImage"+(++nextMedia), file="image"+nextMedia+"."+ext;
   MainActivity.zip(zip,"word/media/"+file,bytes);
   rel.append("<Relationship Id=\"").append(id).append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/image\" Target=\"media/").append(file).append("\"/>");
   media.put(key,id);return id;
  }
  String drawing(String rid,String svgId,double width,double height,double depth,String description) {
   long cx=Math.round(width*9525),cy=Math.round(height*9525);int id=++nextDrawing;
   String svg=svgId==null?"":"<a:extLst><a:ext uri=\"{96DAC541-7B7A-43D3-8B79-37D633B846F1}\"><asvg:svgBlip xmlns:asvg=\"http://schemas.microsoft.com/office/drawing/2016/SVG/main\" r:embed=\""+svgId+"\"/></a:ext></a:extLst>";
   return "<w:r><w:rPr>"+FONT+"<w:sz w:val=\"24\"/><w:position w:val=\""+(-Math.round(depth*1.5))+"\"/></w:rPr><w:drawing><wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\"><wp:extent cx=\""+cx+"\" cy=\""+cy+"\"/><wp:effectExtent l=\"0\" t=\"0\" r=\"0\" b=\"0\"/><wp:docPr id=\""+id+"\" name=\"图片"+id+"\" descr=\""+esc(description)+"\"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect=\"1\"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"><pic:pic><pic:nvPicPr><pic:cNvPr id=\""+id+"\" name=\"图片"+id+"\"/><pic:cNvPicPr><a:picLocks noChangeAspect=\"1\"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed=\""+rid+"\" cstate=\"none\">"+svg+"</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\""+cx+"\" cy=\""+cy+"\"/></a:xfrm><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>";
  }
  String formulaRun(JSONObject run)throws Exception {
   String encoded=run.getString("png");if(encoded.length()>16000000)throw new IOException("公式图片过大");
   byte[] bytes=Base64.getDecoder().decode(encoded);
   BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,opt);
   double width=run.getDouble("width"),height=run.getDouble("height"),depth=run.optDouble("depth",0);
   if(opt.outWidth<=0||opt.outHeight<=0||!Double.isFinite(width)||!Double.isFinite(height)||!Double.isFinite(depth)||width<=0||height<=0||width>PAGE_WIDTH+1||height>IMAGE_HEIGHT+1||depth<0||depth>height)throw new IOException("公式尺寸无效");
   String rid=imagePart("png:"+encoded,"png",bytes),svgId=null;
   if(run.has("svg")) {
    String svg=run.getString("svg");
    if(svg.length()>8000000||!svg.startsWith("<svg ")||!svg.endsWith("</svg>")||svg.matches("(?is).*<(script|foreignObject|image|use|style)\\b.*")||svg.matches("(?is).*\\bon\\w+\\s*=.*")||svg.matches("(?is).*(href\\s*=|url\\s*\\(|<!).*"))throw new IOException("公式矢量图无效");
    svgId=imagePart("svg:"+svg,"svg",svg.getBytes("UTF-8"));
   }
   return drawing(rid,svgId,width,height,run.optBoolean("display")?0:depth,run.optString("source"));
  }
  String paragraph(JSONObject q,String key,String prefix)throws Exception {
   int size=sizeFor(key);
   JSONObject fields=q.optJSONObject("mathRuns");JSONArray runs=fields==null?null:fields.optJSONArray(key);
   String value=q.optString(key);if(value.isEmpty()&&(key.equals("answer")||key.equals("analysis")))return p(prefix+"无",false,size);
   if(runs==null){if(value.contains("$")||value.contains("\\(")||value.contains("\\["))throw new IOException("公式尚未准备，请重新导出");return p(prefix+value,false,size);}
   StringBuilder out=new StringBuilder(),line=new StringBuilder(textRun(prefix,size,false));boolean hasText=!prefix.isEmpty();
   for(int i=0;i<runs.length();i++) {
    JSONObject run=runs.getJSONObject(i);
    if(run.has("png")) {
     String drawing=formulaRun(run);
     boolean ownLine=run.optBoolean("ownLine",run.optBoolean("wrapped"));
     if(run.optBoolean("display")&&!ownLine&&i==0&&!prefix.isEmpty()) {
      line.append(drawing);out.append(Docx.paragraph(line.toString(),""));line.setLength(0);hasText=false;
     }else if(run.optBoolean("display")) {
      if(hasText)out.append(Docx.paragraph(line.toString(),ownLine?"<w:keepNext/>":""));line.setLength(0);hasText=false;
      out.append("<w:p><w:pPr><w:keepLines/><w:jc w:val=\"center\"/><w:spacing w:before=\"120\" w:after=\"120\"/></w:pPr>").append(drawing).append("</w:p>");
     }else{line.append(drawing);if(i+1<runs.length()&&runs.getJSONObject(i+1).optString("text").matches("(?s)^[，。；：、！？）\\],.;:!?].*"))line.append(textRun("\u2060",size,false));hasText=true;}
    }else {
     String text=run.optString("text").replace("\r\n","\n").replace('\r','\n');
     if(i>0&&runs.getJSONObject(i-1).optBoolean("display")&&text.startsWith("\n"))text=text.substring(1);
     if(i+1<runs.length()&&runs.getJSONObject(i+1).optBoolean("display")&&text.endsWith("\n"))text=text.substring(0,text.length()-1);
     String[] lines=text.split("\n",-1);
     for(int j=0;j<lines.length;j++) {
      if(j>0){out.append(Docx.paragraph(line.length()==0?textRun("",size,false):line.toString(),""));line.setLength(0);hasText=false;}
      if(!lines[j].isEmpty()){line.append(textRun(lines[j],size,false));hasText=true;}
     }
    }
   }
   if(hasText)out.append(Docx.paragraph(line.toString(),""));String result=out.toString();int firstEnd=result.indexOf("</w:p>");if(!prefix.isEmpty()&&firstEnd<result.lastIndexOf("</w:p>")&&!result.substring(0,firstEnd).contains("<w:keepNext/>"))result=result.replaceFirst("<w:pPr>","<w:pPr><w:keepNext/>");return result;
  }
  String questionImage(String path,boolean diagram,MainActivity activity)throws Exception {
   return questionImage(path,diagram,activity,"");
  }
  String questionImage(String path,boolean diagram,MainActivity activity,String prefix)throws Exception {
   byte[] bytes=activity.bytes(activity.readPath(path),12*1024*1024);
   BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,opt);
   if(opt.outWidth<=0||opt.outHeight<=0)throw new IOException("题图无法读取");
   double scale=Math.min(1,Math.min((PAGE_WIDTH-(prefix.isEmpty()?0:32))/opt.outWidth,(diagram?DIAGRAM_HEIGHT:IMAGE_HEIGHT)/opt.outHeight));
   String rid=imagePart("path:"+path,path.toLowerCase(Locale.ROOT).endsWith(".png")?"png":"jpg",bytes);
   String picture="<w:p><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before=\""+(prefix.isEmpty()?120:0)+"\" w:after=\"120\"/></w:pPr>"+drawing(rid,null,opt.outWidth*scale,opt.outHeight*scale,0,"题目配图")+"</w:p>";
   if(prefix.isEmpty())return picture;
   // A borderless row aligns the number with the top of a source image in
   // Word/WPS, without relying on renderer-specific baseline offsets.
   return "<w:tbl><w:tblPr><w:tblW w:w=\"9864\" w:type=\"dxa\"/><w:tblLayout w:type=\"fixed\"/><w:tblCellMar><w:top w:w=\"0\" w:type=\"dxa\"/><w:left w:w=\"0\" w:type=\"dxa\"/><w:bottom w:w=\"0\" w:type=\"dxa\"/><w:right w:w=\"0\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w=\"480\"/><w:gridCol w:w=\"9384\"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w=\"480\" w:type=\"dxa\"/><w:vAlign w:val=\"top\"/></w:tcPr>"+p(prefix,false,bodySize)+"</w:tc><w:tc><w:tcPr><w:tcW w:w=\"9384\" w:type=\"dxa\"/><w:vAlign w:val=\"top\"/></w:tcPr>"+picture+"</w:tc></w:tr></w:tbl>";
  }
 }
 static boolean sourceImage(JSONObject q){return "source-image".equals(q.optString("contentMode"));}
 static JSONArray responseImages(JSONObject q,String key)throws Exception {
  String prepared="export"+Character.toUpperCase(key.charAt(0))+key.substring(1)+"Images";
  return q.has(prepared)?q.getJSONArray(prepared):q.optJSONArray(key+"Images");
 }
 static void appendResponse(StringBuilder doc,Rich rich,JSONObject q,String key,String prefix,MainActivity activity)throws Exception {
  JSONArray images=responseImages(q,key);
  boolean hasImages=images!=null&&images.length()>0;
  doc.append(hasImages&&q.optString(key).trim().isEmpty()?p(prefix,false,rich.sizeFor(key)):rich.paragraph(q,key,prefix));
  if(hasImages)for(int i=0;i<images.length();i++)doc.append(rich.questionImage(images.getString(i),false,activity));
 }
 static JSONArray questionImages(JSONObject q)throws Exception {
  if(q.has("exportImages"))return q.getJSONArray("exportImages");
  if(sourceImage(q)||q.optString("stem").trim().isEmpty())return q.optJSONArray("images");
  JSONArray diagrams=q.optJSONArray("diagrams"),paths=new JSONArray();
  if(diagrams!=null&&diagrams.length()>0){for(int i=0;i<diagrams.length();i++)paths.put(diagrams.getJSONObject(i).getString("path"));return paths;}
  // Missing crops are warned about by the export UI and do not block export.
  return paths;
 }
 static byte[] make(JSONObject data,MainActivity activity)throws Exception {
  JSONArray qs=data.getJSONArray("questions");ByteArrayOutputStream out=new ByteArrayOutputStream();
  try(ZipOutputStream zip=new ZipOutputStream(out)) {
   StringBuilder doc=new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?><w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:wp=\"http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing\" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:pic=\"http://schemas.openxmlformats.org/drawingml/2006/picture\"><w:body>");
   StringBuilder rel=new StringBuilder("<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">");
   Rich rich=new Rich(zip,rel);
   rich.bodySize=fontSize(data,"exportBodyFont",12);
   rich.answerSize=fontSize(data,"exportAnswerFont",12);
   int titleSize=fontSize(data,"exportTitleFont",20);
   String content=data.optString("exportContent","all");
   int sections="questions".equals(content)?1:"answers".equals(content)?2:3;
   JSONArray selection=data.optJSONArray("exportContent");
   String[] keys={"questions","answers","analysis"};
   String[] titles=selection==null ? new String[]{"一、题目","二、集中答案","三、题目与解析"} : new String[]{"题目","集中答案","解析"};
   boolean[] included={true,sections>=2,sections==3};
   if(selection!=null) {
    for(int section=0;section<keys.length;section++) {
     included[section]=false;
     for(int i=0;i<selection.length();i++)if(keys[section].equals(selection.optString(i)))included[section]=true;
    }
   }
   boolean firstSection=true;
   for(int section=0;section<keys.length;section++) {
    if(!included[section])continue;
    boolean legacyReview=selection==null&&section==2;
    doc.append(heading(data.optString("title","数学讲义"),titleSize,240,!firstSection));
    firstSection=false;
    doc.append(heading(titles[section],(int)Math.round(titleSize*0.8),240,false));
    for(int i=0;i<qs.length();i++) {
     JSONObject q=qs.getJSONObject(i);int questionStart=doc.length();String prefix=(i+1)+". ";
     if(section==0||legacyReview) {
      if((!sourceImage(q)||q.optBoolean("showTranscription"))&&!q.optString("stem").trim().isEmpty()){String stem=rich.paragraph(q,"stem",prefix);prefix="";if(q.optString("stem").length()<1200)stem=stem.replaceAll("<w:pPr>(?!<w:keepNext/>)","<w:pPr><w:keepNext/>");doc.append(stem);}
      JSONArray images=questionImages(q);
      boolean diagrams=!sourceImage(q)&&!q.optString("stem").trim().isEmpty();
      if(images!=null)for(int k=0;k<images.length();k++){doc.append(rich.questionImage(images.getString(k),diagrams,activity,prefix));prefix="";}
      if(!prefix.isEmpty()){doc.append(p(prefix,false,rich.bodySize));prefix="";}
     }
     if(section==0) {
      int n=Math.max(0,Math.min(10,data.optInt("spacing",2)));
      for(int l=0;l<n;l++)doc.append("<w:p><w:pPr><w:spacing w:after=\"0\" w:line=\"360\" w:lineRule=\"exact\"/></w:pPr></w:p>");
     }
     if(section==1||legacyReview){appendResponse(doc,rich,q,"answer",prefix+"答案：",activity);prefix="";}
     if(section==2){
      appendResponse(doc,rich,q,"analysis",prefix+"原解析：",activity);
      if(!q.optString("confirmedAnalysis").isEmpty())doc.append(rich.paragraph(q,"confirmedAnalysis","核验解析："));
     }
     if(q.optBoolean("exportKeepTogether")){String question=doc.substring(questionStart).replaceAll("<w:pPr>(?!<w:keepNext/>)","<w:pPr><w:keepNext/>");doc.setLength(questionStart);doc.append(question);}
     doc.append("<w:p><w:pPr><w:spacing w:after=\"0\" w:line=\"240\" w:lineRule=\"exact\"/></w:pPr></w:p>");
    }
   }
   doc.append("<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1021\" w:bottom=\"1021\" w:left=\"1021\" w:right=\"1021\"/></w:sectPr></w:body></w:document>");
   String[] names={"styles","settings","fontTable"};
   for(String name:names)rel.append("<Relationship Id=\"r").append(name).append("\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/").append(name).append("\" Target=\"").append(name).append(".xml\"/>");
   rel.append("</Relationships>");
   MainActivity.zip(zip,"word/document.xml",doc.toString().getBytes("UTF-8"));
   MainActivity.zip(zip,"word/_rels/document.xml.rels",rel.toString().getBytes("UTF-8"));
   MainActivity.zip(zip,"word/styles.xml",("<w:styles xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:docDefaults><w:rPrDefault><w:rPr>"+FONT+"<w:sz w:val=\"24\"/><w:lang w:val=\"en-US\" w:eastAsia=\"zh-CN\"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl/><w:kinsoku/><w:spacing w:after=\"0\" w:line=\"360\" w:lineRule=\"atLeast\"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>").getBytes("UTF-8"));
   MainActivity.zip(zip,"word/settings.xml",("<w:settings xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:doNotAutoCompressPictures/><w:compat><w:compatSetting w:name=\"compatibilityMode\" w:uri=\"http://schemas.microsoft.com/office/word\" w:val=\"15\"/></w:compat></w:settings>").getBytes("UTF-8"));
   MainActivity.zip(zip,"word/fontTable.xml",("<w:fonts xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:font w:name=\"宋体\"><w:altName w:val=\"SimSun\"/><w:family w:val=\"roman\"/><w:charset w:val=\"86\"/></w:font><w:font w:name=\"Times New Roman\"><w:family w:val=\"roman\"/></w:font></w:fonts>").getBytes("UTF-8"));
   MainActivity.zip(zip,"_rels/.rels","<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"><Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"word/document.xml\"/></Relationships>".getBytes("UTF-8"));
   StringBuilder types=new StringBuilder("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Default Extension=\"png\" ContentType=\"image/png\"/><Default Extension=\"jpg\" ContentType=\"image/jpeg\"/><Default Extension=\"svg\" ContentType=\"image/svg+xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/>");
   for(String name:names)types.append("<Override PartName=\"/word/").append(name).append(".xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.").append(name).append("+xml\"/>");
   MainActivity.zip(zip,"[Content_Types].xml",types.append("</Types>").toString().getBytes("UTF-8"));
  }
  return out.toByteArray();
 }
}
