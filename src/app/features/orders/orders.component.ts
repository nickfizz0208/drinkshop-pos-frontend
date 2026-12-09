import { NumpadButtonComponent } from '../../shared/numpad-button.component';
import { IconComponent } from '../../shared/icon.component';
import { Component, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { UiStateService } from '../../shared/ui-state.service';
import { OrdersStateService } from './orders-state.service';
import { ShiftCashComponent } from './shift-cash.component';
import { InvoiceInputComponent } from '../../shared/invoice-input.component';
import { Invoice, Order, pickupLabel } from '../../models/pos';
import { PrintPreviewComponent } from '../print/print-preview.component';
import { CashPadComponent } from '../pos/cash-pad.component';

@Component({
  selector: 'app-orders',
  imports: [NumpadButtonComponent, CashPadComponent, IconComponent, FormsModule, ModalComponent, ShiftCashComponent, InvoiceInputComponent, PrintPreviewComponent],
  templateUrl: './orders.component.html',
  styleUrl: './orders.component.scss'
})
export class OrdersComponent implements OnDestroy {
  readonly state = inject(OrdersStateService);
  readonly ui = inject(UiStateService);
  readonly pickupLabel = pickupLabel;
  /** 補印杯貼、發票／明細（072）。 */
  printing: Order | null = null;
  activeInvoice(order: Order): Invoice | null { return order.invoices?.find(i => i.status === 'ISSUED') ?? null; }
  voidedCount(order: Order): number { return order.invoices?.filter(i => i.status === 'VOID').length ?? 0; }

  /** 「班次與現金」彈窗。 */
  shiftCashOpen = false;

  ngOnDestroy(): void {
    this.state.closeTransient();
  }
}
