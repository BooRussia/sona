# Sona

The download site for **Sona** — a macOS menu-bar voice assistant (dictation into any app + voice commands for your Mac), powered by xAI Grok.

- **`index.html`** — the marketing/landing page. The download is **direct**: visitors get `downloads/Sona.zip` without signing up.
- **`admin.html`** — a token-gated admin console to view subscribers and export a CSV. The admin token is never stored in this repo; it's entered at runtime and validated server-side by a Supabase edge function.
- **`assets/`** — brand assets (logo mark, wordmark, favicon, social image).
- **`downloads/Sona.zip`** — the macOS app build (Apple Silicon, macOS 14+).

Static site — hosted on GitHub Pages. Admin export runs on Supabase Edge Functions (the admin token is entered at runtime, not stored in this repo).

> Independent project. Not affiliated with, endorsed by, or sponsored by SpaceX or xAI. "Grok" is a trademark of xAI; "SpaceX" of Space Exploration Technologies Corp.
