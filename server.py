import http.server
import socketserver
import webbrowser
import os
import sys
import signal

PORT = 8899
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
TOOL_DIR   = os.path.join(SCRIPT_DIR, 'tool')

if not os.path.isdir(TOOL_DIR):
    print("ERROR: 'tool' folder not found:", TOOL_DIR)
    input("Press Enter to exit...")
    sys.exit(1)

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=TOOL_DIR, **kwargs)
    def log_message(self, fmt, *args):
        pass  # quiet

print("=" * 40)
print("  Amazon Image AI Review Tool")
print("=" * 40)
print(f"Port : {PORT}")
print(f"Dir  : {TOOL_DIR}")

# Free port if occupied
import socket
with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
    if s.connect_ex(('localhost', PORT)) == 0:
        print(f"Port {PORT} already in use, trying to continue...")

try:
    with socketserver.TCPServer(("", PORT), Handler) as httpd:
        httpd.allow_reuse_address = True
        url = f"http://localhost:{PORT}"
        print(f"Server: {url}")
        print("Opening browser...")
        webbrowser.open(url)
        print("Press Ctrl+C to stop.\n")
        httpd.serve_forever()
except KeyboardInterrupt:
    print("\nStopped.")
except OSError as e:
    print(f"\nERROR: {e}")
    input("Press Enter to exit...")
