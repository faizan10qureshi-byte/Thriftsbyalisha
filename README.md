# thriftsbyalisha

Shop and CRM for a thrift store: TanStack Start, React, Supabase.

## Put it live

### 1. Database (Supabase)

1. Create a project at supabase.com.
2. Open **SQL Editor**, paste all of `supabase/setup.sql` and run it once. Use it only on a new, empty project.
3. Under **Authentication**, turn off **Confirm email** for sign-ups, or add your own email (SMTP) service.
   Supabase's built-in email only reaches your own Supabase team, so shoppers would never get the message.

### 2. Website (Vercel)

1. Import this repository in Vercel.
2. Add the variables listed in `.env.example` under **Settings > Environment Variables**,
   for Production and Preview. The service role key is secret.
3. Deploy.
4. In Supabase, under **Authentication > URL Configuration**, set **Site URL** to your Vercel address
   and add `https://YOUR-ADDRESS/**` to **Redirect URLs**.

Vercel's free Hobby plan does not allow commercial use, so a shop needs a paid plan.

### 3. First sign-in

1. **Open `/auth` and create your account before sharing the address. The first account becomes the owner.**
2. In the admin panel, open **Shop settings** and enter your payment and WhatsApp numbers.
3. Add your items, then place one test order.

When adding a team member, ask them to create their account first, then grant access.

### Google sign-in (optional)

Switch on the Google provider in Supabase, then set `VITE_ENABLE_GOOGLE_LOGIN=true` in Vercel and redeploy.

## Local development

```sh
cp .env.example .env   # fill in your values
npm install
npm run dev
```

`npm test` runs the tests. Database changes are in `drizzle/migrations`.
