export interface Product {
  id: string;
  sku: string;
  name: string;
  description?: string;
  buy_price: number;
  sell_price: number;
  stock: number;
  min_stock: number;
  category?: string;
  image_url?: string;
  type: 'product' | 'service'; // Nuevo campo para diferenciar
}

export interface CartItem extends Product {
  quantity: number;
}

export interface Sale {
  id: string;
  total_amount: number;
  payment_method: 'cash' | 'card' | 'transfer';
  created_at: string;
  items?: SaleItem[];
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  subtotal: number;
  product?: Product;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  category: string;
  date: string;
}

export interface Purchase {
  id: string;
  supplier: string;
  total_amount: number;
  created_at: string;
  items?: PurchaseItem[];
}

export interface PurchaseItem {
  id: string;
  purchase_id: string;
  product_id: string;
  sku: string;
  quantity: number;
  unit_cost: number;
}

export interface AccountingPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date?: string;
  initial_inventory_value: number;
  is_active: boolean;
  items?: AccountingPeriodItem[];
}

export interface AccountingPeriodItem {
  id?: string;
  period_id?: string;
  product_id: string;
  sku: string;
  name: string;
  quantity: number;
  unit_cost: number;
  total_value: number;
}

export interface FinancialSummary {
  revenue: number;
  initialInventory: number;
  netPurchases: number;
  finalInventory: number;
  cogs: number; // Cost of Goods Sold calculado
  grossProfit: number;
  expenses: number;
  netProfit: number;
}