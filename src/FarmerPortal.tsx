import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, CalendarDays, CircleHelp, Leaf, LogOut, Moon, Package, Plus, ShieldCheck, ShoppingBasket, Sun, Truck, UserRound } from 'lucide-react'
import { supabase } from './lib/supabase'
import { getOfflineDataset, isNetworkError, onOfflineSyncComplete, saveOfflineDataset } from './lib/offline'
import type { Profile } from './types'

type Row = Record<string, unknown>

const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0)
const dateText = (value: unknown) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX') : '—'
const title = (value: string) => value.replaceAll('_', ' ').replace(/^\w/, (c) => c.toLocaleUpperCase())

const nextMonday = () => {
  const date = new Date()
  const offset = ((8 - date.getDay()) % 7) || 7
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function FarmerPortal({ profile, dark, toggleTheme, onSignOut }: { profile: Profile; dark: boolean; toggleTheme: () => void; onSignOut: () => Promise<void> }) {
  const [publications, setPublications] = useState<Row[]>([])
  const [products, setProducts] = useState<{ id: string; nombre: string }[]>([])
  const [units, setUnits] = useState<{ id: string; nombre: string }[]>([])
  const [selectedPubId, setSelectedPubId] = useState('')
  const [pubItems, setPubItems] = useState<Row[]>([])
  const [newPubDate, setNewPubDate] = useState(nextMonday())
  const [newPubEstado, setNewPubEstado] = useState<string>('borrador')
  const [newItem, setNewItem] = useState({ producto_id: '', unidad_id: '', precio: '', stock: '' })
  const [newPickupDate, setNewPickupDate] = useState('')
  const [newPickupStart, setNewPickupStart] = useState('')
  const [newPickupEnd, setNewPickupEnd] = useState('')
  const [newPickupComment, setNewPickupComment] = useState('')
  const [pickups, setPickups] = useState<Row[]>([])
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [reload, setReload] = useState(0)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [monday, setMonday] = useState(new Date().getDay() === 1)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    const unsubscribe = onOfflineSyncComplete(() => setReload((v) => v + 1))
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); unsubscribe() }
  }, [])

  useEffect(() => {
    setMonday(new Date().getDay() === 1)
  }, [])

  useEffect(() => {
    if (!supabase) return
    let live = true
    setError('')
    void (async () => {
      const [cachedPubs, cachedItems, cachedPickups] = await Promise.all([
        getOfflineDataset<Row[]>(profile.id, 'farmer-publications'),
        getOfflineDataset<Row[]>(profile.id, 'farmer-items'),
        getOfflineDataset<Row[]>(profile.id, 'farmer-pickups'),
      ])
      if (!live) return
      if (cachedPubs) setPublications(cachedPubs)
      if (cachedItems) setPubItems(cachedItems)
      if (cachedPickups) setPickups(cachedPickups)
      if (!navigator.onLine) return
      const [pubResult, prodResult, unitResult, pickResult] = await Promise.all([
        supabase.from('publicaciones_semanales').select('*').eq('agricultor_id', profile.id).order('fecha_publicacion', { ascending: false }).limit(200),
        supabase.from('productos').select('id,nombre').eq('activo', true).order('nombre'),
        supabase.from('unidades').select('id,nombre').eq('activa', true).order('nombre'),
        supabase.from('recolecciones').select('*').eq('agricultor_id', profile.id).order('fecha', { ascending: false }).limit(200),
      ])
      if (!live) return
      if (pubResult.error && !isNetworkError(pubResult.error)) setError(pubResult.error.message)
      if (prodResult.error && !isNetworkError(prodResult.error)) setError(prodResult.error.message)
      if (unitResult.error && !isNetworkError(unitResult.error)) setError(unitResult.error.message)
      if (pickResult.error && !isNetworkError(pickResult.error)) setError(pickResult.error.message)

      const pubs = (pubResult.data ?? []) as Row[]
      setPublications(pubs)
      await saveOfflineDataset(profile.id, 'farmer-publications', pubs)
      setProducts((prodResult.data ?? []) as { id: string; nombre: string }[])
      setUnits((unitResult.data ?? []) as { id: string; nombre: string }[])
      const pickupsData = (pickResult.data ?? []) as Row[]
      setPickups(pickupsData)
      await saveOfflineDataset(profile.id, 'farmer-pickups', pickupsData)

      if (selectedPubId) {
        const { data: items, error: itemsError } = await supabase.from('productos_publicados').select('*').eq('publicacion_id', selectedPubId).order('creado_en')
        if (!live) return
        if (itemsError) setError(itemsError.message)
        else { setPubItems((items ?? []) as Row[]); await saveOfflineDataset(profile.id, 'farmer-items', (items ?? []) as Row[]) }
      }
    })().catch((cause) => { if (!isNetworkError(cause)) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar las publicaciones.') })
    return () => { live = false }
  }, [profile.id, reload, selectedPubId])

  const filteredPubs = useMemo(() => publications.filter((p) => {
    const matchesSearch = `${String(p.fecha_publicacion ?? '')} ${String(p.estado ?? '')}`.toLowerCase().includes(search.trim().toLowerCase())
    return matchesSearch
  }), [publications, search])

  const selectedPublication = publications.find((p) => String(p.id) === selectedPubId)

  const createPublication = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !newPubDate) return
    setSaving(true); setError(''); setMessage('')
    if (newPubEstado === 'publicada' && !monday) { setError('Las publicaciones solo pueden publicarse los lunes.'); setSaving(false); return }
    const { data, error: createError } = await supabase.from('publicaciones_semanales')
      .insert({ agricultor_id: profile.id, fecha_publicacion: newPubDate, estado: newPubEstado }).select('id').single()
    if (createError) { setError(createError.message); setSaving(false); return }
    setMessage('Ciclo creado. Agrega productos antes de publicar.')
    setSelectedPubId(data.id)
    setNewPubDate(nextMonday())
    setReload((v) => v + 1)
    setSaving(false)
  }

  const changePublication = async (estado: 'publicada' | 'cerrada') => {
    if (!supabase || !selectedPubId) return
    if (estado === 'publicada' && !monday) { setError('Solo se pueden publicar ciclos los lunes.'); return }
    setSaving(true); setError(''); setMessage('')
    const { error: updateError } = await supabase.from('publicaciones_semanales').update({ estado }).eq('id', selectedPubId)
    if (updateError) { setError(updateError.message); setSaving(false); return }
    setMessage(`Ciclo ${estado === 'publicada' ? 'publicado' : 'cerrado'}.`)
    setSelectedPubId('')
    setReload((v) => v + 1)
    setSaving(false)
  }

  const addWeeklyProduct = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !selectedPubId) return
    const publication = publications.find((p) => String(p.id) === selectedPubId)
    if (publication?.estado !== 'borrador') { setError('Solo puedes modificar productos de un ciclo en borrador.'); return }
    const stock = Number(newItem.stock)
    if (!Number.isFinite(stock) || stock <= 0) { setError('El stock debe ser mayor a cero.'); return }
    setSaving(true); setError(''); setMessage('')
    const { error: insertError } = await supabase.from('productos_publicados').insert({
      publicacion_id: selectedPubId, producto_id: newItem.producto_id, unidad_id: newItem.unidad_id,
      precio: Number(newItem.precio), stock_inicial: stock, stock_disponible: stock, activo: true,
    })
    if (insertError) { setError(insertError.message); setSaving(false); return }
    setMessage('Producto agregado al ciclo.')
    setNewItem({ producto_id: '', unidad_id: '', precio: '', stock: '' })
    const { data: items, error: itemsError } = await supabase.from('productos_publicados').select('*').eq('publicacion_id', selectedPubId).order('creado_en')
    if (itemsError) setError(itemsError.message)
    else { setPubItems((items ?? []) as Row[]); await saveOfflineDataset(profile.id, 'farmer-items', (items ?? []) as Row[]) }
    setSaving(false)
  }

  const createPickup = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !newPickupDate) return
    setSaving(true); setError(''); setMessage('')
    const { error: insertError } = await supabase.from('recolecciones').insert({
      agricultor_id: profile.id, fecha: newPickupDate, hora_inicio: newPickupStart || null, hora_fin: newPickupEnd || null, comentarios: newPickupComment || null,
    })
    if (insertError) { setError(insertError.message); setSaving(false); return }
    setMessage('Recolección programada.')
    setNewPickupDate(''); setNewPickupStart(''); setNewPickupEnd(''); setNewPickupComment('')
    const { data: pickupsData, error: pickError } = await supabase.from('recolecciones').select('*').eq('agricultor_id', profile.id).order('fecha', { ascending: false }).limit(200)
    if (pickError) setError(pickError.message)
    else { setPickups(pickupsData as Row[]); await saveOfflineDataset(profile.id, 'farmer-pickups', pickupsData as Row[]) }
    setSaving(false)
  }

  const changePickup = async (id: string, estado: string) => {
    if (!supabase) return
    setSaving(true); setError(''); setMessage('')
    const { error: e } = await supabase.from('recolecciones').update({ estado }).eq('id', id)
    if (e) { setError(e.message); setSaving(false); return }
    setMessage(`Recolección ${title(estado).toLocaleLowerCase()}.`)
    const { data: pickupsData, error: pickError } = await supabase.from('recolecciones').select('*').eq('agricultor_id', profile.id).order('fecha', { ascending: false }).limit(200)
    if (pickError) setError(pickError.message)
    else { setPickups(pickupsData as Row[]); await saveOfflineDataset(profile.id, 'farmer-pickups', pickupsData as Row[]) }
    setSaving(false)
  }

  const displayValue = (value: unknown) => {
    if (value === null || value === undefined || value === '') return '—'
    if (typeof value === 'boolean') return value ? 'Sí' : 'No'
    if (typeof value === 'object') return JSON.stringify(value)
    const text = String(value)
    return text.length > 48 ? `${text.slice(0, 45)}…` : text
  }

  const initials = (p: Profile) => `${p.nombres?.[0] ?? 'A'}${p.apellido_paterno?.[0] ?? 'G'}`.toUpperCase()

  return <div className="app-shell">
    <aside className="sidebar"><div className="sidebar-top"><div className="brand-lockup"><div className="brand-mark"><Leaf size={21} /></div><div><strong>rassa</strong><span>JALA · ALIMENTACIÓN LOCAL</span></div></div></div>
      <div className="workspace-switch"><div className="workspace-icon"><Leaf size={16} /></div><div><strong>Rassa JALA</strong><span>Mi espacio agrícola</span></div></div>
      <nav className="primary-nav"><div className="nav-group"><span className="nav-label">AGRICULTOR</span><button className="nav-item selected"><Package size={17} /><span>Publicaciones y stock</span></button></div></nav>
      <div className="sidebar-bottom"><div className={`offline-pill ${online ? '' : 'offline'}`}><span className="online-indicator" />{online ? 'Conectado' : 'Sin conexión'}<span className="offline-caption">· {online ? 'catálogo en línea' : 'últimos datos guardados'}</span></div><div className="side-user"><div className="avatar avatar-green">{initials(profile)}</div><div className="side-user-text"><strong>{profile.nombres} {profile.apellido_paterno}</strong><span>Agricultor</span></div><button className="icon-button side-logout" title="Cerrar sesión" onClick={() => void onSignOut()}><LogOut size={16} /></button></div></div>
    </aside>
    <main className="main-area"><header className="topbar"><div className="breadcrumbs"><span>Rassa JALA</span><ArrowRight size={13} /><strong>Mis publicaciones</strong></div><div className="topbar-actions"><span className="top-date"><span className="today-dot" /> Operación activa</span><button className="icon-button theme-button" title={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'} onClick={toggleTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><button className="top-profile" onClick={() => setSelectedPubId('')}>{initials(profile)}</button></div></header>
      <section className="page-content">
        {selectedPubId && selectedPublication && <section className="panel data-preview pub-detail"><div className="panel-heading"><div><h3>Ciclo {dateText(selectedPublication.fecha_publicacion)}</h3><p>Estado: {title(String(selectedPublication.estado))}</p></div><button className="secondary-button compact-button" onClick={() => setSelectedPubId('')}>Cerrar detalle</button></div>
          {selectedPublication.estado === 'borrador' && <>
            <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><Package size={14} /></span>PRODUCTOS DEL CICLO</div><h1>Agregar productos</h1><p>Selecciona productos, unidad, precio y stock para esta publicación.</p></div></div>
            {error && <div className="inline-notice"><CircleHelp size={16} />{error}</div>}
            {message && <div className="form-success">{message}</div>}
            <form className="module-form" onSubmit={(e) => void addWeeklyProduct(e)}>
              <label>Producto<select value={newItem.producto_id} required onChange={(e) => setNewItem((v) => ({ ...v, producto_id: e.target.value }))}><option value="">Selecciona producto</option>{products.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
              <label>Unidad<select value={newItem.unidad_id} required onChange={(e) => setNewItem((v) => ({ ...v, unidad_id: e.target.value }))}><option value="">Selecciona unidad</option>{units.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></label>
              <label>Precio (MXN)<input type="number" min="0" step="0.01" required value={newItem.precio} onChange={(e) => setNewItem((v) => ({ ...v, precio: e.target.value }))} /></label>
              <label>Stock<input type="number" min="0" step="0.001" required value={newItem.stock} onChange={(e) => setNewItem((v) => ({ ...v, stock: e.target.value }))} /></label>
              <button type="submit" className="primary-button" disabled={saving}><Plus size={14} /> Agregar producto</button>
            </form>
          </>}
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><ShoppingBasket size={14} /></span>PRODUCTOS PUBLICADOS</div><h1>Ítems del ciclo</h1><p>{pubItems.length} productos registrados</p></div></div>
          {pubItems.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Producto</th><th>Unidad</th><th>Precio</th><th>Stock inicial</th><th>Disponible</th><th>Activo</th></tr></thead><tbody>{pubItems.map((item) => <tr key={String(item.id)}><td>{displayValue(item.producto_id)}</td><td>{displayValue(item.unidad_id)}</td><td>{money(Number(item.precio ?? 0))}</td><td>{displayValue(item.stock_inicial)}</td><td>{displayValue(item.stock_disponible)}</td><td>{displayValue(item.activo)}</td></tr>)}</tbody></table></div> : <div className="empty-table"><Package size={26} /><strong>Sin productos</strong><span>Agrega productos al borrador para comenzar a vender.</span></div>}
          <div className="pub-actions">{selectedPublication.estado === 'borrador' ? <>
            <button className="secondary-button" disabled={!monday || saving} onClick={() => void changePublication('publicada')}>Publicar ciclo</button>
            <button className="status-toggle" disabled={saving} onClick={() => void changePublication('cerrada')}>Cerrar ciclo</button>
          </> : selectedPublication.estado === 'publicada' ? <button className="status-toggle" disabled={saving} onClick={() => void changePublication('cerrada')}>Cerrar ciclo</button> : <span className="muted">Ciclo cerrado</span>}</div>
        </section>}
        {!selectedPubId && <>
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><CalendarDays size={14} /></span>CICLOS SEMANALES</div><h1>Mis publicaciones</h1><p>Crea borradores, agrega productos y publica la oferta semanal.</p></div><div className="module-toolbar"><label><span>Buscar</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Fecha o estado" /></label></div></div>
          {!online && <div className="offline-sync-banner"><span className="offline-indicator" />Sin conexión. Se muestran los últimos ciclos consultados.</div>}
          {error && <div className="inline-notice"><CircleHelp size={16} />{error}</div>}
          {message && <div className="form-success">{message}</div>}
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><Plus size={14} /></span>NUEVO CICLO</div><h1>Crear publicación</h1><p>Los ciclos se crean para el próximo lunes.</p></div></div>
          <form className="module-form" onSubmit={(e) => void createPublication(e)}>
            <label>Fecha de publicación<input type="date" required value={newPubDate} onChange={(e) => setNewPubDate(e.target.value)} /></label>
            <label>Estado<select value={newPubEstado} onChange={(e) => setNewPubEstado(e.target.value)}><option value="borrador">Borrador</option><option value="publicada" disabled={!monday}>Publicada (solo lunes)</option></select></label>
            <button type="submit" className="primary-button" disabled={saving}><Plus size={14} /> Crear ciclo</button>
          </form>
          {!monday && <div className="inline-notice"><CircleHelp size={16} />Las publicaciones solo pueden publicarse los lunes.</div>}
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><CalendarDays size={14} /></span>MIS CICLOS</div><h1>Ciclos registrados</h1><p>{filteredPubs.length} publicaciones</p></div></div>
          {filteredPubs.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Estado</th><th>Ítems</th><th>Acciones</th></tr></thead><tbody>{filteredPubs.map((p) => <tr key={String(p.id)}><td>{dateText(p.fecha_publicacion)}</td><td>{title(String(p.estado))}</td><td>{pubItems.length}</td><td><div className="row-actions"><button className="secondary-button compact-button" onClick={() => { setSelectedPubId(String(p.id)) }}>Ver detalle</button>{p.estado === 'borrador' && <button className="status-toggle" onClick={() => setSelectedPubId(String(p.id))}>Gestionar</button>}</div></td></tr>)}</tbody></table></div> : <div className="empty-table"><CalendarDays size={26} /><strong>Sin ciclos</strong><span>Crea tu primera publicación semanal.</span></div>}
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><Truck size={14} /></span>RECOLECCIONES</div><h1>Agenda de recolecciones</h1><p>Programa visitas para retirar tus productos.</p></div></div>
          <form className="module-form" onSubmit={(e) => void createPickup(e)}>
            <label>Fecha<input type="date" required value={newPickupDate} onChange={(e) => setNewPickupDate(e.target.value)} /></label>
            <label>Hora inicial<input type="time" value={newPickupStart} onChange={(e) => setNewPickupStart(e.target.value)} /></label>
            <label>Hora final<input type="time" value={newPickupEnd} onChange={(e) => setNewPickupEnd(e.target.value)} /></label>
            <label className="form-wide">Notas<textarea value={newPickupComment} onChange={(e) => setNewPickupComment(e.target.value)} placeholder="Dirección o indicaciones" /></label>
            <button type="submit" className="primary-button" disabled={saving}><CalendarDays size={14} /> Programar recolección</button>
          </form>
          <div className="module-header"><div><div className="module-eyebrow"><span className="module-mark"><ShoppingBasket size={14} /></span>AGENDA</div><h1>Recolecciones programadas</h1><p>{pickups.length} visitas registradas</p></div></div>
          {pickups.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Horario</th><th>Estado</th><th>Notas</th><th>Acciones</th></tr></thead><tbody>{pickups.map((p) => <tr key={String(p.id)}><td>{dateText(p.fecha)}</td><td>{String(p.hora_inicio ?? '').slice(0, 5) || '—'}{p.hora_fin ? ` – ${String(p.hora_fin).slice(0, 5)}` : ''}</td><td>{title(String(p.estado))}</td><td>{displayValue(p.comentarios)}</td><td><div className="row-actions">{p.estado === 'pendiente' ? <><button className="status-toggle" onClick={() => void changePickup(String(p.id), 'en_ruta')}>En ruta</button><button className="status-toggle" onClick={() => void changePickup(String(p.id), 'cancelada')}>Cancelar</button></> : <span className="muted">{title(String(p.estado))}</span>}</div></td></tr>)}</tbody></table></div> : <div className="empty-table"><Truck size={26} /><strong>Sin recolecciones</strong><span>Programa tu primera recolección.</span></div>}
        </>}
      </section>
      <footer className="page-footer"><span>© 2026 Rassa JALA</span><span><ShieldCheck size={13} /> Tus datos están protegidos</span><span><UserRound size={14} /> Agricultor</span></footer>
    </main>
  </div>
}
