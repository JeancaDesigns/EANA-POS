import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Roles que un admin de restaurante puede asignar. 'dev' solo lo asigna otro dev.
const STAFF_ROLES = ['admin', 'cajero', 'mesero', 'cocina', 'domiciliario']

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { email, password, name, username, roles, restaurant_id } = await req.json()

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    // ── Verificar quién llama ────────────────────────────────────────────────
    // verify_jwt también acepta la llave anon, así que hay que exigir un usuario real.
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '')
    const { data: { user: callerUser } } = await supabaseAdmin.auth.getUser(jwt)
    if (!callerUser) return json({ error: 'No autorizado' }, 401)

    // Una cuenta puede tener una membresía (fila de users) por restaurante
    const { data: callerRows } = await supabaseAdmin
      .from('users')
      .select('roles, restaurant_id')
      .eq('auth_user_id', callerUser.id)
      .eq('active', true)

    const callerIsDev = (callerRows || []).some((r: { roles?: string[] | null; restaurant_id?: string | null }) => r.roles?.includes('dev'))
    const adminDe = (callerRows || []).filter((r: { roles?: string[] | null; restaurant_id?: string | null }) => r.roles?.includes('admin')).map((r: { roles?: string[] | null; restaurant_id?: string | null }) => r.restaurant_id)

    // Un admin solo agrega personal a un restaurante donde es admin; el dev, a cualquiera.
    const targetRestaurantId = callerIsDev
      ? (restaurant_id ?? callerRows?.[0]?.restaurant_id)
      : (adminDe.includes(restaurant_id) ? restaurant_id : adminDe[0])
    if (!targetRestaurantId || (!callerIsDev && !adminDe.includes(targetRestaurantId))) {
      return json({ error: 'No autorizado' }, 403)
    }

    const safeRoles: string[] = (Array.isArray(roles) ? roles : [roles]).filter(Boolean)
    const allowedRoles = callerIsDev ? [...STAFF_ROLES, 'dev'] : STAFF_ROLES
    if (safeRoles.length === 0 || safeRoles.some((r: string) => !allowedRoles.includes(r))) {
      return json({ error: 'Rol no permitido' }, 403)
    }

    const correo = String(email || '').trim().toLowerCase()
    // El usuario puede repetirse solo entre las membresías de la misma persona (trigger en la base)
    const fila = (authId: string, usuario: string | null) => ({
      auth_user_id: authId,
      restaurant_id: targetRestaurantId,
      name,
      username: usuario,
      email: correo,
      roles: safeRoles,
      active: true,
    })

    // ¿Ya tiene cuenta (trabaja en otro restaurante)? Se le agrega este restaurante con
    // la misma cuenta y la misma clave: no se crea otra ni se le cambia la clave.
    const { data: existente } = await supabaseAdmin
      .from('users').select('auth_user_id, restaurant_id, username')
      .ilike('email', correo.replace(/[\\%_]/g, '\\$&'))
      .not('auth_user_id', 'is', null)
    const cuentaExistente = existente?.[0]?.auth_user_id
    if (cuentaExistente) {
      if (existente!.some((e: { auth_user_id?: string | null; restaurant_id?: string | null }) => e.auth_user_id === cuentaExistente && e.restaurant_id === targetRestaurantId)) {
        return json({ error: 'Esta persona ya está en este restaurante' }, 400)
      }
      // Mismo usuario que ya tiene (o el que escribieron, si es suyo o está libre)
      const suyo = existente!.find((e: { username?: string | null }) => e.username)?.username ?? null
      const { error: dbError } = await supabaseAdmin.from('users').insert(fila(cuentaExistente, username || suyo))
      if (dbError) return json({ error: dbError.message }, 400)
      return json({ success: true, enlazada: true })
    }

    // ── Crear usuario ────────────────────────────────────────────────────────
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: correo,
      password,
      user_metadata: {},
      email_confirm: true,
      app_metadata: { provider: 'email', providers: ['email'] },
    })

    if (authError) {
      console.error(authError)
      return json({ error: authError.message }, 400)
    }

    const { error: dbError } = await supabaseAdmin.from('users').insert(fila(authData.user.id, username || null))

    if (dbError) {
      console.error(dbError)
      // No dejar el usuario de Auth huérfano: si no, el email queda "ya registrado"
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
      return json({ error: dbError.message }, 400)
    }

    return json({ success: true })
  } catch (error) {
    return json({ error: error.message }, 400)
  }
})
