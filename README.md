# Vilgoa · Gestión

App de gestión integral para **Vilgoa** (tienda de ropa personalizada con impresión DTF).
Pedidos, gastos, facturas, tareas, temporizador de taller, modelos de prendas y
**generación de facturas con IA** (mide los metros de DTF y sugiere precios).

## Stack

- **Next.js 14** (App Router) + TypeScript + Tailwind CSS
- **Supabase** (Postgres + Auth + Storage) — datos sincronizados con login
- **Anthropic Claude** — análisis de diseños/DTF y sugerencia de precios
- **@react-pdf/renderer** — facturas y presupuestos en PDF
- Diseño oscuro minimalista, interactivo, instalable como PWA

## Funcionalidades

- 📊 **Panel**: ingresos, gastos, beneficio, horas y gráfico mensual.
- 📦 **Pedidos**: prendas, gastos, archivos (diseños/DTF/facturas), tiempo y economía por pedido.
- 🧾 **Facturas**: cálculo con IA (metros de DTF + precios óptimos con beneficio) y PDF con tus datos fiscales e IVA.
- 💸 **Gastos**: por categoría (prendas, DTF, envío…) con facturas adjuntas.
- ✅ **Tareas**: con prioridades y vínculo a pedidos.
- ⏱️ **Taller**: cronómetro que **sigue corriendo aunque cierres la app** (guarda la hora de inicio), asignado a cada pedido.
- 👕 **Modelos**: prendas típicas con proveedor y precio de la última vez.
- 👥 **Clientes** y 🔁 **Importar/Exportar** pedidos (formato JSON para Claude en el móvil).

## Variables de entorno

Crea un archivo `.env.local` (o configúralas en Vercel):

```
NEXT_PUBLIC_SUPABASE_URL=https://uqqjmdgmdcrdfhoehydp.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<tu anon key de Supabase>
ANTHROPIC_API_KEY=<tu clave de Anthropic>
ANTHROPIC_MODEL=claude-opus-5-5
SUPABASE_SERVICE_ROLE_KEY=<tu service_role key de Supabase>
```

- La `ANON_KEY` es pública (segura en el cliente).
- La `ANTHROPIC_API_KEY` se consigue en <https://console.anthropic.com/>. Sin ella, todo
  funciona salvo el botón "Analizar con IA".
- `ANTHROPIC_MODEL` es opcional; puedes poner `claude-sonnet-5-5` para abaratar el análisis.
- La `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API → *service_role*) es
  **secreta, solo servidor, NO lleva `NEXT_PUBLIC_`**. Se usa para crear los logins de los
  clientes del portal. Sin ella, el portal funciona pero no puedes crear clientes nuevos.

## Portal del cliente (`/cliente`)

Cada cliente entra en `/cliente` con el **usuario + código** que le das desde el panel
(*Portal cliente → Nuevo cliente*) y solo ve su propio proyecto (aislado por RLS).

Cliente de prueba ya sembrado: usuario **`demo`**, código **`vilgoa-demo`**.

## Desarrollo local

```bash
npm install
npm run dev
```

Abre <http://localhost:3000>. La primera vez, crea tu cuenta en la pantalla de acceso.

## Despliegue en Vercel

1. Conecta este repositorio de GitHub en Vercel.
2. En **Settings → Environment Variables**, añade las 4 variables de arriba.
3. Deploy. Las URLs de Supabase ya apuntan al proyecto `vilgoa`.

> **Auth**: Supabase pide confirmar el email al registrarte. En Vercel, añade tu dominio
> en Supabase → Authentication → URL Configuration (Site URL + Redirect URLs:
> `https://TU-DOMINIO/auth/callback`). Para evitar la confirmación por email puedes
> desactivar "Confirm email" en Supabase → Authentication → Providers → Email.

## Base de datos

El esquema (tablas, RLS por usuario y buckets de Storage) ya está aplicado en el proyecto
de Supabase mediante migraciones. Cada usuario solo ve sus propios datos.
