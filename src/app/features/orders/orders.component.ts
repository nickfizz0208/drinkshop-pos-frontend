import { NumpadButtonComponent } from '../../shared/numpad-button.component';
import { IconComponent } from '../../shared/icon.component';
import { Component, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { UiStateService } from '../../shared/ui-state.service';
import { OrdersStateService } from './orders-state.service';
import { ShiftCashComponent } from './shift-cash.component';
import { InvoiceInputComponent } from '../../shared/invoice-input.component';
import { Invoice, Order, OrderItem, pickupLabel } from '../../models/pos';
import { PrintPreviewComponent } from '../print/print-preview.component';
import { RecipeDetail } from '../../models/recipe';
import { PosApiService, errorMessage } from '../../services/pos-api.service';
import { RecipeContentComponent } from '../recipes/recipe-content.component';

@Component({
  selector: 'app-orders',
  imports: [NumpadButtonComponent, IconComponent, FormsModule, ModalComponent, RecipeContentComponent, ShiftCashComponent, InvoiceInputComponent, PrintPreviewComponent],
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
  private readonly api = inject(PosApiService);
  private recipeRequest = 0;
  recipeItem: OrderItem | null = null;
  recipe: RecipeDetail | null = null;
  recipeError = '';

  /** 「班次與現金」彈窗。 */
  shiftCashOpen = false;

  async openRecipe(item: OrderItem): Promise<void> {
    if (!item.product_id || this.ui.busy) return;
    const request = ++this.recipeRequest;
    this.recipeItem = item;
    this.recipe = null;
    this.recipeError = '';
    try {
      const recipe = await this.api.recipe(item.product_id);
      if (request === this.recipeRequest) this.recipe = recipe;
    } catch (error) {
      if (request === this.recipeRequest) this.recipeError = errorMessage(error);
    }
  }

  closeRecipe(): void {
    this.recipeRequest++;
    this.recipeItem = null;
    this.recipe = null;
    this.recipeError = '';
  }

  ngOnDestroy(): void {
    this.closeRecipe();
    this.state.closeTransient();
  }
}
