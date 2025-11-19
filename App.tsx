import React, { useState, useEffect, useContext } from 'react';
import { 
  LayoutDashboard, ShoppingCart, Package, TrendingUp, Settings, 
  Plus, Trash2, Search, Truck, Calculator, Calendar, DollarSign, AlertTriangle, CheckSquare, Square, ClipboardList,
  Globe, Loader2
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer 
} from 'recharts';
import { Product, CartItem, Expense, FinancialSummary, AccountingPeriod, AccountingPeriodItem, Sale, Purchase } from './types';
import { 
  getProducts, createSale, createExpense, getExpenses, processPurchase, 
  getFinancialSummary, getSalesHistory, upsertProduct, getActivePeriod, startNewPeriod, getInitialInventoryItems,
  getSales, getPurchases
} from './services/api';
import { generateSalePdf } from './services/pdf';

// --- CURRENCY CONTEXT & UTILS ---

const CURRENCIES = [
  { code: 'USD', name: 'Dólar Estadounidense ($)', locale: 'en-US' },
  { code: 'MXN', name: 'Peso Mexicano ($)', locale: 'es-MX' },
  { code: 'COP', name: 'Peso Colombiano ($)', locale: 'es-CO' },
  { code: 'ARS', name: 'Peso Argentino ($)', locale: 'es-AR' },
  { code: 'PEN', name: 'Sol Peruano (S/)', locale: 'es-PE' },
  { code: 'CLP', name: 'Peso Chileno ($)', locale: 'es-CL' },
  { code: 'UYU', name: 'Peso Uruguayo ($)', locale: 'es-UY' },
  { code: 'BOB', name: 'Boliviano (Bs)', locale: 'es-BO' },
  { code: 'GTQ', name: 'Quetzal (Q)', locale: 'es-GT' },
  { code: 'VES', name: 'Bolívar (Bs.)', locale: 'es-VE' },
  { code: 'EUR', name: 'Euro (€)', locale: 'es-ES' },
];

interface CurrencyContextType {
  currency: string;
  setCurrency: (code: string) => void;
  format: (amount: number) => string;
  availableCurrencies: typeof CURRENCIES;
}

const CurrencyContext = React.createContext<CurrencyContextType>({
  currency: 'USD',
  setCurrency: () => {},
  format: (n) => `${n}`,
  availableCurrencies: CURRENCIES
});

const useCurrency = () => useContext(CurrencyContext);

// --- NOTIFICATION CONTEXT ---

type NotificationType = 'success' | 'error' | 'info';

interface Notification {
  id: number;
  type: NotificationType;
  message: string;
}

interface NotificationContextType {
  notify: (type: NotificationType, message: string) => void;
}

const NotificationContext = React.createContext<NotificationContextType>({
  notify: () => {}
});

const useNotifications = () => useContext(NotificationContext);

const NotificationsContainer = ({ notifications, remove }: { notifications: Notification[]; remove: (id: number) => void }) => {
  if (!notifications.length) return null;
  return (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      {notifications.map((n) => (
        <div
          key={n.id}
          className={`min-w-[260px] max-w-sm rounded-xl shadow-lg border px-4 py-3 text-sm flex items-start gap-3 bg-white ${
            n.type === 'success'
              ? 'border-emerald-200 text-emerald-700'
              : n.type === 'error'
              ? 'border-red-200 text-red-700'
              : 'border-slate-200 text-slate-700'
          }`}
        >
          <div className="mt-0.5">
            {n.type === 'success' && <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />}
            {n.type === 'error' && <span className="inline-block w-2 h-2 rounded-full bg-red-500" />}
            {n.type === 'info' && <span className="inline-block w-2 h-2 rounded-full bg-indigo-500" />}
          </div>
          <div className="flex-1">{n.message}</div>
          <button
            onClick={() => remove(n.id)}
            className="text-xs text-slate-400 hover:text-slate-600"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
};

// --- COMPONENTS ---

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-white rounded-xl shadow-sm border border-slate-100 p-6 ${className}`}>
    {children}
  </div>
);

const Button = ({ children, variant = 'primary', onClick, className = "", disabled = false }: any) => {
  const base = "px-4 py-2 rounded-lg font-medium transition-all flex items-center gap-2 justify-center";
  const variants: any = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300",
    secondary: "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50",
    danger: "bg-red-50 text-red-600 hover:bg-red-100",
    success: "bg-emerald-600 text-white hover:bg-emerald-700"
  };
  return (
    <button onClick={onClick} className={`${base} ${variants[variant]} ${className}`} disabled={disabled}>
      {children}
    </button>
  );
};

const Input = (props: any) => (
  <input {...props} className={`w-full px-4 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none ${props.className || ''}`} />
);

const Select = (props: any) => (
    <div className="relative">
        <select {...props} className={`w-full px-4 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none appearance-none bg-white ${props.className}`}>
            {props.children}
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-700">
            <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z"/></svg>
        </div>
    </div>
);

// --- VIEWS ---

// 1. DASHBOARD VIEW (Contable P&G)
const DashboardView = () => {
  const { format } = useCurrency();
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [chartData, setChartData] = useState<any[]>([]);
  const [activePeriod, setActivePeriod] = useState<AccountingPeriod | null>(null);
  const [lowStock, setLowStock] = useState<Product[]>([]);

  useEffect(() => {
    const loadData = async () => {
      const fin = await getFinancialSummary();
      const hist = await getSalesHistory();
      const prods = await getProducts();
      const period = await getActivePeriod();
      
      setSummary(fin);
      setChartData(hist);
      setActivePeriod(period);
      setLowStock(prods.filter(p => p.type === 'product' && p.stock <= p.min_stock));
    };
    loadData();
  }, []);

  if (!summary) return <div className="p-8 text-center flex items-center justify-center gap-2 text-slate-500"><Loader2 className="animate-spin"/> Calculando Estado de Resultados...</div>;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">Estado de Ganancias y Pérdidas</h2>
          <p className="text-sm text-slate-500">Periodo: {activePeriod?.name || 'Sin periodo definido'}</p>
        </div>
      </div>

      {/* KPI Cards - Accounting Style */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-gradient-to-br from-indigo-500 to-indigo-600 text-white border-none">
          <p className="text-indigo-100 font-medium mb-1">Ingresos Totales (Ventas + Servicios)</p>
          <h3 className="text-3xl font-bold">{format(summary.revenue)}</h3>
        </Card>
        
        <Card className="bg-white border-l-4 border-l-emerald-500">
          <p className="text-slate-500 font-medium mb-1">Utilidad Bruta</p>
          <h3 className="text-3xl font-bold text-slate-800">{format(summary.grossProfit)}</h3>
          <p className="text-xs text-emerald-600">Ingresos - Costo de Ventas</p>
        </Card>

        <Card className="bg-white border-l-4 border-l-blue-600">
          <p className="text-slate-500 font-medium mb-1">Utilidad Neta (Operacional)</p>
          <h3 className={`text-3xl font-bold ${summary.netProfit >= 0 ? 'text-blue-700' : 'text-red-600'}`}>
            {format(summary.netProfit)}
          </h3>
          <p className="text-xs text-slate-400">Utilidad Bruta - Gastos</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Detailed P&L Calculation */}
        <Card className="lg:col-span-1">
            <h3 className="font-bold text-slate-700 mb-4 flex items-center gap-2">
                <Calculator className="w-4 h-4" /> Desglose de Costos (COGS)
            </h3>
            <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                    <span className="text-slate-600">Inventario Inicial (+)</span>
                    <span className="font-mono font-medium">{format(summary.initialInventory)}</span>
                </div>
                <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                    <span className="text-slate-600">Compras Netas (+)</span>
                    <span className="font-mono font-medium">{format(summary.netPurchases)}</span>
                </div>
                <div className="flex justify-between items-center p-2 bg-slate-50 rounded">
                    <span className="text-slate-600">Inventario Final (-)</span>
                    <span className="font-mono font-medium text-red-500">-{format(summary.finalInventory)}</span>
                </div>
                <div className="border-t border-slate-200 my-2"></div>
                <div className="flex justify-between items-center p-2 bg-red-50 border border-red-100 rounded">
                    <span className="font-bold text-red-700">Costo de Ventas (=)</span>
                    <span className="font-mono font-bold text-red-700">{format(summary.cogs)}</span>
                </div>
                <p className="text-xs text-slate-400 mt-2 italic text-center">
                    Fórmula: Inicial + Compras - Final = Costo
                </p>
            </div>
        </Card>

        {/* Expenses Breakdown */}
         <Card className="lg:col-span-1">
            <h3 className="font-bold text-slate-700 mb-4 flex items-center gap-2">
                <TrendingUp className="w-4 h-4" /> Resumen Operativo
            </h3>
             <div className="space-y-4">
                <div>
                    <div className="flex justify-between text-sm mb-1">
                        <span>Utilidad Bruta</span>
                        <span className="font-bold">{format(summary.grossProfit)}</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2">
                        <div className="bg-emerald-500 h-2 rounded-full" style={{ width: '100%' }}></div>
                    </div>
                </div>
                <div>
                    <div className="flex justify-between text-sm mb-1 text-red-600">
                        <span>Gastos Operacionales (-)</span>
                        <span className="font-bold">{format(summary.expenses)}</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2">
                         <div className="bg-red-500 h-2 rounded-full" style={{ width: `${Math.min((summary.expenses / (summary.grossProfit || 1)) * 100, 100)}%` }}></div>
                    </div>
                </div>
                 <div className="p-4 bg-indigo-50 rounded-lg text-center mt-4">
                    <span className="block text-xs text-indigo-500 uppercase font-bold tracking-wider">Margen Neto</span>
                    <span className="text-2xl font-bold text-indigo-700">
                        {summary.revenue > 0 ? ((summary.netProfit / summary.revenue) * 100).toFixed(1) : 0}%
                    </span>
                </div>
             </div>
         </Card>

         {/* Sales Chart */}
         <Card className="lg:col-span-1">
            <h3 className="font-bold text-slate-700 mb-4">Tendencia Ventas (Días)</h3>
             <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" fontSize={12} />
                    <YAxis fontSize={12} tickFormatter={(val) => format(val).split(/\s/)[0]} width={60} />
                    <Tooltip formatter={(value: number) => [format(value), "Ventas"]} />
                    <Bar dataKey="total" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
                </ResponsiveContainer>
             </div>
         </Card>
      </div>
    </div>
  );
};

// 2. POS VIEW
const POSView = () => {
  const { format } = useCurrency();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const { notify } = useNotifications();

  useEffect(() => { getProducts().then(setProducts); }, []);

  const addToCart = (product: Product) => {
    if (product.type === 'product' && product.stock <= 0) {
      notify('error', 'Producto sin stock físico');
      return;
    }
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id);
      if (existing) {
        if (product.type === 'product' && existing.quantity >= product.stock) return prev;
        return prev.map(i => i.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateQty = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const newQty = Math.max(1, item.quantity + delta);
        if (item.type === 'product' && newQty > item.stock) return item;
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  const removeFromCart = (id: string) => setCart(prev => prev.filter(i => i.id !== id));
  const handleCheckout = async () => {
    setLoading(true);
    try {
      const total = cart.reduce((sum, item) => sum + (item.sell_price * item.quantity), 0);
      await createSale(cart, total, 'cash');
      generateSalePdf(cart, total);
      setCart([]);
      setProducts(await getProducts());
      notify('success', 'Venta registrada y PDF generado.');
    } catch (e) { console.error(e); notify('error', 'Error al registrar la venta'); } 
    finally { setLoading(false); }
  };

  const filtered = products.filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.sku.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-[calc(100vh-7rem)]">
      <div className="flex-1 flex flex-col gap-4">
        <div className="relative">
          <Search className="absolute left-3 top-3 text-slate-400 w-5 h-5" />
          <Input placeholder="Buscar productos o servicios..." className="pl-10" value={searchTerm} onChange={(e:any) => setSearchTerm(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 overflow-y-auto pr-2">
          {filtered.map(p => (
            <div key={p.id} onClick={() => addToCart(p)} 
              className={`bg-white p-4 rounded-xl border cursor-pointer hover:shadow-md transition-all flex flex-col justify-between ${p.type === 'product' && p.stock === 0 ? 'opacity-50' : ''}`}>
              <div>
                <div className="flex justify-between items-start">
                    <h4 className="font-bold text-slate-800 leading-tight mb-1">{p.name}</h4>
                    {p.type === 'service' && <span className="text-[10px] bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded uppercase">Serv</span>}
                </div>
                <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded">{p.sku}</span>
              </div>
              <div className="mt-4 flex justify-between items-end">
                <span className="text-indigo-600 font-bold">{format(p.sell_price)}</span>
                {p.type === 'product' && (
                    <span className={`text-xs ${p.stock < 5 ? 'text-red-500 font-bold' : 'text-slate-400'}`}>Stock: {p.stock}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="w-full lg:w-96 bg-white rounded-xl shadow-lg border border-slate-200 flex flex-col h-full">
        <div className="p-4 border-b bg-slate-50 rounded-t-xl font-bold flex gap-2 items-center"><ShoppingCart className="w-5 h-5"/> Ticket</div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {cart.map(item => (
                <div key={item.id} className="flex justify-between items-center bg-slate-50 p-2 rounded">
                    <div className="flex-1"><div className="font-medium text-sm">{item.name}</div><div className="text-xs text-slate-500">{format(item.sell_price)} x {item.quantity}</div></div>
                    <div className="flex items-center gap-2">
                        <button onClick={() => updateQty(item.id, -1)} className="px-2 bg-white border rounded">-</button>
                        <span className="text-sm w-4 text-center">{item.quantity}</span>
                        <button onClick={() => updateQty(item.id, 1)} className="px-2 bg-white border rounded">+</button>
                        <button onClick={() => removeFromCart(item.id)} className="text-red-500"><Trash2 className="w-4 h-4"/></button>
                    </div>
                </div>
            ))}
        </div>
        <div className="p-4 border-t bg-slate-50">
            <div className="flex justify-between text-xl font-bold mb-4"><span>Total</span><span>{format(cart.reduce((s, i) => s + (i.sell_price * i.quantity), 0))}</span></div>
            <Button className="w-full py-3" onClick={handleCheckout} disabled={loading || cart.length === 0}>{loading ? '...' : 'Cobrar'}</Button>
        </div>
      </div>
    </div>
  );
};

// 3. INVENTORY VIEW (Productos/Stock)
const InventoryView = () => {
  const { format } = useCurrency();
  const [products, setProducts] = useState<Product[]>([]);
  const [isEditing, setIsEditing] = useState(false);
  const [currentProduct, setCurrentProduct] = useState<Partial<Product>>({ type: 'product' });
  const { notify } = useNotifications();

  const fetchProducts = () => getProducts().then(setProducts);
  useEffect(() => { fetchProducts(); }, []);

  const handleSave = async () => {
    if (!currentProduct.name || !currentProduct.sku) {
      notify('error', 'Completa al menos Nombre y SKU antes de guardar.');
      return;
    }
    await upsertProduct(currentProduct);
    setIsEditing(false); fetchProducts();
    notify('success', 'Producto guardado correctamente.');
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
            <h2 className="text-2xl font-bold text-slate-800">Productos y Stock</h2>
            <p className="text-sm text-slate-500">Gestión del inventario físico actual disponible para venta.</p>
        </div>
        <Button onClick={() => { setCurrentProduct({ type: 'product', stock: 0 }); setIsEditing(true); }}><Plus className="w-4 h-4" /> Nuevo Item</Button>
      </div>

      {isEditing && (
        <Card className="bg-slate-50 border-indigo-100">
          <h3 className="font-bold mb-4">{currentProduct.id ? 'Editar' : 'Crear'} Item</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
             <div className="col-span-2 md:col-span-4">
                <label className="block text-xs text-slate-500 mb-1">Tipo de Item</label>
                <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="type" checked={currentProduct.type === 'product'} onChange={() => setCurrentProduct({...currentProduct, type: 'product'})} /> Producto Físico
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                        <input type="radio" name="type" checked={currentProduct.type === 'service'} onChange={() => setCurrentProduct({...currentProduct, type: 'service', stock: 0, buy_price: 0})} /> Servicio (Mano de Obra)
                    </label>
                </div>
            </div>
            <div className="col-span-2">
              <label className="block text-xs text-slate-500 mb-1">Nombre</label>
              <Input value={currentProduct.name || ''} onChange={(e:any) => setCurrentProduct({...currentProduct, name: e.target.value})} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">SKU</label>
              <Input value={currentProduct.sku || ''} onChange={(e:any) => setCurrentProduct({...currentProduct, sku: e.target.value})} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Categoría</label>
              <Input value={currentProduct.category || ''} onChange={(e:any) => setCurrentProduct({...currentProduct, category: e.target.value})} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Costo Compra (Unitario)</label>
              <Input type="number" value={currentProduct.buy_price || 0} onChange={(e:any) => setCurrentProduct({...currentProduct, buy_price: parseFloat(e.target.value)})} disabled={currentProduct.type === 'service'} />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Precio Venta</label>
              <Input type="number" value={currentProduct.sell_price || 0} onChange={(e:any) => setCurrentProduct({...currentProduct, sell_price: parseFloat(e.target.value)})} />
            </div>
            {currentProduct.type === 'product' && (
                <>
                <div>
                <label className="block text-xs text-slate-500 mb-1">Stock Inicial</label>
                <Input type="number" value={currentProduct.stock || 0} onChange={(e:any) => setCurrentProduct({...currentProduct, stock: parseInt(e.target.value)})} disabled={!!currentProduct.id} />
                </div>
                <div>
                <label className="block text-xs text-slate-500 mb-1">Stock Mínimo</label>
                <Input type="number" value={currentProduct.min_stock || 5} onChange={(e:any) => setCurrentProduct({...currentProduct, min_stock: parseInt(e.target.value)})} />
                </div>
                </>
            )}
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="secondary" onClick={() => setIsEditing(false)}>Cancelar</Button>
            <Button onClick={handleSave}>Guardar</Button>
          </div>
        </Card>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b">
              <tr>
                <th className="p-4">SKU</th>
                <th className="p-4">Nombre</th>
                <th className="p-4">Tipo</th>
                <th className="p-4">Costo</th>
                <th className="p-4">Venta</th>
                <th className="p-4">Stock Actual</th>
                <th className="p-4">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {products.map(p => (
                <tr key={p.id} className="border-b hover:bg-slate-50">
                  <td className="p-4 text-slate-500">{p.sku}</td>
                  <td className="p-4 font-medium">{p.name}</td>
                  <td className="p-4"><span className={`text-[10px] uppercase px-2 py-1 rounded ${p.type === 'service' ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-600'}`}>{p.type}</span></td>
                  <td className="p-4">{format(p.buy_price)}</td>
                  <td className="p-4 font-bold text-indigo-600">{format(p.sell_price)}</td>
                  <td className="p-4">{p.type === 'product' ? p.stock : '-'}</td>
                  <td className="p-4"><button className="text-indigo-600 hover:underline" onClick={() => { setCurrentProduct(p); setIsEditing(true); }}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

// 4. INITIAL INVENTORY VIEW (New View)
const InitialInventoryView = () => {
    const { format } = useCurrency();
    const [activePeriod, setActivePeriod] = useState<AccountingPeriod | null>(null);
    const [periodItems, setPeriodItems] = useState<AccountingPeriodItem[]>([]);
    const [loading, setLoading] = useState(false);
    const { notify } = useNotifications();
    
    // Setup State
    const [newPeriodName, setNewPeriodName] = useState(() => {
        const now = new Date();
        const month = now.toLocaleString('es-ES', { month: 'long' });
        const year = now.getFullYear();
        return `Periodo ${month.charAt(0).toUpperCase() + month.slice(1)} ${year}`;
    });
    const [products, setProducts] = useState<Product[]>([]);
    const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
    const [calculatedTotal, setCalculatedTotal] = useState(0);

    useEffect(() => {
        const init = async () => {
            const p = await getActivePeriod();
            setActivePeriod(p);
            if (p) {
                const items = await getInitialInventoryItems(p.id);
                setPeriodItems(items);
            } else {
                const prods = await getProducts();
                const physical = prods.filter(p => p.type === 'product');
                setProducts(physical);
                setSelectedProductIds(new Set(physical.map(i => i.id))); // Default select all
            }
        };
        init();
    }, []);

    useEffect(() => {
        if (!activePeriod) {
            const total = products
                .filter(p => selectedProductIds.has(p.id))
                .reduce((acc, p) => acc + (p.stock * p.buy_price), 0);
            setCalculatedTotal(total);
        }
    }, [selectedProductIds, products, activePeriod]);

    const toggleProduct = (id: string) => {
        const newSet = new Set(selectedProductIds);
        if (newSet.has(id)) newSet.delete(id);
        else newSet.add(id);
        setSelectedProductIds(newSet);
    };
    
    const toggleAll = () => {
         setSelectedProductIds(prev => prev.size === products.length ? new Set() : new Set(products.map(p => p.id)));
    };

    const handleStartPeriod = async () => {
        if(!newPeriodName) {
            notify('error', 'El nombre del periodo es obligatorio.');
            return;
        }
        
        const selectedProds = products.filter(p => selectedProductIds.has(p.id));
        
        if(selectedProds.length === 0) {
             if(!confirm("¿Está seguro de iniciar un periodo sin inventario inicial (Valor 0)?")) return;
        }

        if(!confirm("¿Confirmar inicio de periodo contable? \n\nEsto guardará una copia del stock actual como Inventario Inicial para el Estado de Resultados.")) return;

        setLoading(true);
        try {
            const selectedItems: AccountingPeriodItem[] = selectedProds.map(p => ({
                product_id: p.id,
                sku: p.sku,
                name: p.name,
                quantity: p.stock,
                unit_cost: p.buy_price,
                total_value: p.stock * p.buy_price
            }));

            await startNewPeriod(newPeriodName, selectedItems, calculatedTotal);
            
            // Refresh view
            const p = await getActivePeriod();
            setActivePeriod(p);
            if (p) {
                const items = await getInitialInventoryItems(p.id);
                setPeriodItems(items);
            }
            notify('success', 'Periodo contable iniciado correctamente.');
        } catch (e: any) {
            console.error(e);
            notify('error', `Error iniciando periodo: ${e.message}`);
        } finally {
            setLoading(false);
        }
    };

    if (activePeriod) {
        return (
            <div className="space-y-6">
                <div className="flex justify-between items-center">
                    <div>
                        <h2 className="text-2xl font-bold text-slate-800">Inventario Inicial (Activo)</h2>
                        <p className="text-sm text-slate-500">Periodo: <span className="font-bold text-indigo-600">{activePeriod.name}</span> | Iniciado: {new Date(activePeriod.start_date).toLocaleDateString()}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-xs text-slate-500 uppercase">Valor Total Activo</p>
                        <p className="text-2xl font-bold text-emerald-600">{format(activePeriod.initial_inventory_value)}</p>
                    </div>
                </div>
                <Card>
                     <div className="p-4 bg-yellow-50 border border-yellow-100 rounded-lg mb-4 text-sm text-yellow-800 flex gap-2 items-center">
                        <AlertTriangle className="w-4 h-4"/>
                        <span>Esta lista es una "foto" (snapshot) de cómo inició el periodo. No cambia con ventas o compras recientes. Se usa para calcular el Costo de Ventas.</span>
                    </div>
                    <div className="overflow-x-auto max-h-[600px]">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-slate-50 sticky top-0">
                                <tr>
                                    <th className="p-3">SKU</th>
                                    <th className="p-3">Producto</th>
                                    <th className="p-3 text-center">Cant. Inicial</th>
                                    <th className="p-3 text-right">Costo Unit.</th>
                                    <th className="p-3 text-right">Valor Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {periodItems.map((item, idx) => (
                                    <tr key={idx} className="border-b hover:bg-slate-50">
                                        <td className="p-3 text-slate-500">{item.sku}</td>
                                        <td className="p-3 font-medium">{item.name}</td>
                                        <td className="p-3 text-center">{item.quantity}</td>
                                        <td className="p-3 text-right text-slate-500">{format(item.unit_cost)}</td>
                                        <td className="p-3 text-right font-mono font-bold">{format(item.total_value)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="mt-6 pt-6 border-t flex justify-end">
                         <Button
                           variant="danger"
                           onClick={() => {
                             notify('info', 'Para cerrar este periodo, inicia uno nuevo desde la sección de Inventario Inicial.');
                           }}
                         >
                            Cerrar Periodo Actual
                         </Button>
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-6">
            <div className="flex items-center gap-3 text-slate-800 mb-6">
                <ClipboardList className="w-8 h-8 text-indigo-600"/>
                <div>
                    <h2 className="text-2xl font-bold">Configurar Inventario Inicial</h2>
                    <p className="text-sm text-slate-500">No hay periodo contable activo. Seleccione productos para iniciar.</p>
                </div>
            </div>

            <Card className="border-l-4 border-l-indigo-500">
                 <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del Nuevo Periodo</label>
                        <Input value={newPeriodName} onChange={(e:any) => setNewPeriodName(e.target.value)} placeholder="Ej: Ejercicio 2024, Abril 2024..." />
                    </div>

                    <div className="border rounded-lg overflow-hidden">
                        <div className="bg-slate-50 p-3 border-b flex justify-between items-center">
                            <h4 className="font-bold text-sm text-slate-700">Selección de Productos (Base para Costos)</h4>
                            <button onClick={toggleAll} className="text-xs text-indigo-600 hover:underline font-medium">
                                {selectedProductIds.size === products.length ? 'Deseleccionar Todo' : 'Seleccionar Todo'}
                            </button>
                        </div>
                        <div className="max-h-96 overflow-y-auto">
                             <table className="w-full text-sm text-left">
                                <thead className="bg-slate-50 text-slate-500 sticky top-0 shadow-sm">
                                    <tr>
                                        <th className="p-2 w-10 bg-slate-50"></th>
                                        <th className="p-2 bg-slate-50">Producto</th>
                                        <th className="p-2 text-center bg-slate-50">Stock Actual</th>
                                        <th className="p-2 text-right bg-slate-50">Costo U.</th>
                                        <th className="p-2 text-right bg-slate-50">Subtotal</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {products.map(p => {
                                        const isSelected = selectedProductIds.has(p.id);
                                        return (
                                            <tr key={p.id} className={`border-b cursor-pointer transition-colors ${isSelected ? 'bg-indigo-50/50' : 'hover:bg-slate-50'}`} onClick={() => toggleProduct(p.id)}>
                                                <td className="p-2 text-center">
                                                    {isSelected ? <CheckSquare className="w-4 h-4 text-indigo-600" /> : <Square className="w-4 h-4 text-slate-300" />}
                                                </td>
                                                <td className="p-2">
                                                    <div className="font-medium">{p.name}</div>
                                                    <div className="text-xs text-slate-500">{p.sku}</div>
                                                </td>
                                                <td className="p-2 text-center">{p.stock}</td>
                                                <td className="p-2 text-right text-slate-500">{format(p.buy_price)}</td>
                                                <td className="p-2 text-right font-mono">{format(p.stock * p.buy_price)}</td>
                                            </tr>
                                        );
                                    })}
                                    {products.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-400">No hay productos registrados. Agregue productos en la sección "Productos/Stock" primero.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                        <div className="bg-slate-100 p-4 flex justify-between items-center border-t">
                            <span className="text-sm text-slate-600">{selectedProductIds.size} productos seleccionados</span>
                            <div className="text-right">
                                <span className="block text-xs text-slate-500 uppercase tracking-wider font-bold">Valor Inventario Inicial</span>
                                <span className="block text-2xl font-bold text-indigo-700">{format(calculatedTotal)}</span>
                            </div>
                        </div>
                    </div>
                    
                    <Button className="w-full py-4 text-lg flex justify-center items-center gap-3" onClick={handleStartPeriod} disabled={loading}>
                        {loading ? <><Loader2 className="animate-spin w-5 h-5" /> Guardando Inventario...</> : 'Iniciar Periodo Contable'}
                    </Button>
                 </div>
            </Card>
        </div>
    );
};

// 5. PURCHASES VIEW
const PurchasesView = () => {
    const { format } = useCurrency();
    const [supplier, setSupplier] = useState("");
    const [items, setItems] = useState<{sku: string, cost: number, qty: number, name?: string, sell_price?: number}[]>([]);
    const [currentItem, setCurrentItem] = useState({ sku: '', cost: 0, qty: 0, name: '', sell_price: 0 });
    const { notify } = useNotifications();
  
    const addItem = () => {
      if (!currentItem.sku || currentItem.cost <= 0 || currentItem.qty <= 0) {
        notify('error', 'Completa SKU, costo y cantidad antes de agregar.');
        return;
      }
      setItems([...items, currentItem]);
      setCurrentItem({ sku: '', cost: 0, qty: 0, name: '', sell_price: 0 });
    };
  
    const handleSubmit = async () => {
      if (!supplier || items.length === 0) {
        notify('error', 'Indica un proveedor y agrega al menos un ítem.');
        return;
      }
      await processPurchase(supplier, items);
      setItems([]); setSupplier("");
      notify('success', 'Compra registrada correctamente.');
    };
  
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <h2 className="text-2xl font-bold text-slate-800">Registrar Compra (Entrada Stock)</h2>
        <Card>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <Input placeholder="Proveedor" value={supplier} onChange={(e:any) => setSupplier(e.target.value)} />
            </div>
            <div className="bg-slate-50 p-4 rounded border mb-4">
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                    <Input placeholder="SKU" value={currentItem.sku} onChange={(e:any) => setCurrentItem({...currentItem, sku: e.target.value})} />
                    <Input placeholder="Nombre (Nuevo)" value={currentItem.name} onChange={(e:any) => setCurrentItem({...currentItem, name: e.target.value})} />
                    <Input type="number" placeholder="Costo U." value={currentItem.cost || ''} onChange={(e:any) => setCurrentItem({...currentItem, cost: parseFloat(e.target.value)})} />
                    <Input type="number" placeholder="Cant." value={currentItem.qty || ''} onChange={(e:any) => setCurrentItem({...currentItem, qty: parseFloat(e.target.value)})} />
                    <Button onClick={addItem} variant="secondary">Agregar</Button>
                </div>
            </div>
            <div className="flex justify-between items-center pt-4 border-t">
                <span className="font-bold">Total Orden: {format(items.reduce((acc, i) => acc + (i.cost * i.qty), 0))}</span>
                <Button onClick={handleSubmit} disabled={items.length === 0}>Confirmar Compra</Button>
            </div>
        </Card>
      </div>
    );
};

// 6. SETTINGS VIEW (Updated with Currency)
const SettingsView = () => {
    const { currency, setCurrency, availableCurrencies } = useCurrency();
    
    return (
        <div className="max-w-4xl mx-auto space-y-6">
            <h2 className="text-2xl font-bold text-slate-800">Configuración General</h2>
            
            <Card>
                <h3 className="font-bold text-slate-700 mb-4 flex items-center gap-2"><Globe className="w-4 h-4"/> Preferencias Regionales</h3>
                <div className="max-w-md">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Moneda Principal</label>
                    <Select value={currency} onChange={(e: any) => setCurrency(e.target.value)}>
                        {availableCurrencies.map((c: any) => (
                            <option key={c.code} value={c.code}>{c.name}</option>
                        ))}
                    </Select>
                    <p className="text-xs text-slate-500 mt-2">
                        Esta moneda se utilizará para formatear todos los valores monetarios en la aplicación.
                        (Nota: El cambio es solo visual, los valores numéricos se mantienen).
                    </p>
                </div>
            </Card>

            <Card>
                <h3 className="font-bold text-slate-700 mb-4">Información</h3>
                <p className="text-slate-500">La gestión del Inventario Inicial y Periodos Contables se encuentra en su propia sección en el menú lateral.</p>
            </Card>
        </div>
    );
};

// --- EXPENSES VIEW ---
const ExpensesView = () => {
    const { format } = useCurrency();
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [newExpense, setNewExpense] = useState<Partial<Expense>>({});
    useEffect(() => { getExpenses().then(setExpenses); }, []);
    const handleAdd = async () => {
        if (!newExpense.description || !newExpense.amount) return;
        await createExpense({ ...newExpense, category: newExpense.category || 'General', date: new Date().toISOString() });
        setNewExpense({}); getExpenses().then(setExpenses);
    };
    return (
        <div className="max-w-4xl mx-auto space-y-6">
             <h2 className="text-2xl font-bold text-slate-800">Registro de Gastos</h2>
             <Card>
                <div className="flex gap-4 items-end">
                    <div className="flex-1"><Input value={newExpense.description || ''} onChange={(e:any) => setNewExpense({...newExpense, description: e.target.value})} placeholder="Descripción" /></div>
                    <div className="w-32"><Input type="number" value={newExpense.amount || ''} onChange={(e:any) => setNewExpense({...newExpense, amount: parseFloat(e.target.value)})} placeholder="0.00" /></div>
                    <Button onClick={handleAdd}>Registrar</Button>
                </div>
             </Card>
             <Card>
                 <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50"><tr><th className="p-3">Fecha</th><th className="p-3">Desc</th><th className="p-3 text-right">Monto</th></tr></thead>
                    <tbody>{expenses.map(e => <tr key={e.id} className="border-b"><td className="p-3">{new Date(e.date).toLocaleDateString()}</td><td className="p-3">{e.description}</td><td className="p-3 text-right font-bold">{format(e.amount)}</td></tr>)}</tbody>
                 </table>
             </Card>
        </div>
    )
};

// --- REPORTS VIEW ---

const ReportsView = () => {
  const { format } = useCurrency();
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('');

  useEffect(() => {
    const load = async () => {
      const [s, p, e] = await Promise.all([
        getSales(),
        getPurchases(),
        getExpenses()
      ]);
      setSales(s);
      setPurchases(p);
      setExpenses(e);
    };
    load();
  }, []);

  const inRange = (dateStr: string) => {
    if (!from && !to) return true;
    const d = new Date(dateStr).getTime();
    if (from && d < new Date(from).getTime()) return false;
    if (to && d > new Date(to).getTime()) return false;
    return true;
  };

  const filteredSales = sales.filter(s => inRange(s.created_at) && (!paymentMethod || s.payment_method === paymentMethod as any));
  const filteredPurchases = purchases.filter(p => inRange(p.created_at));
  const filteredExpenses = expenses.filter(e => inRange(e.date) && (!expenseCategory || e.category === expenseCategory));

  const totalSales = filteredSales.reduce((acc, s) => acc + s.total_amount, 0);
  const totalPurchases = filteredPurchases.reduce((acc, p) => acc + p.total_amount, 0);
  const totalExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);

  const uniqueCategories = Array.from(new Set(expenses.map(e => e.category))).filter(Boolean);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">Reportes</h2>
          <p className="text-sm text-slate-500">Visualiza ventas, compras y gastos con filtros por fecha, método de pago y categoría.</p>
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs text-slate-500 mb-1">Desde</label>
            <Input type="date" value={from} onChange={(e:any) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Hasta</label>
            <Input type="date" value={to} onChange={(e:any) => setTo(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Método de pago (Ventas)</label>
            <Select value={paymentMethod} onChange={(e:any) => setPaymentMethod(e.target.value)}>
              <option value="">Todos</option>
              <option value="cash">Efectivo</option>
              <option value="card">Tarjeta</option>
              <option value="transfer">Transferencia</option>
            </Select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Categoría de gasto</label>
            <Select value={expenseCategory} onChange={(e:any) => setExpenseCategory(e.target.value)}>
              <option value="">Todas</option>
              {uniqueCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <p className="text-xs text-slate-500 mb-1">Ventas</p>
          <h3 className="text-xl font-bold text-emerald-600">{format(totalSales)}</h3>
          <p className="text-xs text-slate-400 mt-1">{filteredSales.length} registros</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500 mb-1">Compras</p>
          <h3 className="text-xl font-bold text-indigo-600">{format(totalPurchases)}</h3>
          <p className="text-xs text-slate-400 mt-1">{filteredPurchases.length} registros</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500 mb-1">Gastos</p>
          <h3 className="text-xl font-bold text-red-600">{format(totalExpenses)}</h3>
          <p className="text-xs text-slate-400 mt-1">{filteredExpenses.length} registros</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-1">
          <h3 className="font-bold text-slate-700 mb-3">Ventas</h3>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2 text-left">Fecha</th>
                  <th className="p-2 text-right">Monto</th>
                  <th className="p-2 text-right">Método</th>
                </tr>
              </thead>
              <tbody>
                {filteredSales.map(s => (
                  <tr key={s.id} className="border-b">
                    <td className="p-2">{new Date(s.created_at).toLocaleString()}</td>
                    <td className="p-2 text-right font-mono">{format(s.total_amount)}</td>
                    <td className="p-2 text-right text-slate-500 text-[11px] uppercase">{s.payment_method}</td>
                  </tr>
                ))}
                {!filteredSales.length && <tr><td colSpan={3} className="p-3 text-center text-slate-400">Sin ventas en el rango.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="lg:col-span-1">
          <h3 className="font-bold text-slate-700 mb-3">Compras</h3>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2 text-left">Fecha</th>
                  <th className="p-2 text-left">Proveedor</th>
                  <th className="p-2 text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {filteredPurchases.map(p => (
                  <tr key={p.id} className="border-b">
                    <td className="p-2">{new Date(p.created_at).toLocaleString()}</td>
                    <td className="p-2">{p.supplier}</td>
                    <td className="p-2 text-right font-mono">{format(p.total_amount)}</td>
                  </tr>
                ))}
                {!filteredPurchases.length && <tr><td colSpan={3} className="p-3 text-center text-slate-400">Sin compras en el rango.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="lg:col-span-1">
          <h3 className="font-bold text-slate-700 mb-3">Gastos</h3>
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2 text-left">Fecha</th>
                  <th className="p-2 text-left">Descripción</th>
                  <th className="p-2 text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map(e => (
                  <tr key={e.id} className="border-b">
                    <td className="p-2">{new Date(e.date).toLocaleDateString()}</td>
                    <td className="p-2">{e.description}</td>
                    <td className="p-2 text-right font-mono">{format(e.amount)}</td>
                  </tr>
                ))}
                {!filteredExpenses.length && <tr><td colSpan={3} className="p-3 text-center text-slate-400">Sin gastos en el rango.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
};

// --- APP WRAPPER ---

const AppContent = () => {
  const [view, setView] = useState<'dashboard' | 'pos' | 'inventory' | 'initial_inventory' | 'purchases' | 'expenses' | 'reports' | 'settings'>('dashboard');

  const NavItem = ({ id, icon: Icon, label }: any) => (
    <button onClick={() => setView(id)} className={`flex items-center gap-3 px-4 py-3 w-full rounded-lg transition-colors ${view === id ? 'bg-indigo-50 text-indigo-600 font-bold' : 'text-slate-600 hover:bg-slate-50'}`}>
      <Icon className="w-5 h-5" /><span>{label}</span>
    </button>
  );

  return (
    <div className="flex h-screen bg-slate-50 font-sans">
      <aside className="w-64 bg-white border-r border-slate-200 hidden md:flex flex-col">
        <div className="p-6 border-b border-slate-100 text-2xl font-extrabold text-indigo-600">NovaPOS</div>
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          <NavItem id="dashboard" icon={LayoutDashboard} label="P&G Dashboard" />
          <NavItem id="pos" icon={ShoppingCart} label="Punto de Venta" />
          <NavItem id="inventory" icon={Package} label="Productos/Stock" />
          <NavItem id="initial_inventory" icon={ClipboardList} label="Inventario Inicial" />
          <NavItem id="purchases" icon={Truck} label="Compras" />
          <NavItem id="expenses" icon={TrendingUp} label="Gastos" />
          <NavItem id="reports" icon={BarChart} label="Reportes" />
          <div className="pt-4 mt-4 border-t border-slate-100">
            <NavItem id="settings" icon={Settings} label="Configuración" />
          </div>
        </nav>
      </aside>
      <main className="flex-1 overflow-y-auto p-6 max-w-7xl mx-auto">
          {view === 'dashboard' && <DashboardView />}
          {view === 'pos' && <POSView />}
          {view === 'inventory' && <InventoryView />}
          {view === 'initial_inventory' && <InitialInventoryView />}
          {view === 'purchases' && <PurchasesView />}
          {view === 'expenses' && <ExpensesView />}
          {view === 'reports' && <ReportsView />}
          {view === 'settings' && <SettingsView />}
      </main>
    </div>
  );
};

const App = () => {
  const [currency, setCurrency] = useState(localStorage.getItem('currency') || 'USD');
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const format = (value: number) => {
    const config = CURRENCIES.find(c => c.code === currency) || CURRENCIES[0];
    return new Intl.NumberFormat(config.locale, { style: 'currency', currency: config.code }).format(value);
  };

  useEffect(() => {
    localStorage.setItem('currency', currency);
  }, [currency]);

  const notify: NotificationContextType['notify'] = (type, message) => {
    const id = Date.now() + Math.random();
    setNotifications(prev => [...prev, { id, type, message }]);
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id));
    }, 4000);
  };

  return (
    <CurrencyContext.Provider value={{ currency, setCurrency, format, availableCurrencies: CURRENCIES }}>
      <NotificationContext.Provider value={{ notify }}>
        <AppContent />
        <NotificationsContainer notifications={notifications} remove={(id) => setNotifications(prev => prev.filter(n => n.id !== id))} />
      </NotificationContext.Provider>
    </CurrencyContext.Provider>
  );
};

export default App;