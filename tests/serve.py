"""خادم محلي للاختبار: يضيف عناوين المحاكي إلى سياسة المحتوى، فلا تحتاجها الصفحات المنشورة."""
import functools, http.server, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
LOCAL = "connect-src 'self' http://127.0.0.1:8080 http://127.0.0.1:9099"

class Handler(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        path = pathlib.Path(self.translate_path(self.path))
        if path.is_dir(): path = path / "index.html"
        if path.suffix != ".html" or not path.is_file(): return super().send_head()
        body = path.read_text("utf-8").replace("connect-src 'self'", LOCAL, 1).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        import io; return io.BytesIO(body)

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(ROOT))).serve_forever()
