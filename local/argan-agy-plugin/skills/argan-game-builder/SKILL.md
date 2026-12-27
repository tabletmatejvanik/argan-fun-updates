---
name: argan-game-builder
description: >-
  Use this skill when creating, compiling, validating, or deploying WebAssembly,
  Rust, C/C++, Python, Java, .EXE, or HTML5 games for the arga(n) DEV portal using the Argan SDK.
---

# Argan Game Builder

## Workflow
1. Scaffold a new game project:
   `python3 /projekty/argan/sdk/argan-cli.py init <game-id> --lang <wasm|rust|cpp|c|python|java|exe|html5> --name "<Title>" --dir <dir>`
2. For Rust WASM games, compile to `wasm32-unknown-unknown`:
   `python3 /projekty/argan/sdk/argan-cli.py build <dir>`
3. Validate package structure & `.wasm` magic header:
   `python3 /projekty/argan/sdk/argan-cli.py validate <dir>`
4. Deploy to DEV (`/projekty/argan/frontend/dev/hry/<game-id>/`) or pack a `.zip` for DEV Admin upload:
   `python3 /projekty/argan/sdk/argan-cli.py deploy-dev <dir>`
   or `python3 /projekty/argan/sdk/argan-cli.py pack <dir>`
