# Sona

The download site for **Sona** — a macOS menu-bar voice assistant (dictation into any app + voice commands for your Mac), powered by xAI Grok.

- **`index.html`** — the marketing/landing page. The download is **email-gated**: visitors enter an email, it's stored in Supabase, then `downloads/Sona.zip` is served.
- **`admin.html`** — a token-gated admin console to view subscribers and export a CSV. The admin token is never stored in this repo; it's entered at runtime and validated server-side by a Supabase edge function.
- **`assets/`** — brand assets (logo mark, wordmark, favicon, social image).
- **`downloads/Sona.zip`** — the macOS app build (Apple Silicon, macOS 14+).

Static site — hosted on GitHub Pages. Email capture + admin export run on Supabase Edge Functions. The only key shipped in the client is the Supabase **publishable/anon** key, which is public by design.

> Independent project. Not affiliated with, endorsed by, or sponsored by SpaceX or xAI. "Grok" is a trademark of xAI; "SpaceX" of Space Exploration Technologies Corp.
