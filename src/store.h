// ============================================================================
//  store.h : in-memory data (dynamic arrays) + text-file persistence
//  Course topics: Pointers, Dynamic memory, Arrays, Searching & Sorting,
//                 Recursion, File handling
// ============================================================================
#ifndef AERO_STORE_H
#define AERO_STORE_H

#include "models.h"

extern UserList    users;
extern CarList     cars;
extern BookingList bookings;
extern SessionList sessions;

// --- setup / files ---
void initStore(const string& dataDir);
string dataDirPath();
void syncDemoPhotos(const string& publicDir);
void loadAll();
void saveUsers();
void saveCars();
void saveBookings();
void saveSessions();
void seedIfEmpty();
void freeStore();

// --- add (grows the dynamic array when full) ---
User*    addUser(const User& u);
Car*     addCar(const Car& c);
Booking* addBooking(const Booking& b);
void     addSession(const Session& s);
void     removeSession(const string& token);

// --- ids ---
int nextUserId();
int nextCarId();
int nextBookingId();

// --- linear searches (return pointer, or nullptr if not found) ---
User*    findUserById(int id);
User*    findUserByEmail(const string& email);
User*    findUserByPhone(const string& phone);
User*    findUserByIdNumber(const string& idNumber);
Car*     findCarById(int id);
Booking* findBookingById(int id);
User*    userFromToken(const string& token);

// --- business rules ---
bool  rangesOverlap(long long aStart, long long aEnd, long long bStart, long long bEnd);
bool  carIsFree(int carId, long long start, long long end, int ignoreBookingId);
Quote computeQuote(const Car& car, long long start, long long end, bool withDriver);
int   similarityScore(const Car& base, const Car& other);
int   countTrips(int carId);
int   countOwnerCars(int ownerId);
void  expireOldRequests();

// --- recursion: quicksort of an index array by keys[] (ascending) ---
void quickSortByKey(int idx[], double keys[], int low, int high);

// --- names for enums ---
const char* bodyName(BodyType b);
const char* driveModeName(DriveMode d);
const char* statusName(BookingStatus s);
const char* paymentName(PaymentMethod p);
const char* idTypeName(IdType t);
bool parseBody(const string& s, BodyType& out);
bool parseDriveMode(const string& s, DriveMode& out);
bool parsePayment(const string& s, PaymentMethod& out);

#endif
