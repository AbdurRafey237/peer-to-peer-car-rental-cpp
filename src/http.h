// ============================================================================
//  http.h : a small HTTP/1.1 web server written on top of POSIX sockets
// ============================================================================
#ifndef AERO_HTTP_H
#define AERO_HTTP_H

#include <string>
using std::string;

const int MAX_PARAMS = 64;

struct Param {
    string key;
    string value;
};

struct Request {
    string method;
    string path;
    string body;
    string authToken;
    Param  params[MAX_PARAMS];   // query-string + form-body fields
    int    paramCount;
};

struct Response {
    int    status;
    string contentType;
    string body;
    string extraHeaders;
};

string getParam(const Request& req, const string& key);
void   parseParams(const string& text, Request& req);
int    runServer(int port, const string& publicDir);

#endif
