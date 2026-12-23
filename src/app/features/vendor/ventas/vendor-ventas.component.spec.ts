import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { Client, Product, Vendor } from '../../../core/models/types';
import { StateService } from '../../../core/services/state.service';
import { VendorVentasComponent } from './vendor-ventas.component';

describe('Precios en venta directa', () => {
  const client = { id: 'a', name: 'Cliente A' } as Client;
  const product = { id: 'ice', basePrice: 10 } as Product;
  let page: VendorVentasComponent;
  let prices: Subject<unknown[]>;
  let createOrder: jasmine.Spy;

  beforeEach(() => {
    prices = new Subject();
    createOrder = jasmine.createSpy().and.returnValue(new Subject());
    TestBed.configureTestingModule({ providers: [{ provide: StateService, useValue: {
      getLocalDateString: () => '2026-12-22',
      loadSpecialPricesForClient: () => prices,
      getLastPriceApplied: (id: string) => id === 'a' ? 8 : 10,
      createOrder
    } }] });
    page = TestBed.runInInjectionContext(() => new VendorVentasComponent());
    page.activeVendor = { id: 'v' } as Vendor;
    page.products = [product];
    page.selectClient(client);
    page.selectedProductId = product.id;
    page.productQuantity = 80;
  });

  it('espera la tarifa y envía el precio especial', () => {
    page.addProductToSale();
    expect(page.saleItems.length).toBe(0);
    prices.next([]);
    page.addProductToSale();
    expect(page.getSaleTotal()).toBe(640);
    page.submitDirectSale('delivered');
    expect(createOrder.calls.mostRecent().args[0].items[0].price).toBe(8);
  });

  it('bloquea la venta si falla la consulta y recalcula al cambiar de cliente', () => {
    prices.next([]);
    page.addProductToSale();
    const old = prices;
    prices = new Subject();
    page.selectClient({ id: 'b', name: 'B' } as Client);
    old.next([]);
    expect(page.priceState).toBe('loading');
    prices.error(new Error());
    page.submitDirectSale('delivered');
    expect(createOrder).not.toHaveBeenCalled();
    prices = new Subject();
    page.loadPrices();
    prices.next([]);
    expect(page.getSaleTotal()).toBe(800);
  });
});
