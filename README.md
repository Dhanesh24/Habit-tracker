# Habit Tracker (React, TypeScript, Supabase)
## Setup
1. Install Node.js (current LTS). Run `npm install`.
2. Create a Supabase project. Run `supabase/schema.sql` once in its SQL Editor. If the tables already exist, apply the `GRANT` statements from that file separately.
3. Copy `.env.example` to `.env` and fill in the Project URL and anon key.
4. Supabase > Authentication > URL Configuration: set the Site URL and redirect URLs (`http://localhost:5173`, later your live address).
5. Google login: create a Web OAuth client in Google Cloud, add Supabase's callback URL to it, then enable the Google provider in Supabase.
6. `npm run dev`
7. Apply `supabase/schema.sql` for profile photos as well as the app tables. It creates the public `avatars` Storage bucket and owner-only upload/delete policies.
## Deploy
Import the repository into Vercel, add the `VITE_` variables, deploy. Then add the live URL in step 4.

## Habit reminders (including when the app is closed)
Reminders use Web Push and Supabase Edge Functions. Apply `supabase/reminders.sql` in the Supabase SQL Editor before deploying this version; it adds an optional reminder time, the push-subscription tables, and the sender's required database grants. The script is safe to run again after updates.

1. Generate a VAPID key pair with `npx web-push generate-vapid-keys`. Put the public key in `VITE_VAPID_PUBLIC_KEY` in `.env` and in the Vercel environment variables. Keep the private key out of the frontend and source control.
2. Install and link the Supabase CLI to this project. Set the server-only function secrets:
   `supabase secrets set VAPID_PUBLIC_KEY=<public-key> VAPID_PRIVATE_KEY=<private-key> VAPID_SUBJECT=mailto:<your-email> REMINDER_CRON_SECRET=<long-random-secret>`
3. Deploy the push sender with `supabase functions deploy send-habit-reminders`.
4. In the Supabase SQL Editor, enable `pg_cron`, `pg_net`, and Vault if they are not already enabled. Store the project URL and the same random cron secret in Vault (do not put either secret in this repository):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'habit_reminder_project_url');
   select vault.create_secret('<same-long-random-secret>', 'habit_reminder_cron_secret');
   ```
5. Schedule the sender once per minute:
   ```sql
   select cron.schedule(
     'habit-reminders-every-minute',
     '* * * * *',
     $job$
       select net.http_post(
         url := (select decrypted_secret from vault.decrypted_secrets where name = 'habit_reminder_project_url') || '/functions/v1/send-habit-reminders',
         headers := jsonb_build_object(
           'Content-Type', 'application/json',
           'x-reminder-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'habit_reminder_cron_secret')
         ),
         body := '{}'::jsonb
       );
     $job$
   );
   ```

Users enable notifications in the browser when checking “Remind me on repeat days”. The reminder runs on the habit's selected repeat days in each subscribed device's local timezone, and completed habits are skipped. Browser notification permission and a secure site connection are required. The scheduler checks once per minute, so delivery is around the selected minute, subject to browser and push-service delivery.
