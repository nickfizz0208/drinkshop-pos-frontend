import { TestBed } from '@angular/core/testing';
import { PrintPreviewComponent } from './print-preview.component';
import { Invoice, Order, OrderItem } from '../../models/pos';
import { code39Modules } from './code39';

describe('列印預覽（072，模擬發票）', () => {
  const item = (o: Partial<OrderItem> = {}): OrderItem => ({ item_id: 1, product_id: 1, product_name: '紅茶拿鐵', size: 'L', temp_ice: 'LESS', sugar: 'S3', qty: 2,
    unit_price: 65, status: 'PICKED_UP', note: '不要吸管', reason: null, approved_by: null, photo_url: null,
    toppings: [{ order_topping_id: 1, topping_id: 1, topping_name: '珍珠', qty: 1, price_at_order: 10 }], options: [], ...o });
  const invoice = (o: Partial<Invoice> = {}): Invoice => ({ invoice_id: 2, order_id: 9, invoice_no: 'TS00000002', period: '11512', random_code: '0427',
    issued_at: '2026-12-04T15:02:33.123', amount: 130, sales_amount: 124, tax_amount: 6, seller_ban: '00000000', buyer_ban: null, carrier: null,
    donate_code: null, printed: true, status: 'ISSUED', voided_at: null, void_reason: null, replaced_by: null,
    items_json: [{ name: '紅茶拿鐵', size: 'L', qty: 2, unit_price: 65 }], ...o });
  const order = (o: Partial<Order> = {}): Order => ({ order_id: 9, order_no: 'FS-x', pickup_no: 7, business_date: '2026-12-04', source: 'TAKE_OUT', payment: 'CASH',
    payment_status: 'PAID', total: 130, status: 'PICKED_UP', created_at: '2026-12-04T15:02:30', received_cash: 200, change_cash: 70, note: null,
    items: [item(), item({ item_id: 2, product_name: '綠茶', qty: 1, status: 'CANCELLED', toppings: [] })],
    invoices: [invoice(), invoice({ invoice_id: 1, invoice_no: 'TS00000001', amount: 155, sales_amount: 148, tax_amount: 7, status: 'VOID',
      voided_at: '2026-12-04T15:05:00', void_reason: '客人改單', replaced_by: 2 })], ...o });

  async function render(o: Order, tab: 'stickers' | 'receipt' | 'all', reprint = false): Promise<HTMLElement> {
    await TestBed.configureTestingModule({ imports: [PrintPreviewComponent] }).compileComponents();
    const fixture = TestBed.createComponent(PrintPreviewComponent);
    fixture.componentInstance.order = o; fixture.componentInstance.tab = tab; fixture.componentInstance.reprint = reprint;
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('杯貼一杯一張，取消的不印；有取餐號、杯數序號、冰量甜度、加料、備註', async () => {
    const el = await render(order(), 'stickers');
    const stickers = el.querySelectorAll('.pp-sticker');
    expect(stickers.length).toBe(2);
    const text = stickers[1].textContent ?? '';
    expect(text).toContain('007'); expect(text).toContain('2/2'); expect(text).toContain('大杯');
    expect(text).toContain('少冰 / 3分糖'); expect(text).toContain('珍珠'); expect(text).toContain('不要吸管');
    expect(el.textContent).not.toContain('綠茶');
  });

  it('紙本證明聯：期別、號碼、隨機碼、條碼、測試浮水印；補印加註；作廢紀錄另外列出', async () => {
    const el = await render(order(), 'receipt', true);
    const text = el.textContent ?? '';
    expect(text).toContain('電子發票證明聯'); expect(text).toContain('補印');
    expect(text).toContain('115年11-12月'); expect(text).toContain('TS-00000002'); expect(text).toContain('隨機碼 0427');
    expect(text).toContain('測試用'); expect(text).toContain('已作廢'); expect(text).toContain('客人改單');
    expect(el.querySelectorAll('.pp-barcode rect').length).toBeGreaterThan(20);
  });

  it('打統編：印銷售額與稅額、不裁切；用載具：不印證明聯只印明細', async () => {
    let el = await render(order({ invoices: [invoice({ buyer_ban: '12345678' })] }), 'receipt');
    expect(el.textContent).toContain('買方 12345678'); expect(el.textContent).toContain('稅額');
    expect(el.querySelector('.pp-cut')).toBeNull();
    TestBed.resetTestingModule();
    el = await render(order({ invoices: [invoice({ carrier: '/ABC1234', printed: false })] }), 'receipt');
    expect(el.textContent).not.toContain('電子發票證明聯');
    expect(el.textContent).toContain('已存入手機條碼 /ABC1234');
  });

  it('結帳後自動列印：不用切分頁、發票和杯貼一起；沒有印表機時標示模擬，有印表機一打開就送印', async () => {
    await TestBed.configureTestingModule({ imports: [PrintPreviewComponent] }).compileComponents();
    let fixture = TestBed.createComponent(PrintPreviewComponent);
    Object.assign(fixture.componentInstance, { order: order(), tab: 'all', auto: true, printerConnected: false });
    const print = spyOn(fixture.componentInstance, 'print');
    fixture.detectChanges();
    let el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.pp-tabs')).toBeNull();
    expect(el.textContent).toContain('已自動列印（模擬）');
    expect(el.querySelectorAll('.pp-sticker').length).toBe(2);
    expect(el.querySelector('.pp-receipt')).not.toBeNull();
    expect(el.textContent).toContain('完成');
    await new Promise(r => setTimeout(r));
    expect(print).not.toHaveBeenCalled();

    fixture = TestBed.createComponent(PrintPreviewComponent);
    Object.assign(fixture.componentInstance, { order: order(), tab: 'all', auto: true, printerConnected: true });
    const sent = spyOn(fixture.componentInstance, 'print');
    fixture.detectChanges();
    await new Promise(r => setTimeout(r));
    expect(sent).toHaveBeenCalledTimes(1);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('已送出列印');
  });

  it('杯貼不印購物袋等商品（073）；明細照樣列出，不寫杯型', async () => {
    const bag = item({ item_id: 3, product_name: '購物袋', qty: 2, unit_price: 1, kind: 'GOODS', note: null, toppings: [] });
    const el = await render(order({ items: [item(), bag], invoices: [] }), 'all');
    expect(el.querySelectorAll('.pp-sticker').length).toBe(2);
    expect(Array.from(el.querySelectorAll('.pp-sticker')).some(s => s.textContent?.includes('購物袋'))).toBeFalse();
    const receipt = el.querySelector('.pp-receipt')!.textContent ?? '';
    expect(receipt).toContain('購物袋');
    expect(receipt).not.toContain('購物袋（');
  });

  it('Code 39：起訖碼、每字元 9 條其中 3 寬，19 碼長度正確', () => {
    // (19 + 2) 個字元 × 15 格（含 * 的 16 格去掉尾端空白後也是 15）＋ 20 個字元間隔
    expect(code39Modules('11512TS000000020427').length).toBe(21 * 15 + 20);
    expect(() => code39Modules('ab#')).toThrowError(/不支援/);
  });
});
