export interface Client {
  id: string;
  name: string;
  phone: string;
  address: string;
  locationUrl: string;
  clientType?: string;
  createdBy?: string;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  name: string;
  basePrice: number;
  stock: number;
  unit: string;
}

export interface Vendor {
  active?: boolean;
  id: string;
  name: string;
  phone: string;
  avatar: string; // Initials (e.g. "CM")
  usuario_id?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  quantity: number;
  price: number; // Applied price (may differ from basePrice)
}

export type OrderStatus = 'pending' | 'loaded' | 'route' | 'delivered' | 'failed';
export type PaymentMethod = 'efectivo' | 'qr';

export interface Order {
  id: string;
  code?: string;
  description?: string | null;
  clientId: string;
  clientName: string;
  clientPhone?: string;
  clientLocationUrl?: string;
  vendorId: string | null;
  routeOrder?: number | null;
  clientAddress?: string;
  vendorName: string | null;
  status: OrderStatus;
  scheduledDate?: string; // YYYY-MM-DD, operational day in Bolivia
  createdAt: string; // ISO string or timestamp
  deliveredAt: string | null;
  paymentMethod?: PaymentMethod | null;
  items: OrderItem[];
  total: number;
  failedReason?: string; // Reason why delivery failed
}

export interface KPIs {
  pending: number;
  inRoute: number;
  delivered: number;
  totalRevenue: number;
}

export interface ProductionClose {
  id: string;
  nombre: string;
  unidad: string;
  stock: number;
  stockInicial: number;
  stockFinal: number;
  ajuste: number;
  conteoFisico: number | null;
  diferencia: number | null;
  vendido: number;
  ingresosPrevios: number;
  producido: number;
  perdidas: number;
  motivo: string;
  version: number;
}
