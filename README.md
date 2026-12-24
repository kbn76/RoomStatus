# Room Status QR

A fully browser-based room-status manager and public live status display, backed by Supabase.

## Supabase setup

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql).
3. Copy the project URL and anon key from **Project Settings → API** into `web/.env`.
4. In **Authentication → URL Configuration**, configure the deployed web app URL as a site URL and add it to the redirect allowlist if your provider requires it.

The SQL permits anonymous reads of only `id`, `name`, `status`, and `updated_at`. Authenticated users can modify only their own rows. Status values are not constrained in SQL so existing or future labels remain readable by clients.

## Web app

```sh
cd web
cp .env.example .env
npm install
npm run dev
```

Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `web/.env`. Run `npm run dev` locally or `npm run build` for deployment. Publish `web/dist` on Vercel or another static host and preserve SPA routing for `/room/:id`.

## Realtime

The schema adds `public.rooms` to the `supabase_realtime` publication. The web app listens only for changes to the room currently open in its route.