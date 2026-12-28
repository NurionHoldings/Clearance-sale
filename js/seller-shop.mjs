import {isMerchantId,sellerLoginPath} from './seller-links.mjs';
import { MAX_CATALOG_PHOTO_BYTES } from './catalog-photos.mjs';

const byId = id => document.getElementById(id);
const sellerId = new URLSearchParams(location.search).get('sellerId');
byId('seller-login').href=sellerLoginPath(sellerId);
const cards = byId('products'), status = byId('seller-status'), dialog = byId('editor');
const canvas = byId('preview'), ctx = canvas.getContext('2d', {alpha:false});
const form = byId('edit-form'), save = byId('save'), close = byId('close-editor');
let privateProducts = new Map(), source = null, imageURL = null, rotation = 0, current = null, busy = false;
let loading = false, generation = 0;
const format = n => Number(n).toLocaleString('ko-KR') + '원';
const element = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent=text; if (cls) e.className=cls; return e; };
async function request(path, options={}) {
  const response = await fetch(path, {credentials:'same-origin', cache:'no-store', ...options});
  const data = await response.json();
  if (!response.ok) { const error=new Error(typeof data.error==='string'?data.error:'요청에 실패했습니다.'); error.status=response.status; throw error; }
  return data;
}
function photoURL(p) { return '/catalog-api/photo/'+encodeURIComponent(p.id)+'?v='+encodeURIComponent(p.photoVersion??0); }
function setPhoto(box, p) {
  box.replaceChildren();
  if (!p.hasPhoto) { box.append(element('span','등록된 사진 없음')); return; }
  const image = element('img'); image.alt=p.title+' 대표 사진'; image.src=photoURL(p); image.loading='lazy'; box.append(image);
}
function render(products) {
  cards.replaceChildren();
  for (const p of products) {
    const article=element('article',null,'product'), photo=element('div',null,'photo'), info=element('div',null,'product-content');
    article.dataset.productId=p.id; setPhoto(photo,p);
    info.append(element('h2',p.title),element('p',p.sellerOfRecord),element('p',format(p.price),'price'),
      element('p','판매 가능 '+Number(p.stockQty)+'개'),element('p',p.description));
    const own=privateProducts.get(p.id);
    if (own) {
      const edit=element('button','사진 편집'); edit.type='button'; edit.addEventListener('click',()=>openEditor(own,p)); info.append(edit);
    }
    article.append(photo,info); cards.append(article);
  }
}
async function refresh() {
  if (loading || dialog.open) return;
  if (!isMerchantId(sellerId||'')) {status.textContent='유효한 업체 판매 페이지 주소가 필요합니다.';return;}
  loading=true;
  try {
    const data=await request('/catalog-api?sellerId='+encodeURIComponent(sellerId));
    const products=Array.isArray(data.products)?data.products.filter(p=>p.sellerId?.toLowerCase()===sellerId.toLowerCase()&&isMerchantId(p.id)):[];
    const own=new Map();
    try {
      const {actor}=await request('/ops-api/session');
      if (actor?.verified && !actor.admin) {
        const privateData=await request('/ops-api/catalog');
        for (const p of privateData.products||[]) if (p.sellerId?.toLowerCase()===sellerId.toLowerCase()&&p.status==='published'&&p.verified&&p.visible&&p.price!=null) own.set(p.id,p);
      }
    } catch { /* Public catalog access must not require a merchant session. */ }
    privateProducts=own;
    byId('seller-title').textContent=products[0]?.sellerOfRecord||'업체 판매 페이지';
    status.textContent=products.length?'판매 중인 상품 '+products.length+'개':'공개된 상품이 없습니다.';
    render(products);
  } catch {status.textContent='상품을 불러오지 못했습니다. 새로고침해 주세요.';privateProducts.clear();cards.replaceChildren();}
  finally {loading=false;}
}
function clearSource() {
  ++generation;
  if (imageURL) URL.revokeObjectURL(imageURL);
  imageURL=null;source=null;rotation=0;
  byId('zoom').value='1';byId('shift-x').value='0';byId('shift-y').value='0';
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
}
function paint() {
  if (!source) return;
  const swap=rotation%180!==0,w=swap?source.naturalHeight:source.naturalWidth,h=swap?source.naturalWidth:source.naturalHeight;
  const size=canvas.width, scale=Math.max(size/w,size/h)*Number(byId('zoom').value);
  const sx=Number(byId('shift-x').value)*Math.max(0,w*scale-size)/2;
  const sy=Number(byId('shift-y').value)*Math.max(0,h*scale-size)/2;
  ctx.save();ctx.fillStyle='white';ctx.fillRect(0,0,size,size);ctx.translate(size/2+sx,size/2+sy);
  ctx.rotate(rotation*Math.PI/180);ctx.drawImage(source,-source.naturalWidth*scale/2,-source.naturalHeight*scale/2,source.naturalWidth*scale,source.naturalHeight*scale);ctx.restore();
}
function openEditor(own,p) {
  form.reset();clearSource();current={own,p};
  byId('editor-title').textContent=p.title+' 대표 사진 편집';
  byId('editor-status').textContent='사진을 선택하세요.';save.disabled=true;dialog.showModal();
}
function endEditor() {
  if (busy) return;
  dialog.close();clearSource();form.reset();current=null;
}
close.addEventListener('click',endEditor);
dialog.addEventListener('cancel',e=>{e.preventDefault();endEditor();});
byId('image-file').addEventListener('change',async e=>{
  clearSource();save.disabled=true;
  const selected=e.target.files?.[0], token=generation;
  if (!selected || selected.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(selected.type)) {
    byId('editor-status').textContent='8MB 이하 JPEG, PNG, WebP 사진을 선택하세요.';return;
  }
  imageURL=URL.createObjectURL(selected);
  const image=new Image();image.src=imageURL;
  try {
    await image.decode();if(token!==generation)return;
    if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>20_000_000)throw new Error();
    source=image; paint();save.disabled=false;byId('editor-status').textContent='크기와 위치, 회전을 조정한 다음 저장하세요.';
  } catch {if(token===generation)byId('editor-status').textContent='사진을 해석할 수 없거나 해상도가 너무 큽니다.';}
});
for(const id of ['zoom','shift-x','shift-y'])byId(id).addEventListener('input',paint);
byId('rotate').addEventListener('click',()=>{rotation=(rotation+90)%360;paint();});
const blobAt=q=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
async function encodedPhoto(){
  for (const q of [.86,.74,.62,.48]) {
    const blob=await blobAt(q);
    if(blob&&blob.type==='image/jpeg'&&blob.size<=MAX_CATALOG_PHOTO_BYTES) {
      return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});
    }
  }
  throw new Error('사진을 384KiB 이하로 변환하지 못했습니다.');
}
form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||!source||!current||!form.reportValidity())return;
  busy=true;for(const el of form.elements)el.disabled=true;
  const {own,p}=current;
  try {
    const body={photo:await encodedPhoto(),revision:own.revision,merchantRevision:own.merchantRevision,
      rightsConfirmed:byId('rights').checked,editCode:byId('edit-code').value||undefined};
    const result=await request('/ops-api/catalog/'+encodeURIComponent(p.id)+'/photo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const box=Array.from(cards.children).find(el=>el.dataset.productId===p.id)?.querySelector('.photo');
    if(box)setPhoto(box,{...p,hasPhoto:true,photoVersion:result.photoVersion});
    own.revision=result.revision;own.photoVersion=result.photoVersion;p.hasPhoto=true;p.photoVersion=result.photoVersion;
    byId('editor-status').textContent='사진을 저장했습니다. 고객 공개 사진이 교체되었습니다.';
    source=null;
  }catch(error){
    byId('editor-status').textContent=error.status===409?'상품 또는 업체 상태가 변경되었습니다. 편집을 닫고 페이지를 다시 불러오세요.':error.message;
    if(error.status===409)source=null;
  }finally{
    busy=false;for(const el of form.elements)el.disabled=false;save.disabled=!source;byId('edit-code').value='';
  }
});
window.addEventListener('focus',refresh);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
refresh();
