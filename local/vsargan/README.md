# VSArgan — Custom VSCodium + Server Sync (1 GiB limit) + AI CLI

Kompletní sada pro práci s `argan.fun` v customizovaném **VSCodium** (lokálně i ve webovém prohlížeči přes `code-server`) s **1 GiB (`1 073 741 824 B`)** resumable chunked uploadem, ochranou proti path traversal, SHA-256 kontrolou a **AI-first CLI / stdio MCP serverem**.

## Struktura projektu
- `branding/` — logo `vsargan-logo.svg`, `settings.json`, `keybindings.json`, `product.json.patch`, `vsargan.code-workspace`, `vsargan.desktop`
- `extension/` — VSCodium rozšíření `vsargan.vsargan-sync` (true-black `#000000` neon téma **VSArgan Neon**, stromový prohlížeč `dev`/`beta`/`stable`/`backend`/`sdk`, push/promote/delete/reload, 1 GiB chunked upload s progress barem, SecretStorage)
- `cli/` — zero-dependency Python 3 AI CLI `vsargan` (`--json`, `ai-schema`, `mcp-stdio`, `upload`, `sync [--watch]`, `diff`, `promote`, `rm`, `reload`, `ide`)
- `server/` — `vsargan_sync_server.py` (streamovaný 1 GiB daemon bez `pgrep`), `Dockerfile.vsargan-web`, `docker-compose.yml`, `nginx-vsargan.conf.example` (pouze šablona, nikdy neupravuje `/etc/nginx`), `vsargan-sync.service.example`, `install-server.sh`
- `scripts/` — `install-local.sh`, `launch-vsargan.sh`
- `tests/` — `test_vsargan.py` (end-to-end testy)

## 1. Lokální instalace a spuštění VSCodium (VSArgan)
```bash
bash /home/mates/Projekty/vsargan/scripts/install-local.sh
vsargan ide
```
Tím se nainstaluje:
- CLI `~/.local/bin/vsargan`
- izolovaný VSCodium profil `~/.config/vsargan-ide` s tématem **VSArgan Neon** a rozšířením `vsargan-sync`
- zástupce `~/.local/share/applications/vsargan.desktop`

## 2. Nasazení serverové části (na `argan.fun` hostu)
Protože Remote MCP neumí zapisovat do `/etc/nginx` ani spouštět démony, spusť na serveru:
```bash
bash server/install-server.sh
# Docker varianta (Web VSCodium + 1 GiB Sync API):
cd server && VSARGAN_WEB_PASSWORD='SILNE_HESLO' docker compose up -d --build
```
Pro reverse proxy můžeš ručně přenést nastavení z `server/nginx-vsargan.conf.example` (`client_max_body_size 1024M;`, `proxy_request_buffering off;`, WebSocket upgrade).

## 3. Propojení lokálního CLI & VSCodium
**S VSArgan Sync Serverem (plný 1 GiB limit + volitelně `backend` s `--allow-backend`):**
```bash
vsargan config init --sync-url https://vs.argan.fun --token "<TOKEN_Z_SERVERU>"
vsargan status --json
vsargan upload dev ./velky-balik.zip uploads/velky-balik.zip --chunk-mb 8
```
**Ihned bez serverového setupu (přes existující Argan Remote MCP pro `dev`/`beta`/`stable`):**
```bash
vsargan config init --mcp-url https://argan.fun/api/mcp --mcp-token "<MCP_TOKEN>"
vsargan ls dev --json
```
*(Pozn.: v MCP režimu jsou velké soubory >12 MiB a zápis do `backend` omezeny limitem Remote MCP.)*

## 4. Použití pro AI agenty (stdio MCP)
Do `mcp_config.json` (Gemini CLI / Antigravity / Claude Desktop / Cursor) přidej:
```json
{
  "mcpServers": {
    "vsargan": {
      "command": "vsargan",
      "args": ["--mcp-stdio"]
    }
  }
}
```
Nebo použij CLI přímo se strukturovaným výstupem `--json`:
- `vsargan ai-schema`
- `vsargan status --json`
- `vsargan sync ./workspace --channel dev --dry-run --json`
- `vsargan diff dev stable index.html --json`

## Bezpečnostní vlastnosti
- Žádné hardcoded tokeny (ukládání do `~/.config/vsargan/config.json` s právy `0600` nebo VSCodium `SecretStorage`).
- Stříktně vynucený limit **1 GiB (`1 073 741 824 B`)** při `init`, na každém chunku i při kompletaci (HTTP `413`).
- `hmac.compare_digest` pro Bearer token, ochrana proti `../` a symlink escape, blokace přepisu `*.db`, `*.sqlite*`, `mcp_secret.key`, `.env`.
- Atomický `os.replace()` po verifikaci `SHA-256`.
