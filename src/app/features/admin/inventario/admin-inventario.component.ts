import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DialogFocusDirective } from '../../../core/directives/dialog-focus.directive';
import { Observable, finalize, of, switchMap, tap } from 'rxjs';
import { Component, DestroyRef, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { StateService } from '../../../core/services/state.service';
import { Product } from '../../../core/models/types';
import { FeedbackModalComponent } from '../../../core/components/feedback-modal/feedback-modal.component';
import { DecimalInputDirective } from '../../../core/directives/decimal-input.directive';

@Component({
  selector: 'app-admin-inventario',
  imports: [RouterLink, DialogFocusDirective, CommonModule, FormsModule, FeedbackModalComponent, DecimalInputDirective],
  templateUrl: './admin-inventario.component.html',
  styleUrl: './admin-inventario.component.scss',
  standalone: true
})
export class AdminInventarioComponent implements OnInit {
  private destroyRef = inject(DestroyRef);
  private stateService = inject(StateService);
  saving = false;
  private save(request: Observable<unknown>, onSuccess: () => void) {
    if (this.saving) return;
    this.saving = true;
    request.pipe(finalize(() => this.saving = false)).subscribe({
      next: () => { this.saving = false; onSuccess(); },
      error: () => this.openFeedbackModal('No se pudo guardar',
        'El servidor no confirmó la operación. Conservamos tus datos; revisa la conexión y los registros antes de reintentar.', 'error')
    });
  }

  products: Product[] = [];
  selectedProduct: Product | null = null;

  // Modals state
  showAddModal = false;
  showEditModal = false;

  // Add Product Form
  newProdName = '';
  newProdPrice = 0;
  newProdStock = 0;
  newProdUnit = 'bidon';

  // Edit Product Form
  editProdPrice = 0;
  editProdAddStock = 0;

  showFeedbackModal = false;
  feedbackTitle = '';
  feedbackMessage = '';
  feedbackTone: 'info' | 'success' | 'warning' | 'error' = 'info';
  private feedbackAfterClose: (() => void) | null = null;

  ngOnInit() {
    this.stateService.products$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => this.products = p);
  }

  formatCurrency(value: number): string {
    return `Bs. ${value.toFixed(2)}`;
  }

  openAddModal() {
    this.newProdName = '';
    this.newProdPrice = 0;
    this.newProdStock = 0;
    this.newProdUnit = 'bidon';
    this.showAddModal = true;
  }

  closeAddModal() {
    this.showAddModal = false;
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
  saveProduct(form?: NgForm) {
    if (form && form.invalid) {
      this.openFeedbackModal('Campos inválidos', 'Por favor corrige los errores en el formulario antes de guardar.', 'warning');
      return;
    }

    const priceNum = Number(this.newProdPrice);
    if (!this.newProdName.trim() || isNaN(priceNum) || priceNum <= 0 || this.newProdStock < 0) {
      this.openFeedbackModal('Campos inválidos', 'Por favor completa los campos con valores válidos (precio > 0, stock >= 0).', 'warning');
      return;
    }

    this.save(this.stateService.addProduct(
      this.newProdName.trim(),
      priceNum,
      this.newProdStock,
      this.newProdUnit
    ), () => {

    this.closeAddModal();
    this.openFeedbackModal('Producto registrado', 'Producto registrado con éxito.', 'success');
    });
  }

  openEditModal(product: Product) {
    this.selectedProduct = product;
    this.editProdPrice = product.basePrice;
    this.editProdAddStock = 0; // Quantity to ADD
    this.showEditModal = true;
  }

  closeEditModal() {
    this.showEditModal = false;
    this.selectedProduct = null;
  }

  saveEditProduct() {
    if (!this.selectedProduct) return;

    const priceNum = Number(this.editProdPrice);
    if (isNaN(priceNum) || priceNum <= 0) {
      this.openFeedbackModal('Precio inválido', 'Por favor introduce un precio base válido.', 'warning');
      return;
    }

    if (!Number.isInteger(this.editProdAddStock)) {
      this.openFeedbackModal('Cantidad inválida', 'Introduce una cantidad entera.', 'warning');
      return;
    }
    const product = this.selectedProduct;
    const amount = this.editProdAddStock;
    const priceRequest = priceNum !== product.basePrice
      ? this.stateService.updateProductBasePrice(product.id, priceNum).pipe(tap(() => product.basePrice = priceNum))
      : of(null);
    this.save(priceRequest.pipe(switchMap(() => amount !== 0
      ? this.stateService.updateProductStock(product.id, amount).pipe(tap(() => this.editProdAddStock = 0))
      : of(null))), () => {
      this.closeEditModal();
      this.openFeedbackModal('Inventario actualizado', 'Los cambios se guardaron correctamente.', 'success');
    });
  }
}
