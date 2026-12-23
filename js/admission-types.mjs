export const admissionTypes = Object.freeze({
  event: '행사장 입점/홍보',
  apparel: '의류 도매업체/소매점',
  designer: '개인 디자이너 입점'
});
export const apparelModes = Object.freeze({ wholesale: '도매', retail: '소매', both: '도매·소매' });
export const admissionStatuses = Object.freeze({ submitted: '접수됨', needs_info: '보완 요청', reviewed: '검토 완료' });
export const isAdmissionType = type => typeof type === 'string' && Object.hasOwn(admissionTypes, type);
