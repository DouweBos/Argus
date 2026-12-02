---
# platforms: mac, ios, android
"argus": patch
---

A worktree a session's agent makes for one of its subagents is now listed under that session instead of as a separate session. Deleting the session also removes its subagent worktrees when their work has already landed; any with unsaved changes or unmerged commits stay, listed on their own.
