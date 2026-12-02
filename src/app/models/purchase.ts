import { formatQty } from '../shared/pack-format';

/**
 * 進貨申請（065）：店長申請 → 總部核准（可改數量）／退回 → 總部出貨 → 店長確認收貨。
 * 數量一律是原料的基本單位（例如「包」）；有包裝單位的原料畫面用「幾箱」輸入、顯示時換算。確認收貨時實收數加進帳面。
 */
export type PurchaseStatus = 'PENDING' | 'APPROVED' | 'SHIPPED' | 'RECEIVED' | 'REJECTED' | 'CANCELLED';

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  PENDING: '待總部處理', APPROVED: '已核准，待出貨', SHIPPED: '已出貨，待收貨', RECEIVED: '已收貨', REJECTED: '總部退回', CANCELLED: '已取消'
};

export interface PurchaseItem {
  inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
}

export interface PurchaseLine {
  lineId: number; inventoryId: number; name: string; baseUnit: string; packUnit: string | null; perPack: number | null;
  requestedQty: number; approvedQty: number | null; receivedQty: number | null;
}

export interface PurchaseRequest {
  requestId: number; storeId: number; storeCode: string; storeName: string; status: PurchaseStatus; note: string | null;
  requestedByName: string; requestedAt: string;
  reviewedByName: string | null; reviewedAt: string | null; reviewNote: string | null;
  shippedByName: string | null; shippedAt: string | null;
  receivedByName: string | null; receivedAt: string | null; receiveNote: string | null;
  lines: PurchaseLine[];
}

export interface PurchaseCounts { pending: number; approved: number; shipped: number; }

/** 有包裝單位的原料用「幾箱」輸入。 */
export function usesPack(item: { packUnit: string | null; perPack: number | null }): boolean {
  return !!item.packUnit && !!item.perPack && item.perPack > 0;
}

/** 顯示數量：有包裝單位時「2 箱 4 包」，否則「50 份」。null 顯示「—」。 */
export function purchaseQty(qty: number | null, item: { baseUnit: string; packUnit: string | null; perPack: number | null }): string {
  if (qty === null || qty === undefined) return '—';
  return formatQty(Number(qty), { baseUnit: item.baseUnit, packUnit: item.packUnit, perPack: item.perPack, displayByPack: usesPack(item) });
}

/** 輸入的數字（有包裝單位時是箱數）換成基本單位數量，最多兩位小數。 */
export function toBaseQty(input: number, item: { packUnit: string | null; perPack: number | null }): number {
  const qty = usesPack(item) ? input * Number(item.perPack) : input;
  return Math.round(qty * 100) / 100;
}

/** 基本單位數量換回輸入框的數字（有包裝單位時換成箱數）。 */
export function toInputQty(qty: number, item: { packUnit: string | null; perPack: number | null }): number {
  return usesPack(item) ? Math.round(qty / Number(item.perPack) * 100) / 100 : qty;
}

/** 輸入框旁的單位文字。 */
export function inputUnit(item: { baseUnit: string; packUnit: string | null; perPack: number | null }): string {
  return usesPack(item) ? item.packUnit! : item.baseUnit;
}
