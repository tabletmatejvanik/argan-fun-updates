# Argan Plugin for Gemini CLI & Antigravity (AGY)

Installed at `~/.gemini/config/plugins/argan-dev/` and mirrored in `/projekty/argan/argan-agy-plugin/`.

## MCP Tools (`argan-dev`)
- `argan_list_files` — list files/dirs in `dev`, `beta`, `stable`, `backend`, `sdk`
- `argan_read_file` — return file contents (UTF-8 or base64) from any channel
- `argan_push_file` — write/push a UTF-8 or base64 file to `dev`, `beta`, or `stable`
- `argan_delete_file` — remove a single file from `dev`, `beta`, or `stable`
- `argan_promote_file` — copy/promote a file or directory across `dev` / `beta` / `stable`
- `argan_push_game` — deploy a game folder to `<channel>/hry/<id>/` and update `seznam.json`
- `argan_reload_backend` — `py_compile` `backend/app.py` and reload Gunicorn (`SIGHUP`)
- `argan_list_dev_games`, `argan_list_runtimes`, `argan_scaffold_game`, `argan_validate_game`, `argan_build_rust_wasm`
