import { Component, DestroyRef, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { StateService } from '../../../core/services/state.service';
import { AuthService } from '../../../core/services/auth.service';
import { forkJoin } from 'rxjs';
import { ProductionClose } from '../../../core/models/types';

interface ProductionLog {
  id: string;
  cierre?: boolean;
  perdidas?: number;
  motivo?: string;
  producto_id: string;
  cantidad: number;
  usuario_id: string;
  created_at: string;
  producto: {
    nombre: string;
    unidad: string;
  };
  usuario: {
    nombre: string;
  };
}

@Component({
  selector: 'app-almacen-reporte',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './almacen-reporte.component.html',
  styleUrl: './almacen-reporte.component.scss',
  standalone: true
})
export class AlmacenReporteComponent implements OnInit {
  private stateService = inject(StateService);
  private authService = inject(AuthService);
  private platformId = inject(PLATFORM_ID);

  private destroyRef = inject(DestroyRef);
  readonly today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
  readonly closingPath = this.authService.userRole === 'admin' ? '/admin/cierre-produccion' : '/almacen/inventario';
  selectedDate = this.today;
  showAdjustments = false;
  logs: ProductionLog[] = [];
  isLoading = false;
  loadFailed = false;
  totalUnitsAdded = 0;
  productSummaries: ProductionClose[] = [];

  ngOnInit() {
    this.loadReport();
  }

  loadReport() {
    if (this.isLoading || !isPlatformBrowser(this.platformId) || !this.authService.isLoggedIn) return;
    this.loadFailed = false;
    this.logs = [];
    this.productSummaries = [];
    if (!this.selectedDate || this.selectedDate > this.today) return;
    this.isLoading = true;
    forkJoin({
      logs: this.stateService.getProductionReport(this.selectedDate),
      products: this.stateService.productionClose(this.selectedDate),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ logs, products }) => {
        this.logs = logs;
        this.productSummaries = products;
        this.showAdjustments = products.some(row => row.ajuste !== 0);
        this.totalUnitsAdded = this.productSummaries.reduce((sum, row) => sum + row.producido, 0);
        this.isLoading = false;
      },
      error: () => {
        this.loadFailed = true;
        this.isLoading = false;
      }
    });
  }

  formatTime(isoString: string): string {
    try {
      const date = new Date(isoString);
      return date.toLocaleTimeString('es-BO', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }
}
