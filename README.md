# Room Status QR

A room-status manager with an Expo Android app and a public, live-updating web display. Both apps use the same Supabase project.

## Supabase setup

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql).
3. Copy the project URL and anon key from **Project Settings → API** into each app's environment file.
4. In **Authentication → URL Configuration**, configure any redirect URLs needed for your deployment. Sign-in in the mobile app uses email and password directly.

The SQL permits anonymous reads of only `id`, `name`, `status`, and `updated_at`. Authenticated users can modify only their own rows. Status values are not constrained in SQL so existing or future labels remain readable by clients.

## Mobile app

```sh
cd mobile
cp .env.example .env
npm install
npm run start
```

Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_WEB_APP_URL` in `mobile/.env`. The web URL should be the deployed web app origin, for example `https://rooms.example.com` (no trailing slash). Start an Android emulator or connect an Android device, then select it from the Expo CLI. QR print uses the Android system print dialog; an installed print service is needed to send the job to a printer.

### Build an APK with GitHub Actions

The [Build Android APK workflow](.github/workflows/build-android-apk.yml) runs on pushes that change `mobile/`, `shared/`, or the workflow itself, and can also be started manually from the repository's **Actions** tab. Add these repository Actions secrets before running it: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_WEB_APP_URL`. The workflow runs a clean install and typecheck, generates the Android project, builds an installable debug APK, and uploads it as the `room-status-debug-apk` artifact on the workflow run. This is a debug-signed APK; a separately configured release keystore is needed for a production release APK.

## Web app

```sh
cd web
cp .env.example .env
npm install
npm run dev
```

Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `web/.env`. Build for deployment with `npm run build`; publish the `web/dist` directory on a static host. Configure SPA fallback/rewrite behavior so `/room/:id` serves `index.html`, and set the mobile app's `EXPO_PUBLIC_WEB_APP_URL` to that site's origin.

## Realtime

The schema adds `public.rooms` to the `supabase_realtime` publication. The web app listens only for changes to the room currently open in its route.