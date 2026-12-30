package cn.mathdesk;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Grants the selected camera temporary access to one capture file only. */
public class CameraProvider extends ContentProvider {
 public boolean onCreate(){return true;}
 private File file(Uri uri)throws FileNotFoundException{
  String name=uri.getLastPathSegment();
  if(name==null||!name.matches("[a-f0-9-]{36}\\.jpg")||!uri.getPath().equals("/"+name))throw new FileNotFoundException();
  File f=new File(new File(getContext().getCacheDir(),"camera"),name);
  if(!f.isFile())throw new FileNotFoundException();
  return f;
 }
 public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
  int flags;
  if("r".equals(mode))flags=ParcelFileDescriptor.MODE_READ_ONLY;
  else if("w".equals(mode)||"wt".equals(mode))flags=ParcelFileDescriptor.MODE_WRITE_ONLY|ParcelFileDescriptor.MODE_TRUNCATE;
  else if("rw".equals(mode))flags=ParcelFileDescriptor.MODE_READ_WRITE;
  else if("rwt".equals(mode))flags=ParcelFileDescriptor.MODE_READ_WRITE|ParcelFileDescriptor.MODE_TRUNCATE;
  else throw new FileNotFoundException();
  return ParcelFileDescriptor.open(file(uri),flags);
 }
 public String getType(Uri uri){return "image/jpeg";}
 public Cursor query(Uri uri,String[] projection,String selection,String[] args,String order){
  MatrixCursor cursor=new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE});
  try{File f=file(uri);cursor.addRow(new Object[]{f.getName(),f.length()});}catch(Exception ignored){}
  return cursor;
 }
 public Uri insert(Uri uri,ContentValues v){throw new UnsupportedOperationException();}
 public int delete(Uri uri,String s,String[] a){return 0;}
 public int update(Uri uri,ContentValues v,String s,String[] a){return 0;}
}
