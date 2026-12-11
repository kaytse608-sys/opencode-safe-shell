---
name: safe-shell
description: Block destructive shell commands before they run and warn on risky ones. Use when the agent is about to run rm -rf, mkfs, dd to a disk, chmod/chown -R, git clean/reset --hard, curl|sh, shutdown/reboot, or any chained command that could wipe data or the system.
license: MIT
compatibility: opencode
---

# Safe Shell（安全外壳）

给 shell 命令装一个安全闸：命中硬拦规则的命令绝不执行，命中警告规则的只提醒一次、不拦。think-brake 的姊妹插件：think-brake 管“想太多”，safe-shell 管“手太快”。

## 硬拦（绝不执行）

| 命令 | 为什么 |
| --- | --- |
| `rm -rf /`、`rm -rf /*` | 删整个根目录 |
| `rm -rf ~`、`rm -rf $HOME` | 删整个家目录 |
| `mkfs`、`mkfs.ext4 …` | 格式化磁盘/分区 |
| `dd … of=/dev/…` | 直接写裸设备（`of=/dev/null` 不算） |
| `> /dev/sda`、`>> /dev/nvme…` | 重定向写裸磁盘 |
| `cp … /dev/sda`、`tee /dev/sda` | 把数据写到裸磁盘 |
| `:(){ :|:& };:` | fork 炸弹，耗尽系统资源 |
| `chmod -R 777 /` | 整个系统权限放开 |
| `chown -R … /` | 整个系统属主改掉 |

上面的检查会穿透 `&&`、`||`、`;`、管道、`$(…)`、反引号、`sudo` 前缀和 `bash -c "…"`，`ls && rm -rf /`、`sudo rm -rf /`、`$(rm -rf /)` 都会被拦。`/tmp/..` 这种绕过写法也会被归约到 `/` 再拦。

## 警告（提醒一次，不拦）

| 命令 | 为什么 |
| --- | --- |
| `rm -rf <path>`、`rm -r <dir>` | 递归删除，删错无法恢复 |
| `sudo rm …` | 以 root 身份删除 |
| `git clean -f`、`git clean -fdx` | 永久删除未追踪文件 |
| `git reset --hard` | 丢弃所有未提交改动 |
| `chmod -R …`、`chown -R …` | 递归改权限/属主 |
| `curl … \| sh`、`wget … \| bash` | 远程代码还没检查就运行 |
| `shutdown`、`reboot`、`halt`、`poweroff` | 机器停机 |

警告靠插消息提醒，session 锁定时可能发不出去（会再试两次）；警告级从不拦命令，硬拦一定生效。

## 永远放行

只读命令（`ls`、`cat`、`grep`、`git status`、`pwd` 等）、安装构建测试（`npm install`、`npm run build`）、建目录（`mkdir`）、单文件删除（`rm file.txt`）、非递归改权限（`chmod 755 script.sh`）、读盘（`dd if=/dev/sda of=backup.img`）、`dd … of=/dev/null`。非 shell 工具（`write`/`edit` 等）不经过这个检查。

## 开关

- 用户说「别拦了」「放开点」→ 本会话内，警告级命令当作已确认，不再为警告反复确认；硬拦级命令插件仍会拦，要放行需改 `CONFIG.mode`。
- 用户说「拦严点」「安全点」→ 恢复默认：警告级命令执行前先向用户确认一次。
- 插件里的 `CONFIG.mode` 可设 `auto`（拦硬 + 警告）/`remind`（只警告不拦）/`off`（关闭），也可在 `opencode.json(c)` 里传 options 覆盖默认值。

## 和插件的关系

本 skill 是指令层（让模型自己对危险命令多想一步）；同名的 OpenCode 插件 `safe-shell/index.ts`（V2）或 `safe-shell.ts`（V1，v1.0）是机械层（分析命令、提醒、拦命令）。两个配合用效果最好，只装 skill 也能起作用。

## 局限（实话）

- 只看 bash/shell 工具的 `command` 参数；MCP 工具拦不住，只对内置工具生效。
- 不检查 `find -exec`、`xargs` 里嵌的命令，不解析脚本文件的内容；只认 POSIX shell，PowerShell/cmd 不覆盖。
