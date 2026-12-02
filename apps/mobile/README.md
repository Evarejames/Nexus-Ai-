# NEXUS AI mobile app

Expo + React Native + TypeScript app with Supabase email/password authentication.

## Configure Supabase

1. Copy `.env.example` to `.env` in this directory.
2. Confirm the project URL and publishable key in Supabase Dashboard → Project Settings → API Keys.
3. Keep `.env` out of Git. Only the publishable key belongs in the mobile app; never use a secret or service-role key here.
4. From this directory, install dependencies and start Expo:

```bash
npm install
npx expo start --tunnel
```

Open Expo Go on Android and scan the QR code. After changing `.env`, restart Expo with its cache cleared:

```bash
npx expo start --clear --tunnel
```

## Authentication

- Supports email/password sign-up and sign-in.
- Sessions persist on the device using AsyncStorage.
- If email confirmation is enabled in Supabase Auth, users must confirm their email before signing in.
- Configure allowed email providers and redirect/site settings in Supabase Authentication settings if you later add email links or OAuth.
- Authentication state is required before showing the app workspace.

## Current limitations

- Sample token prices and portfolio metrics are placeholders.
- Scanner market-data integration is not connected to the screen yet.
- No live wallet, deposits, leverage, or live order execution exists.
- Paper order execution is not implemented yet.
- Never enter seed phrases or private keys.

## Validation

Run:

```bash
npm run typecheck
```
