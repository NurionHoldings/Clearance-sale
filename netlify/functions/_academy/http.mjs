import {OpsError} from '../_ops/domain.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
export function academyHTTP({service,getActor}){return async req=>{
 const json=(data,status=200)=>Response.json(data,{status,headers});
 try{
  const u=new URL(req.url),path=u.pathname.replace(/^\/academy-api\/?/,'').split('/').filter(Boolean),s=service();
  if(req.method==='GET'){
   if(path[0]==='courses'&&path.length===1)return json(await s.courses());
   if(path[0]==='enrollments'&&path[1]&&path.length===2)return json(await s.getEnrollment(path[1],u.searchParams.get('token')||''));
   if(path[0]==='account'&&path.length===1)return json(await s.account(await getActor()));
  }
  if(req.method!=='POST')throw new OpsError('지원하지 않는 요청입니다.',405);
  if(req.headers.get('origin')!==u.origin||req.headers.get('sec-fetch-site')==='cross-site')throw new OpsError('같은 사이트에서 요청하세요.',403);
  if(!req.headers.get('content-type')?.startsWith('application/json'))throw new OpsError('JSON 요청이 필요합니다.',415);
  const raw=await req.text();if(raw.length>24000)throw new OpsError('요청이 너무 큽니다.',413);
  let v;try{v=JSON.parse(raw);}catch{throw new OpsError('JSON 형식 오류입니다.');}
  if(path[0]==='enrollments'&&path.length===1)return json(await s.enroll(v),201);
  if(path[0]==='enrollments'&&path[1]&&path[2]==='cancel'&&path.length===3)return json(await s.cancelEnrollment(path[1],v.token));
  const a=await getActor();
  if(path[0]==='enrollments'&&path[1]&&path[2]==='admin-cancel'&&path.length===3)return json(await s.adminCancelEnrollment(a,path[1]));
  if(path[0]==='courses'&&path.length===1)return json(await s.saveCourse(a,v),v.id?200:201);
  if(path[0]==='enrollments'&&path[1]&&path[2]==='schedule'&&path.length===3)return json(await s.confirmSchedule(a,path[1],v));
  throw new OpsError('해당 기능을 찾을 수 없습니다.',404);
 }catch(e){if(!(e instanceof OpsError))console.error(e);return json({error:e instanceof OpsError?e.message:'서버 처리에 실패했습니다.'},e instanceof OpsError?e.status:500);}
};}
