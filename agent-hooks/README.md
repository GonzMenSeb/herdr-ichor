# Agent hooks

Herdr knows what an agent is doing when the agent reports it: working, done, needs you, error. Claude Code, Codex, Antigravity and Kiro report it themselves, so they need nothing.

Cursor Agent, Gemini CLI and Hermes don't. `herdr-status` reports for them from their own hooks. It does nothing outside Herdr, never blocks the agent, and always exits 0.

| Agent | What it reports |
|---|---|
| Cursor | Idle, working, done, errors. Not needs-you: Cursor has no hook for its approval prompt. |
| Gemini | Idle, working, done, needs you (approval or a question). Needs-you stays on while a tool you approved runs, and after you decline one, until your next prompt: Gemini has no hook for those moments. |
| Hermes | Working, done, errors, needs you (approval or a question). |

## Install

```sh
mkdir -p ~/.config/herdr-app/agent-hooks
cp herdr-status ~/.config/herdr-app/agent-hooks/
chmod +x ~/.config/herdr-app/agent-hooks/herdr-status
```

Then add the hooks below to each agent's config, next to what is already there.

### Cursor: `~/.cursor/hooks.json`

Use this file, not a project one or `~/.claude/settings.json`: Cursor's terminal app fires `beforeSubmitPrompt` and `stop` only from it.

```json
{
  "version": 1,
  "hooks": {
    "sessionStart": [{ "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status cursor sessionStart", "timeout": 5 }],
    "beforeSubmitPrompt": [{ "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status cursor beforeSubmitPrompt", "timeout": 5 }],
    "postToolUse": [{ "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status cursor postToolUse", "timeout": 5 }],
    "stop": [{ "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status cursor stop", "timeout": 5 }],
    "sessionEnd": [{ "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status cursor sessionEnd", "timeout": 5 }]
  }
}
```

### Gemini: `~/.gemini/settings.json`

Gemini runs hooks only in folders you trust.

```json
{
  "hooks": {
    "SessionStart": [{ "hooks": [{ "type": "command", "name": "herdr-status", "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status gemini SessionStart", "timeout": 5000 }] }],
    "BeforeAgent": [{ "hooks": [{ "type": "command", "name": "herdr-status", "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status gemini BeforeAgent", "timeout": 5000 }] }],
    "AfterTool": [{ "hooks": [{ "type": "command", "name": "herdr-status", "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status gemini AfterTool", "timeout": 5000 }] }],
    "Notification": [{ "hooks": [{ "type": "command", "name": "herdr-status", "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status gemini Notification", "timeout": 5000 }] }],
    "AfterAgent": [{ "hooks": [{ "type": "command", "name": "herdr-status", "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status gemini AfterAgent", "timeout": 5000 }] }],
    "SessionEnd": [{ "hooks": [{ "type": "command", "name": "herdr-status", "command": "$HOME/.config/herdr-app/agent-hooks/herdr-status gemini SessionEnd", "timeout": 5000 }] }]
  }
}
```

### Hermes: `~/.hermes/config.yaml`

Hermes asks once for each hook before it runs it. Run `hermes --cli` once and answer the six prompts; Hermes silently skips hooks you haven't approved. Check with `hermes hooks list`.

```yaml
hooks:
  pre_llm_call:
    - command: ~/.config/herdr-app/agent-hooks/herdr-status hermes pre_llm_call
      timeout: 5
  pre_approval_request:
    - command: ~/.config/herdr-app/agent-hooks/herdr-status hermes pre_approval_request
      timeout: 5
  post_approval_response:
    - command: ~/.config/herdr-app/agent-hooks/herdr-status hermes post_approval_response
      timeout: 5
  pre_tool_call:
    - matcher: clarify
      command: ~/.config/herdr-app/agent-hooks/herdr-status hermes pre_tool_call
      timeout: 5
  post_tool_call:
    - matcher: clarify
      command: ~/.config/herdr-app/agent-hooks/herdr-status hermes post_tool_call
      timeout: 5
  on_session_end:
    - command: ~/.config/herdr-app/agent-hooks/herdr-status hermes on_session_end
      timeout: 5
```
