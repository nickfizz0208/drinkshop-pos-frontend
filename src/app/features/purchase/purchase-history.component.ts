import { Component, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../services/pos-api.service';
import { PurchaseApiService } from '../../services/purchase-api.service';
import { HqStore } from '../../models/hq-report';
import { PurchaseHistoryItem, PurchaseHistoryRow, groupHistory, purchaseQty } from '../../models/purchase';

const UNCATEGORIZED = '未分類';
const REGIONS = ['北部', '中部', '南部', '東部', '離島', '未設定'];

/**
 * 品項進貨紀錄（076）：每項原料一段期間內出了多少貨、實收多少、少收多少。
 * 出貨量依出貨日、實收量依收貨日。總部（hq）看全部分店，可依分類、區域、分店篩選，點一項看各分店；
 * 店長（store）只看自己店，可依分類篩選。同一段日期只查一次，換篩選條件不用重新查詢。
 */
@Component({
  selector: 'app-purchase-history',
  imports: [FormsModule],
  template: `
    <div class="card">
      <div class="filters">
        <label class="date">從 <input type="date" [(ngModel)]="from" (change)="load()" [disabled]="loading"></label>
        <label class="date">到 <input type="date" [(ngModel)]="to" (change)="load()" [disabled]="loading"></label>
        <div class="status-chips" role="group" aria-label="快速選擇期間">
          <button type="button" class="chip" (click)="preset('month')" [disabled]="loading">本月</button>
          <button type="button" class="chip" (click)="preset('last')" [disabled]="loading">上月</button>
          <button type="button" class="chip" (click)="preset('30')" [disabled]="loading">近 30 天</button>
        </div>
      </div>
      <div class="filters">
        <select aria-label="分類" [(ngModel)]="category">
          <option [ngValue]="null">全部分類</option>
          @for (c of categories; track c) { <option [ngValue]="c">{{ c }}</option> }
        </select>
        @if (mode === 'hq') {
          <select aria-label="區域" [(ngModel)]="region" (ngModelChange)="storeId = null">
            <option [ngValue]="null">全部區域</option>
            @for (r of regions; track r) { <option [ngValue]="r">{{ r }}</option> }
          </select>
          <select aria-label="分店" [(ngModel)]="storeId">
            <option [ngValue]="null">{{ region ? region + '全部分店' : '全部分店' }}</option>
            @for (s of storeOptions; track s.storeId) { <option [ngValue]="s.storeId">{{ s.name }}（{{ s.code }}）</option> }
          </select>
        }
        <button type="button" class="text-button" (click)="load()" [disabled]="loading">重新整理</button>
      </div>
      <p class="hint">出貨量依出貨日統計，實收量依收貨日統計；少收＝已收貨批次的出貨量減實收量。@if (mode === 'hq') { 點選品項可檢視各分店明細。 }</p>
    </div>

    @if (error) { <div class="card error-box" role="alert"><p>{{ error }}</p><button class="button secondary small" (click)="load()">重試</button></div> }
    @if (loading) { <div class="card state-box">載入中…</div> }
    @else {
      <div class="card history-card">
        <p class="count">共 {{ items.length }} 項原料</p>
        <div class="table-wrap">
          <table class="history-table">
            <thead><tr><th>原料</th><th>分類</th><th class="num">出貨量</th><th class="num">批數</th><th class="num">實收量</th><th class="num">少收</th></tr></thead>
            <tbody>
              @for (i of items; track i.inventoryId) {
                <tr [class.clickable]="mode === 'hq'" (click)="toggle(i)" [attr.aria-expanded]="mode === 'hq' ? open.has(i.inventoryId) : null">
                  <td>@if (mode === 'hq') { <span class="caret">{{ open.has(i.inventoryId) ? '▾' : '▸' }}</span> }{{ i.name }}</td>
                  <td>{{ i.category ?? '未分類' }}</td>
                  <td class="num">{{ qty(i.shippedQty, i) }}</td>
                  <td class="num">{{ i.shipmentCount }}</td>
                  <td class="num">{{ qty(i.receivedQty, i) }}</td>
                  <td class="num" [class.short]="i.shortQty > 0">{{ i.shortQty ? qty(i.shortQty, i) : '—' }}</td>
                </tr>
                @if (mode === 'hq' && open.has(i.inventoryId)) {
                  @for (s of i.stores; track s.storeId) {
                    <tr class="sub">
                      <td>{{ s.storeName }}<small>{{ s.storeCode }}</small></td>
                      <td>{{ s.storeRegion }}</td>
                      <td class="num">{{ qty(s.shippedQty, s) }}</td>
                      <td class="num">{{ s.shipmentCount }}</td>
                      <td class="num">{{ qty(s.receivedQty, s) }}</td>
                      <td class="num" [class.short]="s.shortQty > 0">{{ s.shortQty ? qty(s.shortQty, s) : '—' }}</td>
                    </tr>
                  }
                }
              } @empty {
                <tr><td colspan="6" class="empty">此期間無符合條件的進貨紀錄。</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    }
  `,
  styleUrl: './purchase.component.scss',
  styles: [`
    :host { display: flex; flex-direction: column; gap: 16px; }
    .filters + .filters { margin-top: 10px; }
    .history-card { display: grid; gap: 10px; }
    .table-wrap { overflow-x: auto; }
    .history-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    .history-table th, .history-table td { padding: 8px 10px; border-bottom: 1px solid var(--border-color); text-align: left; }
    .history-table th { color: var(--text-muted); font-size: 0.78rem; font-weight: 600; }
    .history-table tr.clickable { cursor: pointer; }
    .history-table tr.clickable:hover td { background: #f6f9f4; }
    .history-table tr.sub td { background: #fafbfa; font-size: 0.84rem; }
    .history-table tr.sub td:first-child { padding-left: 32px; }
    .history-table small { margin-left: 6px; color: var(--text-muted); }
    .history-table .caret { display: inline-block; width: 1.2em; color: var(--text-muted); }
    .history-table td.short { color: #9b3e31; font-weight: 600; }
    .history-table .empty { text-align: center; color: var(--text-muted); }
  `]
})
export class PurchaseHistoryComponent implements OnInit {
  private readonly api = inject(PurchaseApiService);
  /** hq：總部看全部分店；store：店長看自己店。 */
  @Input() mode: 'hq' | 'store' = 'store';
  /** 總部的分店清單（篩選用）。 */
  @Input() stores: HqStore[] = [];
  readonly regions = REGIONS;

  rows: PurchaseHistoryRow[] = [];
  from = '';
  to = '';
  category: string | null = null;
  region: string | null = null;
  storeId: number | null = null;
  open = new Set<number>();
  loading = false;
  error = '';

  ngOnInit(): void { this.preset('30'); }

  preset(kind: 'month' | 'last' | '30'): void {
    const today = new Date();
    let start: Date; let end: Date;
    if (kind === 'month') { start = new Date(today.getFullYear(), today.getMonth(), 1); end = today; }
    else if (kind === 'last') { start = new Date(today.getFullYear(), today.getMonth() - 1, 1); end = new Date(today.getFullYear(), today.getMonth(), 0); }
    else { end = today; start = new Date(today); start.setDate(start.getDate() - 29); }
    this.from = ymd(start); this.to = ymd(end);
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.from || !this.to) return;
    if (this.from > this.to) { this.error = '開始日期不能晚於結束日期'; return; }
    this.loading = true; this.error = '';
    try {
      this.rows = this.mode === 'hq'
        ? await this.api.hqHistory({ from: this.from, to: this.to })
        : await this.api.storeHistory({ from: this.from, to: this.to });
    } catch (e) { this.error = errorMessage(e); this.rows = []; }
    finally { this.loading = false; }
  }

  get categories(): string[] {
    const names: string[] = [];
    for (const r of this.rows) { const c = r.category ?? UNCATEGORIZED; if (!names.includes(c)) names.push(c); }
    return names;
  }

  /** 區域下拉選了之後，分店只列那個區域的。 */
  get storeOptions(): HqStore[] { return this.region ? this.stores.filter(s => s.region === this.region) : this.stores; }

  get items(): PurchaseHistoryItem[] {
    return groupHistory(this.rows.filter(r =>
      (this.category === null || (r.category ?? UNCATEGORIZED) === this.category)
      && (this.region === null || r.storeRegion === this.region)
      && (this.storeId === null || r.storeId === this.storeId)));
  }

  toggle(i: PurchaseHistoryItem): void {
    if (this.mode !== 'hq') return;
    if (this.open.has(i.inventoryId)) this.open.delete(i.inventoryId); else this.open.add(i.inventoryId);
  }

  qty(value: number, item: { baseUnit: string; packUnit: string | null; perPack: number | null }): string { return purchaseQty(Number(value), item); }
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
