// ============================================================================
//  wasm_main.cpp : the same Aero C++ backend, compiled to WebAssembly so it
//  runs inside the browser (used when the site is hosted on Vercel).
//
//  Instead of a socket server (http.cpp), the website calls aero_handle()
//  directly. Data files live in /data (a virtual folder that the page saves
//  in the browser's storage), so file handling works exactly like on a PC.
// ============================================================================
#include "api.h"
#include "store.h"
#include "utils.h"
#include <cstdlib>
#include <cstring>

// ---- the same parameter helpers that http.cpp provides ---------------------
string getParam(const Request& req, const string& key) {
    for (int i = 0; i < req.paramCount; i++)
        if (req.params[i].key == key) return req.params[i].value;
    return "";
}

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

// ---- memory helpers for JavaScript -----------------------------------------
static char* g_reply = nullptr;

extern "C" {

__attribute__((export_name("aero_alloc")))
char* aero_alloc(int size) { return new char[size + 1]; }

__attribute__((export_name("aero_free")))
void aero_free(char* p) { delete[] p; }

// Loads data files (or creates the demo data) once at start-up
__attribute__((export_name("aero_init")))
void aero_init() {
    initStore("/data");
    syncDemoPhotos("/public");
}

// One website request -> "status\n{json}"
__attribute__((export_name("aero_handle")))
const char* aero_handle(const char* method, const char* path, const char* query,
                        const char* body, const char* token) {
    Request req;
    req.paramCount = 0;
    req.method = method;
    req.path = path;
    req.authToken = token;
    req.body = body;
    parseParams(query, req);
    if (req.method == "POST") parseParams(req.body, req);

    Response res;
    res.status = 200;
    res.contentType = "application/json; charset=utf-8";
    handleApi(req, res);

    string out = toStr(res.status) + "\n" + res.body;
    delete[] g_reply;
    g_reply = new char[out.size() + 1];
    memcpy(g_reply, out.c_str(), out.size() + 1);
    return g_reply;
}

}
