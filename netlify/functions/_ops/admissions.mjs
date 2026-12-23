import { apparelModes, isAdmissionType } from '../../../js/admission-types.mjs';
import { OpsError, id, stable, text, uuid } from './domain.mjs';
import { initialDesignerCode } from './designer-edit.mjs';

const typeOf = type => {
  if (!isAdmissionType(type)) throw new OpsError('지원하는 입점 유형을 선택하세요.');
  return type;
};
const optional = (v, label, max) => v == null || v === '' ? '' : text(v, label, max);
function eventDate(v) {
  const date = optional(v, '행사 시작일', 10);
  if (!date) return '';
  const instant = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+instant) || instant.toISOString().slice(0, 10) !== date) {
    throw new OpsError('유효한 행사 날짜를 입력하세요.');
  }
  return date;
}

function application(type, v) {
  const data = {
    name: text(v.name, '신청자·상호·활동명', 80),
    contact: text(v.contact, '업무 연락처', 100),
    description: text(v.description, '신청 내용', 1000)
  };
  if (type === 'event') {
    data.eventName = text(v.eventName, '행사명', 100);
    data.venue = text(v.venue, '행사장·지역', 160);
    data.startDate = eventDate(v.startDate);
  } else if (type === 'apparel') {
    if (typeof v.tradeMode !== 'string' || !Object.hasOwn(apparelModes, v.tradeMode)) throw new OpsError('도매·소매 운영 형태를 선택하세요.');
    data.tradeMode = v.tradeMode;
  } else {
    data.designField = text(v.designField, '디자인 분야', 100);
    data.portfolio = optional(v.portfolio, '포트폴리오 주소', 300);
    if (data.portfolio) {
      let url;
      try { url = new URL(data.portfolio); } catch { throw new OpsError('포트폴리오 주소를 확인하세요.'); }
      if (url.protocol !== 'https:' || url.username || url.password) throw new OpsError('포트폴리오 주소는 공개 HTTPS 주소만 입력하세요.');
    }
  }
  return data;
}

const fields = 'id,type,data,status,revision,review_note,created_at,updated_at';
const applicantEntry = entry => entry.type === 'designer' ? { ...entry, data: { ...entry.data, contact: '' } } : entry;
export function admissionOperations({ pool, tx, editDesignerPage, login, admin, audit }) {
  return {
    async listAdmissions(actor, { type = null, after = null } = {}) {
      login(actor);
      if (!actor.admin) {
        const { rows } = await pool.query(`SELECT ${fields} FROM ops_admissions WHERE owner_id=$1 ORDER BY type`, [actor.id]);
        return { applications: rows.map(applicantEntry), next: null };
      }
      const { rows } = await pool.query(`SELECT id,type,status,revision,updated_at,data->>'name' AS name
        FROM ops_admissions WHERE ($1::text IS NULL OR type=$1) AND ($2::uuid IS NULL OR id>$2)
        ORDER BY id LIMIT 51`, [type === null ? null : typeOf(type), after === null ? null : uuid(after)]);
      return { applications: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null };
    },
    async admissionDetails(actor, key) {
      login(actor);
      admin(actor);
      return tx(async c => {
        const { rows: [entry] } = await c.query(`SELECT ${fields} FROM ops_admissions WHERE id=$1`, [uuid(key)]);
        if (!entry) throw new OpsError('입점 신청을 찾을 수 없습니다.', 404);
        await audit(c, actor, 'admission.detail_viewed', entry.id, { type: entry.type });
        return entry;
      });
    },
    async submitAdmission(actor, input) {
      login(actor);
      if (actor.admin) throw new OpsError('신청자 계정으로 접수하세요.', 403);
      const type = typeOf(input?.type);
      const write = async c => {
        const { rows: [old] } = await c.query(`SELECT ${fields} FROM ops_admissions WHERE owner_id=$1 AND type=$2`, [actor.id, type]);
        if (old?.status === 'reviewed') throw new OpsError('검토가 완료된 신청은 운영자에게 문의하세요.', 409);
        const contact = type === 'designer' && old && (input.contact === '' || input.contact == null) ? old.data.contact : input.contact;
        const data = application(type, { ...input, contact });
        if (old?.status === 'submitted' && stable(old.data) === stable(data)) return applicantEntry(old);
        if (old && old.revision !== input.revision || !old && input.revision != null) {
          throw new OpsError('최신 입점 신청을 다시 불러오세요.', 409);
        }
        const key = old?.id ?? id();
        const { rows: [entry] } = old
          ? await c.query(`UPDATE ops_admissions SET data=$2,status='submitted',review_note='',revision=revision+1,updated_at=now()
              WHERE id=$1 RETURNING ${fields}`, [old.id, JSON.stringify(data)])
          : await c.query(`INSERT INTO ops_admissions(id,owner_id,type,data,edit_code_digest) VALUES($1,$2,$3,$4,$5) RETURNING ${fields}`,
              [key, actor.id, type, JSON.stringify(data), type === 'designer' ? initialDesignerCode(key, data.contact) : null]);
        await audit(c, actor, 'admission.submitted', entry.id, { type, revision: entry.revision });
        return applicantEntry(entry);
      };
      return type === 'designer' ? editDesignerPage(actor, input.editCode, write) : tx(write);
    },
    async reviewAdmission(actor, key, input) {
      login(actor);
      admin(actor);
      const status = input?.status;
      if (status !== 'reviewed' && status !== 'needs_info') throw new OpsError('검토 결과를 선택하세요.');
      const note = status === 'needs_info' ? text(input.note, '보완 요청 내용', 500) : optional(input.note, '검토 안내', 500);
      return tx(async c => {
        const { rows: [entry] } = await c.query(`SELECT id,type,status,revision FROM ops_admissions WHERE id=$1`, [uuid(key)]);
        if (!entry) throw new OpsError('입점 신청을 찾을 수 없습니다.', 404);
        if (entry.revision !== input.revision || entry.status !== 'submitted') throw new OpsError('최신 접수 상태를 다시 확인하세요.', 409);
        const { rows: [updated] } = await c.query(`UPDATE ops_admissions SET status=$2,review_note=$3,
          revision=revision+1,updated_at=now() WHERE id=$1 RETURNING ${fields}`, [entry.id, status, note]);
        await audit(c, actor, 'admission.' + status, entry.id, { type: entry.type, revision: updated.revision });
        return updated;
      });
    }
  };
}
