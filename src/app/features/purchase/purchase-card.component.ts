import { Component, EventEmitter, Input, Output } from '@angular/core';
import { PURCHASE_STATUS_LABELS, PurchaseLine, PurchaseRequest, PurchaseShipment, PurchaseShipmentLine, purchaseQty } from '../../models/purchase';

/**
 * 一張進貨申請的卡片（店長、總部共用）：狀態、每項的申請／核准／已出貨／實收數量、各批出貨、備註與每一步的時間。
 * 整張的動作按鈕由外面用 <ng-content> 放進來。showStore：總部看全部分店時顯示分店名稱。
 * canReceive：店長可以逐批確認收貨，按下時送出 receive（那一批）。
 */
@Component({
  selector: 'app-purchase-card',
  template: `
    <article class="purchase-card" [attr.data-status]="r.status">
      <header class="card-head">
        <div class="card-title">
          <strong>#{{ r.requestId }}</strong>
          @if (showStore) { <span class="store">{{ r.storeName }}<small>{{ r.storeCode }}・{{ r.storeRegion }}</small></span> }
          <span class="status" [attr.data-status]="r.status">{{ labels[r.status] }}</span>
          @if (openShipments) { <span class="status" data-status="SHIPPED">{{ openShipments }} 批待收貨</span> }
        </div>
        <span class="muted">{{ r.requestedAt }}・{{ r.requestedByName }} 申請</span>
      </header>
      <table class="lines">
        <thead><tr><th>原料</th><th class="num">申請</th><th class="num">核准</th><th class="num">已出貨</th><th class="num">實收</th></tr></thead>
        <tbody>
          @for (l of r.lines; track l.lineId) {
          <tr>
            <td>{{ l.name }}</td>
            <td class="num">{{ qty(l.requestedQty, l) }}</td>
            <td class="num" [class.changed]="l.approvedQty !== null && +l.approvedQty !== +l.requestedQty">{{ qty(l.approvedQty, l) }}</td>
            <td class="num" [class.pending]="+l.remainingQty > 0">{{ qty(l.shippedQty, l) }}@if (+l.remainingQty > 0) { <small>（剩 {{ qty(l.remainingQty, l) }}）</small> }</td>
            <td class="num" [class.changed]="l.receivedQty !== null && l.shippedQty !== null && +l.receivedQty !== +l.shippedQty && !hasOpen(l)">{{ qty(l.receivedQty, l) }}</td>
          </tr>
          }
        </tbody>
      </table>
      @if (r.shipments.length) {
        <ol class="shipments" aria-label="出貨批次">
          @for (s of r.shipments; track s.shipmentId) {
            <li [attr.data-status]="s.status">
              <div class="ship-head">
                <strong>第 {{ s.seq }} 批</strong>
                <span class="status" [attr.data-status]="s.status === 'SHIPPED' ? 'SHIPPED' : 'RECEIVED'">{{ s.status === 'SHIPPED' ? '待收貨' : '已收貨' }}</span>
                <span class="muted">{{ s.shippedAt }}・{{ s.shippedByName }} 出貨@if (s.note) { ：{{ s.note }} }</span>
                @if (canReceive && s.status === 'SHIPPED') {
                  <button type="button" class="button primary small" (click)="receive.emit(s)" [disabled]="busy">確認收貨</button>
                }
              </div>
              <p class="ship-lines">@for (l of s.lines; track l.shipmentLineId; let last = $last) {<span [class.short]="isShort(l)">{{ l.name }} {{ shipQty(l) }}</span>@if (!last) {、} }</p>
              @if (s.receivedAt) { <p class="muted">{{ s.receivedAt }}・{{ s.receivedByName }} 收貨@if (s.receiveNote) { ：{{ s.receiveNote }} }</p> }
            </li>
          }
        </ol>
      }
      <dl class="notes">
        @if (r.note) { <dt>店長備註</dt><dd>{{ r.note }}</dd> }
        @if (r.reviewedAt) {
          <dt>{{ r.status === 'REJECTED' ? '退回' : '核准' }}</dt>
          <dd>{{ r.reviewedAt }}・{{ r.reviewedByName }}@if (r.reviewNote) { ：{{ r.reviewNote }} }</dd>
        }
        @if (r.closedAt) { <dt>結案</dt><dd>{{ r.closedAt }}・{{ r.closedByName }}@if (r.closeNote) { ：{{ r.closeNote }} }</dd> }
        @if (r.status === 'RECEIVED' && r.receivedAt) { <dt>完成</dt><dd>{{ r.receivedAt }}・{{ r.receivedByName }}</dd> }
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
    p.muted { margin: 0; }
    .status { padding: 2px 10px; border-radius: 999px; font-size: 0.78rem; white-space: nowrap; background: #eceeed; color: #4f5853; }
    .status[data-status=PENDING] { background: #fdf1dc; color: #8a5a12; }
    .status[data-status=APPROVED] { background: #e3edf8; color: #2a5a8a; }
    .status[data-status=PARTIAL] { background: #e6eef6; color: #2a5a8a; }
    .status[data-status=SHIPPED] { background: #ece6f7; color: #5a3f8a; }
    .status[data-status=RECEIVED] { background: #e3f1e6; color: #1c6b3f; }
    .status[data-status=REJECTED] { background: #fbe9e5; color: #9b3e31; }
    .lines { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    .lines th, .lines td { padding: 6px 8px; border-bottom: 1px solid var(--border-color); text-align: left; }
    .lines th { color: var(--text-muted); font-weight: 600; font-size: 0.76rem; }
    .lines .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .lines td.changed { color: #9a5b14; font-weight: 600; }
    .lines td.pending small { color: #2a5a8a; }
    .shipments { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .shipments li { display: grid; gap: 4px; padding: 8px 10px; border-radius: 10px; background: #f7f8f7; font-size: 0.84rem; }
    .shipments li[data-status=SHIPPED] { background: #f4f0fa; }
    .ship-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .ship-head .button { margin-left: auto; }
    .ship-lines { margin: 0; overflow-wrap: anywhere; }
    .ship-lines .short { color: #9b3e31; font-weight: 600; }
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
  @Input() canReceive = false;
  @Input() busy = false;
  @Output() readonly receive = new EventEmitter<PurchaseShipment>();
  readonly labels = PURCHASE_STATUS_LABELS;

  get openShipments(): number { return this.r.shipments.filter(s => s.status === 'SHIPPED').length; }
  /** 這項還有沒收貨的批次（實收數還不是最後結果，先不標顏色）。 */
  hasOpen(line: PurchaseLine): boolean {
    return this.r.shipments.some(s => s.status === 'SHIPPED' && s.lines.some(l => l.lineId === line.lineId));
  }
  isShort(l: PurchaseShipmentLine): boolean { return l.receivedQty !== null && +l.receivedQty < +l.shippedQty; }
  shipQty(l: PurchaseShipmentLine): string {
    const shipped = purchaseQty(l.shippedQty, l);
    return this.isShort(l) ? `${shipped}（實收 ${purchaseQty(l.receivedQty, l)}）` : shipped;
  }
  qty(value: number | null, line: PurchaseLine): string { return purchaseQty(value, line); }
}
