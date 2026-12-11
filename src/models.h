// ============================================================================
//  Aero - Peer-to-Peer Car Rental System
//  models.h : every record the program stores (Structs + Enums)
//  Course topics: Enums (Lecture 36), Structures (Lectures 41-42),
//                 Pointers & dynamic memory (Lectures 37-40)
// ============================================================================
#ifndef AERO_MODELS_H
#define AERO_MODELS_H

#include <string>
using std::string;

// ---------- Enums -----------------------------------------------------------
enum IdType        { ID_CNIC = 0, ID_PASSPORT = 1, ID_NATIONAL = 2 };
enum BodyType      { BODY_HATCHBACK = 0, BODY_SEDAN = 1, BODY_SUV = 2, BODY_PICKUP = 3 };
enum DriveMode     { DRIVE_SELF_ONLY = 0, DRIVE_BOTH = 1, DRIVE_DRIVER_ONLY = 2 };
enum BookingStatus { ST_PENDING = 0, ST_CONFIRMED = 1, ST_REJECTED = 2,
                     ST_CANCELLED = 3, ST_COMPLETED = 4, ST_EXPIRED = 5 };
enum PaymentMethod { PAY_CASH = 0, PAY_EASYPAISA = 1, PAY_BANK = 2 };

// ---------- Structs ---------------------------------------------------------
struct User {
    int       id;
    string    name;
    string    email;
    string    phone;        // stored as +923XXXXXXXXX
    string    city;
    IdType    idType;
    string    idNumber;     // normalised (CNIC as XXXXX-XXXXXXX-X)
    string    salt;
    string    passHash;     // sha256(salt + password)
    long long createdAt;    // unix seconds
};

struct Car {
    int       id;
    int       ownerId;
    string    brand;
    string    model;
    int       year;
    string    city;
    string    area;
    BodyType  body;
    string    color;        // #RRGGBB, used by the 3D renderer
    string    colorName;
    string    transmission; // Automatic / Manual
    string    fuel;         // Petrol / Diesel / Hybrid / Electric
    int       seats;
    int       dailyRate;    // PKR per day  (set by the owner)
    int       hourlyRate;   // PKR per hour (same-day rentals)
    DriveMode driveMode;
    int       driverRate;   // PKR per day for a driver
    string    description;
    string    photos;       // comma separated photo URLs (first = cover)
    bool      hidden;
    bool      deleted;
    long long createdAt;
};

struct Booking {
    int           id;
    int           carId;
    int           renterId;
    int           ownerId;
    long long     startMin;     // minutes since 1970-01-01 (Pakistan time)
    long long     endMin;
    bool          withDriver;
    bool          hourly;       // true = same-day hourly rental
    int           units;        // hours or days
    int           basePrice;
    int           driverPrice;
    int           listedTotal;  // price calculated from the owner's rates
    int           offerTotal;   // optional offer from the renter (0 = none)
    int           finalTotal;   // agreed amount
    PaymentMethod payment;
    BookingStatus status;
    string        note;
    long long     createdAt;
    long long     updatedAt;
};

struct Session {
    string    token;
    int       userId;
    long long expiresAt;        // unix seconds
};

// ---------- Dynamic arrays (grow with new/delete) ---------------------------
struct UserList    { User*    items; int count; int capacity; };
struct CarList     { Car*     items; int count; int capacity; };
struct BookingList { Booking* items; int count; int capacity; };
struct SessionList { Session* items; int count; int capacity; };

// ---------- Price quote -----------------------------------------------------
struct Quote {
    bool   ok;
    string error;
    bool   hourly;
    int    units;
    int    basePrice;
    int    driverPrice;
    int    total;
};

#endif
