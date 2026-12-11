// ============================================================================
//  utils.h : string processing, dates, validation, JSON helpers
//  Course topics: Strings & text processing (Lectures 33-35), Functions
// ============================================================================
#ifndef AERO_UTILS_H
#define AERO_UTILS_H

#include <string>
using std::string;

// --- strings ---
string trim(const string& s);
string toLower(const string& s);
string toUpper(const string& s);
string cleanText(const string& s, int maxLen);   // removes | and line breaks
bool   containsIgnoreCase(const string& hay, const string& needle);
int    splitString(const string& s, char delim, string out[], int maxParts);
string urlDecode(const string& s);
string jsonStr(const string& s);                 // "escaped string"
string toStr(long long n);
bool   parseInt(const string& s, long long& out);
bool   isDigits(const string& s);

// --- dates (all times are Pakistan Standard Time, UTC+5) ---
long long daysFromCivil(int y, int m, int d);
void      civilFromDays(long long z, int& y, int& m, int& d);
long long parseDateTime(const string& s);        // "YYYY-MM-DDTHH:MM" -> minutes, -1 if invalid
string    formatDateTime(long long minutes);     // minutes -> "YYYY-MM-DDTHH:MM"
long long nowSeconds();
long long nowMinutes();

// --- validation ---
bool validName(const string& s);
bool validEmail(const string& s);
bool normalizePhone(const string& in, string& out);
bool validPassword(const string& s);
bool normalizeIdNumber(int idType, const string& in, string& out);
bool validHexColor(const string& s);

// --- misc ---
bool   base64Decode(const string& in, string& out);
string randomHex(int bytes);
string maskId(const string& id);

#endif
