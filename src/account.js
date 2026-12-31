import { auth } from "./firebase.js";

import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    updateProfile,
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";


// =====================================
// PYTHON ACCOUNT SERVER
// =====================================

const ACCOUNT_SERVER = "https://pystudio-backend.onrender.com";

const root = document.getElementById("modal-root");

let currentUser = null;
let currentProfile = {};
let accountMode = "login";
let accountOpen = false;


// =====================================
// SERVER REQUEST
// =====================================

async function serverRequest(path, options = {}) {
    const user = auth.currentUser;

    if (!user) {
        throw new Error("Bạn chưa đăng nhập.");
    }

    const token = await user.getIdToken();

    const response = await fetch(
        ACCOUNT_SERVER + path,
        {
            ...options,
            headers: {
                "Authorization": "Bearer " + token,
                ...(options.body ? {
                    "Content-Type": "application/json"
                } : {}),
                ...options.headers
            }
        }
    );

    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error("Server trả về dữ liệu không hợp lệ.");
    }

    if (!response.ok || data.success === false) {
        throw new Error(data.error || "Lỗi kết nối server.");
    }

    return data;
}


// =====================================
// LOAD PROFILE
// =====================================

async function loadProfile(user) {
    const data = await serverRequest("/api/me");

    const account = data.account;

    const googleProvider = user.providerData.find(
        provider => provider.providerId === "google.com"
    );

    currentProfile = {
        uid: account.uid,
        email: account.email,
        displayName:
            account.username ||
            user.displayName ||
            "",
        avatarURL: account.avatar
            ? ACCOUNT_SERVER + account.avatar + "?t=" + Date.now()
            : "",
        googlePhotoURL: googleProvider?.photoURL || "",
        createdAt: account.created_at,
        updatedAt: account.updated_at
    };

    return currentProfile;
}


// =====================================
// NOTIFICATION
// =====================================

function notify(message, type = "info") {
    // Chuyển thông báo tài khoản về hộp Thông báo chung của PyStudio.
    // Không tạo toast riêng che giao diện.
    window.dispatchEvent(new CustomEvent("pystudio:notification", {
        detail: {
            message: String(message),
            type: ["info", "success", "warning", "error"].includes(type)
                ? type
                : "info"
        }
    }));
}


// =====================================
// ERROR MESSAGE
// =====================================

function getErrorMessage(error) {
    const messages = {
        "auth/invalid-email": "Email không hợp lệ.",
        "auth/user-not-found": "Tài khoản không tồn tại.",
        "auth/wrong-password": "Mật khẩu không chính xác.",
        "auth/invalid-credential": "Email hoặc mật khẩu không chính xác.",
        "auth/email-already-in-use": "Email này đã được đăng ký.",
        "auth/weak-password": "Mật khẩu cần ít nhất 6 ký tự.",
        "auth/too-many-requests": "Quá nhiều lần thử. Hãy thử lại sau.",
        "auth/network-request-failed": "Lỗi kết nối mạng.",
        "auth/popup-closed-by-user": "Bạn đã đóng cửa sổ đăng nhập Google.",
        "auth/unauthorized-domain": "Tên miền chưa được cấp quyền trong Firebase."
    };

    return messages[error.code] ||
        error.message ||
        "Đã xảy ra lỗi.";
}


// =====================================
// MODAL
// =====================================

function closeAccountMenu() {
    accountOpen = false;
    root.innerHTML = "";
}

export async function openAccountMenu() {
    accountOpen = true;
    await renderAccount();
}


// =====================================
// LOGIN UI
// =====================================

function renderLogin() {
    root.innerHTML = `
        <div class="account-backdrop" id="account-backdrop">

            <section class="account-card">

                <button class="account-close" id="close-account">
                    ×
                </button>

                <div class="account-brand">
                    <img class="account-logo" src="./assets/python-logo.svg" alt="Python">
                    <h2>PyStudio</h2>
                    <p>Your Python development environment</p>
                </div>

                <div class="account-tabs">

                    <button id="login-tab"
                        class="${accountMode === "login" ? "active" : ""}">
                        Đăng nhập
                    </button>

                    <button id="register-tab"
                        class="${accountMode === "register" ? "active" : ""}">
                        Đăng ký
                    </button>

                </div>

                <form id="account-form">

                    <label>Email</label>

                    <input
                        id="account-email"
                        type="email"
                        placeholder="name@example.com"
                        autocomplete="email"
                        required
                    >

                    <label>Mật khẩu</label>

                    <div class="password-wrapper">

                        <input
                            id="account-password"
                            type="password"
                            placeholder="Nhập mật khẩu"
                            autocomplete="${accountMode === "login" ? "current-password" : "new-password"}"
                            required
                        >

                        <button type="button" id="toggle-password">
                            Hiện
                        </button>

                    </div>

                    <button
                        class="account-primary"
                        type="submit"
                        id="login-btn"
                    >
                        ${accountMode === "login"
                            ? "Đăng nhập"
                            : "Tạo tài khoản"}
                    </button>

                </form>

                <button class="account-forgot" id="forgot-password">
                    Quên mật khẩu?
                </button>

                <div class="account-divider">
                    <span>HOẶC</span>
                </div>

                <button class="account-google" id="google-login">
                    <span class="google-icon">G</span>
                    Tiếp tục với Google
                </button>

                <p class="account-footer">
                    Bằng việc tiếp tục, bạn đồng ý sử dụng PyStudio.
                </p>

            </section>

        </div>
    `;

    document.getElementById("close-account").onclick =
        closeAccountMenu;

    document.getElementById("account-backdrop").onclick = e => {
        if (e.target.id === "account-backdrop") {
            closeAccountMenu();
        }
    };

    document.getElementById("login-tab").onclick = () => {
        accountMode = "login";
        renderLogin();
    };

    document.getElementById("register-tab").onclick = () => {
        accountMode = "register";
        renderLogin();
    };

    document.getElementById("toggle-password").onclick = () => {
        const input = document.getElementById("account-password");
        const button = document.getElementById("toggle-password");

        input.type =
            input.type === "password" ? "text" : "password";

        button.textContent =
            input.type === "password" ? "Hiện" : "Ẩn";
    };

    document.getElementById("account-form").onsubmit =
        async event => {

            event.preventDefault();

            const email =
                document.getElementById("account-email").value.trim();

            const password =
                document.getElementById("account-password").value;

            const button =
                document.getElementById("login-btn");

            button.disabled = true;
            button.textContent = "Đang xử lý...";

            try {
                if (accountMode === "login") {

                    await signInWithEmailAndPassword(
                        auth,
                        email,
                        password
                    );

                } else {

                    await createUserWithEmailAndPassword(
                        auth,
                        email,
                        password
                    );

                }

                notify("Thành công!", "success");

                await renderAccount();

            } catch (error) {

                notify(getErrorMessage(error), "error");

                button.disabled = false;

                button.textContent =
                    accountMode === "login"
                        ? "Đăng nhập"
                        : "Tạo tài khoản";
            }
        };

    document.getElementById("forgot-password").onclick =
        async () => {

            const email =
                document.getElementById("account-email").value.trim();

            if (!email) {
                notify("Hãy nhập email trước.", "error");
                return;
            }

            try {
                await sendPasswordResetEmail(auth, email);

                notify(
                    "Đã gửi email đặt lại mật khẩu.",
                    "success"
                );

            } catch (error) {
                notify(getErrorMessage(error), "error");
            }
        };

    document.getElementById("google-login").onclick =
        googleLogin;
}


// =====================================
// GOOGLE LOGIN
// =====================================

async function googleLogin() {
    const provider = new GoogleAuthProvider();

    provider.setCustomParameters({
        prompt: "select_account"
    });

    try {
        if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {

            await signInWithRedirect(auth, provider);

            return;
        }

        await signInWithPopup(auth, provider);

    } catch (error) {
        notify(getErrorMessage(error), "error");
    }
}


// =====================================
// GOOGLE REDIRECT RESULT
// =====================================

getRedirectResult(auth).catch(error => {
    notify(getErrorMessage(error), "error");
});


// =====================================
// ACCOUNT PROFILE UI
// =====================================

async function renderAccount() {
    if (!accountOpen) return;

    const user = auth.currentUser;

    currentUser = user;

    if (!user) {
        renderLogin();
        return;
    }

    try {
        await loadProfile(user);

    } catch (error) {

        console.error("Account server:", error);

        notify(
            "Không kết nối được Python Account Server.",
            "error"
        );

        renderServerError(error.message);

        return;
    }

    if (!accountOpen) return;

    const avatar =
        currentProfile.avatarURL ||
        currentProfile.googlePhotoURL ||
        "";

    const displayName =
        currentProfile.displayName ||
        "Người dùng PyStudio";

    root.innerHTML = `
        <div class="account-backdrop" id="account-backdrop">

            <section class="account-card account-profile">

                <button class="account-close" id="close-account">
                    ×
                </button>

                <div class="profile-heading">
                    <h2>Tài khoản</h2>
                    <p>Quản lý hồ sơ PyStudio của bạn</p>
                </div>

                <div class="profile-avatar-area">

                    <div class="profile-avatar" id="profile-avatar">

                        ${
                            avatar
                                ? `<img src="${escapeAttribute(avatar)}" alt="Avatar">`
                                : `<span>${escapeHTML(displayName.charAt(0).toUpperCase())}</span>`
                        }

                    </div>

                    <label
                        class="avatar-upload-button"
                        for="avatar-input"
                    >
                        Thay đổi ảnh đại diện
                    </label>

                    <input
                        type="file"
                        id="avatar-input"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                    >

                    ${
                        currentProfile.googlePhotoURL
                            ? `
                                <button
                                    class="avatar-reset"
                                    id="restore-google-avatar"
                                >
                                    Khôi phục ảnh Google
                                </button>
                            `
                            : ""
                    }

                </div>

                <div class="profile-info">

                    <label>Tên hiển thị</label>

                    <input
                        id="profile-name"
                        value="${escapeAttribute(displayName)}"
                        maxlength="40"
                    >

                    <label>Email</label>

                    <div class="profile-readonly">
                        ${escapeHTML(user.email || "Không có email")}
                    </div>

                    <label>User ID</label>

                    <div class="profile-readonly profile-uid">
                        ${escapeHTML(user.uid)}
                    </div>

                    <button
                        class="account-primary"
                        id="save-profile"
                    >
                        Lưu thay đổi
                    </button>

                    <button
                        class="account-logout"
                        id="logout-btn"
                    >
                        Đăng xuất
                    </button>

                </div>

            </section>

        </div>
    `;

    document.getElementById("close-account").onclick =
        closeAccountMenu;

    document.getElementById("account-backdrop").onclick = event => {

        if (event.target.id === "account-backdrop") {
            closeAccountMenu();
        }

    };

    document.getElementById("logout-btn").onclick =
        async () => {

            try {

                await signOut(auth);

                notify("Đã đăng xuất.", "success");

                renderLogin();

            } catch (error) {
                notify(getErrorMessage(error), "error");
            }

        };

    document.getElementById("save-profile").onclick =
        saveProfile;

    document.getElementById("avatar-input").onchange =
        uploadAvatar;

    const restoreButton =
        document.getElementById("restore-google-avatar");

    if (restoreButton) {
        restoreButton.onclick = restoreGoogleAvatar;
    }
}


// =====================================
// SERVER ERROR UI
// =====================================

function renderServerError(message) {
    root.innerHTML = `
        <div class="account-backdrop" id="account-backdrop">

            <section class="account-card">

                <button class="account-close" id="close-account">
                    ×
                </button>

                <div class="profile-heading">
                    <h2>Không kết nối được server</h2>
                    <p>PyStudio Account Server không phản hồi.</p>
                </div>

                <div class="profile-readonly">
                    ${escapeHTML(message)}
                </div>

                <button class="account-primary" id="retry-server">
                    Thử kết nối lại
                </button>

            </section>

        </div>
    `;

    document.getElementById("close-account").onclick =
        closeAccountMenu;

    document.getElementById("retry-server").onclick =
        renderAccount;

    document.getElementById("account-backdrop").onclick =
        event => {
            if (event.target.id === "account-backdrop") {
                closeAccountMenu();
            }
        };
}


// =====================================
// SAVE PROFILE
// =====================================

async function saveProfile() {
    const name =
        document.getElementById("profile-name").value.trim();

    if (!name) {
        notify("Tên hiển thị không được để trống.", "error");
        return;
    }

    if (name.length > 40) {
        notify("Tên tối đa 40 ký tự.", "error");
        return;
    }

    const button =
        document.getElementById("save-profile");

    button.disabled = true;
    button.textContent = "Đang lưu...";

    try {

        await serverRequest("/api/profile", {
            method: "POST",
            body: JSON.stringify({
                username: name
            })
        });

        await updateProfile(currentUser, {
            displayName: name
        });

        currentProfile.displayName = name;

        notify("Đã cập nhật hồ sơ.", "success");

        await renderAccount();

    } catch (error) {

        console.error(error);

        notify(error.message, "error");

        button.disabled = false;
        button.textContent = "Lưu thay đổi";
    }
}


// =====================================
// UPLOAD AVATAR
// =====================================

async function uploadAvatar(event) {
    const file = event.target.files[0];

    if (!file) return;

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
        notify("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.", "error");
        event.target.value = "";
        return;
    }

    if (file.size > 2 * 1024 * 1024) {
        notify("Ảnh không được vượt quá 2MB.", "error");
        event.target.value = "";
        return;
    }

    const avatarElement =
        document.getElementById("profile-avatar");

    avatarElement.innerHTML = "<span>...</span>";

    try {

        const imageData = await new Promise((resolve, reject) => {

            const reader = new FileReader();

            reader.onload = () => resolve(reader.result);

            reader.onerror = () => {
                reject(new Error("Không đọc được ảnh."));
            };

            reader.readAsDataURL(file);

        });

        const result = await serverRequest("/api/avatar", {
            method: "POST",

            body: JSON.stringify({
                image: imageData
            })
        });

        currentProfile.avatarURL =
            ACCOUNT_SERVER + result.avatar + "?t=" + Date.now();

        notify("Đã cập nhật ảnh đại diện.", "success");

        await renderAccount();

    } catch (error) {

        console.error(error);

        notify(error.message || "Không thể tải ảnh lên.", "error");

        await renderAccount();

    } finally {
        event.target.value = "";
    }
}


// =====================================
// RESTORE GOOGLE AVATAR
// =====================================

async function restoreGoogleAvatar() {
    if (!currentProfile.googlePhotoURL) {
        notify("Tài khoản không có ảnh Google.", "error");
        return;
    }

    try {

        await serverRequest("/api/avatar", {
            method: "DELETE"
        });

        currentProfile.avatarURL = "";

        notify("Đã khôi phục ảnh Google.", "success");

        await renderAccount();

    } catch (error) {

        notify(error.message, "error");

    }
}


// =====================================
// HTML SAFE TEXT
// =====================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function escapeAttribute(value) {
    return escapeHTML(value);
}


// =====================================
// AUTH STATE
// =====================================

onAuthStateChanged(auth, async user => {

    currentUser = user;

    if (!user) {

        currentProfile = {};

        if (accountOpen) {
            renderLogin();
        }

        return;
    }

    if (accountOpen) {
        await renderAccount();
    }

});