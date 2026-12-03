import { Injectable, inject } from '@angular/core';
import { PosApiService } from '../../services/pos-api.service';
import { CashierState } from '../../models/pos';

/**
 * POS 前台目前的收銀員（070）。上方工具列顯示、換人；結帳前要有收銀員。
 * 收銀員下班後後端就回「沒有收銀員」，所以開班、結帳後、打開換人視窗時都重新讀一次。
 * 讀不到（斷線、舊版後端）時 loaded 維持 false，不擋結帳，後端照樣會記當下的收銀員（沒有就是空的）。
 */
@Injectable({ providedIn: 'root' })
export class CashierStateService {
  private readonly api = inject(PosApiService);
  state: CashierState | null = null;
  loaded = false;

  get cashier() { return this.state?.cashier ?? null; }
  /** 開班中卻沒有收銀員（要先選才能結帳）。 */
  get missing(): boolean { return this.loaded && !!this.state?.shiftOpen && !this.state.cashier; }

  async refresh(): Promise<void> {
    try { this.state = await this.api.cashier(); this.loaded = true; }
    catch { /* 讀不到就維持原狀，不擋結帳 */ }
  }
  async set(staffId: number, pin: string): Promise<void> {
    this.state = await this.api.setCashier(staffId, pin); this.loaded = true;
  }
  reset(): void { this.state = null; this.loaded = false; }
}
