---
# platforms: windows
"argus": patch
---

Deleting a session on Windows waits for its language servers to exit, so the worktree folder can be removed.
