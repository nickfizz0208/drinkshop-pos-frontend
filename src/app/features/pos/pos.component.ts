import { NumpadButtonComponent } from '../../shared/numpad-button.component';
import { IconComponent } from '../../shared/icon.component';
import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { UiStateService } from '../../shared/ui-state.service';
import { PosStateService } from './pos-state.service';
import { MenuEntry } from '../../models/pos';
import { MemberSelectorComponent } from '../../member-selector/member-selector.component';
import { DrinkCardComponent } from '../../drink-card/drink-card.component';

@Component({
  selector: 'app-pos',
  imports: [NumpadButtonComponent, IconComponent, FormsModule, ModalComponent, MemberSelectorComponent, DrinkCardComponent],
  templateUrl: './pos.component.html',
  styleUrl: './pos.component.scss'
})
export class PosComponent implements AfterViewInit, OnDestroy {
  readonly state = inject(PosStateService);
  readonly ui = inject(UiStateService);
  readonly hasMoreCartItems = signal(false);

  @ViewChild('cartLines', { static: true }) private cartLines!: ElementRef<HTMLElement>;
  @ViewChild('cartContents', { static: true }) private cartContents!: ElementRef<HTMLElement>;
  private cartResize?: ResizeObserver;

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.cartResize = new ResizeObserver(() => this.updateCartScrollHint());
    this.cartResize.observe(this.cartLines.nativeElement);
    this.cartResize.observe(this.cartContents.nativeElement);
  }

  updateCartScrollHint(): void {
    const { scrollTop, clientHeight, scrollHeight } = this.cartLines.nativeElement;
    this.hasMoreCartItems.set(scrollHeight - clientHeight - scrollTop > 1);
  }

  allDrinksUnavailable(entries: MenuEntry[]): boolean {
    return entries.length > 0 && entries.every(entry => Boolean(entry.product.availability));
  }

  get customizerQuantity(): number | null {
    const { qty } = this.state.selection;
    return Number.isNaN(qty) ? null : qty;
  }

  setCustomizerQuantity(qty: number | null): void {
    this.state.selection.qty = qty ?? Number.NaN;
    this.ui.modalError = '';
  }

  stepCustomizerQuantity(delta: -1 | 1): void {
    const { qty } = this.state.selection;
    const next = this.state.validCustomizerQuantity ? qty + delta : 1;
    this.setCustomizerQuantity(next);
  }

  ngOnDestroy(): void {
    this.cartResize?.disconnect();
    this.state.closeTransient();
  }
}
