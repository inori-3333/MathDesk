package cn.mathdesk;

import java.io.*;
import java.util.*;
import java.util.zip.*;
import javax.xml.parsers.*;
import javax.xml.transform.*;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.w3c.dom.*;

/** Extracts bounded DOCX content without fetching external resources or executing embedded objects. */
public final class DocxImport {
 public interface Media { String save(byte[] bytes) throws Exception; void check() throws Exception;
  default String saveVector(byte[] bytes,String extension)throws Exception { throw new IOException("不支持此 Word 矢量预览"); }
 }
 public static final class Part { public String text=""; public final List<String> images=new ArrayList<>(); }
 public static final class Result { public final List<Part> parts=new ArrayList<>(); public String numbering=""; }
 private final Map<String,byte[]> entries=new HashMap<>();
 private final Map<String,String> relations=new HashMap<>(), saved=new HashMap<>();
 private final Media media;
 private DocxImport(Media media){this.media=media;}
 public static Result read(byte[] raw,Media media)throws Exception{return new DocxImport(media).parse(raw);}
 private Document xml(byte[] bytes)throws Exception{
  if(bytes==null)throw new IOException("Word 文件缺少正文");
  // Android DOM implementations do not consistently support Xerces feature flags.
  // Decode supported OOXML encodings first and reject DTDs before invoking any parser.
  String encoding="UTF-8";
  if(bytes.length>=2){if((bytes[0]&255)==255&&(bytes[1]&255)==254||bytes[0]=='<'&&bytes[1]==0)encoding="UTF-16LE";
   else if((bytes[0]&255)==254&&(bytes[1]&255)==255||bytes[0]==0&&bytes[1]=='<')encoding="UTF-16BE";}
  String text=java.nio.charset.Charset.forName(encoding).newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(bytes)).toString();
  if(text.startsWith("\uFEFF"))text=text.substring(1);
  if(text.indexOf('\0')>=0||text.contains("<!DOCTYPE")||text.contains("<!ENTITY"))throw new IOException("不支持含 DTD/实体声明的 Word 文件");
  DocumentBuilderFactory f=DocumentBuilderFactory.newInstance();f.setNamespaceAware(true);f.setExpandEntityReferences(false);
  DocumentBuilder builder=f.newDocumentBuilder();
  builder.setEntityResolver((publicId,systemId)->{throw new org.xml.sax.SAXException("禁止外部实体");});
  return builder.parse(new org.xml.sax.InputSource(new StringReader(text)));
 }
 private static String serialize(Node node)throws Exception{
  Transformer t=TransformerFactory.newInstance().newTransformer();t.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION,"yes");
  StringWriter out=new StringWriter();t.transform(new DOMSource(node),new StreamResult(out));return out.toString();
 }
 private static String escape(String text){return text.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;");}
 private static String wordAttribute(Element e,String name){
  String value=e.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main",name);
  if(value.isEmpty())value=e.getAttribute("w:"+name);
  return value;
 }
 private static void numberingReferences(Document doc,Set<String> ids){
  NodeList refs=doc.getElementsByTagNameNS("*","numId");
  for(int i=0;i<refs.getLength();i++)ids.add(wordAttribute((Element)refs.item(i),"val"));
 }
 private String usedNumbering(Document doc)throws Exception{
  Document numbering=xml(entries.get("word/numbering.xml"));
  Set<String> ids=new HashSet<>(),abstractIds=new HashSet<>();numberingReferences(doc,ids);
  // Style-based list references also need their definitions, including overrides.
  if(entries.containsKey("word/styles.xml"))numberingReferences(xml(entries.get("word/styles.xml")),ids);
  NodeList nums=numbering.getElementsByTagNameNS("*","num");
  for(int i=0;i<nums.getLength();i++){
   Element num=(Element)nums.item(i);if(!ids.contains(wordAttribute(num,"numId")))continue;
   NodeList refs=num.getElementsByTagNameNS("*","abstractNumId");
   for(int j=0;j<refs.getLength();j++)abstractIds.add(wordAttribute((Element)refs.item(j),"val"));
  }
  Element root=numbering.getDocumentElement();
  for(Node n=root.getFirstChild();n!=null;){Node next=n.getNextSibling();
   boolean keep=n instanceof Element&&("num".equals(n.getLocalName())&&ids.contains(wordAttribute((Element)n,"numId"))||"abstractNum".equals(n.getLocalName())&&abstractIds.contains(wordAttribute((Element)n,"abstractNumId")));
   if(!keep)root.removeChild(n);n=next;
  }
  String result=serialize(root);if(result.length()>40000)throw new IOException("Word 实际使用的自动编号定义过大");
  return result;
 }
 private static String floatingPosition(Element image){
  for(Node n=image.getParentNode();n instanceof Element;n=n.getParentNode()){
   Element e=(Element)n;
   if("anchor".equals(e.getLocalName())){
    StringBuilder info=new StringBuilder("；浮动图片，当前位置只是 XML 锚点，不代表所属题目");
    for(String axis:new String[]{"positionH","positionV"}){
     NodeList list=e.getElementsByTagNameNS("*",axis);if(list.getLength()==0)continue;
     Element pos=(Element)list.item(0);String ref=pos.getAttribute("relativeFrom");
     if(!ref.matches("[A-Za-z]{1,24}"))continue;
     info.append("；").append("positionH".equals(axis)?"横向":"纵向").append("相对 ").append(ref);
     NodeList offset=pos.getElementsByTagNameNS("*","posOffset"),align=pos.getElementsByTagNameNS("*","align");
     if(offset.getLength()>0){String value=offset.item(0).getTextContent().trim();if(value.matches("-?\\d{1,12}"))info.append(" 偏移 ").append(String.format(Locale.ROOT,"%.2f",Long.parseLong(value)/12700.0)).append("pt");}
     else if(align.getLength()>0){String value=align.item(0).getTextContent().trim();if(value.matches("[A-Za-z]{1,16}"))info.append(' ').append(value);}
    }
    return info.toString();
   }
   if("shape".equals(e.getLocalName())&&e.getAttribute("style").matches("(?s).*position\\s*:\\s*absolute.*"))return "；浮动图片，当前位置只是 XML 锚点，不代表所属题目";
   if("inline".equals(e.getLocalName())||"object".equals(e.getLocalName()))break;
  }
  return "";
 }
 private static void mathXML(Node node,StringBuilder out){
  if(node.getNodeType()==Node.TEXT_NODE){out.append(escape(node.getNodeValue()));return;}
  if(node.getNodeType()!=Node.ELEMENT_NODE)return;
  String local=node.getLocalName(),ns=node.getNamespaceURI();
  // Repeated font/size/language metadata can dwarf the equation and split one
  // question across many segments. Preserve mathematical structure and style.
  if("rFonts".equals(local)||"sz".equals(local)||"szCs".equals(local)||"lang".equals(local)||"color".equals(local))return;
  String name=(ns!=null&&ns.endsWith("/math")?"m:":"w:")+local;
  StringBuilder children=new StringBuilder();for(Node c=node.getFirstChild();c!=null;c=c.getNextSibling())mathXML(c,children);
  if(children.length()==0&&("rPr".equals(local)||"ctrlPr".equals(local)))return;
  out.append('<').append(name);
  if("oMath".equals(local))out.append(" xmlns:m=\"http://schemas.openxmlformats.org/officeDocument/2006/math\" xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"");
  NamedNodeMap attrs=node.getAttributes();for(int i=0;i<attrs.getLength();i++){Node a=attrs.item(i);if("val".equals(a.getLocalName()))out.append(a.getNamespaceURI()!=null&&a.getNamespaceURI().endsWith("/math")?" m:val=\"":" w:val=\"").append(escape(a.getNodeValue())).append('"');}
  if(children.length()==0)out.append("/>");else out.append('>').append(children).append("</").append(name).append('>');
 }
 private Result parse(byte[] raw)throws Exception{
  int total=0,count=0;
  try(ZipInputStream zip=new ZipInputStream(new ByteArrayInputStream(raw))){ZipEntry entry;
   while((entry=zip.getNextEntry())!=null){media.check();if(++count>3000)throw new IOException("Word 内部文件过多");
    ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[8192];int n;
    while((n=zip.read(buffer))!=-1){media.check();total+=n;if(total>60*1024*1024||out.size()+n>12*1024*1024)throw new IOException("Word 解压内容过大");out.write(buffer,0,n);}
    if(entries.put(entry.getName(),out.toByteArray())!=null)throw new IOException("Word 内部文件重复");
   }
  }
  Document doc=xml(entries.get("word/document.xml"));
  byte[] rel=entries.get("word/_rels/document.xml.rels");
  if(rel!=null){NodeList list=xml(rel).getElementsByTagNameNS("*","Relationship");for(int i=0;i<list.getLength();i++){
   Element e=(Element)list.item(i);if(!"External".equals(e.getAttribute("TargetMode")))relations.put(e.getAttribute("Id"),e.getAttribute("Target"));
  }}
  Result result=new Result();
  if(entries.containsKey("word/numbering.xml"))result.numbering=usedNumbering(doc);
  NodeList bodies=doc.getElementsByTagNameNS("*","body");if(bodies.getLength()!=1)throw new IOException("无效 Word 正文");
  Part current=new Part();
  for(Node node=bodies.item(0).getFirstChild();node!=null;node=node.getNextSibling()){
   media.check();Part block=new Part();extract(node,block);
   // Some papers put the entire multiple-choice section in one table.
   // Split oversized tables at row boundaries, never through a cell/formula.
   if("tbl".equals(node.getLocalName())&&(block.text.length()>24000||block.images.size()>64)){
    for(Node row=node.getFirstChild();row!=null;row=row.getNextSibling())if("tr".equals(row.getLocalName())){
     media.check();Part rowBlock=new Part();extract(row,rowBlock);current=appendBlock(result,current,rowBlock);
    }
   }else current=appendBlock(result,current,block);
  }
  if(!current.text.trim().isEmpty()||!current.images.isEmpty())result.parts.add(current);
  if(result.parts.isEmpty())throw new IOException("Word 中没有可读取的正文或题图");
  if(result.parts.size()>40)throw new IOException("Word 超过 40 个内容段，请拆分后导入");
  return result;
 }
 private static Part appendBlock(Result result,Part current,Part block)throws IOException{
  if(block.text.trim().isEmpty()&&block.images.isEmpty())return current;
  if(block.text.length()>24000||block.images.size()>64)throw new IOException("Word 单个段落或表格行过大，请拆分后导入");
  if(!current.text.isEmpty()&&(current.text.length()+block.text.length()>6000||current.images.size()+block.images.size()>48)){result.parts.add(current);current=new Part();}
  current.text+=block.text+"\n";for(String image:block.images)if(!current.images.contains(image))current.images.add(image);
  return current;
 }
 private void extract(Node node,Part part)throws Exception{
  if(node.getNodeType()!=Node.ELEMENT_NODE)return;
  String name=node.getLocalName();Element e=(Element)node;
  if("object".equals(name)){
   // Read only the static preview. Never open the OLE relationship or its code.
   NodeList previews=e.getElementsByTagNameNS("*","imagedata");
   if(previews.getLength()==0)previews=e.getElementsByTagNameNS("*","blip");
   if(previews.getLength()==0)throw new IOException("Word 嵌入对象缺少静态预览，请转成图片或 PDF");
   for(int i=0;i<previews.getLength();i++)extract(previews.item(i),part);
   return;
  }
  if(("drawing".equals(name)&&e.getElementsByTagNameNS("*","blip").getLength()==0)||("shape".equals(name)&&e.getElementsByTagNameNS("*","imagedata").getLength()==0)||"sym".equals(name))throw new IOException("Word 含无法直接读取的绘图或符号字体，请转为图片/普通字符后重试，或使用 PDF");
  if("oMath".equals(name)){StringBuilder math=new StringBuilder();mathXML(node,math);part.text+="\n[Word公式 OMML]"+math+"[/Word公式]\n";return;}
  if("OLEObject".equals(name)||"object".equals(name)||"chart".equals(name)||"altChunk".equals(name))throw new IOException("Word 含旧式公式对象、图表或嵌入内容，请转为新版 Word 公式/图片后重试，或使用 PDF");
  if("numPr".equals(name)){part.text+="[段落编号定义]"+serialize(node);return;}
  if("blip".equals(name)||"imagedata".equals(name)){
   String id=e.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","embed");
   if(id.isEmpty())id=e.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
   String target=relations.get(id);
   if(target==null||!target.matches("media/[A-Za-z0-9_.-]+"))throw new IOException("Word 含外链或无法读取的图片，请将图片嵌入文件后重试");
   String path=saved.get(target);
   if(path==null){byte[] bytes=entries.get("word/"+target);if(bytes==null)throw new IOException("Word 题图缺失");
    String lower=target.toLowerCase(Locale.ROOT);path=lower.endsWith(".emf")||lower.endsWith(".wmf")?media.saveVector(bytes,lower.endsWith(".emf")?"emf":"wmf"):media.save(bytes);saved.put(target,path);}
   if(!part.images.contains(path))part.images.add(path);part.text+="[题图 "+path+floatingPosition(e)+"]";return;
  }
  if("t".equals(name)){part.text+=node.getTextContent();return;}
  if("tab".equals(name)){part.text+="\t";return;}
  if("br".equals(name)){part.text+="\n";return;}
  // Keep superscript/subscript as explicit data rather than silently flattening exponents.
  if("r".equals(name)){
   NodeList positions=e.getElementsByTagNameNS("*","vertAlign");
   if(positions.getLength()>0){String pos=((Element)positions.item(0)).getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main","val");part.text+="["+pos+"]";}
   for(Node child=node.getFirstChild();child!=null;child=child.getNextSibling())extract(child,part);
   if(positions.getLength()>0)part.text+="[/上下标]";return;
  }
  if("AlternateContent".equals(name)){
   Node choice=null;for(Node c=node.getFirstChild();c!=null;c=c.getNextSibling())if("Choice".equals(c.getLocalName())){choice=c;break;}
   if(choice==null)for(Node c=node.getFirstChild();c!=null;c=c.getNextSibling())if("Fallback".equals(c.getLocalName())){choice=c;break;}
   if(choice!=null)extract(choice,part);return;
  }
  for(Node child=node.getFirstChild();child!=null;child=child.getNextSibling())extract(child,part);
  if("tc".equals(name))part.text+=" | ";
  if("p".equals(name)||"tr".equals(name))part.text+="\n";
 }
}
