# 1. Install & Start Solvarium

Solvarium runs in your regular web browser (Chrome, Edge, Safari, Firefox) with the Rust/WebAssembly scheduling engine doing the heavy lifting locally on your machine.

## Option 0: Try Instantly in Your Browser (Zero Install)

Open the live zero-install demo:

- **[https://solvarium.yraveragehub.io/demo](https://solvarium.yraveragehub.io/demo)**

No account, no download, and no installation needed. Built-in clean-room demos are ready to schedule right away.

![Solvarium browser quick-start walkthrough on clean-room Riverside Depot demo](../brand/readme/quickstart-demo.gif)

---

## Windows 10 and 11 (Recommended — Zero Docker, Zero Admin Rights)

Every Windows download bundles the native `solvarium-server.exe` and the complete WebAssembly web app. You do **not** need Docker, Node.js, Rust, Git, WSL, or Administrator privileges.

### A. Native Desktop App (`Solvarium-Desktop-Setup.exe` / `Solvarium-Desktop.msi`)

1. Download **[Solvarium-Desktop-Setup.exe](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-Setup.exe)** (NSIS installer) or **[Solvarium-Desktop.msi](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop.msi)** (MSI package).
2. Run the installer to launch Solvarium in its own native standalone desktop window backed by the local `127.0.0.1` Rust server. Checksums are published in `SHA256SUMS-desktop.txt`.

### B. Browser-Launcher Setup Wizard (`Solvarium-Setup.exe`)

1. Download **[Solvarium-Setup.exe](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Setup.exe)**.
2. Double-click `Solvarium-Setup.exe`.
   > **First-run Windows SmartScreen note:** Because open-source community releases are currently unsigned, Windows SmartScreen may show *"Windows protected your PC"*. Click **More info** → **Run anyway**. You can verify the file hash against `SHA256SUMS.txt` on the [Releases page](https://github.com/yravg/Solvarium/releases/latest).
3. Follow the wizard (installs per-user to `%LOCALAPPDATA%\Solvarium` with no UAC prompt, adds **Solvarium** and **Stop Solvarium** to your Start Menu, and optionally adds a Desktop shortcut).
4. Keep **Launch Solvarium in Browser** checked and click **Finish**. Your default browser opens to `http://127.0.0.1:33033/`.

Re-launching the **Solvarium** shortcut while it is already running simply opens a new browser tab to the active local server. Use **Stop Solvarium** in the Start Menu (or `solvarium stop` in any terminal) to shut it down cleanly.

### C. Portable ZIP (`Solvarium-Windows-Portable.zip`)

1. Download **[Solvarium-Windows-Portable.zip](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Windows-Portable.zip)** and extract it anywhere (including a USB drive).
2. Double-click **`Start Solvarium.bat`** to start the local server and open Solvarium in your browser.
3. Double-click **`Stop Solvarium.bat`** when you are finished.

### D. PowerShell One-Liner (`install.ps1`)

```powershell
irm https://raw.githubusercontent.com/yravg/Solvarium/main/install.ps1 | iex
```

This downloads the latest portable bundle, verifies its SHA-256 checksum against `SHA256SUMS.txt`, installs to `%LOCALAPPDATA%\Solvarium`, adds `solvarium` to your user `PATH`, creates Start Menu and Desktop shortcuts, and opens Solvarium in your browser.

![Solvarium Windows 10/11 install to browser launch and F9 schedule walkthrough](../brand/readme/install-windows.gif)

CLI commands available afterwards:

```powershell
solvarium start      # Start server (or open browser if already running)
solvarium status     # Show running URL and PID
solvarium stop       # Stop the local server cleanly
solvarium update     # Download and install the latest release
solvarium uninstall  # Remove Solvarium (keeps local project data by default)
```

---

## macOS (Apple Silicon)

### A. Native Desktop App (`Solvarium.app` via `Solvarium-Desktop-Mac.dmg` — Recommended)

1. Download **[Solvarium-Desktop-Mac.dmg](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-Mac.dmg)**.
2. Open the DMG and drag **Solvarium.app** into **Applications** to run Solvarium in its own dedicated Tauri 2 macOS window (backed by the bundled native Rust `solvarium-server` sidecar, WebAssembly engine, and offline `/docs/` user guide — no manual terminal server required).
3. Launch **Solvarium** from Applications or Spotlight.
   > **First-run macOS Gatekeeper note:** Because community releases are ad-hoc signed rather than Apple-notarized, macOS may say *"Solvarium cannot be opened because the developer cannot be verified"*. Right-click (or Control-click) **Solvarium.app** → **Open** → **Open** once (or in **System Settings → Privacy & Security**, click **Open Anyway**). Checksums are published in `SHA256SUMS-desktop.txt`.

To build and install `Solvarium.app` locally from source (requires Node 24, Rust 1.99+, `wasm-bindgen-cli 0.2.130`, and `tauri-cli`):

```sh
bash installer/mac/build-desktop-app.sh --install
node installer/mac/test-desktop-app.mjs --app /Applications/Solvarium.app
```

App data and `server.log` for the native desktop app live in `~/Library/Application Support/com.solvarium.desktop`.

### B. Browser-Launcher DMG (`Solvarium-Mac.dmg`)

1. Download **[Solvarium-Mac.dmg](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Mac.dmg)**.
2. Open the DMG and drag **Solvarium.app** into **Applications**.
3. Launch **Solvarium** from Applications.
   > **First-run macOS Gatekeeper note:** Because community releases are ad-hoc signed rather than Apple-notarized, macOS may say *"Solvarium cannot be opened because the developer cannot be verified"*. Right-click (or Control-click) **Solvarium.app** → **Open** → **Open** once (or in **System Settings → Privacy & Security**, click **Open Anyway**).
4. Solvarium starts its local server on `http://127.0.0.1:33033/` and opens your default browser automatically.

To stop the local server, open **Stop Solvarium.command** from the DMG or run `solvarium stop` if you also installed the CLI.

### C. Terminal One-Liner (`install.sh`)

```sh
curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh
```

![Solvarium macOS install to local server launch and F9 schedule walkthrough](../brand/readme/install-mac.gif)

---

## Linux (x86_64)

### A. Native Desktop App (`Solvarium-Desktop-x86_64.AppImage` / `Solvarium-Desktop-amd64.deb`)

- **AppImage:** Download **[Solvarium-Desktop-x86_64.AppImage](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-x86_64.AppImage)**, mark it executable (`chmod +x Solvarium-Desktop-x86_64.AppImage`), and launch.
- **Debian / Ubuntu `.deb`:** Download **[Solvarium-Desktop-amd64.deb](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-Desktop-amd64.deb)** and install with `sudo apt install ./Solvarium-Desktop-amd64.deb`.

### B. Browser-Launcher AppImage (`Solvarium-x86_64.AppImage`)

Download **[Solvarium-x86_64.AppImage](https://github.com/yravg/Solvarium/releases/latest/download/Solvarium-x86_64.AppImage)** and run:

```sh
chmod +x Solvarium-x86_64.AppImage
./Solvarium-x86_64.AppImage
```

Starts the bundled local Rust server on `127.0.0.1:33033` and opens Solvarium in your default browser (press `Ctrl+C` to stop cleanly).

### C. Terminal One-Liner (`install.sh`) & Archive (`Solvarium-Linux-x86_64.tar.gz`)

```sh
curl -fsSL https://raw.githubusercontent.com/yravg/Solvarium/main/install.sh | sh
```

This verifies the SHA-256 checksum of `Solvarium-Linux-x86_64.tar.gz`, installs to `~/.local/share/solvarium/app`, links `~/.local/bin/solvarium`, starts the local server on `127.0.0.1:33033` (or the next free port), and opens your default browser.

Manage it any time with:

```sh
solvarium start | stop | status | open | update | uninstall
```

---

## How the Zero-Docker Launcher Works

```mermaid
sequenceDiagram
    participant User
    participant Launcher as Solvarium Launcher
    participant Server as solvarium-server (Rust)
    participant Browser as Default Browser (WASM)

    User->>Launcher: Double-click Solvarium (or `solvarium start`)
    Launcher->>Launcher: Check PID & port (default 127.0.0.1:33033)
    alt Already running
        Launcher->>Browser: Open http://127.0.0.1:<port>/
    else Not running
        Launcher->>Server: Start `solvarium-server --dist dist/`
        Launcher->>Server: Poll GET /healthz until HTTP 200
        Launcher->>Browser: Open http://127.0.0.1:<port>/
    end
    Browser->>Server: Load app + solvarium_wasm.wasm
    Browser->>Browser: Run CPM, Leveling, Risk & I/O locally in WASM
```

- **Loopback only:** The local server binds exclusively to `127.0.0.1` (never exposed to your LAN or the internet).
- **Automatic port selection:** Uses `33033` by default, or automatically picks the next free local port if `33033` is busy. Set `SOLVARIUM_PORT` to pin a specific port.
- **Persistent local data:** Your local projects and settings are stored in your user profile (`%LOCALAPPDATA%\Solvarium\data` on Windows, `~/Library/Application Support/Solvarium/data` on macOS, `~/.local/share/solvarium/data` on Linux) and survive upgrades.

---

## Optional: Docker (For Server Self-Hosters)

If you want to host Solvarium on a team server or homelab:

```sh
docker run -d --name solvarium -p 33033:33033 ghcr.io/yravg/solvarium:latest
```

Then open `http://localhost:33033/`. See [docs/ops/DEPLOY.md](../ops/DEPLOY.md) for reverse-proxy (Caddy/TLS) and persistent-volume configuration.
