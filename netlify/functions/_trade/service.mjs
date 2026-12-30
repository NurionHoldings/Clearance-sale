import {randomBytes, scrypt as scryptCb, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import QRCode from 'qrcode';
import {OpsError, id, text, uuid} from '../_ops/domain.mjs';
import {tradeVendors, vendorByCode, wholesaleJoinPath, retailJoinPath, wholesalePath} from '../../../js/trade-vendors.mjs';

const scrypt = promisify(scryptCb);
const COOKIE = 'dapanda_trade';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function emailOf(v) {
  const email = text(v, '이메일', 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OpsError('이메일 형식을 확인하세요.');
  return email;
}

function passwordOf(v) {
  if (typeof v !== 'string' || v.length < 10 || v.length > 80) throw new OpsError('비밀번호는 10~80자로 입력하세요.');
  return v;
}

function businessNumberOf(v) {
  const n = String(v || '').replace(/-/g, '');
  if (!/^\d{10}$/.test(n)) throw new OpsError('사업자등록번호 10자리를 입력하세요.');
  return n;
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32);
  return salt.toString('hex') + ':' + Buffer.from(hash).toString('hex');
}

async function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored || '').split(':');
  if (!saltHex || !hashHex) return false;
  const hash = await scrypt(password, Buffer.from(saltHex, 'hex'), 32);
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === hash.length && timingSafeEqual(expected, hash);
}

function cookieToken(req) {
  const raw = req.headers.get('cookie') || '';
  const match = raw.match(/(?:^|; )dapanda_trade=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export function sessionCookie(token, req, clear = false) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  if (clear) return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_MS / 1000)}${secure}`;
}

export function createTrade(pool) {
  const q = (c, s, p = []) => c.query(s, p);
  const one = async (c, s, p = []) => (await q(c, s, p)).rows[0];

  function publicAccount(row) {
    if (!row) return { role: 'guest', status: 'guest', priceKind: 'general' };
    return {
      id: row.id,
      email: row.email,
      role: row.role,
      status: row.status,
      businessName: row.business_name || '',
      vendorCode: row.vendor_code || '',
      priceKind: row.role === 'retail' && row.status === 'active' ? 'wholesale' : 'general'
    };
  }

  async function accountByToken(token) {
    if (!token || token.length > 80) return null;
    const row = await one(pool, `SELECT a.* FROM trade_sessions s JOIN trade_accounts a ON a.id=s.account_id
      WHERE s.token=$1 AND s.expires_at > now()`, [token]);
    return row || null;
  }

  async function session(req) {
    return publicAccount(await accountByToken(cookieToken(req)));
  }

  async function issueSession(accountId) {
    const token = randomBytes(24).toString('hex');
    await q(pool, 'INSERT INTO trade_sessions(token,account_id,expires_at) VALUES($1,$2,now() + interval \'7 days\')', [token, accountId]);
    return token;
  }

  async function signup(v, role) {
    if (v.consent !== true) throw new OpsError('회원 정보 이용에 동의하세요.');
    const email = emailOf(v.email);
    const password = passwordOf(v.password);
    const vendor = v.vendorCode ? vendorByCode(String(v.vendorCode)) : null;
    if (v.vendorCode && !vendor) throw new OpsError('연결할 입점 사이트를 찾을 수 없습니다.', 404);
    const businessName = role === 'retail' ? text(v.businessName, '상호', 80) : '';
    const businessNumber = role === 'retail' ? businessNumberOf(v.businessNumber) : '';
    const existing = await one(pool, 'SELECT id FROM trade_accounts WHERE email=$1', [email]);
    if (existing) throw new OpsError('이미 가입된 이메일입니다.', 409);
    const accountId = id();
    const status = role === 'retail' ? 'pending' : 'active';
    await q(pool, `INSERT INTO trade_accounts(id,email,password_hash,role,status,business_name,business_number,vendor_code)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [accountId, email, await hashPassword(password), role, status, businessName, businessNumber, vendor?.code || '']);
    const token = await issueSession(accountId);
    return { token, account: publicAccount(await one(pool, 'SELECT * FROM trade_accounts WHERE id=$1', [accountId])) };
  }

  async function login(v) {
    const email = emailOf(v.email);
    const password = passwordOf(v.password);
    const row = await one(pool, 'SELECT * FROM trade_accounts WHERE email=$1', [email]);
    if (!row || !(await verifyPassword(password, row.password_hash))) throw new OpsError('이메일 또는 비밀번호를 확인하세요.', 401);
    if (row.status === 'suspended') throw new OpsError('이용이 정지된 계정입니다.', 403);
    if (v.role === 'general' && row.role !== 'general') throw new OpsError('사업자 계정입니다. 사업자 로그인 창을 이용해 주세요.', 403);
    if (v.role === 'retail' && row.role !== 'retail') throw new OpsError('개인 계정입니다. 개인 로그인 창을 이용해 주세요.', 403);
    const token = await issueSession(row.id);
    return { token, account: publicAccount(row) };
  }

  async function logout(req) {
    const token = cookieToken(req);
    if (token) await q(pool, 'DELETE FROM trade_sessions WHERE token=$1', [token]);
  }

  function vendors() {
    return {
      vendors: tradeVendors.map((v) => ({
        ...v,
        wholesaleJoinPath: wholesaleJoinPath(v.code),
        retailJoinPath: retailJoinPath(v.code),
        wholesalePath: wholesalePath(v.code)
      }))
    };
  }

  function vendor(code) {
    const row = vendorByCode(code);
    if (!row) throw new OpsError('입점 사이트를 찾을 수 없습니다.', 404);
    return {
      ...row,
      wholesaleJoinPath: wholesaleJoinPath(row.code),
      retailJoinPath: retailJoinPath(row.code),
      wholesalePath: wholesalePath(row.code)
    };
  }

  async function qrSvg(origin, kind, code) {
    if (!['wholesale', 'retail'].includes(kind)) throw new OpsError('QR 종류를 확인하세요.');
    const vendorRow = code ? vendor(code) : null;
    const path = kind === 'wholesale' ? wholesaleJoinPath(vendorRow?.code) : retailJoinPath(vendorRow?.code);
    const url = new URL(path, origin).href;
    const svg = await QRCode.toString(url, { type: 'svg', margin: 1, width: 280, errorCorrectionLevel: 'M' });
    return { url, svg, kind, vendor: vendorRow };
  }

  const loginActor = (a) => { if (!a?.id || !a.verified) throw new OpsError('이메일 인증을 마친 계정으로 로그인하세요.', 401); };
  const adminActor = (a) => { if (!a?.admin) throw new OpsError('관리자 권한이 필요합니다.', 403); };

  function retailView(row) {
    return {
      id: row.id,
      email: row.email,
      businessName: row.business_name,
      businessNumber: row.business_number,
      vendorCode: row.vendor_code,
      status: row.status,
      createdAt: row.created_at
    };
  }

  async function listRetail(a) {
    loginActor(a); adminActor(a);
    const rows = (await q(pool, `SELECT id,email,business_name,business_number,vendor_code,status,created_at
      FROM trade_accounts WHERE role='retail' ORDER BY created_at DESC LIMIT 200`)).rows;
    return { accounts: rows.map(retailView) };
  }

  async function reviewRetail(a, accountId, nextStatus) {
    loginActor(a); adminActor(a);
    const row = await one(pool, 'SELECT * FROM trade_accounts WHERE id=$1 AND role=$2', [uuid(accountId), 'retail']);
    if (!row) throw new OpsError('사업자 회원을 찾을 수 없습니다.', 404);
    if (row.status !== 'pending') throw new OpsError('승인 대기 계정만 처리할 수 있습니다.', 409);
    await q(pool, 'UPDATE trade_accounts SET status=$2 WHERE id=$1', [row.id, nextStatus]);
    return retailView(await one(pool, 'SELECT * FROM trade_accounts WHERE id=$1', [row.id]));
  }

  return {
    session, signupGeneral: (v) => signup(v, 'general'), signupRetail: (v) => signup(v, 'retail'), login, logout, vendors, vendor, qrSvg, publicAccount,
    listRetail, approveRetail: (a, accountId) => reviewRetail(a, accountId, 'active'), rejectRetail: (a, accountId) => reviewRetail(a, accountId, 'suspended')
  };
}
