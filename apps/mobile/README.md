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
- Authentication state is required before showing the app workspace.

## Implemented mobile functionality

- Overview requests automatic Solana token discovery from the `trending-tokens` Edge Function and refreshes while the app is active.
- Scanner calls the `market-snapshot` Edge Function for a selected mint and refreshes while the Scanner tab is active.
- Portfolio reads the authenticated user's paper account and open positions through the `get_paper_portfolio` RPC. Open positions request periodic market marks and display estimated unrealized P&L.
- These screens have been committed, but must still be verified on a real Android installation with an authenticated test account.

## Backend paper trading status

- Authenticated database RPCs exist for opening and manually closing paper positions.
- Simulated entry/exit costs now use a pool-liquidity proxy and reject orders larger than 1% of reported liquidity.
- Stop-loss and take-profit prices are stored but **do not automatically trigger exits**.
- The mobile UI is **not yet connected** to the open/close RPCs. Do not treat paper execution as available in the app until that integration and authenticated end-to-end tests are complete.

## Safety and limitations

- No live wallet, deposits, leverage, or live order execution exists.
- Never enter seed phrases or private keys.
- Market-data providers can return incomplete, stale, or paid-boosted discovery data. Discovery is not a safety rating or trade signal.
- Simulated fills are estimates, not executable quotes or evidence of profitability.

## Validation

Run:

```bash
npm run typecheck
```

## Build an installable Android APK

The repository includes an EAS Build preview profile that produces an installable APK. The build runs on Expo's cloud build service; Android Studio is not required.

1. Sign in to an Expo account at https://expo.dev.
2. From the mobile project directory, run:

```bash
npx eas-cli login
npx eas-cli build:configure
```

3. In the Expo dashboard, add these variables under **Project settings → Environment variables** for the **preview** environment:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

   Use the project URL and publishable key from Supabase. Never add a Supabase secret/service-role key.

4. Start the Android preview build:

```bash
npx eas-cli build --platform android --profile preview
```

5. When the cloud build completes, open its Expo build page and download the APK to the Android phone.

Use the production profile only after authentication and backend tests pass:

```bash
npx eas-cli build --platform android --profile production
```
