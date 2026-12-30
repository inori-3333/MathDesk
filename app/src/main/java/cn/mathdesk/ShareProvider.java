package cn.mathdesk;
import android.content.*;import android.database.*;import android.net.Uri;import android.os.*;import android.provider.OpenableColumns;import java.io.*;
public class ShareProvider extends ContentProvider {
 public boolean onCreate(){return true;}
 private File file(Uri u)throws FileNotFoundException{File root=new File(getContext().getCacheDir(),"share");File f=new File(root,u.getLastPathSegment());try{if(!f.getCanonicalPath().startsWith(root.getCanonicalPath()+"/"))throw new IOException();}catch(IOException e){throw new FileNotFoundException();}return f;}
 public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{if(!"r".equals(mode))throw new FileNotFoundException();return ParcelFileDescriptor.open(file(u),ParcelFileDescriptor.MODE_READ_ONLY);}
 public String getType(Uri u){String s=u.getLastPathSegment();return s.endsWith(".pdf")?"application/pdf":s.endsWith(".docx")?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":"application/octet-stream";}
 public Cursor query(Uri u,String[] p,String s,String[] a,String o){MatrixCursor c=new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE});try{File f=file(u);c.addRow(new Object[]{f.getName(),f.length()});}catch(Exception e){}return c;}
 public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}public int delete(Uri u,String s,String[]a){return 0;}public int update(Uri u,ContentValues v,String s,String[]a){return 0;}
}
