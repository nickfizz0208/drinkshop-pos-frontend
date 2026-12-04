import { Component, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { BoardOrder, SIZE_LABELS, SOURCE_LABELS, SUGAR_LABELS, TEMP_ICE_LABELS, pickupLabel } from '../../models/pos';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { UiStateService } from '../../shared/ui-state.service';

/** 每幾毫秒重抓一次。 */
const REFRESH_MS = 5000;
/** 新進、剛修改的單維持醒目多久。 */
const HIGHLIGHT_MS = 60000;

/**
 * 製作區畫面（071）：給做飲料的平板看今天最近的訂單、每杯的杯型、冰量、甜度、加料。
 * 只讀，不改訂單狀態（結帳就完成，沒有「製作中」）；取消的單、取消的杯會劃掉，讓製作區知道不用做。
 * 每 5 秒自動重抓；新進的單、剛修改的單會亮起來一分鐘。
 */
@Component({
  selector: 'app-board',
  templateUrl: './board.component.html',
  styleUrl: './board.component.scss'
})
export class BoardComponent implements OnInit, OnDestroy {
  private readonly api = inject(PosApiService);
  private readonly zone = inject(NgZone);
  readonly ui = inject(UiStateService);
  readonly pickupLabel = pickupLabel;
  readonly sizes = SIZE_LABELS;
  readonly temps = TEMP_ICE_LABELS;
  readonly sugars = SUGAR_LABELS;
  readonly sources = SOURCE_LABELS;

  orders: BoardOrder[] = [];
  loaded = false;
  error = '';
  lastRefresh: Date | null = null;
  now = Date.now();

  /** 第一次載入看到的單不算新單；之後才出現的才亮起來。 */
  private seen = new Map<number, string>();
  private highlighted = new Map<number, { kind: 'new' | 'changed'; until: number }>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private loading = false;

  ngOnInit(): void {
    void this.refresh();
    // 計時放在 Angular 之外，等待中的計時不會讓頁面一直算「還沒穩定」；抓資料時再回到 Angular 更新畫面
    this.zone.runOutsideAngular(() => { this.timer = setInterval(() => this.zone.run(() => void this.refresh()), REFRESH_MS); });
  }
  ngOnDestroy(): void { clearInterval(this.timer); }

  async refresh(): Promise<void> {
    if (this.loading || this.ui.preview) { this.loaded = true; return; }
    this.loading = true;
    try {
      const orders = await this.api.board();
      this.now = Date.now();
      for (const order of orders) {
        const before = this.seen.get(order.order_id);
        if (this.loaded && before === undefined) this.highlighted.set(order.order_id, { kind: 'new', until: this.now + HIGHLIGHT_MS });
        else if (before !== undefined && before !== order.updated_at) this.highlighted.set(order.order_id, { kind: 'changed', until: this.now + HIGHLIGHT_MS });
        this.seen.set(order.order_id, order.updated_at);
      }
      for (const [id, mark] of this.highlighted) if (mark.until < this.now) this.highlighted.delete(id);
      // 只有購物袋等商品（073）的單不用做飲料，製作區不顯示（後端已經不回傳商品明細）
      this.orders = orders.filter(o => o.items.length > 0); this.error = ''; this.lastRefresh = new Date();
    } catch (error) {
      // 保留上一次的畫面，下一輪自動重試
      this.error = errorMessage(error);
    } finally { this.loading = false; this.loaded = true; }
  }

  mark(order: BoardOrder): 'new' | 'changed' | null { return this.highlighted.get(order.order_id)?.kind ?? null; }
  cancelled(order: BoardOrder): boolean { return order.status === 'CANCELLED'; }
  itemGone(status: string): boolean { return status === 'CANCELLED' || status === 'WASTED'; }
  /** 這張單還要做的杯數（不含取消、報廢）。 */
  cups(order: BoardOrder): number { return order.items.filter(i => !this.itemGone(i.status)).reduce((sum, i) => sum + i.qty, 0); }
  minutesAgo(order: BoardOrder): string {
    const minutes = Math.max(0, Math.floor((this.now - new Date(order.created_at).getTime()) / 60000));
    return minutes === 0 ? '剛剛' : `${minutes} 分鐘前`;
  }
  time(value: Date | string): string {
    return new Date(value).toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false });
  }
  extras(item: BoardOrder['items'][number]): string {
    return [...item.toppings.map(t => (t.qty ?? 1) > 1 ? `${t.topping_name}×${t.qty}` : t.topping_name),
      ...item.options.map(o => o.qty > 1 ? `${o.option_name}×${o.qty}` : o.option_name)].join('、');
  }
  async fullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* 瀏覽器不支援全螢幕就照常顯示 */ }
  }
}
