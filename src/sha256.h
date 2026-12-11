// ============================================================================
//  sha256.h : password hashing (passwords are never stored as plain text)
// ============================================================================
#ifndef AERO_SHA256_H
#define AERO_SHA256_H
#include <string>
std::string sha256Hex(const std::string& input);
#endif
