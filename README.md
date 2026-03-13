
# 👑 PasteKing

**PasteKing** is a fast, lightweight **Pastebin-style service** built on **Cloudflare Workers** and **Cloudflare KV Storage**.  
It lets you quickly upload, share, edit, and manage text, code, or files directly from the browser or using simple API requests.

Because it runs on **Cloudflare's global edge network**, PasteKing delivers extremely fast access worldwide with minimal infrastructure.


[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/NOOBGLITCH/pasteworker)

---
# ✨ Features

- 🎨 **Modern UI** — Glassmorphism design built with Tailwind CSS and DaisyUI  
- 🌈 **Syntax Highlighting** — Powered by Highlight.js  
- 🔒 **Password Protection** — Optional security for sensitive pastes  
- 🕒 **Auto Expiration** — Expire pastes after a selected time  
- 📱 **QR Sharing** — Quickly share pastes with QR codes  
- 🚀 **Edge Performance** — Runs globally on Cloudflare Workers  
- 📥 **Raw & Download Support** — Access content directly as files  
- 🛠 **Paste Management** — Update or delete using a private edit key  

---

# 🚀 Quick Start

## 1️⃣ Clone the Repository

```bash
git clone https://github.com/NOOBGLITCH/pasteworker.git
cd pasteworker
````

---

## 2️⃣ Configure Cloudflare KV

Edit your **wrangler.toml** file and add a KV namespace.

```toml
[[kv_namespaces]]
binding = "PASTES"
id = "YOUR_KV_NAMESPACE_ID"
```

Create the namespace if needed:

```bash
wrangler kv:namespace create PASTES
```

---

## 3️⃣ Deploy the Worker

```bash
npm install
npx wrangler deploy
```

Your PasteKing instance will now be live on Cloudflare Workers.

---

# 🧪 Local Development

Run the worker locally for testing.

```bash
npx wrangler dev
```

---

# 📡 API Usage

PasteKing provides a simple HTTP API that allows you to create, update, retrieve, and delete pastes using **curl**.

---

# 1️⃣ Upload / Create a Paste

Create a new paste by sending JSON content.

### Simple Example

```bash
curl -X POST https://pasteworker.noobworker.workers.dev/new \
  -H "Content-Type: application/json" \
  -d '{"content":"Hello PasteKing"}'
```

This uploads the text **Hello PasteKing** and creates a new paste.

---

### Upload Using a File

Create a file called **paste.json**

```json
{
  "content": "Hello PasteKing from file upload"
}
```

Upload it with curl:

```bash
curl -X POST https://pasteworker.noobworker.workers.dev/new \
  -H "Content-Type: application/json" \
  -d @paste.json
```

---

### Example Response

```text
paste id: bofh9
edit key: oh36b3lh4
```

| Field    | Description                                  |
| -------- | -------------------------------------------- |
| paste id | Public ID used to access the paste           |
| edit key | Private key required for editing or deleting |

Keep the **edit key safe**.

---

# 2️⃣ Update a Paste

Replace the content of an existing paste.

```bash
curl -X POST https://pasteworker.noobworker.workers.dev/edit/bofh9:oh36b3lh4 \
  -H "Content-Type: application/json" \
  -d '{"content":"Updated content"}'
```

Example using a file:

```bash
jq -n --rawfile c filename.json '{"content": $c}' | \
curl -X POST https://pasteworker.noobworker.workers.dev/edit/bofh9:oh36b3lh4 \
  -H "Content-Type: application/json" \
  -d @-
```

---

# 3️⃣ Get Raw Paste

Fetch the raw content.

```bash
curl https://pasteworker.noobworker.workers.dev/bofh9.json
```

Save it locally:

```bash
curl -o playlist.json https://pasteworker.noobworker.workers.dev/bofh9.json
```

---

# 4️⃣ Delete a Paste

Remove a paste permanently.

```bash
curl -X DELETE https://pasteworker.noobworker.workers.dev/delete/bofh9:oh36b3lh4
```

This requires the **edit key**.

---

# 🔑 URL Format

Example identifier:

```
bofh9:oh36b3lh4
```

| Component | Meaning  |
| --------- | -------- |
| bofh9     | Paste ID |
| oh36b3lh4 | Edit key |

The edit key acts like a **password for managing the paste**.

---

# ⚙️ Requirements

* Cloudflare Account
* Node.js
* Wrangler CLI
* Cloudflare KV Namespace (`PASTES`)

---
---

# 📜 License

MIT License

You are free to **use, modify, and distribute** this project.

---

# 🔗 Follow for More

Explore more projects, experiments, and tools:

👉 https://github.com/NOOBGLITCH

**Feel code, accept code, know code. Those who do not know how to code will never know peace. This world shall know code...**
