# Configuración de Base de Datos Supabase (Script Corrección v4)

Este script corrige las políticas de permisos para asegurar que se pueda guardar el inventario inicial.

Ejecuta todo el siguiente bloque en el **SQL Editor** de Supabase:

```sql
BEGIN;

-- 1. Extensiones
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Creación de Tablas (IF NOT EXISTS para evitar errores si ya existen)

CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sku TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    buy_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
    sell_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT 0,
    min_stock INTEGER DEFAULT 5,
    category TEXT,
    image_url TEXT,
    type TEXT DEFAULT 'product', -- 'product' o 'service'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS accounting_periods (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    start_date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    end_date TIMESTAMP WITH TIME ZONE,
    initial_inventory_value NUMERIC(10, 2) DEFAULT 0, -- Valor monetario total al inicio
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Nueva tabla para guardar el snapshot de productos al iniciar el periodo
CREATE TABLE IF NOT EXISTS accounting_period_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    period_id UUID REFERENCES accounting_periods(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    sku TEXT,
    name TEXT,
    quantity INTEGER NOT NULL,
    unit_cost NUMERIC(10, 2) NOT NULL,
    total_value NUMERIC(10, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    total_amount NUMERIC(10, 2) NOT NULL,
    payment_method TEXT DEFAULT 'cash',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sale_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sale_id UUID REFERENCES sales(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL,
    unit_cost NUMERIC(10, 2) NOT NULL,
    subtotal NUMERIC(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    description TEXT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL,
    category TEXT NOT NULL,
    date TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchases (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    supplier TEXT,
    total_amount NUMERIC(10, 2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchase_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    purchase_id UUID REFERENCES purchases(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    sku TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_cost NUMERIC(10, 2) NOT NULL
);

-- 3. Actualización de Columnas (Idempotencia)
DO $$
BEGIN
    -- Intentar agregar columnas si no existen
    BEGIN
        ALTER TABLE products ADD COLUMN type TEXT DEFAULT 'product';
    EXCEPTION WHEN duplicate_column THEN 
        NULL; 
    END;
    
    BEGIN
        ALTER TABLE products ADD COLUMN buy_price NUMERIC(10, 2) DEFAULT 0;
    EXCEPTION WHEN duplicate_column THEN 
        NULL; 
    END;
END $$;

-- 4. Funciones

-- Función para reducir stock
CREATE OR REPLACE FUNCTION decrement_stock(row_id UUID, quantity INTEGER)
RETURNS VOID AS $$
BEGIN
  UPDATE products
  SET stock = stock - quantity
  WHERE id = row_id AND type = 'product';
END;
$$ LANGUAGE plpgsql;

-- Función Compleja de P&G (Estado de Resultados)
CREATE OR REPLACE FUNCTION get_financial_metrics()
RETURNS JSON AS $$
DECLARE
  current_period_id UUID;
  period_start TIMESTAMP;
  
  initial_inv NUMERIC DEFAULT 0;
  net_purchases NUMERIC DEFAULT 0;
  final_inv NUMERIC DEFAULT 0;
  
  total_revenue NUMERIC DEFAULT 0;
  cogs NUMERIC DEFAULT 0;
  gross_profit NUMERIC DEFAULT 0;
  
  total_expenses NUMERIC DEFAULT 0;
  net_profit NUMERIC DEFAULT 0;
BEGIN
  -- 1. Obtener el periodo activo
  SELECT id, start_date, initial_inventory_value 
  INTO current_period_id, period_start, initial_inv
  FROM accounting_periods 
  WHERE is_active = true 
  LIMIT 1;

  -- Si no hay periodo, usar valores por defecto
  IF current_period_id IS NULL THEN
     initial_inv := 0;
     period_start := '2000-01-01'; 
  END IF;

  -- 2. Calcular Compras Netas (Desde el inicio del periodo activo)
  SELECT COALESCE(SUM(total_amount), 0)
  INTO net_purchases
  FROM purchases
  WHERE created_at >= period_start;

  -- 3. Calcular Inventario Final Actual (Solo productos físicos)
  SELECT COALESCE(SUM(stock * buy_price), 0)
  INTO final_inv
  FROM products
  WHERE type = 'product';

  -- 4. Calcular Costo de Ventas (COGS)
  cogs := (COALESCE(initial_inv, 0) + net_purchases) - final_inv;
  
  -- 5. Calcular Ingresos (Ventas)
  SELECT COALESCE(SUM(total_amount), 0)
  INTO total_revenue
  FROM sales
  WHERE created_at >= period_start;

  -- 6. Gastos Operativos
  SELECT COALESCE(SUM(amount), 0)
  INTO total_expenses
  FROM expenses
  WHERE date >= period_start;

  -- 7. Cálculos Finales
  gross_profit := total_revenue - cogs;
  net_profit := gross_profit - total_expenses;

  RETURN json_build_object(
    'revenue', total_revenue,
    'initialInventory', COALESCE(initial_inv, 0),
    'netPurchases', net_purchases,
    'finalInventory', final_inv,
    'cogs', cogs,
    'grossProfit', gross_profit,
    'expenses', total_expenses,
    'netProfit', net_profit
  );
END;
$$ LANGUAGE plpgsql;

-- 5. Políticas de Seguridad (CRÍTICO: WITH CHECK agregado para permitir INSERT)
ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_period_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- Eliminar políticas antiguas para asegurar limpieza
DROP POLICY IF EXISTS "Public Access Accounting" ON accounting_periods;
DROP POLICY IF EXISTS "Public Access Accounting Items" ON accounting_period_items;
DROP POLICY IF EXISTS "Public Access Products" ON products;

-- Crear políticas permisivas (Modificar según necesidad de auth real)
CREATE POLICY "Public Access Accounting" ON accounting_periods FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public Access Accounting Items" ON accounting_period_items FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Public Access Products" ON products FOR ALL USING (true) WITH CHECK (true);

COMMIT;
```