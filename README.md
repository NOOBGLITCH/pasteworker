# 👑 PasteKing

PasteKing is a modern, lightweight, and high-performance pastebin application built on **Cloudflare Workers** and **KV Storage**. It features a stunning glassmorphism UI, real-time syntax highlighting, password protection, and automated expiration.

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/NOOBGLITCH/pasteworker)

## ✨ Features

- 🎨 **Modern UI:** Sleek glassmorphism design with DaisyUI and Tailwind CSS 4.0.
- 🌈 **Syntax Highlighting:** Real-time highlighting using Highlight.js.
- 🔒 **Secure:** Optional password protection for your pastes.
- 🕰️ **Auto-Expiration:** Set pastes to expire in 1 day, 1 week, 1 month, or never.
- 📱 **QR Sharing:** Integrated QR code generation for easy mobile sharing.
- 🚀 **Blazing Fast:** Runs on the edge via Cloudflare Workers.
- 📥 **Raw & Download:** Easy access to raw code or direct file downloads.
- 🛠️ **Management:** Edit or delete pastes using a private edit key.

## 🚀 Quick Start

### 1. Repository Setup
First, fork or clone this repository to your GitHub account.

### 2. Configure `wrangler.toml`
Ensure your `wrangler.toml` has the correct KV namespace binding:

```toml
[[kv_namespaces]]
binding = "PASTES"
id = "YOUR_KV_NAMESPACE_ID" # You can create this via wrangler or Cloudflare dashboard
```

### 3. Deploy
You can deploy directly to Cloudflare using the button above (after updating the URL) or manually via CLI:

```bash
# Install dependencies
npm install

# Deploy to Cloudflare
npx wrangler deploy
```

## 🛠️ Local Development

To run the project locally for testing:

```bash
# Start wrangler dev server
npx wrangler dev
```

## ⚙️ Requirements

- **Cloudflare Account**: For deployment.
- **Node.js**: For local development.
- **KV Namespace**: Named `PASTES`.

## 📜 License

MIT License. Feel free to use and modify!
