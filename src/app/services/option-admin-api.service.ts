import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, Observable, timeout } from 'rxjs';
import { API_TIMEOUT_MS, PosApiService } from './pos-api.service';

/** 客製選項（041、075）：priceDelta 每份加減幾元（負數＝折扣）；sizes 適用容量（空的＝都能用）；group 同組一杯只能選一個。 */
export interface AdminOption {
  optionId: number; name: string; priceDelta: number; maxQty: number; sizes: string[]; group: string | null; sortOrder: number; active: boolean;
}
export interface OptionForm { name: string; priceDelta: number | null; maxQty: number; sizes: string[]; group: string; active: boolean; sortOrder?: number; }

/** 總部客製選項 API（只限 HQ）：/api/hq-materials/options。 */
@Injectable({ providedIn: 'root' })
export class OptionAdminApiService {
  private readonly http = inject(HttpClient);
  private readonly pos = inject(PosApiService);
  private wait<T>(request: Observable<T>): Promise<T> { return firstValueFrom(request.pipe(timeout({ first: API_TIMEOUT_MS }))); }
  private get options() { return { headers: this.pos.authHeaders() }; }

  list(): Promise<AdminOption[]> { return this.wait(this.http.get<AdminOption[]>('/api/hq-materials/options', this.options)); }
  create(form: OptionForm): Promise<AdminOption> { return this.wait(this.http.post<AdminOption>('/api/hq-materials/options', form, this.options)); }
  update(id: number, form: OptionForm): Promise<AdminOption> {
    return this.wait(this.http.put<AdminOption>(`/api/hq-materials/options/${id}`, form, this.options));
  }
}
