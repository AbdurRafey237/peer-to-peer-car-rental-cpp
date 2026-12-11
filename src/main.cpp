// ============================================================================
//  Aero - Peer-to-Peer Car Rental System
//  NUST university project
//  Team: Abdur Rafey (481981, lead), Muhammad Toufik Junayed Abir (624156)
//        and Jamiul Alam Pial (624155)
//
//  main.cpp : reads settings, loads data from text files, starts the server.
//
//  Settings (environment variables, all optional):
//    PORT             port to listen on            (default 8080)
//    AERO_DATA_DIR    folder for the .txt data     (default ./data)
//    AERO_PUBLIC_DIR  folder with the website      (default ./public)
// ============================================================================
#include <cstdio>
#include <cstdlib>
#include <string>
#include "store.h"
#include "http.h"
#include "utils.h"

int main() {
    const char* portEnv = getenv("PORT");
    const char* dataEnv = getenv("AERO_DATA_DIR");
    const char* publicEnv = getenv("AERO_PUBLIC_DIR");

    long long port = 8080;
    if (portEnv) parseInt(portEnv, port);
    if (port <= 0 || port > 65535) port = 8080;

    std::string dataDir = dataEnv ? dataEnv : "data";
    std::string publicDir = publicEnv ? publicEnv : "public";

    initStore(dataDir);
    syncDemoPhotos(publicDir);
    printf("Loaded %d users, %d cars, %d bookings from %s/\n", users.count, cars.count, bookings.count, dataDir.c_str());

    int code = runServer((int)port, publicDir);
    freeStore();
    return code;
}
