import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { WithdrawalCreate, WithdrawalItem, WithdrawalRow } from '../models/withdrawal';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 取料登記 API（067），只限 POS 後台、店長。 */
@Injectable({ providedIn: 'root' })
export class WithdrawalApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);
  private wait<T>(request: Observable<T>): Promise<T> { return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS }))); }
  private get options() { return { headers: this.pos.authHeaders() }; }

  items(): Promise<WithdrawalItem[]> { return this.wait(this.http.get<WithdrawalItem[]>('/api/material-withdrawals/items', this.options)); }
  list(date: string): Promise<WithdrawalRow[]> {
    return this.wait(this.http.get<WithdrawalRow[]>('/api/material-withdrawals', { ...this.options, params: { date } }));
  }
  create(body: WithdrawalCreate): Promise<WithdrawalRow[]> {
    return this.wait(this.http.post<WithdrawalRow[]>('/api/material-withdrawals', body, this.options));
  }
  void(id: number, reason: string): Promise<WithdrawalRow> {
    return this.wait(this.http.post<WithdrawalRow>(`/api/material-withdrawals/${id}/void`, { reason }, this.options));
  }
}
