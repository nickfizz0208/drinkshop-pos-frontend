/** 店長的店面管理（069）：自動關店時間、員工帳號。 */
/** autoCloseTime：結算時間（營業日的分界，時間到一定自動關店），null＝還沒設定。 */
export interface StoreSettings { storeId: number; storeCode: string; storeName: string; autoCloseTime: string | null; }

/** 員工帳號（不含密碼）。level：STAFF 店員、POS 前台、POS_BACK 後台；TRAINEE 是以前的新進，只能改成店員。 */
export interface StoreStaff {
  staffId: number; username: string; name: string; level: string; active: boolean; clockPinSet: boolean; createdAt: string | null;
}

export const STAFF_LEVEL_LABELS: Record<string, string> = { TRAINEE: '新進', STAFF: '店員', POS: 'POS 前台', POS_BACK: 'POS 後台' };
/** 店長只能新增店員（071）；POS 前台、後台帳號是總部建分店時一起建的，店長只能重設密碼。 */
export const isSharedLevel = (level: string) => level === 'POS' || level === 'POS_BACK';

export function closeTimeText(time: string | null): string { return time ?? '未設定'; }

/** 密碼規則跟後端一樣：8～64 字、要有英文和數字、不能包含帳號。回傳錯誤訊息，沒問題回空字串。 */
export function passwordProblem(password: string, username: string): string {
  if (password.length < 8 || password.length > 64) return '密碼須為 8～64 字';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return '密碼須同時包含英文及數字';
  if (username && password.toLowerCase().includes(username.toLowerCase())) return '密碼不得包含帳號';
  return '';
}
