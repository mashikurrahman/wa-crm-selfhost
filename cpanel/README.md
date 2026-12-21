# Run this CRM on cPanel shared hosting

This copy of [wacrm](https://github.com/ArnasDon/wacrm) (MIT) adds what you need to run it on ordinary
cPanel shared hosting: no Docker, no root access, just "Setup Node.js App" and Node 22.
The app code is unchanged from upstream.

You build on your own computer and upload a ready-made bundle. Shared hosts often have too little
memory to run `next build` themselves.

## What you need

- A cPanel host with "Setup Node.js App" and Node.js 22 (many shared plans have it)
- A subdomain pointing at the host, for example `crm.example.com`
- A free Supabase project
- Node.js 22 on your own computer
- Later, for messaging: a Meta developer app with the WhatsApp product

## 1. Database

1. Create a Supabase project. Copy `.env.example` to `.env.local` and fill in the required values.
2. Add one more line to `.env.local`, the Session pooler connection string from Supabase -> Connect:
   `SUPABASE_DB_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`
3. Run every migration in order:

   ```bash
   npm install
   npm install --no-save pg
   node cpanel/migrate.cjs .env.local supabase/migrations
   ```

   The script records what it applied, so running it again only applies new files.

## 2. Build the bundle

```bash
node cpanel/make-bundle.mjs https://crm.example.com
```

This builds the app and copies the standalone server. It removes every `.env` file, swaps the
`sharp` image library for its Linux build, and checks that your service key is not inside. The
result is `bundle.tar.gz`.

## 3. Create the Node.js app in cPanel

1. cPanel -> Setup Node.js App -> Create Application.
2. Node.js version 22, Application mode Production, Application root `apps/crm`,
   Application URL your subdomain, Application startup file `server.js`.
3. Upload `bundle.tar.gz` to `apps/crm` with File Manager and extract it there.
4. In `apps/crm` create `.env.production` with the same values as your `.env.local`, without `SUPABASE_DB_URL`.
   Set `NEXT_PUBLIC_SITE_URL` to your real address.
5. Restart the app, open your subdomain and sign up. Each sign-up gets its own workspace with that person as owner, so invite your team from Settings -> Members instead of having them sign up.

## 4. Scheduled jobs

Automations with Wait steps and Flows need a ping every 5 minutes. Put a long random string in
`AUTOMATION_CRON_SECRET` in `.env.production`, restart, then add two cPanel Cron Jobs:

```
*/5 * * * * curl -s -H "x-cron-secret: YOUR-SECRET" https://crm.example.com/api/automations/cron > /dev/null
*/5 * * * * curl -s -H "x-cron-secret: YOUR-SECRET" https://crm.example.com/api/flows/cron > /dev/null
```

## 5. Connect WhatsApp

Follow the upstream guide in `docs/` to create the Meta app, then paste the details into Settings -> WhatsApp.
Set the webhook URL in Meta to `https://crm.example.com/api/whatsapp/webhook`.

## Updating

Pull the new code, run `node cpanel/migrate.cjs .env.local supabase/migrations`, build a new bundle,
upload and extract it over the old files, and restart the app. `.env.production` stays where it is.

## Safety

- `.env.local` and `.env.production` are ignored by git. Never commit them.
- The service-role key and `ENCRYPTION_KEY` stay on the server. If you lose `ENCRYPTION_KEY`,
  saved WhatsApp tokens can no longer be read.
