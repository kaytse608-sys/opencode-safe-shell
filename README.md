# opencode-safe-shell

A safety gate for OpenCode's shell tool. Before a shell command runs, the plugin inspects it for operations that could wipe the system or your data. Commands that match the hard-block list are refused outright; commands that match the warn list trigger a one-time warning and still run.

The sibling of [think-brake](https://github.com/kaytse608-sys/opencode-think-brake): think-brake stops the agent from *thinking too much*; safe-shell stops it from *moving too fast*. Written from scratch for OpenCode's plugin API. **It contains no third-party code.**

> ⚠️ **Not yet tested in real OpenCode.** Both versions were verified against OpenCode's official docs and smoke-tested with bun (see [Verification](#verification)), but neither has run inside a real OpenCode session yet. After installing, try a dangerous command first (e.g. `rm -rf /tmp/xxx`) and check that the block and the warning behave as described, then tune `CONFIG` to taste.

## Pick your version

| Your OpenCode | Use | Plugin form |
| --- | --- | --- |
| 1.x | `v1/` (v1.0) | Single file `safe-shell.ts`, V1 plugin API (`@opencode-ai/plugin`) |
| 2.x | `v2/` (v1.0) | Directory `safe-shell/index.ts`, V2 plugin API (`@opencode/plugin`) |

**V1 plugins do not run in OpenCode 2.x** (per the official migration guide), and v2.0 does not run in 1.x. Check with `opencode --version` first. The two versions have **identical logic** — same block/warn lists, same analysis, same switches; only the plugin wiring differs.

## What it blocks

Hard block — refused, never runs. The check sees through `&&`, `||`, `;`, pipes, `$(...)`, backticks, `sudo` prefixes, and `bash -c "..."`, so `ls && rm -rf /`, `sudo rm -rf /`, and `$(rm -rf /)` are all blocked. `..` evasions such as `/tmp/..` are normalized to `/` first.

| Command | Why |
| --- | --- |
| `rm -rf /`, `rm -rf /*` | Deletes the whole root filesystem |
| `rm -rf ~`, `rm -rf $HOME` | Deletes the whole home directory |
| `mkfs`, `mkfs.ext4 …` | Formats a disk / partition |
| `dd … of=/dev/…` | Writes raw data to a device (`of=/dev/null` is fine) |
| `> /dev/sda`, `>> /dev/nvme…` | Redirects output to a raw disk |
| `cp … /dev/sda`, `tee /dev/sda` | Writes data to a raw disk |
| `:(){ :|:& };:` | Fork bomb, exhausts system resources |
| `chmod -R 777 /` | Opens up permissions on the whole system |
| `chown -R … /` | Changes ownership of the whole system |

## What it warns about

Warn — one warning message, the command still runs.

| Command | Why |
| --- | --- |
| `rm -rf <path>`, `rm -r <dir>` | Recursive delete, no undo |
| `sudo rm …` | Deleting as root |
| `git clean -f`, `git clean -fdx` | Permanently deletes untracked files |
| `git reset --hard` | Discards all uncommitted changes |
| `chmod -R …`, `chown -R …` | Recursive permission / ownership changes |
| `curl … \| sh`, `wget … \| bash` | Remote code runs before you have read it |
| `shutdown`, `reboot`, `halt`, `poweroff` | The machine goes down |

## What always passes

Read-only commands (`ls`, `cat`, `grep`, `git status`, `pwd`, …), installs / builds / tests (`npm install`, `npm run build`), `mkdir`, single-file deletes (`rm file.txt`), non-recursive permission changes (`chmod 755 script.sh`), disk reads (`dd if=/dev/sda of=backup.img`), `dd … of=/dev/null`. Non-shell tools (`write`, `edit`, …) never go through this check.

## Install

### Plugin (mechanical layer)

```bash
# v1 — OpenCode 1.x, global (all projects):
cp v1/safe-shell-plugin/safe-shell.ts ~/.config/opencode/plugins/

# v2 — OpenCode 2.x, global (all projects):
cp -r v2/safe-shell-plugin/safe-shell ~/.config/opencode/plugins/

# or per-project, replace ~/.config/opencode with .opencode
```

Restart OpenCode to take effect. v1 is a single file; v2 **must be a directory** (`~/.config/opencode/plugins/safe-shell/index.ts`) — the official docs say a configured local plugin path must be a directory, a bare file is skipped.

### Skill (instruction layer)

```bash
# global:
cp -r v1/safe-shell-skill ~/.config/opencode/skills/safe-shell
# (v2 skill is identical except for the plugin filename it references)

# or per-project:
cp -r v1/safe-shell-skill .opencode/skills/safe-shell
```

After restarting OpenCode, the model loads it automatically in relevant situations. The skill alone works too, but it works best together with the plugin.

## Config

Edit `CONFIG` at the top of the plugin file (v1) or `DEFAULT_CONFIG` (v2), restart to take effect:

```ts
const CONFIG = {
  mode: "auto",               // auto: block hard + warn | remind: warn only, never block | off: disabled
  hardBlock: true,            // master switch for the hard-block layer (off demotes blocks to warns)
  warn: true,                 // master switch for the warn layer
  extraBlockPatterns: [],     // extra block regexes (strings), OR-ed with the built-in rules
  extraWarnPatterns: [],      // extra warn regexes (strings), OR-ed with the built-in rules
}
```

v2 can also take options from `opencode.json(c)`, which override the file defaults:

```jsonc
{
  "plugins": [
    {
      "package": "./plugins/safe-shell",
      "options": { "mode": "remind" }
    }
  ]
}
```

Natural-language switches (skill layer): saying “别拦了” / “放开点” tells the model to treat warn-level commands as already confirmed for the session (the plugin's hard gate still blocks); saying “拦严点” / “安全点” restores the default — confirm with the user before running a warn-level command.

## Verification

- v1.0 was checked against OpenCode's official migration guide (`opencode.ai/docs/build/plugins/migrate-v1`) and the plugin Server API docs: V1 flat string key `"tool.execute.before"` receiving `(input, output)` (`input.tool` / `input.sessionID`, `output.args.command`), throwing an error blocks the call; V2 `Plugin.define` + stable `id` + `ctx.tool.hook("execute.before")` receiving a single mutable event (`event.tool` / `event.input`), `ctx.event.subscribe()` for `session.idle`, `ctx.session.prompt({ sessionID, text, delivery })`, directory-form install. The bash tool's argument is `command` (`bash({ command, timeout?, workdir? })`).
- **120 bun tests, all passing** (bun 1.4.4): 95 analyzer tests (every hard-block case including chained / `sudo` / `$(…)` / backtick / `bash -c` variants, every warn case, and allowed cases such as `ls`, `git status`, `npm install`, `mkdir`, `echo`, single-file `rm`, disk reads, and `of=/dev/null`) plus 25 hook tests (block throws, warn does not throw, allow passes with no prompt, non-shell tools ignored, `remind`/`off` modes, failed-prompt queue-and-retry, `session.idle` clearing the queue, block still throwing when prompt delivery fails).
- The plugin itself has **not** been run inside a real OpenCode session yet. To check it loaded: start OpenCode and look for plugin load errors in the log; then run `rm -rf /tmp/xxx` — it should be blocked with a `[safe-shell] 已拦截` error. If nothing happens, check the file is under `plugins/` (plural), that you restarted, and that `opencode --version` matches the package you installed.

## Limitations (honest)

- Only inspects the `command` argument of the `bash`/`shell` tool. MCP tools do not trigger `tool.execute.before`, so they cannot be blocked. `write`/`edit` and other non-shell tools are untouched by design.
- Does not inspect commands nested inside `find -exec` / `xargs` payloads, and does not read script files — only the command string itself.
- Warnings are best-effort: the steer message is inserted via `session.prompt`, which often fails while the session is locked mid-turn. A failed warning is retried on the next shell call (up to 2 more attempts) and then dropped — the command still runs. Hard blocks do not depend on the warning channel and always work.
- POSIX shell only; Windows PowerShell / `cmd.exe` are not covered.
