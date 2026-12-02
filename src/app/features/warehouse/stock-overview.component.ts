import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../services/pos-api.service';
import { WarehouseApiService } from '../../services/warehouse-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { formatQty } from '../../shared/pack-format';
import { STOCK_STATE_LABELS, StockRow, StockState, daysLeft, stockState, suggestedQty } from '../../models/warehouse';
import { WarehouseHandoffService } from './warehouse-handoff.service';

type Filter = 'attention' | 'all';

/**
 * 倉庫・庫存總覽（068，只限店長）：每項原料現在的帳面、安全庫存、申請中／在途、最近 7 天取料、上次盤點。
 * 帳面不足（負數）紅色、低於安全庫存橘色。勾選後「申請進貨」會打開進貨申請並預填建議數量；「異動」看這項的帳面異動紀錄。
 */
@Component({
  selector: 'app-stock-overview',
  imports: [FormsModule],
  templateUrl: './stock-overview.component.html',
  styleUrl: './stock-overview.component.scss'
})
export class StockOverviewComponent implements OnInit {
  private readonly api = inject(WarehouseApiService);
  private readonly handoff = inject(WarehouseHandoffService);
  readonly ui = inject(UiStateService);
  readonly stateLabels = STOCK_STATE_LABELS;

  rows: StockRow[] = [];
  loading = false;
  error = '';
  filter: Filter = 'attention';
  category: string | null = null;
  search = '';
  selected = new Set<number>();

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    this.loading = true; this.error = '';
    try {
      this.rows = await this.api.stock();
      // 第一次進來沒有需要注意的，就直接看全部
      if (this.filter === 'attention' && !this.attentionCount) this.filter = 'all';
      const ids = new Set(this.rows.map(r => r.inventoryId));
      this.selected = new Set([...this.selected].filter(id => ids.has(id)));
    } catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  state(r: StockRow): StockState { return stockState(r); }
  get shortCount(): number { return this.rows.filter(r => r.bookQty < 0).length; }
  get lowCount(): number { return this.rows.filter(r => stockState(r) === 'low').length; }
  get attentionCount(): number { return this.shortCount + this.lowCount; }
  get transitCount(): number { return this.rows.filter(r => r.inTransitQty > 0 || r.pendingQty > 0).length; }
  get categories(): string[] {
    const names: string[] = [];
    for (const r of this.rows) { const c = r.category ?? '未分類'; if (!names.includes(c)) names.push(c); }
    return names;
  }
  get visibleRows(): StockRow[] {
    const kw = this.search.trim().toLowerCase();
    const order: Record<StockState, number> = { short: 0, low: 1, ok: 2 };
    return this.rows
      .filter(r => this.filter === 'all' || stockState(r) !== 'ok')
      .filter(r => kw ? r.name.toLowerCase().includes(kw) : this.category === null || (r.category ?? '未分類') === this.category)
      .sort((a, b) => this.filter === 'attention' ? order[stockState(a)] - order[stockState(b)] : 0);
  }

  q(qty: number, r: StockRow): string { return formatQty(qty, r); }
  days(r: StockRow): number | null { return daysLeft(r); }
  suggest(r: StockRow): number { return suggestedQty(r); }
  /** 申請中＋在途補上去以後，會不會回到安全庫存以上。 */
  coveredByIncoming(r: StockRow): boolean {
    return stockState(r) !== 'ok' && (r.pendingQty > 0 || r.inTransitQty > 0) && r.bookQty + r.pendingQty + r.inTransitQty >= r.safetyStock;
  }

  toggle(r: StockRow): void {
    if (this.selected.has(r.inventoryId)) this.selected.delete(r.inventoryId); else this.selected.add(r.inventoryId);
  }
  /** 勾選需要注意、而且還沒被在途補足的。 */
  selectNeeded(): void {
    for (const r of this.rows) if (stockState(r) !== 'ok' && suggestedQty(r) > 0) this.selected.add(r.inventoryId);
  }
  clearSelection(): void { this.selected.clear(); }

  /** 帶著勾選的原料和建議數量到進貨頁。建議數量是 0 的帶 null，讓店長自己填。 */
  requestPurchase(): void {
    if (!this.selected.size || this.ui.busy) return;
    const draft: Record<number, number> = {};
    for (const r of this.rows) if (this.selected.has(r.inventoryId)) draft[r.inventoryId] = suggestedQty(r);
    this.handoff.purchaseDraft = draft;
    this.selected.clear();
    this.ui.navigate('purchase');
  }
  showMovements(r: StockRow): void {
    if (this.ui.busy) return;
    this.handoff.movementItem = { inventoryId: r.inventoryId, name: r.name };
    this.ui.navigate('movements');
  }
}
