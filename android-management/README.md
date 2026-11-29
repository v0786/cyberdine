# Cyberdine Management for Android

This first Android version is a small native Android shell around the shared responsive management website. It is not a separately implemented native management UI. The website supplies sign-in, tables, approvals, bills and settings; it uses the same Supabase backend as the guest website and KDS.

- Android 8+; compile/target API 36; Java 8 source, no third-party runtime dependencies.
- HTTPS only; exact website host allowlist; no JavaScript bridge, file access or cleartext traffic.
- Native refresh, back navigation, loading/error state, safe-area insets and on-demand camera permission for the table scanner.
- PNG table QR downloads use Android's document picker. Printing and other external/browser-only operations should use the website in a browser.
- The APK is debug-signed for sideload testing, not a Play Store release. No credentials are bundled. Staff accounts and reachable hosting must be configured before live operations. Vercel SSO-protected pages cannot be used reliably within the app; public hosting with application-level staff sign-in is required.

## Rebuild

Install JDK 21, Android command-line tools, `platforms;android-36`, `build-tools;36.0.0`, `zip`, and set `ANDROID_SDK_ROOT`. Run `./build.sh`. The APK is written to `build/cyberdine-management-demo.apk`. Keep the generated debug keystore for compatible updates or uninstall the older demo before installing a rebuild. Use a private release keystore and a normal release build pipeline before store distribution.

Runtime behavior on a physical Android device or emulator must still be checked: sign-in persistence, rotation, keyboard, camera grant/denial, network loss, QR save, back navigation and tablet sizing.
