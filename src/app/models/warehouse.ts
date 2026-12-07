/**
 * 倉庫（068）：庫存總覽（GET /api/warehouse/stock，只限店長）。數量都是原料的基本單位。
 * pendingQty：進貨申請中（總部還沒處理）；inTransitQty：已核准或已出貨、還沒收貨；withdrawn7d：最近 7 天取料（作廢的不算）。
 * bookQty 可以是負數＝帳面不足。
 */
export interface StockRow {
  inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
  displayByPack: boolean; archived: boolean; bookQty: number; safetyStock: number;
  pendingQty: number; inTransitQty: number; withdrawn7d: number; lastCountedAt: string | null;
}

export type StockState = 'short' | 'low' | 'ok';
export function stockState(r: StockRow): StockState {
  if (r.bookQty < 0) return 'short';
  if (r.bookQty < r.safetyStock) return 'low';
  return 'ok';
}
export const STOCK_STATE_LABELS: Record<StockState, string> = { short: '帳面不足', low: '低於安全庫存', ok: '正常' };

/** 照最近 7 天的取料速度，帳面大約還能用幾天；沒有取料或帳面 ≤ 0 時為 null。 */
export function daysLeft(r: StockRow): number | null {
  if (r.withdrawn7d <= 0 || r.bookQty <= 0) return null;
  return Math.floor(r.bookQty / (r.withdrawn7d / 7));
}

/**
 * 建議進貨量（基本單位）：補到「安全庫存＋一週用量」，扣掉帳面、申請中、在途；有包裝單位時進位到整箱。
 * 只是預填，店長在進貨申請裡可以改。
 */
export function suggestedQty(r: StockRow): number {
  const target = r.safetyStock + r.withdrawn7d;
  const need = target - r.bookQty - r.pendingQty - r.inTransitQty; // 帳面是負數時連缺的一起補
  if (need <= 0) return 0;
  if (r.packUnit && r.perPack && r.perPack > 0) return Math.ceil(need / r.perPack) * r.perPack;
  return Math.ceil(need);
}

/** 帳面異動類型（068）。 */
export const MOVEMENT_TYPES: { type: string; label: string }[] = [
  { type: 'WITHDRAW', label: '取料' }, { type: 'WITHDRAW_VOID', label: '取料作廢' }, { type: 'PURCHASE_RECEIVE', label: '進貨收貨' },
  { type: 'COUNT', label: '盤點校正' }, { type: 'MANUAL_SET', label: '手動校正' }, { type: 'MANUAL_DEDUCT', label: '手動扣除' },
  { type: 'WASTAGE', label: '報廢（倉庫）' }
];
/** 後端一次最多回傳幾筆。 */
export const MOVEMENT_MAX_ROWS = 1000;
