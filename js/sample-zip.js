function crc32(bytes){
 let crc=0xffffffff;
 for(const byte of bytes){
  crc^=byte;
  for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
 }
 return (crc^0xffffffff)>>>0;
}
const header=(size,signature)=>{
 const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
 view.setUint32(0,signature,true);
 return {bytes,u16:(offset,value)=>view.setUint16(offset,value,true),u32:(offset,value)=>view.setUint32(offset,value,true)};
};

// PNGs are already compressed. ZIP store mode keeps export dependency-free.
export async function makeZip(files){
 const blocks=[],directory=[];
 let offset=0,directoryBytes=0;
 for(const [filename,blob] of files){
  const name=new TextEncoder().encode(filename),data=new Uint8Array(await blob.arrayBuffer());
  const crc=crc32(data);
  const local=header(30,0x04034b50),central=header(46,0x02014b50);
  local.u16(4,20);local.u16(6,0x800);local.u16(12,33);
  local.u32(14,crc);local.u32(18,data.length);local.u32(22,data.length);local.u16(26,name.length);
  central.u16(4,20);central.u16(6,20);central.u16(8,0x800);central.u16(14,33);
  central.u32(16,crc);central.u32(20,data.length);central.u32(24,data.length);
  central.u16(28,name.length);central.u32(42,offset);
  blocks.push(local.bytes,name,data);directory.push(central.bytes,name);
  offset+=30+name.length+data.length;directoryBytes+=46+name.length;
 }
 const end=header(22,0x06054b50);
 end.u16(8,files.length);end.u16(10,files.length);end.u32(12,directoryBytes);end.u32(16,offset);
 return new Blob([...blocks,...directory,end.bytes],{type:'application/zip'});
}
