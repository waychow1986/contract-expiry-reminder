#!/usr/bin/env bash
# 依赖 db（PostgreSQL）的探测脚本。只用 bash 与 python3 标准库（探测环境没有 psql）。
# 输入：AIDH_DEP_DB_HOST（主机名:端口）、AIDH_DEP_DB_DATABASE、AIDH_DEP_DB_USER、AIDH_DEP_DB_PASSWORD、AIDH_DEP_DB_SSLMODE
# 输出：写入 $AIDH_PROBE_RESULT 的 JSON（reachable、authenticated、results）。证据中不写密码。
set -uo pipefail
: "${AIDH_PROBE_RESULT:?AIDH_PROBE_RESULT is required}"
timeout 25 python3 -I - <<'PY'
import base64, hashlib, hmac, json, os, socket, ssl, struct, sys

out = os.environ["AIDH_PROBE_RESULT"]
def write(reachable, authenticated, evidence):
    # 本依赖没有声明约束，results 为空；说明写到标准错误供人看（不含密码）
    with open(out, "w") as f:
        json.dump({"reachable": reachable, "authenticated": authenticated, "results": []}, f)
    print(evidence, file=sys.stderr)

host_port = os.environ.get("AIDH_DEP_DB_HOST", "")
db = os.environ.get("AIDH_DEP_DB_DATABASE", "")
user = os.environ.get("AIDH_DEP_DB_USER", "")
pwd = os.environ.get("AIDH_DEP_DB_PASSWORD", "")
sslmode = (os.environ.get("AIDH_DEP_DB_SSLMODE", "") or "disable").lower()
host, _, port = host_port.rpartition(":")
try:
    sock = socket.create_connection((host, int(port)), timeout=10)
except Exception as e:
    write(False, False, "TCP 连接失败：%s" % type(e).__name__); raise SystemExit(0)

def recv_exact(s, n):
    b = b""
    while len(b) < n:
        c = s.recv(n - len(b))
        if not c: raise EOFError("connection closed")
        b += c
    return b

try:
    if sslmode != "disable":
        sock.sendall(struct.pack("!ii", 8, 80877103))
        if recv_exact(sock, 1) != b"S":
            write(True, False, "服务器不支持 TLS，而 SSLMODE=%s" % sslmode); raise SystemExit(0)
        ctx = ssl.create_default_context()
        if sslmode in ("require", "prefer", "allow"):
            ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
        sock = ctx.wrap_socket(sock, server_hostname=host)

    params = b"user\x00" + user.encode() + b"\x00database\x00" + db.encode() + b"\x00\x00"
    sock.sendall(struct.pack("!ii", 8 + len(params), 196608) + params)

    def read_msg():
        t = recv_exact(sock, 1); ln = struct.unpack("!i", recv_exact(sock, 4))[0]
        return t, recv_exact(sock, ln - 4)
    def send_msg(t, body):
        sock.sendall(t + struct.pack("!i", 4 + len(body)) + body)
    def err_code(body):
        for part in body.split(b"\x00"):
            if part[:1] == b"C": return part[1:].decode(errors="replace")
        return "?"

    nonce = base64.b64encode(os.urandom(18)).decode()
    client_first_bare = "n=,r=" + nonce
    server_sig = None; version = None
    while True:
        t, body = read_msg()
        if t == b"E":
            code = err_code(body)
            write(True, False, "服务器拒绝连接，SQLSTATE %s" % code); raise SystemExit(0)
        if t == b"R":
            kind = struct.unpack("!i", body[:4])[0]
            if kind == 0:
                continue                                   # AuthenticationOk
            if kind == 3:                                  # cleartext
                send_msg(b"p", pwd.encode() + b"\x00")
            elif kind == 5:                                # md5
                salt = body[4:8]
                inner = hashlib.md5(pwd.encode() + user.encode()).hexdigest().encode()
                send_msg(b"p", b"md5" + hashlib.md5(inner + salt).hexdigest().encode() + b"\x00")
            elif kind == 10:                               # SASL
                mechs = body[4:].split(b"\x00")
                if b"SCRAM-SHA-256" not in mechs:
                    write(True, False, "服务器不提供 SCRAM-SHA-256"); raise SystemExit(0)
                first = ("n,," + client_first_bare).encode()
                send_msg(b"p", b"SCRAM-SHA-256\x00" + struct.pack("!i", len(first)) + first)
            elif kind == 11:                               # SASLContinue
                server_first = body[4:].decode()
                attrs = dict(kv.split("=", 1) for kv in server_first.split(","))
                salted = hashlib.pbkdf2_hmac("sha256", pwd.encode(), base64.b64decode(attrs["s"]), int(attrs["i"]))
                client_key = hmac.new(salted, b"Client Key", hashlib.sha256).digest()
                stored_key = hashlib.sha256(client_key).digest()
                without_proof = "c=biws,r=" + attrs["r"]
                auth_msg = ",".join([client_first_bare, server_first, without_proof]).encode()
                client_sig = hmac.new(stored_key, auth_msg, hashlib.sha256).digest()
                proof = bytes(a ^ b for a, b in zip(client_key, client_sig))
                server_key = hmac.new(salted, b"Server Key", hashlib.sha256).digest()
                server_sig = base64.b64encode(hmac.new(server_key, auth_msg, hashlib.sha256).digest()).decode()
                send_msg(b"p", (without_proof + ",p=" + base64.b64encode(proof).decode()).encode())
            elif kind == 12:                               # SASLFinal
                if server_sig and ("v=" + server_sig) != body[4:].decode():
                    write(True, False, "服务器签名校验失败"); raise SystemExit(0)
            else:
                write(True, False, "不支持的认证方式 %d" % kind); raise SystemExit(0)
        elif t == b"S":
            k, _, v = body.partition(b"\x00")
            if k == b"server_version": version = v.rstrip(b"\x00").decode()
        elif t == b"Z":
            break
    send_msg(b"X", b"")
    write(True, True, "已登录数据库，server_version=%s" % (version or "unknown"))
except SystemExit:
    raise
except Exception as e:
    write(True, False, "握手失败：%s" % type(e).__name__)
PY
rc=$?
if [ $rc -ne 0 ] && [ ! -s "$AIDH_PROBE_RESULT" ]; then
  printf '{"reachable":false,"authenticated":false,"results":[]}\n' > "$AIDH_PROBE_RESULT"
fi
exit 0
