import type { StockItem, StockMovement } from '../../core/models';
import { inject, Injectable } from '@angular/core';
import { ApiClient, itemPath } from '../../core/api/api-client';
const inventory = '/inventory/items';

@Injectable({ providedIn: 'root' })
export class InventoryApi {
  private readonly client = inject(ApiClient);
  listInventory(etag: string) {
    return this.client.list<StockItem>(inventory, etag);
  }

  create(row: StockItem) {
    return this.client.write('POST', inventory, row);
  }
  move(id: string, movement: StockMovement) {
    return this.client.write('POST', itemPath(inventory, id) + '/movements', movement);
  }
}
