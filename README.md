# App Abogados

App web para el estudio jurídico de una abogada: casos, archivos de Google Drive (solo lectura), notas, alertas y recordatorios por email y Telegram, con roles (superadmin / abogado) y aislamiento por caso mediante RLS de Supabase.

Stack: Next.js 16 (App Router, TypeScript), Tailwind, Supabase (`@supabase/ssr`), zod, lucide-react, `google-auth-library`. Gestor: pnpm. Deploy: Vercel.

## Estructura

- `src/proxy.ts`: refresca la sesión, exige login y cierra la sesión de usuarios desactivados (en Next 16 `middleware` pasó a llamarse `proxy`).
- `src/lib/supabase/{client,server,admin}.ts`: clientes tipados. `admin` (service role) es solo servidor, para administración de usuarios, cron y webhook de Telegram.
- `src/lib/db-types.ts`: tipos escritos a mano a partir de las migraciones. Mantener sincronizado.
- `src/lib/env.ts`: lectura de variables requeridas con error claro si faltan.
- `src/lib/drive.ts`, `src/lib/case-drive.ts`: cliente REST de Drive y validación de acceso por caso.
- `src/lib/notifications/`: armado y envío de recordatorios (email con Resend, Telegram).
- `src/app/(app)/`: rutas autenticadas con sidebar (panel, casos, alertas, notificaciones, usuarios, perfil).
- `src/app/api/cron/reminders`, `src/app/api/telegram/webhook`: endpoints de cron y webhook.
- `supabase/migrations/`: `001_base.sql` (fuente de verdad), `002_telegram_link_tokens.sql`, `003_drive_folder_guard.sql`. Los cambios nuevos van en migraciones nuevas.

## Setup paso a paso

### 1. Dependencias y variables locales

```bash
pnpm install
cp .env.example .env.local   # completar los valores (ver tabla de variables)
pnpm dev
pnpm typecheck && pnpm lint && pnpm build
```

### 2. Base de datos (Supabase)

```bash
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push    # aplica 001, 002 y 003
```

Advertencia antes de aplicar `003_drive_folder_guard.sql` en una base que ya tenga casos: crea un índice único sobre `cases.drive_folder_id`, y falla si hay carpetas de Drive repetidas entre casos. Verificar primero:

```sql
select drive_folder_id, count(*), array_agg(id)
from public.cases
where drive_folder_id is not null
group by drive_folder_id
having count(*) > 1;
```

Si devuelve filas, desduplicar a mano y recién después hacer `db push`.

### 3. Google OAuth y Supabase Auth

1. Google Cloud Console > APIs y servicios > Credenciales: crear un cliente OAuth (aplicación web). Como URI de redirección autorizada, usar la callback de Supabase (`https://<PROJECT_REF>.supabase.co/auth/v1/callback`).
2. Supabase > Auth > Providers: habilitar Google y cargar el Client ID y el Client Secret.
3. Supabase > Auth > Sign In / Providers: **deshabilitar nuevos registros (signups)**. Los usuarios se habilitan desde `/usuarios`.
4. Supabase > Auth > URL Configuration: definir Site URL y agregar a Redirect URLs `https://<dominio>/auth/callback` (y `http://localhost:3000/auth/callback` para desarrollo).
5. Primer superadmin: crear el usuario en Auth (Dashboard > Authentication > Users, con el email de Google que va a usar) y ejecutar en el SQL Editor:

```sql
update public.profiles set role = 'superadmin' where email = '...';
```

### 4. Service account de Google Drive

1. Google Cloud Console: crear (o elegir) un proyecto, habilitar **Google Drive API** y crear una **service account** (IAM > Service Accounts). No necesita roles de proyecto.
2. En la service account: Keys > Add key > JSON. Se descarga `clave.json` (no commitearlo).
3. Codificarlo: `base64 -w0 clave.json` y cargar el resultado en `GOOGLE_SERVICE_ACCOUNT_JSON_B64` (`.env.local` y Vercel). Después borrar el archivo local.
4. Por cada caso: en Google Drive, compartir la carpeta del caso como **Lector** con el `client_email` de la service account (se muestra en la pestaña Archivos) y pegar el link o ID en Resumen > Carpeta de Drive. Solo el superadmin puede vincular carpetas.

### 5. Variables en Vercel

Cargar las 10 variables de la tabla siguiente en Vercel (Project Settings > Environment Variables) para Production (y Preview si se usa). Las que son secretos no deben llevar prefijo `NEXT_PUBLIC_`. Redeployar después de cambiarlas.

### 6. Cron y CRON_SECRET

`vercel.json` define el cron diario `/api/cron/reminders` a las 11:00 UTC (08:00 ART) y la región `gru1`. Generar el secreto con `openssl rand -hex 32` y cargarlo como `CRON_SECRET` en Vercel: Vercel lo envía como `Authorization: Bearer <CRON_SECRET>` y el endpoint rechaza cualquier otra solicitud. Los crons de Vercel solo corren en el deploy de producción.

### 7. Webhook de Telegram

1. Crear el bot con @BotFather; guardar el token (`TELEGRAM_BOT_TOKEN`) y el username sin `@` (`TELEGRAM_BOT_USERNAME`).
2. Generar un secreto aleatorio propio (`TELEGRAM_WEBHOOK_SECRET`, por ejemplo `openssl rand -hex 32`; solo `A-Z a-z 0-9 _ -`).
3. Registrar el webhook una vez por entorno (reemplazar los placeholders, no commitear valores reales):

```
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" -d "url=https://TU-APP.vercel.app/api/telegram/webhook" -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

### 8. Resend y dominio

1. Crear cuenta en resend.com y una API key (`RESEND_API_KEY`).
2. Agregar y verificar el dominio de envío en Resend (registros DNS SPF/DKIM).
3. Definir `EMAIL_FROM` con un remitente de ese dominio, por ejemplo `Estudio <avisos@tu-dominio.com>`.

## Variables de entorno

Las 10 están en `.env.example`. `.env.local` no se commitea.

| Variable | Para qué sirve | De dónde sale |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase (pública) | Supabase > Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clave anon/pública; el acceso real lo limita RLS | Supabase > Project Settings > API |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave service role, solo servidor (admin de usuarios, cron, webhook). Nunca con prefijo `NEXT_PUBLIC_` | Supabase > Project Settings > API |
| `CRON_SECRET` | Autentica la llamada del cron a `/api/cron/reminders` | Generar: `openssl rand -hex 32` |
| `RESEND_API_KEY` | Envío de emails de recordatorio | resend.com > API Keys |
| `EMAIL_FROM` | Remitente de los emails (dominio verificado) | Definido por el estudio; dominio verificado en Resend |
| `TELEGRAM_BOT_TOKEN` | Enviar mensajes y registrar el webhook | @BotFather |
| `TELEGRAM_BOT_USERNAME` | Armar el enlace `t.me/<bot>?start=<token>` de vinculación | @BotFather (sin `@`) |
| `TELEGRAM_WEBHOOK_SECRET` | Valida que el webhook venga de Telegram (`secret_token`) | Generar un valor aleatorio |
| `GOOGLE_SERVICE_ACCOUNT_JSON_B64` | JSON de la service account de Drive en base64 | Google Cloud Console > IAM > Service Accounts > Keys; `base64 -w0 clave.json` |

## Lista de verificación post-deploy

1. Login con Google de un usuario habilitado funciona; uno no habilitado ve "Tu cuenta no está habilitada".
2. Un admin crea un caso y un abogado que no es miembro **no lo ve** (ni en lista ni por URL directa).
3. El admin agrega al abogado como miembro del caso y el abogado **lo ve**.
4. Con una carpeta de Drive vinculada, pegar en la URL `?folder=<ID de una carpeta ajena al caso>` devuelve **404**.
5. Un abogado no puede vincular ni cambiar la carpeta de Drive de un caso.
6. En `/notificaciones`, "Procesar pendientes ahora" con una alerta próxima **entrega por email y por Telegram** (usuario con ambos canales activos y Telegram vinculado); las filas quedan `enviada`.
7. Los headers de seguridad están presentes (`curl -I https://<dominio>/login`): `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
8. `GET /api/cron/reminders` sin `Authorization` es rechazado; el webhook de Telegram sin `secret_token` correcto es rechazado.

## Supuestos

### Fase 1: base, auth y usuarios

- Next.js 16: se usa `src/proxy.ts` en lugar de `middleware.ts`. `next lint` ya no existe: `pnpm lint` ejecuta `eslint .`.
- TypeScript fijado en 6.x porque typescript-eslint todavía no soporta TS 7.
- `/auth/callback` siempre redirige a `/` (no se acepta un parámetro `next`, para evitar open redirect).
- Cuenta inexistente: Supabase devuelve un error en el callback (`signup_disabled`, "Database error saving new user", etc.). Cualquier error de tipo `server_error` o de signup se muestra como "Tu cuenta no está habilitada"; el resto como error genérico de inicio de sesión. El detalle queda en el log del servidor.
- Los mensajes de `/usuarios`, `/perfil` y `/login` viajan como códigos en el query string (`?ok=`, `?error=`, `?status=`) y se traducen en el servidor; no se muestra texto arbitrario de la URL.
- Invitar un usuario crea la cuenta en `auth.users` con `email_confirm: true` y sin contraseña; el usuario entra con Google usando ese mismo email (Supabase vincula por email verificado). No se envía ningún email de invitación.
- Un usuario sin perfil o con `active = false` se desloguea en `proxy.ts` (una consulta a `profiles` por request autenticado) y `requireProfile()` lo vuelve a verificar en el layout.
- La regla "no dejar sin superadmin activo" se verifica en el servidor con un conteo previo; no es atómica (dos acciones simultáneas podrían saltearla). Si hace falta, se refuerza con un trigger en una migración nueva.
- `/notificaciones` es solo superadmin (404 para otros). `/usuarios` igual.
- `notify_telegram` se puede tildar sin tener Telegram vinculado; no hay validación extra (el recordatorio queda como `sin canal`, ver fase 4).
- `telegram_link_tokens.token` se genera por defecto con dos UUID v4 concatenados (sin depender de pgcrypto) y se agregó una columna `id` y un índice por `user_id`.
- Fuentes: stack del sistema (sin descargas de Google Fonts) para reducir peso y dependencias de red.
- `vercel.json` fija la región `gru1` y el cron diario `/api/cron/reminders` a las 11:00 UTC (08:00 ART).

### Fase 2: casos

- La búsqueda sanitiza el término (solo letras, números, espacios y `. - /`) antes de armarlo dentro del filtro `.or()` de PostgREST. Las páginas fuera de rango se muestran como lista vacía.
- El resultado de las acciones del detalle viaja como código en `?ok=` / `?error=` (se traduce en el servidor). El formulario de alta usa `useActionState` para no perder lo tipeado si hay error.
- `src/lib/drive-id.ts` acepta links `drive.google.com/.../folders/<id>`, `...?id=<id>` o un ID suelto (10 a 120 caracteres `A-Za-z0-9_-`). No valida contra Drive en este módulo (lo hace la fase 6). Un valor no reconocido es error de validación; vacío guarda null.
- Quitar al último miembro de un caso no se impide (solo el superadmin puede hacerlo); el caso queda visible solo para superadmins.
- Cambiar el responsable es no atómico (primero se limpia el anterior, luego se marca el nuevo; si falla, se intenta restituir el anterior). El superadmin puede quitar la marca sin asignar otro.
- Abrir el detalle hace `upsert` en `case_views` en cada visita (efecto en el render del Server Component). Archivar/cerrar/reactivar lo puede hacer cualquier miembro (permitido por el grant de UPDATE).
- Las pestañas viven en `_tabs/*.tsx`; Archivos y Notas se completan en la fase 6.

### Fase 3: alertas

- Las horas se interpretan y muestran en Argentina (UTC-3 fijo, `src/lib/datetime.ts`); el input `datetime-local` se guarda como `${valor}:00-03:00`. Los grupos (Vencidas, Hoy, Mañana, Esta semana = 2 a 7 días, Más adelante, Anteriores) se calculan con el día calendario de Argentina. "Vencida" = pendiente con `due_at` anterior a ahora.
- La lista muestra hasta 100 alertas con aviso si hay más. Por defecto filtra pendientes (orden ascendente); cumplidas, canceladas y todas van en orden descendente. Filtros por query params `estado`, `mias=1` (responsable o creador) y `caso`.
- El caso se fija al crear (`?case=ID` o selector GET en `/alertas/nueva`) y no se puede cambiar al editar. Sin caso se muestran como responsables los usuarios activos que RLS deja ver al usuario actual (él mismo y quienes comparten un caso; el superadmin ve a todos). Con caso, solo miembros activos. Si el responsable no cambia al editar no se revalida.
- El responsable por defecto al crear es el usuario actual. Los recordatorios (`alert_reminders`) los regenera el trigger de la base; la app no los toca. Marcar cumplida/cancelada y reabrir son server actions que solo cambian `status`.
- No hay borrado desde la UI (la política RLS lo permite al creador y al superadmin) ni validación de fecha futura: se puede crear una alerta en el pasado (queda vencida y sin recordatorios).

### Fase 4: notificaciones

- Destinatarios = miembros activos del caso + responsable activo (sin caso: responsable + creador). Un destinatario sin canal posible (sin email ni Telegram vinculado) genera una fila canal `email` con estado `fallida` y `last_error = 'sin canal'`.
- Se reintenta hasta 5 intentos (`error` hasta el 4.o, `fallida` al 5.o). Si el destinatario se desactivó o apagó el canal entre la creación del log y el envío, la fila pasa directo a `fallida`. Una variable faltante (RESEND_API_KEY, EMAIL_FROM, TELEGRAM_BOT_TOKEN) queda como error en esa fila (visible en /notificaciones) y consume un intento.
- El cron corre una vez por día; los errores se reintentan en la corrida siguiente (o con "Procesar pendientes ahora"). Se procesan hasta 100 recordatorios por corrida y el envío (secuencial) se corta a los ~50 s; lo que falta sigue pendiente. El email usa `Idempotency-Key` = id de la fila de log.
- El origen para los links sale de `x-forwarded-host`/`host` y `x-forwarded-proto` del request. `/notificaciones` ordena por fecha del recordatorio (no hay `created_at` en `notification_log`) usando orden por tabla relacionada de PostgREST; si falla, cae a sin orden. No verificado contra una base real.

### Fase 5: Telegram

- Vinculación: "Conectar Telegram" genera un token (32 bytes hex, vence en 15 min, un solo uso) y muestra el enlace `https://t.me/<bot>?start=<token>` en la misma página vía `useActionState`; el token no viaja en la URL de la app ni se loguea. Generar uno nuevo borra los tokens sin usar del usuario.
- El webhook consume el token de forma atómica (`update ... where used_at is null and expires_at > now()`); si falla guardar el perfil, el token se restituye. Tras un secreto válido siempre responde 200.
- Conectar/desconectar usa service role en el servidor tras `requireProfile()` (el rol authenticated no puede escribir `telegram_chat_id`).
- Tras vincular desde Telegram, la página de perfil no se actualiza sola: hay que recargarla.
- Si `notify_telegram` se tilda sin estar vinculado, el recordatorio queda como `sin canal` (fase 4); no se agregó validación extra.

### Fase 6: Google Drive y notas

Vinculación de carpetas (decisión del usuario, para evitar fuga entre casos): solo el superadmin guarda o cambia `cases.drive_folder_id`, y una carpeta no puede estar vinculada a dos casos.

- Base (003): trigger `cases_drive_folder_guard` (BEFORE INSERT / UPDATE OF `drive_folder_id`, función `guard_case_drive_folder`, security definer, sin execute para public/anon/authenticated) rechaza con `42501` si el valor cambia (o es no nulo al insertar, incluido `create_case()`) y hay sesión (`auth.uid()` no nulo) que no es superadmin. Sin sesión (service role, SQL editor) se permite. Índice único parcial `cases_drive_folder_unique` (where not null).
- App: `updateCase` y `createCase` rechazan en servidor a un no superadmin que intenta setear o cambiar la carpeta. El form de Resumen de un abogado no manda el campo; si el campo no viene en el form, la carpeta no se toca (editar otros campos sigue funcionando). Mandar el mismo valor guardado tampoco cuenta como cambio. Para el superadmin, antes de validar contra Drive se busca otro caso con la misma carpeta (cliente de usuario, ve todos por RLS); el `23505` del índice se muestra con el mismo mensaje.
- UI: en /casos/nuevo el campo de Drive solo lo ve el superadmin (un abogado crea el caso sin carpeta y el superadmin la vincula al editar). En Resumen el abogado ve la carpeta en solo lectura (o "No vinculada" + "Pedile al administrador que vincule la carpeta de Drive."). Los textos de la pestaña Archivos sin carpeta o con carpeta inaccesible cambian según el rol.
- Desvincular (dejar vacío) también es solo superadmin. El superadmin puede borrar casos; al borrar, la carpeta queda libre para otro caso.
- Seguridad: la service account ve todo lo compartido con ella. Toda lectura de Drive pasa por `src/lib/case-drive.ts`: el caso se lee por RLS (si no se ve, 404), la raíz sale de `cases.drive_folder_id` en la base y cualquier ID pedido (`?folder=`, `drive_file_id` de una nota) se valida subiendo por `parents` hasta la raíz (máx. 10 niveles); si no llega, 404 o rechazo. `src/lib/drive.ts` es el cliente REST (scope `drive.readonly`, `google-auth-library`, sin `googleapis`).
- `supportsAllDrives=true` va en todas las llamadas; `includeItemsFromAllDrives=true` solo en `files.list` (es el único método que lo define).
- La validación de la carpeta al guardar se hace solo si el valor cambió respecto del guardado (editar otros campos no depende de Drive). Vacío guarda null sin validar. Si falla (no existe / sin acceso / no es carpeta / Drive caído / sin service account) no se guarda nada y se muestra el error con el `client_email`.
- Drive devuelve 404 tanto si la carpeta no existe como si no está compartida; la UI los trata igual ("no existe o no está compartida"). Un 403 por cuota se informa como Drive no disponible.
- El recorrido de `parents` pide `id,name,mimeType,parents` (no solo `id,parents`) para reutilizarlo en el breadcrumb y en el chequeo de carpeta sin llamadas extra. Si un archivo tiene varios padres, se sigue el primero (Drive ya no permite varios). Más de 10 niveles de profundidad => se trata como fuera de la raíz (404).
- Archivos: se listan hasta 5 páginas de 100 (500 elementos) con aviso si hay más. Los accesos directos (shortcuts) se muestran como archivos y no se navegan. "Abrir / Editar" solo se muestra si `webViewLink` es `https://*.google.com`.
- Notas: solo se agregan sobre archivos (no carpetas) y no sobre la raíz. El nombre del archivo se toma de Drive al crear la nota (`drive_file_name`) y la pestaña Notas muestra el de la nota más reciente. Las notas de archivos se traen en una sola consulta por caso (hasta 2000) y se agrupan en código por `drive_file_id`, en lugar de un `in (...)` con los IDs listados (evita URLs largas). La pestaña Notas no llama a Drive.
- Notas: sin edición. Borrar: autor o superadmin (verificado en servidor además de RLS), sin confirmación (igual que el resto de las acciones del detalle). Si RLS oculta el perfil del autor se muestra "Usuario".
- Las acciones de notas redirigen a la pestaña de origen con `?ok=` / `?error=`; si hay error se pierde el texto tipeado.
- El token de acceso lo cachea `google-auth-library` dentro del cliente JWT (cacheado a nivel módulo). No se loguean tokens, la clave ni contenido de documentos; los errores de Drive se loguean solo con código/estado.

### Fase 7: panel

- "Mis casos activos" cuenta casos `activo` donde el usuario figura en `case_members`; para superadmin también (no son todos los casos del estudio).
- "Próximas alertas": pendientes con `due_at` hasta dentro de 14 días, más todas las vencidas (pendientes pasadas), ordenadas por fecha, máximo 20. Lo visible lo define RLS.
- Aviso solo superadmin: `notification_log.status = 'fallida'` o recordatorios sin procesar con `remind_at` anterior a 2 horas atrás (umbral de gracia para el cron). Si la consulta falla se oculta el aviso y se loguea.

### Fase 8: seguridad y cierre

- Headers globales en `next.config.ts` (`/(.*)`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` y `Permissions-Policy` mínima (`camera`, `microphone`, `geolocation`, `payment`, `usb` deshabilitados).
- No se agregó `Content-Security-Policy`: una CSP útil para Next.js (scripts inline de hidratación, nonces) requiere configuración específica y podría romper la app; queda como mejora futura. `X-Frame-Options: DENY` cubre el clickjacking.
- Revisión de logs: todos los `console.*` de `src/` registran solo mensajes de error de Supabase/Drive/Telegram, códigos o ids de filas; ninguno imprime tokens, claves, service account, contenido de documentos ni cuerpos de notas. Los errores de envío pasan por `safeError` (oculta secretos y `bot<id>:<token>`).
- Ningún archivo `'use client'` importa `supabase/admin`, `drive` ni `env`; `SUPABASE_SERVICE_ROLE_KEY` no tiene prefijo `NEXT_PUBLIC_`.
- Las pruebas de la lista post-deploy son manuales: no hay suite automatizada ni se verificó contra una base y servicios reales (Supabase, Drive, Resend, Telegram).
