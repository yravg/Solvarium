# 6. Frequently Asked Questions (FAQ)

### Can planners work without uploading a schedule?
**Yes.** With a local installation, planners can import a schedule, calculate the critical path and level resources without a cloud account or AI provider. The browser runs the scheduling engine on the computer. The bundled server listens on `127.0.0.1`, so other computers on the network cannot connect to it directly.

### Where does a shared project live?
An organisation workspace saves project records to its server. For a team, choose between a hosted workspace and [running the server yourself](../ops/DEPLOY.md). Before approving either option, confirm who administers access, where the database and backups reside, and who handles recovery.

### What can an AI provider see?
A cloud model can receive your prompt and the project details included in it. Owners can restrict cloud providers to an approved list. By default, Solvarium masks email addresses and phone numbers in cloud prompts, but not monetary amounts. Check the provider’s retention terms before using confidential schedules. If project text must stay on the device, use local scheduling without AI.

### How do we recover a schedule?
- **Individual planner:** Export a dated [native .slv file](03-formats-slv-p6-spider-msp.md) to a separate, approved location. Test it by importing the copy into a new project.
- **Team administrator:** The [database recovery guide](../ops/restore.md) describes daily backups, 30-day retention and weekly restore tests. Ask the operator for the last successful restore test and confirm an off-server copy exists. Installing Solvarium alone does not schedule these jobs.

### What do we need to install?
The [Windows, macOS and Linux packages](01-install-and-start.md) include the server and web app. Planners do not need Docker, Node.js, Rust, Git or WSL.

Local data folders:
- **Windows:** `%LOCALAPPDATA%\Solvarium\data`
- **macOS:** `~/Library/Application Support/Solvarium/data`
- **Linux:** `~/.local/share/solvarium/data`

Upgrading or uninstalling preserves your `data` folder unless you explicitly pass `--purge` / `-Purge`.

### Why did Windows SmartScreen or macOS Gatekeeper show a warning on first launch?
Your operating system may not recognise the publisher of a community build. Check that the package came from the [official releases](https://github.com/yravg/Solvarium/releases) and compare its SHA-256 checksum with the matching release’s `SHA256SUMS.txt`. If the checksum differs, do not run the installer. On a managed computer, ask IT to approve the package rather than bypassing a warning.

### What license is Solvarium under?
Solvarium uses a clear three-part license split:
1. **Source code:** [Apache License 2.0](../../LICENSE) — free to use, modify, and redistribute, including commercially.
2. **Brand assets:** [Solvarium Brand Assets License](../../LICENSE-BRAND.md) — covers the Solvarium name, logos, icons, mascot, and marketing assets.
3. **Third-party components:** [Third-party notices](../../THIRD-PARTY-NOTICES.md).

### Can we demonstrate Solvarium without sharing a client file?
Yes. [Open a demo project](11-open-demo-project.md) such as Riverside Depot or the MeuPredio training schedule. Use a demo for presentations and screenshots. Before sharing your screen, check the active project and close tabs that show client names, contract dates or costs.
