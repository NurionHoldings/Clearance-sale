export const BODY_TYPES=Object.freeze([
 {id:'standard',label:'표준형',shoulder:1,waist:1,height:1},
 {id:'slim',label:'슬림형',shoulder:.89,waist:.82,height:1.02},
 {id:'broad',label:'넓은 어깨형',shoulder:1.19,waist:1.02,height:1},
 {id:'relaxed',label:'볼륨형',shoulder:1.10,waist:1.25,height:1},
 {id:'petite',label:'아담형',shoulder:.91,waist:.94,height:.87}
]);
export const GARMENTS=Object.freeze([
 {id:'jacket',label:'클래식 재킷',base:'#344151',shade:'#18222e',light:'#5c6d7f'},
 {id:'coat',label:'카멜 코트',base:'#ab8050',shade:'#79512f',light:'#d0a777'},
 {id:'knit',label:'아이보리 니트',base:'#e4dfd2',shade:'#afa89a',light:'#fff9e9'},
 {id:'shirt',label:'블루 셔츠',base:'#7797b3',shade:'#496a88',light:'#a8c3d9'}
]);
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function cropFor(width,height,x,y,zoom,targetRatio=1){
 if(!(width>0&&height>0))throw Error('초기화되지 않은 사진');
 const factor=clamp(Number(zoom)||1,1,5),sw=Math.min(width,height*targetRatio)/factor,sh=sw/targetRatio;
 return {sx:(width-sw)*clamp(x,0,1),sy:(height-sh)*clamp(y,0,1),sw,sh};
}
export function fitGeometry(body){
 const shoulder=clamp(body.shoulder,.7,1.4),waist=clamp(body.waist,.7,1.5),height=clamp(body.height,.75,1.2);
 const cy=224+(1-height)*80,halfShoulder=150*shoulder,halfWaist=115*waist,length=450*height;
 return {x:320,y:cy,shoulder:halfShoulder,waist:halfWaist,length,faceX:320,faceY:cy-102,faceW:144,faceH:177};
}
export function validPhoto(file){return !!file&&['image/jpeg','image/png','image/webp'].includes(file.type)&&file.size>0&&file.size<=15*1024*1024}
export function validDimensions(w,h){return Number.isInteger(w)&&Number.isInteger(h)&&w>=64&&h>=64&&w*h<=40_000_000}
export function removeWhiteBorder(data,w,h){
 if(data.length!==w*h*4||!w||!h)throw Error('RGBA mismatch');
 const out=new Uint8ClampedArray(data),seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0,removed=0;
 const offer=i=>{if(seen[i])return;seen[i]=1;const p=i*4,r=out[p],g=out[p+1],b=out[p+2];if(out[p+3]===0||(Math.min(r,g,b)>=235&&Math.max(r,g,b)-Math.min(r,g,b)<=18))queue[tail++]=i};
 for(let x=0;x<w;x++){offer(x);offer((h-1)*w+x)}for(let y=0;y<h;y++){offer(y*w);offer(y*w+w-1)}
 while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);if(out[i*4+3]){out[i*4+3]=0;removed++}if(x>0)offer(i-1);if(x<w-1)offer(i+1);if(y>0)offer(i-w);if(y<h-1)offer(i+w)}
 // 과도한 삭제를 피하고 흰 의류 자체를 제거하지 않는다.
 return removed>w*h*.85?{data:new Uint8ClampedArray(data),removed:0}:{data:out,removed};
}
