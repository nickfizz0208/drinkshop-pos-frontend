import { AfterViewInit, Component, ElementRef, EventEmitter, Input, Output, ViewChild, ViewEncapsulation } from '@angular/core';
import { PRINTER_CONNECTED } from '../../shared/features';
import { ModalComponent } from '../../shared/modal.component';
import { Invoice, Order, OrderItem, SIZE_LABELS, SOURCE_LABELS, SUGAR_LABELS, Size, TEMP_ICE_LABELS, pickupLabel } from '../../models/pos';
import { code39Bars, code39Width } from './code39';
import { PRINT_CSS } from './print-styles';

/** all：發票和杯貼一起（結帳後自動列印用）。 */
export type PrintTab = 'stickers' | 'receipt' | 'all';
interface Sticker { key: string; index: number; total: number; name: string; size: string; spec: string; extras: string; note: string | null; }
interface Line { name: string; qty: number; unit_price: number; }

/** 店名：印在杯貼、證明聯最上面（營業人識別標章）。 */
const STORE_LOGO = '青日茶所';

/**
 * 列印（072）：
 * - auto＝true（結帳、收款後自動跳出）：發票、杯貼結帳完成就該印，不是店員決定要不要印。
 *   有印表機（PRINTER_CONNECTED）就一打開直接送印；沒有印表機時，這個視窗就代表印出來的東西。
 * - auto＝false（訂單管理的補印）：選要印杯貼還是發票，再按列印。
 * 以下是內容說明——列印預覽：沒有接印表機，先在畫面上顯示印出來的樣子；按「列印」用瀏覽器印（可以存成 PDF）。
 * - 杯貼：一杯一張（同一筆明細買 3 杯就 3 張），取消、報廢的不印。
 * - 發票／明細：有效的模擬電子發票（用載具或捐贈就不印證明聯，只印明細），一律標「測試用，非正式發票」。
 *   reprint＝true（從訂單管理補印）時證明聯加註「補印」。
 */
@Component({
  selector: 'app-print-preview',
  imports: [ModalComponent],
  templateUrl: './print-preview.component.html',
  styles: [PRINT_CSS, `
.pp-tabs { display: flex; gap: 8px; margin-bottom: 10px; }
.pp-stage { background: #e9ece6; border-radius: 12px; padding: 16px; max-height: 62vh; overflow: auto; }
/* 畫面上放大看比較清楚；列印時只印 .pp-sheet 裡面的內容，照實際尺寸 */
.pp-stage > .pp-sheet { zoom: 1.25; }
/* 發票在前（交給顧客），杯貼在後 */
.pp-stage > .pp-sheet > .pp-receipt { order: -1; }
.pp-auto { margin: 0 0 10px; padding: 8px 12px; border-radius: 10px; background: #edf5e9; color: #24543c; font-weight: 650; }
.pp-history { margin-top: 12px; font-size: 13px; }
.pp-history li { margin: 2px 0; }
.pp-history .pp-void-tag { color: #b34439; font-weight: 700; }
`],
  encapsulation: ViewEncapsulation.None
})
export class PrintPreviewComponent implements AfterViewInit {
  @Input({ required: true }) order!: Order;
  @Input() tab: PrintTab = 'stickers';
  @Input() reprint = false;
  /** 視窗標題：結帳後自動跳出時顯示「結帳完成・取餐號 007」。 */
  @Input() heading = '列印預覽';
  /** 結帳、收款後自動列印：不顯示分頁、不用按列印。 */
  @Input() auto = false;
  /** 有沒有接印表機（測試可以改）。 */
  @Input() printerConnected = PRINTER_CONNECTED;

  ngAfterViewInit(): void {
    // 有印表機：一打開就送印，不用任何人按
    if (this.auto && this.printerConnected) setTimeout(() => this.print());
  }
  get showStickers(): boolean { return this.tab === 'stickers' || this.tab === 'all'; }
  get showReceipt(): boolean { return this.tab === 'receipt' || this.tab === 'all'; }
  @Output() dismissed = new EventEmitter<void>();
  @ViewChild('sheet') sheet?: ElementRef<HTMLElement>;

  readonly logo = STORE_LOGO;
  readonly sources = SOURCE_LABELS;
  readonly pickupLabel = pickupLabel;

  private gone(item: OrderItem): boolean { return item.status === 'CANCELLED' || item.status === 'WASTED'; }
  /** 杯貼只印飲料：購物袋等商品（073）沒有杯子。 */
  private drink(item: OrderItem): boolean { return item.kind !== 'GOODS'; }

  get stickers(): Sticker[] {
    const live = this.order.items.filter(i => !this.gone(i) && this.drink(i));
    const total = live.reduce((sum, i) => sum + i.qty, 0);
    const out: Sticker[] = [];
    let index = 0;
    for (const item of live) {
      const extras = [...item.toppings.map(t => (t.qty ?? 1) > 1 ? `${t.topping_name}×${t.qty}` : t.topping_name),
        ...(item.options ?? []).map(o => o.qty > 1 ? `${o.option_name}×${o.qty}` : o.option_name)].join('、');
      for (let cup = 0; cup < item.qty; cup++) {
        index++;
        out.push({ key: `${item.item_id}-${cup}`, index, total, name: item.product_name, size: SIZE_LABELS[item.size],
          spec: `${TEMP_ICE_LABELS[item.temp_ice]} / ${SUGAR_LABELS[item.sugar]}`, extras, note: item.note });
      }
    }
    return out;
  }

  /** 目前有效的發票（沒有就是還沒收款、Uber Eats，或後端還沒升級到 072）。 */
  get invoice(): Invoice | null { return this.order.invoices?.find(i => i.status === 'ISSUED') ?? null; }
  get voided(): Invoice[] { return (this.order.invoices ?? []).filter(i => i.status === 'VOID'); }
  /** 印不印紙本證明聯：用載具、捐贈的不印；補印時照樣不印（載具的發票不能補印證明聯）。 */
  get printsProof(): boolean { return !!this.invoice?.printed; }

  get lines(): Line[] {
    const invoice = this.invoice;
    if (invoice) return invoice.items_json.map(l => ({ name: l.size ? `${l.name}（${SIZE_LABELS[l.size]}）` : l.name, qty: l.qty, unit_price: l.unit_price }));
    return this.order.items.filter(i => !this.gone(i)).map(i => ({ name: this.drink(i) ? `${i.product_name}（${SIZE_LABELS[i.size as Size]}）` : i.product_name, qty: i.qty, unit_price: i.unit_price }));
  }
  get total(): number { return this.invoice?.amount ?? this.order.total; }

  /** 115 年 11～12 月 → 「115年11-12月」。 */
  periodText(period: string): string {
    const year = period.slice(0, 3), even = Number(period.slice(3));
    return `${Number(year)}年${String(even - 1).padStart(2, '0')}-${String(even).padStart(2, '0')}月`;
  }
  numberText(no: string): string { return `${no.slice(0, 2)}-${no.slice(2)}`; }
  dateText(value: string): string { return value.replace('T', ' ').slice(0, 19); }
  barcodeText(i: Invoice): string { return `${i.period}${i.invoice_no}${i.random_code}`; }
  bars(text: string) { return code39Bars(text); }
  barWidth(text: string): number { return code39Width(text); }

  /** 模擬 QR Code：只是看起來像，不能掃（正式的要照財政部規格加密）。三個角是定位方塊，其餘依發票號碼決定。 */
  qrCells(seed: string): { x: number; y: number }[] {
    const size = 21, cells: { x: number; y: number }[] = [];
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const finder = (x: number, y: number) => [[0, 0], [size - 7, 0], [0, size - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (finder(x, y)) {
        const [fx, fy] = x < 7 && y < 7 ? [0, 0] : x >= size - 7 ? [size - 7, 0] : [0, size - 7];
        const dx = x - fx, dy = y - fy;
        if (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)) cells.push({ x, y });
        continue;
      }
      h = Math.imul(h ^ (x * 31 + y), 16777619);
      if ((h >>> 13) & 1) cells.push({ x, y });
    }
    return cells;
  }
  carrierText(i: Invoice): string { return i.donate_code ? `已捐贈（捐贈碼 ${i.donate_code}）` : `已存入手機條碼 ${i.carrier}`; }

  /** 只印預覽裡的那一張：寫進隱藏的 iframe 再叫瀏覽器列印，不會把整個工作台印出來。 */
  print(): void {
    const html = this.sheet?.nativeElement.innerHTML;
    if (!html) return;
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc || !frame.contentWindow) { frame.remove(); return; }
    doc.open();
    doc.write(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>列印</title><style>${PRINT_CSS}</style></head>`
      + `<body><div class="pp-sheet">${html}</div></body></html>`);
    doc.close();
    setTimeout(() => {
      frame.contentWindow?.focus(); frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 1000);
    }, 50);
  }
}
