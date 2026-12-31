import { auth } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    loadCloudProjects,
    syncCloudProjects,
    getLocalOwner,
    setLocalOwner
} from "./cloud.js";

import { createEditor, getCode, setCode, setEditorDocument, undoEditor, redoEditor } from "./editor.js";

import {
    initializeRuntime,
    initializeIntelligence,
    runPython,
    isPythonRunning
} from "./runtime.js";

import {
    getProjects,
    getProject,
    createProject,
    createFile,
    createFolder,
    getFile,
    saveFile,
    renameFile,
    renameFolder,
    deleteFile,
    deleteFolder,
    deleteProject,
    replaceProjects
} from "./projects.js";

import { openAccountMenu } from "./account.js";
import { openExtensions } from "./extensions.js";
import { openAppBuilder } from "./app-builder.js";

const $ = id => document.getElementById(id);

const el = {
    terminal: $("terminal-output"),
    terminalPanel: $("terminal"),
    terminalToggle: $("terminal-toggle-btn"),
    clear: $("clear-btn"),
    status: $("runtime-status"),
    run: $("run-btn"),
    stop: $("stop-btn"),
    editor: $("editor"),
    cursor: $("cursor-status"),
    projectList: $("project-list"),
    tabs: $("tabs"),
    sidebar: $("sidebar"),
    toolbar: document.querySelector(".toolbar"),
    terminalHeading: document.querySelector(".terminal-heading")
};

const PYTHON_MARK = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 255">
<path fill="#3776AB" d="M126 0C61 0 65 28 65 28l1 29h62v9H41S0 60 0 127s36 65 36 65h22v-31s-1-36 35-36h62s34 1 34-33V34S194 0 126 0Zm-34 19a12 12 0 1 1 0 24 12 12 0 0 1 0-24Z"/>
<path fill="#FFD343" d="M130 255c65 0 61-28 61-28l-1-29h-62v-9h87s41 6 41-61-36-65-36-65h-22v31s1 36-35 36h-62s-34-1-34 33v58s-4 34 63 34Zm34-19a12 12 0 1 1 0-24 12 12 0 0 1 0 24Z"/>
</svg>`.trim();
const PYTHON_ICON = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(PYTHON_MARK);

let projects = getProjects();
let currentProject = projects[0] || createProject("MyProject");
let currentFile = currentProject?.files.find(file => !file.path.endsWith("/.folder")) || null;
let editor = null;
let openTabs = [];
let switchingFile = false;
let runtimeReady = false;

let cloudUser = null;
let cloudReady = false;
let cloudBusy = false;
let cloudTimer = null;
let cloudGeneration = 0;

const systemNotifications = [];
let unreadNotifications = 0;
let notificationPanelOpen = false;

function updateNotificationBadge() {
    const badge = $("notifications-badge");
    const button = $("notifications-btn");
    if (!badge || !button) return;
    badge.textContent = unreadNotifications > 99 ? "99+" : String(unreadNotifications);
    badge.hidden = unreadNotifications === 0;
    button.setAttribute("aria-label", unreadNotifications
        ? `Thông báo, ${unreadNotifications} chưa đọc`
        : "Thông báo");
}

function renderNotificationPanel() {
    let panel = $("notifications-panel");
    if (!panel) {
        panel = document.createElement("section");
        panel.id = "notifications-panel";
        panel.className = "notifications-panel";
        panel.setAttribute("aria-label", "Thông báo hệ thống");
        document.body.appendChild(panel);
    }

    const typeLabels = {
        success: "Thành công",
        error: "Lỗi",
        warning: "Cảnh báo",
        info: "Thông tin"
    };

    panel.innerHTML = `
        <header class="notifications-panel-header">
            <div><strong>Thông báo</strong><small>${systemNotifications.length} thông báo</small></div>
            <div class="notifications-panel-actions">
                <button type="button" id="notifications-clear">Xóa tất cả</button>
                <button type="button" id="notifications-close" aria-label="Đóng">×</button>
            </div>
        </header>
        <div class="notifications-list">
            ${systemNotifications.length ? systemNotifications.slice().reverse().map(item => `
                <article class="notification-entry ${item.type} ${item.read ? "read" : "unread"}">
                    <span class="notification-entry-dot"></span>
                    <div><strong>${typeLabels[item.type] || "Thông tin"}</strong>
                    <p>${escapeNotificationText(item.message)}</p>
                    <time>${item.time}</time></div>
                </article>
            `).join("") : `<div class="notifications-empty">Chưa có thông báo nào.</div>`}
        </div>`;

    panel.hidden = !notificationPanelOpen;

    const close = $("notifications-close");
    if (close) close.onclick = closeNotificationPanel;
    const clear = $("notifications-clear");
    if (clear) clear.onclick = () => {
        systemNotifications.length = 0;
        unreadNotifications = 0;
        renderNotificationPanel();
        updateNotificationBadge();
    };
}

function escapeNotificationText(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;",
        '"': "&quot;", "'": "&#39;"
    })[char]);
}

function openNotificationPanel() {
    notificationPanelOpen = true;
    systemNotifications.forEach(item => {
        if (!item.read) item.read = true;
    });
    renderNotificationPanel();
    updateNotificationBadge();
}

function closeNotificationPanel() {
    notificationPanelOpen = false;
    const panel = $("notifications-panel");
    if (panel) panel.hidden = true;
}

function notify(message, type = "info") {
    systemNotifications.push({
        message: String(message),
        type: ["info", "success", "warning", "error"].includes(type) ? type : "info",
        time: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }),
        read: false
    });
    if (systemNotifications.length > 100) systemNotifications.shift();
    unreadNotifications = systemNotifications.filter(item => !item.read).length;
    updateNotificationBadge();
    if (notificationPanelOpen) renderNotificationPanel();
}

// Nhận thông báo từ các module khác (ví dụ account.js) và đưa
// tất cả vào cùng một hộp thông báo, không hiển thị toast nổi.
window.addEventListener("pystudio:notification", event => {
    const detail = event.detail || {};
    notify(detail.message || "Thông báo", detail.type || "info");
});

$("notifications-btn")?.addEventListener("click", () => {
    if (notificationPanelOpen) closeNotificationPanel();
    else openNotificationPanel();
});

document.addEventListener("pointerdown", event => {
    if (!notificationPanelOpen) return;
    const panel = $("notifications-panel");
    const button = $("notifications-btn");
    if (panel && !panel.contains(event.target) && button && !button.contains(event.target)) {
        closeNotificationPanel();
    }
});

updateNotificationBadge();

function terminalWrite(value) {
    if (!el.terminal) return;
    const text = String(value ?? "");
    if (!text) return;
    if (el.terminal.textContent && !el.terminal.textContent.endsWith("\n")) {
        el.terminal.textContent += "\n";
    }
    el.terminal.textContent += text;
    el.terminal.scrollTop = el.terminal.scrollHeight;
}

function clearTerminal() {
    if (el.terminal) el.terminal.textContent = "";
}

function setEditorText(code) {
    if (!editor) return;
    switchingFile = true;
    const key = currentProject && currentFile
        ? `${currentProject.id}:${currentFile.id}`
        : "__empty__";
    setEditorDocument(key, code || "");
    switchingFile = false;
}

function saveCurrentFile() {
    if (!currentProject || !currentFile || !editor) return;
    const code = getCode();
    saveFile(currentProject.id, currentFile.id, code);
    currentFile.code = code;
}

function scheduleCloudSync() {
    if (!cloudUser || !cloudReady) return;
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(syncNow, 1400);
}

async function syncNow() {
    if (!cloudUser || !cloudReady || cloudBusy) return;
    cloudBusy = true;
    const user = cloudUser;
    const generation = cloudGeneration;
    try {
        saveCurrentFile();
        await syncCloudProjects(user.uid, getProjects());
        if (cloudUser?.uid === user.uid && generation === cloudGeneration) {
            notify("Cloud đã đồng bộ.", "success");
        }
    } catch (error) {
        notify("Cloud Sync: " + error.message, "error");
    } finally {
        cloudBusy = false;
        if (cloudUser && cloudReady && generation !== cloudGeneration) scheduleCloudSync();
    }
}

async function initializeCloudUser(user) {
    cloudGeneration++;
    const generation = cloudGeneration;
    cloudUser = user;
    cloudReady = false;
    clearTimeout(cloudTimer);

    if (!user) {
        notify("Cloud chưa đăng nhập.");
        return;
    }

    notify("Đang tải dữ liệu Cloud...");
    try {
        const cloudProjects = await loadCloudProjects(user.uid);
        if (generation !== cloudGeneration) return;

        const owner = getLocalOwner();
        if (owner === user.uid) {
            if (cloudProjects.length) replaceProjects(cloudProjects);
        } else if (!owner) {
            const localProjects = getProjects();
            if (cloudProjects.length) {
                if (confirm("Tài khoản đã có project trên Cloud.\n\nOK: Tải Cloud về thiết bị.\nCancel: Giữ dữ liệu trên thiết bị.")) {
                    replaceProjects(cloudProjects);
                } else if (confirm("Tải project trên thiết bị lên Cloud?")) {
                    await syncCloudProjects(user.uid, localProjects);
                }
            } else if (confirm("Cloud đang trống. Tải project hiện tại lên Cloud?")) {
                await syncCloudProjects(user.uid, localProjects);
            }
            if (generation !== cloudGeneration) return;
            setLocalOwner(user.uid);
        } else {
            replaceProjects(cloudProjects);
            setLocalOwner(user.uid);
        }

        projects = getProjects();
        currentProject = projects[0] || createProject("MyProject");
        currentFile = currentProject.files.find(file => !file.path.endsWith("/.folder")) || null;
        openTabs = [];
        if (currentFile) openFile(currentFile);
        else setEditorText("");

        renderExplorer();
        renderTabs();
        cloudReady = true;
        notify("Đã kết nối Cloud: " + (user.email || user.uid), "success");
    } catch (error) {
        if (generation !== cloudGeneration) return;
        notify("Cloud Error: " + error.message, "error");
    }
}

onAuthStateChanged(auth, initializeCloudUser);

function createFileIcon(name) {
    const img = document.createElement("img");
    img.src = PYTHON_ICON;
    img.alt = "";
    img.className = "python-file-icon";
    img.width = 17;
    img.height = 17;
    if (!String(name).toLowerCase().endsWith(".py")) {
        img.style.opacity = ".45";
    }
    return img;
}

function addTab(file) {
    const found = openTabs.find(tab => tab.id === file.id && tab.projectId === currentProject.id);
    if (found) found.name = file.name;
    else openTabs.push({ id: file.id, name: file.name, projectId: currentProject.id });
}

function openFile(file) {
    if (!file || !editor) return;
    // Editor changes are persisted on every document update.
    currentFile = file;
    addTab(file);
    setEditorText(file.code || "");
    renderTabs();
    renderExplorer();
}

function renderTabs() {
    if (!el.tabs) return;
    el.tabs.replaceChildren();

    openTabs.forEach(tab => {
        const project = getProject(tab.projectId);
        const file = getFile(tab.projectId, tab.id);
        if (!project || !file) return;

        const button = document.createElement("div");
        button.className = "tab";
        if (currentFile?.id === tab.id && currentProject?.id === tab.projectId) {
            button.classList.add("active");
        }

        const icon = createFileIcon(tab.name);
        const label = document.createElement("span");
        label.className = "tab-label";
        label.textContent = tab.name;

        const close = document.createElement("button");
        close.className = "tab-close";
        close.type = "button";
        close.textContent = "×";
        close.setAttribute("aria-label", "Đóng tab");
        close.onclick = event => {
            event.stopPropagation();
            closeTab(tab.id, tab.projectId);
        };

        button.append(icon, label, close);
        button.onclick = () => {
            currentProject = project;
            openFile(file);
        };
        el.tabs.appendChild(button);
    });
}

function closeTab(fileId, projectId) {
    saveCurrentFile();
    const wasCurrent = currentFile?.id === fileId && currentProject?.id === projectId;
    openTabs = openTabs.filter(tab => !(tab.id === fileId && tab.projectId === projectId));

    if (wasCurrent) {
        const next = openTabs[openTabs.length - 1];
        const project = next && getProject(next.projectId);
        const file = next && getFile(next.projectId, next.id);
        if (project && file) {
            currentProject = project;
            currentFile = file;
            setEditorText(file.code || "");
        } else {
            currentFile = null;
            setEditorText("");
        }
    }
    renderTabs();
    renderExplorer();
}

function removeFileReferences(project, files) {
    const ids = new Set(files.map(file => file.id));
    openTabs = openTabs.filter(tab => !(tab.projectId === project.id && ids.has(tab.id)));
    if (currentProject?.id === project.id && currentFile && ids.has(currentFile.id)) {
        currentFile = null;
        setEditorText("");
    }
}


let activePopup = null;
function closeActionMenu() {
    activePopup?.remove();
    activePopup = null;
}
function showActionMenu(anchor, actions) {
    closeActionMenu();
    const menu = document.createElement("div");
    menu.className = "file-action-menu";
    actions.forEach(action => {
        if (action.separator) {
            const sep = document.createElement("div");
            sep.className = "file-menu-separator";
            menu.appendChild(sep);
            return;
        }
        const button = document.createElement("button");
        button.type = "button";
        button.className = action.danger ? "danger" : "";
        button.innerHTML = `<span class="menu-symbol">${action.icon || "›"}</span><span>${action.label}</span>`;
        button.onclick = () => {
            closeActionMenu();
            action.run?.();
        };
        menu.appendChild(button);
    });
    document.body.appendChild(menu);
    activePopup = menu;
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 24);
    menu.style.width = width + "px";
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.right - width));
    menu.style.left = left + "px";
    menu.style.top = Math.max(12, Math.min(window.innerHeight - menu.offsetHeight - 12, rect.bottom + 5)) + "px";
    setTimeout(() => {
        const outside = event => {
            if (!menu.contains(event.target) && event.target !== anchor) {
                closeActionMenu();
                document.removeEventListener("pointerdown", outside, true);
            }
        };
        document.addEventListener("pointerdown", outside, true);
    }, 0);
}
function askName(title, initial = "", placeholder = "") {
    return new Promise(resolve => {
        const overlay = document.createElement("div");
        overlay.className = "dialog-backdrop";
        overlay.innerHTML = `<section class="input-dialog"><h3></h3><input class="dialog-input" type="text" autocomplete="off"><div class="dialog-actions"><button class="dialog-cancel">Hủy</button><button class="dialog-ok">Xác nhận</button></div></section>`;
        overlay.querySelector("h3").textContent = title;
        const input = overlay.querySelector("input");
        input.value = initial;
        input.placeholder = placeholder;
        const finish = value => { overlay.remove(); resolve(value); };
        overlay.querySelector(".dialog-cancel").onclick = () => finish(null);
        overlay.querySelector(".dialog-ok").onclick = () => finish(input.value.trim());
        overlay.onclick = e => { if (e.target === overlay) finish(null); };
        input.onkeydown = e => {
            if (e.key === "Enter") finish(input.value.trim());
            if (e.key === "Escape") finish(null);
        };
        document.body.appendChild(overlay);
        setTimeout(() => input.focus(), 50);
    });
}
async function renameFileAction(project, file) {
    const name = await askName("Đổi tên file", file.name, "Ví dụ: main.py");
    if (!name || name === file.name) return;
    if (!renameFile(project.id, file.id, name)) {
        notify("Tên không hợp lệ hoặc đã tồn tại.", "error"); return;
    }
    openTabs.forEach(tab => { if (tab.projectId === project.id && tab.id === file.id) tab.name = name; });
    renderExplorer(); renderTabs(); scheduleCloudSync();
}
async function renameFolderAction(project, path) {
    const old = path.split("/").pop();
    const name = await askName("Đổi tên thư mục", old, "Tên thư mục");
    if (!name || name === old) return;
    if (!renameFolder(project.id, path, name)) {
        notify("Không thể đổi tên thư mục hoặc tên đã tồn tại.", "error"); return;
    }
    renderExplorer(); renderTabs(); scheduleCloudSync();
}
function fileMenu(project, file, anchor) {
    showActionMenu(anchor, [
        {icon:"▢",label:"Mở file",run:()=>{currentProject=project;openFile(file);closeExplorer();}},
        {icon:"✎",label:"Đổi tên",run:()=>renameFileAction(project,file)},
        {icon:"⧉",label:"Sao chép đường dẫn",run:()=>copyText(project.name+"/"+file.path)},
        {separator:true},
        {icon:"▣",label:"Chọn",run:()=>showSelectionDialog(project,[file])},
        {icon:"⌫",label:"Xóa file",danger:true,run:()=>deleteItems(project,[{kind:"file",file}])}
    ]);
}
function folderMenu(project, path, anchor) {
    showActionMenu(anchor, [
        {icon:"▸",label:"Tạo file trong thư mục",run:()=>createNamedFile(project,path)},
        {icon:"▱",label:"Tạo thư mục con",run:()=>createNamedFolder(project,path)},
        {icon:"✎",label:"Đổi tên",run:()=>renameFolderAction(project,path)},
        {icon:"▣",label:"Chọn thư mục",run:()=>showSelectionDialog(project,[],[{kind:"folder",path}])},
        {separator:true},
        {icon:"⌫",label:"Xóa thư mục và nội dung",danger:true,run:()=>deleteItems(project,[{kind:"folder",path}])}
    ]);
}
async function copyText(value) {
    try {
        await navigator.clipboard.writeText(value);
        notify("Đã sao chép đường dẫn.", "success");
    } catch {
        notify("Trình duyệt không cho phép sao chép.", "warning");
    }
}
function deleteItems(project, items) {
    if (!items.length) return;
    const descriptions = items.map(x => x.kind === "file" ? x.file.path : x.path);
    if (!confirm("Xóa mục đã chọn?\n\n" + descriptions.join("\n") + "\n\nThao tác này không thể hoàn tác.")) return;
    const removedFiles = new Map();
    items.forEach(item => {
        if (item.kind === "file") {
            removedFiles.set(item.file.id, item.file);
            deleteFile(project.id,item.file.id);
        } else if (item.kind === "folder") {
            project.files.filter(f => f.path.startsWith(item.path + "/")).forEach(f=>removedFiles.set(f.id,f));
            deleteFolder(project.id,item.path);
        }
    });
    removeFileReferences(project,[...removedFiles.values()]);
    renderExplorer(); renderTabs(); scheduleCloudSync();
    notify("Đã xóa mục đã chọn.", "success");
}
function showSelectionDialog(project, initialFiles=[], initialFolders=[]) {
    const overlay=document.createElement("div");
    overlay.className="dialog-backdrop";
    const modal=document.createElement("section");
    modal.className="selection-dialog";
    modal.innerHTML=`<header><h3>Chọn mục</h3><button class="dialog-x">×</button></header><div class="selection-list"></div><footer><button class="dialog-cancel">Hủy</button><button class="dialog-delete danger">Xóa đã chọn</button></footer>`;
    const list=modal.querySelector(".selection-list");
    const selected=new Map();
    initialFiles.forEach(f=>selected.set("f:"+f.id,{kind:"file",file:f}));
    initialFolders.forEach(f=>selected.set("d:"+f.path,f));
    const entries=[];
    project.files.forEach(file=>{if(!file.path.endsWith("/.folder"))entries.push({key:"f:"+file.id,label:file.path,item:{kind:"file",file}});});
    const folderPaths=new Set(project.files.filter(f=>f.path.endsWith("/.folder")).map(f=>f.path.slice(0,-8)));
    project.files.forEach(f=>{const parts=f.path.split("/");for(let i=1;i<parts.length;i++)folderPaths.add(parts.slice(0,i).join("/"));});
    [...folderPaths].sort().forEach(path=>entries.push({key:"d:"+path,label:"📁 "+path,item:{kind:"folder",path}}));
    entries.sort((a,b)=>a.label.localeCompare(b.label));
    entries.forEach(entry=>{
        const row=document.createElement("label");row.className="selection-row";
        const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=selected.has(entry.key);
        checkbox.onchange=()=>checkbox.checked?selected.set(entry.key,entry.item):selected.delete(entry.key);
        const text=document.createElement("span");text.textContent=entry.label;
        row.append(checkbox,text);list.appendChild(row);
    });
    const close=()=>overlay.remove();
    modal.querySelector(".dialog-x").onclick=close;
    modal.querySelector(".dialog-cancel").onclick=close;
    modal.querySelector(".dialog-delete").onclick=()=>{deleteItems(project,[...selected.values()]);close();};
    overlay.onclick=e=>{if(e.target===overlay)close();};
    modal.querySelector(".dialog-delete").disabled=false;
    modal.append;
    overlay.appendChild(modal);document.body.appendChild(overlay);
}
async function createNamedFile(project,path="") {
    const name=await askName("Tạo file mới","", "Ví dụ: main.py");
    if(!name)return;
    const file=createFile(project.id,name,path);
    if(!file){notify("Không thể tạo file. Kiểm tra tên hoặc thư mục.", "error");return;}
    currentProject=project;openFile(file);renderExplorer();scheduleCloudSync();closeExplorer();
}
async function createNamedFolder(project,parent="") {
    const name=await askName("Tạo thư mục mới","","Tên thư mục");
    if(!name)return;
    const path=parent?parent+"/"+name:name;
    if(!createFolder(project.id,path)){notify("Không thể tạo thư mục.", "error");return;}
    renderExplorer();scheduleCloudSync();
}
function projectMenu(project,anchor) {
    showActionMenu(anchor,[
        {icon:"▸",label:"Mở project",run:()=>{currentProject=project;const f=project.files.find(x=>!x.path.endsWith("/.folder"));if(f)openFile(f);closeExplorer();}},
        {icon:"＋",label:"Tạo file",run:()=>createNamedFile(project)},
        {icon:"▱",label:"Tạo thư mục",run:()=>createNamedFolder(project)},
        {icon:"☷",label:"Quản lý mục",run:()=>showSelectionDialog(project)},
        {separator:true},
        {icon:"⌫",label:"Xóa project",danger:true,run:()=>{
            if(getProjects().length<=1){notify("Không thể xóa project cuối cùng.","warning");return;}
            if(!confirm(`Xóa project "${project.name}" và toàn bộ dữ liệu?`))return;
            openTabs=openTabs.filter(t=>t.projectId!==project.id);deleteProject(project.id);projects=getProjects();
            if(currentProject?.id===project.id){currentProject=projects[0];currentFile=currentProject?.files.find(f=>!f.path.endsWith("/.folder"))||null;if(currentFile)openFile(currentFile);else setEditorText("");}
            renderExplorer();renderTabs();scheduleCloudSync();
        }}
    ]);
}
function renderExplorer() {
    if (!el.projectList) return;
    el.projectList.replaceChildren();
    projects = getProjects();

    projects.forEach(project => {
        const container = document.createElement("section");
        container.className = "project-container";

        const header = document.createElement("button");
        header.type = "button";
        header.className = "project-header";

        const arrow = document.createElement("span");
        arrow.className = "tree-arrow";
        arrow.textContent = "⌄";

        const folderIcon = document.createElement("span");
        folderIcon.className = "project-icon";
        folderIcon.textContent = "▣";

        const title = document.createElement("span");
        title.className = "project-title";
        title.textContent = project.name;

        const menu = document.createElement("span");
        menu.className = "project-menu-hint";
        menu.textContent = "⋯";

        header.append(arrow, folderIcon, title, menu);
        menu.onclick = event => { event.stopPropagation(); projectMenu(project, menu); };

        const tree = document.createElement("div");
        tree.className = "project-tree";

        const nodes = {};
        project.files.forEach(file => {
            const parts = file.path.split("/");
            let cursor = nodes;
            parts.forEach((part, index) => {
                cursor[part] ||= { children: {}, file: null };
                if (index === parts.length - 1) cursor[part].file = file;
                cursor = cursor[part].children;
            });
        });

        function renderNodes(branch, parent, parentPath = "") {
            Object.entries(branch).forEach(([name, node]) => {
                if (name === ".folder") return;
                const isFile = Boolean(node.file);
                const row = document.createElement("div");
                row.className = isFile ? "tree-row file-row" : "tree-row folder-row";

                const icon = isFile ? createFileIcon(name) : document.createElement("span");
                if (!isFile) {
                    icon.className = "tree-folder-icon";
                    icon.textContent = "▸";
                }

                const label = document.createElement("span");
                label.className = "tree-label";
                label.textContent = name;
                row.append(icon, label);
                const menuButton = document.createElement("button");
                menuButton.type = "button";
                menuButton.className = "tree-menu-button";
                menuButton.textContent = "•••";
                menuButton.setAttribute("aria-label", "Tùy chọn " + name);
                menuButton.onclick = event => {
                    event.stopPropagation();
                    isFile ? fileMenu(project, node.file, menuButton) : folderMenu(project, parentPath ? parentPath + "/" + name : name, menuButton);
                };
                row.appendChild(menuButton);

                if (isFile) {
                    if (currentProject?.id === project.id && currentFile?.id === node.file.id) {
                        row.classList.add("selected");
                    }
                    row.onclick = () => {
                        currentProject = project;
                        openFile(node.file);
                    };
                    row.oncontextmenu = event => {
                        event.preventDefault();
                        fileMenu(project, node.file, row);
                    };
                    addLongPress(row, () => fileMenu(project, node.file, row));
                } else {
                    const path = parentPath ? parentPath + "/" + name : name;
                    const children = document.createElement("div");
                    children.className = "tree-children";
                    renderNodes(node.children, children, path);
                    row.onclick = () => {
                        const collapsed = children.classList.toggle("collapsed");
                        icon.textContent = collapsed ? "▸" : "▾";
                    };
                    row.oncontextmenu = event => {
                        event.preventDefault();
                        folderMenu(project, path, row);
                    };
                    addLongPress(row, () => folderMenu(project, path, row));
                    parent.append(row, children);
                    return;
                }
                parent.appendChild(row);
            });
        }

        renderNodes(nodes, tree);

        header.onclick = () => {
            const collapsed = tree.classList.toggle("collapsed");
            arrow.textContent = collapsed ? "›" : "⌄";
        };
        header.oncontextmenu = event => {
            event.preventDefault();
            projectMenu(project, header);
        };
        addLongPress(header, () => projectMenu(project, header));

        container.append(header, tree);
        el.projectList.appendChild(container);
    });
}

function addLongPress(element, callback) {
    let timer = null;
    let moved = false;
    element.addEventListener("touchstart", () => {
        moved = false;
        timer = setTimeout(() => {
            if (!moved) callback();
        }, 650);
    }, { passive: true });
    ["touchend", "touchmove", "touchcancel"].forEach(type => {
        element.addEventListener(type, () => {
            moved = true;
            clearTimeout(timer);
        }, { passive: true });
    });
}

function showDeleteDialog(project, initialFiles = []) {
    const overlay = document.createElement("div");
    overlay.className = "delete-overlay";

    const modal = document.createElement("section");
    modal.className = "delete-modal";
    let selected = new Set(initialFiles.map(file => file.id));

    const heading = document.createElement("div");
    heading.className = "delete-heading";
    heading.innerHTML = "<strong>Quản lý file</strong>";

    const actions = document.createElement("div");
    actions.className = "delete-toolbar";

    const selectAll = document.createElement("button");
    selectAll.textContent = "Chọn tất cả";

    const deleteSelected = document.createElement("button");
    deleteSelected.className = "danger";
    deleteSelected.textContent = "Xóa đã chọn";

    const close = document.createElement("button");
    close.textContent = "×";
    close.className = "delete-close";
    close.onclick = () => overlay.remove();

    heading.appendChild(close);
    actions.append(selectAll, deleteSelected);

    const list = document.createElement("div");
    list.className = "delete-list";

    const files = project.files.filter(file => !file.path.endsWith("/.folder"));

    function renderList() {
        list.replaceChildren();
        files.forEach(file => {
            const row = document.createElement("label");
            row.className = "delete-item";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = selected.has(file.id);
            checkbox.onchange = () => {
                if (checkbox.checked) selected.add(file.id);
                else selected.delete(file.id);
            };
            const name = document.createElement("span");
            name.textContent = file.path;
            row.append(checkbox, name);
            list.appendChild(row);
        });
    }

    selectAll.onclick = () => {
        selected = selected.size === files.length
            ? new Set()
            : new Set(files.map(file => file.id));
        renderList();
    };

    deleteSelected.onclick = () => {
        const targets = files.filter(file => selected.has(file.id));
        if (!targets.length) {
            notify("Chưa chọn file.", "warning");
            return;
        }
        if (!confirm(`Xóa ${targets.length} file đã chọn?`)) return;
        targets.forEach(file => deleteFile(project.id, file.id));
        removeFileReferences(project, targets);
        overlay.remove();
        renderExplorer();
        renderTabs();
        scheduleCloudSync();
        notify(`Đã xóa ${targets.length} file.`, "success");
    };

    renderList();
    modal.append(heading, actions, list);
    overlay.appendChild(modal);
    overlay.addEventListener("click", event => {
        if (event.target === overlay) overlay.remove();
    });
    document.body.appendChild(overlay);
}

function createNewFile() {
    if (!currentProject) return;
    const name = prompt("Tên file mới:", "main.py");
    if (!name) return;
    const file = createFile(currentProject.id, name);
    if (!file) {
        notify("Không thể tạo file. Tên không hợp lệ hoặc đã tồn tại.", "error");
        return;
    }
    openFile(file);
    renderExplorer();
    scheduleCloudSync();
    notify("Đã tạo file.", "success");
}

function createNewFolder() {
    if (!currentProject) return;
    const name = prompt("Tên thư mục mới:");
    if (!name) return;
    if (!createFolder(currentProject.id, name)) {
        notify("Không thể tạo thư mục.", "error");
        return;
    }
    renderExplorer();
    scheduleCloudSync();
    notify("Đã tạo thư mục.", "success");
}

async function createNewProject() {
    const name = await askName("Tạo project mới", "", "Tên project");
    if (!name) return;
    saveCurrentFile();
    const project = createProject(name);
    if (!project) {
        notify("Tên project không hợp lệ.", "error");
        return;
    }
    currentProject = project;
    currentFile = project.files[0] || null;
    if (currentFile) openFile(currentFile);
    renderExplorer(); renderTabs(); scheduleCloudSync();
    notify("Đã tạo project.", "success");
}


/* MOBILE FILE DRAWER */
function closeExplorer() {
    if (!el.sidebar) return;
    el.sidebar.classList.remove("drawer-open");
    $("drawer-backdrop")?.classList.remove("visible");
}
function openExplorer() {
    if (!el.sidebar) return;
    el.sidebar.classList.add("drawer-open");
    $("drawer-backdrop")?.classList.add("visible");
}
function toggleExplorer() {
    if (el.sidebar?.classList.contains("drawer-open")) closeExplorer();
    else openExplorer();
}
if ($("explorer-toggle-btn")) $("explorer-toggle-btn").onclick = toggleExplorer;
if ($("files-search-btn")) $("files-search-btn").onclick = () => {
    const input=$("files-search");
    input.hidden=!input.hidden;
    if(!input.hidden) input.focus(); else {input.value="";renderExplorer();}
};
if ($("files-search")) $("files-search").addEventListener("input", event => {
    const q=event.target.value.trim().toLowerCase();
    document.querySelectorAll("#project-list .project-container").forEach(container=>{
        let any=false;
        container.querySelectorAll(".tree-row").forEach(row=>{
            const match=!q || row.textContent.toLowerCase().includes(q);
            row.style.display=match?"flex":"none";
            if(match) any=true;
        });
        const projectMatch=container.querySelector(".project-title")?.textContent.toLowerCase().includes(q);
        container.style.display=(!q || any || projectMatch)?"":"none";
        if(q) container.querySelectorAll(".project-tree,.tree-children").forEach(node=>node.classList.remove("collapsed"));
    });
});
if ($("files-new-file-btn")) $("files-new-file-btn").onclick=()=>currentProject&&createNamedFile(currentProject);
if ($("files-new-folder-btn")) $("files-new-folder-btn").onclick=()=>currentProject&&createNamedFolder(currentProject);
if ($("files-more-btn")) $("files-more-btn").onclick=event=>currentProject&&showActionMenu(event.currentTarget,[
    {icon:"＋",label:"Tạo project",run:createNewProject},
    {icon:"▣",label:"Quản lý mục",run:()=>showSelectionDialog(currentProject)},
    {icon:"↻",label:"Làm mới Explorer",run:renderExplorer}
]);
$("drawer-backdrop")?.addEventListener("click", closeExplorer);
let touchStartX=0, touchStartY=0;
document.addEventListener("touchstart", e=>{
    const t=e.touches[0]; touchStartX=t.clientX; touchStartY=t.clientY;
},{passive:true});
document.addEventListener("touchend", e=>{
    const t=e.changedTouches[0], dx=t.clientX-touchStartX, dy=t.clientY-touchStartY;
    if(Math.abs(dx)<70 || Math.abs(dx)<Math.abs(dy)*1.3) return;
    if(touchStartX<24 && dx>0) openExplorer();
    else if(el.sidebar?.classList.contains("drawer-open") && dx<0 && touchStartX<el.sidebar.getBoundingClientRect().right+20) closeExplorer();
},{passive:true});

// Editor initialization: callback order follows editor.js (line, column).
try {
    editor = createEditor(
        el.editor,
        code => {
            if (switchingFile || !currentProject || !currentFile) return;
            saveFile(currentProject.id, currentFile.id, code);
            currentFile.code = code;
            scheduleCloudSync();
        },
        (line, column) => {
            if (el.cursor) el.cursor.textContent = `Ln ${line}, Col ${column}`;
        }
    );
} catch (error) {
    notify("Editor Error: " + error.message, "error", 7000);
}

function setZoom(target, amount) {
    const current = Number(getComputedStyle(document.documentElement).getPropertyValue(target).replace("px", "")) || (target === "--editor-font-size" ? 14 : 13);
    const next = Math.max(9, Math.min(26, current + amount));
    document.documentElement.style.setProperty(target, next + "px");
    return next;
}

function addZoomControls(parent, target, initial) {
    const group = document.createElement("div");
    group.className = "zoom-controls";
    const minus = document.createElement("button");
    minus.textContent = "A−";
    minus.title = "Thu nhỏ chữ";
    const label = document.createElement("span");
    label.textContent = initial + "px";
    const plus = document.createElement("button");
    plus.textContent = "A+";
    plus.title = "Phóng to chữ";

    minus.onclick = () => label.textContent = setZoom(target, -1) + "px";
    plus.onclick = () => label.textContent = setZoom(target, 1) + "px";
    group.append(minus, label, plus);
    parent.appendChild(group);
}

if (el.toolbar) addZoomControls(el.toolbar, "--editor-font-size", 14);
if (el.terminalHeading) addZoomControls(el.terminalHeading, "--terminal-font-size", 13);

function setupTerminalResize() {
    if (!el.terminalPanel) return;
    const handle = document.createElement("div");
    handle.className = "terminal-resize-handle";
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-label", "Thay đổi chiều cao Terminal");
    el.terminalPanel.parentNode.insertBefore(handle, el.terminalPanel);

    let startY = 0;
    let startHeight = 0;
    let active = false;

    handle.addEventListener("pointerdown", event => {
        if (el.terminalPanel.classList.contains("is-collapsed")) return;
        active = true;
        startY = event.clientY;
        startHeight = el.terminalPanel.getBoundingClientRect().height;
        handle.setPointerCapture(event.pointerId);
        event.preventDefault();
    });

    handle.addEventListener("pointermove", event => {
        if (!active) return;
        const max = Math.floor(window.innerHeight * 0.68);
        const height = Math.max(85, Math.min(max, startHeight + startY - event.clientY));
        el.terminalPanel.style.height = height + "px";
    });

    const stop = () => { active = false; };
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
}

setupTerminalResize();

if (el.clear) el.clear.onclick = clearTerminal;

if (el.terminalToggle && el.terminalPanel) {
    el.terminalToggle.onclick = () => {
        const collapsed = el.terminalPanel.classList.toggle("is-collapsed");
        el.terminalToggle.textContent = collapsed ? "⌃" : "⌄";
        el.terminalToggle.setAttribute("aria-label", collapsed ? "Mở Terminal" : "Thu gọn Terminal");
    };
}

if ($("new-file-btn")) $("new-file-btn").onclick = () => currentProject && createNamedFile(currentProject);
if ($("new-folder-btn")) $("new-folder-btn").onclick = () => currentProject && createNamedFolder(currentProject);

if ($("manage-files-btn")) {
    $("manage-files-btn").onclick = () => {
        if (currentProject) showSelectionDialog(currentProject);
    };
}
if ($("new-project-btn")) $("new-project-btn").onclick = createNewProject;
if ($("undo-btn")) $("undo-btn").onclick = () => undoEditor();
if ($("redo-btn")) $("redo-btn").onclick = () => redoEditor();
if ($("save-btn")) {
    $("save-btn").onclick = () => {
        saveCurrentFile();
        scheduleCloudSync();
        notify("Đã lưu file.", "success");
    };
}
if ($("account-btn")) $("account-btn").onclick = openAccountMenu;
if ($("extensions-btn")) $("extensions-btn").onclick = openExtensions;
if ($("app-builder-btn")) $("app-builder-btn").onclick = () => openAppBuilder(currentProject);

if (el.run) {
    el.run.onclick = async () => {
        if (!runtimeReady) {
            notify("Python Runtime đang khởi tạo.", "warning");
            return;
        }
        if (!currentFile) {
            notify("Chưa có file đang mở.", "warning");
            return;
        }
        if (isPythonRunning()) {
            notify("Một chương trình đang chạy.", "warning");
            return;
        }

        saveCurrentFile();
        scheduleCloudSync();
        el.run.disabled = true;
        if (el.stop) el.stop.disabled = true;
        clearTerminal();

        try {
            const result = await runPython(getCode());
            if (result) terminalWrite(result);
            if (!result) terminalWrite("Process finished.");
        } catch (error) {
            terminalWrite(String(error));
        } finally {
            el.run.disabled = false;
            if (el.stop) el.stop.disabled = true;
        }
    };
}

if (el.stop) {
    el.stop.disabled = true;
    el.stop.onclick = () => notify("Pyodide hiện chưa hỗ trợ dừng tác vụ đang chạy ngay lập tức.", "warning");
}

async function initializePyStudio() {
    try {
        if (el.status) el.status.textContent = "Runtime: Loading";
        await initializeRuntime(message => {
            if (el.status) el.status.textContent = message;
        });
        runtimeReady = true;
        notify("Python Runtime đã sẵn sàng.", "success");
    } catch (error) {
        if (el.status) el.status.textContent = "Runtime: Error";
        notify("Runtime Error: " + error.message, "error", 7000);
        return;
    }

    try {
        if (el.status) el.status.textContent = "Jedi: Loading";
        await initializeIntelligence(message => {
            if (el.status) el.status.textContent = message;
        });
        if (el.status) el.status.textContent = "Runtime: Ready";
        notify("Python Intelligence đã sẵn sàng.", "success");
    } catch (error) {
        if (el.status) el.status.textContent = "Runtime: Ready";
        notify("Jedi chưa sẵn sàng: " + error.message, "warning");
    }
}

if (currentFile && editor) openFile(currentFile);
renderExplorer();
renderTabs();
terminalWrite("PyStudio 2.0");
initializePyStudio();

window.addEventListener("error", event => {
    notify("JavaScript: " + event.message, "error", 7000);
});
window.addEventListener("unhandledrejection", event => {
    notify("Promise: " + String(event.reason), "error", 7000);
});
