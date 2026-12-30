package cn.mathdesk;

import java.io.*;
import org.json.*;

/** Bounded SSE decoder. Transport chunks need not align with UTF-8, lines or events. */
final class ChatStream {
 interface Listener { void update(String delta, boolean thinking) throws Exception; }
 static JSONObject read(Reader input, Listener listener) throws Exception {
  BufferedReader reader=new BufferedReader(input);
  StringBuilder line=new StringBuilder(), data=new StringBuilder();
  Decoder decoder=new Decoder(listener);
  int ch, total=0; boolean first=true, cr=false;
  while((ch=reader.read())!=-1){
   // Small reasoning deltas repeat the SSE JSON envelope thousands of times.
   // Bound transport separately from each event and the retained answer.
   if(++total>32*1024*1024)throw new IOException("服务返回内容超过容量限制");
   if(first){first=false;if(ch==0xfeff)continue;}
   if(cr&&ch=='\n'){cr=false;continue;} cr=false;
   if(ch=='\r'||ch=='\n'){
    cr=ch=='\r';
    if(line.length()==0){if(dispatch(data,decoder))return decoder.result();}
    else if(line.toString().startsWith("data:")){
     String value=line.substring(5);if(value.startsWith(" "))value=value.substring(1);
     if(data.length()+value.length()>1024*1024)throw new IOException("服务返回单条事件过大");
     if(data.length()>0)data.append('\n'); data.append(value);
    }
    line.setLength(0);
   }else {if(line.length()>=1024*1024)throw new IOException("服务返回单行内容过大");line.append((char)ch);}
  }
  if(line.toString().startsWith("data:")){
   String value=line.substring(5).trim();
   if(data.length()+value.length()>1024*1024)throw new IOException("服务返回单条事件过大");
   if(data.length()>0)data.append('\n');data.append(value);
  }
  boolean done=dispatch(data,decoder);
  if(!done&&!decoder.finished)throw new IOException("连接已中断，回复未完成，请重试");
  return decoder.result();
 }
 private static boolean dispatch(StringBuilder data,Decoder decoder)throws Exception{
  if(data.length()==0)return false;
  String event=data.toString();data.setLength(0);
  if("[DONE]".equals(event.trim()))return true;
  decoder.accept(new JSONObject(event));return false;
 }
 private static final class Decoder {
  final Listener listener;
  final StringBuilder content=new StringBuilder(), pending=new StringBuilder(), refusal=new StringBuilder();
  String model="", finish=""; JSONObject usage; boolean finished=false, thinking=false;
  long last=0;
  Decoder(Listener l){listener=l;}
  void accept(JSONObject event)throws Exception{
   if(event.has("error"))throw new IOException("AI 服务返回错误，请检查模型、额度后重试");
   if(event.has("model"))model=event.optString("model",model);
   if(event.optJSONObject("usage")!=null)usage=event.optJSONObject("usage");
   JSONArray choices=event.optJSONArray("choices");
   if(choices!=null)for(int i=0;i<choices.length();i++){
    JSONObject choice=choices.getJSONObject(i);if(choice.optInt("index",0)!=0)continue;
    JSONObject delta=choice.optJSONObject("delta");
    if(delta!=null){
     if(delta.opt("content") instanceof String){String s=delta.getString("content");if(content.length()+s.length()>500000)throw new IOException("AI 答复正文超过容量限制");content.append(s);pending.append(s);}
     if(delta.opt("refusal") instanceof String){refusal.append(delta.getString("refusal"));if(refusal.length()>4000)throw new IOException("AI 拒绝信息过长");}
     // Reasoning payload is not displayed or persisted; only its arrival is signalled.
     thinking=thinking||nonempty(delta,"reasoning_content")||nonempty(delta,"reasoning");
    }
    if(!choice.isNull("finish_reason")){finish=choice.optString("finish_reason","");finished=!finish.isEmpty();}
   }
   if(System.nanoTime()-last>=80000000L)flush();
  }
  boolean nonempty(JSONObject o,String key){return o.opt(key) instanceof String&&!o.optString(key).isEmpty();}
  void flush()throws Exception{
   if(pending.length()==0&&!thinking)return;
   listener.update(pending.toString(),thinking);pending.setLength(0);thinking=false;last=System.nanoTime();
  }
  JSONObject result()throws Exception{
   flush();
   JSONObject message=new JSONObject().put("content",content.toString());
   if(refusal.length()>0)message.put("refusal",refusal.toString());
   return new JSONObject().put("model",model).put("usage",usage).put("choices",new JSONArray().put(
    new JSONObject().put("index",0).put("message",message).put("finish_reason",finish.isEmpty()?JSONObject.NULL:finish)));
  }
 }
}
