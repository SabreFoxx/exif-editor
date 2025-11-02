import http.server
import socketserver

PORT = 8000
# define the bind address to allow external connections
# '0.0.0.0' tells the server to listen on all available IP addresses (interfaces)
HOST = '0.0.0.0'

Handler = http.server.SimpleHTTPRequestHandler

with socketserver.TCPServer((HOST, PORT), Handler) as httpd:
    print(f"Server started at http://{HOST}:{PORT}")
    print("To access from another device on the same network, use your computer's local IP address (e.g., http://192.168.1.10:8000)")

    httpd.serve_forever()
