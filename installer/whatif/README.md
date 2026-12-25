# Solvarium What-If

One private process per document, not the Solvarium account server. End users need a default web browser, not Node, Rust, a network connection, administrator privileges or a background service. Build from **trusted** Vite output containing the What-If page and the pinned GridCraft editor. Rebuild the executable when the page changes.

## Build from this directory

Use current stable Rust (edition 2024) and Cargo. `Cargo.lock` is pinned; `CARGO_NET_OFFLINE=true` works with a populated Cargo cache. Use a fresh output directory, outside `dist`. The scripts never install or register the results. Node 24 is only for regression tests.

```sh
# macOS, Xcode command-line tools, host architecture
./build-mac.sh /absolute/path/to/app/dist /absolute/output
node test-native.mjs '/absolute/output/Solvarium What-If.app/Contents/MacOS/solv-whatif' /absolute/path/to/app/dist

# Optional Windows x64 cross-build on macOS with preconfigured cargo-xwin,
# x86_64-pc-windows-msvc target, LLVM/lld and a licensed Windows SDK/CRT
./build-windows.sh /absolute/path/to/app/dist /absolute/output
```

On Windows x64 with Rust MSVC and Visual Studio C++ Build Tools:

```powershell
.\build-windows.ps1 -Dist C:\solvarium\app\dist -Out C:\viewer-output
node .\test-native.mjs 'C:\viewer-output\Solvarium What-If\Solvarium What-If.exe' C:\solvarium\app\dist
```

- **Finder:** move the `.app` to the user's Applications folder. Choose **Open With > Solvarium What-If**, or launch it to pick a file. The bundle declares an alternate viewer, not a default handler. The local build is ad-hoc signed and verified, not notarized. Use normal Developer ID signing and notarization for distribution. Do not bypass Gatekeeper. Remove the app to uninstall.
- **Explorer:** keep the portable folder in its final location. Drag a file onto the `.exe`, or opt in to the per-user context menu by running `.\Explorer.ps1 -Action Add` from that folder. On Windows 11 look under **Show more options**. Before moving/deleting the folder run `.\Explorer.ps1 -Action Remove`. Only the `SolvariumWhatIf` verb under `HKCU\Software\Classes\SystemFileAssociations\.<extension>\shell` is managed. No default file association changes, shell interpreter or policy changes. Observe normal local signing and script execution policies.

## Protocol and limits

Pass exactly one local regular file by direct argument (use an absolute path). Extensions: `.xlsx`, `.xlsm`, `.xer`, `.slv`, `.csv`, `.xml`, `.p6xml`, case insensitive. A bounded read-only snapshot of up to 50 MiB is taken before listening. No selected directory is served. The helper neither parses nor runs the file. Parsing and content validation belong to the page.

`build.rs` embeds allowlisted assets from `index.html`, `favicon.svg`, `assets/`, `fonts/` and `gridcraft/` only. There is no runtime HTTP-to-filesystem translation or API proxy. The frame permits GridCraft's inline module and WASM; the parent permits same-origin JS and WASM. Both restrict outbound connections, disable caching and omit referrers.

A fresh OS-generated 256-bit token is placed in the fragment of `http://127.0.0.1:PORT/?whatif=1#open=TOKEN`. The page should remove the fragment immediately with `history.replaceState`, never log the URL, and issue one bodyless same-origin `POST /__solv_open` with `X-Solvarium-Open: TOKEN`. The response is raw bytes with `X-Solvarium-Name` containing the percent-encoded UTF-8 basename. Exact Host and Origin are required for POST, no CORS; replay returns 410. Unclaimed launches expire in 120 seconds. After delivery, assets remain available for one hour, then the helper exits. Reopen the original for another session.

## Private automated testing

`./smoke-mac.sh` builds a disposable synthetic dist and exercises the signed helper without UI or installation. `test-native.mjs HELPER DIST` instead checks an existing bundle against its input assets. The tests launch synthetic files, not the actual UI. They include concurrent redemption, spoofed requests, full-sized and oversized files, source immutability, no output, and both timers. CLI exit codes: 2 invalid source, 1 startup failure, 0 normal timeout.

For a browser harness spawn the **helper directly**, not the Finder wrapper. Set `SOLVARIUM_WHATIF_TEST_URL_FILE` in that child only, to an absolute nonexistent path in a new private temporary directory (Unix owner-only `0700`, Windows private user ACL). This replaces browser dispatch with exclusive URL file creation (`0600` on Unix). Wait for the complete line, read it in memory, unlink it immediately, and navigate without recording URLs, headers, traces or screenshots of the address bar. Kill the child and clean the private directory in `finally`. Only in this mode, `SOLVARIUM_WHATIF_TEST_TTL_SECS` (1 to 120) can shorten both timers. Never set these variables globally.

## Optional Finder Quick Action

Put the signed app in `~/Applications/Solvarium What-If.app`. From this directory, `swift FinderAction.swift "$HOME/Library/Services"` creates **Open in Solvarium What-If** without replacing an existing action. It uses only Apple's **Open Finder Items** action, with the installed app's absolute path and matching document types, restricted to Finder. No shell or agent instruction is stored inside the workflow. The action can appear in **Quick Actions** or **Services**, depending on macOS settings. To uninstall, remove only `~/Library/Services/Open in Solvarium What-If.workflow`. A fresh temporary output folder tests generation without installation. Run `plutil -lint` on the two files in `Contents` and check `actions.0.action.ActionParameters.appPath` in `document.wflow`. Verify the Finder menu in a logged-in GUI session, separately from the static bundle checks.
