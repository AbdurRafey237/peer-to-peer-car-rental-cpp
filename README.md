# Aero — Peer-to-Peer Car Rental System

CS-110 Fundamentals of Computer Programming (C++), NUST, Fall 2026
Team: Md Toufik Junayed Abir (624156) · Jamiul Alam Pial (624155)

Aero is a website for renting private cars in Pakistan. The backend is written entirely in C++. It handles the web server, accounts, search, pricing, bookings, owner approval, suggestions and file storage. The frontend is HTML, CSS and JavaScript with Three.js.

## Run it locally (Mac / Linux)

```bash
xcode-select --install   # Mac only, first time: installs the C++ compiler
cd aero
make                     # builds ./aero
./aero                   # starts the server
```

Open **http://localhost:8080**. Stop the server with `Ctrl + C`.

On the first run, Aero creates `data/` with 20 demo cars. It also creates these demo accounts, all with the password `aero1234`:

| Account | Role |
|---|---|
| `renter@aero.pk` | Renter |
| `ahmed@aero.pk`, `sana@aero.pk`, `bilal@aero.pk` | Car owners |

To reset everything, delete the `data/` folder.

Optional settings: `PORT` (8080), `AERO_DATA_DIR` (`./data`), `AERO_PUBLIC_DIR` (`./public`).

## Deploy on Vercel

Push this folder to the GitHub repository linked to your Vercel project. `vercel.json` serves `public/`. Leave Root Directory empty and set Framework Preset to **Other**.

On Vercel there is no server, so the same C++ backend runs inside the browser as WebAssembly (`public/wasm/aero.wasm`). Each browser keeps its own data.

To rebuild the `.wasm` after changing `src/`, install wasi-sdk and run `./build-wasm.sh`.

## Deploy with the C++ server (shared data)

```bash
docker build -t aero .
docker run -d -p 80:8080 -v aero-data:/app/data aero
```

`render.yaml` is included for Render (New → Blueprint).

## Project layout

```
src/            C++ backend
  models.h        structs and enums (User, Car, Booking, ...)
  store.cpp       dynamic arrays, file storage, recursive quicksort, pricing
  api.cpp         all /api routes
  http.cpp        HTTP server (POSIX sockets)
  utils.cpp       strings, dates, validation
  sha256.cpp      password hashing
  main.cpp        server entry point
  wasm_main.cpp   WebAssembly entry point (Vercel)
public/         website (HTML, CSS, JS, car photos, 3D model, aero.wasm)
Makefile        native build
build-wasm.sh   WebAssembly build
vercel.json     Vercel settings
Dockerfile, render.yaml   server deployment
```

## Course topics used

Structs and enums (`models.h`), dynamic arrays with `new[]`/`delete[]` and pointers (`store.cpp`), recursion (quicksort, date maths), strings and validation (`utils.cpp`), and file handling (`data/*.txt`, saved safely through a temp file).

Contact: jamiulalampial@gmail.com
