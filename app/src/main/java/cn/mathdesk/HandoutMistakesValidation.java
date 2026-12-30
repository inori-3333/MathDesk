package cn.mathdesk;

import org.json.*;
import java.time.*;
import java.util.*;

/** Validate the optional classroom observations before replacing durable backup state. */
final class HandoutMistakesValidation {
 interface QuestionCheck { void check(JSONObject question) throws Exception; }
 static void require(boolean ok, String message) throws Exception { if (!ok) throw new Exception(message); }
 static boolean id(Object value) { return value instanceof String && ((String)value).matches("[A-Za-z0-9_-]+"); }
 static Set<String> labels(JSONArray a) throws Exception {
  Set<String> values=new HashSet<>();
  for(int i=0;i<a.length();i++) { Object v=a.get(i);require(v instanceof String,"讲义错题标签无效");String s=((String)v).trim();if(!s.isEmpty())values.add(s); }
  return values;
 }
 static void timestamp(Object value) throws Exception {
  require(value instanceof String && ((String)value).matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z"),"标注时间无效");
  Instant.parse((String)value);
 }
 static void validate(JSONObject state, QuestionCheck check) throws Exception {
  if(!state.has("handoutMistakes"))return;
  JSONObject data=state.getJSONObject("handoutMistakes");
  JSONArray ps=data.getJSONArray("papers"), rs=data.getJSONArray("records");
  Map<String,JSONObject> papers=new HashMap<>();Set<String> ids=new HashSet<>();long total=0;
  for(int i=0;i<ps.length();i++) {
   JSONObject p=ps.getJSONObject(i);Object key=p.get("id");
   require(id(key)&&!papers.containsKey((String)key)&&p.get("title") instanceof String,"讲义错题快照无效");
   JSONArray qs=p.getJSONArray("questions");require(qs.length()>0,"讲义错题快照没有题目");
   for(int k=0;k<qs.length();k++){JSONObject q=qs.getJSONObject(k);labels(q.getJSONArray("tags"));labels(q.getJSONArray("methods"));check.check(q);}
   papers.put((String)key,p);
  }
  for(int i=0;i<rs.length();i++) {
   JSONObject r=rs.getJSONObject(i);Object key=r.get("id"), paperId=r.get("paperId"), group=r.get("group"), date=r.get("practiceDate");
   require(id(key)&&ids.add((String)key)&&paperId instanceof String&&papers.containsKey((String)paperId),"讲义错题记录引用无效");
   require(group instanceof String&&((String)group).length()<=30&&group.equals(((String)group).trim()),"标注班级无效");
   require(date instanceof String&&((String)date).matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")&&((String)date).compareTo("0001-01-01")>=0,"练习日期无效");
   require(LocalDate.parse((String)date).toString().equals(date),"练习日期无效");
   timestamp(r.get("createdAt"));timestamp(r.get("updatedAt"));
   JSONArray counts=r.getJSONArray("counts"),qs=papers.get((String)paperId).getJSONArray("questions");
   require(counts.length()==qs.length(),"标注题数与讲义不一致");boolean marked=false;
   for(int k=0;k<counts.length();k++) {
    if(counts.isNull(k))continue;
    Object raw=counts.get(k);require(raw instanceof Number,"做错人数必须为非负整数");
    double n=((Number)raw).doubleValue();require(n>=0&&n<=9007199254740991L&&n==Math.floor(n),"做错人数必须为非负整数");
    JSONObject q=qs.getJSONObject(k);int weight=Math.max(1,labels(q.getJSONArray("tags")).size()+labels(q.getJSONArray("methods")).size());
    total=Math.addExact(total,Math.multiplyExact((long)n,weight));require(total<=9007199254740991L,"累计人数过大");marked=true;
   }
   require(marked,"请至少标注一道题");
  }
 }
}
