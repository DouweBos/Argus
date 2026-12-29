---
# platforms: mac, windows, linux
"argus": minor
---

Update the bundled conductor CLI to v0.37.0. Agents and terminals now always use the active conductor through `~/.argus/conductor/current`, a pin older than the bundled version is dropped, and old installs are cleaned up.
