
import os
import json
import sqlite3
import time
import urllib.request
import urllib.parse
import base64
import hashlib

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "accounts.db")
AVATAR_DIR = os.path.join(BASE_DIR, "avatars")

FIREBASE_API_KEY = "AIzaSyCf8RcNDkIiiQGqzfDLA7ZeFzX_GpWYn14"
PROJECT_ID = "loginpy-9e72e"

HOST = "0.0.0.0"
PORT = 8080

MAX_AVATAR_SIZE = 2 * 1024 * 1024

os.makedirs(AVATAR_DIR, exist_ok=True)


# =====================================
# DATABASE
# =====================================

def connect_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def initialize_database():
    conn = connect_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS accounts (
            uid TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            username TEXT DEFAULT '',
            avatar TEXT DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )
    """)

    conn.commit()
    conn.close()


def get_account(uid):
    conn = connect_db()

    row = conn.execute(
        "SELECT * FROM accounts WHERE uid = ?",
        (uid,)
    ).fetchone()

    conn.close()

    return dict(row) if row else None


def save_account(user):
    now = int(time.time())

    conn = connect_db()

    conn.execute("""
        INSERT INTO accounts (
            uid, email, username, avatar, created_at, updated_at
        )
        VALUES (?, ?, '', '', ?, ?)

        ON CONFLICT(uid) DO UPDATE SET
            email = excluded.email,
            updated_at = excluded.updated_at
    """, (
        user["uid"],
        user["email"],
        now,
        now
    ))

    conn.commit()
    conn.close()

    return get_account(user["uid"])


# =====================================
# FIREBASE AUTH
# =====================================

def verify_token(token):

    url = (
        "https://identitytoolkit.googleapis.com/v1/"
        "accounts:lookup?key=" + FIREBASE_API_KEY
    )

    payload = json.dumps({
        "idToken": token
    }).encode("utf-8")

    request = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Content-Type": "application/json"
        },
        method="POST"
    )

    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            result = json.loads(response.read().decode("utf-8"))

        users = result.get("users", [])

        if not users:
            raise ValueError("Không tìm thấy tài khoản Firebase.")

        account = users[0]

        return {
            "uid": account["localId"],
            "email": account.get("email", "")
        }

    except Exception as error:
        raise ValueError("Firebase authentication failed: " + str(error))


# =====================================
# HTTP SERVER
# =====================================

class API(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        print("[API]", fmt % args)

    def send_json(self, status, data):

        body = json.dumps(
            data,
            ensure_ascii=False
        ).encode("utf-8")

        try:
            self.send_response(status)
            self.send_header(
                "Content-Type",
                "application/json; charset=utf-8"
            )
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header(
                "Access-Control-Allow-Headers",
                "Authorization, Content-Type"
            )
            self.send_header(
                "Access-Control-Allow-Methods",
                "GET, POST, DELETE, OPTIONS"
            )
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        except (BrokenPipeError, ConnectionResetError):
            pass

    def read_json(self):

        length = int(self.headers.get("Content-Length", "0"))

        if length <= 0:
            raise ValueError("Không có dữ liệu gửi lên.")

        if length > MAX_AVATAR_SIZE * 2:
            raise ValueError("Dữ liệu vượt giới hạn.")

        raw = self.rfile.read(length)

        return json.loads(raw.decode("utf-8"))

    def authenticate(self):

        header = self.headers.get("Authorization", "")

        if not header.startswith("Bearer "):
            raise ValueError("Thiếu Firebase ID Token.")

        token = header[7:].strip()

        if not token:
            raise ValueError("Token trống.")

        return verify_token(token)

    def get_authenticated_account(self):

        user = self.authenticate()
        account = save_account(user)

        return user, account

    # =================================
    # GET
    # =================================

    def do_GET(self):

        path = unquote(urlparse(self.path).path)

        if path == "/":

            self.send_json(200, {
                "server": "PyStudio Account Server",
                "version": "1.0",
                "status": "running"
            })
            return

        if path == "/health":

            self.send_json(200, {
                "success": True,
                "database": os.path.exists(DB_PATH)
            })
            return

        if path == "/api/me":

            try:
                user, account = self.get_authenticated_account()

                avatar_url = ""

                if account["avatar"]:
                    avatar_url = "/api/avatar/" + user["uid"]

                self.send_json(200, {
                    "success": True,
                    "account": {
                        "uid": account["uid"],
                        "email": account["email"],
                        "username": account["username"],
                        "avatar": avatar_url,
                        "created_at": account["created_at"],
                        "updated_at": account["updated_at"]
                    }
                })

            except Exception as error:
                self.send_json(401, {
                    "success": False,
                    "error": str(error)
                })

            return

        if path.startswith("/api/avatar/"):

            uid = path.split("/")[-1]
            account = get_account(uid)

            if not account or not account["avatar"]:
                self.send_json(404, {
                    "error": "Avatar không tồn tại."
                })
                return

            filename = os.path.basename(account["avatar"])
            filepath = os.path.join(AVATAR_DIR, filename)

            if not os.path.isfile(filepath):
                self.send_json(404, {
                    "error": "Không tìm thấy ảnh."
                })
                return

            extension = os.path.splitext(filepath)[1].lower()

            content_types = {
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".webp": "image/webp"
            }

            with open(filepath, "rb") as file:
                body = file.read()

            self.send_response(200)
            self.send_header(
                "Content-Type",
                content_types.get(extension, "application/octet-stream")
            )
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()

            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

            return

        self.send_json(404, {"error": "Not found"})

    # =================================
    # POST
    # =================================

    def do_POST(self):

        path = urlparse(self.path).path

        if path == "/api/profile":

            try:
                user, account = self.get_authenticated_account()
                data = self.read_json()

                username = str(data.get("username", "")).strip()

                if not username:
                    raise ValueError("Tên không được để trống.")

                if len(username) > 40:
                    raise ValueError("Tên tối đa 40 ký tự.")

                conn = connect_db()

                conn.execute("""
                    UPDATE accounts
                    SET username = ?, updated_at = ?
                    WHERE uid = ?
                """, (
                    username,
                    int(time.time()),
                    user["uid"]
                ))

                conn.commit()
                conn.close()

                self.send_json(200, {
                    "success": True,
                    "username": username
                })

            except Exception as error:
                self.send_json(400, {
                    "success": False,
                    "error": str(error)
                })

            return

        if path == "/api/avatar":

            try:
                user, account = self.get_authenticated_account()
                data = self.read_json()

                image_data = data.get("image", "")

                if "," in image_data:
                    image_data = image_data.split(",", 1)[1]

                image = base64.b64decode(
                    image_data,
                    validate=True
                )

                if not image or len(image) > MAX_AVATAR_SIZE:
                    raise ValueError("Ảnh không hợp lệ hoặc vượt 2MB.")

                if image.startswith(b"\x89PNG\r\n\x1a\n"):
                    extension = ".png"

                elif image.startswith(b"\xff\xd8\xff"):
                    extension = ".jpg"

                elif (
                    image.startswith(b"RIFF")
                    and image[8:12] == b"WEBP"
                ):
                    extension = ".webp"

                else:
                    raise ValueError("Chỉ nhận PNG, JPG hoặc WebP.")

                filename = hashlib.sha256(
                    user["uid"].encode()
                ).hexdigest() + extension

                filepath = os.path.join(AVATAR_DIR, filename)
                temp_path = filepath + ".tmp"

                with open(temp_path, "wb") as file:
                    file.write(image)

                os.replace(temp_path, filepath)

                conn = connect_db()

                conn.execute("""
                    UPDATE accounts
                    SET avatar = ?, updated_at = ?
                    WHERE uid = ?
                """, (
                    filename,
                    int(time.time()),
                    user["uid"]
                ))

                conn.commit()
                conn.close()

                self.send_json(200, {
                    "success": True,
                    "avatar": "/api/avatar/" + user["uid"]
                })

            except Exception as error:
                self.send_json(400, {
                    "success": False,
                    "error": str(error)
                })

            return

        self.send_json(404, {"error": "Not found"})

    # =================================
    # DELETE
    # =================================

    def do_DELETE(self):

        path = urlparse(self.path).path

        if path == "/api/avatar":

            try:
                user, account = self.get_authenticated_account()

                if account["avatar"]:

                    filename = os.path.basename(account["avatar"])
                    filepath = os.path.join(AVATAR_DIR, filename)

                    if os.path.isfile(filepath):
                        os.remove(filepath)

                conn = connect_db()

                conn.execute("""
                    UPDATE accounts
                    SET avatar = '', updated_at = ?
                    WHERE uid = ?
                """, (
                    int(time.time()),
                    user["uid"]
                ))

                conn.commit()
                conn.close()

                self.send_json(200, {
                    "success": True,
                    "message": "Đã xóa avatar."
                })

            except Exception as error:
                self.send_json(401, {
                    "success": False,
                    "error": str(error)
                })

            return

        self.send_json(404, {"error": "Not found"})

    def do_OPTIONS(self):

        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type"
        )
        self.send_header(
            "Access-Control-Allow-Methods",
            "GET, POST, DELETE, OPTIONS"
        )
        self.end_headers()


# =====================================
# START
# =====================================

if __name__ == "__main__":

    initialize_database()

    print("================================")
    print(" PyStudio Account Server 1.0")
    print("================================")
    print("Database:", DB_PATH)
    print("Avatar folder:", AVATAR_DIR)
    print("Port:", PORT)
    print("Status: RUNNING")
    print("================================")

    server = ThreadingHTTPServer((HOST, PORT), API)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Server stopped.")
        server.server_close()
PY