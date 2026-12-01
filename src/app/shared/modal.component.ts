import { AfterViewInit, OnDestroy, Component, ElementRef, EventEmitter, Input, Output, ViewChild } from '@angular/core';

// 共用彈窗外殼：title／busy 由父元件傳入，ng-content 放各種表單內容。
// dismissed 通知使用它的元件，由對應 feature state 清除表單狀態。
@Component({
  selector: 'app-modal',
  standalone: true,
  template: `
    <dialog #dialog (cancel)="cancel($event)" (click)="backdrop($event)" [attr.aria-label]="title"
      [class.customizer-dialog]="variant === 'customizer'" [class.wide-dialog]="wide">
      <div class="modal-head">
        <div>
          @if (!subtitleHidden) {
            <p class="modal-context">{{ subtitle }}</p>
          }
          <h2>{{ title }}@if (titleNote) { <small class="title-note">{{ titleNote }}</small> }</h2>
        </div>
        @if (closable) {
          <button type="button" class="icon-button" aria-label="關閉視窗" [disabled]="busy" (click)="dismissed.emit()">×</button>
        }
      </div>
      <ng-content />
    </dialog>
  `,
  styles: [`
    dialog { border: 1px solid var(--border-color); border-radius: 22px; padding: 0; color: var(--text-main); background: white; width: min(590px, calc(100vw - 32px)); max-height: calc(100dvh - 40px); box-shadow: 0 24px 80px #253b3326; margin: auto; }
    /* 背景只用半透明遮罩，不加 backdrop-filter 模糊：平板模式（觸控、顯示縮放）下 Chrome 會把模糊的背景畫成鏡像錯亂 */
    dialog::backdrop { background: #243c3470; }
    .modal-head { position: sticky; top: 0; z-index: 2; background: white; display: flex; justify-content: space-between; align-items: center; padding: 25px 28px 20px; border-bottom: 1px solid var(--border-color); }
    .modal-context { margin: 0 0 5px; font-size: 11px; letter-spacing: 0; color: var(--text-muted); }
    h2 { margin: 0; font-size: 23px; }
    .title-note { margin-left: 10px; font-size: 13px; font-weight: 400; color: var(--text-muted); }
    .customizer-dialog[open] {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      width: min(760px, calc(100% - 32px));
      overflow: hidden;
    }
    /* 寬版（左右兩欄的編輯畫面）：標題、內容、按鈕三列，內容區自己捲，整個視窗不捲 */
    /* --modal-wide：外層可以把寬版調窄，例如結帳視窗 */
    .wide-dialog { width: min(var(--modal-wide, 1120px), calc(100vw - 32px)); }
    .wide-dialog[open] { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; }
    .wide-dialog .modal-head { position: static; padding: 18px 28px 14px; }
    .customizer-dialog .modal-head {
      position: static;
      gap: 12px;
      padding: 12px clamp(14px, 3vw, 24px);
    }
  `]
})
export class ModalComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) title = '';
  @Input() subtitle = 'QINGRI · 門市工作台';
  @Input() busy = false;
  @Input() closable = true;
  @Input() subtitleHidden = false;
  /** 標題右邊的小字說明，例如「最多加5份料」。 */
  @Input() titleNote = '';
  @Input() variant: 'default' | 'customizer' = 'default';
  /** 點視窗外的背景要不要關掉視窗。編輯表單設成 false，免得不小心點到外面、改到一半的內容不見；Esc、× 照樣可以關。 */
  @Input() closeOnBackdrop = true;
  /** 寬版視窗（左右兩欄的編輯畫面）。 */
  @Input() wide = false;
  @Output() dismissed = new EventEmitter<void>();
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;
  private previousOverflow = '';
  private previousFocus: HTMLElement | null = null;
  // 等 HTML dialog 建好後才開啟，並暫停背景捲動；銷毀時恢復原設定。
  ngAfterViewInit(): void {
    if (this.variant === 'customizer' && document.activeElement instanceof HTMLElement) {
      this.previousFocus = document.activeElement;
    }
    this.previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.dialog.nativeElement.showModal();
  }
  ngOnDestroy(): void {
    this.dialog.nativeElement.close();
    document.body.style.overflow = this.previousOverflow;
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
  }
  // 阻止 Esc 的原生直接關窗；送單／上傳中 busy=true 時也不能點背景關閉。
  cancel(event: Event): void { event.preventDefault(); if (!this.busy) this.dismissed.emit(); }
  backdrop(event: MouseEvent): void {
    if (this.closeOnBackdrop && event.target === this.dialog.nativeElement && !this.busy) this.dismissed.emit();
  }
}
