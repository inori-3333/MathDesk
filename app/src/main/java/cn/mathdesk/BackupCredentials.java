package cn.mathdesk;

import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Portable credentials belong only in the user-exported archive. */
final class BackupCredentials {
 static final String ENTRY="credentials.json";
 static byte[] encode(String key)throws Exception {
  return new JSONObject().put("schema",1).put("apiKey",key).toString().getBytes(StandardCharsets.UTF_8);
 }
 // null means an archive without credentials; empty means explicitly no configured key.
 static String decode(byte[] data)throws Exception {
  if(data==null)return null;
  if(data.length>64*1024)throw new Exception("备份密钥文件过大");
  JSONObject credentials=new JSONObject(new String(data,StandardCharsets.UTF_8));
  if(!Integer.valueOf(1).equals(credentials.get("schema"))||!(credentials.get("apiKey") instanceof String))
   throw new Exception("备份密钥格式不兼容");
  return credentials.getString("apiKey");
 }
}
