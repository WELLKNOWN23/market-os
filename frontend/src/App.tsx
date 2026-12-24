
import { useEffect, useState } from 'react';
import {
  LayoutDashboard, ShoppingCart, Package, Users, Wallet,
  ChartNoAxesCombined, Bot, Settings, Search, Bell, Plus,
  ArrowUpRight, Send, ChevronDown, Menu, X, Receipt,
  Clock3, Sparkles, TrendingUp, AlertTriangle,
  CircleDollarSign, FileText, Store, CalendarDays,
  MessageCircle, CheckCircle2, LogOut, Printer
} from 'lucide-react';

import Auth from './components/Auth';
import DeveloperAdmin from './components/DeveloperAdmin';
import './App.css';

type Page =
  | 'Overview' | 'Sales' | 'Inventory' | 'Customers'
  | 'Expenses' | 'Reports' | 'AI Assistant' | 'Settings';

type SaleItem = {
  id?: string;
  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

type Sale = {
  id: string;
  product: string;
  customer: string;
  amount: number;
  time: string;
  status: string;
  createdAt: string;
  items: SaleItem[];
};

type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
};

type Customer = {
  id: string;
  name: string;
  phone: string;
  debt: number;
};

type Expense = {
  id: string;
  description: string;
  category: string;
  amount: number;
  createdAt: string;
};

type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  businessMemberships: {
    id: string;
    role: string;
    business: {
      id: string;
      name: string;
      logoUrl?: string | null;
      phone?: string | null;
      address?: string | null;
    };
  }[];
};

type ApiSaleItem = {
  id?: string;
  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: string | number;
  lineTotal: string | number;
};

type ApiSale = {
  id: string;
  product: string;
  customer: string;
  amount: string | number;
  status: string;
  createdAt: string;
  items?: ApiSaleItem[];
};

type ApiProduct = {
  id: string;
  name: string;
  category: string;
  price: string | number;
  stock: number;
};

type ApiCustomer = {
  id: string;
  name: string;
  phone: string;
  debt: string | number;
};

type ApiExpense = {
  id: string;
  description: string;
  category: string;
  amount: string | number;
  createdAt: string;
};

type SaleCartItem = {
  productId: string;
  quantity: number;
};

const API_URL = ((import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, ''));
const BACKEND_URL = ((import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, ''));

const navigation = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Sales', icon: ShoppingCart },
  { label: 'Inventory', icon: Package },
  { label: 'Customers', icon: Users },
  { label: 'Expenses', icon: Wallet },
  { label: 'Reports', icon: ChartNoAxesCombined },
] as const;

const money = (amount: number) =>
  '₦' + amount.toLocaleString('en-NG');

function formatTime(date: string) {
  return new Date(date).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatReceiptDate(date: string) {
  return new Date(date).toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || 'Something went wrong.');
  }

  return result as T;
}

function mapApiSale(sale: ApiSale): Sale {
  const items: SaleItem[] = sale.items?.length
    ? sale.items.map(item => ({
        id: item.id,
        productId: item.productId,
        productName: item.productName,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        lineTotal: Number(item.lineTotal),
      }))
    : [{
        productName: sale.product,
        quantity: 1,
        unitPrice: Number(sale.amount),
        lineTotal: Number(sale.amount),
      }];

  return {
    id: sale.id,
    product: sale.product,
    customer: sale.customer,
    amount: Number(sale.amount),
    time: formatTime(sale.createdAt),
    status: sale.status,
    createdAt: sale.createdAt,
    items,
  };
}

function App() {
  // AUTHENTICATION AND SESSION

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // DASHBOARD STATE

  const [active, setActive] = useState<Page>('Overview');
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [reportStart, setReportStart] = useState(new Date().toISOString().slice(0, 10));
  const [reportEnd, setReportEnd] = useState(new Date().toISOString().slice(0, 10));

  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const [isSavingRecord, setIsSavingRecord] = useState(false);
  const [recordError, setRecordError] = useState('');

  const [modal, setModal] = useState<
    'sale' | 'product' | 'customer' | 'expense' | null
  >(null);

  const [selectedReceipt, setSelectedReceipt] = useState<Sale | null>(null);

  // MULTI-PRODUCT SALES CART

  const [saleCart, setSaleCart] = useState<SaleCartItem[]>([]);

  const saleSubtotal = saleCart.reduce((total, item) => {
    const product = products.find(p => p.id === item.productId);

    return total + (product ? product.price * item.quantity : 0);
  }, 0);

  function addProductToSale(productId: string) {
    const product = products.find(p => p.id === productId);

    if (!product || product.stock <= 0) return;

    setSaleCart(prev => {
      const existing = prev.find(item => item.productId === productId);

      if (existing) {
        if (existing.quantity >= product.stock) return prev;

        return prev.map(item =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...prev, { productId, quantity: 1 }];
    });
  }

  function updateSaleQuantity(productId: string, quantity: number) {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    if (product.stock < 1) return;

    const safeQuantity = Math.max(
      1,
      Math.min(Math.floor(quantity || 1), Math.floor(product.stock))
    );

    setSaleCart(prev =>
      prev.map(item =>
        item.productId === productId
          ? { ...item, quantity: safeQuantity }
          : item
      )
    );
  }

  function removeSaleProduct(productId: string) {
    setSaleCart(prev =>
      prev.filter(item => item.productId !== productId)
    );
  }

  function openSaleModal() {
    setSaleCart([]);
    setRecordError('');
    setModal('sale');
  }

  // CHAT STATE

  const [chat, setChat] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'ai',
      text: 'Welcome to Market OS. I can help you review the records available in your workspace. Ask about sales, expenses, debts or inventory.'
    }
  ]);

  // PRINT RECEIPT AUTOMATICALLY WHEN A SALE IS SELECTED

  useEffect(() => {
    if (!selectedReceipt) return;

    const handleAfterPrint = () => {
      setSelectedReceipt(null);
    };

    window.addEventListener('afterprint', handleAfterPrint);

    const printTimer = window.setTimeout(() => {
      window.print();
    }, 300);

    return () => {
      window.clearTimeout(printTimer);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [selectedReceipt]);

  // CHECK EXISTING SESSION

  useEffect(() => {
    async function checkSession() {
      try {
        const result = await apiRequest<{ user: AuthUser }>('/auth/me');

        setCurrentUser(result.user);
        setIsAuthenticated(true);
      } catch (error) {
        console.error('Session check failed:', error);
        setCurrentUser(null);
        setIsAuthenticated(false);
      } finally {
        setIsCheckingSession(false);
      }
    }

    checkSession();
  }, []);

  // LOAD BUSINESS RECORDS FROM THE DATABASE

  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.role !== 'USER') {
      return;
    }

    let cancelled = false;

    async function loadBusinessRecords() {
      setIsLoadingRecords(true);
      setRecordError('');

      try {
        const [salesResult, productsResult, customersResult, expensesResult] =
          await Promise.all([
            apiRequest<{ sales: ApiSale[] }>('/business/sales'),
            apiRequest<{ products: ApiProduct[] }>('/business/products'),
            apiRequest<{ customers: ApiCustomer[] }>('/business/customers'),
            apiRequest<{ expenses: ApiExpense[] }>('/business/expenses'),
          ]);

        if (cancelled) return;

        setSales(salesResult.sales.map(mapApiSale));

        setProducts(productsResult.products.map(product => ({
          id: product.id,
          name: product.name,
          category: product.category,
          price: Number(product.price),
          stock: Number(product.stock),
        })));

        setCustomers(customersResult.customers.map(customer => ({
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          debt: Number(customer.debt),
        })));

        setExpenses(expensesResult.expenses.map(expense => ({
          id: expense.id,
          description: expense.description,
          category: expense.category,
          amount: Number(expense.amount),
        createdAt: expense.createdAt,

        })));
      } catch (error) {
        console.error('Business records loading failed:', error);

        if (!cancelled) {
          setRecordError(
            error instanceof Error
              ? error.message
              : 'Unable to load business records.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingRecords(false);
        }
      }
    }

    loadBusinessRecords();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUser]);

  async function handleAuthenticated() {
    setIsCheckingSession(true);

    try {
      const result = await apiRequest<{ user: AuthUser }>('/auth/me');

      setCurrentUser(result.user);
      setIsAuthenticated(true);
    } catch (error) {
      console.error('Account retrieval failed:', error);
      setCurrentUser(null);
      setIsAuthenticated(false);
    } finally {
      setIsCheckingSession(false);
    }
  }

  async function handleLogout() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);

    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setCurrentUser(null);
      setIsAuthenticated(false);
      setIsLoggingOut(false);
      setMenuOpen(false);
      setSales([]);
      setProducts([]);
      setCustomers([]);
      setExpenses([]);
      setSaleCart([]);
      setSelectedReceipt(null);
    }
  }

  // SESSION LOADING

  if (isCheckingSession) {
    return (
      <div className="session-loading">
        <div className="loading-brand">
          <div className="brand-symbol">M</div>
          <div>
            <strong>market<span>OS</span></strong>
            <small>BUSINESS OPERATING SYSTEM</small>
          </div>
        </div>
        <div className="loading-spinner" />
        <p>Preparing your workspace...</p>
      </div>
    );
  }

  // LOGIN

  if (!isAuthenticated || !currentUser) {
    return <Auth onAuthenticated={handleAuthenticated} />;
  }

  // DEVELOPER ADMIN

  if (currentUser.role === 'DEVELOPER_ADMIN') {
    return (
      <DeveloperAdmin
        user={{
          fullName: currentUser.fullName,
          email: currentUser.email,
        }}
        onLogout={handleLogout}
      />
    );
  }

  // BUSINESS INFORMATION

  const firstMembership = currentUser.businessMemberships?.[0];
  const business = firstMembership?.business;

  const businessName = business?.name || 'My Business';
  const businessRole = firstMembership?.role || 'Business workspace';

  const businessLogo = business?.logoUrl
    ? business.logoUrl.startsWith('http')
      ? business.logoUrl
      : `${BACKEND_URL}${business.logoUrl}`
    : null;

  // BUSINESS CALCULATIONS

  const totalSales = sales.reduce((sum, sale) => sum + sale.amount, 0);
  const totalExpenses = expenses.reduce((sum, item) => sum + item.amount, 0);
  const totalDebt = customers.reduce((sum, customer) => sum + customer.debt, 0);
  const lowStock = products.filter(product => product.stock <= 10).length;

  const firstName =
    currentUser.fullName?.split(' ')[0] || 'there';

  const userInitials =
    currentUser.fullName
      ?.split(' ')
      .map(part => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'U';

  function navigate(page: Page) {
    setActive(page);
    setMenuOpen(false);
    setSearch('');
    setRecordError('');
  }

  // PRINT A PARTICULAR SALE'S RECEIPT

  function printReceipt(sale: Sale) {
    setSelectedReceipt(sale);
  }

  // SAVE MULTI-PRODUCT SALE

  async function addSale(form: HTMLFormElement) {
    const data = new FormData(form);
    const customer = String(data.get('customer') || '').trim();

    if (saleCart.length === 0) {
      setRecordError('Add at least one product to this sale.');
      return;
    }

    for (const item of saleCart) {
      const product = products.find(p => p.id === item.productId);

      if (!product) {
        setRecordError('One of the selected products could not be found.');
        return;
      }

      if (item.quantity > product.stock) {
        setRecordError(
          `Insufficient stock for ${product.name}. Available stock: ${product.stock}.`
        );
        return;
      }
    }

    setIsSavingRecord(true);
    setRecordError('');

    try {
      const result = await apiRequest<{ sale: ApiSale }>('/business/sales', {
        method: 'POST',
        body: JSON.stringify({
          items: saleCart.map(item => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          customer: customer || 'Walk-in customer',
        }),
      });

      const mappedSale = mapApiSale(result.sale);

      setSales(prev => [mappedSale, ...prev]);

      // Update local inventory after the server confirms the sale.

      setProducts(prev =>
        prev.map(product => {
          const soldItem = saleCart.find(
            item => item.productId === product.id
          );

          return soldItem
            ? {
                ...product,
                stock: Math.max(0, product.stock - soldItem.quantity),
              }
            : product;
        })
      );

      setSaleCart([]);
      setModal(null);
    } catch (error) {
      setRecordError(
        error instanceof Error ? error.message : 'Unable to save sale.'
      );
    } finally {
      setIsSavingRecord(false);
    }
  }

  // SAVE PRODUCT

  async function addProduct(form: HTMLFormElement) {
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const category = String(data.get('category') || '').trim();
    const price = Number(data.get('price'));
    const stock = Number(data.get('stock'));

    if (
      !name ||
      !category ||
      !Number.isFinite(price) ||
      !Number.isFinite(stock) ||
      price < 0 ||
      stock < 0
    ) return;

    setIsSavingRecord(true);
    setRecordError('');

    try {
      const result = await apiRequest<{ product: ApiProduct }>('/business/products', {
        method: 'POST',
        body: JSON.stringify({ name, category, price, stock }),
      });

      const product = result.product;

      setProducts(prev => [{
        id: product.id,
        name: product.name,
        category: product.category,
        price: Number(product.price),
        stock: Number(product.stock),
      }, ...prev]);

      setModal(null);
    } catch (error) {
      setRecordError(
        error instanceof Error ? error.message : 'Unable to save product.'
      );
    } finally {
      setIsSavingRecord(false);
    }
  }

  // SAVE CUSTOMER

  async function addCustomer(form: HTMLFormElement) {
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const phone = String(data.get('phone') || '').trim();
    const debt = Number(data.get('debt') || 0);

    if (!name || !phone || !Number.isFinite(debt) || debt < 0) return;

    setIsSavingRecord(true);
    setRecordError('');

    try {
      const result = await apiRequest<{ customer: ApiCustomer }>('/business/customers', {
        method: 'POST',
        body: JSON.stringify({ name, phone, debt }),
      });

      const customer = result.customer;

      setCustomers(prev => [{
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        debt: Number(customer.debt),
      }, ...prev]);

      setModal(null);
    } catch (error) {
      setRecordError(
        error instanceof Error ? error.message : 'Unable to save customer.'
      );
    } finally {
      setIsSavingRecord(false);
    }
  }

  // SAVE EXPENSE

  async function addExpense(form: HTMLFormElement) {
    const data = new FormData(form);
    const description = String(data.get('description') || '').trim();
    const category = String(data.get('category') || 'Other');
    const amount = Number(data.get('amount'));

    if (!description || !Number.isFinite(amount) || amount <= 0) return;

    setIsSavingRecord(true);
    setRecordError('');

    try {
      const result = await apiRequest<{ expense: ApiExpense }>('/business/expenses', {
        method: 'POST',
        body: JSON.stringify({ description, category, amount }),
      });

      const expense = result.expense;

      setExpenses(prev => [{
        id: expense.id,
        description: expense.description,
        category: expense.category,
        amount: Number(expense.amount),
        createdAt: expense.createdAt,
      }, ...prev]);

      setModal(null);
    } catch (error) {
      setRecordError(
        error instanceof Error ? error.message : 'Unable to save expense.'
      );
    } finally {
      setIsSavingRecord(false);
    }
  }

  // MARKET AI

  function sendMessage() {
    if (!chat.trim()) return;

    const question = chat.trim();
    const q = question.toLowerCase();

    let answer =
      'I can help you review your workspace records. Try asking about sales, expenses, profit, debts or inventory.';

    if (q.includes('sale') || q.includes('revenue') || q.includes('make')) {
      answer = `Your recorded sales currently total ${money(totalSales)} across ${sales.length} transactions.`;
    } else if (q.includes('expense') || q.includes('spend')) {
      answer = `Your recorded expenses total ${money(totalExpenses)} across ${expenses.length} entries.`;
    } else if (q.includes('profit')) {
      answer = `Sales minus recorded expenses is ${money(totalSales - totalExpenses)}. This is not a complete accounting profit calculation.`;
    } else if (q.includes('debt') || q.includes('owe')) {
      answer = `Your customer records currently show ${money(totalDebt)} in outstanding debts.`;
    } else if (q.includes('stock') || q.includes('inventory')) {
      answer = `You have ${products.length} products recorded, and ${lowStock} products with stock at or below 10 units.`;
    }

    setMessages(prev => [
      ...prev,
      { role: 'user', text: question },
      { role: 'ai', text: answer },
    ]);

    setChat('');
  }

  function PageHeader({
    title,
    description,
    action,
    onAction
  }: {
    title: string;
    description: string;
    action: string;
    onAction: () => void;
  }) {
    return (
      <section className="welcome-row">
        <div>
          <p className="eyebrow">MARKET OS / WORKSPACE</p>
          <h1>{title}</h1>
          <p className="welcome-subtitle">{description}</p>
        </div>

        <button className="primary-button" onClick={onAction}>
          <Plus size={18} /> {action}
        </button>
      </section>
    );
  }

  function StatCard({
    label,
    value,
    icon: Icon,
    color,
    note
  }: {
    label: string;
    value: string;
    icon: typeof ShoppingCart;
    color: string;
    note: string;
  }) {
    return (
      <div className="metric-card">
        <div className="metric-top">
          <span>{label}</span>
          <span className={`metric-icon ${color}`}>
            <Icon size={18} />
          </span>
        </div>

        <h2>{value}</h2>

        <div className="metric-footer">
          <span>{note}</span>
        </div>
      </div>
    );
  }

  function EmptyState({
    title,
    description
  }: {
    title: string;
    description: string;
  }) {
    return (
      <div className="empty-state">
        <Package size={30} />
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
    );
  }

  function renderOverview() {
    const hasRecords =
      sales.length > 0 ||
      products.length > 0 ||
      customers.length > 0 ||
      expenses.length > 0;

    return (
      <>
        <section className="welcome-row">
          <div>
            <p className="eyebrow">MARKET OS / WORKSPACE</p>
            <h1>Welcome, {firstName}</h1>
            <p className="welcome-subtitle">
              Here's what's happening with your business today.
            </p>
          </div>

          <button className="primary-button" onClick={openSaleModal}>
            <Plus size={18} /> Record a sale
          </button>
        </section>

        <section className="metrics-grid">
          <StatCard label="Total sales" value={money(totalSales)} icon={ShoppingCart} color="green" note={`${sales.length} recorded transactions`} />
          <StatCard label="Recorded expenses" value={money(totalExpenses)} icon={Wallet} color="blue" note={`${expenses.length} expense entries`} />
          <StatCard label="Outstanding debts" value={money(totalDebt)} icon={Receipt} color="orange" note={`${customers.filter(c => c.debt > 0).length} customers owe`} />
          <StatCard label="Inventory items" value={String(products.length)} icon={Package} color="purple" note={`${lowStock} items running low`} />
        </section>

        <section className="dashboard-grid">
          <div className="panel sales-panel">
            <div className="panel-heading">
              <div>
                <h3>Sales overview</h3>
                <p>Your recorded transaction performance</p>
              </div>
              <span className="status completed">Workspace records</span>
            </div>

            <div className="chart-summary">
              <strong>{money(totalSales)}</strong>
              <span className="trend positive">
                <TrendingUp size={15} /> Recorded sales
              </span>
            </div>

            <p className="chart-label">Total recorded sales</p>

            {isLoadingRecords ? (
              <EmptyState title="Loading your records" description="Getting your latest business activity." />
            ) : sales.length === 0 ? (
              <EmptyState
                title="Your sales overview starts here"
                description="Record your first sale to begin seeing your business activity."
              />
            ) : (
              <div className="report-list">
                <div><span>Recorded transactions</span><strong>{sales.length}</strong></div>
                <div><span>Average transaction</span><strong>{money(Math.round(totalSales / sales.length))}</strong></div>
                <div><span>Completed transactions</span><strong>{sales.filter(s => s.status === 'Completed').length}</strong></div>
              </div>
            )}
          </div>

          <div className="panel assistant-panel">
            <div className="assistant-heading">
              <div className="assistant-icon"><Bot size={21} /></div>
              <div>
                <h3>Market AI</h3>
                <p><i /> Workspace assistant</p>
              </div>
              <Sparkles size={17} />
            </div>

            <div className="ai-greeting">
              <span>BUSINESS SNAPSHOT</span>
              <h3>Your business at a glance.</h3>
              <p>
                You have {sales.length} sales recorded, {products.length} products
                in inventory and {money(totalDebt)} in outstanding customer debts.
              </p>
            </div>

            <div className="ai-insight">
              <div><Sparkles size={17} /><strong>Workspace update</strong></div>
              <p>
                {hasRecords
                  ? 'Your workspace summary reflects the records currently available.'
                  : 'Your workspace is ready. Start by recording a sale, adding inventory or registering a customer.'}
              </p>
            </div>

            <button
              className="text-button"
              style={{ marginTop: 15 }}
              onClick={() => navigate('AI Assistant')}
            >
              Open Market AI <ArrowUpRight size={15} />
            </button>
          </div>
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div>
              <h3>Recent transactions</h3>
              <p>Your latest recorded sales</p>
            </div>

            <button className="text-button" onClick={() => navigate('Sales')}>
              View all <ArrowUpRight size={15} />
            </button>
          </div>

          {sales.length === 0 ? (
            <EmptyState
              title="No transactions yet"
              description="Your recorded sales will appear here when you make your first entry."
            />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>PRODUCT / SERVICE</th>
                    <th>CUSTOMER</th>
                    <th>TIME</th>
                    <th>AMOUNT</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.slice(0, 5).map(sale => (
                    <tr key={sale.id}>
                      <td>
                        <div className="product-cell">
                          <div className="product-icon"><ShoppingCart size={16} /></div>
                          <strong>{sale.product}</strong>
                        </div>
                      </td>
                      <td>{sale.customer}</td>
                      <td>
                        <span className="time-cell">
                          <Clock3 size={14} />{sale.time}
                        </span>
                      </td>
                      <td className="amount-cell">{money(sale.amount)}</td>
                      <td>
                        <span className={`status ${sale.status.toLowerCase()}`}>
                          {sale.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderSales() {
    return (
      <>
        <PageHeader title="Sales management" description="Record and track every transaction in your business." action="Record sale" onAction={openSaleModal} />

        <section className="metrics-grid">
          <StatCard label="Total recorded sales" value={money(totalSales)} icon={ShoppingCart} color="green" note={`${sales.length} transactions`} />
          <StatCard label="Completed sales" value={String(sales.filter(s => s.status === 'Completed').length)} icon={CheckCircle2} color="blue" note="Completed transactions" />
          <StatCard label="Pending sales" value={String(sales.filter(s => s.status === 'Pending').length)} icon={Clock3} color="orange" note="Awaiting completion" />
          <StatCard label="Average transaction" value={money(sales.length ? Math.round(totalSales / sales.length) : 0)} icon={CircleDollarSign} color="purple" note="Average sale value" />
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div><h3>All transactions</h3><p>Sales recorded in this workspace</p></div>
            <button className="text-button" onClick={openSaleModal}><Plus size={15} /> New sale</button>
          </div>

          {sales.length === 0 ? (
            <EmptyState title="No sales yet" description="Record your first sale to get started." />
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>PRODUCT</th>
                    <th>CUSTOMER</th>
                    <th>TIME</th>
                    <th>AMOUNT</th>
                    <th>STATUS</th>
                    <th>RECEIPT</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map(s => (
                    <tr key={s.id}>
                      <td><strong>{s.product}</strong></td>
                      <td>{s.customer}</td>
                      <td>{s.time}</td>
                      <td className="amount-cell">{money(s.amount)}</td>
                      <td>
                        <span className={`status ${s.status.toLowerCase()}`}>
                          {s.status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => printReceipt(s)}
                          title="Print this sale's receipt"
                        >
                          <Printer size={15} /> Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderInventory() {
    const filtered = products.filter(p =>
      p.name.toLowerCase().includes(search.toLowerCase())
    );

    return (
      <>
        <PageHeader title="Inventory" description="Manage your products, quantities and stock levels." action="Add product" onAction={() => setModal('product')} />

        <section className="metrics-grid">
          <StatCard label="Products" value={String(products.length)} icon={Package} color="green" note="Products in catalogue" />
          <StatCard label="Low stock" value={String(lowStock)} icon={AlertTriangle} color="orange" note="10 units or fewer" />
          <StatCard label="Total units" value={String(products.reduce((s, p) => s + p.stock, 0))} icon={Store} color="blue" note="Units in stock" />
          <StatCard label="Stock value" value={money(products.reduce((s, p) => s + p.stock * p.price, 0))} icon={Wallet} color="purple" note="Based on selling prices" />
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div><h3>Product catalogue</h3><p>Keep track of your business stock</p></div>
            <input className="table-search" placeholder="Search products..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title={products.length === 0 ? 'No products yet' : 'No matching products'}
              description={
                products.length === 0
                  ? 'Add your first product to start building your inventory.'
                  : 'Try another search to find a product.'
              }
            />
          ) : (
            <div className="table-scroll">
              <table>
                <thead><tr><th>PRODUCT</th><th>CATEGORY</th><th>SELLING PRICE</th><th>QUANTITY</th><th>STOCK STATUS</th></tr></thead>
                <tbody>
                  {filtered.map(p => (
                    <tr key={p.id}>
                      <td><strong>{p.name}</strong></td>
                      <td>{p.category}</td>
                      <td className="amount-cell">{money(p.price)}</td>
                      <td>{p.stock} units</td>
                      <td><span className={`status ${p.stock <= 10 ? 'pending' : 'completed'}`}>{p.stock <= 10 ? 'Low stock' : 'In stock'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderCustomers() {
    return (
      <>
        <PageHeader title="Customers" description="Build stronger customer relationships and track outstanding debts." action="Add customer" onAction={() => setModal('customer')} />

        <section className="metrics-grid">
          <StatCard label="Total customers" value={String(customers.length)} icon={Users} color="green" note="Registered customers" />
          <StatCard label="Outstanding debt" value={money(totalDebt)} icon={Receipt} color="orange" note="Total customer balances" />
          <StatCard label="Customers owing" value={String(customers.filter(c => c.debt > 0).length)} icon={Clock3} color="blue" note="Require follow-up" />
          <StatCard label="Debt-free customers" value={String(customers.filter(c => c.debt === 0).length)} icon={CheckCircle2} color="purple" note="No outstanding balance" />
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div><h3>Customer directory</h3><p>Your registered customers and balances</p></div>
          </div>

          {customers.length === 0 ? (
            <EmptyState title="No customers yet" description="Add your first customer to build your customer directory." />
          ) : (
            <div className="table-scroll">
              <table>
                <thead><tr><th>CUSTOMER</th><th>PHONE NUMBER</th><th>OUTSTANDING DEBT</th><th>STATUS</th></tr></thead>
                <tbody>
                  {customers.map(c => (
                    <tr key={c.id}>
                      <td>
                        <div className="product-cell">
                          <div className="product-icon"><Users size={16} /></div>
                          <strong>{c.name}</strong>
                        </div>
                      </td>
                      <td>{c.phone}</td>
                      <td className="amount-cell">{money(c.debt)}</td>
                      <td><span className={`status ${c.debt > 0 ? 'pending' : 'completed'}`}>{c.debt > 0 ? 'Owes money' : 'Clear'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderExpenses() {
    return (
      <>
        <PageHeader title="Expenses" description="Understand where your business money goes." action="Add expense" onAction={() => setModal('expense')} />

        <section className="metrics-grid">
          <StatCard label="Total expenses" value={money(totalExpenses)} icon={Wallet} color="orange" note={`${expenses.length} recorded entries`} />
          <StatCard label="Total sales" value={money(totalSales)} icon={ShoppingCart} color="green" note="Recorded sales" />
          <StatCard label="Sales less expenses" value={money(totalSales - totalExpenses)} icon={TrendingUp} color="blue" note="Before other costs and adjustments" />
          <StatCard label="Expense entries" value={String(expenses.length)} icon={FileText} color="purple" note="Recorded expenses" />
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div><h3>Expense history</h3><p>Track your operating costs</p></div>
            <button className="text-button" onClick={() => setModal('expense')}><Plus size={15} /> Add expense</button>
          </div>

          {expenses.length === 0 ? (
            <EmptyState title="No expenses yet" description="Record your first business expense to start tracking your costs." />
          ) : (
            <div className="table-scroll">
              <table>
                <thead><tr><th>DESCRIPTION</th><th>CATEGORY</th><th>AMOUNT</th></tr></thead>
                <tbody>
                  {expenses.map(e => (
                    <tr key={e.id}>
                      <td><strong>{e.description}</strong></td>
                      <td>{e.category}</td>
                      <td className="amount-cell">{money(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  async function downloadReport(format: 'pdf' | 'excel') {
    try {
      const response = await fetch(`${API_URL}/business/report/${format}?start=${encodeURIComponent(reportStart)}&end=${encodeURIComponent(reportEnd + 'T23:59:59.999')}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Report download failed.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `market-os-report.${format === 'pdf' ? 'pdf' : 'xlsx'}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Download failed.');
    }
  }

  function renderReports() {
    const startDate = new Date(reportStart + 'T00:00:00');
    const endDate = new Date(reportEnd + 'T23:59:59.999');

    const reportSales = sales.filter(sale => {
      const date = new Date(sale.createdAt);
      return date >= startDate && date <= endDate;
    });

    const reportExpenses = expenses.filter(expense => {
      const date = new Date(expense.createdAt);
      return date >= startDate && date <= endDate;
    });

    const reportRevenue = reportSales.reduce((sum, sale) => sum + sale.amount, 0);
    const reportExpenseTotal = reportExpenses.reduce((sum, expense) => sum + expense.amount, 0);

    return (
      <>
        <PageHeader title="Business reports" description="A clearer picture of your business performance." action="Download PDF" onAction={() => downloadReport('pdf')} />

        <div className="report-actions">
          <select
            defaultValue="custom"
            onChange={event => {
              const today = new Date();
              const end = today.toISOString().slice(0, 10);
              const start = new Date(today);

              if (event.target.value === 'daily') {
                setReportStart(end);
                setReportEnd(end);
              } else if (event.target.value === 'weekly') {
                start.setDate(today.getDate() - 6);
                setReportStart(start.toISOString().slice(0, 10));
                setReportEnd(end);
              } else if (event.target.value === 'monthly') {
                start.setDate(1);
                setReportStart(start.toISOString().slice(0, 10));
                setReportEnd(end);
              }
            }}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="custom">Custom date range</option>
          </select>
          <label>From <input type="date" value={reportStart} onChange={event => setReportStart(event.target.value)} /></label>
          <label>To <input type="date" value={reportEnd} onChange={event => setReportEnd(event.target.value)} /></label>
          <button onClick={() => downloadReport('pdf')}>Download PDF</button>
          <button onClick={() => downloadReport('excel')}>Download Excel</button>
        </div>

        <section className="metrics-grid">
          <StatCard label="Recorded revenue" value={money(reportRevenue)} icon={TrendingUp} color="green" note={`${reportSales.length} sales in selected period`} />
          <StatCard label="Recorded expenses" value={money(reportExpenseTotal)} icon={Wallet} color="orange" note={`${reportExpenses.length} expenses in selected period`} />
          <StatCard label="Sales less expenses" value={money(reportRevenue - reportExpenseTotal)} icon={ChartNoAxesCombined} color="blue" note="Not net accounting profit" />
          <StatCard label="Outstanding debt" value={money(totalDebt)} icon={Receipt} color="purple" note="Customer balances" />
        </section>

        <section className="panel transactions-panel">
          <div className="panel-heading">
            <div><h3>Business summary</h3><p>Based on records currently available in this workspace</p></div>
            <CalendarDays size={20} />
          </div>

          <div className="report-list">
            <div><span>Sales transactions</span><strong>{reportSales.length}</strong></div>
            <div><span>Products in inventory</span><strong>{products.length}</strong></div>
            <div><span>Registered customers</span><strong>{customers.length}</strong></div>
            <div><span>Expense entries</span><strong>{reportExpenses.length}</strong></div>
            <div><span>Low-stock products</span><strong>{lowStock}</strong></div>
          </div>

          <p className="report-disclaimer">
            These figures reflect records currently loaded in this workspace. They may not include historical transactions or other accounting adjustments.
          </p>
        </section>
      </>
    );
  }
  function renderAI() {
    return (
      <>
        <PageHeader
          title="Market AI assistant"
          description="Ask questions about the business records in your workspace."
          action="Clear conversation"
          onAction={() => setMessages([
            {
              role: 'ai',
              text: 'Conversation cleared. What would you like to know about your workspace records?'
            }
          ])}
        />

        <section className="panel chat-panel">
          <div className="assistant-heading">
            <div className="assistant-icon"><Bot size={23} /></div>
            <div><h3>Market AI</h3><p><i /> Workspace data assistant</p></div>
            <Sparkles size={18} />
          </div>

          <div className="chat-messages">
            {messages.map((m, i) => (
              <div key={i} className={`chat-message ${m.role}`}>
                <div className="chat-avatar">{m.role === 'ai' ? <Bot size={17} /> : userInitials}</div>
                <div className="chat-bubble">{m.text}</div>
              </div>
            ))}
          </div>

          <div className="ai-chat large-chat">
            <input
              value={chat}
              onChange={e => setChat(e.target.value)}
              placeholder="Ask: How much did I make? Which products are low?"
              onKeyDown={e => e.key === 'Enter' && sendMessage()}
            />
            <button onClick={sendMessage}><Send size={17} /></button>
          </div>

          <div className="ai-suggestions">
            <button onClick={() => setChat('How much did I make?')}>How much did I make?</button>
            <button onClick={() => setChat('Show my outstanding debts')}>Outstanding debts</button>
            <button onClick={() => setChat('Which products are low in stock?')}>Low stock</button>
          </div>

          <p className="chat-disclaimer">
            Answers are calculated from records currently loaded in this workspace. An external AI service is not yet connected.
          </p>
        </section>
      </>
    );
  }

  function renderSettings() {
    return (
      <>
        <PageHeader
          title="Business settings"
          description="Manage your Market OS workspace preferences."
          action="Save settings"
          onAction={() => window.alert('Settings will be connected to your business profile in a later milestone.')}
        />

        <section className="panel settings-panel">
          <div className="settings-section">
            <div className="settings-icon"><Store size={20} /></div>
            <div><h3>Business profile</h3><p>Manage your business identity and information.</p></div>
          </div>

          <label>Business name<input defaultValue={businessName} /></label>
          <label>Business type<select defaultValue="Retail"><option>Retail</option><option>Wholesale</option><option>Distribution</option><option>Food processing</option><option>Other</option></select></label>
          <label>Preferred currency<select defaultValue="NGN"><option value="NGN">Nigerian Naira (₦)</option><option value="USD">US Dollar ($)</option></select></label>

          <div className="settings-section second-settings">
            <div className="settings-icon"><MessageCircle size={20} /></div>
            <div><h3>Language preferences</h3><p>Multilingual business support is part of the Market OS roadmap.</p></div>
          </div>

          <label>Interface language<select defaultValue="English"><option>English</option><option>Yoruba</option><option>Igbo</option><option>Hausa</option><option>Nigerian Pidgin</option></select></label>
        </section>
      </>
    );
  }

  const pageContent = {
    Overview: renderOverview,
    Sales: renderSales,
    Inventory: renderInventory,
    Customers: renderCustomers,
    Expenses: renderExpenses,
    Reports: renderReports,
    'AI Assistant': renderAI,
    Settings: renderSettings,
  }[active]();

  return (
    <>
      {/* PREMIUM A4 PRINT STYLES */}

      <style>{`
        .receipt-print-area {
          display: none;
        }

        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }

          html,
          body {
            width: 210mm !important;
            height: 297mm !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body * {
            visibility: hidden !important;
          }

          .receipt-print-area,
          .receipt-print-area * {
            visibility: visible !important;
          }

          .receipt-print-area {
            display: flex !important;
            flex-direction: column !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 210mm !important;
            height: 297mm !important;
            box-sizing: border-box !important;
            padding: 15mm 17mm !important;
            margin: 0 !important;
            overflow: hidden !important;
            background: #fff !important;
            color: #17211d !important;
            font-family: Arial, Helvetica, sans-serif !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .receipt-print-area * {
            box-sizing: border-box !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div className="app-shell">
        {menuOpen && (
          <div className="mobile-overlay" onClick={() => setMenuOpen(false)} />
        )}

        <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
          <div className="brand">
            <div className="brand-symbol">M</div>
            <div>
              <h2>market<span>OS</span></h2>
              <small>BUSINESS OPERATING SYSTEM</small>
            </div>
            <button
              className="mobile-close"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation"
            >
              <X />
            </button>
          </div>

          <div className="business-switch">
            <div className="business-avatar">
              {businessLogo ? (
                <img
                  src={businessLogo}
                  alt={`${businessName} logo`}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '50%',
                  }}
                />
              ) : (
                businessName.charAt(0).toUpperCase()
              )}
            </div>
            <div className="business-info">
              <strong>{businessName}</strong>
              <small>{businessRole}</small>
            </div>
            <ChevronDown size={17} />
          </div>

          <p className="nav-caption">WORKSPACE</p>

          <nav className="navigation">
            {navigation.map(item => {
              const Icon = item.icon;

              return (
                <button
                  key={item.label}
                  className={`nav-item ${active === item.label ? 'active' : ''}`}
                  onClick={() => navigate(item.label)}
                >
                  <Icon size={19} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <p className="nav-caption tools-caption">INTELLIGENCE</p>

          <button
            className={`nav-item ai-nav ${active === 'AI Assistant' ? 'active' : ''}`}
            onClick={() => navigate('AI Assistant')}
          >
            <Bot size={19} />
            <span>AI Assistant</span>
            <span className="new-tag">NEW</span>
          </button>

          <div className="sidebar-bottom">
            <button
              className={`nav-item ${active === 'Settings' ? 'active' : ''}`}
              onClick={() => navigate('Settings')}
            >
              <Settings size={19} />
              <span>Settings</span>
            </button>

            <div className="plan-card">
              <Sparkles size={18} />
              <strong>Your business, smarter.</strong>
              <p>Unlock more insights with Market OS.</p>
              <button onClick={() => navigate('AI Assistant')}>
                Explore features <ArrowUpRight size={14} />
              </button>
            </div>

            <div className="profile">
              <div className="profile-avatar">{userInitials}</div>
              <div className="profile-details">
                <strong>{currentUser.fullName || 'User'}</strong>
                <small>{currentUser.email || 'Business owner'}</small>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-logout"
              onClick={handleLogout}
              disabled={isLoggingOut}
            >
              <LogOut size={17} />
              <span>{isLoggingOut ? 'Signing out...' : 'Sign out of Market OS'}</span>
            </button>
          </div>
        </aside>

        <main className="main-area">
          <header className="topbar">
            <div className="topbar-left">
              <button
                className="menu-toggle"
                onClick={() => setMenuOpen(true)}
                aria-label="Open navigation"
              >
                <Menu />
              </button>

              <div className="breadcrumb">
                Workspace <span>/</span> <strong>{active}</strong>
              </div>
            </div>

            <div className="topbar-actions">
              <div className="search-button">
                <Search size={18} />
                <input
                  placeholder="Search this page..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>

              <button className="icon-button notification" aria-label="Notifications">
                <Bell size={19} /><i />
              </button>

              <button
                type="button"
                className="top-signout"
                onClick={handleLogout}
                disabled={isLoggingOut}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={17} />
                <span>{isLoggingOut ? 'Signing out...' : 'Sign out'}</span>
              </button>

              <div className="top-profile">{userInitials}</div>
            </div>
          </header>

          <div className="page-content">
            {recordError && (
              <div className="record-error" role="alert">
                {recordError}
                <button onClick={() => setRecordError('')} aria-label="Dismiss error">
                  <X size={16} />
                </button>
              </div>
            )}

            {isLoadingRecords && (
              <p className="record-loading">Loading your saved business records...</p>
            )}

            {pageContent}

            <footer className="footer">
              <span>© 2026 Market OS. Built for African businesses.</span>
              <span>Made for growth <span className="footer-heart">♥</span></span>
            </footer>
          </div>
        </main>

        {/* MOBILE BOTTOM NAVIGATION */}
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          <button
            type="button"
            className={`mobile-nav-item ${active === 'Overview' ? 'active' : ''}`}
            onClick={() => navigate('Overview')}
          >
            <LayoutDashboard size={20} />
            <span>Home</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${active === 'Sales' ? 'active' : ''}`}
            onClick={() => navigate('Sales')}
          >
            <ShoppingCart size={20} />
            <span>Sales</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item mobile-ai-nav ${active === 'AI Assistant' ? 'active' : ''}`}
            onClick={() => navigate('AI Assistant')}
          >
            <span className="mobile-ai-icon">
              <Sparkles size={23} />
            </span>
            <span>Market AI</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${active === 'Inventory' ? 'active' : ''}`}
            onClick={() => navigate('Inventory')}
          >
            <Package size={20} />
            <span>Stock</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${active === 'Customers' ? 'active' : ''}`}
            onClick={() => navigate('Customers')}
          >
            <Users size={20} />
            <span>Customers</span>
          </button>
        </nav>

        {modal && (
          <div className="modal-overlay" onClick={() => !isSavingRecord && setModal(null)}>
            <div className="modal-card" onClick={e => e.stopPropagation()}>
              <div className="modal-heading">
                <div>
                  <p className="eyebrow">MARKET OS / WORKSPACE</p>
                  <h2>
                    {modal === 'sale' ? 'Record a sale' :
                      modal === 'product' ? 'Add a product' :
                        modal === 'customer' ? 'Add a customer' : 'Record an expense'}
                  </h2>
                </div>

                <button
                  className="modal-close"
                  onClick={() => !isSavingRecord && setModal(null)}
                  disabled={isSavingRecord}
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={async e => {
                e.preventDefault();
                const form = e.currentTarget;

                if (isSavingRecord) return;

                if (modal === 'sale') await addSale(form);
                if (modal === 'product') await addProduct(form);
                if (modal === 'customer') await addCustomer(form);
                if (modal === 'expense') await addExpense(form);
              }}>
                {modal === 'sale' && (
                  <>
                    <label>
                      Add products
                      <select
                        value=""
                        onChange={e => {
                          if (e.target.value) {
                            addProductToSale(e.target.value);
                          }
                        }}
                      >
                        <option value="">Select a product to add</option>
                        {products.map(product => (
                          <option
                            key={product.id}
                            value={product.id}
                            disabled={product.stock <= 0}
                          >
                            {product.name} — {money(product.price)} ({product.stock} available)
                          </option>
                        ))}
                      </select>
                    </label>

                    {products.length === 0 && (
                      <p className="record-error">
                        You need to add products to your inventory before recording a sale.
                      </p>
                    )}

                    <div className="sale-cart">
                      {saleCart.length === 0 ? (
                        <div className="empty-state">
                          <ShoppingCart size={26} />
                          <h3>No products added</h3>
                          <p>Select products above to build this sale.</p>
                        </div>
                      ) : (
                        saleCart.map(item => {
                          const product = products.find(
                            p => p.id === item.productId
                          );

                          if (!product) return null;

                          return (
                            <div className="sale-cart-item" key={item.productId}>
                              <div className="sale-cart-product">
                                <strong>{product.name}</strong>
                                <span>{money(product.price)} per unit</span>
                              </div>

                              <div className="sale-cart-controls">
                                <label>
                                  Qty
                                  <input
                                    type="number"
                                    min="1"
                                    step="1"
                                    max={product.stock}
                                    value={item.quantity}
                                    onFocus={e => e.currentTarget.select()}
                                    onChange={e =>
                                      updateSaleQuantity(
                                        item.productId,
                                        Number(e.target.value)
                                      )
                                    }
                                  />
                                </label>

                                <strong className="sale-line-total">
                                  {money(product.price * item.quantity)}
                                </strong>

                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() => removeSaleProduct(item.productId)}
                                >
                                  <X size={15} /> Remove
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="sale-cart-total">
                      <span>{saleCart.length} product types</span>
                      <div>
                        <small>Grand total</small>
                        <strong>{money(saleSubtotal)}</strong>
                      </div>
                    </div>

                    <label>
                      Customer name
                      <input
                        name="customer"
                        placeholder="Walk-in customer"
                      />
                    </label>
                  </>
                )}

                {modal === 'product' && (
                  <>
                    <label>Product name<input name="name" placeholder="e.g. Rice – 50kg" required /></label>
                    <label>Category<input name="category" placeholder="e.g. Grains" required /></label>
                    <label>Selling price (₦)<input name="price" type="number" min="0" required /></label>
                    <label>Opening stock (units)<input name="stock" type="number" min="0" step="1" required /></label>
                  </>
                )}

                {modal === 'customer' && (
                  <>
                    <label>Customer name<input name="name" placeholder="Customer or business name" required /></label>
                    <label>Phone number<input name="phone" placeholder="080..." required /></label>
                    <label>Outstanding debt (₦)<input name="debt" type="number" min="0" defaultValue="0" /></label>
                  </>
                )}

                {modal === 'expense' && (
                  <>
                    <label>Description<input name="description" placeholder="e.g. Transportation" required /></label>
                    <label>Category<select name="category"><option>Logistics</option><option>Utilities</option><option>Supplies</option><option>Rent</option><option>Staff</option><option>Other</option></select></label>
                    <label>Amount (₦)<input name="amount" type="number" min="1" required /></label>
                  </>
                )}

                <div className="modal-actions">
                  <button
                    type="button"
                    className="cancel-button"
                    onClick={() => {
                      if (!isSavingRecord) {
                        setModal(null);
                        setSaleCart([]);
                      }
                    }}
                    disabled={isSavingRecord}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={
                      isSavingRecord ||
                      (modal === 'sale' && saleCart.length === 0)
                    }
                  >
                    <Plus size={16} />
                    {isSavingRecord
                      ? 'Saving...'
                      : modal === 'sale'
                        ? 'Complete sale'
                        : 'Save record'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* PREMIUM A4 BUSINESS RECEIPT */}

      {selectedReceipt && (
        <section className="receipt-print-area">

          {/* COMPANY BRAND HEADER */}

          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 22,
            borderBottom: '3px solid #008751',
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
            }}>
              {businessLogo ? (
                <img
                  src={businessLogo}
                  alt={`${businessName} logo`}
                  style={{
                    width: 82,
                    height: 82,
                    objectFit: 'cover',
                    borderRadius: '50%',
                  }}
                />
              ) : (
                <div style={{
                  width: 82,
                  height: 82,
                  borderRadius: '50%',
                  background: '#008751',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 34,
                  fontWeight: 800,
                }}>
                  {businessName.charAt(0).toUpperCase()}
                </div>
              )}

              <div>
                <h1 style={{
                  fontSize: 25,
                  fontWeight: 800,
                  margin: 0,
                  letterSpacing: '-0.8px',
                  color: '#14251c',
                }}>
                  {businessName}
                </h1>

                <p style={{
                  fontSize: 11,
                  color: '#64736b',
                  margin: '7px 0 0',
                  letterSpacing: 1.5,
                  textTransform: 'uppercase',
                }}>
                  Official Business Receipt
                </p>

                {business?.address && (
                  <p style={{
                    fontSize: 11,
                    color: '#64736b',
                    margin: '8px 0 0',
                  }}>
                    {business.address}
                  </p>
                )}

                {business?.phone && (
                  <p style={{
                    fontSize: 11,
                    color: '#64736b',
                    margin: '4px 0 0',
                  }}>
                    {business.phone}
                  </p>
                )}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{
                fontSize: 11,
                color: '#008751',
                fontWeight: 700,
                letterSpacing: 2,
              }}>
                MARKET OS
              </div>
              <div style={{
                fontSize: 10,
                color: '#89958e',
                marginTop: 7,
              }}>
                SALES DOCUMENT
              </div>
            </div>
          </div>

          {/* RECEIPT TITLE */}

          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 32,
            marginBottom: 25,
          }}>
            <div>
              <h2 style={{
                fontSize: 30,
                margin: 0,
                fontWeight: 800,
                letterSpacing: -1,
                color: '#14251c',
              }}>
                SALES RECEIPT
              </h2>
              <p style={{
                color: '#89958e',
                fontSize: 11,
                margin: '8px 0 0',
              }}>
                Thank you for doing business with us.
              </p>
            </div>

            <div style={{
              background: '#eaf5ef',
              color: '#008751',
              padding: '10px 18px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 1,
            }}>
              {selectedReceipt.status.toUpperCase()}
            </div>
          </div>

          {/* TRANSACTION INFORMATION */}

          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 20,
            padding: '20px 22px',
            background: '#f6f9f7',
            border: '1px solid #e6ece8',
            borderRadius: 8,
          }}>
            <div>
              <p style={{
                fontSize: 10,
                color: '#89958e',
                margin: '0 0 8px',
                fontWeight: 700,
                letterSpacing: 1,
              }}>
                RECEIPT NUMBER
              </p>
              <p style={{
                fontSize: 14,
                fontWeight: 700,
                margin: 0,
                color: '#17211d',
              }}>
                #{selectedReceipt.id.slice(-8).toUpperCase()}
              </p>
            </div>

            <div>
              <p style={{
                fontSize: 10,
                color: '#89958e',
                margin: '0 0 8px',
                fontWeight: 700,
                letterSpacing: 1,
              }}>
                DATE AND TIME
              </p>
              <p style={{
                fontSize: 14,
                fontWeight: 700,
                margin: 0,
                color: '#17211d',
              }}>
                {formatReceiptDate(selectedReceipt.createdAt)}
              </p>
            </div>
          </div>

          {/* CUSTOMER INFORMATION */}

          <div style={{ marginTop: 30 }}>
            <p style={{
              fontSize: 10,
              color: '#89958e',
              fontWeight: 700,
              letterSpacing: 1,
              margin: '0 0 8px',
            }}>
              BILLED TO
            </p>
            <p style={{
              fontSize: 17,
              fontWeight: 700,
              margin: 0,
              color: '#17211d',
            }}>
              {selectedReceipt.customer || 'Walk-in Customer'}
            </p>
          </div>

          {/* ITEMISED PURCHASE DETAILS */}

          <div style={{ marginTop: 35 }}>
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
            }}>
              <thead>
                <tr style={{
                  background: '#14251c',
                  color: '#fff',
                }}>
                  <th style={{
                    padding: '15px 14px',
                    textAlign: 'left',
                    fontSize: 11,
                    letterSpacing: 1,
                  }}>
                    DESCRIPTION
                  </th>
                  <th style={{
                    padding: '15px 8px',
                    textAlign: 'center',
                    fontSize: 11,
                    letterSpacing: 1,
                  }}>
                    QTY
                  </th>
                  <th style={{
                    padding: '15px 8px',
                    textAlign: 'right',
                    fontSize: 11,
                    letterSpacing: 1,
                  }}>
                    UNIT PRICE
                  </th>
                  <th style={{
                    padding: '15px 14px',
                    textAlign: 'right',
                    fontSize: 11,
                    letterSpacing: 1,
                  }}>
                    TOTAL
                  </th>
                </tr>
              </thead>

              <tbody>
                {(selectedReceipt.items?.length
                  ? selectedReceipt.items
                  : [{
                      productName: selectedReceipt.product,
                      quantity: 1,
                      unitPrice: selectedReceipt.amount,
                      lineTotal: selectedReceipt.amount,
                    }]
                ).map((item, index) => (
                  <tr key={item.id ?? index}>
                    <td style={{
                      padding: '17px 14px',
                      borderBottom: '1px solid #e6ece8',
                      fontSize: 13,
                      fontWeight: 600,
                      color: '#17211d',
                    }}>
                      {item.productName}
                    </td>

                    <td style={{
                      padding: '17px 8px',
                      borderBottom: '1px solid #e6ece8',
                      textAlign: 'center',
                      fontSize: 13,
                      color: '#17211d',
                    }}>
                      {item.quantity}
                    </td>

                    <td style={{
                      padding: '17px 8px',
                      borderBottom: '1px solid #e6ece8',
                      textAlign: 'right',
                      fontSize: 13,
                      color: '#17211d',
                    }}>
                      {money(item.unitPrice)}
                    </td>

                    <td style={{
                      padding: '17px 14px',
                      borderBottom: '1px solid #e6ece8',
                      textAlign: 'right',
                      fontSize: 13,
                      fontWeight: 700,
                      color: '#17211d',
                    }}>
                      {money(item.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* TOTAL AMOUNT */}

          <div style={{
            marginTop: 30,
            marginLeft: 'auto',
            width: '55%',
            padding: '20px 22px',
            background: '#f6f9f7',
            borderRadius: 8,
            border: '1px solid #e6ece8',
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <span style={{
                fontSize: 12,
                color: '#64736b',
                fontWeight: 700,
                letterSpacing: 1,
              }}>
                TOTAL
              </span>

              <span style={{
                fontSize: 24,
                color: '#008751',
                fontWeight: 800,
              }}>
                {money(selectedReceipt.amount)}
              </span>
            </div>
          </div>

          {/* PAYMENT STATUS */}

          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: 22,
            paddingBottom: 20,
            borderBottom: '1px solid #e6ece8',
          }}>
            <span style={{
              fontSize: 11,
              color: '#64736b',
              fontWeight: 600,
            }}>
              PAYMENT STATUS
            </span>

            <strong style={{
              fontSize: 12,
              color: '#008751',
            }}>
              {selectedReceipt.status.toUpperCase()}
            </strong>
          </div>

          {/* RECEIPT FOOTER */}

          <div style={{
            marginTop: 'auto',
            paddingTop: 25,
            borderTop: '1px solid #e6ece8',
            textAlign: 'center',
          }}>
            <div style={{
              width: 45,
              height: 3,
              background: '#008751',
              margin: '0 auto 16px',
            }} />

            <h3 style={{
              fontSize: 19,
              color: '#14251c',
              margin: '0 0 8px',
              fontWeight: 800,
            }}>
              Thank You!
            </h3>

            <p style={{
              fontSize: 11,
              color: '#64736b',
              margin: '0 0 15px',
            }}>
              We appreciate your business and look forward to serving you again.
            </p>

            <p style={{
              fontSize: 9,
              color: '#a0aaa4',
              letterSpacing: 1,
              margin: 0,
            }}>
              POWERED BY MARKET OS
            </p>
          </div>
        </section>
      )}
    </>
  );
}

export default App;


