import type { Profile } from '../types'

type CatalogTable = 'productos' | 'categorias' | 'unidades' | 'municipios' | 'localidades'
type CatalogRow = Record<string, unknown> & { id: string }
type CatalogWrite = {
  id: string
  userId: string
  table: CatalogTable
  rowId: string
  operation: 'insert' | 'update'
  payload: Record<string, unknown>
  createdAt: number
  lastError?: string
}
type CachedRows = { key: string; userId: string; table: CatalogTable; rows: CatalogRow[]; savedAt: number }
type CachedProfile = { userId: string; profile: Profile; savedAt: number }
type OfflineJob =
  | { id: string; userId: string; createdAt: number; kind: 'rpc'; rpc: 'vendedor_avanzar_pedido'; args: { p_pedido_id: string; p_nuevo_estado: string }; lastError?: string }
  | { id: string; userId: string; createdAt: number; kind: 'chat-message'; messageId: string; conversationId: string; senderId: string; content: string | null; file?: Blob; fileName?: string; mimeType?: string; byteSize?: number; lastError?: string }

const DB_NAME = 'rassa-offline-v1'
const DB_VERSION = 2
const QUEUE_CHANGED = 'rassa-offline-queue-changed'
const SYNC_COMPLETE = 'rassa-offline-sync-complete'

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('catalog-cache')) db.createObjectStore('catalog-cache', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('catalog-queue')) db.createObjectStore('catalog-queue', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('profile-cache')) db.createObjectStore('profile-cache', { keyPath: 'userId' })
      if (!db.objectStoreNames.contains('data-cache')) db.createObjectStore('data-cache', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('offline-jobs')) db.createObjectStore('offline-jobs', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacenamiento local.'))
  })
}

async function storeRequest<T>(storeName: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode)
      const request = run(tx.objectStore(storeName))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Falló el almacenamiento local.'))
      tx.onabort = () => reject(tx.error ?? new Error('Se canceló el almacenamiento local.'))
    })
  } finally {
    db.close()
  }
}

function emit(name: string) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name))
}

export function isNetworkError(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : error && typeof error === 'object' && 'message' in error
      ? String(error.message)
      : String(error ?? '')
  return !navigator.onLine || /failed to fetch|network|offline|connection|timed? ?out|load failed/i.test(message)
}

export async function cacheProfile(profile: Profile) {
  try { await storeRequest('profile-cache', 'readwrite', (store) => store.put({ userId: profile.id, profile, savedAt: Date.now() })) } catch { /* Keep online sign-in usable if local storage is unavailable. */ }
}

export async function getCachedProfile(userId: string) {
  const result = await storeRequest<CachedProfile | undefined>('profile-cache', 'readonly', (store) => store.get(userId))
  return result?.profile ?? null
}

export async function saveOfflineDataset<T>(userId: string, name: string, value: T) {
  try { await storeRequest('data-cache', 'readwrite', (store) => store.put({ key: `${userId}:${name}`, userId, name, value, savedAt: Date.now() })) } catch { /* Caching is best-effort; an online action should still complete. */ }
}

export async function getOfflineDataset<T>(userId: string, name: string) {
  const result = await storeRequest<{ value: T } | undefined>('data-cache', 'readonly', (store) => store.get(`${userId}:${name}`))
  return result?.value ?? null
}

export async function saveCatalogRows(userId: string, table: CatalogTable, rows: CatalogRow[]) {
  const value: CachedRows = { key: `${userId}:${table}`, userId, table, rows, savedAt: Date.now() }
  try { await storeRequest('catalog-cache', 'readwrite', (store) => store.put(value)) } catch { /* Keep the online catalog usable if the browser quota is exhausted. */ }
}

export async function getCatalogRows(userId: string, table: CatalogTable) {
  const cached = await storeRequest<CachedRows | undefined>('catalog-cache', 'readonly', (store) => store.get(`${userId}:${table}`))
  const rows = cached?.rows ?? []
  const writes = await getCatalogWrites(userId, table)
  const projected = new Map(rows.map((row) => [row.id, { ...row }]))
  for (const write of writes) {
    if (write.operation === 'insert') projected.set(write.rowId, { id: write.rowId, ...write.payload, __offlinePending: true, __offlineError: write.lastError })
    else {
      const current = projected.get(write.rowId)
      if (current) projected.set(write.rowId, { ...current, ...write.payload, __offlinePending: true, __offlineError: write.lastError })
    }
  }
  return [...projected.values()]
}

export async function getCatalogWrites(userId: string, table?: CatalogTable) {
  const writes = await storeRequest<CatalogWrite[]>('catalog-queue', 'readonly', (store) => store.getAll())
  return writes.filter((write) => write.userId === userId && (!table || write.table === table)).sort((a, b) => a.createdAt - b.createdAt)
}

export async function queueCatalogWrite(write: Omit<CatalogWrite, 'id' | 'createdAt'>) {
  const writes = await storeRequest<CatalogWrite[]>('catalog-queue', 'readonly', (store) => store.getAll())
  const existing = writes.find((item) => item.userId === write.userId && item.table === write.table && item.rowId === write.rowId)
  const value: CatalogWrite = existing
    ? { ...existing, payload: { ...existing.payload, ...write.payload }, lastError: undefined }
    : { ...write, id: crypto.randomUUID(), createdAt: Date.now() }
  await storeRequest('catalog-queue', 'readwrite', (store) => store.put(value))
  emit(QUEUE_CHANGED)
}

export async function queueSellerOrderAdvance(userId: string, orderId: string, newState: string) {
  const job: OfflineJob = { id: crypto.randomUUID(), userId, createdAt: Date.now(), kind: 'rpc', rpc: 'vendedor_avanzar_pedido', args: { p_pedido_id: orderId, p_nuevo_estado: newState } }
  await storeRequest('offline-jobs', 'readwrite', (store) => store.put(job))
  emit(QUEUE_CHANGED)
}

export async function queueChatMessage(message: Omit<Extract<OfflineJob, { kind: 'chat-message' }>, 'id' | 'createdAt'>) {
  const job: OfflineJob = { ...message, id: crypto.randomUUID(), createdAt: Date.now() }
  await storeRequest('offline-jobs', 'readwrite', (store) => store.put(job))
  emit(QUEUE_CHANGED)
}

export async function getQueuedChatMessages(userId: string, conversationId: string) {
  const jobs = await storeRequest<OfflineJob[]>('offline-jobs', 'readonly', (store) => store.getAll())
  return jobs.filter((job): job is Extract<OfflineJob, { kind: 'chat-message' }> => job.userId === userId && job.kind === 'chat-message' && job.conversationId === conversationId).sort((a, b) => a.createdAt - b.createdAt)
}

export async function getOfflinePendingCount(userId: string) {
  const [writes, jobs] = await Promise.all([
    getCatalogWrites(userId),
    storeRequest<OfflineJob[]>('offline-jobs', 'readonly', (store) => store.getAll()),
  ])
  return writes.length + jobs.filter((job) => job.userId === userId).length
}

export function onOfflineQueueChange(callback: () => void) {
  window.addEventListener(QUEUE_CHANGED, callback)
  return () => window.removeEventListener(QUEUE_CHANGED, callback)
}

export function onOfflineSyncComplete(callback: () => void) {
  window.addEventListener(SYNC_COMPLETE, callback)
  return () => window.removeEventListener(SYNC_COMPLETE, callback)
}

export async function syncCatalogWrites(client: NonNullable<typeof import('./supabase').supabase>) {
  if (!navigator.onLine) return
  const { data: { user } } = await client.auth.getUser()
  if (!user) return
  const writes = await getCatalogWrites(user.id)
  for (const write of writes) {
    const result = write.operation === 'insert'
      ? await client.from(write.table).upsert({ id: write.rowId, ...write.payload }, { onConflict: 'id' })
      : await client.from(write.table).update(write.payload).eq('id', write.rowId)
    if (result.error) {
      if (isNetworkError(result.error)) return
      await storeRequest('catalog-queue', 'readwrite', (store) => store.put({ ...write, lastError: result.error.message }))
      emit(QUEUE_CHANGED)
      continue
    }
    await storeRequest('catalog-queue', 'readwrite', (store) => store.delete(write.id))
  }
  const jobs = await storeRequest<OfflineJob[]>('offline-jobs', 'readonly', (store) => store.getAll())
  for (const job of jobs.filter((item) => item.userId === user.id).sort((a, b) => a.createdAt - b.createdAt)) {
    let jobError: { message: string } | null = null
    if (job.kind === 'rpc') {
      const { error } = await client.rpc(job.rpc, job.args)
      jobError = error
    } else {
      let path: string | null = null
      if (job.file) {
        const extension = job.fileName?.split('.').pop()?.toLowerCase() || 'img'
        path = `${job.senderId}/${job.conversationId}/${job.messageId}.${extension}`
        const { error } = await client.storage.from('chat-images').upload(path, job.file, { contentType: job.mimeType, upsert: true })
        if (error) jobError = error
      }
      if (!jobError) {
        const { error } = await client.from('mensajes').upsert({ id: job.messageId, conversacion_id: job.conversationId, emisor_id: job.senderId, contenido: job.content }, { onConflict: 'id' })
        jobError = error
      }
      if (!jobError && path && job.file) {
        const { error } = await client.from('adjuntos_mensaje').upsert({ mensaje_id: job.messageId, subido_por: job.senderId, ruta_storage: path, nombre_archivo: job.fileName || 'imagen', mime_type: job.mimeType || 'image/jpeg', bytes: job.byteSize || job.file.size }, { onConflict: 'ruta_storage' })
        jobError = error
      }
    }
    if (jobError) {
      if (isNetworkError(jobError)) return
      await storeRequest('offline-jobs', 'readwrite', (store) => store.put({ ...job, lastError: jobError?.message }))
      continue
    }
    await storeRequest('offline-jobs', 'readwrite', (store) => store.delete(job.id))
  }
  emit(QUEUE_CHANGED)
  emit(SYNC_COMPLETE)
}

export const offlineEvents = { queueChanged: QUEUE_CHANGED, syncComplete: SYNC_COMPLETE }
