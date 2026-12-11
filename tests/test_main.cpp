// ============================================================================
//  tests/test_main.cpp : unit and API tests for the Aero C++ backend.
//  No external framework: a few macros, one binary, exit code 0 on success.
//  Build and run with:  make test
// ============================================================================
#include "../src/api.h"
#include "../src/http.h"
#include "../src/sha256.h"
#include "../src/store.h"
#include "../src/utils.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iterator>
#include <string>
#include <unistd.h>
#include <vector>

static int g_checks = 0, g_failed = 0;
static const char* g_test = "";

#define CHECK(cond)                                                                    \
    do {                                                                               \
        g_checks++;                                                                    \
        if (!(cond)) {                                                                 \
            g_failed++;                                                                \
            std::printf("  FAIL [%s] %s:%d  %s\n", g_test, __FILE__, __LINE__, #cond); \
        }                                                                              \
    } while (0)
#define CHECK_EQ(a, b) CHECK((a) == (b))
#define TEST(name) static void name()
#define RUN(name)                      \
    do {                               \
        g_test = #name;                \
        int before = g_failed;         \
        name();                        \
        std::printf("%s %s\n", g_failed == before ? "  ok  " : "  FAIL", #name); \
    } while (0)

// ------------------------------------------------------------ fixtures -----
static std::string g_dir;

// Fresh, seeded store in a new temporary folder
static void freshStore() {
    freeStore();
    char tmpl[] = "/tmp/aero-test-XXXXXX";
    char* dir = mkdtemp(tmpl);
    if (!dir) { std::perror("mkdtemp"); std::exit(2); }
    g_dir = dir;
    initStore(g_dir);
}

struct ApiResult {
    int status;
    std::string body;
};

static ApiResult call(const std::string& method, const std::string& path,
                      const std::string& form = "", const std::string& token = "") {
    Request req;
    req.paramCount = 0;
    req.method = method;
    size_t q = path.find('?');
    req.path = q == std::string::npos ? path : path.substr(0, q);
    if (q != std::string::npos) parseParams(path.substr(q + 1), req);
    req.body = form;
    req.authToken = token;
    if (method == "POST") parseParams(form, req);
    Response res;
    res.status = 200;
    handleApi(req, res);
    return {res.status, res.body};
}

static bool has(const std::string& hay, const std::string& needle) { return hay.find(needle) != std::string::npos; }

static std::string field(const std::string& json, const std::string& key) {
    std::string k = "\"" + key + "\":";
    size_t p = json.find(k);
    if (p == std::string::npos) return "";
    p += k.size();
    if (json[p] == '"') {
        size_t e = json.find('"', p + 1);
        return json.substr(p + 1, e - p - 1);
    }
    size_t e = json.find_first_of(",}]", p);
    return json.substr(p, e - p);
}

static std::string login(const std::string& who) {
    ApiResult r = call("POST", "/api/login", "login=" + who + "&password=aero1234");
    return field(r.body, "token");
}

// Plain base64 encoder (the backend only decodes), used to build test inputs
static std::string b64(const std::string& bin) {
    const char* abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string out;
    for (size_t i = 0; i < bin.size(); i += 3) {
        unsigned v = (unsigned char)bin[i] << 16;
        if (i + 1 < bin.size()) v |= (unsigned char)bin[i + 1] << 8;
        if (i + 2 < bin.size()) v |= (unsigned char)bin[i + 2];
        out += abc[v >> 18];
        out += abc[(v >> 12) & 63];
        out += i + 1 < bin.size() ? abc[(v >> 6) & 63] : '=';
        out += i + 2 < bin.size() ? abc[v & 63] : '=';
    }
    return out;
}

// "YYYY-MM-DDTHH:MM" for a day offset from today (Pakistan time)
static std::string at(int dayOffset, int hour, int minute = 0) {
    long long today = (nowMinutes() / 1440) * 1440;
    return formatDateTime(today + dayOffset * 1440LL + hour * 60 + minute);
}

// ================================================================ utils =====
TEST(strings) {
    CHECK_EQ(trim("  hi \t\n"), "hi");
    CHECK_EQ(trim("   "), "");
    CHECK_EQ(toLower("AeRo 12"), "aero 12");
    CHECK_EQ(toUpper("ab1"), "AB1");
    CHECK_EQ(cleanText("a|b\nc", 50), "a/b c");
    CHECK_EQ(cleanText("abcdef", 3), "abc");
    CHECK(containsIgnoreCase("Gulberg III", "gulberg"));
    CHECK(!containsIgnoreCase("Lahore", "karachi"));

    std::string parts[4];
    CHECK_EQ(splitString("a|b||c", '|', parts, 4), 4);
    CHECK_EQ(parts[2], "");
    CHECK_EQ(parts[3], "c");
    CHECK_EQ(splitString("a,b,c,d,e", ',', parts, 3), 3);   // the rest stays in the last part
    CHECK_EQ(parts[2], "c,d,e");

    CHECK_EQ(urlDecode("a%20b+c%2Fd"), "a b c/d");
    CHECK_EQ(jsonStr("say \"hi\"\\<"), "\"say \\\"hi\\\"\\\\\\u003c\"");

    long long v = 0;
    CHECK(parseInt(" 42 ", v) && v == 42);
    CHECK(parseInt("-7", v) && v == -7);
    CHECK(!parseInt("4x", v));
    CHECK(!parseInt("", v));
    CHECK(!parseInt("1234567890123456", v));   // more than 15 digits
}

TEST(dates) {
    CHECK_EQ(daysFromCivil(1970, 1, 1), 0);
    CHECK_EQ(daysFromCivil(2000, 3, 1), 11017);
    // round trip for every day from 2020 to 2100
    bool ok = true;
    for (long long z = daysFromCivil(2020, 1, 1); z <= daysFromCivil(2100, 12, 31); z++) {
        int y, m, d;
        civilFromDays(z, y, m, d);
        if (daysFromCivil(y, m, d) != z) ok = false;
    }
    CHECK(ok);
    CHECK(parseDateTime("2024-02-29T10:00") >= 0);   // leap year
    CHECK_EQ(parseDateTime("2026-02-29T10:00"), -1);  // not a leap year
    CHECK_EQ(parseDateTime("2026-13-01T10:00"), -1);
    CHECK_EQ(parseDateTime("2026-01-01T24:00"), -1);
    CHECK_EQ(parseDateTime("hello"), -1);
    CHECK_EQ(formatDateTime(parseDateTime("2026-12-12T09:30")), "2026-12-12T09:30");
}

TEST(validation) {
    CHECK(validName("Abdur Rafey"));
    CHECK(!validName("R2D2"));
    CHECK(validEmail("someone@seecs.edu.pk"));
    CHECK(!validEmail("no-at-sign.pk"));
    CHECK(!validEmail("a@b"));

    std::string phone;
    CHECK(normalizePhone("0300 1234567", phone) && phone == "+923001234567");
    CHECK(normalizePhone("+92-321-4587309", phone) && phone == "+923214587309");
    CHECK(!normalizePhone("0423 1234567", phone));   // landline, not mobile

    CHECK(validPassword("aero1234"));
    CHECK(!validPassword("abcdefgh"));
    CHECK(!validPassword("a1"));

    std::string id;
    CHECK(normalizeIdNumber(ID_CNIC, "3520212345671", id) && id == "35202-1234567-1");
    CHECK(!normalizeIdNumber(ID_CNIC, "35202-123", id));
    CHECK(normalizeIdNumber(ID_PASSPORT, "ab 1234567", id) && id == "AB1234567");
    CHECK(!normalizeIdNumber(ID_PASSPORT, "ABCDEFG", id));   // needs a digit
    CHECK_EQ(maskId("35202-1234567-1"), "*****-*****67-1");
    CHECK(validHexColor("#1f3b73"));
    CHECK(!validHexColor("blue"));

    std::string raw;
    CHECK(base64Decode("aGVsbG8=", raw) && raw == "hello");
    std::string bin;
    for (int i = 0; i < 3001; i++) bin += (char)(i * 7);   // long input, every byte value
    CHECK(base64Decode(b64(bin), raw) && raw == bin);
    CHECK_EQ(randomHex(16).size(), (size_t)32);
}

TEST(sha256_vectors) {
    // FIPS 180-4 / NIST example vectors
    CHECK_EQ(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    CHECK_EQ(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    CHECK_EQ(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
             "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    CHECK_EQ(sha256Hex(std::string(1000000, 'a')),
             "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
}

// ================================================================ store =====
TEST(overlap_rule) {
    CHECK(rangesOverlap(0, 10, 5, 15));
    CHECK(rangesOverlap(0, 10, 2, 3));     // contained
    CHECK(!rangesOverlap(0, 10, 10, 20));  // back to back is allowed
    CHECK(!rangesOverlap(10, 20, 0, 10));
}

TEST(pricing) {
    freshStore();
    Car yaris = *findCarById(4);   // daily 8,500, hourly 1,200, driver 2,500/day
    long long d = parseDateTime(at(3, 0));

    Quote q = computeQuote(yaris, d + 10 * 60, d + 2 * 1440 + 10 * 60, false);   // exactly 2 days
    CHECK(q.ok && !q.hourly && q.units == 2 && q.total == 17000);

    q = computeQuote(yaris, d + 10 * 60, d + 2 * 1440 + 11 * 60, false);         // 2 days + 1 hour
    CHECK(q.ok && q.units == 3 && q.total == 25500);

    q = computeQuote(yaris, d + 9 * 60, d + 15 * 60, true);                      // 6 hours with driver
    CHECK(q.ok && q.hourly && q.units == 6);
    CHECK_EQ(q.basePrice, 7200);
    CHECK_EQ(q.driverPrice, 1878);   // ceil(2500 / 8) = 313 per hour
    CHECK_EQ(q.total, 9078);

    q = computeQuote(yaris, d + 1 * 60, d + 23 * 60, false);                     // 22 hours, capped at a day
    CHECK(q.ok && q.hourly && q.basePrice == 8500);

    CHECK(!computeQuote(yaris, d, d + 30, false).ok);              // under 1 hour
    CHECK(!computeQuote(yaris, d, d + 31 * 1440, false).ok);       // over 30 days
    CHECK(!computeQuote(yaris, d + 60, d, false).ok);              // end before start

    Car swift = *findCarById(3);   // self-drive only
    CHECK(!computeQuote(swift, d, d + 1440, true).ok);
    Car prado = *findCarById(11);  // driver only, no hourly rate
    CHECK(!computeQuote(prado, d, d + 1440, false).ok);
    q = computeQuote(prado, d + 9 * 60, d + 12 * 60, true);        // no hourly rate -> daily
    CHECK(q.ok && !q.hourly && q.total == 44000);
}

TEST(quicksort) {
    std::srand(7);
    for (int round = 0; round < 200; round++) {
        int n = round % 40;
        std::vector<double> keys(n);
        std::vector<int> idx(n);
        for (int i = 0; i < n; i++) { keys[i] = std::rand() % 10; idx[i] = i; }   // many duplicates
        quickSortByKey(idx.data(), keys.data(), 0, n - 1);
        bool sorted = true;
        for (int i = 1; i < n; i++) if (keys[idx[i - 1]] > keys[idx[i]]) sorted = false;
        std::vector<int> perm = idx;
        std::sort(perm.begin(), perm.end());
        for (int i = 0; i < n; i++) if (perm[i] != i) sorted = false;   // still a permutation
        CHECK(sorted);
    }
}

TEST(dynamic_array_growth) {
    freshStore();
    CHECK_EQ(cars.count, 20);
    CHECK_EQ(cars.capacity, 32);   // 16 -> 32 while seeding
    Car c = *findCarById(1);
    for (int i = 0; i < 100; i++) { c.id = nextCarId(); addCar(c); }
    CHECK_EQ(cars.count, 120);
    CHECK_EQ(cars.capacity, 128);
    CHECK(findCarById(120) != nullptr);
}

TEST(persistence_round_trip) {
    freshStore();
    Car* c = findCarById(7);
    c->description = "Edited | with a pipe";   // the API cleans text, this checks the file format
    c->description = cleanText(c->description, 400);
    saveCars();
    int users0 = users.count, cars0 = cars.count, bookings0 = bookings.count;
    freeStore();
    initStore(g_dir);
    CHECK_EQ(users.count, users0);
    CHECK_EQ(cars.count, cars0);
    CHECK_EQ(bookings.count, bookings0);
    CHECK_EQ(findCarById(7)->description, "Edited / with a pipe");
    CHECK_EQ(findUserByEmail("ahmed@aero.pk")->passHash, sha256Hex(findUserByEmail("ahmed@aero.pk")->salt + "aero1234"));
}

TEST(similarity) {
    freshStore();
    Car m4 = *findCarById(17);
    CHECK_EQ(similarityScore(m4, m4), 105);    // 40 + 35 + 12 + 10 + 5 + 3
    CHECK(similarityScore(m4, *findCarById(20)) > similarityScore(m4, *findCarById(1)));
}

// ================================================================== API =====
TEST(api_public_routes) {
    freshStore();
    CHECK_EQ(call("GET", "/api/health").status, 200);
    ApiResult meta = call("GET", "/api/meta");
    CHECK(has(meta.body, "\"cars\":20") && has(meta.body, "\"owners\":3"));

    ApiResult lahore = call("GET", "/api/cars?city=Lahore");
    CHECK_EQ(field(lahore.body, "count"), "8");

    // default order: cheapest first
    ApiResult all = call("GET", "/api/cars");
    CHECK_EQ(field(all.body, "count"), "20");
    CHECK(all.body.find("Alto VXR") < all.body.find("Alto VXL AGS"));

    ApiResult detail = call("GET", "/api/cars/17");
    CHECK(has(detail.body, "M4 Competition") && has(detail.body, "\"similar\":["));
    CHECK_EQ(call("GET", "/api/cars/999").status, 404);

    // a model that is booked out still produces suggestions
    ApiResult none = call("GET", "/api/cars?q=Raptor&city=Peshawar");
    CHECK(has(none.body, "isn't available"));

    CHECK_EQ(call("GET", "/api/me").status, 401);
    CHECK_EQ(call("GET", "/api/nope").status, 401);                          // private area first asks for a login
    CHECK_EQ(call("GET", "/api/nope", "", login("renter%40aero.pk")).status, 404);
}

TEST(api_register_and_login) {
    freshStore();
    std::string form = "name=Abdur+Rafey&email=rafey%40example.pk&phone=0300+7654321&city=Islamabad"
                       "&idType=cnic&idNumber=61101-1111111-1&password=secret123&acceptRules=1";
    ApiResult r = call("POST", "/api/register", form);
    CHECK_EQ(r.status, 201);
    CHECK(has(r.body, "\"idMasked\":\"*****-*****11-1\""));
    CHECK(!has(r.body, "61101-1111111-1"));     // full ID never sent back

    CHECK_EQ(call("POST", "/api/register", form).status, 409);   // same email
    CHECK_EQ(call("POST", "/api/register", "name=X").status, 400);
    std::string noRules = form.substr(0, form.find("&acceptRules"));
    CHECK_EQ(call("POST", "/api/register", noRules).status, 400);

    CHECK_EQ(call("POST", "/api/login", "login=rafey%40example.pk&password=wrong999").status, 401);
    ApiResult ok = call("POST", "/api/login", "login=03007654321&password=secret123");   // phone works too
    CHECK_EQ(ok.status, 200);
    std::string token = field(ok.body, "token");
    CHECK_EQ(token.size(), (size_t)64);
    CHECK_EQ(call("GET", "/api/me", "", token).status, 200);
    CHECK_EQ(call("POST", "/api/logout", "", token).status, 200);
    CHECK_EQ(call("GET", "/api/me", "", token).status, 401);
}

TEST(api_booking_flow) {
    freshStore();
    std::string renter = login("renter%40aero.pk");
    std::string owner = login("ahmed%40aero.pk");     // owns cars 1, 4, 8, 11, 14, 18, 19
    std::string other = login("sana%40aero.pk");
    std::string s = at(10, 10), e = at(12, 10);

    // car 8 (Kia Sportage, 16,000/day): 2 days self-drive with an offer
    ApiResult q = call("POST", "/api/quote", "carId=8&start=" + s + "&end=" + e);
    CHECK(has(q.body, "\"total\":32000") && has(q.body, "\"available\":true"));

    CHECK_EQ(call("POST", "/api/bookings", "carId=8&start=" + s + "&end=" + e, "").status, 401);
    CHECK_EQ(call("POST", "/api/bookings", "carId=8&start=" + s + "&end=" + e, owner).status, 400);  // own car
    CHECK_EQ(call("POST", "/api/bookings", "carId=8&start=" + s + "&end=" + e + "&offer=1000", renter).status, 400);

    ApiResult b1 = call("POST", "/api/bookings", "carId=8&start=" + s + "&end=" + e + "&offer=30000&payment=cash", renter);
    CHECK_EQ(b1.status, 201);
    CHECK_EQ(field(b1.body, "status"), "pending");
    CHECK(has(b1.body, "\"phone\":null"));          // no phone numbers before approval
    std::string id1 = field(b1.body, "id");

    // a second renter asks for an overlapping slot: allowed while both are pending
    ApiResult b2 = call("POST", "/api/bookings", "carId=8&start=" + at(11, 10) + "&end=" + at(13, 10), other);
    CHECK_EQ(b2.status, 201);
    std::string id2 = field(b2.body, "id");

    CHECK_EQ(call("POST", "/api/bookings/" + id1 + "/accept", "", renter).status, 403);   // renter cannot approve
    ApiResult acc = call("POST", "/api/bookings/" + id1 + "/accept", "", owner);
    CHECK_EQ(acc.status, 200);
    CHECK_EQ(field(acc.body, "status"), "confirmed");
    CHECK_EQ(field(acc.body, "finalTotal"), "30000");   // the offer was accepted
    CHECK(has(acc.body, "\"phone\":\"+923451234567\""));   // owner now sees the renter's phone

    // the clashing pending request was declined automatically
    CHECK_EQ(findBookingById(std::atoi(id2.c_str()))->status, ST_REJECTED);
    // and the slot is now closed to everybody
    CHECK_EQ(call("POST", "/api/bookings", "carId=8&start=" + at(11, 0) + "&end=" + at(11, 12), other).status, 409);
    // back to back with the confirmed trip is fine
    CHECK_EQ(call("POST", "/api/bookings", "carId=8&start=" + e + "&end=" + at(13, 10), other).status, 201);

    ApiResult stats = call("GET", "/api/owner/stats", "", owner);
    CHECK(has(stats.body, "\"confirmed\":1") && has(stats.body, "\"revenue\":30000"));

    CHECK_EQ(call("POST", "/api/bookings/" + id1 + "/cancel", "", other).status, 403);
    CHECK_EQ(call("POST", "/api/bookings/" + id1 + "/cancel", "", renter).status, 200);
    CHECK_EQ(call("POST", "/api/bookings/" + id1 + "/complete", "", owner).status, 400);
}

TEST(api_owner_listing) {
    freshStore();
    std::string owner = login("bilal%40aero.pk");
    std::string form = "brand=Honda&model=Civic+Oriel&year=2022&city=Islamabad&area=G-9&body=sedan"
                       "&color=%231f3b73&colorName=Blue&transmission=Automatic&fuel=Petrol&seats=5"
                       "&dailyRate=11000&hourlyRate=1600&driveMode=both&driverRate=2500";
    ApiResult r = call("POST", "/api/owner/cars", form, owner);
    CHECK_EQ(r.status, 201);
    std::string id = field(r.body, "id");
    CHECK_EQ(id, "21");
    CHECK_EQ(call("POST", "/api/owner/cars", "brand=Honda", owner).status, 400);

    CHECK_EQ(call("POST", "/api/owner/cars/" + id + "/toggle", "", owner).status, 200);   // hide
    CHECK_EQ(call("GET", "/api/cars/" + id).status, 404);                                // hidden from the public
    CHECK_EQ(call("GET", "/api/cars/" + id, "", owner).status, 200);                     // but not from its owner
    CHECK_EQ(call("POST", "/api/owner/cars/" + id + "/delete", "", login("sana%40aero.pk")).status, 404);
    CHECK_EQ(call("POST", "/api/owner/cars/" + id + "/delete", "", owner).status, 200);

    // an upload must really be an image, whatever it claims to be
    std::string fake = "image=data%3Aimage%2Fjpeg%3Bbase64%2CaGVsbG8%3D";   // "hello"
    CHECK_EQ(call("POST", "/api/owner/cars/3/photos", fake, owner).status, 400);
    // a real PNG signature is accepted and stored in data/uploads
    std::string pngBytes = std::string("\x89PNG\r\n\x1a\n", 8);
    for (int i = 0; i < 2000; i++) pngBytes += (char)(i * 13);   // includes '+' and '/' after encoding
    std::string png = "image=data%3Aimage%2Fpng%3Bbase64%2C";
    for (char ch : b64(pngBytes)) png += ch == '+' ? "%2B" : ch == '/' ? "%2F" : ch == '=' ? "%3D" : std::string(1, ch);
    ApiResult up = call("POST", "/api/owner/cars/3/photos", png, owner);
    CHECK_EQ(up.status, 201);
    CHECK(has(up.body, "/uploads/car3-"));
    size_t p = up.body.find("/uploads/car3-");
    std::string url = up.body.substr(p, up.body.find('"', p) - p);
    std::ifstream saved((g_dir + url).c_str(), std::ios::binary);
    std::string onDisk((std::istreambuf_iterator<char>(saved)), std::istreambuf_iterator<char>());
    CHECK(onDisk == pngBytes);   // the bytes on disk are exactly the uploaded ones
    CHECK_EQ(call("POST", "/api/owner/cars/3/photos", png, login("renter%40aero.pk")).status, 404);   // not their car
}

int main() {
    std::printf("Aero backend tests\n");
    RUN(strings);
    RUN(dates);
    RUN(validation);
    RUN(sha256_vectors);
    RUN(overlap_rule);
    RUN(pricing);
    RUN(quicksort);
    RUN(dynamic_array_growth);
    RUN(persistence_round_trip);
    RUN(similarity);
    RUN(api_public_routes);
    RUN(api_register_and_login);
    RUN(api_booking_flow);
    RUN(api_owner_listing);
    freeStore();
    std::printf("\n%d checks, %d failed\n", g_checks, g_failed);
    return g_failed == 0 ? 0 : 1;
}
