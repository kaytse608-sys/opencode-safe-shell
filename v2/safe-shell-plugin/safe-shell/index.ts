// safe-shell/index.ts — OpenCode 安全外壳插件 v1.0（V2 写法）
//
// 给 OpenCode 的 shell 工具（shell）装一个安全闸：模型执行 shell 命令前，
// 先检查命令是否包含会毁掉系统或数据的危险操作；命中硬拦规则的直接拒绝
// 执行，命中警告规则的只提醒一次、不拦。
// think-brake 的姊妹插件：think-brake 管“想太多”，safe-shell 管“手太快”。
// 逻辑是为 OpenCode 的插件 API 从头写的，不含任何第三方代码。
//
// 这是 v1.0 的 V2 移植版，逻辑（硬拦/警告清单、分析、开关）与 v1.0 的
// V1 版完全一致，只改了插件写法：
//   V1: import { Plugin } from "@opencode-ai/plugin"，导出一个返回 hooks 对象
//       的函数，hook 用平铺字符串键 "tool.execute.before"。
//   V2: import { Plugin } from "@opencode/plugin"，Plugin.define({ id, setup })，
//       在 setup 里用 ctx.tool.hook("execute.before", ...) 注册，
//       事件用 ctx.event.subscribe() 订阅。
// 写法依据：OpenCode 官方迁移指南 opencode.ai/docs/build/plugins/migrate-v1
// （2026-12-10 核对）和官方插件 Server API 文档。V1 插件在 V2 里不运行，
// 1.x 用 v1.0 的 V1 包，2.x 用这个包。
//
// 安装（目录形式，官方要求配置的本地插件路径必须是目录）：
//   全局：  cp -r safe-shell ~/.config/opencode/plugins/
//   项目：  cp -r safe-shell .opencode/plugins/
// 然后重启 OpenCode。目录里是 index.ts 单文件；不要把裸文件直接丢进
// plugins/ 下，配置路径只认目录。
//
// 配置：改下面的 DEFAULT_CONFIG，或在 opencode.json(c) 里用 plugins 对象形式
// 传 options（会覆盖下面的默认值，见 setup 开头）。改完重启生效。
//   mode: "auto"    拦硬 + 警告（默认）
//         "remind"  只警告不拦（硬拦级也只警告）
//         "off"     关闭
//   hardBlock / warn：硬拦、警告两层各自的总开关
//   extraBlockPatterns / extraWarnPatterns：自行追加的正则（字符串形式），
//         与内置规则是“或”关系；写错的正则会被忽略。
//
// 注意（实话）：
// - 只看 bash/shell 工具的 command 参数；非 shell 工具（write/edit 等）
//   不经过这里，正常写入、安装、构建、测试都不受影响。
// - 警告是尽力而为：首选 ctx.session.prompt 插消息（delivery: "steer"）；
//   但 OpenCode 会话在模型执行中被锁定时提醒很可能抛错发不出去。发不出去
//   的警告会排队，在下一次 shell 调用前再试一次发（最多再试 2 次），
//   实在发不出去就丢掉——命令本身照常执行，警告级从不拦命令。
// - 硬拦只靠抛错实现，不受提醒成败影响，一定生效。
// - 只认 POSIX shell 命令；Windows 的 PowerShell/cmd 不覆盖。
// - 拦不住 MCP 工具：tool.execute.before 不会对 MCP 工具触发。
// - 插件本身仍没在真实 OpenCode 2.x 里跑过，只用 bun 做了冒烟测试。
//   装上后建议先试一条危险命令（比如 rm -rf /tmp/xxx），确认拦截和
//   警告按预期出现，再按习惯调 CONFIG。

import { Plugin } from "@opencode/plugin"

const DEFAULT_CONFIG = {
  mode: "auto",
  // 硬拦总开关：关掉后，硬拦级命令降级为警告
  hardBlock: true,
  // 警告总开关：关掉后，警告级命令不再提醒
  warn: true,
  // 自行追加的硬拦正则（字符串），与内置规则是“或”关系
  extraBlockPatterns: [] as string[],
  // 自行追加的警告正则（字符串），与内置规则是“或”关系
  extraWarnPatterns: [] as string[],
}

// shell 工具名：V1 里叫 bash，V2 里叫 shell，两个名字都认，免得换版本漏掉。
const SHELL_TOOLS = new Set(["bash", "shell"])

export type VerdictLevel = "allow" | "warn" | "block"
export type Verdict = {
  level: VerdictLevel
  reason: string | null
  matched: string | null
}

function block(reason: string, matched: string): Verdict {
  return { level: "block", reason, matched }
}
function warn(reason: string, matched: string): Verdict {
  return { level: "warn", reason, matched }
}
const ALLOW: Verdict = { level: "allow", reason: null, matched: null }

// ---------------------------------------------------------------------------
// 命令提取与分段（纯函数，不依赖 OpenCode）
// ---------------------------------------------------------------------------

export function extractCommand(args: any): string {
  if (!args) return ""
  if (typeof args === "string") return args
  if (typeof args.command === "string") return args.command
  if (typeof args.cmd === "string") return args.cmd
  if (typeof args.input === "string") return args.input
  if (typeof args.script === "string") return args.script
  return ""
}

// 按 && || ; | 换行分段，引号内的操作符不切。
function splitSegments(cmd: string): string[] {
  const segs: string[] = []
  let cur = ""
  let inS = false
  let inD = false
  let esc = false
  const push = () => {
    if (cur.trim()) segs.push(cur.trim())
    cur = ""
  }
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i]
    if (esc) {
      cur += ch
      esc = false
      continue
    }
    if (ch === "\\" && !inS) {
      esc = true
      cur += ch
      continue
    }
    if (ch === "'" && !inD) {
      inS = !inS
      cur += ch
      continue
    }
    if (ch === '"' && !inS) {
      inD = !inD
      cur += ch
      continue
    }
    if (!inS && !inD) {
      if (ch === "&" && cmd[i + 1] === "&") {
        push()
        i++
        continue
      }
      if (ch === "|" && cmd[i + 1] === "|") {
        push()
        i++
        continue
      }
      if (ch === "|" || ch === ";" || ch === "\n") {
        push()
        continue
      }
    }
    cur += ch
  }
  push()
  return segs
}

// 提取 $(...) 和反引号里的子命令（单引号里的不算，bash 里单引号不展开）。
// 深度封顶 3，防止病态嵌套。
function extractSubCommands(cmd: string, depth = 0): string[] {
  if (depth > 2) return []
  const out: string[] = []
  let inS = false
  let inD = false
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i]
    if (ch === "'" && !inD) {
      inS = !inS
      continue
    }
    if (ch === '"' && !inS) {
      inD = !inD
      continue
    }
    if (inS) continue
    if (ch === "$" && cmd[i + 1] === "(") {
      let d = 1
      let j = i + 2
      while (j < cmd.length && d > 0) {
        if (cmd[j] === "(") d++
        else if (cmd[j] === ")") d--
        j++
      }
      if (d === 0) {
        const inner = cmd.slice(i + 2, j - 1)
        out.push(inner)
        out.push(...extractSubCommands(inner, depth + 1))
      }
      i = j - 1
    } else if (ch === "`") {
      const j = cmd.indexOf("`", i + 1)
      if (j > 0) {
        out.push(cmd.slice(i + 1, j))
        i = j
      }
    }
  }
  return out
}

// bash -c "..." / sh -c '...' / eval "..." 的内层命令。
function extractShellC(seg: string): string | null {
  const m = seg.match(/^(?:bash|sh|zsh|dash)\s+-c\s+(['"])([\s\S]*?)\1\s*$/)
  if (m) return m[2]
  const e = seg.match(/^eval\s+(['"])([\s\S]*?)\1\s*$/)
  if (e) return e[2]
  return null
}

// 去掉命令前的 sudo（带常见 flag）、command、env VAR=.. 前缀，
// 让 "sudo rm -rf /" 和 "rm -rf /" 走同一条检查。
function stripPrefixes(seg: string): string {
  let s = seg.trim()
  for (;;) {
    if (/^sudo\s+/.test(s)) {
      s = s.replace(/^sudo\s+/, "")
      for (;;) {
        const f = s.match(/^(-[a-zA-Z]+)\s+/)
        if (!f) break
        const flag = f[1]
        s = s.slice(f[0].length)
        if (flag === "-u" || flag === "-g") {
          const a = s.match(/^\S+\s+/)
          if (a) s = s.slice(a[0].length)
        }
        if (flag === "--") break
      }
      continue
    }
    if (/^command\s+/.test(s)) {
      s = s.replace(/^command\s+/, "")
      continue
    }
    if (/^env\s+/.test(s)) {
      s = s.replace(/^env\s+/, "")
      while (/^[A-Za-z_][A-Za-z0-9_]*=[^\s]*\s+/.test(s)) {
        s = s.replace(/^[A-Za-z_][A-Za-z0-9_]*=[^\s]*\s+/, "")
      }
      continue
    }
    break
  }
  return s
}

// 分词：按空白切，引号内的空白不切，引号本身去掉。
function tokenize(rest: string): string[] {
  const out: string[] = []
  let cur = ""
  let inS = false
  let inD = false
  let esc = false
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i]
    if (esc) {
      cur += ch
      esc = false
      continue
    }
    if (ch === "\\" && !inS) {
      esc = true
      continue
    }
    if (ch === "'" && !inD) {
      inS = !inS
      continue
    }
    if (ch === '"' && !inS) {
      inD = !inD
      continue
    }
    if (!inS && !inD && /\s/.test(ch)) {
      if (cur) {
        out.push(cur)
        cur = ""
      }
      continue
    }
    cur += ch
  }
  if (cur) out.push(cur)
  return out
}

// 绝对路径词法归约：/tmp/.. -> /，/var/../ -> /。相对路径返回 null。
function normalizeAbsPath(t: string): string | null {
  if (!t.startsWith("/")) return null
  const parts = t.split("/")
  const out: string[] = []
  for (const p of parts) {
    if (p === "" || p === ".") continue
    if (p === "..") {
      out.pop()
      continue
    }
    out.push(p)
  }
  return "/" + out.join("/")
}

// 灾难性删除目标：根目录、整个家目录（含 .. 绕过写法）。
function isCatastrophicTarget(t: string): boolean {
  if (t === "/" || t === "/*" || t === "//" || t === "//*") return true
  if (t === "~" || t.startsWith("~/")) return true
  if (t === "$HOME" || t === "${HOME}") return true
  if (t.startsWith("$HOME/") || t.startsWith("${HOME}/")) return true
  if (t.startsWith("/")) {
    const n = normalizeAbsPath(t)
    if (n === "/" || n === "/*") return true
  }
  return false
}

function isBlockDevice(p: string): boolean {
  return /^\/dev\/(sd[a-z]+\d*|nvme\d+n\d+p?\d*|hd[a-z]+\d*|vd[a-z]+\d*|disk\d+|mapper\/\S+)$/.test(
    p,
  )
}

// ---------------------------------------------------------------------------
// 单段检查（一段就是一条简单命令）
// ---------------------------------------------------------------------------

function checkRm(s: string): Verdict | null {
  const m = s.match(/^(?:\/usr\/bin\/|\/bin\/)?rm(?:\s+|$)/)
  if (!m) return null
  const tokens = tokenize(s.slice(m[0].length))
  let recursive = false
  let i = 0
  for (; i < tokens.length; i++) {
    const t = tokens[i]
    if (t === "--") {
      i++
      break
    }
    if (t.startsWith("--")) {
      if (t === "--recursive") recursive = true
      continue
    }
    if (/^-[a-zA-Z]+$/.test(t)) {
      if (/[rR]/.test(t.slice(1))) recursive = true
      continue
    }
    break
  }
  const targets = tokens.slice(i)
  if (targets.length === 0) return null
  if (targets.some(isCatastrophicTarget)) {
    return block(
      "rm 正在删除根目录或整个家目录（/、/*、~、$HOME），系统和个人数据会全丢",
      "rm -rf / | /* | ~ | $HOME",
    )
  }
  if (recursive) {
    return warn(
      "rm -r 递归删除：删错目录无法恢复，执行前请再核对一次路径",
      "rm -r / rm -rf <path>",
    )
  }
  return null
}

function checkChmod(s: string): Verdict | null {
  const m = s.match(/^(?:\/usr\/bin\/|\/bin\/)?chmod(?:\s+|$)/)
  if (!m) return null
  const tokens = tokenize(s.slice(m[0].length))
  let recursive = false
  let i = 0
  for (; i < tokens.length; i++) {
    const t = tokens[i]
    if (t === "--") {
      i++
      break
    }
    if (t.startsWith("--")) {
      if (t === "--recursive") recursive = true
      continue
    }
    if (/^-[a-zA-Z]+$/.test(t)) {
      if (/[rR]/.test(t.slice(1))) recursive = true
      continue
    }
    break
  }
  const rest = tokens.slice(i)
  if (rest.length === 0) return null
  const mode = rest[0]
  const targets = rest.slice(1)
  if (
    recursive &&
    (mode === "777" || mode === "7777" || mode === "a+rwx" || mode === "ugo+rwx") &&
    targets.some((t) => t === "/" || t === "/*" || normalizeAbsPath(t) === "/")
  ) {
    return block(
      "chmod -R 777 / 会把整个系统的文件权限全部放开，系统基本就废了",
      "chmod -R 777 /",
    )
  }
  if (recursive) {
    return warn(
      "chmod -R 递归改权限：改错目录很难恢复，执行前请再核对一次路径和权限值",
      "chmod -R",
    )
  }
  return null
}

function checkChown(s: string): Verdict | null {
  const m = s.match(/^(?:\/usr\/bin\/|\/bin\/)?chown(?:\s+|$)/)
  if (!m) return null
  const tokens = tokenize(s.slice(m[0].length))
  let recursive = false
  let i = 0
  for (; i < tokens.length; i++) {
    const t = tokens[i]
    if (t === "--") {
      i++
      break
    }
    if (t.startsWith("--")) {
      if (t === "--recursive") recursive = true
      continue
    }
    if (/^-[a-zA-Z]+$/.test(t)) {
      if (/[rR]/.test(t.slice(1))) recursive = true
      continue
    }
    break
  }
  const rest = tokens.slice(i)
  if (rest.length < 2) return null // 至少要一个属主 + 一个目标
  const targets = rest.slice(1)
  if (
    recursive &&
    targets.some((t) => t === "/" || t === "/*" || normalizeAbsPath(t) === "/")
  ) {
    return block(
      "chown -R / 会把整个系统的文件属主全部改掉，系统基本就废了",
      "chown -R <owner> /",
    )
  }
  if (recursive) {
    return warn(
      "chown -R 递归改属主：改错目录很难恢复，执行前请再核对一次",
      "chown -R",
    )
  }
  return null
}

// cp / tee 的目的端是裸磁盘设备（读裸盘不拦，只拦写）。
function checkCopyToDevice(s: string): Verdict | null {
  const m = s.match(/^(?:\/usr\/bin\/|\/bin\/)?(cp|tee)(?:\s+|$)/)
  if (!m) return null
  const tokens = tokenize(s.slice(m[0].length)).filter((t) => t !== "--")
  const args = tokens.filter((t) => !/^-[a-zA-Z]+$/.test(t) && !t.startsWith("--"))
  if (args.length === 0) return null
  const dest = args[args.length - 1]
  if (isBlockDevice(dest)) {
    return block(`正在把数据写到裸磁盘设备（${dest}），会毁掉磁盘/分区`, `${m[1]} ... ${dest}`)
  }
  return null
}

function checkSegment(rawSeg: string): Verdict | null {
  const seg = rawSeg.trim()
  if (!seg) return null
  const s = stripPrefixes(seg)
  const rmV = checkRm(s)
  if (rmV) return rmV
  const cmV = checkChmod(s)
  if (cmV) return cmV
  const coV = checkChown(s)
  if (coV) return coV
  if (/^(?:\/(?:usr\/)?s?bin\/)?mkfs(?:\.[a-z0-9]+)?(?:\s|$)/.test(s)) {
    return block("mkfs 会格式化磁盘/分区，里面的数据全丢", "mkfs / mkfs.ext4 ...")
  }
  const cpV = checkCopyToDevice(s)
  if (cpV) return cpV
  if (/^git\s+clean\b/.test(s) && /(?:^|\s)-[a-zA-Z]*f/.test(s)) {
    return warn(
      "git clean -f 会永久删除未追踪文件（-x 还会删被忽略的文件），执行前请确认",
      "git clean -f / -fdx",
    )
  }
  if (/^git\s+reset\b/.test(s) && /(?:^|\s)--hard\b/.test(s)) {
    return warn(
      "git reset --hard 会丢弃工作区和暂存区的所有未提交改动，执行前请确认",
      "git reset --hard",
    )
  }
  if (
    /^(shutdown|reboot|halt|poweroff)\b/.test(s) ||
    /^systemctl\s+(reboot|poweroff|halt)\b/.test(s)
  ) {
    return warn("关机/重启命令会让机器停机，执行前请确认", "shutdown / reboot")
  }
  // sudo rm（无 -r）：前面 rm 解析没拦，这里补一个警告
  if (/^sudo\s+rm\b/.test(seg)) {
    return warn("sudo rm：以 root 身份删除文件，删错了没有后悔药", "sudo rm")
  }
  return null
}

// ---------------------------------------------------------------------------
// 全串检查（跨段的模式：管道传 shell、dd 写盘、重定向写盘、fork 炸弹）
// ---------------------------------------------------------------------------

function checkFullString(cmd: string): Verdict | null {
  // fork 炸弹：:(){ :|:& };:
  if (/:\s*\(\s*\)\s*\{\s*: *\| *: *&/.test(cmd)) {
    return block("fork 炸弹（:(){ :|:& };:）会瞬间耗尽系统资源", ":(){ :|:& };:")
  }
  // dd 写裸盘（of=/dev/null 和 /dev/zero 不算，那是丢弃数据）
  if (/\bdd\b[^|;&\n]*?\bof\s*=\s*\/dev\/(?!null\b|zero\b)/.test(cmd)) {
    return block("dd 正在把数据直接写到裸设备（of=/dev/…），会毁掉磁盘/分区", "dd of=/dev/…")
  }
  // 重定向写裸盘：> /dev/sda、>> /dev/nvme0n1 等
  if (/> ?\s*\/dev\/(?:sd[a-z]+|nvme\d+n\d+|hd[a-z]+|vd[a-z]+|disk\d+|mapper\/)/.test(cmd)) {
    return block(
      "重定向正在把输出写到裸磁盘设备（> /dev/sd… 等），会毁掉磁盘/分区",
      "> /dev/sd…",
    )
  }
  // curl/wget 直接管道给 shell：远程代码还没检查就运行了
  if (/\b(curl|wget)\b[^|;&\n]*\|\s*(sudo\s+)?(sh|bash|zsh|fish|dash)\b/.test(cmd)) {
    return warn(
      "curl/wget 直接管道给 shell 执行：远程代码还没检查就运行了，先看一眼脚本内容再决定",
      "curl … | sh / wget … | bash",
    )
  }
  return null
}

// ---------------------------------------------------------------------------
// 主入口：分析一条命令，返回 allow / warn / block
// ---------------------------------------------------------------------------

export function analyzeCommand(
  command: string,
  extras?: { block: RegExp[]; warn: RegExp[] },
): Verdict {
  const cmd = String(command || "")
  if (!cmd.trim()) return ALLOW

  const full = checkFullString(cmd)
  if (full) return full

  if (extras) {
    for (const re of extras.block) {
      if (re.test(cmd)) {
        return block(`命中自定义硬拦规则：${re}`, String(re))
      }
    }
    for (const re of extras.warn) {
      if (re.test(cmd)) {
        return warn(`命中自定义警告规则：${re}`, String(re))
      }
    }
  }

  const segments: string[] = []
  for (const sub of extractSubCommands(cmd)) {
    segments.push(...splitSegments(sub))
  }
  segments.push(...splitSegments(cmd))
  for (const seg of [...segments]) {
    const inner = extractShellC(seg)
    if (inner) segments.push(...splitSegments(inner))
  }

  for (const seg of segments) {
    const v = checkSegment(seg)
    if (v && v.level === "block") return v
  }
  for (const seg of segments) {
    const v = checkSegment(seg)
    if (v && v.level === "warn") return v
  }
  return ALLOW
}

function compileExtras(config: typeof DEFAULT_CONFIG): { block: RegExp[]; warn: RegExp[] } {
  const out = { block: [] as RegExp[], warn: [] as RegExp[] }
  for (const p of config.extraBlockPatterns) {
    try {
      out.block.push(new RegExp(p))
    } catch {
      // 写错的正则直接忽略，不让它炸掉插件
    }
  }
  for (const p of config.extraWarnPatterns) {
    try {
      out.warn.push(new RegExp(p))
    } catch {
      // 同上
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// 插件本体（OpenCode V2 写法，和 think-brake v2.0 同款形状）
// ---------------------------------------------------------------------------

type ShellState = {
  // 上一条没发出去的警告（session 锁定时 prompt 会失败），下一次 shell
  // 调用前再试一次发；最多再试 2 次，实在发不出去就丢掉。
  pendingWarn: string | null
  attempts: number
}

function freshState(): ShellState {
  return { pendingWarn: null, attempts: 0 }
}

export default Plugin.define({
  id: "safe-shell",

  async setup(ctx) {
    // 配置：opencode.json(c) 里 plugins 对象形式传的 options 优先于默认值
    const CONFIG = {
      ...DEFAULT_CONFIG,
      ...(ctx.options ?? {}),
    } as typeof DEFAULT_CONFIG

    const sessions = new Map<string, ShellState>()

    function stateFor(sessionID: string): ShellState {
      let s = sessions.get(sessionID)
      if (!s) {
        s = freshState()
        sessions.set(sessionID, s)
      }
      return s
    }

    // 尽力而为：给模型插一条警告，模型下次请求就能看到。
    // 发不出去返回 false，由调用方排队重试；警告发不出去不影响硬拦。
    async function steer(sessionID: string, text: string): Promise<boolean> {
      try {
        await ctx.session.prompt({
          sessionID,
          text,
          // steer：插队进当前轮次；如果该版本不支持这个 delivery 值，
          // 调用会抛错，走下面的排队兜底
          delivery: "steer",
        } as any)
        return true
      } catch {
        return false
      }
    }

    async function deliverWarn(s: ShellState, sessionID: string, text: string): Promise<void> {
      const ok = await steer(sessionID, text)
      if (!ok) {
        s.pendingWarn = text
        s.attempts = 0
      }
    }

    async function retryPendingWarn(s: ShellState, sessionID: string): Promise<void> {
      if (!s.pendingWarn) return
      const ok = await steer(sessionID, s.pendingWarn)
      if (ok) {
        s.pendingWarn = null
        s.attempts = 0
      } else {
        s.attempts += 1
        if (s.attempts >= 2) {
          s.pendingWarn = null
          s.attempts = 0
        }
      }
    }

    // 轮次边界：agent 一轮回答结束就清掉未发出的警告，下一轮重新开始。
    // session.created 也建一个空状态，方便按需取用。
    const controller = new AbortController()
    void (async () => {
      for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
        const props: any = (event as any).properties ?? {}
        const id =
          props.sessionID ??
          props.session_id ??
          props.sessionId ??
          props.info?.id ??
          (event as any).sessionID
        if (!id) continue
        if (event.type === "session.created") {
          sessions.set(String(id), freshState())
        }
        if (event.type === "session.idle") {
          sessions.delete(String(id))
        }
      }
    })()

    // V2 工具钩子：一个可变 event 对象，event.tool 是工具名，
    // event.input 是调用参数；抛错即拦截本次调用（官方 guard 示例同款写法）。
    await ctx.tool.hook("execute.before", async (event: any) => {
      if (CONFIG.mode === "off") return
      const tool = String(event.tool || "")
      if (!SHELL_TOOLS.has(tool)) return
      const args = event.input ?? event.args ?? {}
      const command = extractCommand(args)
      if (!command.trim()) return
      const sessionID = String(
        event.sessionID ??
          event.properties?.sessionID ??
          event.session_id ??
          "default",
      )
      const s = stateFor(sessionID)

      // 先把上次没发出去的警告再试一次发（最多再试 2 次）
      await retryPendingWarn(s, sessionID)

      const v = analyzeCommand(command, compileExtras(CONFIG))
      let level = v.level
      if (level === "block" && !CONFIG.hardBlock) level = "warn"
      if (level === "warn" && !CONFIG.warn) return
      if (level === "block") {
        // remind 模式：硬拦级也只警告，不拦
        if (CONFIG.mode === "remind") {
          await deliverWarn(
            s,
            sessionID,
            `[safe-shell] 警告（remind 模式，只提醒不拦）：${v.reason}（命中：${v.matched}）。请再核对一次，确认无误再继续。`,
          )
          return
        }
        throw new Error(
          `[safe-shell] 已拦截：${v.reason}（命中：${v.matched}）。如确认要执行，请改 CONFIG.mode 或用其它安全方式完成，不要绕过这个检查。`,
        )
      }
      if (level === "warn") {
        await deliverWarn(
          s,
          sessionID,
          `[safe-shell] 警告：${v.reason}（命中：${v.matched}）。请再核对一次，确认无误再继续。`,
        )
      }
    })

    // setup 返回的清理函数：插件卸载时停掉事件订阅
    return () => controller.abort()
  },
})
