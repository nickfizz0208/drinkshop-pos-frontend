import { Component, ElementRef, Input, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InvoiceInfo } from '../models/pos';

/** 結帳畫面的發票選擇（072，模擬）：紙本、手機條碼，另外可以打統編（捐贈已拿掉；資料格式仍保留 donate 以相容舊資料）。 */
export interface InvoiceDraft { mode: 'paper' | 'carrier' | 'donate'; buyerBan: string; carrier: string; donateCode: string; }
export function emptyInvoice(): InvoiceDraft { return { mode: 'paper', buyerBan: '', carrier: '', donateCode: '' }; }

/** 檢查格式；對了回傳 null，不對回傳要顯示的訊息。 */
export function invoiceError(d: InvoiceDraft): string | null {
  const ban = d.buyerBan.trim();
  if (ban && !/^\d{8}$/.test(ban)) return '統一編號須為 8 位數字。';
  if (d.mode === 'carrier' && !/^\/[0-9A-Z.+-]{7}$/.test(d.carrier.trim().toUpperCase())) return '手機條碼須以 / 開頭，共 8 碼，例如 /ABC1234。';
  if (d.mode === 'donate') {
    if (ban) return '已填寫統一編號之發票不可捐贈。';
    if (!/^\d{3,7}$/.test(d.donateCode.trim())) return '捐贈碼須為 3～7 位數字。';
  }
  return null;
}
/** 轉成送給後端的格式；紙本又沒打統編就回傳 undefined（不用送）。 */
export function toInvoiceInfo(d: InvoiceDraft): InvoiceInfo | undefined {
  const info: InvoiceInfo = {};
  if (d.buyerBan.trim()) info.buyerBan = d.buyerBan.trim();
  if (d.mode === 'carrier') info.carrier = d.carrier.trim().toUpperCase();
  if (d.mode === 'donate') info.donateCode = d.donateCode.trim();
  return Object.keys(info).length ? info : undefined;
}

/** 手機條碼專用鍵盤的按鍵（手機條碼只會有數字、大寫英文和 . + -；開頭的 / 自動補）。 */
const CARRIER_KEYS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM.+-'].map(row => row.split(''));
const CARRIER_LENGTH = 8;

@Component({
  selector: 'app-invoice-input',
  imports: [FormsModule],
  template: `
<fieldset class="invoice-input" [disabled]="disabled">
  <legend>發票 <small class="muted">（模擬，非正式發票）</small></legend>
  <div class="choice-row">
    <button type="button" [class.selected]="draft.mode === 'paper'" (click)="draft.mode = 'paper'">紙本</button>
    <button type="button" [class.selected]="draft.mode === 'carrier'" (click)="chooseCarrier()">手機條碼</button>
  </div>
  @if (draft.mode === 'carrier') {
  <label class="field carrier-field">
    <span class="label-line">手機條碼 <small class="carrier-hint">建議使用掃描槍掃描顧客手機條碼；若無掃描槍，請點選「鍵盤」輸入</small></span>
    <span class="carrier-input-row">
      <!-- inputmode="none"：平板不跳系統鍵盤（按「鍵盤」用專用鍵盤）；掃描槍、實體鍵盤照常能打 -->
      <input #carrierInput name="invoiceCarrier" class="carrier-value" [ngModel]="draft.carrier" (ngModelChange)="typed($event)"
        [attr.maxlength]="carrierLength" inputmode="none" placeholder="/ABC1234" autocomplete="off" spellcheck="false">
      <button type="button" class="keys-toggle" [class.active]="keysOpen" [attr.aria-pressed]="keysOpen"
        [attr.aria-label]="keysOpen ? '收起手機條碼鍵盤' : '打開手機條碼鍵盤'" (mousedown)="$event.preventDefault()"
        (click)="toggleCarrierKeys()">{{ keysOpen ? '收起' : '鍵盤' }}</button>
    </span>
  </label>
  @if (keysOpen) {
  <div class="carrier-keys" role="group" aria-label="手機條碼鍵盤">
    @for (row of keys; track $index) {
    <div class="carrier-row">
      @for (key of row; track key) {
      <button type="button" (mousedown)="$event.preventDefault()" (click)="press(key)" [disabled]="draft.carrier.length >= carrierLength">{{ key }}</button>
      }
    </div>
    }
    <div class="carrier-row">
      <button type="button" class="wide" (mousedown)="$event.preventDefault()" (click)="backspace()" [disabled]="!draft.carrier">退格</button>
      <button type="button" class="wide" (mousedown)="$event.preventDefault()" (click)="draft.carrier = ''" [disabled]="!draft.carrier">清除</button>
    </div>
  </div>
  }
  }
  <label class="field ban-field">
    <span class="label-line">買方統編 <small class="muted">（選填）</small></span>
    <span class="carrier-input-row">
      <!-- 和手機條碼一樣：平板不跳系統鍵盤，按「鍵盤」才出現數字鍵；實體鍵盤照常能打 -->
      <input name="invoiceBan" class="ban-value" [ngModel]="draft.buyerBan" (ngModelChange)="typedBan($event)" maxlength="8"
        inputmode="none" placeholder="8 位數字" autocomplete="off">
      <button type="button" class="keys-toggle" [class.active]="banKeysOpen" [attr.aria-pressed]="banKeysOpen"
        [attr.aria-label]="banKeysOpen ? '收起統編鍵盤' : '打開統編鍵盤'" (mousedown)="$event.preventDefault()"
        (click)="toggleBanKeys()">{{ banKeysOpen ? '收起' : '鍵盤' }}</button>
    </span>
  </label>
  @if (banKeysOpen) {
  <div class="carrier-keys ban-keys" role="group" aria-label="統編鍵盤">
    <div class="carrier-row">
      @for (key of digits; track key) {
      <button type="button" (mousedown)="$event.preventDefault()" (click)="pressBan(key)" [disabled]="draft.buyerBan.length >= banLength">{{ key }}</button>
      }
    </div>
    <div class="carrier-row">
      <button type="button" class="wide" (mousedown)="$event.preventDefault()" (click)="draft.buyerBan = draft.buyerBan.slice(0, -1)" [disabled]="!draft.buyerBan">退格</button>
      <button type="button" class="wide" (mousedown)="$event.preventDefault()" (click)="draft.buyerBan = ''" [disabled]="!draft.buyerBan">清除</button>
    </div>
  </div>
  }
</fieldset>`,
  styles: [`
.invoice-input .field { margin-top: 10px; }
.invoice-input legend small { font-weight: 400; }
.carrier-field { margin-bottom: 8px; }
.carrier-hint { color: var(--warning-color); font-weight: 600; }
.carrier-input-row { display: flex; gap: 8px; min-width: 0; }
.ban-value { flex: 1; min-width: 0; font-size: 18px; letter-spacing: 2px; font-variant-numeric: tabular-nums; }
.carrier-value { flex: 1; min-width: 0; font-size: 20px; letter-spacing: 2px; font-family: ui-monospace, 'Consolas', monospace; }
.keys-toggle { flex: 0 0 auto; min-height: 44px; padding-inline: 14px; border: 1px solid var(--field-border); border-radius: 10px;
  background: var(--bg-input); color: var(--primary-accent); font-weight: 650; }
.keys-toggle.active { background: var(--primary-accent); border-color: var(--primary-accent); color: white; }
.carrier-keys { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
.carrier-row { display: flex; gap: 4px; justify-content: center; }
.carrier-row button { flex: 1 1 0; max-width: 52px; min-height: 38px; border: 1px solid #d5dfd0; border-radius: 8px; background: white;
  font-size: 16px; font-weight: 650; font-family: ui-monospace, 'Consolas', monospace; }
.carrier-row button.wide { max-width: 120px; font-family: inherit; font-size: 14px; }
.carrier-row button:active:not(:disabled) { background: #edf5e9; border-color: #548568; }
.carrier-row button:disabled { opacity: .45; }
`]
})
export class InvoiceInputComponent {
  @Input({ required: true }) draft!: InvoiceDraft;
  @Input() disabled = false;
  @ViewChild('carrierInput') carrierInput?: ElementRef<HTMLInputElement>;
  readonly keys = CARRIER_KEYS;
  /** 手機條碼鍵盤：按「鍵盤」才出現（大多用掃描槍，不用一直佔畫面）。 */
  keysOpen = false;
  /** 統編鍵盤：一樣按「鍵盤」才出現；兩個鍵盤一次只開一個。 */
  banKeysOpen = false;
  readonly digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  readonly banLength = 8;
  readonly carrierLength = CARRIER_LENGTH;

  /** 選手機條碼：游標直接跳到輸入框，接上掃描槍就能掃。 */
  chooseCarrier(): void {
    this.draft.mode = 'carrier';
    setTimeout(() => this.carrierInput?.nativeElement.focus());
  }
  /** 打字或掃描：轉大寫、補開頭的 /、拿掉不合法的字元（例如掃描槍多送的空白）。 */
  typed(value: string): void {
    let v = (value ?? '').toUpperCase().replace(/[^0-9A-Z.+\-\/]/g, '').replace(/(?!^)\//g, '');
    if (v && !v.startsWith('/')) v = '/' + v;
    this.draft.carrier = v.slice(0, CARRIER_LENGTH);
    // 輸入框顯示的值和整理後的不同時（例如被拿掉的字元），同步回去
    const input = this.carrierInput?.nativeElement;
    if (input && input.value !== this.draft.carrier) input.value = this.draft.carrier;
  }
  toggleCarrierKeys(): void { this.keysOpen = !this.keysOpen; if (this.keysOpen) this.banKeysOpen = false; }
  toggleBanKeys(): void { this.banKeysOpen = !this.banKeysOpen; if (this.banKeysOpen) this.keysOpen = false; }
  /** 統編：只留數字，最多 8 碼。 */
  typedBan(value: string): void { this.draft.buyerBan = (value ?? '').replace(/\D/g, '').slice(0, this.banLength); }
  pressBan(key: string): void {
    if (this.draft.buyerBan.length >= this.banLength) return;
    this.draft.buyerBan += key;
  }
  press(key: string): void {
    const current = this.draft.carrier || '/';
    if (current.length >= CARRIER_LENGTH) return;
    this.draft.carrier = current + key;
  }
  backspace(): void {
    const next = this.draft.carrier.slice(0, -1);
    this.draft.carrier = next === '/' ? '' : next;
  }
}
