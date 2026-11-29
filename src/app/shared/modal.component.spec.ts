import { TestBed } from '@angular/core/testing';
import { ModalComponent } from './modal.component';

describe('ModalComponent', () => {
  function create(closeOnBackdrop: boolean) {
    const fixture = TestBed.createComponent(ModalComponent);
    fixture.componentRef.setInput('title', '測試');
    fixture.componentRef.setInput('closeOnBackdrop', closeOnBackdrop);
    fixture.detectChanges();
    const modal = fixture.componentInstance;
    const emitted = jasmine.createSpy('dismissed');
    modal.dismissed.subscribe(emitted);
    const dialog = modal.dialog.nativeElement;
    return { fixture, modal, emitted, dialog };
  }

  it('closes when the backdrop is clicked by default', () => {
    const { fixture, modal, emitted, dialog } = create(true);
    modal.backdrop({ target: dialog } as unknown as MouseEvent);
    expect(emitted).toHaveBeenCalled();
    fixture.destroy();
  });

  it('edit windows (closeOnBackdrop=false) stay open on backdrop click but still close with Esc', () => {
    const { fixture, modal, emitted, dialog } = create(false);
    modal.backdrop({ target: dialog } as unknown as MouseEvent);
    expect(emitted).not.toHaveBeenCalled();
    modal.cancel(new Event('cancel'));
    expect(emitted).toHaveBeenCalled();
    fixture.destroy();
  });
});
