import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from '../../shared/modal.component';
import { SALE_KINDS, SaleKind } from '../../models/sale-status';
import { SaleRow, SaleStatusStateService } from './sale-status-state.service';

/** 售完管理頁：勾選售完的飲品、加料、原料、半成品，並選今日售完或永久售完；原料售完時，用到它的飲品與加料一起售完。 */
@Component({
  selector: 'app-sale-status',
  imports: [FormsModule, ModalComponent],
  templateUrl: './sale-status.component.html',
  styleUrl: './sale-status.component.scss'
})
export class SaleStatusComponent implements OnInit, OnDestroy {
  readonly state = inject(SaleStatusStateService);
  readonly ui = this.state.ui;
  readonly kinds = SALE_KINDS;
  get kindLabel(): string { return SALE_KINDS.find(k => k.kind === this.state.kind)?.label ?? ''; }

  ngOnInit(): void { void this.state.load(); }
  ngOnDestroy(): void { this.state.closeTransient(); }

  toggle(kind: SaleKind, id: number, event: Event): void {
    this.state.toggle(kind, id, (event.target as HTMLInputElement).checked);
  }
  stateLabel(r: SaleRow): string { return r.state === 'on' ? '販售中' : r.state === 'stopped' ? (r.todayOnly ? '今日售完' : '永久售完') : '連動售完'; }
}
