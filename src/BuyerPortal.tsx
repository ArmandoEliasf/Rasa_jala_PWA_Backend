import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, CalendarDays, CircleHelp, Leaf, LogOut, Moon, Package, ShieldCheck, ShoppingBasket, Sun, UserRound } from 'lucide-react'
import { supabase } from './lib/supabase'
import { getOfflineDataset, isNetworkError, onOfflineSyncComplete, saveOfflineDataset } from './lib/offline'
import type { Profile } from './types'

type Row = Record<string, unknown>
type CartLine = { producto_publicado_id: string; cantidad: number }

const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0)
const dateTime = (value: unknown) => value ? new Date(String(value)).toLocaleString('es-MX') : '—'
const title = (value: string) => value.replaceAll('_', ' ').replace(/^\w/, (c) => c.toLocaleUpperCase())

const cartKey = (userId: string) => `buyer-cart:${userId}`

export function BuyerPortal({ profile, dark, toggleTheme, onSignOut }: { profile: Profile; dark: boolean; toggleTheme: () => void; onSignOut: () => Promise<void> }) {
  const [products, setProducts] = useState<Row[]>([])
  const [cart, setCart] = useState<CartLine[]>([])
  const [orders, setOrders] = useState<Row[]>([])
  const [orderTotals, setOrderTotals] = useState<Record<string, number>>({})
  const [orderPeople, setOrderPeople] = useState<Record<string, string>>({})
  const [selectedOrder, setSelectedOrder] = useState('')
  const [orderDetails, setOrderDetails] = useState<Row[]>([])
  const [orderHistory, setOrderHistory] = useState<Row[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('todos')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    const unsubscribe = onOfflineSyncComplete(() => setReload((v) => v + 1))
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); unsubscribe() }
  }, [])

  useEffect(() => {
    if (!supabase) return
    let live = true
    setLoading(true); setError('')
    void (async () => {
      const [cachedProducts, cachedOrders, cachedTotals, cachedPeople, cachedCart] = await Promise.all([
        getOfflineDataset<Row[]>(profile.id, 'buyer-products'),
        getOfflineDataset<Row[]>(profile.id, 'buyer-orders'),
        getOfflineDataset<{ pedido_id: string; total: number }[]>(profile.id, 'buyer-order-totals'),
        getOfflineDataset<Record<string, string>>(profile.id, 'buyer-order-people'),
        getOfflineDataset<CartLine[]>(profile.id, cartKey(profile.id)),
      ])
      if (!live) return
      if (cachedProducts) setProducts(cachedProducts)
      if (cachedOrders) setOrders(cachedOrders)
      if (cachedTotals) setOrderTotals(Object.fromEntries(cachedTotals.map((i) => [i.pedido_id, Number(i.total)])))
      if (cachedPeople) setOrderPeople(cachedPeople)
      if (cachedCart) setCart(cachedCart)
      if (!navigator.onLine) { setLoading(false); return }
      const [pubResult, prodResult, ordResult, totResult, peopResult] = await Promise.all([
        supabase.from('publicaciones_semanales').select('*').eq('estado', 'publicada').order('fecha_publicacion', { ascending: false }).limit(200),
        supabase.from('productos_publicados').select('*').eq('activo', true).limit(500),
        supabase.from('pedidos').select('*').eq('comprador_id', profile.id).order('creado_en', { ascending: false }).limit(300),
        supabase.from('totales_pedido').select('pedido_id,total'),
        supabase.from('perfiles').select('id,nombres,apellido_paterno'),
      ])
      if (!live) return
      if (pubResult.error && !isNetworkError(pubResult.error)) setError(pubResult.error.message)
      if (prodResult.error && !isNetworkError(prodResult.error)) setError(prodResult.error.message)
      const publications = (pubResult.data ?? []) as Row[]
      const published = (prodResult.data ?? []) as Row[]
      const profiles = (peopResult.data ?? []) as Row[]
      const peopleMap = Object.fromEntries(profiles.map((p) => [String(p.id), `${p.nombres} ${p.apellido_paterno}`]))
      const productsWithFarm = published.map((p) => {
        const pub = publications.find((x) => String(x.id) === String(p.publicacion_id))
        const farm = profiles.find((x) => String(x.id) === String(pub?.agricultor_id))
        return { ...p, agricultor: farm ? `${farm.nombres} ${farm.apellido_paterno}` : 'Agricultor', fecha_publicacion: pub?.fecha_publicacion }
      })
      setProducts(productsWithFarm)
      await saveOfflineDataset(profile.id, 'buyer-products', productsWithFarm)
      if (ordResult.error) { if (!cachedOrders && !isNetworkError(ordResult.error)) setError(ordResult.error.message) }
      else { const value = (ordResult.data ?? []) as Row[]; setOrders(value); await saveOfflineDataset(profile.id, 'buyer-orders', value) }
      if (totResult.error) { if (!cachedTotals && !isNetworkError(totResult.error)) setError(totResult.error.message) }
      else { const value = (totResult.data ?? []).map((i) => ({ pedido_id: i.pedido_id, total: Number(i.total) })); setOrderTotals(Object.fromEntries(value.map((i) => [i.pedido_id, i.total]))); await saveOfflineDataset(profile.id, 'buyer-order-totals', value) }
      setOrderPeople(peopleMap); await saveOfflineDataset(profile.id, 'buyer-order-people', peopleMap)
      setLoading(false)
    })().catch((cause) => { if (!isNetworkError(cause)) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los productos.'); setLoading(false) })
    return () => { live = false }
  }, [profile.id, reload])

  const persistCart = useCallback(async (next: CartLine[]) => {
    await saveOfflineDataset(profile.id, cartKey(profile.id), next)
  }, [profile.id])

  const setCartWithPersist = useCallback((next: CartLine[] | ((prev: CartLine[]) => CartLine[])) => {
    setCart((prev) => {
      const resolved = typeof next === 'function' ? (next as (prev: CartLine[]) => CartLine[])(prev) : next
      void persistCart(resolved)
      return resolved
    })
  }, [persistCart])

  const filteredProducts = useMemo(() => products.filter((p) => {
    const matchesSearch = `${String(p.nombre ?? '')} ${String(p.agricultor ?? '')}`.toLowerCase().includes(search.trim().toLowerCase())
    const matchesFilter = filter === 'todos' || (filter === 'disponible' && Number(p.stock_disponible ?? 0) > 0)
    return matchesSearch && matchesFilter
  }), [products, search, filter])

  const cartTotal = useMemo(() => cart.reduce((sum, line) => {
    const product = products.find((p) => String(p.id) === String(line.producto_publicado_id))
    return sum + (Number(product?.precio ?? 0) * line.cantidad)
  }, 0), [cart, products])

  const cartCount = useMemo(() => cart.reduce((sum, line) => sum + line.cantidad, 0), [cart])

  const addToCart = async (producto_publicado_id: string) => {
    const product = products.find((p) => String(p.id) === String(producto_publicado_id))
    const stock = Number(product?.stock_disponible ?? 0)
    if (stock <= 0) { setMessage('Este producto no tiene stock disponible.'); return }

    setCartWithPersist((current) => {
      const existing = current.find((line: CartLine) => line.producto_publicado_id === producto_publicado_id)
      const qtyInCart = existing?.cantidad ?? 0
      if (qtyInCart >= stock) { setMessage('Ya alcanzaste el stock disponible de este producto.'); return current }
      if (existing) return current.map((line: CartLine) => line.producto_publicado_id === producto_publicado_id ? { ...line, cantidad: line.cantidad + 1 } : line)
      setMessage('Producto agregado al carrito.')
      return [...current, { producto_publicado_id, cantidad: 1 }]
    })
  }

  const removeFromCart = async (producto_publicado_id: string) => {
    setCartWithPersist((current: CartLine[]) => current.filter((line: CartLine) => line.producto_publicado_id !== producto_publicado_id))
  }

  const changeQty = async (producto_publicado_id: string, delta: number) => {
    const product = products.find((p) => String(p.id) === String(producto_publicado_id))
    const stock = Number(product?.stock_disponible ?? 0)
    setCartWithPersist((current: CartLine[]) => current.map((line: CartLine) => {
      if (line.producto_publicado_id !== producto_publicado_id) return line
      const nextQty = Math.max(1, line.cantidad + delta)
      if (nextQty > stock) { setMessage('No hay suficiente stock disponible.'); return line }
      return { ...line, cantidad: nextQty }
    }))
  }

  const clearCart = async () => {
    setCartWithPersist([])
    setMessage('Carrito vaciado.')
  }

  const checkout = async () => {
    if (!supabase || cart.length === 0) return
    setSaving(true); setError(''); setMessage('')
    const lineas = cart.map((line) => ({ producto_publicado_id: line.producto_publicado_id, cantidad: line.cantidad }))
    const { error: rpcError } = await supabase.rpc('crear_pedido', { lineas })
    if (rpcError) {
      setError(`${rpcError.message}. Revisa que ejecutaste las migraciones de SQL en Supabase.`)
    } else {
      setMessage('Pedido creado correctamente.')
      setCartWithPersist([])
      setReload((v) => v + 1)
    }
    setSaving(false)
  }

  const loadOrderDetail = async (orderId: string) => {
    if (!supabase || !orderId) return
    const [detailResult, historyResult] = await Promise.all([
      supabase.from('detalles_pedido').select('*').eq('pedido_id', orderId).order('creado_en'),
      supabase.from('historial_pedido').select('*').eq('pedido_id', orderId).order('creado_en', { ascending: false }),
    ])
    if (detailResult.error) setError(detailResult.error.message)
    else setOrderDetails((detailResult.data ?? []) as Row[])
    if (historyResult.error) setError(historyResult.error.message)
    else setOrderHistory((historyResult.data ?? []) as Row[])
  }

  const filteredOrders = useMemo(() => orders.filter((o) => {
    const matchesSearch = `${String(o.id).slice(0, 8)} ${orderPeople[String(o.comprador_id)] ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())
    return matchesSearch
  }), [orders, orderPeople, search])

  const displayValue = (value: unknown) => {
    if (value === null || value === undefined || value === '') return '—'
    if (typeof value === 'boolean') return value ? 'Sí' : 'No'
    if (typeof value === 'object') return JSON.stringify(value)
    const text = String(value)
    return text.length > 48 ? `${text.slice(0, 45)}…` : text
  }

  const initials = (p: Profile) => `${p.nombres?.[0] ?? 'C'}${p.apellido_paterno?.[0] ?? 'L'}`.toUpperCase()

  return <div className="app-shell">
    <aside className="sidebar"><div className="sidebar-top"><div className="brand-lockup"><div className="brand-mark"><Leaf size={21} /></div><div><strong>rassa</strong><span>JALA · ALIMENTACIÓN LOCAL</span></div></div></div>
      <div className="workspace-switch"><div className="workspace-icon"><ShoppingBasket size={16} /></div><div><strong>Rassa JALA</strong><span>Mi espacio de compras</span></div></div>
      <nav className="primary-nav"><div className="nav-group"><span className="nav-label">COMPRAS</span><button className="nav-item selected"><ShoppingBasket size={17} /><span>Catálogo y carrito</span></button></div></nav>
      <div className="sidebar-bottom"><div className={`offline-pill ${online ? '' : 'offline'}`}><span className="online-indicator" />{online ? 'Conectado' : 'Sin conexión'}<span className="offline-caption">· {online ? 'catálogo en línea' : 'últimos productos vistos'}</span></div><div className="side-user"><div className="avatar avatar-green">{initials(profile)}</div><div className="side-user-text"><strong>{profile.nombres} {profile.apellido_paterno}</strong><span>Comprador</span></div><button className="icon-button side-logout" title="Cerrar sesión" onClick={() => void onSignOut()}><LogOut size={16} /></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumbs"><span>Rassa JALA</span><ArrowRight size={13} /><strong>Catálogo</strong></div><div className="topbar-actions"><span className="top-date"><span className="today-dot" /> Operación activa</span><button className="icon-button theme-button" title={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'} onClick={toggleTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>{cartCount > 0 && <div className="cart-badge"><ShoppingBasket size={16} /><span>{cartCount}</span></div>}<button className="top-profile" onClick={() => setSelectedOrder('')}>{initials(profile)}</button></div></header>
      <section className="page-content">
        {selectedOrder && <section className="panel data-preview order-detail"><div className="panel-heading"><div><h3>Pedido {String(selectedOrder).slice(0, 8).toUpperCase()}</h3><p>{orderPeople[String(orders.find((o) => String(o.id) === selectedOrder)?.comprador_id)] ?? 'Tú'} · {money(orderTotals[selectedOrder] ?? 0)}</p></div><button className="secondary-button compact-button" onClick={() => setSelectedOrder('')}>Cerrar</button></div>
          <h4>Productos</h4><div className="table-scroll"><table className="data-table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Unidad</th><th>Precio</th><th>Importe</th></tr></thead><tbody>{orderDetails.map((line) => <tr key={String(line.id)}><td>{displayValue(line.nombre_producto_snapshot)}</td><td>{displayValue(line.cantidad)}</td><td>{displayValue(line.unidad_snapshot)}</td><td>{money(Number(line.precio_unitario))}</td><td>{money(Number(line.precio_unitario) * Number(line.cantidad))}</td></tr>)}</tbody></table></div>
          <h4>Historial de estados</h4>{orderHistory.length ? <ul className="order-history">{orderHistory.map((entry) => <li key={String(entry.id)}><strong>{title(String(entry.estado_nuevo_id ?? ''))}</strong><span>{displayValue(entry.comentario)}</span><small>{dateTime(entry.creado_en)} · {orderPeople[String(entry.cambiado_por)] ?? 'Sistema'}</small></li>)}</ul> : <p className="muted">Este pedido todavía no tiene historial.</p>}
        </section>}
        {!selectedOrder && <>
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><ShoppingBasket size={14} /></span>TIENDA COMUNITARIA</div><h1>Catálogo de productos</h1><p>Explora los productos publicados por los agricultores y arma tu pedido.</p></div><div className="module-toolbar"><div className="buyer-toolbar"><label><span>Buscar</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Producto o agricultor" /></label><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="todos">Todos</option><option value="disponible">Con stock disponible</option></select><button className="secondary-button" disabled={loading}><Activity size={15} /> Actualizar</button></div></div></div>
          {!online && <div className="offline-sync-banner"><span className="offline-indicator" />Sin conexión. Se muestran los últimos productos consultados.</div>}
          {error && <div className="inline-notice"><CircleHelp size={16} />{error}</div>}
          {message && <div className="form-success">{message}</div>}
          <div className="buyer-grid">
            {filteredProducts.length ? filteredProducts.map((product) => {
              const inCart = cart.find((line) => String(line.producto_publicado_id) === String(product.id))
              const qty = inCart?.cantidad ?? 0
              const stock = Number(product.stock_disponible ?? 0)
              return <div className="product-card" key={String(product.id)}><div className="product-info"><div><strong>{displayValue(product.nombre)}</strong><span>{String(product.agricultor ?? '')}</span></div><div className="product-meta"><span>{money(Number(product.precio ?? 0))} / {displayValue(product.abreviatura ?? 'unidad')}</span><span>{stock > 0 ? `Stock: ${stock}` : 'Sin stock'}</span></div></div><div className="product-actions">{stock <= 0 ? <span className="muted">Sin stock</span> : qty >= stock ? <span className="muted">Límite alcanzado</span> : qty > 0 ? <div className="qty-controls"><button className="qty-btn" onClick={() => void changeQty(String(product.id), -1)}>-</button><span>{qty}</span><button className="qty-btn" onClick={() => void changeQty(String(product.id), 1)}>+</button></div> : <button className="primary-button compact-button" onClick={() => void addToCart(String(product.id))}>Agregar</button>}</div></div>
            }) : <div className="empty-table"><Package size={26} /><strong>{loading ? 'Cargando productos…' : 'No hay productos disponibles'}</strong><span>{search ? 'Prueba otro texto.' : 'Vuelve más tarde o consulta con los agricultores.'}</span></div>}
          </div>
          {cart.length > 0 && <div className="cart-panel"><div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><Package size={14} /></span>CARRITO</div><h1>Tu pedido</h1><p>{cartCount} producto{cartCount !== 1 ? 's' : ''} · {money(cartTotal)}</p></div><button className="secondary-button compact-button" onClick={() => void clearCart()}>Vaciar carrito</button></div>
            <div className="table-scroll"><table className="data-table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th><th>Acciones</th></tr></thead><tbody>{cart.map((line) => {
              const product = products.find((p) => String(p.id) === String(line.producto_publicado_id))
              return <tr key={String(line.producto_publicado_id)}><td>{displayValue(product?.nombre)}</td><td><div className="qty-controls"><button className="qty-btn" onClick={() => void changeQty(String(line.producto_publicado_id), -1)}>-</button><span>{line.cantidad}</span><button className="qty-btn" onClick={() => void changeQty(String(line.producto_publicado_id), 1)}>+</button></div></td><td>{money(Number(product?.precio ?? 0))}</td><td>{money(Number(product?.precio ?? 0) * line.cantidad)}</td><td><button className="status-toggle" onClick={() => void removeFromCart(String(line.producto_publicado_id))}>Quitar</button></td></tr>
            })}</tbody></table></div>
            <div className="cart-total"><span>Total</span><strong>{money(cartTotal)}</strong></div>
            <button className="primary-button" disabled={saving || cart.length === 0} onClick={() => void checkout()}>{saving ? 'Procesando…' : 'Confirmar pedido'}</button>
          </div>}

          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><CalendarDays size={14} /></span>MIS PEDIDOS</div><h1>Historial de compras</h1><p>Consulta el estado y detalle de tus pedidos.</p></div><div className="module-toolbar"><label><span>Buscar</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Número de pedido" /></label></div></div>
          {!online && <div className="offline-sync-banner"><span className="offline-indicator" />Sin conexión. Se muestran los últimos pedidos consultados.</div>}
          {error && <div className="inline-notice"><CircleHelp size={16} />{error}</div>}
          <div className="table-scroll"><table className="data-table"><thead><tr><th>Pedido</th><th>Fecha</th><th>Total</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>          {filteredOrders.length ? filteredOrders.map((order) => {
            const estadoName = title(String(order.estado_id ?? ''))
            return <tr key={String(order.id)}><td>{String(order.id).slice(0, 8).toUpperCase()}</td><td>{dateTime(order.creado_en)}</td><td>{money(orderTotals[String(order.id)] ?? 0)}</td><td>{estadoName}</td><td><button className="secondary-button compact-button" onClick={() => { setSelectedOrder(String(order.id)); void loadOrderDetail(String(order.id)) }}>Ver detalle</button></td></tr>
          }) : <tr><td colSpan={5} className="empty-table"><Package size={20} /><strong>{loading ? 'Cargando pedidos…' : 'No hay pedidos'}</strong><span>Tus pedidos aparecerán aquí cuando confirmes una compra.</span></td></tr>}</tbody></table></div>
        </>}
      </section>
      <footer className="page-footer"><span>© 2026 Rassa JALA</span><span><ShieldCheck size={13} /> Tus datos están protegidos</span><span><UserRound size={14} /> Comprador</span></footer>
    </main>
  </div>
}
