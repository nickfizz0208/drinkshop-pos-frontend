import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { errorMessage } from '../../services/pos-api.service';
import { PurchaseApiService } from '../../services/purchase-api.service';
import { UiStateService } from '../../shared/ui-state.service';
import {
  PURCHASE_STATUS_LABELS, PurchaseFilter, PurchaseItem, PurchaseRequest, PurchaseShipment, PurchaseShipmentLine,
  inputUnit, purchaseQty, toBaseQty, toInputQty, usesPack
} from '../../models/purchase';
import { PurchaseCardComponent } from './purchase-card.component';
import { PurchaseHistoryComponent } from './purchase-history.component';
import { WarehouseHandoffService } from '../warehouse/warehouse-handoff.service';

/** 狀態篩選：null＝全部。待出貨含部分出貨；待收貨＝有任何一批還沒收貨。 */
const FILTERS: { status: PurchaseFilter | null; label: string }[] = [
  { status: null, label: '全部' }, { status: 'PENDING', label: '待總部處理' }, { status: 'TO_SHIP', label: '待出貨' },
  { status: 'TO_RECEIVE', label: '待收貨' }, { status: 'RECEIVED', label: '已收貨' }, { status: 'REJECTED', label: '退回' },
  { status: 'CANCELLED', label: '已取消' }, { status: 'CLOSED', label: '已結案' }
];
/** 這幾種是還沒結束的，不限日期全部列出。 */
const OPEN_FILTERS: (PurchaseFilter | null)[] = ['PENDING', 'TO_SHIP', 'TO_RECEIVE'];

/**
 * 店長的進貨頁（065、076）：新增進貨申請、看自己店的申請紀錄、取消還沒處理的、逐批確認收貨，以及品項進貨紀錄。
 * 有包裝單位的原料用「幾箱」申請（送出時換成基本單位）。每批確認收貨時實收數會加進這間店的帳面（068）。
 */
@Component({
  selector: 'app-purchase',
  imports: [FormsModule, ModalComponent, PurchaseCardComponent, PurchaseHistoryComponent],
  templateUrl: './purchase.component.html',
  styleUrl: './purchase.component.scss'
})
export class PurchaseComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  private readonly handoff = inject(WarehouseHandoffService);
  readonly ui = inject(UiStateService);
  readonly filters = FILTERS;
  readonly labels = PURCHASE_STATUS_LABELS;

  /** requests：申請紀錄；history：品項進貨紀錄。 */
  view: 'requests' | 'history' = 'requests';
  requests: PurchaseRequest[] = [];
  status: PurchaseFilter | null = null;
  from = '';
  to = '';
  loading = false;
  error = '';
  notice = '';
  busy = false;

  // 新增申請
  items: PurchaseItem[] = [];
  createOpen = false;
  /** 每項原料輸入的數字（有包裝單位時是箱數）。 */
  qty: Record<number, number | null> = {};
  note = '';
  search = '';
  category: string | null = null;
  createError = '';

  // 確認一批收貨
  receiving: { request: PurchaseRequest; shipment: PurchaseShipment } | null = null;
  received: Record<number, number | null> = {};
  receiveNote = '';
  receiveError = '';

  ngOnInit(): void {
    const today = new Date();
    const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    this.to = ymd(today);
    const start = new Date(today); start.setDate(start.getDate() - 29);
    this.from = ymd(start);
    void this.load();
    // 從庫存總覽按「申請進貨」進來：打開新增申請並預填建議數量
    const draft = this.handoff.takePurchaseDraft();
    if (draft) void this.openCreate(draft);
  }

  async load(): Promise<void> {
    this.loading = true; this.error = '';
    try {
      // 待處理、待出貨、待收貨不限日期；全部和已結束的照日期
      const open = this.openStatus;
      this.requests = await this.api.storeList({ status: this.status, from: open ? undefined : this.from, to: open ? undefined : this.to });
    } catch (e) { this.error = errorMessage(e); }
    finally { this.loading = false; }
  }

  async selectStatus(status: PurchaseFilter | null): Promise<void> { this.status = status; await this.load(); }
  get openStatus(): boolean { return OPEN_FILTERS.includes(this.status); }
  get statusLabel(): string { return FILTERS.find(f => f.status === this.status)?.label ?? ''; }

  // ---- 新增申請 ----

  /** draft：原料編號 → 建議數量（基本單位），從庫存總覽帶過來的；0 就留空讓店長填。 */
  async openCreate(draft?: Record<number, number>): Promise<void> {
    this.createError = ''; this.note = ''; this.qty = {}; this.search = ''; this.category = null;
    this.createOpen = true;
    if (!this.items.length) {
      try { this.items = await this.api.items(); } catch (e) { this.createError = errorMessage(e); }
    }
    if (draft) {
      const missing: number[] = [];
      for (const [id, qty] of Object.entries(draft)) {
        const item = this.items.find(i => i.inventoryId === Number(id));
        if (!item) { missing.push(Number(id)); continue; }
        this.qty[item.inventoryId] = qty > 0 ? toInputQty(qty, item) : null;
      }
      if (missing.length) this.createError = `有 ${missing.length} 項原料已封存，不能申請進貨。`;
      // 只顯示帶過來的那幾項，比較好核對
      this.search = '';
      this.category = null;
      this.onlyDraft = new Set(Object.keys(draft).map(Number));
    } else {
      this.onlyDraft = null;
    }
  }
  /** 從庫存總覽帶過來時，清單先只列那幾項（可以按「顯示全部原料」）。 */
  onlyDraft: Set<number> | null = null;

  get categories(): string[] {
    const names: string[] = [];
    for (const i of this.items) { const c = i.category ?? '未分類'; if (!names.includes(c)) names.push(c); }
    return names;
  }
  get visibleItems(): PurchaseItem[] {
    const kw = this.search.trim().toLowerCase();
    if (this.onlyDraft && !kw) return this.items.filter(i => this.onlyDraft!.has(i.inventoryId));
    return this.items.filter(i => kw ? i.name.toLowerCase().includes(kw) : this.category === null || (i.category ?? '未分類') === this.category);
  }
  /** 已經填了數量的原料。 */
  get chosen(): { item: PurchaseItem; qty: number }[] {
    return this.items.filter(i => (this.qty[i.inventoryId] ?? 0) > 0).map(i => ({ item: i, qty: toBaseQty(this.qty[i.inventoryId]!, i) }));
  }
  unit(i: PurchaseItem): string { return inputUnit(i); }
  packHint(i: PurchaseItem): string { return usesPack(i) ? `1 ${i.packUnit}＝${i.perPack} ${i.baseUnit}` : ''; }
  show(qty: number | null, item: { baseUnit: string; packUnit: string | null; perPack: number | null }): string { return purchaseQty(qty, item); }

  async submit(): Promise<void> {
    if (this.busy) return;
    const lines = this.chosen;
    if (!lines.length) { this.createError = '請至少填寫一項原料數量'; return; }
    if (lines.some(l => Math.round(l.qty * 100) !== l.qty * 100)) { this.createError = '數量最多小數 2 位'; return; }
    this.busy = true; this.createError = '';
    try {
      const r = await this.api.create({ note: this.note.trim() || null, lines: lines.map(l => ({ inventoryId: l.item.inventoryId, qty: l.qty })) });
      this.createOpen = false;
      this.flash(`已送出進貨申請 #${r.requestId}，待總部處理。`);
      this.status = null;
      await this.load();
    } catch (e) { this.createError = errorMessage(e); }
    finally { this.busy = false; }
  }

  // ---- 取消、收貨 ----

  async cancel(r: PurchaseRequest): Promise<void> {
    if (this.busy) return;
    this.busy = true; this.error = '';
    try {
      await this.api.cancel(r.requestId);
      this.flash(`已取消進貨申請 #${r.requestId}。`);
      await this.load();
    } catch (e) { this.error = errorMessage(e); }
    finally { this.busy = false; }
  }

  /** 打開一批的收貨視窗：實收數預設照這批出貨數。 */
  openReceive(request: PurchaseRequest, shipment: PurchaseShipment): void {
    this.receiving = { request, shipment }; this.receiveNote = ''; this.receiveError = '';
    this.received = {};
    for (const l of shipment.lines) this.received[l.shipmentLineId] = toInputQty(Number(l.shippedQty), l);
  }
  lineUnit(l: PurchaseShipmentLine): string { return inputUnit(l); }

  async confirmReceive(): Promise<void> {
    const target = this.receiving;
    if (!target || this.busy) return;
    const { request: r, shipment: s } = target;
    const lines: { shipmentLineId: number; receivedQty: number }[] = [];
    for (const l of s.lines) {
      const v = this.received[l.shipmentLineId];
      if (v === null || v === undefined || !Number.isFinite(v) || v < 0) { this.receiveError = `請填「${l.name}」的實收數量（未收到請填 0）`; return; }
      lines.push({ shipmentLineId: l.shipmentLineId, receivedQty: toBaseQty(v, l) });
    }
    this.busy = true; this.receiveError = '';
    try {
      await this.api.receiveShipment(r.requestId, s.shipmentId, { note: this.receiveNote.trim() || null, lines });
      this.receiving = null;
      this.flash(`已確認收貨 #${r.requestId} 第 ${s.seq} 批，實收數量已計入帳面庫存。`);
      await this.load();
    } catch (e) { this.receiveError = errorMessage(e); }
    finally { this.busy = false; }
  }

  private flash(message: string): void { this.notice = message; this.ui.notice = message; }
}
