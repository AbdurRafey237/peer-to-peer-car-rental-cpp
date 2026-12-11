// ============================================================================
//  http.cpp : accepts browser connections, parses requests, sends responses.
//  API requests (/api/...) go to handleApi(); everything else is a static file
//  from the public/ folder (the website).
// ============================================================================
#include "http.h"
#include "api.h"
#include "utils.h"
#include "store.h"
#include <fstream>
#include <sstream>
#include <cstdio>
#include <cstring>
#include <csignal>
#include <unistd.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <netinet/in.h>
#include <arpa/inet.h>

#ifndef MSG_NOSIGNAL
#define MSG_NOSIGNAL 0           // macOS: we ignore SIGPIPE instead
#endif

static const int MAX_HEADER = 16 * 1024;
static const int MAX_BODY   = 6 * 1024 * 1024;   // photo uploads

static string g_publicDir = "public";

// ------------------------------------------------------------- parameters ---
string getParam(const Request& req, const string& key) {
    for (int i = 0; i < req.paramCount; i++)
        if (req.params[i].key == key) return req.params[i].value;
    return "";
}

// Parses "a=1&b=two" (query string or form body) into req.params[]
void parseParams(const string& text, Request& req) {
    string pairs[MAX_PARAMS];
    if (text.empty()) return;
    int n = splitString(text, '&', pairs, MAX_PARAMS);
    for (int i = 0; i < n && req.paramCount < MAX_PARAMS; i++) {
        if (pairs[i].empty()) continue;
        size_t eq = pairs[i].find('=');
        Param p;
        if (eq == string::npos) { p.key = urlDecode(pairs[i]); p.value = ""; }
        else { p.key = urlDecode(pairs[i].substr(0, eq)); p.value = urlDecode(pairs[i].substr(eq + 1)); }
        req.params[req.paramCount++] = p;
    }
}

// --------------------------------------------------------------- statuses ---
static const char* statusText(int code) {
    switch (code) {
        case 200: return "OK";
        case 201: return "Created";
        case 204: return "No Content";
        case 400: return "Bad Request";
        case 401: return "Unauthorized";
        case 403: return "Forbidden";
        case 404: return "Not Found";
        case 405: return "Method Not Allowed";
        case 409: return "Conflict";
        case 413: return "Payload Too Large";
        case 500: return "Internal Server Error";
    }
    return "OK";
}

static const char* mimeType(const string& path) {
    size_t dot = path.rfind('.');
    if (dot == string::npos) return "application/octet-stream";
    string ext = toLower(path.substr(dot + 1));
    if (ext == "html") return "text/html; charset=utf-8";
    if (ext == "css")  return "text/css; charset=utf-8";
    if (ext == "js" || ext == "mjs") return "text/javascript; charset=utf-8";
    if (ext == "json") return "application/json";
    if (ext == "svg")  return "image/svg+xml";
    if (ext == "png")  return "image/png";
    if (ext == "jpg" || ext == "jpeg") return "image/jpeg";
    if (ext == "webp") return "image/webp";
    if (ext == "ico")  return "image/x-icon";
    if (ext == "woff2") return "font/woff2";
    if (ext == "txt")  return "text/plain; charset=utf-8";
    if (ext == "glb")  return "model/gltf-binary";
    if (ext == "wasm") return "application/wasm";
    return "application/octet-stream";
}

// ------------------------------------------------------------ socket i/o ---
static bool sendAll(int fd, const string& data) {
    size_t sent = 0;
    while (sent < data.size()) {
        ssize_t n = send(fd, data.data() + sent, data.size() - sent, MSG_NOSIGNAL);
        if (n <= 0) return false;
        sent += (size_t)n;
    }
    return true;
}

static void sendResponse(int fd, const Response& res, bool headOnly) {
    std::ostringstream h;
    h << "HTTP/1.1 " << res.status << ' ' << statusText(res.status) << "\r\n"
      << "Content-Type: " << res.contentType << "\r\n"
      << "Content-Length: " << res.body.size() << "\r\n"
      << "Connection: close\r\n"
      << "X-Content-Type-Options: nosniff\r\n"
      << "Referrer-Policy: same-origin\r\n"
      << "X-Frame-Options: SAMEORIGIN\r\n"
      << "Server: Aero-CPP/1.0\r\n"
      << res.extraHeaders
      << "\r\n";
    string out = h.str();
    if (!headOnly) out += res.body;
    sendAll(fd, out);
}

static bool readFile(const string& path, string& out) {
    std::ifstream in(path.c_str(), std::ios::binary);
    if (!in.good()) return false;
    std::ostringstream ss;
    ss << in.rdbuf();
    out = ss.str();
    return true;
}

// Serve a file from public/. Unknown routes return index.html (single page app).
static void serveStatic(const string& urlPath, Response& res) {
    string path = urlPath;
    if (path.find("..") != string::npos || path.find('\\') != string::npos) {
        res.status = 403; res.contentType = "text/plain"; res.body = "Forbidden"; return;
    }
    if (path == "/" || path.empty()) path = "/index.html";

    string content;
    // photos uploaded by owners are kept in the data folder
    if (path.find("/uploads/") == 0) {
        if (readFile(dataDirPath() + path, content)) {
            res.status = 200; res.contentType = mimeType(path); res.body = content;
            res.extraHeaders = "Cache-Control: public, max-age=604800\r\n";
        } else { res.status = 404; res.contentType = "text/plain"; res.body = "Not found"; }
        return;
    }
    if (readFile(g_publicDir + path, content)) {
        res.status = 200;
        res.contentType = mimeType(path);
        res.body = content;
        if (path.find("/vendor/") == 0 || path.find("/assets/") == 0 || path.find("/models/") == 0)
            res.extraHeaders = "Cache-Control: public, max-age=604800\r\n";
        else
            res.extraHeaders = "Cache-Control: no-cache\r\n";
        return;
    }
    // looks like a file (has extension) but missing -> 404
    size_t slash = path.rfind('/');
    if (path.find('.', slash) != string::npos) {
        res.status = 404; res.contentType = "text/plain; charset=utf-8"; res.body = "Not found"; return;
    }
    if (readFile(g_publicDir + "/index.html", content)) {
        res.status = 200; res.contentType = "text/html; charset=utf-8"; res.body = content;
        res.extraHeaders = "Cache-Control: no-cache\r\n";
        return;
    }
    res.status = 404; res.contentType = "text/plain"; res.body = "Website files not found. Check the public/ folder.";
}

// --------------------------------------------------------- one connection ---
static void handleConnection(int fd) {
    // a slow or idle client may not block the server for more than 5 seconds
    struct timeval tv;
    tv.tv_sec = 5; tv.tv_usec = 0;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    string raw;
    char buf[8192];
    size_t headerEnd = string::npos;
    while (headerEnd == string::npos) {
        ssize_t n = recv(fd, buf, sizeof(buf), 0);
        if (n <= 0) return;
        raw.append(buf, n);
        headerEnd = raw.find("\r\n\r\n");
        if (headerEnd == string::npos && raw.size() > (size_t)MAX_HEADER) return;
    }

    Request req;
    req.paramCount = 0;
    Response res;
    res.status = 200;
    res.contentType = "application/json; charset=utf-8";

    // request line: METHOD /path?query HTTP/1.1
    string head = raw.substr(0, headerEnd);
    size_t lineEnd = head.find("\r\n");
    string requestLine = head.substr(0, lineEnd);
    string parts[3];
    if (splitString(requestLine, ' ', parts, 3) < 3) return;
    req.method = parts[0];
    string target = parts[1];
    size_t q = target.find('?');
    req.path = urlDecode(q == string::npos ? target : target.substr(0, q));
    if (q != string::npos) parseParams(target.substr(q + 1), req);

    // headers we care about
    long long contentLength = 0;
    size_t pos = lineEnd + 2;
    while (pos < head.size()) {
        size_t e = head.find("\r\n", pos);
        if (e == string::npos) e = head.size();
        string line = head.substr(pos, e - pos);
        size_t colon = line.find(':');
        if (colon != string::npos) {
            string name = toLower(trim(line.substr(0, colon)));
            string value = trim(line.substr(colon + 1));
            if (name == "content-length") parseInt(value, contentLength);
            else if (name == "authorization" && value.find("Bearer ") == 0) req.authToken = trim(value.substr(7));
        }
        pos = e + 2;
    }

    if (contentLength < 0 || contentLength > MAX_BODY) {
        res.status = 413; res.body = "{\"ok\":false,\"error\":\"Request too large\"}";
        sendResponse(fd, res, false);
        return;
    }
    req.body = raw.substr(headerEnd + 4);
    while ((long long)req.body.size() < contentLength) {
        ssize_t n = recv(fd, buf, sizeof(buf), 0);
        if (n <= 0) break;
        req.body.append(buf, n);
    }
    if ((long long)req.body.size() > contentLength) req.body = req.body.substr(0, contentLength);
    if (req.method == "POST") parseParams(req.body, req);

    if (req.path.find("/api/") == 0) {
        res.extraHeaders = "Cache-Control: no-store\r\n";
        handleApi(req, res);
    } else if (req.method == "GET" || req.method == "HEAD") {
        serveStatic(req.path, res);
    } else {
        res.status = 405; res.contentType = "text/plain"; res.body = "Method not allowed";
    }
    sendResponse(fd, res, req.method == "HEAD");

    // log line
    printf("%s %s -> %d\n", req.method.c_str(), req.path.c_str(), res.status);
    fflush(stdout);
}

// ------------------------------------------------------------ main loop ---
int runServer(int port, const string& publicDir) {
    g_publicDir = publicDir;
    signal(SIGPIPE, SIG_IGN);

    int server = socket(AF_INET, SOCK_STREAM, 0);
    if (server < 0) { perror("socket"); return 1; }
    int yes = 1;
    setsockopt(server, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons((unsigned short)port);
    if (bind(server, (struct sockaddr*)&addr, sizeof(addr)) < 0) { perror("bind"); return 1; }
    if (listen(server, 128) < 0) { perror("listen"); return 1; }

    printf("Aero server running on http://localhost:%d\n", port);
    fflush(stdout);

    while (true) {
        struct sockaddr_in client;
        socklen_t len = sizeof(client);
        int fd = accept(server, (struct sockaddr*)&client, &len);
        if (fd < 0) continue;
        handleConnection(fd);
        close(fd);
    }
    return 0;
}
