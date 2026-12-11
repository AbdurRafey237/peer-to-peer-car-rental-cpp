// ============================================================================
//  api.cpp : every /api/... route of the website
//
//  Public (no login):   GET  /api/meta, /api/cars, /api/cars/{id}, /api/cars/{id}/similar
//                       POST /api/quote, /api/register, /api/login
//  Logged in:           GET  /api/me, /api/bookings/mine
//                       POST /api/logout, /api/bookings, /api/bookings/{id}/cancel
//  Owner tools:         GET  /api/owner/cars, /api/owner/requests, /api/owner/stats
//                       POST /api/owner/cars, /api/owner/cars/{id}/update|toggle|delete
//                       POST /api/owner/cars/{id}/photos  (upload), /photos/delete, /photos/cover
//                       POST /api/bookings/{id}/accept|reject|complete
// ============================================================================
#include "api.h"
#include "store.h"
#include "utils.h"
#include "sha256.h"
#include <fstream>
#include <cstdio>

static const char* CONTACT_EMAIL = "jamiulalampial@gmail.com";
static const char* CONTACT_PHONE_1 = "+92 321 4587309";
static const char* CONTACT_PHONE_2 = "+92 333 5172046";
static const int   SESSION_DAYS = 14;

// ---------------------------------------------------------------- replies ---
static void reply(Response& res, int status, const string& json) {
    res.status = status;
    res.contentType = "application/json; charset=utf-8";
    res.body = json;
}
static void fail(Response& res, int status, const string& message) {
    reply(res, status, "{\"ok\":false,\"error\":" + jsonStr(message) + "}");
}
static string jbool(bool b) { return b ? "true" : "false"; }

static int yearOf(long long unixSeconds) {
    int y, m, d;
    civilFromDays(unixSeconds / 86400, y, m, d);
    return y;
}

// ----------------------------------------------------------------- JSON ----
static string userPublicJson(const User& u) {
    return "{\"id\":" + toStr(u.id) + ",\"name\":" + jsonStr(u.name) + ",\"city\":" + jsonStr(u.city) +
           ",\"memberSince\":" + toStr(yearOf(u.createdAt)) + ",\"idType\":" + jsonStr(idTypeName(u.idType)) +
           ",\"cars\":" + toStr(countOwnerCars(u.id)) + "}";
}

static string userPrivateJson(const User& u) {
    return "{\"id\":" + toStr(u.id) + ",\"name\":" + jsonStr(u.name) + ",\"email\":" + jsonStr(u.email) +
           ",\"phone\":" + jsonStr(u.phone) + ",\"city\":" + jsonStr(u.city) +
           ",\"idType\":" + jsonStr(idTypeName(u.idType)) + ",\"idMasked\":" + jsonStr(maskId(u.idNumber)) +
           ",\"memberSince\":" + toStr(yearOf(u.createdAt)) + ",\"cars\":" + toStr(countOwnerCars(u.id)) + "}";
}

// "a.jpg,b.jpg" -> ["a.jpg","b.jpg"]
static string photosJson(const string& list) {
    string parts[16];
    string out = "[";
    if (!list.empty()) {
        int n = splitString(list, ',', parts, 16);
        for (int i = 0; i < n; i++) out += (i ? "," : "") + jsonStr(parts[i]);
    }
    return out + "]";
}

static string carJson(const Car& c) {
    User* owner = findUserById(c.ownerId);
    string ownerJson = owner ? userPublicJson(*owner) : "null";
    return "{\"id\":" + toStr(c.id) + ",\"brand\":" + jsonStr(c.brand) + ",\"model\":" + jsonStr(c.model) +
           ",\"title\":" + jsonStr(c.brand + " " + c.model) + ",\"year\":" + toStr(c.year) +
           ",\"city\":" + jsonStr(c.city) + ",\"area\":" + jsonStr(c.area) +
           ",\"body\":" + jsonStr(bodyName(c.body)) + ",\"color\":" + jsonStr(c.color) +
           ",\"colorName\":" + jsonStr(c.colorName) + ",\"transmission\":" + jsonStr(c.transmission) +
           ",\"fuel\":" + jsonStr(c.fuel) + ",\"seats\":" + toStr(c.seats) +
           ",\"dailyRate\":" + toStr(c.dailyRate) + ",\"hourlyRate\":" + toStr(c.hourlyRate) +
           ",\"driveMode\":" + jsonStr(driveModeName(c.driveMode)) + ",\"driverRate\":" + toStr(c.driverRate) +
           ",\"description\":" + jsonStr(c.description) + ",\"hidden\":" + jbool(c.hidden) +
           ",\"photos\":" + photosJson(c.photos) +
           ",\"trips\":" + toStr(countTrips(c.id)) + ",\"owner\":" + ownerJson + "}";
}

static string quoteJson(const Quote& q) {
    if (!q.ok) return "{\"ok\":false,\"error\":" + jsonStr(q.error) + "}";
    return "{\"ok\":true,\"hourly\":" + jbool(q.hourly) + ",\"units\":" + toStr(q.units) +
           ",\"basePrice\":" + toStr(q.basePrice) + ",\"driverPrice\":" + toStr(q.driverPrice) +
           ",\"total\":" + toStr(q.total) + "}";
}

static string bookingJson(const Booking& b, int viewerId) {
    Car* car = nullptr;
    for (int i = 0; i < cars.count; i++) if (cars.items[i].id == b.carId) car = &cars.items[i];
    User* renter = findUserById(b.renterId);
    User* owner = findUserById(b.ownerId);
    bool revealContact = (b.status == ST_CONFIRMED || b.status == ST_COMPLETED);

    string carPart = "null";
    if (car) {
        carPart = "{\"id\":" + toStr(car->id) + ",\"title\":" + jsonStr(car->brand + " " + car->model) +
                  ",\"year\":" + toStr(car->year) + ",\"body\":" + jsonStr(bodyName(car->body)) +
                  ",\"color\":" + jsonStr(car->color) + ",\"city\":" + jsonStr(car->city) +
                  ",\"area\":" + jsonStr(car->area) + ",\"deleted\":" + jbool(car->deleted) +
                  ",\"photo\":" + jsonStr(car->photos.substr(0, car->photos.find(','))) + "}";
    }
    string renterPart = "null", ownerPart = "null";
    if (renter) {
        renterPart = "{\"id\":" + toStr(renter->id) + ",\"name\":" + jsonStr(renter->name) +
                     ",\"city\":" + jsonStr(renter->city) + ",\"idType\":" + jsonStr(idTypeName(renter->idType)) +
                     ",\"memberSince\":" + toStr(yearOf(renter->createdAt)) +
                     ",\"phone\":" + (revealContact && viewerId == b.ownerId ? jsonStr(renter->phone) : "null") + "}";
    }
    if (owner) {
        ownerPart = "{\"id\":" + toStr(owner->id) + ",\"name\":" + jsonStr(owner->name) +
                    ",\"phone\":" + (revealContact && viewerId == b.renterId ? jsonStr(owner->phone) : "null") + "}";
    }
    return "{\"id\":" + toStr(b.id) + ",\"car\":" + carPart + ",\"renter\":" + renterPart + ",\"owner\":" + ownerPart +
           ",\"start\":" + jsonStr(formatDateTime(b.startMin)) + ",\"end\":" + jsonStr(formatDateTime(b.endMin)) +
           ",\"withDriver\":" + jbool(b.withDriver) + ",\"hourly\":" + jbool(b.hourly) + ",\"units\":" + toStr(b.units) +
           ",\"basePrice\":" + toStr(b.basePrice) + ",\"driverPrice\":" + toStr(b.driverPrice) +
           ",\"listedTotal\":" + toStr(b.listedTotal) + ",\"offerTotal\":" + toStr(b.offerTotal) +
           ",\"finalTotal\":" + toStr(b.finalTotal) + ",\"payment\":" + jsonStr(paymentName(b.payment)) +
           ",\"status\":" + jsonStr(statusName(b.status)) + ",\"note\":" + jsonStr(b.note) +
           ",\"createdAt\":" + toStr(b.createdAt) + ",\"isOwnerView\":" + jbool(viewerId == b.ownerId) + "}";
}

// --------------------------------------------------------------- helpers ---
static int segmentsOf(const string& path, string seg[], int maxSeg) {
    string trimmed = path;
    while (!trimmed.empty() && trimmed[0] == '/') trimmed = trimmed.substr(1);
    while (!trimmed.empty() && trimmed[trimmed.length() - 1] == '/') trimmed = trimmed.substr(0, trimmed.length() - 1);
    return splitString(trimmed, '/', seg, maxSeg);
}

static bool toId(const string& s, int& out) {
    long long v;
    if (!parseInt(s, v) || v <= 0 || v > 100000000) return false;
    out = (int)v;
    return true;
}

static string createSession(int userId) {
    Session s;
    s.token = randomHex(32);
    s.userId = userId;
    s.expiresAt = nowSeconds() + SESSION_DAYS * 86400LL;
    addSession(s);
    return s.token;
}

// Sorts an index array of bookings newest-first using the recursive quicksort
static void sortBookingsNewest(int idx[], int n) {
    if (n <= 1) return;
    double* keys = new double[bookings.count];
    for (int i = 0; i < bookings.count; i++) keys[i] = -(double)bookings.items[i].createdAt;
    quickSortByKey(idx, keys, 0, n - 1);
    delete[] keys;
}

// ================================================================= AUTH ====
static void apiRegister(Request& req, Response& res) {
    string name  = cleanText(getParam(req, "name"), 60);
    string email = toLower(cleanText(getParam(req, "email"), 80));
    string phoneIn = cleanText(getParam(req, "phone"), 20);
    string city  = cleanText(getParam(req, "city"), 40);
    string idTypeIn = getParam(req, "idType");
    string idIn  = cleanText(getParam(req, "idNumber"), 30);
    string password = getParam(req, "password");

    if (!validName(name))   { fail(res, 400, "Please enter your full name (letters only)."); return; }
    if (!validEmail(email)) { fail(res, 400, "Please enter a valid email address."); return; }
    string phone;
    if (!normalizePhone(phoneIn, phone)) { fail(res, 400, "Enter a valid Pakistani mobile number, e.g. 0300 1234567."); return; }
    if (city.length() < 2)  { fail(res, 400, "Please select your city."); return; }

    IdType idType;
    if (idTypeIn == "cnic") idType = ID_CNIC;
    else if (idTypeIn == "passport") idType = ID_PASSPORT;
    else if (idTypeIn == "national") idType = ID_NATIONAL;
    else { fail(res, 400, "Choose CNIC, Passport or National ID card."); return; }

    string idNumber;
    if (!normalizeIdNumber((int)idType, idIn, idNumber)) {
        if (idType == ID_CNIC) fail(res, 400, "CNIC must have 13 digits, e.g. 35202-1234567-1.");
        else if (idType == ID_PASSPORT) fail(res, 400, "Passport number must be 6 to 9 letters and digits.");
        else fail(res, 400, "National ID number must be 5 to 20 letters and digits.");
        return;
    }
    if (!validPassword(password)) { fail(res, 400, "Password needs at least 8 characters with a letter and a number."); return; }
    if (getParam(req, "acceptRules") != "1") { fail(res, 400, "You must accept the Aero rules and regulations to register."); return; }

    if (findUserByEmail(email))       { fail(res, 409, "An account with this email already exists. Please log in."); return; }
    if (findUserByPhone(phone))       { fail(res, 409, "This mobile number is already registered."); return; }
    if (findUserByIdNumber(idNumber)) { fail(res, 409, "This ID document is already registered."); return; }

    User u;
    u.id = nextUserId(); u.name = name; u.email = email; u.phone = phone; u.city = city;
    u.idType = idType; u.idNumber = idNumber; u.salt = randomHex(8);
    u.passHash = sha256Hex(u.salt + password);
    u.createdAt = nowSeconds();
    User* saved = addUser(u);
    saveUsers();

    string token = createSession(saved->id);
    reply(res, 201, "{\"ok\":true,\"token\":" + jsonStr(token) + ",\"user\":" + userPrivateJson(*saved) + "}");
}

static void apiLogin(Request& req, Response& res) {
    string login = cleanText(getParam(req, "login"), 80);
    string password = getParam(req, "password");
    User* u = findUserByEmail(login);
    if (!u) {
        string phone;
        if (normalizePhone(login, phone)) u = findUserByPhone(phone);
    }
    if (!u || sha256Hex(u->salt + password) != u->passHash) {
        fail(res, 401, "Email/phone or password is incorrect.");
        return;
    }
    string token = createSession(u->id);
    reply(res, 200, "{\"ok\":true,\"token\":" + jsonStr(token) + ",\"user\":" + userPrivateJson(*u) + "}");
}

// ================================================================= META ====
static void apiMeta(Response& res) {
    const int MAXC = 64;
    string cities[MAXC];
    int nc = 0;
    const char* defaults[] = {"Islamabad", "Rawalpindi", "Lahore", "Karachi", "Peshawar", "Faisalabad", "Multan", "Quetta"};
    for (int i = 0; i < 8; i++) cities[nc++] = defaults[i];
    int active = 0, owners = 0;
    for (int i = 0; i < cars.count; i++) {
        if (cars.items[i].deleted || cars.items[i].hidden) continue;
        active++;
        bool found = false;
        for (int j = 0; j < nc; j++) if (toLower(cities[j]) == toLower(cars.items[i].city)) found = true;
        if (!found && nc < MAXC) cities[nc++] = cars.items[i].city;
    }
    for (int i = 0; i < users.count; i++) if (countOwnerCars(users.items[i].id) > 0) owners++;
    string list = "[";
    for (int i = 0; i < nc; i++) list += (i ? "," : "") + jsonStr(cities[i]);
    list += "]";
    reply(res, 200, "{\"ok\":true,\"cities\":" + list + ",\"stats\":{\"cars\":" + toStr(active) +
                    ",\"owners\":" + toStr(owners) + ",\"users\":" + toStr(users.count) + "},\"contact\":{\"email\":" +
                    jsonStr(CONTACT_EMAIL) + ",\"phones\":[" + jsonStr(CONTACT_PHONE_1) + "," + jsonStr(CONTACT_PHONE_2) +
                    "]},\"now\":" + jsonStr(formatDateTime(nowMinutes())) + "}");
}

// ================================================================= CARS ====
static bool driverCompatible(const Car& c, const string& driver) {
    if (driver == "with")    return c.driveMode != DRIVE_SELF_ONLY;
    if (driver == "without") return c.driveMode != DRIVE_DRIVER_ONLY;
    return true;
}

static string reasonsFor(const Car& base, const Car& other) {
    string r = "[";
    bool first = true;
    if (other.body == base.body) { r += string(first ? "" : ",") + "\"Same type\""; first = false; }
    int diff = other.dailyRate - base.dailyRate; if (diff < 0) diff = -diff;
    if (base.dailyRate > 0 && diff * 100 <= base.dailyRate * 30) { r += string(first ? "" : ",") + "\"Similar price\""; first = false; }
    if (toLower(other.brand) == toLower(base.brand)) { r += string(first ? "" : ",") + "\"Same brand\""; first = false; }
    if (toLower(other.city) == toLower(base.city)) { r += string(first ? "" : ",") + "\"Same city\""; first = false; }
    return r + "]";
}

// Builds a JSON array of up to `limit` cars most similar to `base`
static string similarCarsJson(const Car& base, int limit, long long start, long long end, bool useDates,
                              const string& driver, int excludeIds[], int excludeCount) {
    int* idx = new int[cars.count + 1];
    double* keys = new double[cars.count + 1];
    int n = 0;
    for (int i = 0; i < cars.count; i++) {
        Car& c = cars.items[i];
        keys[i] = 0;
        if (c.deleted || c.hidden || c.id == base.id) continue;
        bool excluded = false;
        for (int k = 0; k < excludeCount; k++) if (excludeIds[k] == c.id) excluded = true;
        if (excluded) continue;
        if (!driverCompatible(c, driver)) continue;
        if (useDates && !carIsFree(c.id, start, end, -1)) continue;
        int score = similarityScore(base, c);
        if (score < 25) continue;
        keys[i] = -score;            // negative -> highest score first
        idx[n++] = i;
    }
    quickSortByKey(idx, keys, 0, n - 1);
    string out = "[";
    for (int i = 0; i < n && i < limit; i++) {
        Car& c = cars.items[idx[i]];
        string item = carJson(c);
        item = item.substr(0, item.length() - 1) + ",\"reasons\":" + reasonsFor(base, c) +
               ",\"score\":" + toStr(similarityScore(base, c)) + "}";
        out += (i ? "," : "") + item;
    }
    delete[] idx;
    delete[] keys;
    return out + "]";
}

static void apiSearch(Request& req, Response& res) {
    string city  = trim(getParam(req, "city"));
    string q     = trim(getParam(req, "q"));
    string bodyF = getParam(req, "body");
    string driver = getParam(req, "driver");
    string trans = getParam(req, "trans");
    string sort  = getParam(req, "sort");
    long long minP = 0, maxP = 0, seats = 0;
    parseInt(getParam(req, "min"), minP);
    parseInt(getParam(req, "max"), maxP);
    parseInt(getParam(req, "seats"), seats);
    long long start = parseDateTime(getParam(req, "start"));
    long long end   = parseDateTime(getParam(req, "end"));
    bool useDates = start >= 0 && end > start;
    BodyType body;
    bool useBody = parseBody(bodyF, body);
    bool withDriver = driver == "with";

    // City search also matches the area, so "DHA" or "Gulberg" work too
    int* idx = new int[cars.count + 1];
    double* keys = new double[cars.count + 1];
    int n = 0, bookedOut = 0;
    Car* namedCar = nullptr;   // a car matching the text search, even if unavailable

    for (int i = 0; i < cars.count; i++) {
        Car& c = cars.items[i];
        keys[i] = 0;
        if (c.deleted || c.hidden) continue;
        bool textMatch = q.empty() || containsIgnoreCase(c.brand + " " + c.model, q);
        if (!q.empty() && textMatch && !namedCar) namedCar = &c;
        if (!textMatch) continue;
        if (!city.empty() && !containsIgnoreCase(c.city, city) && !containsIgnoreCase(c.area, city)) continue;
        if (useBody && c.body != body) continue;
        if (minP > 0 && c.dailyRate < minP) continue;
        if (maxP > 0 && c.dailyRate > maxP) continue;
        if (seats > 0 && c.seats < seats) continue;
        if (!trans.empty() && toLower(c.transmission) != toLower(trans)) continue;
        if (!driverCompatible(c, driver)) continue;
        if (useDates && !carIsFree(c.id, start, end, -1)) { bookedOut++; continue; }

        if (sort == "price_desc")  keys[i] = -c.dailyRate;
        else if (sort == "newest") keys[i] = -(double)c.year * 1e6 - c.id;
        else if (sort == "popular") keys[i] = -(countTrips(c.id) * 1000.0 + c.year);
        else keys[i] = c.dailyRate;   // default: cheapest first
        idx[n++] = i;
    }
    quickSortByKey(idx, keys, 0, n - 1);   // recursive sort

    string results = "[";
    int* resultIds = new int[n + 1];
    for (int i = 0; i < n; i++) {
        Car& c = cars.items[idx[i]];
        resultIds[i] = c.id;
        string item = carJson(c);
        if (useDates) {
            bool wd = withDriver || c.driveMode == DRIVE_DRIVER_ONLY;
            if (c.driveMode == DRIVE_SELF_ONLY) wd = false;
            Quote qt = computeQuote(c, start, end, wd);
            item = item.substr(0, item.length() - 1) + ",\"quote\":" + quoteJson(qt) + "}";
        }
        results += (i ? "," : "") + item;
    }
    results += "]";

    // Suggest similar cars when the exact wish is not found (or only a few results)
    string suggestions = "[]";
    string note = "";
    bool anyFilter = !q.empty() || !city.empty() || useBody || minP > 0 || maxP > 0 || useDates || seats > 0 || !trans.empty();
    if (anyFilter && n < 4) {
        Car base;
        bool haveBase = false;
        if (namedCar) {
            base = *namedCar; haveBase = true;
            bool namedInResults = false;
            for (int i = 0; i < n; i++) if (resultIds[i] == namedCar->id) namedInResults = true;
            if (!namedInResults)
                note = namedCar->brand + " " + namedCar->model + " isn't available for this search. Here are similar cars you can pick instead.";
        } else {
            base.id = -1; base.brand = ""; base.city = city; base.seats = seats > 0 ? (int)seats : 5;
            base.body = useBody ? body : BODY_SEDAN;
            base.transmission = trans.empty() ? "Automatic" : trans;
            if (maxP > 0 && minP > 0) base.dailyRate = (int)((minP + maxP) / 2);
            else if (maxP > 0) base.dailyRate = (int)maxP;
            else if (minP > 0) base.dailyRate = (int)minP;
            else base.dailyRate = 9000;
            haveBase = true;
        }
        if (haveBase) {
            suggestions = similarCarsJson(base, 4, start, end, useDates, driver, resultIds, n);
            if (note.empty() && suggestions != "[]")
                note = n == 0 ? "No exact match, but these similar cars are available." : "You might also like these similar cars.";
        }
    }

    reply(res, 200, "{\"ok\":true,\"count\":" + toStr(n) + ",\"bookedOut\":" + toStr(bookedOut) +
                    ",\"results\":" + results + ",\"suggestions\":" + suggestions + ",\"note\":" + jsonStr(note) + "}");
    delete[] idx;
    delete[] keys;
    delete[] resultIds;
}

static void apiCarDetail(int carId, Response& res, User* me) {
    Car* c = findCarById(carId);
    if (!c || (c->hidden && (!me || me->id != c->ownerId))) { fail(res, 404, "Car not found."); return; }
    long long now = nowMinutes();
    string booked = "[";
    bool first = true;
    for (int i = 0; i < bookings.count; i++) {
        Booking& b = bookings.items[i];
        if (b.carId != c->id || b.status != ST_CONFIRMED || b.endMin < now) continue;
        booked += string(first ? "" : ",") + "{\"start\":" + jsonStr(formatDateTime(b.startMin)) +
                  ",\"end\":" + jsonStr(formatDateTime(b.endMin)) + "}";
        first = false;
    }
    booked += "]";
    int none[1] = {0};
    string similar = similarCarsJson(*c, 4, 0, 0, false, "", none, 0);
    reply(res, 200, "{\"ok\":true,\"car\":" + carJson(*c) + ",\"booked\":" + booked + ",\"similar\":" + similar + "}");
}

static void apiQuote(Request& req, Response& res) {
    int carId;
    if (!toId(getParam(req, "carId"), carId)) { fail(res, 400, "Missing car."); return; }
    Car* c = findCarById(carId);
    if (!c) { fail(res, 404, "Car not found."); return; }
    long long start = parseDateTime(getParam(req, "start"));
    long long end = parseDateTime(getParam(req, "end"));
    bool withDriver = getParam(req, "withDriver") == "1";
    Quote q = computeQuote(*c, start, end, withDriver);
    bool free = q.ok ? carIsFree(c->id, start, end, -1) : true;
    reply(res, 200, "{\"ok\":true,\"quote\":" + quoteJson(q) + ",\"available\":" + jbool(free) + "}");
}

// ============================================================= BOOKINGS ====
static void apiCreateBooking(Request& req, Response& res, User* me) {
    int carId;
    if (!toId(getParam(req, "carId"), carId)) { fail(res, 400, "Please select a car."); return; }
    Car* c = findCarById(carId);
    if (!c || c->hidden) { fail(res, 404, "This car is not available right now."); return; }
    if (c->ownerId == me->id) { fail(res, 400, "You cannot rent your own car."); return; }

    long long start = parseDateTime(getParam(req, "start"));
    long long end = parseDateTime(getParam(req, "end"));
    if (start < 0 || end < 0) { fail(res, 400, "Please choose pickup and return date and time."); return; }
    if (start < nowMinutes() - 15) { fail(res, 400, "Pickup time must be in the future."); return; }
    bool withDriver = getParam(req, "withDriver") == "1";
    Quote q = computeQuote(*c, start, end, withDriver);
    if (!q.ok) { fail(res, 400, q.error); return; }
    if (!carIsFree(c->id, start, end, -1)) { fail(res, 409, "Sorry, this car is already booked for part of that time."); return; }

    for (int i = 0; i < bookings.count; i++) {
        Booking& b = bookings.items[i];
        if (b.carId == c->id && b.renterId == me->id && b.status == ST_PENDING &&
            rangesOverlap(start, end, b.startMin, b.endMin)) {
            fail(res, 409, "You already have a pending request for this car at that time.");
            return;
        }
    }

    long long offer = 0;
    string offerIn = trim(getParam(req, "offer"));
    if (!offerIn.empty()) {
        if (!parseInt(offerIn, offer) || offer < 0) { fail(res, 400, "Offer must be a number in PKR."); return; }
        if (offer >= q.total) offer = 0;                          // same as listed price
        else if (offer * 2 < q.total) { fail(res, 400, "Your offer must be at least 50% of the listed price."); return; }
    }
    PaymentMethod pay;
    if (!parsePayment(getParam(req, "payment"), pay)) { fail(res, 400, "Unknown payment method."); return; }

    Booking b;
    b.id = nextBookingId(); b.carId = c->id; b.renterId = me->id; b.ownerId = c->ownerId;
    b.startMin = start; b.endMin = end; b.withDriver = withDriver; b.hourly = q.hourly; b.units = q.units;
    b.basePrice = q.basePrice; b.driverPrice = q.driverPrice; b.listedTotal = q.total;
    b.offerTotal = (int)offer; b.finalTotal = 0; b.payment = pay; b.status = ST_PENDING;
    b.note = cleanText(getParam(req, "note"), 300);
    b.createdAt = nowSeconds(); b.updatedAt = b.createdAt;
    Booking* saved = addBooking(b);
    saveBookings();
    reply(res, 201, "{\"ok\":true,\"booking\":" + bookingJson(*saved, me->id) + "}");
}

static void apiBookingList(Response& res, User* me, bool asOwner) {
    int* idx = new int[bookings.count + 1];
    int n = 0;
    for (int i = 0; i < bookings.count; i++) {
        if (asOwner ? bookings.items[i].ownerId == me->id : bookings.items[i].renterId == me->id) idx[n++] = i;
    }
    sortBookingsNewest(idx, n);
    string list = "[";
    for (int i = 0; i < n; i++) list += (i ? "," : "") + bookingJson(bookings.items[idx[i]], me->id);
    list += "]";
    delete[] idx;
    reply(res, 200, "{\"ok\":true,\"bookings\":" + list + "}");
}

static void apiBookingAction(int bookingId, const string& action, Response& res, User* me) {
    Booking* b = findBookingById(bookingId);
    if (!b) { fail(res, 404, "Booking not found."); return; }
    long long nowS = nowSeconds();

    if (action == "cancel") {
        if (b->renterId != me->id) { fail(res, 403, "Only the renter can cancel this request."); return; }
        if (b->status != ST_PENDING && b->status != ST_CONFIRMED) { fail(res, 400, "This booking can no longer be cancelled."); return; }
        if (b->status == ST_CONFIRMED && b->startMin <= nowMinutes()) { fail(res, 400, "The trip has already started."); return; }
        b->status = ST_CANCELLED;
    } else {
        if (b->ownerId != me->id) { fail(res, 403, "Only the car owner can do this."); return; }
        if (action == "accept") {
            if (b->status != ST_PENDING) { fail(res, 400, "Only pending requests can be accepted."); return; }
            if (!carIsFree(b->carId, b->startMin, b->endMin, b->id)) {
                fail(res, 409, "You already confirmed another booking at this time.");
                return;
            }
            b->status = ST_CONFIRMED;
            b->finalTotal = b->offerTotal > 0 ? b->offerTotal : b->listedTotal;
            // automatically decline other pending requests that clash with this one
            for (int i = 0; i < bookings.count; i++) {
                Booking& o = bookings.items[i];
                if (o.id != b->id && o.carId == b->carId && o.status == ST_PENDING &&
                    rangesOverlap(o.startMin, o.endMin, b->startMin, b->endMin)) {
                    o.status = ST_REJECTED;
                    o.updatedAt = nowS;
                }
            }
        } else if (action == "reject") {
            if (b->status != ST_PENDING) { fail(res, 400, "Only pending requests can be declined."); return; }
            b->status = ST_REJECTED;
        } else if (action == "complete") {
            if (b->status != ST_CONFIRMED) { fail(res, 400, "Only confirmed trips can be completed."); return; }
            b->status = ST_COMPLETED;
        } else { fail(res, 404, "Unknown action."); return; }
    }
    b->updatedAt = nowS;
    saveBookings();
    reply(res, 200, "{\"ok\":true,\"booking\":" + bookingJson(*b, me->id) + "}");
}

// ================================================================ OWNER ====
static bool readCarForm(Request& req, Car& c, string& err) {
    c.brand = cleanText(getParam(req, "brand"), 30);
    c.model = cleanText(getParam(req, "model"), 40);
    c.city = cleanText(getParam(req, "city"), 40);
    c.area = cleanText(getParam(req, "area"), 50);
    c.colorName = cleanText(getParam(req, "colorName"), 30);
    c.color = toLower(cleanText(getParam(req, "color"), 7));
    c.transmission = getParam(req, "transmission") == "Manual" ? "Manual" : "Automatic";
    string fuel = getParam(req, "fuel");
    c.fuel = (fuel == "Diesel" || fuel == "Hybrid" || fuel == "Electric") ? fuel : "Petrol";
    c.description = cleanText(getParam(req, "description"), 400);
    long long year = 0, seats = 0, daily = 0, hourly = 0, driverRate = 0;
    parseInt(getParam(req, "year"), year);
    parseInt(getParam(req, "seats"), seats);
    parseInt(getParam(req, "dailyRate"), daily);
    parseInt(getParam(req, "hourlyRate"), hourly);
    parseInt(getParam(req, "driverRate"), driverRate);

    if (c.brand.length() < 2 || c.model.length() < 1) { err = "Enter the car brand and model."; return false; }
    if (year < 1990 || year > 2027) { err = "Enter a model year between 1990 and 2027."; return false; }
    if (c.city.length() < 2) { err = "Enter the city where the car is parked."; return false; }
    if (!parseBody(getParam(req, "body"), c.body)) { err = "Choose a body type."; return false; }
    if (!validHexColor(c.color)) c.color = "#9ca3af";
    if (c.colorName.empty()) c.colorName = "Custom";
    if (seats < 2 || seats > 15) { err = "Seats must be between 2 and 15."; return false; }
    if (daily < 1000 || daily > 500000) { err = "Daily price must be between PKR 1,000 and 500,000."; return false; }
    if (hourly < 0 || hourly > daily) { err = "Hourly price cannot be more than the daily price."; return false; }
    if (!parseDriveMode(getParam(req, "driveMode"), c.driveMode)) { err = "Choose self-drive / driver options."; return false; }
    if (c.driveMode != DRIVE_SELF_ONLY && (driverRate < 500 || driverRate > 50000)) {
        err = "Enter a driver charge per day (PKR 500 to 50,000)."; return false;
    }
    if (c.driveMode == DRIVE_SELF_ONLY) driverRate = 0;
    c.year = (int)year; c.seats = (int)seats; c.dailyRate = (int)daily;
    c.hourlyRate = (int)hourly; c.driverRate = (int)driverRate;
    return true;
}

static void apiOwnerCars(Response& res, User* me) {
    string list = "[";
    bool first = true;
    for (int i = cars.count - 1; i >= 0; i--) {
        if (cars.items[i].ownerId != me->id || cars.items[i].deleted) continue;
        list += string(first ? "" : ",") + carJson(cars.items[i]);
        first = false;
    }
    reply(res, 200, "{\"ok\":true,\"cars\":" + list + "]}");
}

static void apiOwnerStats(Response& res, User* me) {
    int total = 0, visible = 0, pending = 0, confirmed = 0, completed = 0;
    long long revenue = 0, upcoming = 0;
    long long now = nowMinutes();
    for (int i = 0; i < cars.count; i++) {
        if (cars.items[i].ownerId != me->id || cars.items[i].deleted) continue;
        total++;
        if (!cars.items[i].hidden) visible++;
    }
    for (int i = 0; i < bookings.count; i++) {
        Booking& b = bookings.items[i];
        if (b.ownerId != me->id) continue;
        if (b.status == ST_PENDING) pending++;
        if (b.status == ST_CONFIRMED) { confirmed++; revenue += b.finalTotal; if (b.startMin > now) upcoming++; }
        if (b.status == ST_COMPLETED) { completed++; revenue += b.finalTotal; }
    }
    reply(res, 200, "{\"ok\":true,\"stats\":{\"cars\":" + toStr(total) + ",\"visible\":" + toStr(visible) +
                    ",\"pending\":" + toStr(pending) + ",\"confirmed\":" + toStr(confirmed) +
                    ",\"completed\":" + toStr(completed) + ",\"upcoming\":" + toStr(upcoming) +
                    ",\"revenue\":" + toStr(revenue) + "}}");
}

static void apiOwnerCarAction(int carId, const string& action, Request& req, Response& res, User* me) {
    Car* c = findCarById(carId);
    if (!c || c->ownerId != me->id) { fail(res, 404, "Car not found in your listings."); return; }
    if (action == "toggle") {
        c->hidden = !c->hidden;
    } else if (action == "delete") {
        long long now = nowMinutes();
        for (int i = 0; i < bookings.count; i++) {
            Booking& b = bookings.items[i];
            if (b.carId == c->id && b.status == ST_CONFIRMED && b.endMin > now) {
                fail(res, 409, "This car has an upcoming confirmed trip. Complete or wait for it before deleting.");
                return;
            }
            if (b.carId == c->id && b.status == ST_PENDING) { b.status = ST_REJECTED; b.updatedAt = nowSeconds(); }
        }
        c->deleted = true;
        saveBookings();
    } else if (action == "update") {
        Car updated = *c;
        string err;
        if (!readCarForm(req, updated, err)) { fail(res, 400, err); return; }
        *c = updated;
    } else { fail(res, 404, "Unknown action."); return; }
    saveCars();
    reply(res, 200, "{\"ok\":true,\"car\":" + carJson(*c) + "}");
}

// ---- photos: upload (data URL), delete, make cover ----
static const int MAX_PHOTOS = 8;

static int photoCount(const string& list) {
    if (list.empty()) return 0;
    int n = 1;
    for (int i = 0; i < (int)list.length(); i++) if (list[i] == ',') n++;
    return n;
}

static void apiPhotoUpload(Car* c, Request& req, Response& res) {
    if (photoCount(c->photos) >= MAX_PHOTOS) { fail(res, 400, "A car can have at most 8 photos."); return; }
    string data = getParam(req, "image");
    size_t comma = data.find(',');
    if (data.find("data:image/") != 0 || comma == string::npos || data.find(";base64") > comma) {
        fail(res, 400, "Please upload a JPG, PNG or WEBP photo."); return;
    }
    string bytes;
    if (!base64Decode(data.substr(comma + 1), bytes)) { fail(res, 400, "The photo could not be read."); return; }

    // check the real file type from its first bytes (not the name)
    string ext;
    const unsigned char* b = (const unsigned char*)bytes.data();
    if (bytes.size() > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) ext = "jpg";
    else if (bytes.size() > 8 && b[0] == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') ext = "png";
    else if (bytes.size() > 12 && bytes.substr(0, 4) == "RIFF" && bytes.substr(8, 4) == "WEBP") ext = "webp";
    else { fail(res, 400, "Only JPG, PNG or WEBP photos are allowed."); return; }
    if (bytes.size() > 3 * 1024 * 1024) { fail(res, 413, "Photo is too large (max 3 MB)."); return; }

    string name = "car" + toStr(c->id) + "-" + randomHex(6) + "." + ext;
    std::ofstream out((dataDirPath() + "/uploads/" + name).c_str(), std::ios::binary);
    out.write(bytes.data(), bytes.size());
    out.close();
    if (!out) { fail(res, 500, "Could not save the photo."); return; }

    string url = "/uploads/" + name;
    c->photos = c->photos.empty() ? url : c->photos + "," + url;
    saveCars();
    reply(res, 201, "{\"ok\":true,\"car\":" + carJson(*c) + "}");
}

static void apiPhotoEdit(Car* c, const string& action, Request& req, Response& res) {
    string url = getParam(req, "url");
    string parts[16];
    int n = c->photos.empty() ? 0 : splitString(c->photos, ',', parts, 16);
    int found = -1;
    for (int i = 0; i < n; i++) if (parts[i] == url) found = i;
    if (found < 0) { fail(res, 404, "Photo not found."); return; }

    string rebuilt;
    if (action == "cover") {
        rebuilt = parts[found];
        for (int i = 0; i < n; i++) if (i != found) rebuilt += "," + parts[i];
    } else if (action == "delete") {
        for (int i = 0; i < n; i++) if (i != found) rebuilt += (rebuilt.empty() ? "" : ",") + parts[i];
        if (url.find("/uploads/") == 0 && url.find("..") == string::npos)
            std::remove((dataDirPath() + url).c_str());          // delete the file itself
    } else { fail(res, 404, "Unknown photo action."); return; }
    c->photos = rebuilt;
    saveCars();
    reply(res, 200, "{\"ok\":true,\"car\":" + carJson(*c) + "}");
}

static void apiCreateCar(Request& req, Response& res, User* me) {
    if (countOwnerCars(me->id) >= 20) { fail(res, 400, "You can list at most 20 cars."); return; }
    Car c;
    string err;
    if (!readCarForm(req, c, err)) { fail(res, 400, err); return; }
    c.id = nextCarId(); c.ownerId = me->id; c.hidden = false; c.deleted = false; c.createdAt = nowSeconds();
    Car* saved = addCar(c);
    saveCars();
    reply(res, 201, "{\"ok\":true,\"car\":" + carJson(*saved) + "}");
}

// =============================================================== ROUTER ====
void handleApi(Request& req, Response& res) {
    expireOldRequests();
    string seg[8];
    int n = segmentsOf(req.path, seg, 8);          // seg[0] == "api"
    string m = req.method;
    User* me = userFromToken(req.authToken);

    if (n < 2) { fail(res, 404, "Unknown API route."); return; }
    string r = seg[1];

    // ------------------------------------------------------------- public
    if (r == "health") { reply(res, 200, "{\"ok\":true,\"service\":\"aero\"}"); return; }
    if (r == "meta" && m == "GET") { apiMeta(res); return; }
    if (r == "register" && m == "POST") { apiRegister(req, res); return; }
    if (r == "login" && m == "POST") { apiLogin(req, res); return; }
    if (r == "quote" && m == "POST") { apiQuote(req, res); return; }
    if (r == "cars" && m == "GET") {
        if (n == 2) { apiSearch(req, res); return; }
        int id;
        if (!toId(seg[2], id)) { fail(res, 404, "Car not found."); return; }
        apiCarDetail(id, res, me);
        return;
    }

    // -------------------------------------------------------- logged in only
    if (!me) { fail(res, 401, "Please log in first."); return; }

    if (r == "logout" && m == "POST") { removeSession(req.authToken); reply(res, 200, "{\"ok\":true}"); return; }
    if (r == "me" && m == "GET") { reply(res, 200, "{\"ok\":true,\"user\":" + userPrivateJson(*me) + "}"); return; }

    if (r == "bookings") {
        if (n == 2 && m == "POST") { apiCreateBooking(req, res, me); return; }
        if (n == 3 && seg[2] == "mine" && m == "GET") { apiBookingList(res, me, false); return; }
        int id;
        if (n == 4 && m == "POST" && toId(seg[2], id)) { apiBookingAction(id, seg[3], res, me); return; }
    }

    if (r == "owner") {
        if (n == 3 && seg[2] == "cars" && m == "GET") { apiOwnerCars(res, me); return; }
        if (n == 3 && seg[2] == "cars" && m == "POST") { apiCreateCar(req, res, me); return; }
        if (n == 3 && seg[2] == "requests" && m == "GET") { apiBookingList(res, me, true); return; }
        if (n == 3 && seg[2] == "stats" && m == "GET") { apiOwnerStats(res, me); return; }
        int id;
        if (n >= 5 && seg[2] == "cars" && m == "POST" && toId(seg[3], id) && seg[4] == "photos") {
            Car* c = findCarById(id);
            if (!c || c->ownerId != me->id) { fail(res, 404, "Car not found in your listings."); return; }
            if (n == 5) apiPhotoUpload(c, req, res);
            else apiPhotoEdit(c, seg[5], req, res);
            return;
        }
        if (n == 5 && seg[2] == "cars" && m == "POST" && toId(seg[3], id)) { apiOwnerCarAction(id, seg[4], req, res, me); return; }
    }

    fail(res, 404, "Unknown API route.");
}
