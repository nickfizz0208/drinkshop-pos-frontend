import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { PurchaseApiService } from '../../services/purchase-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { HqStore } from '../../models/hq-report';
import {
  PURCHASE_STATUS_LABELS, PurchaseCounts, PurchaseLine, PurchaseRequest, PurchaseStatus, inputUnit, purchaseQty, toBaseQty, toInputQty
} from '../../models/purchase';
import { PurchaseCardComponent } from './purchase-card.component';

type Tab = 'PENDING' | 'APPROVED' | 'SHIPPED' | 'HISTORY';

/**
 * 總部的進貨審核頁（065）：
 * 待處理（核准可改數量／退回要寫原因）、待出貨（標記已出貨）、已出貨（等店長收貨），以及歷史紀錄（日期、分店、狀態篩選）。
 */
@Component({
  selector: 'app-hq-purchase',
  imports: [FormsModule, ModalComponent, PurchaseCardComponent],
  templateUrl: './hq-purchase.component.html',
  styleUrl: './purchase.component.scss'
})
export class HqPurchaseComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly posApi = inject(PosApiService);
  readonly ui = inject(UiStateService);
  readonly labels = PURCHASE_STATUS_LABELS;
  readonly historyStatuses: PurchaseStatus[] = ['RECEIVED', 'REJECTED', 'CANCELLED', 'PENDING', 'APPROVED', 'SHIPPED'];

  tab: Tab = 'PENDING';
  counts: PurchaseCounts = { pending: 0, approved: 0, shipped: 0 };
  requests: PurchaseRequest[] = [];
  stores: HqStore[] = [];
  storeId: number | null = null;
  historyStatus: PurchaseStatus | null = null;
  from = '';
  to = '';
  loading = false;
  error = '';
  busy = false;

  // 核准／退回視窗
  reviewing: PurchaseRequest | null = null;
  approved: Record<number, number | null> = {};
  reviewNote = '';
  rejecting = false;
  rejectReason = '';
  reviewError = '';

  ngOnInit(): void {
    const today = new Date();
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.to = ymd(today);
    const start = new Date(today); start.setDate(start.getDate() - 29);
    this.from = ymd(start);
    void this.posApi.hqStores().then(s => this.stores = s).catch(() => this.stores = []);
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true; this.error = '';
    try {
      const history = this.tab === 'HISTORY';
      const [list, counts] = await Promise.all([
        this.api.hqList(history
          ? { status: this.historyStatus, storeId: this.storeId, from: this.from, to: this.to }
          : { status: this.tab as PurchaseStatus, storeId: this.storeId }),
        this.api.counts()
      ]);
      // 待處理的照申請時間由舊到新，先申請的先處理
      this.requests = history ? list : [...list].reverse();
      this.counts = counts;
    } catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  async selectTab(tab: Tab): Promise<void> { this.tab = tab; await this.load(); }
  count(tab: Tab): number { return tab === 'PENDING' ? this.counts.pending : tab === 'APPROVED' ? this.counts.approved : tab === 'SHIPPED' ? this.counts.shipped : 0; }

  // ---- 核准、退回 ----

  openReview(r: PurchaseRequest): void {
    this.reviewing = r; this.reviewNote = ''; this.rejecting = false; this.rejectReason = ''; this.reviewError = '';
    this.approved = {};
    for (const l of r.lines) this.approved[l.lineId] = toInputQty(Number(l.requestedQty), l);
  }
  lineUnit(l: PurchaseLine): string { return inputUnit(l); }
  show(qty: number | null, l: PurchaseLine): string { return purchaseQty(qty, l); }

  async approve(): Promise<void> {
    const r = this.reviewing;
    if (!r || this.busy) return;
    const lines: { lineId: number; approvedQty: number }[] = [];
    for (const l of r.lines) {
      const v = this.approved[l.lineId];
      if (v === null || v === undefined || !Number.isFinite(v) || v < 0) { this.reviewError = `請填「${l.name}」的核准數量（不出貨請填 0）`; return; }
      lines.push({ lineId: l.lineId, approvedQty: toBaseQty(v, l) });
    }
    if (!lines.some(l => l.approvedQty > 0)) { this.reviewError = '所有品項核准數量皆為 0 時，請改用「退回」'; return; }
    await this.act(() => this.api.approve(r.requestId, { note: this.reviewNote.trim() || null, lines }), `已核准 #${r.requestId}，可接續出貨。`);
  }

  async reject(): Promise<void> {
    const r = this.reviewing;
    if (!r || this.busy) return;
    if (!this.rejectReason.trim()) { this.reviewError = '請填寫退回原因'; return; }
    await this.act(() => this.api.reject(r.requestId, this.rejectReason.trim()), `已退回 #${r.requestId}。`);
  }

  private async act(call: () => Promise<PurchaseRequest>, message: string): Promise<void> {
    this.busy = true; this.reviewError = '';
    try {
      await call();
      this.reviewing = null;
      this.ui.notice = message;
      await this.load();
    } catch (e) { this.reviewError = errorMessage(e); }
    finally { this.busy = false; }
  }

  // ---- 出貨 ----

  async ship(r: PurchaseRequest): Promise<void> {
    if (this.busy) return;
    this.busy = true; this.error = '';
    try {
      await this.api.ship(r.requestId);
      this.ui.notice = `已標記 #${r.requestId}（${r.storeName}）出貨，待店長確認收貨。`;
      await this.load();
    } catch (e) { this.error = errorMessage(e); }
    finally { this.busy = false; }
  }
}
