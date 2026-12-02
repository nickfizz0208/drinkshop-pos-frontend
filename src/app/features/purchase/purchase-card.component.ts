import { Component, Input } from '@angular/core';
import { PURCHASE_STATUS_LABELS, PurchaseLine, PurchaseRequest, purchaseQty } from '../../models/purchase';

/**
 * 一張進貨申請的卡片（店長、總部共用）：狀態、每項的申請／核准／實收數量、備註與每一步的時間。
 * 動作按鈕由外面用 <ng-content> 放進來。showStore：總部看全部分店時顯示分店名稱。
 */
@Component({
  selector: 'app-purchase-card',
  template: `
    <article class="purchase-card" [attr.data-status]="r.status">
      <header class="card-head">
        <div class="card-title">
          <strong>#{{ r.requestId }}</strong>
          @if (showStore) { <span class="store">{{ r.storeName }}<small>{{ r.storeCode }}</small></span> }
          <span class="status" [attr.data-status]="r.status">{{ labels[r.status] }}</span>
        </div>
        <span class="muted">{{ r.requestedAt }}・{{ r.requestedByName }} 申請</span>
      </header>
      <table class="lines">
        <thead><tr><th>原料</th><th class="num">申請</th><th class="num">核准</th><th class="num">實收</th></tr></thead>
        <tbody>
          @for (l of r.lines; track l.lineId) {
          <tr>
            <td>{{ l.name }}</td>
            <td class="num">{{ qty(l.requestedQty, l) }}</td>
            <td class="num" [class.changed]="l.approvedQty !== null && +l.approvedQty !== +l.requestedQty">{{ qty(l.approvedQty, l) }}</td>
            <td class="num" [class.changed]="l.receivedQty !== null && l.approvedQty !== null && +l.receivedQty !== +l.approvedQty">{{ qty(l.receivedQty, l) }}</td>
          </tr>
          }
        </tbody>
      </table>
      <dl class="notes">
        @if (r.note) { <dt>店長備註</dt><dd>{{ r.note }}</dd> }
        @if (r.reviewedAt) {
          <dt>{{ r.status === 'REJECTED' ? '退回' : '核准' }}</dt>
          <dd>{{ r.reviewedAt }}・{{ r.reviewedByName }}@if (r.reviewNote) { ：{{ r.reviewNote }} }</dd>
        }
        @if (r.shippedAt) { <dt>出貨</dt><dd>{{ r.shippedAt }}・{{ r.shippedByName }}</dd> }
        @if (r.receivedAt) { <dt>收貨</dt><dd>{{ r.receivedAt }}・{{ r.receivedByName }}@if (r.receiveNote) { ：{{ r.receiveNote }} }</dd> }
      </dl>
      <div class="card-actions"><ng-content /></div>
    </article>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .purchase-card { display: grid; gap: 10px; padding: 16px 18px; background: #fff; border: 1px solid var(--border-color); border-radius: 16px; }
    .card-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px 12px; flex-wrap: wrap; }
    .card-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .card-title strong { font-size: 1rem; }
    .store { font-weight: 600; } .store small { margin-left: 4px; color: var(--text-muted); font-weight: 400; }
    .muted { color: var(--text-muted); font-size: 0.8rem; }
    .status { padding: 2px 10px; border-radius: 999px; font-size: 0.78rem; white-space: nowrap; background: #eceeed; color: #4f5853; }
    .status[data-status=PENDING] { background: #fdf1dc; color: #8a5a12; }
    .status[data-status=APPROVED] { background: #e3edf8; color: #2a5a8a; }
    .status[data-status=SHIPPED] { background: #ece6f7; color: #5a3f8a; }
    .status[data-status=RECEIVED] { background: #e3f1e6; color: #1c6b3f; }
    .status[data-status=REJECTED] { background: #fbe9e5; color: #9b3e31; }
    .lines { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    .lines th, .lines td { padding: 6px 8px; border-bottom: 1px solid var(--border-color); text-align: left; }
    .lines th { color: var(--text-muted); font-weight: 600; font-size: 0.76rem; }
    .lines .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .lines td.changed { color: #9a5b14; font-weight: 600; }
    .notes { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; margin: 0; font-size: 0.82rem; }
    .notes:empty { display: none; }
    .notes dt { color: var(--text-muted); } .notes dd { margin: 0; overflow-wrap: anywhere; }
    .card-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
    .card-actions:empty { display: none; }
  `]
})
export class PurchaseCardComponent {
  @Input({ required: true }) r!: PurchaseRequest;
  @Input() showStore = false;
  readonly labels = PURCHASE_STATUS_LABELS;
  qty(value: number | null, line: PurchaseLine): string { return purchaseQty(value, line); }
}
