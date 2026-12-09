import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { PurchaseApiService } from '../../services/purchase-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import { HqStore } from '../../models/hq-report';
import {
  PURCHASE_STATUS_LABELS, PurchaseCounts, PurchaseFilter, PurchaseLine, PurchaseRequest, PurchaseShipment, PurchaseStatus,
  inputUnit, purchaseQty, toBaseQty, toInputQty
} from '../../models/purchase';
import { PurchaseCardComponent } from './purchase-card.component';
import { PurchaseHistoryComponent } from './purchase-history.component';

type Tab = 'PENDING' | 'TO_SHIP' | 'TO_RECEIVE' | 'HISTORY' | 'ITEMS';
/** 待處理、待出貨、待收貨的三種看法：依申請單、依品項、依分店。 */
type Grouping = 'request' | 'item' | 'store';

const REGIONS = ['北部', '中部', '南部', '東部', '離島', '未設定'];
const UNCATEGORIZED = '未分類';

/** 依品項看時的一列：哪張申請單、哪一項、多少（待處理＝申請數、待出貨＝剩下沒出的、待收貨＝已出還沒收的）。 */
export interface ItemRow { key: string; request: PurchaseRequest; line: PurchaseLine; qty: number; shipments: PurchaseShipment[]; }
export interface ItemGroup {
  inventoryId: number; name: string; category: string; baseUnit: string; packUnit: string | null; perPack: number | null;
  total: number; rows: ItemRow[];
}
export interface StoreGroup { storeId: number; storeName: string; storeCode: string; region: string; requests: PurchaseRequest[]; }

/**
 * 總部的進貨審核頁（065、076）：
 * 待處理（核准可改數量／退回要寫原因）、待出貨（分批出貨，可結案剩下的）、待收貨（等店長逐批收貨），
 * 三個都可以依申請單、依品項、依分店看；依品項看待出貨時可以勾選好幾間店一次出貨。
 * 另有歷史紀錄（日期、分店、狀態篩選）與品項進貨紀錄（分類、區域、分店、時間）。
 */
@Component({
  selector: 'app-hq-purchase',
  imports: [FormsModule, ModalComponent, PurchaseCardComponent, PurchaseHistoryComponent],
  templateUrl: './hq-purchase.component.html',
  styleUrl: './purchase.component.scss'
})
export class HqPurchaseComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly posApi = inject(PosApiService);
  readonly ui = inject(UiStateService);
  readonly labels = PURCHASE_STATUS_LABELS;
  readonly regions = REGIONS;
  readonly historyStatuses: PurchaseStatus[] = ['RECEIVED', 'CLOSED', 'REJECTED', 'CANCELLED', 'PENDING', 'APPROVED', 'PARTIAL', 'SHIPPED'];

  tab: Tab = 'PENDING';
  grouping: Grouping = 'request';
  counts: PurchaseCounts = { pending: 0, approved: 0, shipped: 0 };
  requests: PurchaseRequest[] = [];
  stores: HqStore[] = [];
  region: string | null = null;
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

  // 出一批貨／結案視窗（一張申請單）
  shipping: PurchaseRequest | null = null;
  shipQty: Record<number, number | null> = {};
  shipNote = '';
  closing = false;
  closeReason = '';
  shipError = '';

  // 依品項一次出貨：勾選的列（key＝申請單-項目）與這次出多少（輸入框的數字）
  picked = new Set<string>();
  pickQty: Record<string, number | null> = {};
  batchOpen = false;
  batchNote = '';
  batchError = '';

  ngOnInit(): void {
    const today = new Date();
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.to = ymd(today);
    const start = new Date(today); start.setDate(start.getDate() - 29);
    this.from = ymd(start);
    void this.posApi.hqStores().then(s => this.stores = s).catch(() => this.stores = []);
    void this.load();
  }

  get openTab(): boolean { return this.tab === 'PENDING' || this.tab === 'TO_SHIP' || this.tab === 'TO_RECEIVE'; }

  async load(): Promise<void> {
    if (this.tab === 'ITEMS') { await this.loadCounts(); return; }
    this.loading = true; this.error = '';
    try {
      const history = this.tab === 'HISTORY';
      const [list, counts] = await Promise.all([
        this.api.hqList(history
          ? { status: this.historyStatus, storeId: this.storeId, from: this.from, to: this.to }
          : { status: this.tab as PurchaseFilter }),
        this.api.counts()
      ]);
      // 待處理的照申請時間由舊到新，先申請的先處理
      this.requests = history ? list : [...list].reverse();
      this.counts = counts;
      this.resetPicks();
    } catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  private async loadCounts(): Promise<void> {
    try { this.counts = await this.api.counts(); } catch { /* 數字只是提示，失敗不擋畫面 */ }
  }

  async selectTab(tab: Tab): Promise<void> { this.tab = tab; await this.load(); }
  count(tab: Tab): number { return tab === 'PENDING' ? this.counts.pending : tab === 'TO_SHIP' ? this.counts.approved : tab === 'TO_RECEIVE' ? this.counts.shipped : 0; }

  /** 區域選了之後，分店只列那個區域的。 */
  get storeOptions(): HqStore[] { return this.region ? this.stores.filter(s => s.region === this.region) : this.stores; }
  selectRegion(): void { this.storeId = null; if (this.tab === 'HISTORY') void this.load(); }

  /** 待處理、待出貨、待收貨：區域、分店在畫面上篩選（歷史紀錄的分店交給後端）。 */
  get visible(): PurchaseRequest[] {
    return this.requests.filter(r => (this.region === null || r.storeRegion === this.region) && (this.storeId === null || r.storeId === this.storeId));
  }

  // ---- 依品項、依分店 ----

  /** 這一項在目前分頁要看的數量。 */
  private rowQty(r: PurchaseRequest, l: PurchaseLine): { qty: number; shipments: PurchaseShipment[] } {
    if (this.tab === 'PENDING') return { qty: Number(l.requestedQty), shipments: [] };
    if (this.tab === 'TO_SHIP') return { qty: Number(l.remainingQty), shipments: [] };
    const open = r.shipments.filter(s => s.status === 'SHIPPED' && s.lines.some(x => x.lineId === l.lineId));
    const qty = open.reduce((sum, s) => sum + s.lines.filter(x => x.lineId === l.lineId).reduce((a, x) => a + Number(x.shippedQty), 0), 0);
    return { qty: Math.round(qty * 100) / 100, shipments: open };
  }

  get itemGroups(): ItemGroup[] {
    const map = new Map<number, ItemGroup>();
    for (const r of this.visible) for (const l of r.lines) {
      const { qty, shipments } = this.rowQty(r, l);
      if (!(qty > 0)) continue;
      let g = map.get(l.inventoryId);
      if (!g) {
        g = { inventoryId: l.inventoryId, name: l.name, category: l.category ?? UNCATEGORIZED, baseUnit: l.baseUnit, packUnit: l.packUnit,
          perPack: l.perPack, total: 0, rows: [] };
        map.set(l.inventoryId, g);
      }
      g.total = Math.round((g.total + qty) * 100) / 100;
      g.rows.push({ key: `${r.requestId}-${l.lineId}`, request: r, line: l, qty, shipments });
    }
    return [...map.values()].sort((a, b) => a.category.localeCompare(b.category, 'zh-Hant') || a.name.localeCompare(b.name, 'zh-Hant'));
  }

  get storeGroups(): StoreGroup[] {
    const map = new Map<number, StoreGroup>();
    for (const r of this.visible) {
      let g = map.get(r.storeId);
      if (!g) { g = { storeId: r.storeId, storeName: r.storeName, storeCode: r.storeCode, region: r.storeRegion, requests: [] }; map.set(r.storeId, g); }
      g.requests.push(r);
    }
    return [...map.values()].sort((a, b) => regionOrder(a.region) - regionOrder(b.region) || a.storeCode.localeCompare(b.storeCode));
  }

  lineUnit(l: { baseUnit: string; packUnit: string | null; perPack: number | null }): string { return inputUnit(l); }
  show(qty: number | null, l: { baseUnit: string; packUnit: string | null; perPack: number | null }): string { return purchaseQty(qty, l); }
  shipmentText(rows: PurchaseShipment[]): string { return rows.map(s => `第 ${s.seq} 批（${s.shippedAt}）`).join('、'); }

  // ---- 依品項一次出貨 ----

  private resetPicks(): void { this.picked = new Set(); this.pickQty = {}; }
  togglePick(row: ItemRow): void {
    if (this.picked.has(row.key)) { this.picked.delete(row.key); return; }
    this.picked.add(row.key);
    if (this.pickQty[row.key] === undefined || this.pickQty[row.key] === null) this.pickQty[row.key] = toInputQty(row.qty, row.line);
  }
  allPicked(g: ItemGroup): boolean { return g.rows.every(r => this.picked.has(r.key)); }
  toggleGroup(g: ItemGroup): void {
    if (this.allPicked(g)) { for (const r of g.rows) this.picked.delete(r.key); return; }
    for (const r of g.rows) if (!this.picked.has(r.key)) this.togglePick(r);
  }
  /** 勾選的列（照目前的篩選，看不到的不出）。 */
  get pickedRows(): ItemRow[] { return this.itemGroups.flatMap(g => g.rows).filter(r => this.picked.has(r.key)); }
  get pickedStores(): number { return new Set(this.pickedRows.map(r => r.request.storeId)).size; }

  openBatch(): void {
    this.batchError = ''; this.batchNote = '';
    if (!this.pickedRows.length) return;
    this.batchOpen = true;
  }

  async confirmBatch(): Promise<void> {
    if (this.busy) return;
    const lines: { requestId: number; lineId: number; qty: number }[] = [];
    for (const row of this.pickedRows) {
      const v = this.pickQty[row.key];
      if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) { this.batchError = `請填寫「${row.request.storeName}・${row.line.name}」的出貨數量`; return; }
      const qty = toBaseQty(v, row.line);
      if (qty > row.qty) { this.batchError = `「${row.request.storeName}・${row.line.name}」出貨數量不可超過剩餘未出貨數量`; return; }
      lines.push({ requestId: row.request.requestId, lineId: row.line.lineId, qty });
    }
    this.busy = true; this.batchError = '';
    try {
      const done = await this.api.shipBatch({ note: this.batchNote.trim() || null, lines });
      this.batchOpen = false;
      this.ui.notice = `已出貨 ${done.length} 張申請單（${this.pickedStores} 間分店），待店長確認收貨。`;
      await this.load();
    } catch (e) { this.batchError = errorMessage(e); }
    finally { this.busy = false; }
  }

  // ---- 核准、退回 ----

  openReview(r: PurchaseRequest): void {
    this.reviewing = r; this.reviewNote = ''; this.rejecting = false; this.rejectReason = ''; this.reviewError = '';
    this.approved = {};
    for (const l of r.lines) this.approved[l.lineId] = toInputQty(Number(l.requestedQty), l);
  }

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
    await this.act(() => this.api.approve(r.requestId, { note: this.reviewNote.trim() || null, lines }), `已核准 #${r.requestId}，可接續出貨。`,
      e => this.reviewError = e, () => this.reviewing = null);
  }

  async reject(): Promise<void> {
    const r = this.reviewing;
    if (!r || this.busy) return;
    if (!this.rejectReason.trim()) { this.reviewError = '請填寫退回原因'; return; }
    await this.act(() => this.api.reject(r.requestId, this.rejectReason.trim()), `已退回 #${r.requestId}。`,
      e => this.reviewError = e, () => this.reviewing = null);
  }

  // ---- 出一批貨、結案 ----

  openShip(r: PurchaseRequest): void {
    this.shipping = r; this.shipNote = ''; this.closing = false; this.closeReason = ''; this.shipError = '';
    this.shipQty = {};
    for (const l of r.lines) this.shipQty[l.lineId] = Number(l.remainingQty) > 0 ? toInputQty(Number(l.remainingQty), l) : null;
  }
  get shippableLines(): PurchaseLine[] { return this.shipping?.lines.filter(l => Number(l.remainingQty) > 0) ?? []; }

  async ship(): Promise<void> {
    const r = this.shipping;
    if (!r || this.busy) return;
    const lines: { lineId: number; qty: number }[] = [];
    for (const l of this.shippableLines) {
      const v = this.shipQty[l.lineId];
      if (v === null || v === undefined || v === 0) continue;
      if (!Number.isFinite(v) || v < 0) { this.shipError = `「${l.name}」的出貨數量格式錯誤`; return; }
      const qty = toBaseQty(v, l);
      if (qty > Number(l.remainingQty)) { this.shipError = `「${l.name}」出貨數量不可超過剩餘未出貨數量`; return; }
      lines.push({ lineId: l.lineId, qty });
    }
    if (!lines.length) { this.shipError = '請至少填寫一項出貨數量'; return; }
    const partial = lines.length < this.shippableLines.length || lines.some(x => x.qty < Number(this.shippableLines.find(l => l.lineId === x.lineId)!.remainingQty));
    await this.act(() => this.api.ship(r.requestId, { note: this.shipNote.trim() || null, lines }),
      partial ? `已出貨 #${r.requestId}（${r.storeName}）一批，尚有剩餘未出貨。` : `已出貨 #${r.requestId}（${r.storeName}），待店長確認收貨。`,
      e => this.shipError = e, () => this.shipping = null);
  }

  async close(): Promise<void> {
    const r = this.shipping;
    if (!r || this.busy) return;
    if (!this.closeReason.trim()) { this.shipError = '請填寫結案原因'; return; }
    await this.act(() => this.api.close(r.requestId, this.closeReason.trim()), `已將 #${r.requestId} 剩餘未出貨數量結案。`,
      e => this.shipError = e, () => this.shipping = null);
  }

  private async act(call: () => Promise<unknown>, message: string, fail: (e: string) => void, done: () => void): Promise<void> {
    this.busy = true;
    try {
      await call();
      done();
      this.ui.notice = message;
      await this.load();
    } catch (e) { fail(errorMessage(e)); }
    finally { this.busy = false; }
  }
}

function regionOrder(region: string): number { const i = REGIONS.indexOf(region); return i < 0 ? REGIONS.length : i; }
