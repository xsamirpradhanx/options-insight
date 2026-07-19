---
name: Python on Replit (NixOS)
description: How to properly set up Python/pip/uvicorn in the Replit NixOS environment
---

## Rule
Never use `pip` or `python3` bare commands in workflow run strings — they are not on PATH by default in NixOS.

**Why:** Replit NixOS doesn't expose system pip/python3 without installing a module first. The `installProgrammingLanguage` + `installLanguagePackages` callbacks provision everything under `.pythonlibs/`.

**How to apply:**
1. `await installProgrammingLanguage({ language: "python-3.11" })`
2. `await installLanguagePackages({ language: "python", packages: ["fastapi", "uvicorn[standard]", …] })`
3. In artifact.toml `run`, use the full absolute path:
   `/home/runner/workspace/.pythonlibs/bin/uvicorn main:app --host 0.0.0.0 --port $PORT --reload`
   with `cd /home/runner/workspace/artifacts/<dir> &&` prefix (relative `cd` paths fail).
4. No `pip install` needed in the run command after packages are pre-installed via the callback.
