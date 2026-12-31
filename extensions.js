const STORAGE_KEY = "pystudio_extensions";

const extensions = [
    { id: "typing-effects", name: "Typing Effects", description: "Hiệu ứng khi gõ code", enabled: false, icon: "⌨" },
    { id: "cursor-effects", name: "Cursor Effects", description: "Hiệu ứng con trỏ", enabled: false, icon: "✦" },
    { id: "keyboard-sound", name: "Keyboard Sound", description: "Âm thanh bàn phím", enabled: false, icon: "♫" }
];

try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    extensions.forEach(item => {
        if (typeof saved[item.id] === "boolean") item.enabled = saved[item.id];
    });
} catch (error) {
    console.warn("Không đọc được cài đặt Extensions.", error);
}

function persist() {
    const state = {};
    extensions.forEach(item => state[item.id] = item.enabled);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function openExtensions() {
    const root = document.getElementById("modal-root");
    if (!root) return;

    root.innerHTML = `
        <div class="modal-backdrop" id="extensions-backdrop">
            <section class="modal extensions-modal">
                <header class="extensions-header">
                    <div>
                        <h2>Extensions</h2>
                        <p>Tùy chỉnh môi trường làm việc</p>
                    </div>
                    <button type="button" id="close-extensions" aria-label="Đóng">×</button>
                </header>
                <div class="extensions-list">
                    ${extensions.map(item => `
                        <label class="extension-item">
                            <span class="extension-icon">${item.icon}</span>
                            <span class="extension-copy">
                                <strong>${item.name}</strong>
                                <small>${item.description}</small>
                            </span>
                            <input type="checkbox" data-extension="${item.id}" ${item.enabled ? "checked" : ""}>
                            <span class="extension-switch"></span>
                        </label>
                    `).join("")}
                </div>
                <p class="extensions-note">Các tiện ích hiện có phần bật/tắt và lưu cài đặt. Phần hiệu ứng thực tế sẽ được tích hợp riêng.</p>
                <button type="button" class="account-primary" id="extensions-done">Hoàn tất</button>
            </section>
        </div>
    `;

    root.querySelectorAll("[data-extension]").forEach(input => {
        input.addEventListener("change", () => {
            const item = extensions.find(extension => extension.id === input.dataset.extension);
            if (!item) return;
            item.enabled = input.checked;
            persist();
        });
    });

    const close = () => root.replaceChildren();
    root.querySelector("#close-extensions").onclick = close;
    root.querySelector("#extensions-done").onclick = close;
    root.querySelector("#extensions-backdrop").onclick = event => {
        if (event.target.id === "extensions-backdrop") close();
    };
}

export function getExtensions() {
    return extensions.map(item => ({ ...item }));
}

export function isExtensionEnabled(id) {
    return Boolean(extensions.find(item => item.id === id && item.enabled));
}
