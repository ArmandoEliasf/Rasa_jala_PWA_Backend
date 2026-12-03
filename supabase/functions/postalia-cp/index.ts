import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
})

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return reply({ error: 'Método no permitido' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const postaliaToken = Deno.env.get('POSTALIA_API_TOKEN')
  if (!url || !serviceKey || !postaliaToken) return reply({ error: 'La función no está configurada' }, 500)

  const token = request.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return reply({ error: 'Se requiere una sesión autenticada' }, 401)
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: authData, error: authError } = await admin.auth.getUser(token)
  if (authError || !authData.user) return reply({ error: 'La sesión no es válida' }, 401)
  const { data: profile, error: profileError } = await admin.from('perfiles')
    .select('activo,roles!inner(nombre)').eq('id', authData.user.id).maybeSingle()
  const role = Array.isArray(profile?.roles) ? profile.roles[0]?.nombre : profile?.roles?.nombre
  if (profileError || !profile?.activo || !['vendedor', 'administrador'].includes(role)) {
    return reply({ error: 'Solo un vendedor o administrador activo puede consultar códigos postales' }, 403)
  }

  let body: Record<string, unknown>
  try {
    const value: unknown = await request.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) return reply({ error: 'El cuerpo debe ser un objeto JSON' }, 400)
    body = value as Record<string, unknown>
  } catch { return reply({ error: 'El cuerpo debe ser JSON válido' }, 400) }

  const postalCode = typeof body.codigo_postal === 'string' ? body.codigo_postal.trim() : ''
  if (!/^\d{5}$/.test(postalCode)) return reply({ error: 'El código postal debe tener cinco dígitos' }, 400)

  try {
    const response = await fetch(`https://postalia.com.mx/api/codigos-postales/${postalCode}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${postaliaToken}` },
      signal: AbortSignal.timeout(8000),
    })
    const result: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      return reply({ error: response.status === 404 ? 'No se encontró ese código postal' : 'Postalia no pudo completar la consulta' }, response.status === 404 ? 404 : 502)
    }
    if (!result || typeof result !== 'object') return reply({ error: 'Postalia devolvió una respuesta no válida' }, 502)
    const data = result as Record<string, unknown>
    if (typeof data.estado !== 'string' || typeof data.municipio !== 'string' || !Array.isArray(data.colonias)) {
      return reply({ error: 'La respuesta de Postalia no tiene el formato esperado' }, 502)
    }
    const colonias = data.colonias.filter((item): item is string => typeof item === 'string')
    return reply({ codigo_postal: postalCode, estado: data.estado, municipio: data.municipio, zona: typeof data.zona === 'string' ? data.zona : null, colonias })
  } catch {
    return reply({ error: 'No se pudo conectar con Postalia. Intenta de nuevo.' }, 502)
  }
})
