import { DialogFocusDirective } from '../../../core/directives/dialog-focus.directive';
import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { StateService } from '../../../core/services/state.service';
import { Order, Product } from '../../../core/models/types';
import { FeedbackModalComponent } from '../../../core/components/feedback-modal/feedback-modal.component';
import { ExcelExportService } from '../../../core/services/excel-export.service';
import { ClientDeliveriesComponent } from './client-deliveries.component';
import { AlmacenReporteComponent } from '../../almacen/reporte/almacen-reporte.component';

type ReportTab = 'today' | 'production' | 'history' | 'monthly';

interface ProductSummary {
  productId: string;
  name: string;
  quantitySold: number;
  totalRevenue: number;
  unit: string;
}

interface MonthlySummary {
  monthKey: string;     // e.g. "2026-07"
  monthName: string;    // e.g. "Julio 2026"
  daysCount: number;
  totalOrders: number;
  totalDelivered: number;
  totalFailed: number;
  totalSistema: number;
  totalRecaudado: number;
  totalDiferencia: number;
  efficiencyRate: number;
  isExpanded: boolean;
  dailyClosures: any[];
}

@Component({
  selector: 'app-admin-reporte',
  imports: [DialogFocusDirective, CommonModule, FormsModule, FeedbackModalComponent, ClientDeliveriesComponent, AlmacenReporteComponent],
  templateUrl: './admin-reporte.component.html',
  styleUrl: './admin-reporte.component.scss',
  standalone: true
})
export class AdminReporteComponent implements OnInit {
  private stateService = inject(StateService);
  private excelService = inject(ExcelExportService);
  readonly clients$ = this.stateService.clients$;

  // Tab State
  activeTab: ReportTab = 'today';
  isTodayClosed = false;

  // --- Tab 1: Today's closing (open day) ---
  orders: Order[] = [];
  products: Product[] = [];
  totalOrders = 0;
  deliveredCount = 0;
  failedCount = 0;
  pendingCount = 0;
  totalCollected = 0;
  todayCashTotal = 0;
  todayQrTotal = 0;
  efficiencyRate = 0;
  failedOrders: Order[] = [];
  deliveredOrders: Order[] = [];
  productSummaries: ProductSummary[] = [];

  // --- Tab 2: Historical Day ---
  historyDate = this.getLocalDateString();
  historyLoading = false;
  historyReportData: any[] = []; // Desglose por vendedor from API
  historyTotalOrders = 0;
  historyDeliveredCount = 0;
  historyFailedCount = 0;
  historyPendingCount = 0;
  historyTotalCollected = 0;
  historyTotalSistema = 0;
  historyDifference = 0;
  historyEfficiencyRate = 0;
  historyCashTotal = 0;
  historyQrTotal = 0;
  historyFailedOrders: Order[] = [];
  historyDeliveredOrders: Order[] = [];
  historyProductSummaries: ProductSummary[] = [];

  // --- Tab 3: Monthly report ---
  monthlyLoading = false;
  monthlyRecords: any[] = []; // Raw history records from /closings/report/history
  monthlySummaries: MonthlySummary[] = [];
  showFeedbackModal = false;
  feedbackTitle = '';
  feedbackMessage = '';
  feedbackTone: 'info' | 'success' | 'warning' | 'error' = 'info';
  private feedbackAfterClose: (() => void) | null = null;
  showCloseDayModal = false;
  showMoveModal = false;
  isMovingOrders = false;

  ngOnInit() {
    this.checkIfTodayIsClosed();
    this.stateService.products$.subscribe(p => {
      this.products = p;
      this.computeTodayReport();
      // If we are on historical tab, re-compute historical data
      if (this.activeTab === 'history') {
        this.computeHistoricalOrdersSummary();
      }
    });

    this.stateService.orders$.subscribe(orders => {
      this.orders = orders;
      this.computeTodayReport();
      // If we are on historical tab, re-compute historical data
      if (this.activeTab === 'history') {
        this.computeHistoricalOrdersSummary();
      }
    });
  }

  selectTab(tab: ReportTab) {
    this.activeTab = tab;
    if (tab === 'history') {
      this.fetchDailyHistory();
    } else if (tab === 'monthly') {
      this.fetchMonthlyReport();
    }
  }

  // --- Logic for Tab 1 (Today) ---
  computeTodayReport() {
    // Filter only today's orders for the active (open) day
    const todayStr = this.getLocalDateString();
    const todayOrders = this.orders.filter(o => this.stateService.getOrderDate(o) === todayStr);

    this.totalOrders = todayOrders.length;
    this.deliveredCount = todayOrders.filter(o => o.status === 'delivered').length;
    this.failedCount = todayOrders.filter(o => o.status === 'failed').length;
    this.pendingCount = todayOrders.filter(o => o.status === 'pending' || o.status === 'loaded' || o.status === 'route').length;
    
    this.totalCollected = todayOrders
      .filter(o => o.status === 'delivered')
      .reduce((sum, o) => sum + o.total, 0);

    this.todayCashTotal = todayOrders
      .filter(o => o.status === 'delivered' && (o.paymentMethod === 'efectivo' || !o.paymentMethod))
      .reduce((sum, o) => sum + o.total, 0);

    this.todayQrTotal = todayOrders
      .filter(o => o.status === 'delivered' && o.paymentMethod === 'qr')
      .reduce((sum, o) => sum + o.total, 0);

    this.efficiencyRate = this.totalOrders > 0 
      ? Math.round((this.deliveredCount / this.totalOrders) * 100) 
      : 0;

    this.failedOrders = todayOrders.filter(o => o.status === 'failed');
    this.deliveredOrders = todayOrders.filter(o => o.status === 'delivered');

    const salesMap = new Map<string, { quantity: number; revenue: number }>();
    todayOrders
      .filter(o => o.status === 'delivered')
      .forEach(order => {
        order.items.forEach(item => {
          const current = salesMap.get(item.productId) || { quantity: 0, revenue: 0 };
          salesMap.set(item.productId, {
            quantity: current.quantity + item.quantity,
            revenue: current.revenue + (item.quantity * item.price)
          });
        });
      });

    this.productSummaries = this.products.map(prod => {
      const sales = salesMap.get(prod.id) || { quantity: 0, revenue: 0 };
      return {
        productId: prod.id,
        name: prod.name,
        quantitySold: sales.quantity,
        totalRevenue: sales.revenue,
        unit: prod.unit
      };
    }).filter(s => s.quantitySold > 0);
  }

  checkIfTodayIsClosed() {
    if (typeof window === 'undefined') return;
    this.stateService.isTodayClosed$.subscribe({
      next: (closed) => {
        this.isTodayClosed = closed;
      },
      error: (err) => console.error('Error checking if today is closed', err)
    });
  }

  closeDay() {
    this.showCloseDayModal = true;
  }

  cancelCloseDay() {
    this.showCloseDayModal = false;
  }

  openMoveModal() {
    this.showMoveModal = true;
  }

  cancelMoveModal() {
    this.showMoveModal = false;
  }

  confirmMoveOrders() {
    this.isMovingOrders = true;
    this.stateService.moveUnfulfilledOrdersToNextDay(this.getLocalDateString()).subscribe({
      next: (res) => {
        this.isMovingOrders = false;
        this.showMoveModal = false;
        const count = res?.movedCount ?? (this.pendingCount + this.failedCount);
        const targetDate = res?.targetDate || 'mañana';
        this.openFeedbackModal(
          'Pedidos Reprogramados',
          `Se han trasladado ${count} pedido(s) a la jornada siguiente (${targetDate}) con estado Pendiente.`,
          'success',
          () => {
            this.stateService.loadOrders();
          }
        );
      },
      error: (err) => {
        console.error('Error al mover pedidos al día siguiente', err);
        this.isMovingOrders = false;
        this.showMoveModal = false;
        this.openFeedbackModal('Error', 'No se pudieron trasladar los pedidos al día siguiente.', 'error');
      }
    });
  }

  openFeedbackModal(title: string, message: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info', afterClose?: () => void) {
    this.feedbackTitle = title;
    this.feedbackMessage = message;
    this.feedbackTone = tone;
    this.feedbackAfterClose = afterClose || null;
    this.showFeedbackModal = true;
  }

  closeFeedbackModal() {
    this.showFeedbackModal = false;
    const afterClose = this.feedbackAfterClose;
    this.feedbackAfterClose = null;
    afterClose?.();
  }

  confirmCloseDay() {
    this.stateService.resetData().subscribe({
      next: () => {
        this.showCloseDayModal = false;
        this.openFeedbackModal('Jornada consolidada', 'Jornada consolidada con éxito.', 'success', () => {
          this.checkIfTodayIsClosed();
          location.reload();
        });
      },
      error: (err) => {
        console.error('Error al realizar el cierre', err);
        this.showCloseDayModal = false;
        this.openFeedbackModal('Error', 'Hubo un error al realizar el cierre. Por favor verifica la consola.', 'error');
      }
    });
  }

  // --- Logic for Tab 2 (Historical Day) ---
  onDateChange() {
    this.fetchDailyHistory();
  }

  fetchDailyHistory() {
    this.historyLoading = true;
    this.stateService.getDailyReport(this.historyDate).subscribe({
      next: (data) => {
        this.historyReportData = data;
        
        // Find general metrics in monthlyRecords if loaded
        const record = this.monthlyRecords.find(r => r.fecha.split('T')[0] === this.historyDate);
        if (record) {
          this.historyTotalOrders = record.total_pedidos;
          this.historyDeliveredCount = record.total_entregados;
          this.historyFailedCount = record.total_fallidos;
          this.historyTotalSistema = Number(record.total_ventas_sistema);
          this.historyTotalCollected = Number(record.total_ventas_recaudado);
          this.historyDifference = Number(record.total_diferencias);
          this.historyEfficiencyRate = Number(record.porcentaje_efectividad);
          this.historyPendingCount = 0;
        } else {
          // If not in historical list, summarize from the breakdown returned
          this.historyTotalOrders = data.reduce((sum, item) => sum + item.total_pedidos, 0);
          this.historyDeliveredCount = data.reduce((sum, item) => sum + item.entregados, 0);
          this.historyFailedCount = data.reduce((sum, item) => sum + item.fallidos, 0);
          this.historyPendingCount = data.reduce((sum, item) => sum + item.pendientes + item.en_ruta, 0);
          
          this.historyTotalSistema = data.reduce((sum, item) => sum + Number(item.total_sistema_entregado), 0);
          
          // If it's a closed day but we didn't match the summary yet, check if there is closing data in the breakdown
          const hasClosedData = data.some(item => Number(item.total_recaudado) !== Number(item.total_sistema_entregado) || Number(item.diferencia) !== 0);
          
          if (hasClosedData) {
            this.historyTotalCollected = data.reduce((sum, item) => sum + Number(item.total_recaudado), 0);
            this.historyDifference = data.reduce((sum, item) => sum + Number(item.diferencia), 0);
          } else {
            this.historyTotalCollected = this.historyTotalSistema;
            this.historyDifference = 0;
          }

          this.historyEfficiencyRate = this.historyTotalOrders > 0
            ? Math.round((this.historyDeliveredCount / this.historyTotalOrders) * 100)
            : 0;
        }

        // Compute products and incidents for this date from the in-memory orders
        this.computeHistoricalOrdersSummary();
        this.historyLoading = false;
      },
      error: (err) => {
        console.error('Error fetching daily report', err);
        this.historyLoading = false;
      }
    });
  }

  computeHistoricalOrdersSummary() {
    const histOrders = this.orders.filter(o =>
      this.stateService.getOrderDate(o) === this.historyDate
    );
    this.historyFailedOrders = histOrders.filter(o => o.status === 'failed');
    this.historyDeliveredOrders = histOrders.filter(o => o.status === 'delivered');

    this.historyCashTotal = this.historyDeliveredOrders
      .filter(o => o.paymentMethod === 'efectivo' || !o.paymentMethod)
      .reduce((sum, o) => sum + o.total, 0);

    this.historyQrTotal = this.historyDeliveredOrders
      .filter(o => o.paymentMethod === 'qr')
      .reduce((sum, o) => sum + o.total, 0);

    if (this.historyDeliveredOrders.length === 0 && this.historyReportData && this.historyReportData.length > 0) {
      this.historyCashTotal = this.historyReportData.reduce((sum, item) => sum + Number(item.total_efectivo || 0), 0);
      this.historyQrTotal = this.historyReportData.reduce((sum, item) => sum + Number(item.total_qr || 0), 0);
    }

    const salesMap = new Map<string, { quantity: number; revenue: number }>();
    histOrders
      .filter(o => o.status === 'delivered')
      .forEach(order => {
        order.items.forEach(item => {
          const current = salesMap.get(item.productId) || { quantity: 0, revenue: 0 };
          salesMap.set(item.productId, {
            quantity: current.quantity + item.quantity,
            revenue: current.revenue + (item.quantity * item.price)
          });
        });
      });

    this.historyProductSummaries = this.products.map(prod => {
      const sales = salesMap.get(prod.id) || { quantity: 0, revenue: 0 };
      return {
        productId: prod.id,
        name: prod.name,
        quantitySold: sales.quantity,
        totalRevenue: sales.revenue,
        unit: prod.unit
      };
    }).filter(s => s.quantitySold > 0);
  }

  // --- Logic for Tab 3 (Monthly) ---
  fetchMonthlyReport() {
    this.monthlyLoading = true;
    this.monthlySummaries = [];
    forkJoin({
      history: this.stateService.getHistoryReport(),
      orders: this.stateService.fetchOrders()
    }).subscribe({
      next: ({ history, orders }) => {
        this.monthlyRecords = history;
        this.orders = orders;
        this.groupHistoryByMonth(history, orders);
        this.monthlyLoading = false;
      },
      error: (err) => {
        console.error('Error fetching history report', err);
        this.openFeedbackModal('No se pudo cargar el reporte', 'No fue posible consultar los pedidos actuales. Vuelve a abrir el reporte mensual para reintentar.', 'error');
        this.monthlyLoading = false;
      }
    });
  }

  groupHistoryByMonth(records: any[], currentOrders?: Order[]) {
    const currentTotals = new Map<string, { total: number; delivered: number; failed: number }>();
    currentOrders?.forEach(order => {
      const month = this.stateService.getOrderDate(order).slice(0, 7);
      const totals = currentTotals.get(month) ?? { total: 0, delivered: 0, failed: 0 };
      totals.total++;
      if (order.status === 'delivered') totals.delivered++;
      if (order.status === 'failed') totals.failed++;
      currentTotals.set(month, totals);
    });
    const monthsMap = new Map<string, any[]>();
    
    records.forEach(rec => {
      const datePart = rec.fecha.split('T')[0];
      const monthKey = datePart.substring(0, 7); // "YYYY-MM"
      const currentList = monthsMap.get(monthKey) || [];
      currentList.push(rec);
      monthsMap.set(monthKey, currentList);
    });

    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    const summaries: MonthlySummary[] = [];

    monthsMap.forEach((monthRecords, monthKey) => {
      const [year, month] = monthKey.split('-');
      const monthIdx = parseInt(month, 10) - 1;
      const monthName = `${monthNames[monthIdx]} ${year}`;

      const daysCount = monthRecords.length;
      // A fresh orders snapshot also supports servers without the new summary fields.
      const actual = currentTotals.get(monthKey) ?? { total: 0, delivered: 0, failed: 0 };
      const totalOrders = currentOrders !== undefined ? actual.total : Number(monthRecords[0].pedidos_actuales_mes);
      const totalDelivered = currentOrders !== undefined ? actual.delivered : Number(monthRecords[0].entregados_actuales_mes);
      const totalFailed = currentOrders !== undefined ? actual.failed : Number(monthRecords[0].fallidos_actuales_mes);
      const totalSistema = monthRecords.reduce((sum, r) => sum + Number(r.total_ventas_sistema), 0);
      const totalRecaudado = monthRecords.reduce((sum, r) => sum + Number(r.total_ventas_recaudado), 0);
      const totalDiferencia = monthRecords.reduce((sum, r) => sum + Number(r.total_diferencias), 0);
      
      const efficiencyRate = totalOrders > 0
        ? Math.round((totalDelivered / totalOrders) * 10000) / 100
        : 0;

      summaries.push({
        monthKey,
        monthName,
        daysCount,
        totalOrders,
        totalDelivered,
        totalFailed,
        totalSistema,
        totalRecaudado,
        totalDiferencia,
        efficiencyRate,
        isExpanded: false,
        dailyClosures: monthRecords.sort((a, b) => b.fecha.localeCompare(a.fecha))
      });
    });

    // Sort months descending
    this.monthlySummaries = summaries.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }

  toggleMonth(summary: MonthlySummary) {
    summary.isExpanded = !summary.isExpanded;
  }

  viewDayDetails(dateStr: string) {
    this.historyDate = dateStr.split('T')[0];
    this.activeTab = 'history';
    this.fetchDailyHistory();
  }

  toNumber(value: any): number {
    return Number(value || 0);
  }

  // --- General Helpers ---
  getLocalDateString(date: Date = new Date()): string {
    return this.excelService.formatDate(date);
  }

  formatCurrency(value: number): string {
    return `Bs. ${value.toFixed(2)}`;
  }

  exportCurrentMonth(month: MonthlySummary, event?: Event): void {
    event?.stopPropagation();
    const monthOrders = this.orders.filter(o =>
      this.stateService.getOrderDate(o).startsWith(month.monthKey)
    );
    this.excelService.exportMonth(month, monthOrders);
  }

  exportAllMonths(): void {
    if (this.monthlySummaries.length === 0) return;
    this.excelService.exportAllMonths(this.monthlySummaries, this.orders);
  }

  exportHistoricalDay(): void {
    const dayOrders = this.orders.filter(o =>
      this.stateService.getOrderDate(o) === this.historyDate
    );
    this.excelService.exportDailyReport(
      this.historyDate,
      dayOrders,
      this.historyReportData,
      this.historyProductSummaries
    );
  }
}
