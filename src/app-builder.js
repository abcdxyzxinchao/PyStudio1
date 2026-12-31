import JSZip from "https://esm.sh/jszip@3.10.1";

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

function appIconSvg(background = "#151923", accent = "#70a5ff") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${background}"/><path d="M256 72c-100 0-94 44-94 44v54h100v17H122s-50-6-50 92 44 95 44 95h55v-58s-3-48 48-48h82s46 1 46-45V116s7-44-91-44Zm-52 31a18 18 0 1 1 0 36 18 18 0 0 1 0-36Z" fill="#3776ab"/><path d="M256 440c100 0 94-44 94-44v-54H250v-17h140s50 6 50-92-44-95-44-95h-55v58s3 48-48 48h-82s-46-1-46 45v111s-7 44 91 44Zm52-31a18 18 0 1 1 0-36 18 18 0 0 1 0 36Z" fill="#ffd343"/></svg>`;
}

function fixedLayoutCSS() {
    return `/* PyStudio App Builder — Fixed App Layout */
:root { color-scheme: light dark; }
html, body { width:100%; height:100%; height:100dvh; margin:0; overflow:hidden; overscroll-behavior:none; }
body { position:fixed; inset:0; padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
#app { width:100%; height:100%; min-height:0; overflow:hidden; display:flex; flex-direction:column; }
/* Chỉ vùng nội dung được chỉ định mới cuộn. */
.app-content, main, .content-scroll { min-height:0; overscroll-behavior:contain; }
.app-content, .content-scroll { overflow:auto; -webkit-overflow-scrolling:touch; }
button, a { touch-action:manipulation; }
`;
}

function responsiveLayoutCSS() {
    return `/* PyStudio App Builder — Responsive Layout */
html, body { min-height:100%; margin:0; }
body { padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
#app { min-height:100dvh; }
`;
}

function addModalStyles() {
    if (document.getElementById("app-builder-styles")) return;
    const style = document.createElement("style");
    style.id = "app-builder-styles";
    style.textContent = `
    .ab-backdrop{position:fixed;inset:0;z-index:10000;background:#05070bcc;display:grid;place-items:center;padding:16px}
    .ab-card{width:min(560px,100%);max-height:min(90dvh,760px);overflow:auto;background:#1b202b;color:#e8edf7;border:1px solid #343d4c;border-radius:16px;box-shadow:0 24px 80px #0009;font:14px -apple-system,BlinkMacSystemFont, sans-serif}
    .ab-head{display:flex;align-items:center;justify-content:space-between;padding:17px 18px;border-bottom:1px solid #303746}.ab-head h2{margin:0;font-size:18px}.ab-close{background:#2b3240;border-radius:8px;width:34px;height:34px;font-size:22px}
    .ab-body{padding:17px;display:grid;gap:13px}.ab-field{display:grid;gap:6px;color:#aeb9ca;font-size:12px}.ab-field input,.ab-field select{width:100%;height:41px;border:1px solid #394456;border-radius:8px;background:#111722;color:#f2f5fb;padding:0 11px;font:14px inherit;min-width:0}
    .ab-grid{display:grid;grid-template-columns:1fr 1fr;gap:11px}.ab-mode{display:grid;grid-template-columns:1fr 1fr;gap:8px}.ab-mode label{border:1px solid #3b4658;border-radius:9px;padding:11px;display:flex;gap:8px;align-items:center}.ab-note{font-size:12px;line-height:1.5;color:#9eabc0;background:#131a25;padding:11px;border-radius:8px}.ab-actions{display:flex;gap:9px;padding:0 17px 17px}.ab-actions button{height:43px;border-radius:8px;padding:0 14px;background:#303949;color:#eaf0fb;flex:1}.ab-actions .primary{background:#2869c7;font-weight:700}.ab-status{font-size:12px;color:#9fc4ff;min-height:16px}
    @media(max-width:420px){.ab-grid{grid-template-columns:1fr}.ab-card{border-radius:13px}}
    `;
    document.head.appendChild(style);
}

export function openAppBuilder(project) {
    addModalStyles();
    if (!project) {
        alert("Chưa có project để đóng gói.");
        return;
    }
    document.getElementById("app-builder-modal")?.remove();
    const root = document.createElement("div");
    root.id = "app-builder-modal";
    root.className = "ab-backdrop";
    root.innerHTML = `
      <section class="ab-card" role="dialog" aria-modal="true" aria-labelledby="ab-title">
        <header class="ab-head"><h2 id="ab-title">▣ App Builder</h2><button class="ab-close" type="button" aria-label="Đóng">×</button></header>
        <div class="ab-body">
          <div class="ab-grid">
            <label class="ab-field">Tên ứng dụng<input id="ab-name" maxlength="50" value="${escapeHTML(project.name || "My App")}"></label>
            <label class="ab-field">Tên ngắn<input id="ab-short" maxlength="20" value="${escapeHTML((project.name || "MyApp").replace(/\s+/g,""))}"></label>
            <label class="ab-field">Phiên bản<input id="ab-version" value="1.0.0" maxlength="20"></label>
            <label class="ab-field">Hướng màn hình<select id="ab-orientation"><option value="any">Tự động</option><option value="portrait">Dọc</option><option value="landscape">Ngang</option></select></label>
            <label class="ab-field">Màu chủ đề<input id="ab-theme" type="color" value="#151923"></label>
            <label class="ab-field">Màu nền<input id="ab-bg" type="color" value="#151923"></label>
          </div>
          <div class="ab-field">Kiểu bố cục</div>
          <div class="ab-mode"><label><input type="radio" name="ab-layout" value="fixed" checked> Fixed App Layout</label><label><input type="radio" name="ab-layout" value="responsive"> Responsive</label></div>
          <div class="ab-note"><b>Fixed App Layout</b> được chọn mặc định: khóa cuộn toàn trang, dùng chiều cao màn hình thực tế và chừa Safe Area cho tai thỏ/thanh Home. Nội dung bên trong vẫn có thể cuộn. iOS chỉ chạy kiểu độc lập sau khi người dùng thêm PWA vào Màn hình chính bằng Safari.</div>
          <div class="ab-note">Bản xuất ra là PWA dạng ZIP. Android có thể cài từ trình duyệt hỗ trợ; iPhone/iPad dùng Safari → Chia sẻ → Thêm vào MH chính. APK/AAB và IPA cần môi trường build/ký ứng dụng riêng, không được tạo chỉ bằng ZIP.</div>
          <div class="ab-status" id="ab-status" aria-live="polite"></div>
        </div>
        <footer class="ab-actions"><button type="button" class="ab-cancel">Hủy</button><button type="button" class="primary" id="ab-export">Đóng gói PWA ZIP</button></footer>
      </section>`;
    document.body.appendChild(root);
    const close = () => root.remove();
    root.querySelector(".ab-close").onclick = close;
    root.querySelector(".ab-cancel").onclick = close;
    root.addEventListener("click", event => { if (event.target === root) close(); });
    root.querySelector("#ab-export").onclick = async () => {
        const button = root.querySelector("#ab-export");
        const status = root.querySelector("#ab-status");
        const name = root.querySelector("#ab-name").value.trim() || "My App";
        const shortName = root.querySelector("#ab-short").value.trim() || name.slice(0,20);
        const version = root.querySelector("#ab-version").value.trim() || "1.0.0";
        const theme = root.querySelector("#ab-theme").value;
        const bg = root.querySelector("#ab-bg").value;
        const orientation = root.querySelector("#ab-orientation").value;
        const layout = root.querySelector('input[name="ab-layout"]:checked').value;
        button.disabled = true;
        status.textContent = "Đang tạo gói PWA…";
        try {
            const zip = new JSZip();
            const files = Array.isArray(project.files) ? project.files : [];
            for (const file of files) {
                const path = String(file.path || file.name || "").replace(/^\/+/, "");
                if (!path || path.endsWith("/.folder")) continue;
                zip.file(path, String(file.code ?? ""));
            }
            const manifest = {
                id: "./", name, short_name: shortName, version,
                start_url: "./", scope: "./", display: "standalone",
                display_override: ["standalone", "minimal-ui"],
                orientation, background_color: bg, theme_color: theme,
                icons: [
                    { src: "./icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
                    { src: "./icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
                    { src: "./icons/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable any" }
                ]
            };
            // SVG icon is included for broad browser support; PNG entries are generated below.
            const svg = appIconSvg(bg, theme);
            zip.file("icons/icon.svg", svg);
            zip.file("icons/icon-maskable.svg", svg);
            const iconBlob = new Blob([svg], {type:"image/svg+xml"});
            const bitmap = await createImageBitmap(iconBlob);
            for (const size of [192,512]) {
                const canvas = document.createElement("canvas"); canvas.width=size; canvas.height=size;
                const ctx=canvas.getContext("2d"); ctx.drawImage(bitmap,0,0,size,size);
                const png = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
                if (png) zip.file(`icons/icon-${size}.png`, png);
            }
            zip.file("manifest.webmanifest", JSON.stringify(manifest,null,2));
            zip.file("service-worker.js", `const CACHE_NAME = ${JSON.stringify("pwa-"+shortName.toLowerCase().replace(/[^a-z0-9]+/g,"-")+"-"+version)};\nconst CORE = ["./", "./index.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png"];\nself.addEventListener("install", event => event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting())));\nself.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim())));\nself.addEventListener("fetch", event => { if (event.request.method !== "GET") return; event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => { const copy=response.clone(); caches.open(CACHE_NAME).then(cache=>cache.put(event.request,copy)); return response; }).catch(()=>caches.match("./index.html")))); });`);
            let index = files.find(f => (f.path || f.name) === "index.html")?.code;
            if (!index) index = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escapeHTML(name)}</title></head><body><main><h1>${escapeHTML(name)}</h1><p>Thêm giao diện của ứng dụng vào index.html.</p></main></body></html>`;
            index = String(index);
            const headTags = `<link rel="manifest" href="./manifest.webmanifest"><meta name="theme-color" content="${theme}"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="${escapeHTML(shortName)}"><link rel="apple-touch-icon" href="./icons/icon-192.png"><link rel="icon" href="./icons/icon.svg" type="image/svg+xml">`;
            const css = layout === "fixed" ? fixedLayoutCSS() : responsiveLayoutCSS();
            const cssLink = `<style id="pystudio-app-layout">${css}</style>`;
            if (/<\/head>/i.test(index)) index = index.replace(/<\/head>/i, `${headTags}${cssLink}</head>`);
            else index = `${headTags}${cssLink}${index}`;
            const register = `<script>if("serviceWorker" in navigator && location.protocol !== "file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(console.error));}</script>`;
            if (/<\/body>/i.test(index)) index = index.replace(/<\/body>/i, `${register}</body>`); else index += register;
            zip.file("index.html", index);
            zip.file("APP-BUILD-INFO.txt", `${name}\nVersion: ${version}\nLayout: ${layout}\nPackage: PWA\n\nDeploy the contents to an HTTPS web host. On iPhone/iPad, open the site in Safari and use Share > Add to Home Screen. APK/AAB and IPA require separate native build and signing environments.`);
            const blob = await zip.generateAsync({type:"blob",compression:"DEFLATE",compressionOptions:{level:6}});
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a"); a.href=url; a.download=`${shortName.replace(/[^\w-]+/g,"-") || "my-app"}-PWA-${version}.zip`; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(()=>URL.revokeObjectURL(url),30000);
            status.textContent = "Đóng gói xong. ZIP PWA đã được xuất.";
        } catch (error) {
            console.error(error);
            status.textContent = "Không thể đóng gói: " + (error?.message || error);
        } finally { button.disabled = false; }
    };
}
