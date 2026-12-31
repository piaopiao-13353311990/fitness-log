import http.server
import os
import socket
import threading
import time
import webbrowser

os.chdir(os.path.dirname(os.path.abspath(__file__)))

def find_port(start=8080, end=8095):
    for p in range(start, end + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    return 0

port = find_port()
server = http.server.ThreadingHTTPServer(("127.0.0.1", port), http.server.SimpleHTTPRequestHandler)
actual_port = server.server_address[1]
url = f"http://127.0.0.1:{actual_port}/index.html"

def open_browser():
    time.sleep(0.6)
    webbrowser.open(url)

threading.Thread(target=open_browser, daemon=True).start()
print("=" * 48)
print("  轻练 · 本地预览服务已启动")
print(f"  网址: {url}")
print("  浏览器将自动打开；如未弹出，请复制上面网址打开。")
print("  （关闭此黑色窗口即可停止服务）")
print("=" * 48)
try:
    server.serve_forever()
except KeyboardInterrupt:
    server.shutdown()
