import { createHash, timingSafeEqual } from 'node:crypto';
import { OpsError } from './domain.mjs';

const LOCK_MINUTES = 15;
const MAX_FAILURES = 5;
const digest = (id, code) => createHash('sha256').update(`${id}:${code}`).digest();

export function initialDesignerCode(id, contact) {
  const phone = contact.replace(/[\s().-]/g, '').replace(/^\+82(?:0)?/, '0');
  if (!/^010[0-9]{8}$/.test(phone)) throw new OpsError('개인 디자이너의 최초 등록 휴대폰번호는 010 번호로 입력하세요.');
  return digest(id, phone.slice(-4));
}

export function designerPageEdit({ tx, clock }) {
  return async (actor, code, write) => {
    if (actor.admin) return tx(c => write(c, false));
    const outcome = await tx(async c => {
      const { rows: [entry] } = await c.query(`SELECT id, edit_code_digest, edit_failures, edit_locked_until
        FROM ops_admissions WHERE owner_id=$1 AND type='designer'`, [actor.id]);
      if (!entry) return { result: await write(c, false) };
      if (!entry.edit_code_digest) return { error: new OpsError('최초 등록 휴대폰번호를 확인할 수 없습니다. 다판다 운영팀에 문의하세요.', 409) };
      const now = clock();
      const locked = () => new OpsError(`시도 횟수를 초과했습니다. ${LOCK_MINUTES}분 후 다시 시도하세요.`, 429);
      if (entry.edit_locked_until && new Date(entry.edit_locked_until) > now) return { error: locked() };
      if (typeof code !== 'string' || !/^[0-9]{4}$/.test(code)) {
        return { error: new OpsError('최초 등록 휴대폰번호 끝 4자리를 입력하세요.', 400) };
      }
      if (!timingSafeEqual(digest(entry.id, code), entry.edit_code_digest)) {
        const failures = (entry.edit_locked_until ? 0 : entry.edit_failures) + 1;
        const until = failures === MAX_FAILURES ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null;
        await c.query('UPDATE ops_admissions SET edit_failures=$2,edit_locked_until=$3 WHERE id=$1', [entry.id, failures, until]);
        return { error: until ? locked() : new OpsError('최초 등록 휴대폰번호 끝 4자리가 일치하지 않습니다.', 403) };
      }
      if (entry.edit_failures) await c.query('UPDATE ops_admissions SET edit_failures=0,edit_locked_until=NULL WHERE id=$1', [entry.id]);
      return { result: await write(c, true) };
    });
    // Denials commit the attempt counter but never run the protected write.
    if (outcome.error) throw outcome.error;
    return outcome.result;
  };
}
