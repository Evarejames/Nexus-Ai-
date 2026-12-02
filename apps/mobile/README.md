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


## Build an installable Android APK

The repository includes an EAS Build preview profile that produces an installable APK.
The build runs on Expo's cloud build service; Android Studio is not required.

1. Create or sign in to an Expo account at https://expo.dev.
2. Open this repository in GitHub Codespaces and open a terminal.
3. Run:

```bash
cd /workspaces/Nexus-Ai-/apps/mobile
npx eas-cli login
npx eas-cli build:configure
```

4. In the Expo dashboard, open the NEXUS AI project and add these variables under **Project settings → Environment variables** for the **preview** environment:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

   Use the project URL and publishable key from the Supabase project's Connect dialog. These are client-side values; never add a Supabase secret/service-role key.

5. Start the Android preview build:

```bash
npx eas-cli build --platform android --profile preview
```

6. When the cloud build completes, open its build page on Expo and download the APK to the Android phone.

For a production Play Store bundle, use the `production` profile only after authentication and backend tests pass:

```bash
npx eas-cli build --platform android --profile production
```

The first EAS setup may ask to link this app to an Expo project and create Android signing credentials. Review the prompts; do not share account passwords or signing credentials in chat.
