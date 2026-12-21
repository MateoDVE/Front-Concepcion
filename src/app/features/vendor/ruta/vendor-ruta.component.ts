import { finalize } from 'rxjs';
import { DialogFocusDirective } from '../../../core/directives/dialog-focus.directive';
import { Component, DestroyRef, PLATFORM_ID, inject, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest, interval } from 'rxjs';
import { compareRouteOrders } from '../../../core/models/route-order';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { StateService } from '../../../core/services/state.service';
import { Order, Vendor, OrderStatus } from '../../../core/models/types';
import { FormsModule } from '@angular/forms';


@Component({
  selector: 'app-vendor-ruta',
  imports: [DialogFocusDirective, CommonModule, FormsModule],
  templateUrl: './vendor-ruta.component.html',
  styleUrl: './vendor-ruta.component.scss',
  standalone: true
})
export class VendorRutaComponent implements OnInit {
  private stateService = inject(StateService);

  pendingOrders = new Set<string>();
  actionError = '';
  private changeStatus(id: string, status: OrderStatus, extra?: { failedReason?: string; paymentMethod?: 'efectivo' | 'qr' }, done?: () => void) {
    if (this.pendingOrders.has(id)) return;
    this.pendingOrders.add(id);
    this.actionError = '';
    this.stateService.updateOrderStatus(id, status, extra).pipe(finalize(() => this.pendingOrders.delete(id))).subscribe({
      next: () => { this.expandedOrderIds.delete(id); done?.(); },
      error: (error) => {
        const message = error?.error?.message;
        if (error?.status === 0) {
          this.actionError = 'No hubo respuesta del servidor. Comprueba la conexión y actualiza la ruta antes de reintentar.';
        } else if (error?.status === 401) {
          this.actionError = 'No se pudo validar tu sesión. Vuelve a iniciar sesión.';
        } else if (error?.status === 403) {
          this.actionError = 'Tu cuenta no tiene permiso para cambiar este pedido.';
        } else if (error?.status >= 400 && error.status < 500 && message) {
          this.actionError = Array.isArray(message) ? message.join('. ') : message;
        } else {
          this.actionError = 'El servidor no confirmó el cambio. Actualiza la ruta y revisa el estado del pedido antes de reintentar.';
        }
      }
    });
  }
  getStatusLabel(status: OrderStatus): string {
    return ({ pending: 'Pendiente', loaded: 'Cargado', route: 'En ruta', delivered: 'Entregado', failed: 'No entregado' })[status];
  }
  getAddress(order: Order): string {
    return order.clientAddress || this.stateService.getClientById(order.clientId)?.address || 'Sin dirección registrada';
  }
  activeVendor: Vendor | null = null;
  vendorOrders: Order[] = [];
  
  // Progress indicators
  totalRouteCount = 0;
  completedRouteCount = 0;
  progressPercent = 0;

  // Selected Order for Falla Modal
  failingOrder: Order | null = null;
  failReason = 'Cliente Ausente';
  showFailModal = false;

  // Selected Order for Delivery Modal (Payment Selection)
  deliveringOrder: Order | null = null;
  selectedPaymentMethod: 'efectivo' | 'qr' = 'efectivo';
  showDeliverModal = false;

  // Track expanded cards
  expandedOrderIds = new Set<string>();

  private destroyRef = inject(DestroyRef);
  private platformId = inject(PLATFORM_ID);

  ngOnInit() {
    combineLatest([this.stateService.activeVendor$, this.stateService.todayOrders$])
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(([vendor, orders]) => {
        this.activeVendor = vendor;
        this.vendorOrders = vendor ? orders.filter(o => o.vendorId === vendor.id).sort(compareRouteOrders) : [];
        this.calculateProgress();
      });
    if (isPlatformBrowser(this.platformId)) {
      this.stateService.loadTodayOrders();
      interval(30000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (!this.pendingOrders.size && (typeof document === 'undefined' || !document.hidden)) {
          this.stateService.loadTodayOrders();
        }
      });
    }
  }

  refreshRoute() {
    this.stateService.loadTodayOrders();
  }

  trackByOrderId(_index: number, order: Order): string {
    return order.id;
  }

  calculateProgress() {
    this.totalRouteCount = this.vendorOrders.length;
    this.completedRouteCount = this.vendorOrders.filter(o => o.status === 'delivered' || o.status === 'failed').length;
    this.progressPercent = this.totalRouteCount > 0 
      ? Math.round((this.completedRouteCount / this.totalRouteCount) * 100)
      : 0;
  }

  toggleExpand(orderId: string) {
    if (this.expandedOrderIds.has(orderId)) {
      this.expandedOrderIds.delete(orderId);
    } else {
      this.expandedOrderIds.add(orderId);
    }
  }

  isExpanded(orderId: string): boolean {
    return this.expandedOrderIds.has(orderId);
  }

  getClientInitials(name: string): string {
    return name.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase();
  }

  formatCurrency(value: number): string {
    return `Bs. ${value.toFixed(2)}`;
  }

  // ---- Vendor Flow Actions ----
  markLoaded(orderId: string) {
    this.changeStatus(orderId, 'loaded');
  }

  startDelivery(orderId: string) {
    this.changeStatus(orderId, 'route');
  }

  openDeliverModal(order: Order, event?: Event) {
    event?.stopPropagation();
    this.actionError = '';
    this.deliveringOrder = order;
    this.selectedPaymentMethod = 'efectivo';
    this.showDeliverModal = true;
  }

  closeDeliverModal() {
    this.showDeliverModal = false;
    this.deliveringOrder = null;
  }

  selectPaymentMethod(method: 'efectivo' | 'qr') {
    this.selectedPaymentMethod = method;
  }

  confirmDelivery() {
    if (!this.deliveringOrder) return;
    this.expandedOrderIds.delete(this.deliveringOrder.id);
    this.changeStatus(this.deliveringOrder.id, 'delivered', {
      paymentMethod: this.selectedPaymentMethod
    }, () => this.closeDeliverModal());
  }

  markDelivered(orderId: string) {
    const order = this.vendorOrders.find(o => o.id === orderId);
    if (order) {
      this.openDeliverModal(order);
    } else {
      this.expandedOrderIds.delete(orderId);
      this.changeStatus(orderId, 'delivered', { paymentMethod: 'efectivo' });
    }
  }

  openFailModal(order: Order) {
    this.actionError = '';
    this.failingOrder = order;
    this.failReason = 'Cliente Ausente';
    this.showFailModal = true;
  }

  closeFailModal() {
    this.showFailModal = false;
    this.failingOrder = null;
  }

  submitFalla() {
    if (!this.failingOrder) return;
    this.expandedOrderIds.delete(this.failingOrder.id);
    this.changeStatus(this.failingOrder.id, 'failed', { failedReason: this.failReason }, () => this.closeFailModal());
  }

  openMap(order: Order) {
    if (!order.clientLocationUrl && this.getAddress(order) === 'Sin dirección registrada') {
      this.actionError = 'Registra una dirección o ubicación para abrir el mapa.'; return;
    }
    const url = order.clientLocationUrl || `https://maps.google.com/?q=${encodeURIComponent(this.getAddress(order))}`;
    window.open(url, '_blank');
  }

  callClient(order: Order, event?: Event) {
    event?.stopPropagation();
    const phone = this.getClientPhone(order);
    if (!phone) {
      this.actionError = 'El cliente no tiene un teléfono registrado.';
      return;
    }
    const cleanPhone = phone.replace(/[^\d+]/g, '');
    window.location.href = `tel:${cleanPhone}`;
  }

  getClientPhone(order: Order): string {
    if (order.clientPhone) return order.clientPhone;
    const client = this.stateService.getClientById(order.clientId);
    return client?.phone || '';
  }
}
