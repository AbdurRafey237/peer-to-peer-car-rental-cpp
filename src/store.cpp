// ============================================================================
//  store.cpp : dynamic arrays, file persistence, searching, sorting, pricing
// ============================================================================
#include "store.h"
#include "utils.h"
#include "sha256.h"
#include <fstream>
#include <cstdio>
#include <sys/stat.h>

UserList    users    = {nullptr, 0, 0};
CarList     cars     = {nullptr, 0, 0};
BookingList bookings = {nullptr, 0, 0};
SessionList sessions = {nullptr, 0, 0};

static string g_dataDir = "data";

static string pathOf(const string& file) { return g_dataDir + "/" + file; }
string dataDirPath() { return g_dataDir; }

// ======================================================= dynamic arrays ====
// Each add function doubles the capacity when the array is full:
// allocate a bigger block with new[], copy, delete[] the old block.

User* addUser(const User& u) {
    if (users.count == users.capacity) {
        int newCap = users.capacity == 0 ? 16 : users.capacity * 2;
        User* bigger = new User[newCap];
        for (int i = 0; i < users.count; i++) bigger[i] = users.items[i];
        delete[] users.items;
        users.items = bigger;
        users.capacity = newCap;
    }
    users.items[users.count] = u;
    users.count++;
    return &users.items[users.count - 1];
}

Car* addCar(const Car& c) {
    if (cars.count == cars.capacity) {
        int newCap = cars.capacity == 0 ? 16 : cars.capacity * 2;
        Car* bigger = new Car[newCap];
        for (int i = 0; i < cars.count; i++) bigger[i] = cars.items[i];
        delete[] cars.items;
        cars.items = bigger;
        cars.capacity = newCap;
    }
    cars.items[cars.count] = c;
    cars.count++;
    return &cars.items[cars.count - 1];
}

Booking* addBooking(const Booking& b) {
    if (bookings.count == bookings.capacity) {
        int newCap = bookings.capacity == 0 ? 16 : bookings.capacity * 2;
        Booking* bigger = new Booking[newCap];
        for (int i = 0; i < bookings.count; i++) bigger[i] = bookings.items[i];
        delete[] bookings.items;
        bookings.items = bigger;
        bookings.capacity = newCap;
    }
    bookings.items[bookings.count] = b;
    bookings.count++;
    return &bookings.items[bookings.count - 1];
}

void addSession(const Session& s) {
    if (sessions.count == sessions.capacity) {
        int newCap = sessions.capacity == 0 ? 16 : sessions.capacity * 2;
        Session* bigger = new Session[newCap];
        for (int i = 0; i < sessions.count; i++) bigger[i] = sessions.items[i];
        delete[] sessions.items;
        sessions.items = bigger;
        sessions.capacity = newCap;
    }
    sessions.items[sessions.count] = s;
    sessions.count++;
    saveSessions();
}

void removeSession(const string& token) {
    for (int i = 0; i < sessions.count; i++) {
        if (sessions.items[i].token == token) {
            for (int j = i; j < sessions.count - 1; j++) sessions.items[j] = sessions.items[j + 1];
            sessions.count--;
            break;
        }
    }
    saveSessions();
}

void freeStore() {
    delete[] users.items;    users.items = nullptr;    users.count = users.capacity = 0;
    delete[] cars.items;     cars.items = nullptr;     cars.count = cars.capacity = 0;
    delete[] bookings.items; bookings.items = nullptr; bookings.count = bookings.capacity = 0;
    delete[] sessions.items; sessions.items = nullptr; sessions.count = sessions.capacity = 0;
}

// =================================================================== ids ====
int nextUserId()    { int m = 0; for (int i = 0; i < users.count; i++)    if (users.items[i].id > m)    m = users.items[i].id;    return m + 1; }
int nextCarId()     { int m = 0; for (int i = 0; i < cars.count; i++)     if (cars.items[i].id > m)     m = cars.items[i].id;     return m + 1; }
int nextBookingId() { int m = 0; for (int i = 0; i < bookings.count; i++) if (bookings.items[i].id > m) m = bookings.items[i].id; return m + 1; }

// ============================================================== searches ====
User* findUserById(int id) {
    for (int i = 0; i < users.count; i++) if (users.items[i].id == id) return &users.items[i];
    return nullptr;
}
User* findUserByEmail(const string& email) {
    string e = toLower(email);
    for (int i = 0; i < users.count; i++) if (users.items[i].email == e) return &users.items[i];
    return nullptr;
}
User* findUserByPhone(const string& phone) {
    for (int i = 0; i < users.count; i++) if (users.items[i].phone == phone) return &users.items[i];
    return nullptr;
}
User* findUserByIdNumber(const string& idNumber) {
    for (int i = 0; i < users.count; i++) if (users.items[i].idNumber == idNumber) return &users.items[i];
    return nullptr;
}
Car* findCarById(int id) {
    for (int i = 0; i < cars.count; i++) if (cars.items[i].id == id && !cars.items[i].deleted) return &cars.items[i];
    return nullptr;
}
Booking* findBookingById(int id) {
    for (int i = 0; i < bookings.count; i++) if (bookings.items[i].id == id) return &bookings.items[i];
    return nullptr;
}
User* userFromToken(const string& token) {
    if (token.length() < 32) return nullptr;
    long long now = nowSeconds();
    for (int i = 0; i < sessions.count; i++) {
        if (sessions.items[i].token == token && sessions.items[i].expiresAt > now)
            return findUserById(sessions.items[i].userId);
    }
    return nullptr;
}

// ======================================================== business rules ===
bool rangesOverlap(long long aStart, long long aEnd, long long bStart, long long bEnd) {
    return aStart < bEnd && bStart < aEnd;
}

// A car is free if no CONFIRMED booking overlaps the requested time
bool carIsFree(int carId, long long start, long long end, int ignoreBookingId) {
    for (int i = 0; i < bookings.count; i++) {
        Booking* b = &bookings.items[i];
        if (b->carId != carId || b->id == ignoreBookingId) continue;
        if (b->status != ST_CONFIRMED) continue;
        if (rangesOverlap(start, end, b->startMin, b->endMin)) return false;
    }
    return true;
}

Quote computeQuote(const Car& car, long long start, long long end, bool withDriver) {
    Quote q = {false, "", false, 0, 0, 0, 0};
    if (start < 0 || end < 0) { q.error = "Please choose valid pickup and return times."; return q; }
    long long duration = end - start;
    if (duration <= 0)        { q.error = "Return time must be after the pickup time."; return q; }
    if (duration < 60)        { q.error = "The minimum rental is 1 hour."; return q; }
    if (duration > 30 * 1440) { q.error = "Bookings can be at most 30 days long."; return q; }
    if (withDriver && car.driveMode == DRIVE_SELF_ONLY)    { q.error = "This car is offered for self-drive only."; return q; }
    if (!withDriver && car.driveMode == DRIVE_DRIVER_ONLY) { q.error = "This car is only offered with a driver."; return q; }

    bool sameDay = (start / 1440) == ((end - 1) / 1440);
    if (sameDay && car.hourlyRate > 0) {
        int hours = (int)((duration + 59) / 60);
        int base = hours * car.hourlyRate;
        if (base > car.dailyRate) base = car.dailyRate;          // never more than a full day
        int driver = 0;
        if (withDriver) {
            int driverPerHour = (car.driverRate + 7) / 8;
            driver = hours * driverPerHour;
            if (driver > car.driverRate) driver = car.driverRate;
        }
        q.hourly = true; q.units = hours; q.basePrice = base; q.driverPrice = driver;
    } else {
        int days = (int)((duration + 1439) / 1440);
        q.hourly = false; q.units = days;
        q.basePrice = days * car.dailyRate;
        q.driverPrice = withDriver ? days * car.driverRate : 0;
    }
    q.total = q.basePrice + q.driverPrice;
    q.ok = true;
    return q;
}

// Higher score = more similar. Used for "cars like this" suggestions.
int similarityScore(const Car& base, const Car& other) {
    int score = 0;
    if (other.body == base.body) score += 40;
    int diff = other.dailyRate - base.dailyRate;
    if (diff < 0) diff = -diff;
    double ratio = base.dailyRate > 0 ? (double)diff / base.dailyRate : 1.0;
    if (ratio <= 0.5) score += (int)(35 * (1.0 - ratio * 2));
    if (toLower(other.brand) == toLower(base.brand)) score += 12;
    if (toLower(other.city) == toLower(base.city)) score += 10;
    int seatDiff = other.seats - base.seats;
    if (seatDiff >= -1 && seatDiff <= 1) score += 5;
    if (other.transmission == base.transmission) score += 3;
    return score;
}

int countTrips(int carId) {
    int n = 0;
    for (int i = 0; i < bookings.count; i++)
        if (bookings.items[i].carId == carId &&
            (bookings.items[i].status == ST_COMPLETED || bookings.items[i].status == ST_CONFIRMED)) n++;
    return n;
}

int countOwnerCars(int ownerId) {
    int n = 0;
    for (int i = 0; i < cars.count; i++) if (cars.items[i].ownerId == ownerId && !cars.items[i].deleted) n++;
    return n;
}

// Pending requests whose pickup time has already passed become EXPIRED
void expireOldRequests() {
    long long now = nowMinutes();
    bool changed = false;
    for (int i = 0; i < bookings.count; i++) {
        if (bookings.items[i].status == ST_PENDING && bookings.items[i].startMin < now) {
            bookings.items[i].status = ST_EXPIRED;
            bookings.items[i].updatedAt = nowSeconds();
            changed = true;
        }
    }
    if (changed) saveBookings();
}

// ============================================================ recursion ====
// Quicksort (recursive). Sorts idx[] so that keys[idx[i]] is ascending.
void quickSortByKey(int idx[], double keys[], int low, int high) {
    if (low >= high) return;                       // base case
    double pivot = keys[idx[(low + high) / 2]];
    int i = low, j = high;
    while (i <= j) {
        while (keys[idx[i]] < pivot) i++;
        while (keys[idx[j]] > pivot) j--;
        if (i <= j) {
            int tmp = idx[i]; idx[i] = idx[j]; idx[j] = tmp;
            i++; j--;
        }
    }
    quickSortByKey(idx, keys, low, j);             // recursive calls
    quickSortByKey(idx, keys, i, high);
}

// ============================================================ enum names ===
const char* bodyName(BodyType b) {
    switch (b) {
        case BODY_HATCHBACK: return "hatchback";
        case BODY_SEDAN:     return "sedan";
        case BODY_SUV:       return "suv";
        case BODY_PICKUP:    return "pickup";
    }
    return "sedan";
}
const char* driveModeName(DriveMode d) {
    switch (d) {
        case DRIVE_SELF_ONLY:   return "self";
        case DRIVE_BOTH:        return "both";
        case DRIVE_DRIVER_ONLY: return "driver";
    }
    return "both";
}
const char* statusName(BookingStatus s) {
    switch (s) {
        case ST_PENDING:   return "pending";
        case ST_CONFIRMED: return "confirmed";
        case ST_REJECTED:  return "rejected";
        case ST_CANCELLED: return "cancelled";
        case ST_COMPLETED: return "completed";
        case ST_EXPIRED:   return "expired";
    }
    return "pending";
}
const char* paymentName(PaymentMethod p) {
    switch (p) {
        case PAY_CASH:      return "cash";
        case PAY_EASYPAISA: return "easypaisa";
        case PAY_BANK:      return "bank";
    }
    return "cash";
}
const char* idTypeName(IdType t) {
    switch (t) {
        case ID_CNIC:     return "CNIC";
        case ID_PASSPORT: return "Passport";
        case ID_NATIONAL: return "National ID";
    }
    return "CNIC";
}
bool parseBody(const string& s, BodyType& out) {
    string v = toLower(s);
    if (v == "hatchback") { out = BODY_HATCHBACK; return true; }
    if (v == "sedan")     { out = BODY_SEDAN;     return true; }
    if (v == "suv")       { out = BODY_SUV;       return true; }
    if (v == "pickup")    { out = BODY_PICKUP;    return true; }
    return false;
}
bool parseDriveMode(const string& s, DriveMode& out) {
    string v = toLower(s);
    if (v == "self")   { out = DRIVE_SELF_ONLY;   return true; }
    if (v == "both")   { out = DRIVE_BOTH;        return true; }
    if (v == "driver") { out = DRIVE_DRIVER_ONLY; return true; }
    return false;
}
bool parsePayment(const string& s, PaymentMethod& out) {
    string v = toLower(s);
    if (v == "" || v == "cash") { out = PAY_CASH;      return true; }
    if (v == "easypaisa")       { out = PAY_EASYPAISA; return true; }
    if (v == "bank")            { out = PAY_BANK;      return true; }
    return false;
}

// ======================================================== file handling ====
static int toInt(const string& s) { long long v = 0; parseInt(s, v); return (int)v; }
static long long toLL(const string& s) { long long v = 0; parseInt(s, v); return v; }

// Write to a temporary file first, then rename: a crash never leaves half a file
static void commitFile(const string& tmp, const string& finalPath) {
    std::rename(tmp.c_str(), finalPath.c_str());
}

void saveUsers() {
    string tmp = pathOf("users.txt.tmp");
    std::ofstream out(tmp.c_str());
    out << "# id|name|email|phone|city|idType|idNumber|salt|passHash|createdAt\n";
    for (int i = 0; i < users.count; i++) {
        User& u = users.items[i];
        out << u.id << '|' << u.name << '|' << u.email << '|' << u.phone << '|' << u.city << '|'
            << (int)u.idType << '|' << u.idNumber << '|' << u.salt << '|' << u.passHash << '|' << u.createdAt << '\n';
    }
    out.close();
    commitFile(tmp, pathOf("users.txt"));
}

void saveCars() {
    string tmp = pathOf("cars.txt.tmp");
    std::ofstream out(tmp.c_str());
    out << "# id|ownerId|brand|model|year|city|area|body|color|colorName|transmission|fuel|seats|"
           "dailyRate|hourlyRate|driveMode|driverRate|description|hidden|deleted|createdAt|photos\n";
    for (int i = 0; i < cars.count; i++) {
        Car& c = cars.items[i];
        out << c.id << '|' << c.ownerId << '|' << c.brand << '|' << c.model << '|' << c.year << '|'
            << c.city << '|' << c.area << '|' << (int)c.body << '|' << c.color << '|' << c.colorName << '|'
            << c.transmission << '|' << c.fuel << '|' << c.seats << '|' << c.dailyRate << '|'
            << c.hourlyRate << '|' << (int)c.driveMode << '|' << c.driverRate << '|' << c.description << '|'
            << (c.hidden ? 1 : 0) << '|' << (c.deleted ? 1 : 0) << '|' << c.createdAt << '|' << c.photos << '\n';
    }
    out.close();
    commitFile(tmp, pathOf("cars.txt"));
}

void saveBookings() {
    string tmp = pathOf("bookings.txt.tmp");
    std::ofstream out(tmp.c_str());
    out << "# id|carId|renterId|ownerId|startMin|endMin|withDriver|hourly|units|basePrice|driverPrice|"
           "listedTotal|offerTotal|finalTotal|payment|status|note|createdAt|updatedAt\n";
    for (int i = 0; i < bookings.count; i++) {
        Booking& b = bookings.items[i];
        out << b.id << '|' << b.carId << '|' << b.renterId << '|' << b.ownerId << '|' << b.startMin << '|'
            << b.endMin << '|' << (b.withDriver ? 1 : 0) << '|' << (b.hourly ? 1 : 0) << '|' << b.units << '|'
            << b.basePrice << '|' << b.driverPrice << '|' << b.listedTotal << '|' << b.offerTotal << '|'
            << b.finalTotal << '|' << (int)b.payment << '|' << (int)b.status << '|' << b.note << '|'
            << b.createdAt << '|' << b.updatedAt << '\n';
    }
    out.close();
    commitFile(tmp, pathOf("bookings.txt"));
}

void saveSessions() {
    string tmp = pathOf("sessions.txt.tmp");
    std::ofstream out(tmp.c_str());
    long long now = nowSeconds();
    for (int i = 0; i < sessions.count; i++) {
        if (sessions.items[i].expiresAt <= now) continue;          // drop expired logins
        out << sessions.items[i].token << '|' << sessions.items[i].userId << '|' << sessions.items[i].expiresAt << '\n';
    }
    out.close();
    commitFile(tmp, pathOf("sessions.txt"));
}

void loadAll() {
    string line;
    string f[32];

    std::ifstream uin(pathOf("users.txt").c_str());
    while (std::getline(uin, line)) {
        if (line.empty() || line[0] == '#') continue;
        if (splitString(line, '|', f, 32) < 10) continue;
        User u;
        u.id = toInt(f[0]); u.name = f[1]; u.email = f[2]; u.phone = f[3]; u.city = f[4];
        u.idType = (IdType)toInt(f[5]); u.idNumber = f[6]; u.salt = f[7]; u.passHash = f[8]; u.createdAt = toLL(f[9]);
        addUser(u);
    }

    std::ifstream cin_(pathOf("cars.txt").c_str());
    while (std::getline(cin_, line)) {
        if (line.empty() || line[0] == '#') continue;
        int nf = splitString(line, '|', f, 32);
        if (nf < 21) continue;
        Car c;
        c.id = toInt(f[0]); c.ownerId = toInt(f[1]); c.brand = f[2]; c.model = f[3]; c.year = toInt(f[4]);
        c.city = f[5]; c.area = f[6]; c.body = (BodyType)toInt(f[7]); c.color = f[8]; c.colorName = f[9];
        c.transmission = f[10]; c.fuel = f[11]; c.seats = toInt(f[12]); c.dailyRate = toInt(f[13]);
        c.hourlyRate = toInt(f[14]); c.driveMode = (DriveMode)toInt(f[15]); c.driverRate = toInt(f[16]);
        c.description = f[17]; c.hidden = f[18] == "1"; c.deleted = f[19] == "1"; c.createdAt = toLL(f[20]);
        c.photos = nf > 21 ? f[21] : "";   // older files have no photos column
        addCar(c);
    }

    std::ifstream bin(pathOf("bookings.txt").c_str());
    while (std::getline(bin, line)) {
        if (line.empty() || line[0] == '#') continue;
        if (splitString(line, '|', f, 32) < 19) continue;
        Booking b;
        b.id = toInt(f[0]); b.carId = toInt(f[1]); b.renterId = toInt(f[2]); b.ownerId = toInt(f[3]);
        b.startMin = toLL(f[4]); b.endMin = toLL(f[5]); b.withDriver = f[6] == "1"; b.hourly = f[7] == "1";
        b.units = toInt(f[8]); b.basePrice = toInt(f[9]); b.driverPrice = toInt(f[10]);
        b.listedTotal = toInt(f[11]); b.offerTotal = toInt(f[12]); b.finalTotal = toInt(f[13]);
        b.payment = (PaymentMethod)toInt(f[14]); b.status = (BookingStatus)toInt(f[15]); b.note = f[16];
        b.createdAt = toLL(f[17]); b.updatedAt = toLL(f[18]);
        addBooking(b);
    }

    std::ifstream sin(pathOf("sessions.txt").c_str());
    long long now = nowSeconds();
    while (std::getline(sin, line)) {
        if (splitString(line, '|', f, 32) < 3) continue;
        Session s;
        s.token = f[0]; s.userId = toInt(f[1]); s.expiresAt = toLL(f[2]);
        if (s.expiresAt > now) {
            // add without re-saving each time
            if (sessions.count == sessions.capacity) {
                int newCap = sessions.capacity == 0 ? 16 : sessions.capacity * 2;
                Session* bigger = new Session[newCap];
                for (int i = 0; i < sessions.count; i++) bigger[i] = sessions.items[i];
                delete[] sessions.items;
                sessions.items = bigger;
                sessions.capacity = newCap;
            }
            sessions.items[sessions.count++] = s;
        }
    }
}

void initStore(const string& dataDir) {
    g_dataDir = dataDir;
    mkdir(g_dataDir.c_str(), 0755);
    mkdir((g_dataDir + "/uploads").c_str(), 0755);
    loadAll();
    seedIfEmpty();
}

// Demo cars use public/assets/cars/<id>.jpg, <id>-2.jpg ... <id>-6.jpg when those files exist.
// Runs at every start, so dropping new photos in that folder is enough.
// Cars whose owner uploaded their own photos are not touched.
void syncDemoPhotos(const string& publicDir) {
    bool changed = false;
    for (int i = 0; i < cars.count; i++) {
        Car& c = cars.items[i];
        if (c.id > 40) continue;
        if (!c.photos.empty() && c.photos.find("/uploads/") != string::npos) continue;
        string list;
        for (int n = 1; n <= 6; n++) {
            string url = "/assets/cars/" + toStr(c.id) + (n == 1 ? "" : "-" + toStr(n)) + ".jpg";
            std::ifstream f((publicDir + url).c_str());
            if (f.good()) list += (list.empty() ? "" : ",") + url;
        }
        if (list != c.photos) { c.photos = list; changed = true; }
    }
    if (changed) saveCars();
}

// =============================================================== seeding ===
static User makeUser(int id, const string& name, const string& email, const string& phone,
                     const string& city, IdType t, const string& idNo, const string& password) {
    User u;
    u.id = id; u.name = name; u.email = email; u.phone = phone; u.city = city;
    u.idType = t; u.idNumber = idNo; u.salt = randomHex(8);
    u.passHash = sha256Hex(u.salt + password);
    u.createdAt = nowSeconds() - 86400LL * (120 + id * 30);
    return u;
}

static Car makeCar(int id, int owner, const string& brand, const string& model, int year,
                   const string& city, const string& area, BodyType body, const string& color,
                   const string& colorName, const string& trans, const string& fuel, int seats,
                   int daily, int hourly, DriveMode mode, int driverRate, const string& desc) {
    Car c;
    c.id = id; c.ownerId = owner; c.brand = brand; c.model = model; c.year = year; c.city = city;
    c.area = area; c.body = body; c.color = color; c.colorName = colorName; c.transmission = trans;
    c.fuel = fuel; c.seats = seats; c.dailyRate = daily; c.hourlyRate = hourly; c.driveMode = mode;
    c.driverRate = driverRate; c.description = desc; c.hidden = false; c.deleted = false;
    c.photos = "";
    c.createdAt = nowSeconds() - 86400LL * (60 - id * 3);
    return c;
}

void seedIfEmpty() {
    if (users.count == 0) {
        // Demo accounts (password for all: aero1234). ID numbers are fictional.
        addUser(makeUser(1, "Ahmed Raza",  "ahmed@aero.pk",  "+923001234567", "Lahore",     ID_CNIC,     "35202-1234567-1", "aero1234"));
        addUser(makeUser(2, "Sana Malik",  "sana@aero.pk",   "+923211234567", "Islamabad",  ID_CNIC,     "61101-7654321-2", "aero1234"));
        addUser(makeUser(3, "Bilal Khan",  "bilal@aero.pk",  "+923331234567", "Karachi",    ID_PASSPORT, "AB1234567",       "aero1234"));
        addUser(makeUser(4, "Hamza Ali",   "renter@aero.pk", "+923451234567", "Rawalpindi", ID_CNIC,     "37405-1122334-5", "aero1234"));
        saveUsers();
    }
    if (cars.count == 0) {
        addCar(makeCar(1, 1, "Suzuki", "Alto VXL AGS", 2023, "Lahore", "DHA Phase 5", BODY_HATCHBACK, "#c3c7cc", "Silky Silver",
                       "Automatic", "Petrol", 4, 4500, 700, DRIVE_BOTH, 2000,
                       "Easy city hatchback with AGS automatic gearbox. Very fuel efficient, perfect for daily errands in Lahore."));
        addCar(makeCar(2, 2, "Suzuki", "Cultus VXL", 2022, "Islamabad", "F-10 Markaz", BODY_HATCHBACK, "#f2f2ef", "Pearl White",
                       "Manual", "Petrol", 5, 5500, 800, DRIVE_BOTH, 2000,
                       "Reliable 5-seater hatchback, air-conditioned and recently serviced. Great for trips to Murree."));
        addCar(makeCar(3, 3, "Suzuki", "Swift GLX CVT", 2024, "Karachi", "Clifton Block 5", BODY_HATCHBACK, "#4a5d78", "Speedy Blue",
                       "Automatic", "Petrol", 5, 7000, 1000, DRIVE_SELF_ONLY, 0,
                       "Sporty new-shape Swift with CVT, touchscreen with Android Auto and push start."));
        addCar(makeCar(4, 1, "Toyota", "Yaris ATIV X CVT", 2023, "Lahore", "Gulberg III", BODY_SEDAN, "#e6e8ea", "Platinum White Pearl",
                       "Automatic", "Petrol", 5, 8500, 1200, DRIVE_BOTH, 2500,
                       "Comfortable 1.5L sedan with a smooth CVT. Ideal for family trips and airport runs."));
        addCar(makeCar(5, 2, "Honda", "City 1.5 Aspire", 2019, "Rawalpindi", "Bahria Town Phase 7", BODY_SEDAN, "#f2f2ef", "Taffeta White",
                       "Automatic", "Petrol", 5, 9000, 1300, DRIVE_BOTH, 2500,
                       "Spacious Honda City Aspire with sunroof-style comfort, cruise control and big boot space."));
        addCar(makeCar(6, 3, "Toyota", "Corolla Altis Grande", 2022, "Karachi", "DHA Phase 6", BODY_SEDAN, "#f4f4f2", "Super White",
                       "Automatic", "Petrol", 5, 10000, 1500, DRIVE_BOTH, 2500,
                       "Pakistan's favourite sedan in top Grande trim. Leather seats, smooth ride, perfect for weddings."));
        addCar(makeCar(7, 2, "Honda", "Civic 1.5 RS Turbo", 2020, "Islamabad", "E-7", BODY_SEDAN, "#f4f4f2", "Platinum White Pearl",
                       "Automatic", "Petrol", 5, 15000, 2200, DRIVE_BOTH, 3000,
                       "Civic RS with the 1.5 turbo engine, sporty black wheels and a premium cabin. Smooth and quick on the motorway."));
        addCar(makeCar(8, 1, "Kia", "Sportage AWD", 2021, "Lahore", "DHA Phase 6", BODY_SUV, "#f2f2ef", "Clear White",
                       "Automatic", "Petrol", 5, 16000, 2400, DRIVE_BOTH, 3000,
                       "All-wheel-drive SUV with panoramic roof. Great for northern-area road trips."));
        addCar(makeCar(9, 3, "Haval", "H6 HEV", 2024, "Karachi", "Bahria Town", BODY_SUV, "#0f1115", "Jet Black",
                       "Automatic", "Hybrid", 5, 18000, 2600, DRIVE_BOTH, 3000,
                       "Hybrid SUV with excellent mileage, 360 camera and a big screen. Quiet and premium."));
        addCar(makeCar(10, 2, "Toyota", "Fortuner GR-S 4x4", 2023, "Islamabad", "DHA Phase 2", BODY_SUV, "#f2f2ef", "Super White",
                       "Automatic", "Diesel", 7, 28000, 0, DRIVE_BOTH, 3500,
                       "Powerful 7-seater 4x4. Comfortable for families and confident on mountain roads."));
        addCar(makeCar(11, 1, "Toyota", "Land Cruiser Prado TX", 2019, "Lahore", "Model Town", BODY_SUV, "#f3f1ea", "Pearl White",
                       "Automatic", "Petrol", 7, 40000, 0, DRIVE_DRIVER_ONLY, 4000,
                       "Luxury full-size SUV, offered with a professional driver only. Ideal for VIP events and weddings."));
        addCar(makeCar(12, 3, "Toyota", "Hilux Revo Rocco", 2021, "Karachi", "Gulshan-e-Iqbal", BODY_PICKUP, "#6e604c", "Bronze Mica",
                       "Automatic", "Diesel", 5, 22000, 0, DRIVE_BOTH, 3500,
                       "Rugged double-cab pickup with 4x4. Carries people and cargo with ease."));
        // the same models from different owners at different prices
        addCar(makeCar(13, 2, "Suzuki", "Alto VXR", 2022, "Rawalpindi", "Saddar", BODY_HATCHBACK, "#f2f2ef", "Pearl White",
                       "Manual", "Petrol", 4, 3800, 600, DRIVE_BOTH, 1800,
                       "Budget-friendly Alto with AC. Light on fuel and easy to park in busy markets."));
        addCar(makeCar(14, 1, "Toyota", "Corolla 2.0 SE", 2021, "Lahore", "Gulberg II", BODY_SEDAN, "#b3202f", "Supersonic Red",
                       "Automatic", "Petrol", 5, 12000, 1700, DRIVE_BOTH, 2500,
                       "Sporty Corolla SE with a 2.0L engine, alloy wheels and a bold red colour."));
        addCar(makeCar(15, 2, "Suzuki", "Swift GL", 2023, "Islamabad", "G-11", BODY_HATCHBACK, "#f4f4f2", "Pure White",
                       "Manual", "Petrol", 5, 6000, 900, DRIVE_BOTH, 2000,
                       "Clean white Swift, great mileage and comfortable for four adults."));
        addCar(makeCar(16, 3, "Ford", "F-150 Raptor", 2020, "Karachi", "DHA Phase 8", BODY_PICKUP, "#4b4f55", "Lead Foot Grey",
                       "Automatic", "Petrol", 5, 45000, 0, DRIVE_BOTH, 4000,
                       "Twin-turbo V6 off-road truck on big all-terrain tyres. Head-turner for beach and desert trips."));
        addCar(makeCar(17, 2, "BMW", "M4 Competition", 2020, "Islamabad", "F-7", BODY_SEDAN, "#c4161c", "Imola Red",
                       "Automatic", "Petrol", 4, 55000, 7500, DRIVE_BOTH, 5000,
                       "510 hp coupe with red-and-black sports seats. Photo shoots, weddings and special days."));
        addCar(makeCar(18, 1, "BMW", "M5 Competition", 2021, "Lahore", "DHA Phase 6", BODY_SEDAN, "#1a1b1e", "Frozen Black",
                       "Automatic", "Petrol", 5, 60000, 8000, DRIVE_DRIVER_ONLY, 5000,
                       "Matte black M5 Competition. Offered with a professional chauffeur only."));
        addCar(makeCar(19, 1, "Haval", "H6 1.5T", 2023, "Lahore", "Johar Town", BODY_SUV, "#0f1115", "Jet Black",
                       "Automatic", "Petrol", 5, 16500, 2400, DRIVE_BOTH, 3000,
                       "Turbo Haval H6 with a 360 camera and big touchscreen. Comfortable for long drives."));
        addCar(makeCar(20, 3, "BMW", "M4 Competition", 2019, "Lahore", "Gulberg V", BODY_SEDAN, "#c4161c", "Imola Red",
                       "Automatic", "Petrol", 4, 52000, 7000, DRIVE_BOTH, 5000,
                       "Red M4 coupe on lowered suspension. Turns every head in town."));
        saveCars();
    }
    if (bookings.count == 0) {
        long long today = (nowMinutes() / 1440) * 1440;
        Booking b;
        // a confirmed trip (shows the clash-free calendar working)
        b.id = 1; b.carId = 6; b.renterId = 4; b.ownerId = 3;
        b.startMin = today + 3 * 1440 + 10 * 60; b.endMin = today + 5 * 1440 + 10 * 60;
        b.withDriver = false; b.hourly = false; b.units = 2; b.basePrice = 20000; b.driverPrice = 0;
        b.listedTotal = 20000; b.offerTotal = 0; b.finalTotal = 20000; b.payment = PAY_CASH;
        b.status = ST_CONFIRMED; b.note = "Family visit, will return with full tank.";
        b.createdAt = nowSeconds() - 3600; b.updatedAt = nowSeconds() - 1800;
        addBooking(b);
        // a pending request waiting for Ahmed (owner of car 4)
        b.id = 2; b.carId = 4; b.renterId = 4; b.ownerId = 1;
        b.startMin = today + 2 * 1440 + 9 * 60; b.endMin = today + 2 * 1440 + 15 * 60;
        b.withDriver = true; b.hourly = true; b.units = 6; b.basePrice = 7200; b.driverPrice = 1878;
        b.listedTotal = 9078; b.offerTotal = 8500; b.finalTotal = 0; b.payment = PAY_EASYPAISA;
        b.status = ST_PENDING; b.note = "Need it for a university event. Can you do 8,500?";
        b.createdAt = nowSeconds() - 600; b.updatedAt = nowSeconds() - 600;
        addBooking(b);
        saveBookings();
    }
}
