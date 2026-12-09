import { TestBed } from '@angular/core/testing';
import { InvoiceInputComponent, emptyInvoice, invoiceError, toInvoiceInfo } from './invoice-input.component';

describe('發票輸入：手機條碼鍵盤（072）', () => {
  async function create() {
    await TestBed.configureTestingModule({ imports: [InvoiceInputComponent] }).compileComponents();
    const fixture = TestBed.createComponent(InvoiceInputComponent);
    fixture.componentInstance.draft = emptyInvoice();
    fixture.detectChanges();
    return fixture;
  }

  it('選手機條碼：顯示掃描建議、游標跳到輸入框；專用鍵盤自動補 /、最多 8 碼、可退格', async () => {
    const fixture = await create();
    const c = fixture.componentInstance;
    c.chooseCarrier(); fixture.detectChanges();
    await new Promise(r => setTimeout(r));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('建議使用掃描槍');
    expect(document.activeElement).toBe(el.querySelector('input.carrier-value'));
    // 專用鍵盤按「鍵盤」才出現
    expect(el.querySelector('.carrier-keys')).toBeNull();
    (el.querySelector('.keys-toggle') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(el.querySelector('.carrier-keys')).not.toBeNull();
    for (const k of 'ABC12345') c.press(k);
    expect(c.draft.carrier).toBe('/ABC1234');
    c.backspace(); expect(c.draft.carrier).toBe('/ABC123');
    for (let i = 0; i < 6; i++) c.backspace();
    expect(c.draft.carrier).toBe('');
  });

  it('沒有捐贈選項；統編也有按了才出現的數字鍵盤，只收數字、最多 8 碼；兩個鍵盤一次只開一個', async () => {
    const fixture = await create();
    const c = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('button')].some(b => b.textContent?.trim() === '捐贈')).toBeFalse();
    expect(el.querySelector('.ban-keys')).toBeNull();
    (el.querySelector('.ban-field .keys-toggle') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(el.querySelector('.ban-keys')).not.toBeNull();
    for (const k of '123456789') c.pressBan(k);
    expect(c.draft.buyerBan).toBe('12345678');
    c.typedBan('12a-34 56'); expect(c.draft.buyerBan).toBe('123456');
    c.chooseCarrier(); fixture.detectChanges();
    c.toggleCarrierKeys(); expect(c.keysOpen).toBeTrue(); expect(c.banKeysOpen).toBeFalse();
    c.toggleBanKeys(); expect(c.banKeysOpen).toBeTrue(); expect(c.keysOpen).toBeFalse();
  });

  it('掃描或打字：轉大寫、補 /、拿掉空白與多餘的 /', async () => {
    const c = (await create()).componentInstance;
    c.typed('abc1234'); expect(c.draft.carrier).toBe('/ABC1234');
    c.typed(' /x.y+z-1 '); expect(c.draft.carrier).toBe('/X.Y+Z-1');
    c.typed('/AB/C'); expect(c.draft.carrier).toBe('/ABC');
  });

  it('格式檢查與送出格式', () => {
    expect(invoiceError({ ...emptyInvoice(), mode: 'carrier', carrier: '/ABC123' })).toContain('手機條碼');
    expect(invoiceError({ ...emptyInvoice(), mode: 'carrier', carrier: '/ABC1234' })).toBeNull();
    expect(invoiceError({ ...emptyInvoice(), mode: 'donate', donateCode: '919', buyerBan: '12345678' })).toContain('不可捐贈');
    expect(toInvoiceInfo(emptyInvoice())).toBeUndefined();
    expect(toInvoiceInfo({ ...emptyInvoice(), mode: 'carrier', carrier: '/ABC1234', buyerBan: '12345678' })).toEqual({ buyerBan: '12345678', carrier: '/ABC1234' });
  });
});
