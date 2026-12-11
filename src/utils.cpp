// ============================================================================
//  utils.cpp : string processing, dates, validation, JSON helpers
// ============================================================================
#include "utils.h"
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <fstream>
#ifdef __wasi__
#include <unistd.h>
#endif

const int PKT_OFFSET_MIN = 5 * 60;   // Pakistan Standard Time = UTC + 5h

// ---------------------------------------------------------------- strings ---
string trim(const string& s) {
    int start = 0, end = (int)s.length() - 1;
    while (start <= end && (s[start] == ' ' || s[start] == '\t' || s[start] == '\r' || s[start] == '\n')) start++;
    while (end >= start && (s[end] == ' ' || s[end] == '\t' || s[end] == '\r' || s[end] == '\n')) end--;
    return s.substr(start, end - start + 1);
}

string toLower(const string& s) {
    string r = s;
    for (int i = 0; i < (int)r.length(); i++)
        if (r[i] >= 'A' && r[i] <= 'Z') r[i] = r[i] - 'A' + 'a';
    return r;
}

string toUpper(const string& s) {
    string r = s;
    for (int i = 0; i < (int)r.length(); i++)
        if (r[i] >= 'a' && r[i] <= 'z') r[i] = r[i] - 'a' + 'A';
    return r;
}

// Removes characters that would break our '|' separated text files
string cleanText(const string& s, int maxLen) {
    string r;
    for (int i = 0; i < (int)s.length(); i++) {
        char c = s[i];
        if (c == '|') c = '/';
        if (c == '\n' || c == '\r' || c == '\t') c = ' ';
        if ((unsigned char)c < 32) continue;
        r += c;
    }
    r = trim(r);
    if ((int)r.length() > maxLen) r = r.substr(0, maxLen);
    return r;
}

bool containsIgnoreCase(const string& hay, const string& needle) {
    if (needle.empty()) return true;
    return toLower(hay).find(toLower(needle)) != string::npos;
}

// Splits s by delim into out[], returns number of parts
int splitString(const string& s, char delim, string out[], int maxParts) {
    int count = 0;
    string cur;
    for (int i = 0; i < (int)s.length(); i++) {
        if (s[i] == delim && count < maxParts - 1) {
            out[count++] = cur;
            cur = "";
        } else {
            cur += s[i];
        }
    }
    out[count++] = cur;
    return count;
}

static int hexValue(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

string urlDecode(const string& s) {
    string r;
    for (int i = 0; i < (int)s.length(); i++) {
        if (s[i] == '+') r += ' ';
        else if (s[i] == '%' && i + 2 < (int)s.length() && hexValue(s[i + 1]) >= 0 && hexValue(s[i + 2]) >= 0) {
            r += (char)(hexValue(s[i + 1]) * 16 + hexValue(s[i + 2]));
            i += 2;
        } else r += s[i];
    }
    return r;
}

string jsonStr(const string& s) {
    string r = "\"";
    for (int i = 0; i < (int)s.length(); i++) {
        char c = s[i];
        switch (c) {
            case '"':  r += "\\\""; break;
            case '\\': r += "\\\\"; break;
            case '\n': r += "\\n";  break;
            case '\r': r += "\\r";  break;
            case '\t': r += "\\t";  break;
            case '<':  r += "\\u003c"; break;   // safe inside HTML
            default:
                if ((unsigned char)c < 32) { char buf[8]; snprintf(buf, sizeof(buf), "\\u%04x", c); r += buf; }
                else r += c;
        }
    }
    return r + "\"";
}

string toStr(long long n) {
    char buf[32];
    snprintf(buf, sizeof(buf), "%lld", n);
    return string(buf);
}

bool isDigits(const string& s) {
    if (s.empty()) return false;
    for (int i = 0; i < (int)s.length(); i++)
        if (s[i] < '0' || s[i] > '9') return false;
    return true;
}

bool parseInt(const string& s, long long& out) {
    string t = trim(s);
    bool neg = false;
    if (!t.empty() && t[0] == '-') { neg = true; t = t.substr(1); }
    if (!isDigits(t) || t.length() > 15) return false;
    out = 0;
    for (int i = 0; i < (int)t.length(); i++) out = out * 10 + (t[i] - '0');
    if (neg) out = -out;
    return true;
}

// ------------------------------------------------------------------ dates ---
// Howard Hinnant's civil-calendar algorithms
long long daysFromCivil(int y, int m, int d) {
    y -= m <= 2;
    long long era = (y >= 0 ? y : y - 399) / 400;
    long long yoe = y - era * 400;
    long long doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    long long doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return era * 146097 + doe - 719468;
}

void civilFromDays(long long z, int& y, int& m, int& d) {
    z += 719468;
    long long era = (z >= 0 ? z : z - 146096) / 146097;
    long long doe = z - era * 146097;
    long long yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    long long yy = yoe + era * 400;
    long long doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    long long mp = (5 * doy + 2) / 153;
    d = (int)(doy - (153 * mp + 2) / 5 + 1);
    m = (int)(mp < 10 ? mp + 3 : mp - 9);
    y = (int)(yy + (m <= 2));
}

static int daysInMonth(int y, int m) {
    int days[12] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (m == 2 && ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0)) return 29;
    return days[m - 1];
}

long long parseDateTime(const string& s) {
    // expected: YYYY-MM-DDTHH:MM  (16 chars)
    if (s.length() < 16) return -1;
    if (s[4] != '-' || s[7] != '-' || (s[10] != 'T' && s[10] != ' ') || s[13] != ':') return -1;
    long long y, mo, d, h, mi;
    if (!parseInt(s.substr(0, 4), y) || !parseInt(s.substr(5, 2), mo) || !parseInt(s.substr(8, 2), d) ||
        !parseInt(s.substr(11, 2), h) || !parseInt(s.substr(14, 2), mi)) return -1;
    if (y < 2020 || y > 2100 || mo < 1 || mo > 12 || h < 0 || h > 23 || mi < 0 || mi > 59) return -1;
    if (d < 1 || d > daysInMonth((int)y, (int)mo)) return -1;
    return daysFromCivil((int)y, (int)mo, (int)d) * 1440 + h * 60 + mi;
}

string formatDateTime(long long minutes) {
    long long days = minutes / 1440;
    int rem = (int)(minutes % 1440);
    int y, m, d;
    civilFromDays(days, y, m, d);
    char buf[32];
    snprintf(buf, sizeof(buf), "%04d-%02d-%02dT%02d:%02d", y, m, d, rem / 60, rem % 60);
    return string(buf);
}

long long nowSeconds() { return (long long)time(nullptr); }
long long nowMinutes() { return nowSeconds() / 60 + PKT_OFFSET_MIN; }

// ------------------------------------------------------------- validation ---
bool validName(const string& s) {
    if (s.length() < 2 || s.length() > 60) return false;
    int letters = 0;
    for (int i = 0; i < (int)s.length(); i++) {
        char c = s[i];
        bool letter = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
        if (letter) letters++;
        else if (c != ' ' && c != '.' && c != '-' && c != '\'') return false;
    }
    return letters >= 2;
}

bool validEmail(const string& s) {
    if (s.length() < 6 || s.length() > 80) return false;
    int at = -1;
    for (int i = 0; i < (int)s.length(); i++) {
        char c = s[i];
        if (c == '@') { if (at != -1) return false; at = i; }
        else if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-' || c == '+'))
            return false;
    }
    if (at < 1) return false;
    size_t dot = s.find('.', at);
    return dot != string::npos && dot > (size_t)at + 1 && dot < s.length() - 2 && s[s.length() - 1] != '.';
}

// Accepts 03XXXXXXXXX, 3XXXXXXXXX, 923XXXXXXXXX, +923XXXXXXXXX (spaces/dashes allowed)
bool normalizePhone(const string& in, string& out) {
    string digits;
    for (int i = 0; i < (int)in.length(); i++) {
        char c = in[i];
        if (c >= '0' && c <= '9') digits += c;
        else if (c == ' ' || c == '-' || (c == '+' && i == 0)) continue;
        else return false;
    }
    if (digits.length() == 11 && digits[0] == '0') digits = digits.substr(1);
    else if (digits.length() == 12 && digits.substr(0, 2) == "92") digits = digits.substr(2);
    if (digits.length() != 10 || digits[0] != '3') return false;
    out = "+92" + digits;
    return true;
}

bool validPassword(const string& s) {
    if (s.length() < 8 || s.length() > 64) return false;
    bool letter = false, digit = false;
    for (int i = 0; i < (int)s.length(); i++) {
        if ((s[i] >= 'a' && s[i] <= 'z') || (s[i] >= 'A' && s[i] <= 'Z')) letter = true;
        if (s[i] >= '0' && s[i] <= '9') digit = true;
    }
    return letter && digit;
}

bool normalizeIdNumber(int idType, const string& in, string& out) {
    string compact;
    for (int i = 0; i < (int)in.length(); i++) {
        char c = in[i];
        if (c == ' ' || c == '-') continue;
        if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'))) return false;
        compact += c;
    }
    compact = toUpper(compact);
    if (idType == 0) {               // CNIC : 13 digits -> XXXXX-XXXXXXX-X
        if (compact.length() != 13 || !isDigits(compact)) return false;
        out = compact.substr(0, 5) + "-" + compact.substr(5, 7) + "-" + compact.substr(12, 1);
        return true;
    }
    if (idType == 1) {               // Passport : 6-9 letters/digits, must contain a digit
        if (compact.length() < 6 || compact.length() > 9) return false;
        bool digit = false;
        for (int i = 0; i < (int)compact.length(); i++) if (compact[i] >= '0' && compact[i] <= '9') digit = true;
        if (!digit) return false;
        out = compact;
        return true;
    }
    if (idType == 2) {               // National ID card (any country): 5-20 letters/digits
        if (compact.length() < 5 || compact.length() > 20) return false;
        out = compact;
        return true;
    }
    return false;
}

bool validHexColor(const string& s) {
    if (s.length() != 7 || s[0] != '#') return false;
    for (int i = 1; i < 7; i++) if (hexValue(s[i]) < 0) return false;
    return true;
}

// ------------------------------------------------------------------- misc ---
// Base64 -> raw bytes (used for photo uploads)
bool base64Decode(const string& in, string& out) {
    int table[256];
    for (int i = 0; i < 256; i++) table[i] = -1;
    const char* chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    for (int i = 0; i < 64; i++) table[(unsigned char)chars[i]] = i;
    out.clear();
    out.reserve(in.size() * 3 / 4);
    unsigned int buffer = 0;   // only the low bits are needed, so it is kept small
    int bits = 0;
    for (int i = 0; i < (int)in.size(); i++) {
        unsigned char c = (unsigned char)in[i];
        if (c == '=') break;
        if (c == '\n' || c == '\r' || c == ' ') continue;
        if (table[c] < 0) return false;
        buffer = ((buffer << 6) | (unsigned int)table[c]) & 0xFFFFu;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out += (char)((buffer >> bits) & 0xFF);
        }
    }
    return !out.empty();
}
// Reads random bytes from the operating system (file handling on /dev/urandom)
string randomHex(int bytes) {
    const char* hex = "0123456789abcdef";
    string r;
#ifdef __wasi__
    // in the browser (WebAssembly) the random bytes come from the browser's crypto
    for (int i = 0; i < bytes; i++) {
        unsigned char b = 0;
        getentropy(&b, 1);
        r += hex[b >> 4];
        r += hex[b & 15];
    }
#else
    std::ifstream rnd("/dev/urandom", std::ios::binary);
    for (int i = 0; i < bytes; i++) {
        unsigned char b;
        if (rnd.good()) rnd.read((char*)&b, 1);
        else b = (unsigned char)(rand() % 256);
        r += hex[b >> 4];
        r += hex[b & 15];
    }
#endif
    return r;
}

string maskId(const string& id) {
    if (id.length() <= 4) return id;
    string r;
    for (int i = 0; i < (int)id.length() - 4; i++) r += (id[i] == '-' ? '-' : '*');
    return r + id.substr(id.length() - 4);
}
