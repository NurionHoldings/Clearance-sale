import {OpsError} from '../_ops/domain.mjs';
import {sessionCookie} from './service.mjs';

const headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin'};

export function tradeHTTP({service, getActor}) {
  return async (req) => {
    const json = (data, status = 200, extra = {}) => Response.json(data, {status, headers: {...headers, ...extra}});
    try {
      const u = new URL(req.url);
      const path = u.pathname.replace(/^\/trade-api\/?/, '').split('/').filter(Boolean);
      const s = service();
      if (req.method === 'GET') {
        if (path[0] === 'session' && path.length === 1) return json({account: await s.session(req)});
        if (path[0] === 'vendors' && path.length === 1) return json(s.vendors());
        if (path[0] === 'vendors' && path[1] && path.length === 2) return json(s.vendor(path[1]));
        if (path[0] === 'qr.svg' && path.length === 1) {
          const qr = await s.qrSvg(u.origin, u.searchParams.get('kind') || '', u.searchParams.get('vendor') || '');
          return new Response(qr.svg, {headers: {...headers, 'Content-Type': 'image/svg+xml; charset=utf-8'}});
        }
        if (path[0] === 'admin' && path[1] === 'retailers' && path.length === 2) return json(await s.listRetail(await getActor()));
      }
      if (req.method !== 'POST') throw new OpsError('지원하지 않는 요청입니다.', 405);
      if (req.headers.get('origin') !== u.origin || req.headers.get('sec-fetch-site') === 'cross-site') throw new OpsError('같은 사이트에서 요청하세요.', 403);
      if (!req.headers.get('content-type')?.startsWith('application/json')) throw new OpsError('JSON 요청이 필요합니다.', 415);
      const raw = await req.text();
      if (raw.length > 8000) throw new OpsError('요청이 너무 큽니다.', 413);
      let v;
      try { v = JSON.parse(raw); } catch { throw new OpsError('JSON 형식 오류입니다.'); }
      if (path[0] === 'signup-general' && path.length === 1) {
        const out = await s.signupGeneral(v);
        return json({account: out.account}, 201, {'Set-Cookie': sessionCookie(out.token, req)});
      }
      if (path[0] === 'signup-retail' && path.length === 1) {
        const out = await s.signupRetail(v);
        return json({account: out.account}, 201, {'Set-Cookie': sessionCookie(out.token, req)});
      }
      if (path[0] === 'login' && path.length === 1) {
        const out = await s.login(v);
        return json({account: out.account}, 200, {'Set-Cookie': sessionCookie(out.token, req)});
      }
      if (path[0] === 'logout' && path.length === 1) {
        await s.logout(req);
        return json({account: {role: 'guest', status: 'guest', priceKind: 'general'}}, 200, {'Set-Cookie': sessionCookie('', req, true)});
      }
      if (path[0] === 'admin' && path[1] === 'retailers' && path[2] && path[3] === 'approve' && path.length === 4) {
        return json(await s.approveRetail(await getActor(), path[2]));
      }
      if (path[0] === 'admin' && path[1] === 'retailers' && path[2] && path[3] === 'reject' && path.length === 4) {
        return json(await s.rejectRetail(await getActor(), path[2]));
      }
      throw new OpsError('해당 기능을 찾을 수 없습니다.', 404);
    } catch (e) {
      if (!(e instanceof OpsError)) console.error(e);
      return json({error: e instanceof OpsError ? e.message : '서버 처리에 실패했습니다.'}, e instanceof OpsError ? e.status : 500);
    }
  };
}
