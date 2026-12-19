import { Component, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { StateService } from '../../../core/services/state.service';
import { ProductionClose } from '../../../core/models/types';

@Component({
  selector: 'app-almacen-inventario',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './almacen-inventario.component.html',
  styleUrl: './almacen-inventario.component.scss',
})
export class AlmacenInventarioComponent implements OnInit {
  private state = inject(StateService);
  private platform = inject(PLATFORM_ID);
  private route = inject(ActivatedRoute);
  today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
  day = this.today;
  rows: ProductionClose[] = [];
  draft?: ProductionClose;
  busy = false;
  message = '';

  ngOnInit() {
    const date = this.route.snapshot.queryParamMap.get('fecha');
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= this.today) this.day = date;
    if (isPlatformBrowser(this.platform)) this.load();
  }

  load(message = '') {
    this.rows = [];
    this.draft = undefined;
    this.message = message;
    if (!this.day) return;
    this.busy = true;
    this.state.productionClose(this.day).subscribe({
      next: rows => { this.rows = rows; this.busy = false; },
      error: () => { this.message = 'No se pudo consultar el cierre. Vuelve a actualizar.'; this.busy = false; },
    });
  }

  edit(row: ProductionClose) {
    this.draft = { ...row };
    this.message = '';
  }

  save(row: ProductionClose) {
    if (this.busy) return;
    if (row.conteoFisico != null && (!Number.isInteger(row.conteoFisico) || row.conteoFisico < 0)) {
      this.message = 'El conteo físico debe ser un número entero de cero en adelante.';
      return;
    }
    if (![row.producido, row.perdidas].every(n => Number.isInteger(n) && n >= 0) ||
        (row.perdidas > 0 && !row.motivo.trim())) {
      this.message = 'Revisa las cantidades e indica el motivo si hubo pérdidas.';
      return;
    }
    this.busy = true;
    this.state.saveProductionClose(this.day, row).subscribe({
      next: () => this.load('Cierre guardado para ' + row.nombre + '.'),
      error: err => {
        this.busy = false;
        this.message = err.status === 409 ? 'El inventario cambió. Cancela la edición y actualiza para revisar los datos.' :
          'No se confirmó el cierre. Conservamos las cantidades para que puedas reintentar.';
      },
    });
  }
}
