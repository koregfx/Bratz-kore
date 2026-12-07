# Bratz & Monster High Archive — Next.js + Prisma 8 + Supabase

Aplicación web full-stack lista para desplegar gratis en **Vercel** + **Supabase** usando **Prisma 8** (`@prisma/orm-postgres` + `@prisma/orm-extension-supabase`) con enlace de roles **RLS** por petición (`db.asUser(jwt)`).

## Arquitectura
- **Frontend + Backend (Next.js 15 App Router):**
  - Catálogo estático ligero en `public/catalogo_colecciones.json` (3.602 productos y 6.463 URLs originales, coste 0 en BBDD).
  - **Server Actions** en `src/app/actions/collection.ts` ejecutando todas las consultas SQL/ORM mediante **Prisma 8** (`db.asUser(jwt)`).
- **Base de datos PostgreSQL (Prisma 8 + Supabase):**
  - Contrato de datos en `src/prisma/contract.prisma` (emite `contract.json` + `contract.d.ts` con `npm run prisma:emit`).
  - Claves foráneas cross-space a `supabase:auth.AuthUser` (`auth.users`) y políticas **Row Level Security (`@@rls` + `policy_all`)** declaradas directamente en el contrato.
  - Tablas: `profiles`, `user_doll_states`, `user_goals`, `user_custom_dolls`, `user_photos`.
- **Auth + Storage (Supabase):**
  - Autenticación con `@supabase/ssr` (email/contraseña y Google OAuth opcional).
  - Bucket privado `user-doll-photos` (1 GB gratis) para fotos personales sincronizadas entre dispositivos.

> **Requisito de Node.js:** Prisma 8 requiere **Node 22.18+** (o 24+). En Vercel selecciona Node 22.x en *Project Settings → General → Node.js Version*.

---

## 1. Configurar Supabase (Gratis)
1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. En **Project Settings → API**, copia:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. En **Project Settings → Database → Connect**, copia la URL del **Session pooler** (puerto **5432**, IPv4) como `DATABASE_URL`.
   > ⚠️ **Importante:** usa el **Session pooler (puerto 5432)** o la conexión directa, **NO** el Transaction pooler (6543), porque Prisma 8 enlaza el rol RLS del usuario mediante `set_config` de sesión.
4. Aplica las tablas y políticas de dos formas (elige la que prefieras):
   - **Vía Prisma 8 (recomendado):**
     ```bash
     cd web
     npm run prisma:emit
     npm run prisma:plan
     npm run prisma:migrate
     ```
     Y ejecuta en **Supabase → SQL Editor** la sección de trigger (`on_auth_user_created`) y bucket `user-doll-photos` de `supabase/schema.sql`.
   - **O todo de golpe vía SQL Editor:** pega y ejecuta `supabase/schema.sql` completo y luego verifica con `npm run prisma:verify`.
5. En **Authentication → URL Configuration**, añade en **Redirect URLs**:
   - `http://localhost:3000/auth/callback`
   - `https://TU-APP.vercel.app/auth/callback`

---

## 2. Ejecutar en local
```bash
cd web
cp .env.example .env.local
# Rellena NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY y DATABASE_URL

nvm use 22
npm install
npm run prisma:emit
npm run dev
```
Abre `http://localhost:3000`. *(Sin `.env.local`, la app sigue funcionando en modo local con `localStorage` / IndexedDB).*

---

## 3. Desplegar gratis en Vercel
1. Sube el repo a GitHub (excluyendo `mis_bratz/` y `lookinbratz_images/` si no quieres subir ~1,4 GB locales).
2. En [vercel.com](https://vercel.com) → **Add New Project** → selecciona **Root Directory = `web`**.
3. En **Environment Variables**, añade:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `DATABASE_URL` *(Session pooler de Supabase, puerto 5432)*
4. Verifica que **Node.js Version** sea **22.x** y pulsa **Deploy**.

---

## 4. Comandos útiles de Prisma 8
```bash
npm run prisma:emit     # Emite src/prisma/contract.json y contract.d.ts tras editar contract.prisma
npm run prisma:plan     # Planifica una nueva migración en migrations/
npm run prisma:migrate  # Aplica las migraciones en Supabase PostgreSQL
npm run prisma:verify   # Comprueba que tu BBDD coincide con el contrato Prisma 8
```
