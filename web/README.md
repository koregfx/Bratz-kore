# Bratz & Monster High Archive — Next.js + Supabase

Aplicación web full-stack lista para ejecutar en local con **Supabase CLI + Docker** o desplegar gratis en **Vercel** + **Supabase Cloud** usando **Supabase puro** (Auth, PostgreSQL con Row Level Security y Storage privado, sin Prisma).

## Arquitectura
- **Frontend + Server Actions (Next.js 15 App Router):**
  - Catálogo estático ligero en `public/catalogo_colecciones.json` (3.602 productos y 6.463 URLs originales, coste 0 en BBDD).
  - Capa unificada de sincronización de usuario en `src/lib/supabase/cloudStore.ts` con tipos generados en `src/lib/supabase/database.types.ts`.
  - Curación administrativa en `src/app/actions/admin.ts` verificada por `src/lib/auth/admin.ts`.
- **Base de datos PostgreSQL + RLS (`supabase/`):**
  - Migraciones SQL versionadas en `supabase/migrations/` y copia idempotente en `supabase/schema.sql`.
  - Tablas: `profiles`, `user_doll_states`, `user_shop_states`, `user_purchases`, `user_goals`, `user_custom_dolls`, `user_photos` y `catalog_overrides`.
  - Políticas **Row Level Security (RLS)** estrictas por `auth.uid()` y función `public.is_current_user_admin()` (impidiendo auto-promoción a `is_admin`).
- **Auth + Storage (Supabase):**
  - Autenticación con `@supabase/ssr` (email/contraseña y Google OAuth opcional) + callback en `src/app/auth/callback/route.ts`.
  - Bucket privado `user-doll-photos` (máx. 5 MB por imagen, JPG/PNG/WebP) aislado por carpeta `${auth.uid()}/...`.

> **Requisito de Node.js:** Node **20+** (recomendado Node 22.x en local y Vercel).

---

## 1. Desarrollo local con Supabase CLI + Docker

Requisitos: **Docker Desktop / Docker Engine** en marcha y **Node 20+**.

```bash
cd web
pnpm install

# 1. Levanta Postgres, Auth, Storage, Studio y Mailpit en local y aplica supabase/migrations/
pnpm supabase:start

# 2. Genera/actualiza web/.env.local con las claves locales
pnpm supabase:env

# 3. Ejecuta los tests unitarios de lógica y la verificación end-to-end de Auth, RLS, Storage y Admin
pnpm test:unit
pnpm supabase:verify

# 4. Arranca Next.js en http://localhost:3000
pnpm dev
```

Servicios locales disponibles mientras Supabase está encendido:
- **App Next.js:** `http://localhost:3000`
- **Supabase Studio (BBDD, Auth, Storage):** `http://127.0.0.1:54323`
- **Mailpit (bandeja de correos local):** `http://127.0.0.1:54324`
- **API Supabase:** `http://127.0.0.1:54321`

> *(Sin `.env.local`, la app sigue funcionando en modo invitado local usando `localStorage` + `IndexedDB`.)*

---

## Buscador de imágenes (Google, redes sociales y wikis)

La aplicación incluye un **Buscador de Imágenes** integrado (accesible desde el menú de herramientas, fichas sin vista previa, detalle de muñeca, subida de fotos y Panel Admin):

- **Sin configuración previa (zero-config):** consulta automáticamente **Wikis Fandom** (Bratz, Monster High, Barbie, Rainbow High, Ever After High, etc.), **Reddit**, **Bluesky**, **Wikimedia Commons** y **Openverse**, ofrece accesos directos de un clic a **Google Imágenes**, **Instagram**, **Pinterest**, **TikTok**, **X**, **eBay/Vinted/Wallapop**, extracción desde cualquier **URL** (`/api/image-search/extract`) y pegado directo de imágenes con **`Ctrl+V`**.
- **Con Google / Web APIs opcionales:** configura en `web/.env.local` `SERPER_API_KEY`, `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_CX`, `BRAVE_SEARCH_API_KEY`, `SERPAPI_API_KEY` o `SEARXNG_BASE_URL` para mostrar resultados de Google/Web e indexación de redes sociales directamente en la rejilla.

---

## 2. Integración oficial Vercel ↔ Supabase (Producción)

La app detecta automáticamente tanto las claves clásicas como las inyectadas por la integración oficial del Marketplace de Vercel ↔ Supabase:
- `NEXT_PUBLIC_SUPABASE_URL` (fallback en servidor: `SUPABASE_URL`)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` o `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` o `SUPABASE_SECRET_KEY` *(solo en servidor, opcional para auto-promoción con `ADMIN_EMAILS`)*

### Configuración inicial de producción

En Vercel, configura `web` como **Root Directory** y usa Node.js `22.x`. Si quieres acceso al panel Admin por correo, añade `ADMIN_EMAILS`. Con `SUPABASE_SERVICE_ROLE_KEY` o `SUPABASE_SECRET_KEY` en Vercel, la app sincroniza `profiles.is_admin` la primera vez que comprueba el rol. También puedes gestionar ese campo en Supabase Studio.

En GitHub, abre **Settings → Secrets and variables → Actions** y añade estos tres secretos del repositorio.

| Secreto | Valor |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Token de acceso de Supabase con acceso al proyecto de producción y permiso para consultar sus buckets. Si activas la sincronización de Auth, debe poder leer y actualizar su configuración. |
| `SUPABASE_PROJECT_REF` | Referencia del proyecto Supabase de producción conectado a Vercel. |
| `SUPABASE_DB_PASSWORD` | Contraseña de PostgreSQL del proyecto de producción. |

Crea la variable de repositorio `PROD_SITE_URL` con el origen HTTPS de Vercel, por ejemplo `https://tu-dominio.vercel.app`, para sincronizar Auth. El workflow configura **Site URL** y añade `/auth/callback` para ese dominio y `http://localhost:3000/auth/callback`, conservando las redirecciones existentes. Si dejas la variable vacía, configura esas URLs en **Supabase → Authentication → URL Configuration**.

### Despliegue automático de Supabase

El workflow **Deploy Supabase production** instala el CLI fijado en `pnpm-lock.yaml`, aplica las migraciones pendientes de `web/supabase/migrations/` y comprueba que `user-doll-photos` existe y es privado. Se ejecuta al subir cambios de migraciones o de configuración del workflow a `main`. También puedes ejecutarlo desde **Actions → Deploy Supabase production → Run workflow**, seleccionando `main`. Úsalo tras guardar las credenciales o cambiar `PROD_SITE_URL`.

Si ya aplicaste `schema.sql` en producción desde el SQL Editor, revisa el esquema real y el historial de migraciones antes de la primera ejecución. El SQL Editor no registra versiones en el historial del CLI. Registra como aplicadas únicamente las migraciones cuyo contenido hayas comprobado en la base de datos.

Vercel y GitHub Actions despliegan en paralelo. Si una versión necesita una migración incompatible con la versión que está en producción, coordina ambos despliegues antes de publicarla.

---

## 3. Comandos útiles de Supabase

```bash
pnpm test:unit         # Ejecuta los tests unitarios de tienda, wishlist y compras
pnpm typecheck         # Comprueba tipos TypeScript sin emitir ficheros
pnpm build             # Compila la app Next.js para producción
pnpm supabase:start    # Levanta la pila local de Supabase en Docker
pnpm supabase:status   # Muestra URLs, puertos y claves del entorno local
pnpm supabase:env      # Sincroniza web/.env.local con el entorno local
pnpm supabase:reset    # Reaplica migraciones y seed.sql desde cero en local
pnpm supabase:types    # Regenera src/lib/supabase/database.types.ts desde Postgres local
pnpm supabase:verify   # Prueba Auth, triggers, RLS de usuario/admin y Storage privado
pnpm supabase:push --remote --dry-run  # Lista migraciones pendientes en el proyecto Cloud enlazado
pnpm supabase:stop     # Detiene los contenedores locales
```

## Actualizaciones manuales del catálogo

En Administración → Actualizaciones pulsa «Actualizar» para consultar los canales RSS y Atom de Bratz, Mattel Creations y YouLoveIt. Se comparan los títulos recientes de Bratz y Monster High con el catálogo. Revisa las fuentes antes de confirmar, especialmente los anuncios de colecciones completas.

Para importar otras fuentes, abre «Otras fuentes e importación manual» y elige un proveedor. Pega datos y pulsa «Revisar novedades» o abre un TSV/TXT UTF-8 sin cabecera para iniciar la revisión. Cada línea contiene nombre, marca y, opcionalmente, año y URL HTTPS, separados por tabulaciones o barras verticales. Máximo 500 filas y 500 KB por archivo.

```text
Jade | Bratz | 2026 | https://example.org/jade
Cloe | Bratz
```

Solo se guardan altas marcadas y confirmadas. La selección se pierde al salir de la pestaña. Los posibles duplicados se omiten por coincidencia de nombre normalizado y compatibilidad de marca y año. Si hay errores de guardado, revisa las filas marcadas antes de reintentar.

Para habilitar «Consultar proveedor y revisar», configura antes de compilar una fuente autorizada en el mismo formato en .env.local y reinicia o recompila la aplicación.

```dotenv
NEXT_PUBLIC_CATALOG_FEEDS='{"Proveedor autorizado":"https://example.org/catalogo.tsv"}'
```

Las URL son públicas. No incluyas secretos. El servidor debe permitir CORS desde la aplicación y responder sin redirecciones ni credenciales. No hay consultas programadas.
