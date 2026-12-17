Default component library initialization

1. Deploy database scripts.
2. Create Admin user if needed.
3. Run (Windows Authentication):
   sqlcmd -S localhost -d YOUR_DATABASE -E -b -i database\seed_default_components.sql
   For SQL authentication use -U USER -P PASSWORD instead of -E.
4. Refresh the Admin Components page.

Idempotent: never changes existing component records.
Chart and Blink/Marquee are included from catalog.
FlashOverlay is an app-level overlay and PushNotification is a project service; both are Draft placeholders until runtime integration and Admin review.
Do not publish placeholders as ordinary screen components.
Only entries with a generated JSX adapter are prepublished; mobile/device tests remain necessary.
