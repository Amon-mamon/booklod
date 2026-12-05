@AGENTS.md

## Claude Code specifics

- **Delegate by area:** use the `frontend`, `backend` and `security-reviewer` subagents in `.claude/agents/` (see the Agents table above). Run `security-reviewer` before calling any change that touches auth, the API, database migrations or env/config done.
- **Plugins:** the mobile app enables the Expo plugin (`book-mobile-app/.claude/settings.json`). Use it for Expo/EAS questions.
- **Scratch work** goes in the session scratchpad, not the repo.
- The root `.gitignore` ignores `*.md`. If you add a markdown file that should be tracked, add a `!path` exception for it.
