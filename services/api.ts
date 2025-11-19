import { supabase } from './supabaseClient';
import { Product, Sale, Expense, Purchase, FinancialSummary, CartItem, AccountingPeriod, AccountingPeriodItem } from '../types';

// --- MOCK DATA STORE (Fallback) ---
let mockProducts: Product[] = [
  { id: '1', sku: 'A001', name: 'Laptop Gamer', buy_price: 800, sell_price: 1200, stock: 5, min_stock: 2, category: 'Electronics', type: 'product' },
  { id: '2', sku: 'S001', name: 'Servicio Mantenimiento', buy_price: 0, sell_price: 50, stock: 0, min_stock: 0, category: 'Services', type: 'service' },
];
let mockSales: Sale[] = [];
let mockExpenses: Expense[] = [];
let mockPurchases: Purchase[] = [];
let mockPeriods: AccountingPeriod[] = [];
let mockPeriodItems: AccountingPeriodItem[] = [];

const isSupabaseConfigured = () => !supabase.supabaseUrl.includes('xyzcompany');

// --- PRODUCTS ---

export const getProducts = async (): Promise<Product[]> => {
  if (!isSupabaseConfigured()) return [...mockProducts];
  const { data, error } = await supabase.from('products').select('*').order('name');
  if (error) throw error;
  return data || [];
};

export const upsertProduct = async (product: Partial<Product>): Promise<Product | null> => {
  if (!isSupabaseConfigured()) {
    const existingIndex = mockProducts.findIndex(p => p.id === product.id || p.sku === product.sku);
    if (existingIndex >= 0) {
      mockProducts[existingIndex] = { ...mockProducts[existingIndex], ...product };
      return mockProducts[existingIndex];
    } else {
      const newProduct = { 
        ...product, 
        id: Math.random().toString(36).substr(2, 9), 
        stock: product.type === 'service' ? 0 : (product.stock || 0) 
      } as Product;
      mockProducts.push(newProduct);
      return newProduct;
    }
  }

  const { data, error } = await supabase.from('products').upsert(product).select().single();
  if (error) throw error;
  return data;
};

// --- SALES (POS) ---

export const createSale = async (items: CartItem[], total: number, paymentMethod: string): Promise<boolean> => {
  if (!isSupabaseConfigured()) {
    const saleId = Math.random().toString(36).substr(2, 9);
    mockSales.push({
      id: saleId,
      total_amount: total,
      payment_method: paymentMethod as any,
      created_at: new Date().toISOString()
    });
    
    items.forEach(item => {
      if(item.type === 'product') {
        const p = mockProducts.find(prod => prod.id === item.id);
        if (p) p.stock -= item.quantity;
      }
    });
    return true;
  }

  // Transaction
  const { data: saleData, error: saleError } = await supabase
    .from('sales')
    .insert({ total_amount: total, payment_method: paymentMethod })
    .select()
    .single();

  if (saleError) throw saleError;

  const saleItems = items.map(item => ({
    sale_id: saleData.id,
    product_id: item.id,
    quantity: item.quantity,
    unit_price: item.sell_price,
    unit_cost: item.buy_price,
    subtotal: item.sell_price * item.quantity
  }));

  const { error: itemsError } = await supabase.from('sale_items').insert(saleItems);
  if (itemsError) throw itemsError;

  // Reduce Stock (RPC handles check for 'product' type internally)
  for (const item of items) {
    if(item.type === 'product') {
       const { error: stockError } = await supabase.rpc('decrement_stock', { 
          row_id: item.id, 
          quantity: item.quantity 
      });
      
      if (stockError) {
           // Fallback client-side update
           const { data: current } = await supabase.from('products').select('stock').eq('id', item.id).single();
           if(current) await supabase.from('products').update({ stock: current.stock - item.quantity }).eq('id', item.id);
      }
    }
  }

  return true;
};

export const getSales = async (): Promise<Sale[]> => {
  if (!isSupabaseConfigured()) return [...mockSales];
  const { data, error } = await supabase
    .from('sales')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const getPurchases = async (): Promise<Purchase[]> => {
  if (!isSupabaseConfigured()) return [...mockPurchases];
  const { data, error } = await supabase
    .from('purchases')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

// --- EXPENSES ---

export const getExpenses = async (): Promise<Expense[]> => {
  if (!isSupabaseConfigured()) return [...mockExpenses];
  const { data, error } = await supabase.from('expenses').select('*').order('date', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const createExpense = async (expense: Partial<Expense>): Promise<Expense | null> => {
  if (!isSupabaseConfigured()) {
    const newExp = { ...expense, id: Math.random().toString(), created_at: new Date().toISOString() } as Expense;
    mockExpenses.push(newExp);
    return newExp;
  }
  const { data, error } = await supabase.from('expenses').insert(expense).select().single();
  if (error) throw error;
  return data;
};

// --- PURCHASES ---

export const processPurchase = async (supplier: string, items: {sku: string, cost: number, qty: number, name?: string, sell_price?: number}[]) => {
  const total = items.reduce((acc, i) => acc + (i.cost * i.qty), 0);

  if (!isSupabaseConfigured()) {
    mockPurchases.push({ id: Math.random().toString(), supplier, total_amount: total, created_at: new Date().toISOString() });
    items.forEach(item => {
      let prod = mockProducts.find(p => p.sku === item.sku);
      if (prod) {
        prod.stock += item.qty;
        prod.buy_price = item.cost; 
      } else {
        mockProducts.push({
          id: Math.random().toString(),
          sku: item.sku,
          name: item.name || 'New Product',
          buy_price: item.cost,
          sell_price: item.sell_price || item.cost * 1.3,
          stock: item.qty,
          min_stock: 5,
          category: 'General',
          type: 'product'
        });
      }
    });
    return true;
  }

  const { data: purchaseData, error: purError } = await supabase.from('purchases').insert({ supplier, total_amount: total }).select().single();
  if (purError) throw purError;

  for (const item of items) {
    const { data: existingProd } = await supabase.from('products').select('*').eq('sku', item.sku).single();
    let productId = existingProd?.id;

    if (!existingProd) {
      const { data: newProd, error: newProdError } = await supabase.from('products').insert({
        sku: item.sku,
        name: item.name || 'Producto Nuevo',
        buy_price: item.cost,
        sell_price: item.sell_price || item.cost * 1.3,
        stock: 0, 
        min_stock: 5,
        type: 'product'
      }).select().single();
      if (newProdError) throw newProdError;
      productId = newProd.id;
    } else {
       await supabase.from('products').update({ buy_price: item.cost }).eq('id', productId);
    }

    await supabase.from('purchase_items').insert({
      purchase_id: purchaseData.id,
      product_id: productId,
      sku: item.sku,
      quantity: item.qty,
      unit_cost: item.cost
    });

    // Solo incrementar si es producto
    const { data: prodType } = await supabase.from('products').select('type, stock').eq('id', productId).single();
    if (prodType?.type === 'product') {
       await supabase.from('products').update({ stock: (prodType.stock || 0) + item.qty }).eq('id', productId);
    }
  }
  return true;
};

// --- ACCOUNTING PERIODS ---

export const getActivePeriod = async (): Promise<AccountingPeriod | null> => {
  if(!isSupabaseConfigured()) return mockPeriods.find(p => p.is_active) || null;
  const { data, error } = await supabase.from('accounting_periods').select('*').eq('is_active', true).single();
  if(error && error.code !== 'PGRST116') console.error(error);
  return data;
};

export const getInitialInventoryItems = async (periodId: string): Promise<AccountingPeriodItem[]> => {
    if (!isSupabaseConfigured()) return mockPeriodItems.filter(i => i.period_id === periodId);
    const { data, error } = await supabase.from('accounting_period_items').select('*').eq('period_id', periodId);
    if (error) throw error;
    return data || [];
};

export const startNewPeriod = async (name: string, items: AccountingPeriodItem[], totalValue: number) => {
  if(!isSupabaseConfigured()) {
     mockPeriods.forEach(p => p.is_active = false);
     const newPeriod = {id: Math.random().toString(), name, start_date: new Date().toISOString(), initial_inventory_value: totalValue, is_active: true};
     mockPeriods.push(newPeriod);
     mockPeriodItems = items.map(i => ({...i, period_id: newPeriod.id}));
     return true;
  }

  // 1. Close current
  await supabase.from('accounting_periods').update({ is_active: false, end_date: new Date().toISOString() }).eq('is_active', true);
  
  // 2. Open new
  const { data: newPeriod, error } = await supabase.from('accounting_periods').insert({
      name,
      start_date: new Date().toISOString(),
      initial_inventory_value: isNaN(Number(totalValue)) ? 0 : Number(totalValue),
      is_active: true
  }).select().single();
  
  if(error) throw new Error("Error creando periodo: " + error.message);

  // 3. Insert Snapshot Items
  if (items.length > 0 && newPeriod) {
      const itemsToInsert = items.map(i => ({
          period_id: newPeriod.id,
          product_id: i.product_id,
          sku: i.sku,
          name: i.name,
          quantity: isNaN(Number(i.quantity)) ? 0 : Number(i.quantity),
          unit_cost: isNaN(Number(i.unit_cost)) ? 0 : Number(i.unit_cost),
          total_value: isNaN(Number(i.total_value)) ? 0 : Number(i.total_value)
      }));
      
      const { error: itemsError } = await supabase.from('accounting_period_items').insert(itemsToInsert);
      if(itemsError) {
          console.error("Error saving inventory snapshot:", itemsError);
          // Throwing here to alert the UI
          throw new Error("Error guardando items del inventario: " + itemsError.message);
      }
  }

  return true;
};

// --- ANALYTICS ---

export const getFinancialSummary = async (): Promise<FinancialSummary> => {
  if (!isSupabaseConfigured()) {
    // Mock logic using simplified formula
    const period = mockPeriods.find(p => p.is_active);
    const initialInventory = period?.initial_inventory_value || 0;
    const revenue = mockSales.reduce((acc, item) => acc + item.total_amount, 0);
    const netPurchases = mockPurchases.reduce((acc, p) => acc + p.total_amount, 0);
    const finalInventory = mockProducts.filter(p => p.type === 'product').reduce((acc, prod) => acc + (prod.stock * prod.buy_price), 0);
    
    const cogs = (initialInventory + netPurchases) - finalInventory;
    const expenses = mockExpenses.reduce((acc, exp) => acc + exp.amount, 0);
    const grossProfit = revenue - cogs;
    
    return {
      revenue,
      initialInventory,
      netPurchases,
      finalInventory,
      cogs,
      grossProfit,
      expenses,
      netProfit: grossProfit - expenses
    };
  }

  // Use Server-Side RPC for correct Accounting P&L
  const { data: rpcData, error: rpcError } = await supabase.rpc('get_financial_metrics');
  
  if (!rpcError && rpcData) {
    return rpcData as FinancialSummary;
  }

  console.error("Error calculating financials:", rpcError);
  return {
    revenue: 0, initialInventory: 0, netPurchases: 0, finalInventory: 0, cogs: 0, grossProfit: 0, expenses: 0, netProfit: 0
  };
};

export const getSalesHistory = async () => {
  if (!isSupabaseConfigured()) return [];
  const { data } = await supabase.from('sales').select('created_at, total_amount').order('created_at', { ascending: true }).limit(100);
  
  const grouped: any = {};
  (data || []).forEach(sale => {
      const date = new Date(sale.created_at).toLocaleDateString('es-ES', { weekday: 'short' });
      grouped[date] = (grouped[date] || 0) + sale.total_amount;
  });

  return Object.keys(grouped).map(key => ({ date: key, total: grouped[key] }));
};