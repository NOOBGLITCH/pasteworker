import indexHtml from '../index.html';

// Generate a random string of letters and numbers for Paste ID and Edit Key
function generateId(length = 5) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// Convert string expiration to seconds from now
function getExpirationSeconds(expire) {
  const map = {
    '1d': 86400,
    '1w': 604800,
    '1m': 2592000,
    '6m': 15552000,
    '1y': 31536000,
    'never': 0
  };
  return map[expire] !== undefined ? map[expire] : 0;
}

// Convert string language to content type map
function getContentTypeMap() {
  return {
    'txt': 'text/plain',
    'html': 'text/html',
    'json': 'application/json',
    'css': 'text/css',
    'js': 'application/javascript',
    'ts': 'application/typescript',
    'php': 'text/plain',
    'm3u': 'audio/x-mpegurl',
    'm3u8': 'application/vnd.apple.mpegurl',
    'xml': 'application/xml'
  };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // Homepage
    if (method === 'GET' && url.pathname === '/') {
      return new Response(indexHtml, {
        headers: {
          'Content-Type': 'text/html;charset=UTF-8',
          'Cache-Control': 'public, max-age=86400'
        }
      });
    }

    // Web Manifest
    if (method === 'GET' && (url.pathname === '/manifest.json' || url.pathname === '/manifest.webmanifest')) {
      const manifest = {
        name: "PasteKing",
        short_name: "PasteKing",
        start_url: "/",
        display: "standalone",
        background_color: "#1e1e1e",
        theme_color: "#ff6b6b",
        icons: [
          {
            src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='80'%3EK%3C/text%3E%3C/svg%3E",
            type: "image/svg+xml",
            sizes: "any"
          }
        ]
      };
      return new Response(JSON.stringify(manifest), {
        headers: {
          'Content-Type': 'application/manifest+json;charset=UTF-8',
          'Cache-Control': 'public, max-age=86400',
          ...corsHeaders
        }
      });
    }

    // Create Paste (/api/create corresponds to POST /p in PRD, but index.html uses /api/create)
    if (method === 'POST' && (url.pathname === '/api/create' || url.pathname === '/p')) {
      try {
        const formData = await request.formData();
        let content = formData.get('content');
        const expire = formData.get('expire') || '1w';
        let format = formData.get('format') || 'txt';
        const file = formData.get('file');

        if (file) {
          content = await file.text();
          const ext = file.name.split('.').pop().toLowerCase();
          format = ext;
        }

        if (!content || !content.trim()) {
          return new Response(JSON.stringify({ error: 'Empty content' }), { status: 400, headers: corsHeaders });
        }

        // Limit to ~10 MB (Cloudflare KV max value size is 25 MB)
        if (new Blob([content]).size > 10 * 1024 * 1024) {
          return new Response(JSON.stringify({ error: 'Content too large (max 10MB)' }), { status: 413, headers: corsHeaders });
        }

        const isPrivate = formData.get('private') === '1';
        const id = isPrivate ? generateId(16) : generateId(5);
        const editKey = generateId(9);
        const expirationSeconds = getExpirationSeconds(expire);

        const password = formData.get('password') || '';
        const data = {
          content: content,
          language: format,
          created: Date.now(),
          expire: expirationSeconds === 0 ? 0 : Date.now() + expirationSeconds * 1000,
          editKey: editKey,
          password: password,
          views: 0
        };

        const putOptions = {};
        if (expirationSeconds > 0) {
          putOptions.expirationTtl = expirationSeconds;
        }

        await env.PASTES.put(id, JSON.stringify(data), putOptions);

        return new Response(JSON.stringify({
          success: true,
          id: id,
          editKey: editKey,
          fullUrl: `${url.origin}/${id}?key=${editKey}`,
          rawUrl: `${url.origin}/${id}.${format}`,
          editUrl: `${url.origin}/edit/${id}:${editKey}`,
          deleteUrl: `${url.origin}/delete/${id}:${editKey}`
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // Legacy Raw Paste: /raw/:id (redirect to new format)
    if (method === 'GET' && url.pathname.startsWith('/raw/')) {
      const id = url.pathname.split('/')[2];
      const dataStr = await env.PASTES.get(id);
      if (dataStr) {
        const data = JSON.parse(dataStr);
        return Response.redirect(`${url.origin}/${id}.${data.language || 'txt'}`, 301);
      }
      return new Response('Paste not found', { status: 404 });
    }

    // API View Paste: /api/view/:id
    if (method === 'GET' && url.pathname.startsWith('/api/view/')) {
      const id = url.pathname.split('/')[3];
      const dataStr = await env.PASTES.get(id);
      if (!dataStr) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }});
      
      const data = JSON.parse(dataStr);
      if (data.password) {
        const pwd = url.searchParams.get('pwd');
        const key = url.searchParams.get('key');
        if (pwd !== data.password && key !== data.editKey) {
          return new Response(JSON.stringify({ error: 'Password required' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }});
        }
      }
      return new Response(dataStr, { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Download Paste: /download/:id
    if (method === 'GET' && url.pathname.startsWith('/download/')) {
      const id = url.pathname.split('/')[2];
      const dataStr = await env.PASTES.get(id);
      
      if (!dataStr) {
        return new Response('Paste not found', { status: 404 });
      }
      
      const data = JSON.parse(dataStr);
      
      if (data.password) {
        const key = url.searchParams.get('key');
        const pwd = url.searchParams.get('pwd');
        if (key !== data.editKey && pwd !== data.password) {
           return new Response('Password required for download', { status: 401 });
        }
      }

      return new Response(data.content, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${id}.${data.language}"`
        }
      });
    }

    // Delete Paste: DELETE /delete/:id:key
    if (method === 'DELETE' && url.pathname.startsWith('/delete/')) {
      const params = url.pathname.substring('/delete/'.length);
      const [id, key] = params.split(':');
      
      if (!id || !key) {
        return new Response('Invalid syntax', { status: 400 });
      }
      
      const dataStr = await env.PASTES.get(id);
      if (!dataStr) {
        return new Response('Paste not found', { status: 404 });
      }
      
      const data = JSON.parse(dataStr);
      if (data.editKey !== key) {
        return new Response('Unauthorized', { status: 403 });
      }
      
      await env.PASTES.delete(id);
      return new Response('Deleted successfully', { status: 200, headers: corsHeaders });
    }

    // Edit Paste: /edit/:id:key (GET UI, POST update)
    if (url.pathname.startsWith('/edit/')) {
      const params = url.pathname.substring('/edit/'.length);
      const [id, key] = params.split(':');
      
      if (!id || !key) {
        return new Response('Invalid syntax, missing id or edit key', { status: 400 });
      }
      
      const dataStr = await env.PASTES.get(id);
      if (!dataStr) {
        return new Response('Paste not found', { status: 404 });
      }
      
      const data = JSON.parse(dataStr);
      if (data.editKey !== key) {
        return new Response('Unauthorized edit key', { status: 403 });
      }

      if (method === 'GET') {
        const getHighlightLang = (ext) => {
          const m = { txt: 'plaintext', json: 'json', m3u: 'plaintext', m3u8: 'plaintext', html: 'xml', css: 'css', js: 'javascript', xml: 'xml', ts: 'typescript', php: 'php' };
          return m[ext] || 'plaintext';
        };

        const editHtml = `
<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Editing ${id} - PasteKing</title>
<link href="https://cdn.jsdelivr.net/npm/daisyui@5" rel="stylesheet" type="text/css" />
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
<link id="hljs-theme" rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css">
<script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"></script>
<style>
  :root { --p: 217 100% 61%; } /* Blue Theme */
  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #2e2e2e; border-radius: 10px; }
  #content::placeholder { -webkit-text-fill-color: #6b7280; }
</style>
</head>
<body class="min-h-screen flex flex-col bg-[#0f0f0f] font-sans antialiased text-gray-200">
  <header class="navbar px-6 md:px-12 py-4 border-b border-white/5 bg-[#0f0f0f]/80 backdrop-blur-md sticky top-0 z-50">
    <div class="flex-1">
      <a href="/" class="group flex items-center gap-2 text-2xl font-black tracking-tighter text-white">
        <div class="bg-primary p-1.5 rounded-lg text-black shadow-[0_0_15px_rgba(59,130,246,0.4)]">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </div>
        PASTE<span class="text-primary group-hover:text-white transition-colors duration-300">KING</span>
      </a>
    </div>
    <div class="flex-none">
      <a href="/${id}?key=${key}" class="btn btn-ghost btn-sm rounded-xl border border-white/10 hover:border-primary/50 gap-2 h-10 px-4 text-gray-300 font-bold tracking-wider">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        Cancel
      </a>
    </div>
  </header>

  <main class="flex-1 flex flex-col px-4 md:px-12 py-6 max-w-7xl mx-auto w-full gap-4">
    <div class="flex items-center justify-between px-1">
      <div class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
        <span class="text-xs font-bold uppercase tracking-widest text-gray-500">Editing Mode (Blue Theme)</span>
      </div>
      <span id="charCount" class="text-xs text-gray-600 font-mono">0 chars</span>
    </div>

    <form id="form" class="flex-1 flex flex-col gap-6" onsubmit="event.preventDefault(); saveEdit();">
      <div class="relative w-full min-h-[50vh] flex flex-1 rounded-2xl bg-[#1c1c1c]/70 backdrop-blur-md border border-[#2e2e2e] focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10 shadow-2xl transition-all">
        <pre id="syntax-layer" class="absolute inset-0 m-0 pointer-events-none overflow-hidden text-gray-300 font-mono text-base leading-relaxed p-6 whitespace-pre [tab-size:4]"><code id="highlight-target" class="!bg-transparent !p-0"></code></pre>
        <textarea id="content" class="absolute inset-0 w-full h-full bg-transparent text-transparent caret-white outline-none border-none resize-none overflow-auto z-10 font-mono text-base leading-relaxed p-6 whitespace-pre [tab-size:4] placeholder-gray-500" placeholder="Start typing format..." spellcheck="false">${data.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
      </div>

      <div class="bg-[#171717]/50 p-6 rounded-2xl border border-white/5 flex flex-wrap items-center justify-end gap-8 mb-10 shadow-xl">
        <button type="submit" id="submitBtn" class="btn btn-primary rounded-xl px-12 h-14 font-bold text-lg gap-3 shadow-[0_0_15px_rgba(59,130,246,0.2)] border-none hover:translate-y-[-2px] active:translate-y-[0] transition-all text-white w-full lg:w-auto">
          <span>Save Changes</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
        </button>
      </div>
    </form>
  </main>
  
  <script>
    const t = document.getElementById('content'),
          target = document.getElementById('highlight-target'),
          syntaxLayer = document.getElementById('syntax-layer'),
          charCount = document.getElementById('charCount');

    // Make format derived from paste data language
    const lang = "${getHighlightLang(data.language)}";

    const updateSyntax = () => {
      let text = t.value;
      charCount.innerText = text.length.toLocaleString() + ' chars';
      if (text.endsWith("\\n")) text += " ";
      if (text.length > 50000) {
        target.textContent = text;
        return;
      }
      try {
        target.innerHTML = hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
      } catch (err) {
        target.textContent = text;
      }
    };

    t.addEventListener('scroll', () => {
      syntaxLayer.scrollTop = t.scrollTop;
      syntaxLayer.scrollLeft = t.scrollLeft;
    });
    t.addEventListener('input', updateSyntax);
    updateSyntax();

    async function saveEdit() {
      const btn = document.getElementById('submitBtn');
      const orig = btn.innerHTML;
      btn.innerHTML = '<span class="loading loading-spinner"></span> Saving...';
      const content = t.value;
      const res = await fetch(location.href, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
      });
      if (res.ok) {
        location.href = '/${id}?key=${key}';
      } else {
        alert('Failed to save: ' + await res.text());
        btn.innerHTML = orig;
      }
    }
  </script>
</body>
</html>`;
        return new Response(editHtml, { headers: { 'Content-Type': 'text/html;charset=UTF-8' } });
      }

      if (method === 'POST') {
        const bodyData = await request.json();
        
        if (!bodyData.content || !bodyData.content.trim()) {
          return new Response('Empty content', { status: 400 });
        }
        
        if (new Blob([bodyData.content]).size > 10 * 1024 * 1024) {
          return new Response('Content too large', { status: 413 });
        }

        data.content = bodyData.content;
        
        const putOptions = {};
        if (data.expire > 0) {
           const ttl = Math.floor((data.expire - Date.now()) / 1000);
           if (ttl > 0) putOptions.expirationTtl = ttl;
           else return new Response('Expired paste cannot be edited', { status: 400 });
        }
        
        await env.PASTES.put(id, JSON.stringify(data), putOptions);
        return new Response('Saved successfully', { status: 200, headers: corsHeaders });
      }
    }

    // View Paste or Raw: /:id or /:id.:ext
    if (method === 'GET') {
      const match = url.pathname.match(/^\/([a-z0-9]+)(?:\.([a-z0-9]+))?$/i);
      const reserved = ['api', 'edit', 'delete', 'download', 'raw', 'p'];

      if (match && !reserved.includes(match[1].toLowerCase())) {
        const id = match[1];
        const ext = match[2];
        
        const dataStr = await env.PASTES.get(id);
        if (!dataStr) {
          return new Response('Paste not found', { status: 404 });
        }
        
        const data = JSON.parse(dataStr);

        // Viewer (if no extension)
        if (!ext) {
          data.views = (data.views || 0) + 1;
          await env.PASTES.put(id, JSON.stringify(data), data.expire ? { expirationTtl: Math.floor((data.expire - Date.now()) / 1000) } : {});

          const key = url.searchParams.get('key');
          const pwd = url.searchParams.get('pwd');
          const canEdit = key === data.editKey;
          
          if (data.password && !canEdit && pwd !== data.password) {
            return new Response(`
<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Password Protected - PasteKing</title>
<link href="https://cdn.jsdelivr.net/npm/daisyui@5" rel="stylesheet" type="text/css" />
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
<style>:root{--p: 356 100% 71%;}</style>
</head>
<body class="min-h-screen flex items-center justify-center bg-[#0f0f0f] font-sans antialiased text-gray-200 p-4">
  <div class="bg-[#171717]/80 backdrop-blur-md p-8 rounded-3xl border border-white/5 shadow-2xl w-full max-w-sm text-center">
    <div class="flex justify-center mb-6">
       <div class="bg-primary p-3 rounded-2xl text-black shadow-[0_0_20px_rgba(255,107,107,0.4)]">
         <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
       </div>
    </div>
    <h2 class="text-2xl font-black tracking-tight text-white mb-2">Protected Paste</h2>
    <p class="text-xs font-bold text-gray-500 uppercase tracking-widest mb-8">Password Required</p>
    <form class="flex flex-col gap-4" onsubmit="event.preventDefault(); window.location.href = '?pwd=' + encodeURIComponent(document.getElementById('pw').value) + (new URLSearchParams(window.location.search).has('key') ? '&key=' + new URLSearchParams(window.location.search).get('key') : '');">
      <input type="password" id="pw" placeholder="Enter password..." required autofocus class="input bg-[#1c1c1c] border-2 border-[#2e2e2e] focus:border-primary focus:outline-none w-full h-12 rounded-xl placeholder:text-gray-700 font-medium text-center">
      <button type="submit" class="btn btn-primary rounded-xl h-12 font-bold text-lg text-white border-none w-full shadow-lg">Unlock Paste</button>
    </form>
  </div>
</body>
</html>
            `, { headers: { 'Content-Type': 'text/html;charset=UTF-8' } });
          }

          const expireText = data.expire ? `expires on ${new Date(data.expire).toLocaleString()}` : `never expires`;
          const passQuery = pwd ? `&pwd=${encodeURIComponent(pwd)}` : '';
          
          const getHighlightLang = (ext) => {
            const m = { txt: 'plaintext', json: 'json', m3u: 'plaintext', m3u8: 'plaintext', html: 'xml', css: 'css', js: 'javascript', xml: 'xml', ts: 'typescript', php: 'php' };
            return m[ext] || 'plaintext';
          };
          
          const viewerHtml = `
<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>PasteKing - ${id}</title>
<link href="https://cdn.jsdelivr.net/npm/daisyui@5" rel="stylesheet" type="text/css" />
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
<link id="hljs-theme" rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css">
<style>
  :root { --p: 356 100% 71%; }
  ::-webkit-scrollbar { width: 8px; height: 8px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #2e2e2e; border-radius: 10px; }
  pre { margin: 0; min-height: 100%; border-radius: 0; background: transparent !important; padding: 0 !important; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 1rem; line-height: 1.5; tab-size: 4; }
</style>
</head>
<body class="min-h-screen flex flex-col bg-[#0f0f0f] font-sans antialiased text-gray-200">
  <header class="navbar px-6 md:px-12 py-4 border-b border-white/5 bg-[#0f0f0f]/80 backdrop-blur-md sticky top-0 z-50">
    <div class="flex-1">
      <a href="/" class="group flex items-center gap-2 text-2xl font-black tracking-tighter text-white">
        <div class="bg-primary p-1.5 rounded-lg text-black shadow-[0_0_15px_rgba(255,107,107,0.4)]">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
          </svg>
        </div>
        PASTE<span class="text-primary group-hover:text-white transition-colors duration-300">KING</span>
      </a>
    </div>
    <div class="flex-none">
      <a href="/" class="btn btn-primary btn-sm rounded-xl h-10 px-6 font-bold shadow-lg text-white border-none gap-2">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        New Paste
      </a>
    </div>
  </header>

  <main class="flex-1 flex flex-col px-4 md:px-12 py-6 max-w-7xl mx-auto w-full gap-6">
    
    <div class="bg-[#171717]/50 p-4 rounded-2xl border border-white/5 flex flex-wrap items-center justify-center relative shadow-xl min-h-[64px]">
      <div class="flex flex-wrap justify-center gap-2 w-full lg:w-auto z-10">
        <a href="/${id}.${data.language || 'txt'}${pwd ? '?pwd=' + encodeURIComponent(pwd) : ''}" class="btn btn-ghost btn-sm rounded-xl border border-white/10 hover:border-primary/50 text-xs text-gray-300 gap-2"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg> Raw</a>
        <a href="/download/${id}${pwd ? '?pwd=' + encodeURIComponent(pwd) : ''}" class="btn btn-ghost btn-sm rounded-xl border border-white/10 hover:border-primary/50 text-xs text-gray-300 gap-2"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Download</a>
        <a href="https://api.qrserver.com/v1/create-qr-code/?size=300x300&bgcolor=0f0f0f&color=e0e0e0&data=${encodeURIComponent(url.origin + '/' + id + (pwd ? '?pwd=' + pwd : ''))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm rounded-xl border border-white/10 hover:border-primary/50 text-xs text-gray-300 gap-2"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg> QR</a>
        ${canEdit ? `<a href="/edit/${id}:${key}" class="btn btn-ghost btn-sm rounded-xl border border-white/10 hover:border-primary/50 text-xs text-gray-300 gap-2"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg> Edit</a>` : ''}
        ${canEdit ? `<button onclick="deletePaste('${id}', '${key}')" class="btn btn-ghost btn-sm rounded-xl border border-red-500/30 hover:bg-red-500/20 text-xs text-red-400 gap-2"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg> Delete</button>` : ''}
      </div>
      <div class="hidden lg:flex absolute right-4 top-1/2 -translate-y-1/2 items-center gap-4 text-xs font-bold text-gray-500 uppercase tracking-widest px-2">
        <span class="flex items-center gap-1.5" title="Views"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> ${data.views}</span>
        ${id.length > 10 ? '<span class="flex items-center gap-1.5" title="Private"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg> Priv</span>' : ''}
        ${data.password ? '<span class="flex items-center gap-1.5" title="Protected"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Prot</span>' : ''}
      </div>
    </div>

    <div class="flex-1 w-full rounded-2xl bg-[#1c1c1c]/70 backdrop-blur-md border border-[#2e2e2e] shadow-2xl overflow-auto p-6" id="code-container">
      <pre><code class="language-${getHighlightLang(data.language)}" id="code-content">${data.content.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>
    </div>
  </main>

  <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js"></script>
  <script>
    const codeBlock = document.getElementById('code-content');
    if (codeBlock.textContent.length < 50000) {
      hljs.highlightElement(codeBlock);
    }
    
    ${canEdit ? `
    async function deletePaste(id, key) {
      if (!confirm('Are you sure you want to delete this paste?')) return;
      const res = await fetch('/delete/' + id + ':' + key, { method: 'DELETE' });
      if (res.ok) {
        location.href = '/';
      } else {
        alert('Failed to delete paste');
      }
    }
    ` : ''}
  </script>
</body>
</html>`;
          return new Response(viewerHtml, { headers: { 'Content-Type': 'text/html;charset=UTF-8' } });
        }

        // Raw serving
        if (data.password) {
           const pwd = url.searchParams.get('pwd');
           const key = url.searchParams.get('key');
           if (pwd !== data.password && key !== data.editKey) {
              return new Response('Password required. Use ?pwd=YOUR_PASSWORD', { status: 401 });
           }
        }
        
        const contentTypes = getContentTypeMap();
        const contentType = contentTypes[ext] || 'text/plain';

        return new Response(data.content, {
          headers: {
            'Content-Type': `${contentType};charset=UTF-8`,
            'Cache-Control': 'public, max-age=86400'
          }
        });
      }
    }

    return new Response('Not found', { status: 404 });
  }
};
