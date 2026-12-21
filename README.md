<p align="center">
  <img src="docs/assets/banner.svg" alt="Aero: peer-to-peer car rental with a C++17 backend" width="100%">
</p>

<h1 align="center">Aero: Peer-to-Peer Car Rental Platform</h1>

<p align="center">
  <a href="https://github.com/AbdurRafey237/peer-to-peer-car-rental-cpp/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/AbdurRafey237/peer-to-peer-car-rental-cpp/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-2f6df6"></a>
  <img alt="C++17" src="https://img.shields.io/badge/C%2B%2B-17-00599C?logo=cplusplus&logoColor=white">
  <img alt="WebAssembly" src="https://img.shields.io/badge/WebAssembly-WASI-654FF0?logo=webassembly&logoColor=white">
  <a href="https://peer-to-peer-car-rental-lime.vercel.app/"><img alt="Live demo" src="https://img.shields.io/badge/live%20demo-Vercel-000000?logo=vercel&logoColor=white"></a>
</p>

<p align="center">
  <b><a href="https://peer-to-peer-car-rental-lime.vercel.app/">Live demo</a></b> ·
  <a href="#-setup-and-run">Setup and run</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-api-reference">API</a> ·
  <a href="#-testing-and-ci">Tests</a>
</p>

---

## 📖 Overview

**Aero** is a peer-to-peer car rental marketplace for Pakistan. Car owners list the
car parked outside their home, set their own daily and hourly prices, and approve
every renter themselves. Renters search by city and exact pickup time, see a clear
price, and apply with or without a driver.

The entire backend (HTTP server, accounts, search, pricing, bookings, owner approval,
suggestions, password hashing and file storage) is written from scratch in **standard
C++17 with no third-party libraries**. The same C++ code is compiled twice: once into
a native server, and once into **WebAssembly** so the full site also runs on static
hosting such as Vercel, with the backend executing inside the visitor's browser.

## Contents

- [Overview](#-overview)
- [Highlights](#-highlights)
- [Screenshots](#-screenshots)
- [Technologies used](#-technologies-used)
- [Architecture](#-architecture)
- [Setup and run](#-setup-and-run)
- [Configuration](#-configuration)
- [Deployment](#-deployment)
- [API reference](#-api-reference)
- [How it works](#-how-it-works)
- [Testing and CI](#-testing-and-ci)
- [Project structure](#-project-structure)
- [Team](#-team)
- [Report and presentation](#-report-and-presentation)
- [License](#-license)

## ✨ Highlights

| For renters | For owners | Under the hood |
|---|---|---|
| Browse every car without an account | List a car in one form, with up to 8 photos | HTTP/1.1 server on raw POSIX sockets |
| Search by city, area, dates, body type, price, seats, gearbox, driver | Approve or decline each request | One backend, two targets: native binary and `wasm32-wasip1` |
| Daily or same-day hourly rentals, with or without a driver | Hide, edit or delete listings at any time | Clash-free booking rule enforced on every approval |
| Price offers (at least 50% of the listed price) | Dashboard with requests, trips and earnings | Salted SHA-256 written from the FIPS 180-4 spec |
| "Similar cars" when the wanted car is taken | Phone numbers shared only after approval | Crash-safe text storage (write to temp file, then rename) |
| 3D preview for cars without photos | Photo uploads checked by their real file signature | 339 automated checks, sanitizers and a reproducible WASM build in CI |

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home.jpg" alt="Home page"><p align="center"><sub>Home page</sub></p></td>
    <td width="50%"><img src="docs/screenshots/explore.jpg" alt="Search with filters"><p align="center"><sub>Search with live filters</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/car-detail.jpg" alt="Car page with instant quote"><p align="center"><sub>Car page with an instant price quote</sub></p></td>
    <td><img src="docs/screenshots/owner-dashboard.jpg" alt="Owner dashboard"><p align="center"><sub>Owner dashboard: approve or decline requests</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/car-3d.jpg" alt="Procedural 3D car"><p align="center"><sub>Procedural Three.js car when no photos exist yet</sub></p></td>
    <td><img src="docs/screenshots/dark-mode.jpg" alt="Dark mode"><p align="center"><sub>Dark mode</sub></p></td>
  </tr>
</table>

## 🧰 Technologies used

<p align="center">
  <img src="https://skillicons.dev/icons?i=cpp,wasm,js,threejs,html,css,docker,vercel,githubactions,linux&perline=10" alt="C++, WebAssembly, JavaScript, Three.js, HTML, CSS, Docker, Vercel, GitHub Actions, Linux">
</p>

| Layer | Technology |
|---|---|
| Backend | C++17, standard library only, POSIX sockets |
| Browser backend | Same C++ compiled with [wasi-sdk](https://github.com/WebAssembly/wasi-sdk) 25 to `wasm32-wasip1`, run with [browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) |
| Frontend | HTML, CSS and vanilla JavaScript modules (single page app, no framework, no build step) |
| 3D | [Three.js](https://threejs.org) r170 for the procedural car models |
| Storage | Pipe-separated text files on disk, or in IndexedDB when running as WebAssembly |
| Delivery | Make, Docker, Vercel, Render, GitHub Actions |

## 🏗 Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["Single page app<br/>HTML, CSS, JS, Three.js"]
        WASM["aero.wasm<br/>(same C++ backend)"]
        IDB[("IndexedDB")]
    end
    subgraph Server["Native server"]
        HTTP["http.cpp<br/>POSIX socket server"]
        API["api.cpp<br/>routes and rules"]
        STORE["store.cpp<br/>dynamic arrays"]
        FILES[("data/*.txt")]
    end

    UI -- "fetch /api/...<br/>(when a server answers)" --> HTTP
    HTTP --> API --> STORE --> FILES
    UI -- "aero_handle()<br/>(static hosting)" --> WASM
    WASM -- "virtual /data files" --> IDB
```

On start-up the page calls `GET /api/health`. If a C++ server answers, every request
goes to it over HTTP. If not (for example on Vercel), the page loads `aero.wasm`,
gives it a virtual `/data` folder, and calls the exported `aero_handle()` function
directly. Both paths run the exact same `api.cpp` and `store.cpp`, so behaviour is
identical. Only `http.cpp` (sockets) is swapped for `wasm_main.cpp` (exports).

## 🚀 Setup and run

### Prerequisites

- A C++17 compiler: `g++` 9+ or `clang++` 10+ (Xcode Command Line Tools on macOS)
- `make`
- Linux or macOS. On Windows, use WSL.

### Run locally

```bash
git clone https://github.com/AbdurRafey237/peer-to-peer-car-rental-cpp.git
cd peer-to-peer-car-rental-cpp
make            # builds ./aero
./aero          # serves http://localhost:8080
```

Open **http://localhost:8080** and stop the server with `Ctrl + C`.

On the first run Aero creates `data/` with 20 demo cars and these demo accounts.
The password for all of them is `aero1234`.

| Account | Role |
|---|---|
| `renter@aero.pk` | Renter (has one confirmed trip and one pending request) |
| `ahmed@aero.pk` | Owner in Lahore (has a pending request to answer) |
| `sana@aero.pk`, `bilal@aero.pk` | Owners in Islamabad and Karachi |

Delete the `data/` folder to start again from the demo data.

### Run the tests

```bash
make test       # 339 unit and API checks
make smoke      # starts the real server and checks it over HTTP
make check      # both
```

### Other targets

| Command | What it does |
|---|---|
| `make run` | Build and start the server |
| `make wasm` | Rebuild `public/wasm/aero.wasm` (set `WASI_SDK` to your wasi-sdk folder) |
| `make dist` | Package `dist/aero-<version>-<os>-<arch>.tar.gz` (binary, website, license) |
| `make install` | Install to `/usr/local` (change with `PREFIX=...`), then run `aero` |
| `make uninstall` | Remove an installed copy |
| `make clean` | Remove build output |

## ⚙ Configuration

All settings are optional environment variables.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | Port the server listens on |
| `AERO_DATA_DIR` | `./data` | Folder for users, cars, bookings, sessions and uploaded photos |
| `AERO_PUBLIC_DIR` | `./public` | Folder with the website files |

## ☁ Deployment

<details>
<summary><b>Vercel (static, backend runs in the browser)</b></summary>

1. Import this repository in Vercel.
2. Leave Root Directory empty and set Framework Preset to **Other**.
3. Deploy. `vercel.json` serves `public/` and routes every page to `index.html`.

There is no server on Vercel, so each visitor's browser runs `aero.wasm` and keeps
its own data in IndexedDB.
</details>

<details>
<summary><b>Docker (shared data for everyone)</b></summary>

```bash
docker build -t aero .
docker run -d -p 80:8080 -v aero-data:/app/data aero
```
</details>

<details>
<summary><b>Render</b></summary>

`render.yaml` is a ready blueprint. In Render choose **New → Blueprint** and pick
this repository. The health check uses `/api/health`.
</details>

<details>
<summary><b>Release archives</b></summary>

Pushing a tag such as `v1.0.0` runs the release workflow, which tests the code,
builds Linux and macOS archives with `make dist` and attaches them to a GitHub
release.
</details>

## 📡 API reference

All routes return JSON of the form `{"ok": true, ...}` or `{"ok": false, "error": "..."}`.
Logged-in routes need `Authorization: Bearer <token>`. Form fields are sent as
`application/x-www-form-urlencoded`.

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/api/health` | public | Liveness check |
| GET | `/api/meta` | public | Cities, counts and contact details |
| GET | `/api/cars` | public | Search (`city`, `q`, `body`, `min`, `max`, `seats`, `trans`, `driver`, `start`, `end`, `sort`) |
| GET | `/api/cars/{id}` | public | Car details, booked periods and similar cars |
| POST | `/api/quote` | public | Price for `carId`, `start`, `end`, `withDriver` |
| POST | `/api/register`, `/api/login` | public | Create an account or sign in, returns a session token |
| POST | `/api/logout` | renter | End the session |
| GET | `/api/me` | renter | Current user |
| POST | `/api/bookings` | renter | Request a car (optional `offer`, `payment`, `note`) |
| GET | `/api/bookings/mine` | renter | My trips, newest first |
| POST | `/api/bookings/{id}/cancel` | renter | Cancel a pending or upcoming trip |
| POST | `/api/bookings/{id}/accept`, `/reject`, `/complete` | owner | Answer a request or close a trip |
| GET | `/api/owner/cars`, `/requests`, `/stats` | owner | Listings, incoming requests and earnings |
| POST | `/api/owner/cars` | owner | List a new car |
| POST | `/api/owner/cars/{id}/update`, `/toggle`, `/delete` | owner | Edit, hide or remove a listing |
| POST | `/api/owner/cars/{id}/photos` | owner | Upload a photo (data URL), plus `/photos/delete` and `/photos/cover` |

## 🔍 How it works

**Pricing.** A rental that starts and ends on the same calendar day, on a car with an
hourly rate, costs `hours × hourly rate`, capped at one daily rate. The driver costs
`ceil(driver day rate / 8)` per hour, capped the same way. Every other rental is
charged per started 24 hours. Rentals must last 1 hour to 30 days.

**No double bookings.** Two periods `[a, b)` and `[c, d)` overlap exactly when
`a < d` and `c < b`. An owner can only accept a request if no *confirmed* booking of
that car overlaps it, and accepting automatically declines every pending request that
overlaps. So confirmed bookings of one car never overlap, and back-to-back trips are
still allowed.

**Suggestions.** When fewer than four cars match, Aero scores the other cars against
the wanted one (same body type 40, similar price up to 35, same brand 12, same city 10,
seats within one 5, same gearbox 3) and shows the best free matches.

**Storage.** Records live in dynamic arrays that double their capacity when full, and
are saved to pipe-separated text files. Every save writes a `.tmp` file first and then
renames it over the old one, so a crash never leaves a half-written file.

**Security.** Passwords are stored as `sha256(salt + password)` with a random 8-byte
salt. Session tokens are 32 random bytes. ID numbers are masked in every response,
and phone numbers are only revealed to the other party after an owner approves.
Uploads are accepted only if their first bytes are a real JPG, PNG or WEBP signature,
and static file paths containing `..` are refused.

## 🧪 Testing and CI

| Check | Where |
|---|---|
| Unit tests: strings, dates, validation, SHA-256 test vectors, pricing, quicksort, storage | `tests/test_main.cpp` |
| API tests: register, login, search, booking flow, clash rules, owner tools, uploads | `tests/test_main.cpp` |
| HTTP smoke test against the real binary | `tests/smoke.sh` |
| GCC and Clang builds with `-Werror` on Ubuntu and macOS | `.github/workflows/ci.yml` |
| AddressSanitizer and UndefinedBehaviorSanitizer run of all tests | `.github/workflows/ci.yml` |
| Rebuild `aero.wasm` and fail if it differs from the committed file | `.github/workflows/ci.yml` |
| Docker image build and health check | `.github/workflows/ci.yml` |

## 🗂 Project structure

```
src/
  models.h        structs and enums (User, Car, Booking, Session, Quote)
  store.cpp       dynamic arrays, file storage, recursive quicksort, pricing rules
  api.cpp         every /api route
  http.cpp        HTTP/1.1 server on POSIX sockets, static files
  utils.cpp       strings, dates, validation, base64
  sha256.cpp      SHA-256 (FIPS 180-4)
  main.cpp        native entry point
  wasm_main.cpp   WebAssembly entry point
public/           website: HTML, CSS, JS, photos, 3D model, aero.wasm
tests/            unit, API and smoke tests
docs/             README images
Makefile          build, test, package, install
build-wasm.sh     WebAssembly build
Dockerfile, render.yaml, vercel.json   deployment
```

## 👥 Team

| Name | Role |
|---|---|
| Abdur Rafey | Project proposal, C++ back-end design, HTTP server, booking state machine and WebAssembly port |
| Muhammad Toufik Junayed Abir | Accounts, search, similar-car suggestions, renter bookings and pricing |
| Jamiul Alam Pial | Owner tools, data storage, 3D car previews and automated tests |

Built for CS-108 Applications of Information and Communication Technologies at NUST SEECS, Islamabad.

## 📑 Report and presentation

- [Project report (PDF)](docs/report/Aero_Project_Report.pdf)
- [Presentation slides (PowerPoint)](docs/report/Aero_Presentation.pptx)

## 📄 License

Released under the [MIT License](LICENSE). Bundled libraries, fonts, the 3D model and
the demo photos keep their own licenses, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
