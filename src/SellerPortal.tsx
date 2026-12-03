import { useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, BadgeCheck, ChevronDown, CircleHelp, Leaf, LogOut, Moon, Package, ShieldCheck, ShoppingBasket, Sun, UserRound, CreditCard } from 'lucide-react'
import { supabase } from './lib/supabase'
import { ChatAdmin } from './AdminOperations'
import { getOfflineDataset, isNetworkError, onOfflineSyncComplete, queueSellerOrderAdvance, saveOfflineDataset } from './lib/offline'
import type { Profile } from './types'

type Row = Record<string, unknown>
const NEXT: Record<string, string> = { pendiente: 'confirmado', confirmado: 'en_preparacion', en_preparacion: 'listo_para_retirar' }

export function SellerPortal({ profile, dark, toggleTheme, onSignOut }: { profile: Profile; dark: boolean; toggleTheme: () => void; onSignOut: () => Promise<void> }) {
  const [orders, setOrders] = useState<Row[]>([])
  const [totals, setTotals] = useState<Record<string, number>>({})
  const [people, setPeople] = useState<Record<string, string>>({})
  const [states, setStates] = useState<Record<number, string>>({})
  const [details, setDetails] = useState<Row[]>([])
  const [history, setHistory] = useState<Row[]>([])
  const [selected, setSelected] = useState('')
  const [filter, setFilter] = useState('todos')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [section, setSection] = useState<'pedidos'|'caja'|'mermas'|'recolecciones'|'chat'>('pedidos')
  const [payments, setPayments] = useState<Row[]>([])
  const [paymentTypes, setPaymentTypes] = useState<Row[]>([])
  const [cuts, setCuts] = useState<Row[]>([])
  const [wastes, setWastes] = useState<Row[]>([])
  const [wasteDecisions, setWasteDecisions] = useState<Row[]>([])
  const [wasteOrder, setWasteOrder] = useState('')
  const [paymentType, setPaymentType] = useState('')
  const [paymentReference, setPaymentReference] = useState('')
  const [cashAmount, setCashAmount] = useState('')
  const [wasteProduct, setWasteProduct] = useState('')
  const [wasteDecision, setWasteDecision] = useState('')
  const [wasteQuantity, setWasteQuantity] = useState('')
  const [wasteReason, setWasteReason] = useState('')
  const [farmers, setFarmers] = useState<Row[]>([])
  const [pickups, setPickups] = useState<Row[]>([])
  const [pickupFarmer, setPickupFarmer] = useState('')
  const [pickupEditingId, setPickupEditingId] = useState('')
  const [pickupDate, setPickupDate] = useState('')
  const [pickupStart, setPickupStart] = useState('')
  const [pickupEnd, setPickupEnd] = useState('')
  const [pickupNotes, setPickupNotes] = useState('')
  const [pickupPostalCode, setPickupPostalCode] = useState('')
  const [pickupLocality, setPickupLocality] = useState('')
  const [pickupAddress, setPickupAddress] = useState('')
  const [postalLookup, setPostalLookup] = useState<{ estado: string; municipio: string; colonias: string[] } | null>(null)
  const [lookingUpPostalCode, setLookingUpPostalCode] = useState(false)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update); window.addEventListener('offline', update)
    const unsubscribe = onOfflineSyncComplete(() => setReload((value) => value + 1))
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); unsubscribe() }
  }, [])

  useEffect(() => {
    if (!supabase) return
    let live = true
    setLoading(true); setError('')
    void (async () => {
      const [cachedOrders, cachedTotals, cachedPeople, cachedStates] = await Promise.all([
        getOfflineDataset<Row[]>(profile.id, 'seller-orders'), getOfflineDataset<{ pedido_id: string; total: number }[]>(profile.id, 'order-totals'),
        getOfflineDataset<Record<string, string>>(profile.id, 'order-people'), getOfflineDataset<Record<number, string>>(profile.id, 'order-states'),
      ])
      if (!live) return
      if (cachedOrders) setOrders(cachedOrders)
      if (cachedTotals) setTotals(Object.fromEntries(cachedTotals.map((item) => [item.pedido_id, Number(item.total)])))
      if (cachedPeople) setPeople(cachedPeople)
      if (cachedStates) setStates(cachedStates)
      if (!navigator.onLine) { setLoading(false); return }
      const results = await Promise.all([
        supabase.from('pedidos').select('*').eq('vendedor_id', profile.id).order('creado_en', { ascending: false }).limit(300),
        supabase.from('totales_pedido').select('pedido_id,total'),
        supabase.from('perfiles').select('id,nombres,apellido_paterno'),
        supabase.from('estados_pedido').select('id,nombre'),
      ])
      if (!live) return
      const [ordersResult, totalsResult, profilesResult, statesResult] = results
      if (ordersResult.error) { if (!cachedOrders && !isNetworkError(ordersResult.error)) setError(ordersResult.error.message) }
      else { const value = (ordersResult.data ?? []) as Row[]; setOrders(value); await saveOfflineDataset(profile.id, 'seller-orders', value) }
      if (totalsResult.error) { if (!cachedTotals && !isNetworkError(totalsResult.error)) setError(totalsResult.error.message) }
      else { const value = (totalsResult.data ?? []).map((item) => ({ pedido_id: item.pedido_id, total: Number(item.total) })); setTotals(Object.fromEntries(value.map((item) => [item.pedido_id, item.total]))); await saveOfflineDataset(profile.id, 'order-totals', value) }
      if (profilesResult.data) { const value = Object.fromEntries(profilesResult.data.map((person) => [person.id, `${person.nombres} ${person.apellido_paterno}`.trim()])); setPeople(value); await saveOfflineDataset(profile.id, 'order-people', value) }
      if (statesResult.data) { const value = Object.fromEntries(statesResult.data.map((state) => [state.id, state.nombre])); setStates(value); await saveOfflineDataset(profile.id, 'order-states', value) }
      setLoading(false)
    })().catch((cause: unknown) => { if (live) { if (!isNetworkError(cause)) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los pedidos.'); setLoading(false) } })
    return () => { live = false }
  }, [profile.id, reload])

  useEffect(() => {
    if (!supabase || !online) return
    let live = true
    void Promise.all([
      supabase.from('pagos').select('*,recibos(folio),tipos_pago(nombre)').eq('registrado_por', profile.id).order('creado_en', { ascending: false }).limit(100),
      supabase.from('tipos_pago').select('id,nombre').eq('activo', true).order('id'),
      supabase.from('cortes_caja').select('*').eq('abierto_por', profile.id).order('abierto_en', { ascending: false }).limit(50),
      supabase.from('mermas').select('*,decisiones_merma(nombre),productos_publicados(producto_id,productos(nombre))').eq('registrado_por', profile.id).order('creado_en', { ascending: false }).limit(100),
      supabase.from('decisiones_merma').select('id,nombre').order('id'),
      supabase.rpc('vendedor_listar_agricultores'),
      supabase.from('recolecciones').select('*').eq('agendado_por', profile.id).order('fecha', { ascending: true }).limit(100),
    ]).then(([pay, types, cut, waste, decisions, farmersResult, pickupsResult]) => {
      if (!live) return
      if (pay.data) setPayments(pay.data as Row[])
      if (types.data) setPaymentTypes(types.data as Row[])
      if (cut.data) setCuts(cut.data as Row[])
      if (waste.data) setWastes(waste.data as Row[])
      if (decisions.data) setWasteDecisions(decisions.data as Row[])
      if (farmersResult.data) setFarmers(farmersResult.data as Row[])
      if (pickupsResult.data) setPickups(pickupsResult.data as Row[])
    }).catch(() => undefined)
    return () => { live = false }
  }, [online, profile.id, reload])

  useEffect(() => {
    if (!supabase || !selected) { setDetails([]); setHistory([]); return }
    let live = true
    void (async () => {
      const [cachedLines, cachedHistory] = await Promise.all([getOfflineDataset<Row[]>(profile.id, `order-lines:${selected}`), getOfflineDataset<Row[]>(profile.id, `order-history:${selected}`)])
      if (!live) return
      if (cachedLines) setDetails(cachedLines)
      if (cachedHistory) setHistory(cachedHistory)
      if (!navigator.onLine) return
      const [lineResult, historyResult] = await Promise.all([
        supabase.from('detalles_pedido').select('*').eq('pedido_id', selected).order('creado_en'),
        supabase.from('historial_pedido').select('*').eq('pedido_id', selected).order('creado_en', { ascending: false }),
      ])
      if (!live) return
      if (lineResult.error) { if (!cachedLines && !isNetworkError(lineResult.error)) setError(lineResult.error.message) }
      else { const value = (lineResult.data ?? []) as Row[]; setDetails(value); await saveOfflineDataset(profile.id, `order-lines:${selected}`, value) }
      if (historyResult.error) { if (!cachedHistory && !isNetworkError(historyResult.error)) setError(historyResult.error.message) }
      else { const value = (historyResult.data ?? []) as Row[]; setHistory(value); await saveOfflineDataset(profile.id, `order-history:${selected}`, value) }
    })()
    return () => { live = false }
  }, [selected, reload])

  const status = (order: Row) => states[Number(order.estado_id)] ?? 'desconocido'
  const filtered = useMemo(() => orders.filter((order) => {
    const state = status(order)
    const matchesFilter = filter === 'todos' || (filter === 'activos' ? !['entregado', 'cancelado'].includes(state) : state === filter)
    const matchesSearch = `${order.id} ${people[String(order.comprador_id)] ?? ''} ${state}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
    return matchesFilter && matchesSearch
  }), [orders, states, people, filter, search])
  const counts = useMemo<{ total: number; active: number; ready: number }>(() => orders.reduce<{ total: number; active: number; ready: number }>((acc, order) => { const current = status(order); acc.total++; if (!['entregado', 'cancelado'].includes(current)) acc.active++; if (current === 'listo_para_retirar') acc.ready++; return acc }, { total: 0, active: 0, ready: 0 }), [orders, states])
  const order = orders.find((item) => item.id === selected)
  const stateName = order ? status(order) : ''
  const queueOrderState = async (next: string) => {
    await queueSellerOrderAdvance(profile.id, selected, next)
    const stateId = Number(Object.entries(states).find(([, value]) => value === next)?.[0])
    const updated = orders.map((item) => String(item.id) === selected ? { ...item, estado_id: stateId, __offlinePending: true } : item)
    const optimisticHistory = [{ id: crypto.randomUUID(), pedido_id: selected, estado_nuevo_id: stateId, cambiado_por: profile.id, comentario: 'Pendiente de sincronizar', creado_en: new Date().toISOString() }, ...history]
    setOrders(updated); setHistory(optimisticHistory); await saveOfflineDataset(profile.id, 'seller-orders', updated); await saveOfflineDataset(profile.id, `order-history:${selected}`, optimisticHistory)
    setMessage(`Pedido guardado en este dispositivo. Se actualizará a ${label(next)} al recuperar conexión.`)
  }
  const advance = async () => {
    if (!supabase || !order) return
    setSaving(true); setError(''); setMessage('')
    const next = NEXT[stateName]
    let rpcResult: { error: Error | { message: string } | null }
    try { rpcResult = navigator.onLine ? await supabase.rpc('vendedor_avanzar_pedido', { p_pedido_id: selected, p_nuevo_estado: next }) : { error: new Error('offline') } }
    catch (cause) { rpcResult = { error: cause instanceof Error ? cause : new Error('network error') } }
    if (rpcResult.error && !isNetworkError(rpcResult.error)) setError(`${rpcResult.error.message}. Revisa que esté aplicada la migración sql/seller_workflows_supabase.sql.`)
    else if (rpcResult.error) {
      await queueOrderState(next)
    } else { setMessage(`Pedido actualizado a ${label(next)}.`); setReload((value) => value + 1) }
    setSaving(false)
  }

  const cancelOrder = async () => {
    if (!supabase || !order || !window.confirm('¿Cancelar este pedido? La existencia se restaurará al sincronizar.')) return
    setSaving(true); setError(''); setMessage('')
    let rpcError: Error | { message: string } | null = null
    try { rpcError = navigator.onLine ? (await supabase.rpc('vendedor_avanzar_pedido', { p_pedido_id: selected, p_nuevo_estado: 'cancelado' })).error : new Error('offline') }
    catch (cause) { rpcError = cause instanceof Error ? cause : new Error('network error') }
    if (rpcError && !isNetworkError(rpcError)) setError(rpcError.message)
    else if (rpcError) await queueOrderState('cancelado')
    else { setMessage('Pedido cancelado.'); setReload((value) => value + 1) }
    setSaving(false)
  }

  const registerPayment = async () => {
    if (!supabase || !order || !paymentType || !online) return
    setSaving(true); setError(''); setMessage('')
    const { error: rpcError } = await supabase.rpc('vendedor_registrar_pago', { p_pedido_id: selected, p_tipo_pago_id: Number(paymentType), p_referencia: paymentReference || null })
    if (rpcError) setError(`${rpcError.message}. Revisa que esté aplicada la migración del módulo vendedor.`)
    else { setMessage('Pago registrado, recibo generado y pedido entregado.'); setPaymentReference(''); setReload((value) => value + 1) }
    setSaving(false)
  }

  const openCash = async () => {
    if (!supabase || !online) return
    setSaving(true); setError('')
    const { error: rpcError } = await supabase.rpc('vendedor_abrir_corte_caja')
    if (rpcError) setError(rpcError.message); else { setMessage('Caja abierta. El monto teórico incluye los pagos en efectivo de hoy.'); setReload((value) => value + 1) }
    setSaving(false)
  }

  const closeCash = async (cutId: string) => {
    if (!supabase || !online) return
    const amount = Number(cashAmount)
    if (!Number.isFinite(amount) || amount < 0) { setError('Indica el efectivo contado, puede ser cero.'); return }
    setSaving(true); setError('')
    const { error: rpcError } = await supabase.rpc('vendedor_cerrar_corte_caja', { p_corte_id: cutId, p_monto_real: amount })
    if (rpcError) setError(rpcError.message); else { setMessage('Corte cerrado.'); setCashAmount(''); setReload((value) => value + 1) }
    setSaving(false)
  }

  const registerWaste = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase || !online) return
    setSaving(true); setError('')
    const { error: rpcError } = await supabase.rpc('vendedor_registrar_merma', { p_producto_publicado_id: wasteProduct, p_decision_id: Number(wasteDecision), p_cantidad: Number(wasteQuantity), p_motivo: wasteReason })
    if (rpcError) setError(rpcError.message); else { setMessage('Merma registrada y stock actualizado.'); setWasteQuantity(''); setWasteReason(''); setReload((value) => value + 1) }
    setSaving(false)
  }

  const schedulePickup = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase || !online) return
    if (!postalLookup || !pickupLocality) { setError('Busca el código postal y selecciona una localidad.'); return }
    setSaving(true); setError('')
    const location = { p_codigo_postal: pickupPostalCode, p_estado_ubicacion: postalLookup.estado, p_municipio: postalLookup.municipio, p_localidad: pickupLocality, p_domicilio: pickupAddress }
    const { error: rpcError } = pickupEditingId
      ? await supabase.rpc('vendedor_editar_recoleccion', { p_id: pickupEditingId, p_agricultor_id: pickupFarmer, p_fecha: pickupDate, p_hora_inicio: pickupStart || null, p_hora_fin: pickupEnd || null, p_comentarios: pickupNotes || null, ...location })
      : await supabase.rpc('vendedor_agendar_recoleccion', { p_agricultor_id: pickupFarmer, p_fecha: pickupDate, p_hora_inicio: pickupStart || null, p_hora_fin: pickupEnd || null, p_comentarios: pickupNotes || null, ...location })
    if (rpcError) setError(rpcError.message); else { setMessage(pickupEditingId ? 'Recolección actualizada.' : 'Recolección programada.'); setPickupEditingId(''); setPickupFarmer(''); setPickupDate(''); setPickupStart(''); setPickupEnd(''); setPickupNotes(''); setPickupPostalCode(''); setPickupAddress(''); setPostalLookup(null); setPickupLocality(''); setReload((value) => value + 1) }
    setSaving(false)
  }

  const lookupPostalCode = async () => {
    if (!supabase || !online) return
    if (!/^\d{5}$/.test(pickupPostalCode)) { setError('El código postal debe tener cinco dígitos.'); return }
    setLookingUpPostalCode(true); setError(''); setPostalLookup(null)
    try {
      const { data: session } = await supabase.auth.getSession()
      const accessToken = session.session?.access_token
      if (!accessToken) throw new Error('La sesión expiró. Inicia sesión de nuevo.')
      const { data, error: functionError } = await supabase.functions.invoke('postalia-cp', { body: { codigo_postal: pickupPostalCode }, headers: { Authorization: `Bearer ${accessToken}` } })
      if (functionError) {
        const response = (functionError as { context?: Response }).context
        const payload = await response?.json().catch(() => null) as { error?: string } | null
        throw new Error(payload?.error ?? functionError.message)
      }
      if (data?.error) throw new Error(data.error)
      const result = data as { estado: string; municipio: string; colonias: string[] }
      setPostalLookup(result); setPickupLocality(result.colonias.length === 1 ? result.colonias[0] : '')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo consultar el código postal.') }
    finally { setLookingUpPostalCode(false) }
  }

  const editPickup = (pickup: Row) => {
    setPickupEditingId(String(pickup.id)); setPickupFarmer(String(pickup.agricultor_id)); setPickupDate(String(pickup.fecha).slice(0, 10))
    setPickupStart(String(pickup.hora_inicio ?? '').slice(0, 5)); setPickupEnd(String(pickup.hora_fin ?? '').slice(0, 5)); setPickupNotes(String(pickup.comentarios ?? '')); setPickupPostalCode(String(pickup.codigo_postal ?? '')); setPickupAddress(String(pickup.domicilio_recoleccion ?? '')); setPostalLookup(pickup.estado_ubicacion && pickup.municipio && pickup.localidad ? { estado: String(pickup.estado_ubicacion), municipio: String(pickup.municipio), colonias: [String(pickup.localidad)] } : null); setPickupLocality(String(pickup.localidad ?? '')); setError(''); setMessage('')
  }

  const cancelPickupEdit = () => {
    setPickupEditingId(''); setPickupFarmer(''); setPickupDate(''); setPickupStart(''); setPickupEnd(''); setPickupNotes(''); setPickupPostalCode(''); setPickupAddress(''); setPostalLookup(null); setPickupLocality('')
  }

  const changePickup = async (id: string, state: string) => {
    if (!supabase || !online) return
    setSaving(true); setError('')
    const { error: rpcError } = await supabase.rpc('vendedor_cambiar_estado_recoleccion', { p_id: id, p_estado: state })
    if (rpcError) setError(rpcError.message); else { setMessage('Estado de recolección actualizado.'); setReload((value) => value + 1) }
    setSaving(false)
  }

  return <div className="app-shell">
    <aside className="sidebar"><div className="sidebar-top"><div className="brand-lockup"><div className="brand-mark"><Leaf size={21}/></div><div><strong>rassa</strong><span>JALA · ALIMENTACIÓN LOCAL</span></div></div></div>
      <div className="workspace-switch"><div className="workspace-icon"><Leaf size={16}/></div><div><strong>Rassa JALA</strong><span>Espacio de ventas</span></div><ChevronDown size={15} className="muted"/></div>
      <nav className="primary-nav"><div className="nav-group"><span className="nav-label">VENTAS</span><button className={`nav-item ${section==='pedidos'?'selected':''}`} onClick={()=>setSection('pedidos')}><ShoppingBasket size={17}/><span>Mis pedidos</span></button><button className={`nav-item ${section==='caja'?'selected':''}`} onClick={()=>setSection('caja')}><CreditCard size={17}/><span>Pagos y caja</span></button><button className={`nav-item ${section==='mermas'?'selected':''}`} onClick={()=>setSection('mermas')}><CircleHelp size={17}/><span>Mermas</span></button><button className={`nav-item ${section==='recolecciones'?'selected':''}`} onClick={()=>setSection('recolecciones')}><Package size={17}/><span>Recolecciones</span></button><button className={`nav-item ${section==='chat'?'selected':''}`} onClick={()=>setSection('chat')}><UserRound size={17}/><span>Chat</span></button></div></nav>
      <div className="sidebar-bottom"><div className={`offline-pill ${online ? '' : 'offline'}`}><span className="online-indicator"/>{online ? 'Conectado' : 'Sin conexión'}<span className="offline-caption">· {online ? 'Supabase' : 'pedidos guardados'}</span></div><div className="side-user"><div className="avatar avatar-green">{initials(profile)}</div><div className="side-user-text"><strong>{fullName(profile)}</strong><span>Vendedor</span></div><button className="icon-button side-logout" title="Cerrar sesión" onClick={() => void onSignOut()}><LogOut size={16}/></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumbs"><span>Rassa JALA</span><ArrowRight size={13}/><strong>Mis pedidos</strong></div><div className="topbar-actions"><span className="top-date"><span className="today-dot"/> Operación activa</span><button className="icon-button" title={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'} onClick={toggleTheme}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button><button className="top-profile"><div className="avatar avatar-green">{initials(profile)}</div></button></div></header>
      <section className="page-content">{section==='chat'?<ChatAdmin sellerMode/>:<><div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><ShoppingBasket size={14}/></span>OPERACIÓN COMERCIAL</div><h1>{section==='pedidos'?'Mis pedidos':section==='caja'?'Pagos y caja':section==='mermas'?'Mermas':'Recolecciones'}</h1><p>{section==='pedidos'?'Consulta tus pedidos asignados, revisa sus productos y actualiza su avance.':section==='caja'?'Registra pagos al entregar y revisa los cortes de efectivo de tu cuenta.':section==='mermas'?'Registra pérdidas de producto asociadas a tus pedidos activos.':'Programa recolecciones de agricultores y actualiza su recorrido.'}</p></div><button className="secondary-button" onClick={() => setReload((value) => value + 1)} disabled={loading}><Activity size={15}/> Actualizar</button></div>
        {!online && <div className="offline-sync-banner"><span className="offline-indicator"/>Sin conexión. Puedes consultar los pedidos guardados; los cambios se sincronizan al reconectar.</div>}{error && <div className="inline-notice"><CircleHelp size={16}/>{error}</div>}{message && <div className="form-success">{message}</div>}
        {section==='pedidos'&&<><div className="stats-grid"><div className="stat-card"><div className="stat-top"><span>Pedidos asignados</span><i className="stat-icon mint"><Package size={18}/></i></div><div className="stat-number">{loading ? '…' : counts.total}</div><div className="stat-foot"><span>En total</span></div></div><div className="stat-card"><div className="stat-top"><span>En proceso</span><i className="stat-icon peach"><Activity size={18}/></i></div><div className="stat-number">{loading ? '…' : counts.active}</div><div className="stat-foot"><span>Requieren seguimiento</span></div></div><div className="stat-card"><div className="stat-top"><span>Listos para retirar</span><i className="stat-icon lavender"><BadgeCheck size={18}/></i></div><div className="stat-number">{loading ? '…' : counts.ready}</div><div className="stat-foot"><span>Pendientes de entrega</span></div></div></div>
        <div className="panel data-preview"><div className="panel-heading"><div><h3>Pedidos asignados</h3><p>{loading ? 'Cargando…' : `${filtered.length} de ${orders.length} pedidos`}</p></div><div className="seller-order-filters"><select aria-label="Filtrar pedidos" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="todos">Todos los estados</option><option value="activos">Activos</option><option value="pendiente">Pendientes</option><option value="confirmado">Confirmados</option><option value="en_preparacion">En preparación</option><option value="listo_para_retirar">Listos para retirar</option><option value="entregado">Entregados</option></select><label className="table-search"><span>Buscar</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Comprador o pedido"/></label></div></div>
          {filtered.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Pedido</th><th>Comprador</th><th>Estado</th><th>Total</th><th>Fecha</th><th>Detalle</th></tr></thead><tbody>{filtered.map((item) => <tr key={String(item.id)}><td>{String(item.id).slice(0,8).toUpperCase()}</td><td>{people[String(item.comprador_id)] ?? '—'}</td><td>{label(status(item))}{item.__offlinePending===true&&<small className="muted">Pendiente de sincronizar</small>}</td><td>{money(totals[String(item.id)] ?? 0)}</td><td>{date(item.creado_en)}</td><td><button className="secondary-button compact-button" onClick={() => { setSelected(String(item.id)); setError(''); setMessage('') }}>Ver pedido</button></td></tr>)}</tbody></table></div> : <div className="empty-table"><div className="empty-illustration"><Package size={26}/></div><strong>{loading ? 'Cargando pedidos…' : 'No hay pedidos para mostrar'}</strong><span>{search ? 'Prueba otro criterio de búsqueda.' : 'Cuando administración te asigne pedidos, aparecerán aquí.'}</span></div>}
        </div></>}
        {order && section==='pedidos' && <section className="panel data-preview order-management"><div className="panel-heading"><div><h3>Pedido {String(order.id).slice(0,8).toUpperCase()}</h3><p>{people[String(order.comprador_id)] ?? 'Comprador'} · {label(stateName)} · {money(totals[selected] ?? 0)}</p></div><button className="secondary-button compact-button" onClick={() => setSelected('')}>Cerrar</button></div>
          <h4>Productos</h4><div className="table-scroll"><table className="data-table"><thead><tr><th>Producto</th><th>Cantidad</th><th>Unidad</th><th>Precio</th><th>Importe</th></tr></thead><tbody>{details.map((line) => <tr key={String(line.id)}><td>{String(line.nombre_producto_snapshot ?? 'Producto')}</td><td>{String(line.cantidad)}</td><td>{String(line.unidad_snapshot ?? '—')}</td><td>{money(Number(line.precio_unitario))}</td><td>{money(Number(line.precio_unitario) * Number(line.cantidad))}</td></tr>)}</tbody></table></div>
          <div className="seller-order-action">{NEXT[stateName] ? <button className="primary-button" disabled={saving} onClick={() => void advance()}>{saving ? 'Guardando…' : !online ? `Guardar avance: ${label(NEXT[stateName])}` : `Avanzar a ${label(NEXT[stateName])}`} <ArrowRight size={15}/></button> : stateName==='listo_para_retirar' ? <div className="seller-pay-form"><select value={paymentType} onChange={e=>setPaymentType(e.target.value)}><option value="">Método de pago</option>{paymentTypes.map(t=><option key={String(t.id)} value={String(t.id)}>{label(String(t.nombre))}</option>)}</select><input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)} placeholder="Referencia (opcional)"/><button className="primary-button" disabled={saving||!online||!paymentType} onClick={()=>void registerPayment()}>{saving?'Guardando…':`Cobrar ${money(totals[selected]??0)}`}</button></div> : <span className="muted">Este pedido ya está en un estado final.</span>}{!['entregado','cancelado'].includes(stateName)&&<button className="secondary-button compact-button" disabled={saving} onClick={()=>void cancelOrder()}>Cancelar pedido</button>}</div>
          <h4>Historial de estados</h4>{history.length ? <ul className="order-history">{history.map((entry) => <li key={String(entry.id)}><strong>{label(states[Number(entry.estado_nuevo_id)] ?? 'desconocido')}</strong><span>{String(entry.comentario ?? 'Actualización de pedido')}</span><small>{dateTime(entry.creado_en)} · {people[String(entry.cambiado_por)] ?? 'Sistema'}</small></li>)}</ul> : <p className="muted">Este pedido todavía no tiene historial.</p>}
        </section>}
        {section==='caja'&&<><div className="panel data-preview order-management"><div className="panel-heading"><div><h3>Cortes de caja</h3><p>El monto teórico suma solo pagos en efectivo registrados por ti hoy.</p></div><button className="primary-button" onClick={()=>void openCash()} disabled={saving||!online}>Abrir caja</button></div>{cuts.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Apertura</th><th>Teórico</th><th>Real</th><th>Diferencia</th><th>Estado</th><th>Cierre</th></tr></thead><tbody>{cuts.map(c=><tr key={String(c.id)}><td>{dateTime(c.abierto_en)}</td><td>{money(Number(c.monto_teorico))}</td><td>{c.monto_real==null?'—':money(Number(c.monto_real))}</td><td>{c.monto_real==null?'—':money(Number(c.monto_real)-Number(c.monto_teorico))}</td><td>{label(String(c.estado))}</td><td>{c.estado==='abierto'?<span className="seller-pay-form"><input aria-label="Efectivo contado" type="number" min="0" step="0.01" value={cashAmount} onChange={e=>setCashAmount(e.target.value)} placeholder="Contado"/><button className="secondary-button compact-button" disabled={saving||!online} onClick={()=>void closeCash(String(c.id))}>Cerrar corte</button></span>:dateTime(c.cerrado_en)}</td></tr>)}</tbody></table></div>:<div className="empty-table"><strong>No tienes cortes de caja</strong></div>}</div><div className="panel data-preview order-management"><div className="panel-heading"><div><h3>Pagos registrados</h3><p>Historial de cobros que realizaste.</p></div></div>{payments.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Pedido</th><th>Método</th><th>Monto</th><th>Recibo</th></tr></thead><tbody>{payments.map(p=><tr key={String(p.id)}><td>{dateTime(p.creado_en)}</td><td>{String(p.pedido_id).slice(0,8).toUpperCase()}</td><td>{label(String((p.tipos_pago as Row|null)?.nombre??'—'))}</td><td>{money(Number(p.monto))}</td><td>{String((p.recibos as Row|null)?.folio??'—')}</td></tr>)}</tbody></table></div>:<div className="empty-table"><strong>Aún no registras pagos</strong></div>}</div></>}
        {section==='mermas'&&<><div className="panel data-preview order-management"><div className="panel-heading"><div><h3>Registrar merma</h3><p>La cantidad se valida y se descuenta del stock disponible.</p></div></div><form className="module-form" onSubmit={e=>void registerWaste(e)}><label>Pedido<select required value={wasteOrder} onChange={e=>{setWasteOrder(e.target.value);setSelected(e.target.value);setWasteProduct('')}}><option value="">Selecciona un pedido activo</option>{orders.filter(o=>!['entregado','cancelado'].includes(status(o))).map(o=><option key={String(o.id)} value={String(o.id)}>#{String(o.id).slice(0,8).toUpperCase()} · {label(status(o))}</option>)}</select></label><label>Producto<select required value={wasteProduct} onChange={e=>setWasteProduct(e.target.value)}><option value="">Selecciona un producto</option>{[...new Map(details.filter(d=>d.producto_publicado_id).map(d=>[String(d.producto_publicado_id),d])).values()].map(d=><option key={String(d.producto_publicado_id)} value={String(d.producto_publicado_id)}>{String(d.nombre_producto_snapshot)}</option>)}</select></label><label>Decisión<select required value={wasteDecision} onChange={e=>setWasteDecision(e.target.value)}><option value="">Selecciona</option>{wasteDecisions.map(d=><option key={String(d.id)} value={String(d.id)}>{label(String(d.nombre))}</option>)}</select></label><label>Cantidad<input required type="number" min="0.001" step="0.001" value={wasteQuantity} onChange={e=>setWasteQuantity(e.target.value)}/></label><label className="form-wide">Motivo<input required maxLength={500} value={wasteReason} onChange={e=>setWasteReason(e.target.value)}/></label><button className="primary-button" disabled={saving||!online||!wasteProduct}>{saving?'Guardando…':'Registrar merma'}</button></form></div><div className="panel data-preview order-management"><div className="panel-heading"><div><h3>Historial de mermas</h3><p>Registros capturados por tu cuenta.</p></div></div>{wastes.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Producto</th><th>Decisión</th><th>Cantidad</th><th>Motivo</th></tr></thead><tbody>{wastes.map(w=><tr key={String(w.id)}><td>{dateTime(w.creado_en)}</td><td>{String(((w.productos_publicados as Row|null)?.productos as Row|null)?.nombre??'Producto')}</td><td>{String((w.decisiones_merma as Row|null)?.nombre??'—')}</td><td>{String(w.cantidad)}</td><td>{String(w.motivo)}</td></tr>)}</tbody></table></div>:<div className="empty-table"><strong>No hay mermas registradas</strong></div>}</div></>}
        {section==='recolecciones'&&<><div className="panel data-preview order-management"><div className="panel-heading"><div><h3>{pickupEditingId?'Editar recolección':'Programar recolección'}</h3><p>Solo se puede agendar una por agricultor y fecha.</p></div></div><form className="module-form" onSubmit={e=>void schedulePickup(e)}><label>Agricultor<select required value={pickupFarmer} onChange={e=>setPickupFarmer(e.target.value)}><option value="">Selecciona agricultor</option>{farmers.map(f=><option key={String(f.id)} value={String(f.id)}>{String(f.nombres)} {String(f.apellido_paterno)}</option>)}</select></label><label>Fecha<input required type="date" min={new Date().toISOString().slice(0,10)} value={pickupDate} onChange={e=>setPickupDate(e.target.value)}/></label><label>Hora inicial<input type="time" value={pickupStart} onChange={e=>setPickupStart(e.target.value)}/></label><label>Hora final<input type="time" value={pickupEnd} onChange={e=>setPickupEnd(e.target.value)}/></label><label className="form-wide">Comentarios<input maxLength={1000} value={pickupNotes} onChange={e=>setPickupNotes(e.target.value)}/></label><div className="seller-postal-lookup"><label>Código postal<input inputMode="numeric" autoComplete="postal-code" maxLength={5} pattern="[0-9]{5}" required value={pickupPostalCode} onChange={e=>{setPickupPostalCode(e.target.value.replace(/\D/g,'').slice(0,5));setPostalLookup(null);setPickupLocality('')}} placeholder="63800"/></label><button type="button" className="secondary-button" disabled={lookingUpPostalCode||!online||pickupPostalCode.length!==5} onClick={()=>void lookupPostalCode()}>{lookingUpPostalCode?'Consultando…':'Buscar localidad'}</button></div>{postalLookup&&<><p className="form-wide muted">{postalLookup.municipio}, {postalLookup.estado}</p><label>Localidad / colonia<select id="pickup-locality" required value={pickupLocality} onChange={e=>setPickupLocality(e.target.value)}><option value="">Selecciona localidad</option>{postalLookup.colonias.map(colonia=><option key={colonia} value={colonia}>{colonia}</option>)}</select></label><label>Domicilio y referencias<input required maxLength={250} value={pickupAddress} onChange={e=>setPickupAddress(e.target.value)} placeholder="Calle, número y referencias"/></label></>}<div className="seller-pay-form"><button className="primary-button" disabled={saving||!online||!farmers.length}>{saving?'Guardando…':pickupEditingId?'Guardar cambios':'Agendar recolección'}</button>{pickupEditingId&&<button type="button" className="secondary-button" disabled={saving} onClick={cancelPickupEdit}>Cancelar edición</button>}</div></form></div><div className="panel data-preview order-management"><div className="panel-heading"><div><h3>Mi agenda</h3><p>{pickups.length} recolecciones programadas.</p></div></div>{pickups.length?<div className="table-scroll"><table className="data-table"><thead><tr><th>Agricultor</th><th>Ubicación</th><th>Fecha</th><th>Horario</th><th>Estado</th><th>Comentarios</th><th>Acción</th></tr></thead><tbody>{pickups.map(p=><tr key={String(p.id)}><td>{`${farmers.find(f=>f.id===p.agricultor_id)?.nombres??''} ${farmers.find(f=>f.id===p.agricultor_id)?.apellido_paterno??''}`.trim()||'Agricultor'}</td><td>{[p.domicilio_recoleccion,p.localidad,p.municipio,p.estado_ubicacion,p.codigo_postal].filter(Boolean).join(', ')||'—'}</td><td>{date(p.fecha)}</td><td>{String(p.hora_inicio??'—')} – {String(p.hora_fin??'—')}</td><td>{label(String(p.estado))}</td><td>{String(p.comentarios??'—')}</td><td>{p.estado==='pendiente'?<span className="seller-pay-form"><button className="secondary-button compact-button" disabled={saving||!online} onClick={()=>editPickup(p)}>Editar</button><button className="secondary-button compact-button" disabled={saving||!online} onClick={()=>void changePickup(String(p.id),'en_ruta')}>Iniciar ruta</button><button className="secondary-button compact-button" disabled={saving||!online} onClick={()=>void changePickup(String(p.id),'cancelada')}>Cancelar</button></span>:p.estado==='en_ruta'?<button className="secondary-button compact-button" disabled={saving||!online} onClick={()=>void changePickup(String(p.id),'recolectada')}>Marcar recolectada</button>:'—'}</td></tr>)}</tbody></table></div>:<div className="empty-table"><strong>No tienes recolecciones programadas</strong></div>}</div></>}
      </>}</section><footer className="page-footer"><span>© 2026 Rassa JALA</span><span><ShieldCheck size={13}/> Tus pedidos están protegidos por permisos de acceso</span><span><UserRound size={14}/> Vendedor</span></footer>
    </main>
  </div>
}

function label(value: string) { return value.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toLocaleUpperCase()) }
function money(value: number) { return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value) }
function date(value: unknown) { return value ? new Date(String(value)).toLocaleDateString('es-MX') : '—' }
function dateTime(value: unknown) { return value ? new Date(String(value)).toLocaleString('es-MX') : '—' }
function initials(profile: Profile) { return `${profile.nombres?.[0] ?? 'R'}${profile.apellido_paterno?.[0] ?? 'J'}`.toUpperCase() }
function fullName(profile: Profile) { return `${profile.nombres} ${profile.apellido_paterno}`.trim() }
