import { Injectable } from '@angular/core';

/**
 * 倉庫分頁之間帶資料（068）：庫存總覽按「申請進貨」→ 進貨頁打開新增申請並預填數量；
 * 按「異動」→ 異動紀錄頁只看那一項原料。對方頁面讀到後就清掉。
 */
@Injectable({ providedIn: 'root' })
export class WarehouseHandoffService {
  /** 原料編號 → 建議數量（基本單位）。 */
  purchaseDraft: Record<number, number> | null = null;
  /** 異動紀錄要篩的原料。 */
  movementItem: { inventoryId: number; name: string } | null = null;

  takePurchaseDraft(): Record<number, number> | null { const d = this.purchaseDraft; this.purchaseDraft = null; return d; }
  takeMovementItem(): { inventoryId: number; name: string } | null { const m = this.movementItem; this.movementItem = null; return m; }
  reset(): void { this.purchaseDraft = null; this.movementItem = null; }
}
