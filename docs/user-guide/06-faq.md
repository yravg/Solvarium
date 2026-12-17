# 6. Frequently Asked Questions (FAQ)

### Do I need Docker, Node.js, Rust, Git, or WSL to use Solvarium?
**No.** Every Windows, macOS, and Linux release bundles the native `solvarium-server` binary together with the prebuilt WebAssembly web app. You just install (or unzip) and open Solvarium in your browser. Docker is completely optional and only meant for teams self-hosting Solvarium on a server.

### Why does Solvarium open in my web browser?
Your browser gives Solvarium hardware-accelerated rendering, crisp typography, native PDF printing, multi-tab workflows, and WebAssembly speed — without shipping a 250 MB Chromium/Electron runtime in every installer. The local Rust server binds strictly to `127.0.0.1` on your own computer.

### Does Solvarium send my project schedules to the cloud?
**No.** When you run Solvarium locally (via `Solvarium-Setup.exe`, `Solvarium-Windows-Portable.zip`, `Solvarium-Mac.dmg`, or `install.sh`), all parsing, CPM scheduling, leveling, Monte Carlo simulation, and file storage stay 100% on your computer. No account, no telemetry, and no analytics are required.

Where local data is stored:
- **Windows:** `%LOCALAPPDATA%\Solvarium\data`
- **macOS:** `~/Library/Application Support/Solvarium/data`
- **Linux:** `~/.local/share/solvarium/data`

Upgrading or uninstalling preserves your `data` folder unless you explicitly pass `--purge` / `-Purge`.

### Why did Windows SmartScreen or macOS Gatekeeper show a warning on first launch?
Open-source community releases are currently built without paid EV Authenticode or Apple Developer ID notarization certificates. You can verify every download against the release's `SHA256SUMS.txt` file (the one-line `install.ps1` and `install.sh` installers do this automatically).
- **Windows:** Click **More info** → **Run anyway**.
- **macOS:** Right-click **Solvarium.app** → **Open** → **Open** (or **System Settings → Privacy & Security → Open Anyway**).

### What license is Solvarium under?
Solvarium uses a clear three-part license split:
1. **Source code:** [Apache License 2.0](../../LICENSE) — free to use, modify, and redistribute, including commercially.
2. **Brand assets:** [Solvarium Brand Assets License](../../LICENSE-BRAND.md) — covers the Solvarium name, logos, icons, mascot, and marketing assets.
3. **Third-party components:** [Third-party notices](../../THIRD-PARTY-NOTICES.md).

### Why are only clean-room demos and MeuPredio included in this repository?
`yravg/Solvarium` follows a strict **clean-room demo-only** policy enforced by `npm run test:clean-room-demos` and `npm run test:demo-feature-coverage`. All included demos (*Riverside Depot*, *Solvarium Bridge #1–#5*, the 8 synthetic industry suites, the 8 sample projects, and the 5 clean-room P6 `.xer` files) are authored specifically for Solvarium, alongside Enrico's own *MeuPredio 2022* training building (`DEMO-MEUPREDIO`, explicitly allowlisted). Real/client schedules and archived official third-party sample corpora are kept strictly out of the public repository in a separate private repository (`yravg/Solvarium-project`).
