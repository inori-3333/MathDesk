const {compressToUTF16,decompressFromUTF16}=require('lz-string');
const prefix='mathdesk-lz1:';
// Native Android saves JSON to an atomic file. Browser previews have a much
// smaller storage quota, so compress large banks without dropping any records.
function encodeBrowserState(raw){return raw.length>1000000?prefix+compressToUTF16(raw):raw;}
function decodeBrowserState(saved){
 if(!saved||!saved.startsWith(prefix))return saved;
 const raw=decompressFromUTF16(saved.slice(prefix.length));
 try{if(!raw)throw Error();JSON.parse(raw);}catch{throw Error('浏览器题库数据损坏，请保留当前数据并恢复备份');}
 return raw;
}
module.exports={encodeBrowserState,decodeBrowserState};
