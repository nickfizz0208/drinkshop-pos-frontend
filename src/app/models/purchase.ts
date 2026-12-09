import { formatQty } from '../shared/pack-format';

/**
 * 進貨申請（065、076）：店長申請 → 總部核准（可改數量）／退回 → 總部分批出貨（每批一張出貨單）→ 店長逐批確認收貨。
 * 數量一律是原料的基本單位（例如「包」）；有包裝單位的原料畫面用「幾箱」輸入、顯示時換算。每批收貨時實收數加進帳面。
 */
export type PurchaseStatus = 'PENDING' | 'APPROVED' | 'PARTIAL' | 'SHIPPED' | 'RECEIVED' | 'REJECTED' | 'CANCELLED' | 'CLOSED';

/** 清單用的組合篩選：OPEN 還沒結束、TO_SHIP 待出貨（含部分出貨）、TO_RECEIVE 有批次待收貨。 */
export type PurchaseFilter = PurchaseStatus | 'OPEN' | 'TO_SHIP' | 'TO_RECEIVE';

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  PENDING: '待總部處理', APPROVED: '已核准，待出貨', PARTIAL: '部分出貨', SHIPPED: '已出貨，待收貨', RECEIVED: '已收貨',
  REJECTED: '總部退回', CANCELLED: '已取消', CLOSED: '已結案'
};

export interface PurchaseItem {
  inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
}

/** 一項原料：shippedQty／receivedQty 是各批累計；remainingQty：還可以出貨的量（結案或不在出貨階段時是 0）。 */
export interface PurchaseLine {
  lineId: number; inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
  requestedQty: number; approvedQty: number | null; shippedQty: number | null; receivedQty: number | null; remainingQty: number;
}

/** 一批出貨的一項。lineId：對應申請單的哪一項。receivedQty：null＝還沒收貨。 */
export interface PurchaseShipmentLine {
  shipmentLineId: number; lineId: number; inventoryId: number; name: string; baseUnit: string; packUnit: string | null; perPack: number | null;
  shippedQty: number; receivedQty: number | null;
}

/** 一批出貨。seq：第幾批。status：SHIPPED 待收貨、RECEIVED 已收貨。 */
export interface PurchaseShipment {
  shipmentId: number; seq: number; status: 'SHIPPED' | 'RECEIVED'; note: string | null;
  shippedByName: string; shippedAt: string;
  receivedByName: string | null; receivedAt: string | null; receiveNote: string | null;
  lines: PurchaseShipmentLine[];
}

export interface PurchaseRequest {
  requestId: number; storeId: number; storeCode: string; storeName: string; storeCity: string | null; storeRegion: string;
  status: PurchaseStatus; note: string | null;
  requestedByName: string; requestedAt: string;
  reviewedByName: string | null; reviewedAt: string | null; reviewNote: string | null;
  shippedByName: string | null; shippedAt: string | null;
  receivedByName: string | null; receivedAt: string | null; receiveNote: string | null;
  closedByName: string | null; closedAt: string | null; closeNote: string | null;
  lines: PurchaseLine[];
  shipments: PurchaseShipment[];
}

/**
 * 品項進貨紀錄：一項原料在一間分店、一段期間的進貨量。
 * shippedQty／shipmentCount 依出貨日；receivedQty 依收貨日；shortQty＝那些已收貨批次的出貨－實收（正數＝少收）。
 */
export interface PurchaseHistoryRow {
  inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
  storeId: number; storeCode: string; storeName: string; storeRegion: string;
  shippedQty: number; shipmentCount: number; receivedQty: number; shortQty: number;
}

/** 同一項原料把各分店的進貨量加起來（品項進貨紀錄的主表）。 */
export interface PurchaseHistoryItem {
  inventoryId: number; name: string; category: string | null; baseUnit: string; packUnit: string | null; perPack: number | null;
  shippedQty: number; shipmentCount: number; receivedQty: number; shortQty: number; stores: PurchaseHistoryRow[];
}

export function groupHistory(rows: PurchaseHistoryRow[]): PurchaseHistoryItem[] {
  const map = new Map<number, PurchaseHistoryItem>();
  for (const r of rows) {
    let item = map.get(r.inventoryId);
    if (!item) {
      item = { inventoryId: r.inventoryId, name: r.name, category: r.category, baseUnit: r.baseUnit, packUnit: r.packUnit, perPack: r.perPack,
        shippedQty: 0, shipmentCount: 0, receivedQty: 0, shortQty: 0, stores: [] };
      map.set(r.inventoryId, item);
    }
    item.shippedQty = round2(item.shippedQty + Number(r.shippedQty));
    item.shipmentCount += Number(r.shipmentCount);
    item.receivedQty = round2(item.receivedQty + Number(r.receivedQty));
    item.shortQty = round2(item.shortQty + Number(r.shortQty));
    item.stores.push(r);
  }
  return [...map.values()];
}

function round2(n: number): number { return Math.round(n * 100) / 100; }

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
