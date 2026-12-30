import {randomBytes} from 'node:crypto';
import {OpsError,id,text,uuid,integer} from '../_ops/domain.mjs';
import {phone} from '../_amart/domain.mjs';
import {HOLD_INTERVAL_SQL,expireAcademyHolds} from '../_ops/hold.mjs';

const TRACKS={host:'라이브 진행',ops:'방송 운영',studio:'스튜디오 실습'};
const PHOTO_KEYS=new Set(['knit','fashion','shoes','bag','watch','jewelry','appliances','furniture','kitchen','sports','food','shirt','coat','tools']);

export function createAcademy(pool){
 const q=(c,s,p=[])=>c.query(s,p), one=async(c,s,p=[])=>(await q(c,s,p)).rows[0];
 const login=a=>{if(!a?.id||!a.verified)throw new OpsError('이메일 인증을 마친 계정으로 로그인하세요.',401);};
 const admin=a=>{if(!a?.admin)throw new OpsError('관리자 권한이 필요합니다.',403);};
 async function tx(fn){const c=await pool.connect();try{await q(c,'BEGIN');await q(c,'SELECT id FROM academy_write_lock WHERE id=1 FOR UPDATE');const result=await fn(c);await q(c,'COMMIT');return result;}catch(e){await q(c,'ROLLBACK');throw e;}finally{c.release();}}
 const publicCourse=row=>({id:row.id,title:row.title,track:row.track,trackLabel:TRACKS[row.track]||row.track,summary:row.summary,tuitionWon:row.tuition_won,available:Math.max(0,row.seats-row.seats_reserved),photoKey:row.photo_key,photoCaption:'연출 이미지 · 실제 수업 사진 아님'});
 async function courses(){
  await tx(async c=>{await expireAcademyHolds(c);});
  const rows=(await q(pool,'SELECT * FROM academy_courses WHERE active=true ORDER BY title')).rows;
  return {paymentConnected:false,courses:rows.map(publicCourse),tracks:TRACKS};
 }
 async function enroll(v){
  if(v.consent!==true)throw new OpsError('수강 안내를 위한 연락 정보 이용에 동의하세요.');
  const courseId=uuid(v.courseId), applicant=text(v.applicantName,'신청자',40), tel=phone(v.phone);
  return tx(async c=>{
   await expireAcademyHolds(c);
   const course=await one(c,'SELECT * FROM academy_courses WHERE id=$1 AND active=true',[courseId]);
   if(!course)throw new OpsError('수강 가능한 과정을 다시 확인하세요.',409);
   if(course.seats-course.seats_reserved<1)throw new OpsError('남은 정원이 없습니다.',409);
   await q(c,'UPDATE academy_courses SET seats_reserved=seats_reserved+1 WHERE id=$1',[course.id]);
   const eid=id(), token=randomBytes(16).toString('hex');
   await q(c,`INSERT INTO academy_enrollments(id,lookup_token,course_id,title,applicant_name,phone,tuition_won,quote_won,status,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$7,'awaiting_payment',${HOLD_INTERVAL_SQL})`,[eid,token,course.id,course.title,applicant,tel,course.tuition_won]);
   return enrollmentView(c,eid,token);
  });
 }
 async function enrollmentView(c,eid,token){
  const o=await one(c,'SELECT * FROM academy_enrollments WHERE id=$1',[uuid(eid)]);
  if(!o||(token&&o.lookup_token!==token))throw new OpsError('수강 접수를 찾을 수 없습니다.',404);
  return {id:o.id,lookupToken:token||undefined,courseId:o.course_id,title:o.title,applicantName:o.applicant_name,phone:o.phone,tuitionWon:o.tuition_won,quoteWon:o.quote_won,scheduleNote:o.schedule_note,status:o.status,paymentState:o.payment_state,paymentConnected:false,paymentStep:'pre_payment',createdAt:o.created_at,expiresAt:o.expires_at};
 }
 async function getEnrollment(enrollmentId,token){
  await tx(async c=>{await expireAcademyHolds(c);});
  return enrollmentView(pool,enrollmentId,text(token,'조회 확인값',64));
 }
 async function releaseAcademyEnrollment(c,o){
  await q(c,'UPDATE academy_courses SET seats_reserved=GREATEST(0,seats_reserved-1) WHERE id=$1',[o.course_id]);
  await q(c,'UPDATE academy_enrollments SET status=\'cancelled\' WHERE id=$1',[o.id]);
 }
 async function cancelEnrollment(enrollmentId,token){
  return tx(async c=>{
   await expireAcademyHolds(c);
   const o=await one(c,'SELECT * FROM academy_enrollments WHERE id=$1',[uuid(enrollmentId)]);
   if(!o||o.lookup_token!==text(token,'조회 확인값',64))throw new OpsError('수강 접수를 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 접수입니다.',409);
   await releaseAcademyEnrollment(c,o);
   return enrollmentView(c,o.id,token);
  });
 }
 async function adminCancelEnrollment(a,enrollmentId){
  login(a);admin(a);
  return tx(async c=>{
   await expireAcademyHolds(c);
   const o=await one(c,'SELECT * FROM academy_enrollments WHERE id=$1',[uuid(enrollmentId)]);
   if(!o)throw new OpsError('수강 접수를 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 접수입니다.',409);
   await releaseAcademyEnrollment(c,o);
   return enrollmentView(c,o.id);
  });
 }
 async function confirmSchedule(a,enrollmentId,v){
  login(a);admin(a);
  return tx(async c=>{
   await expireAcademyHolds(c);
   const o=await one(c,'SELECT * FROM academy_enrollments WHERE id=$1',[uuid(enrollmentId)]);
   if(!o)throw new OpsError('수강 접수를 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('일정을 확인할 수 없는 접수입니다.',409);
   const note=text(v.scheduleNote,'일정 안내',200);
   await q(c,'UPDATE academy_enrollments SET schedule_note=$2 WHERE id=$1',[o.id,note]);
   return enrollmentView(c,o.id);
  });
 }
 async function saveCourse(a,v){
  login(a);admin(a);
  const track=text(v.track,'과정 구분',20);
  if(!TRACKS[track])throw new OpsError('라이브 진행·방송 운영·스튜디오 실습 중에서 선택하세요.');
  const photoKey=text(v.photoKey,'사진 키',40);
  if(!PHOTO_KEYS.has(photoKey))throw new OpsError('출처가 기록된 사진만 연결할 수 있습니다.');
  const course={title:text(v.title,'과정명',80),track,summary:text(v.summary,'과정 안내',300),tuitionWon:integer(Number(v.tuitionWon),1,10000000,'수강료'),seats:integer(Number(v.seats),0,200,'정원'),photoKey,active:v.active===true};
  if(v.id){
   const existing=await one(pool,'SELECT * FROM academy_courses WHERE id=$1',[uuid(v.id)]);
   if(!existing)throw new OpsError('과정을 찾을 수 없습니다.',404);
   if(course.seats<existing.seats_reserved)throw new OpsError('예약 인원보다 정원을 줄일 수 없습니다.',409);
   await q(pool,'UPDATE academy_courses SET title=$2,track=$3,summary=$4,tuition_won=$5,seats=$6,photo_key=$7,active=$8 WHERE id=$1',[existing.id,course.title,course.track,course.summary,course.tuitionWon,course.seats,course.photoKey,course.active]);
   return {id:existing.id,...course};
  }
  const cid=id();
  await q(pool,'INSERT INTO academy_courses(id,title,track,summary,tuition_won,seats,photo_key,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[cid,course.title,course.track,course.summary,course.tuitionWon,course.seats,course.photoKey,course.active]);
  return {id:cid,...course};
 }
 async function account(a){
  login(a);admin(a);
  await tx(async c=>{await expireAcademyHolds(c);});
  const courses=(await q(pool,'SELECT * FROM academy_courses ORDER BY created_at DESC LIMIT 200')).rows;
  const enrollments=(await q(pool,'SELECT * FROM academy_enrollments ORDER BY created_at DESC LIMIT 200')).rows;
  return {courses,enrollments,paymentConnected:false,holdMinutes:30};
 }
 return {courses,enroll,getEnrollment,cancelEnrollment,adminCancelEnrollment,confirmSchedule,saveCourse,account};
}
