import { closeTimeText, isSharedLevel, passwordProblem } from './store-manage';
import { businessDateOf } from './pos';

describe('店面管理（069）', () => {
  it('結算時間是營業日的分界', () => {
    expect(closeTimeText(null)).toBe('未設定');
    expect(closeTimeText('08:00')).toBe('08:00');
    const at = (iso: string) => new Date(iso + '+08:00');
    expect(businessDateOf(at('2026-12-04T07:59:00'), '08:00')).toBe('2026-12-03');
    expect(businessDateOf(at('2026-12-04T08:00:00'), '08:00')).toBe('2026-12-04');
    expect(businessDateOf(at('2026-12-03T21:59:00'), '22:00')).toBe('2026-12-03');
    expect(businessDateOf(at('2026-12-03T22:00:00'), '22:00')).toBe('2026-12-04');
    expect(businessDateOf(at('2026-12-04T07:59:00'), null)).toBe('2026-12-04');
  });
  it('密碼規則跟後端一樣', () => {
    expect(passwordProblem('abc1234', 'chen')).toContain('8～64');
    expect(passwordProblem('abcdefgh', 'chen')).toContain('英文和數字');
    expect(passwordProblem('chen1234', 'chen')).toContain('不能包含帳號');
    expect(passwordProblem('tea12345', 'chen')).toBe('');
  });
  it('POS 前台、後台是共用帳號', () => {
    expect(isSharedLevel('POS')).toBeTrue();
    expect(isSharedLevel('POS_BACK')).toBeTrue();
    expect(isSharedLevel('STAFF')).toBeFalse();
  });
});
