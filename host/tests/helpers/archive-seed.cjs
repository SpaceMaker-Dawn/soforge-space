// 1093 第四批必修#2（DEF-21 / DEF-23）取证夹具：造一份「上一次运行被硬杀」的真孤儿 WAL 现场。
//
// 用法（由 host/tests/main/startup-notice.test.ts 以子进程方式调用）：
//   node host/tests/helpers/archive-seed.cjs <dataDir> <userVersion> <wal|plain>
//
// 为什么必须是**子进程 + SIGKILL**：同进程持句柄的夹具会让 SQLite 在最后一个连接关闭时
// 自动 checkpoint 并删掉 `-wal`/`-shm`，也就复刻不出「上次运行没干净退出」的磁盘形状；
// 第十二批真机演练更进一步：真孤儿现场里 `-shm` 会在只读探测期被回写（这正是 DEF-21 的实测面）。
// 所以这里刻意**不 close、不 checkpoint**，写完就停在事件循环里等父进程硬杀。
const { DatabaseSync } = require('node:sqlite')
const { join } = require('node:path')

const [dir, versionRaw, mode] = process.argv.slice(2)
if (!dir) throw new Error('archive-seed 需要 dataDir 参数')

const db = new DatabaseSync(join(dir, 'workspace.db'))
db.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT)')
db.exec("INSERT INTO workspaces VALUES ('ws-1', 'OLD-ARCHIVE-ROW')")
// `wal` = 崩溃残留现场（头 18/19 写成 2，主件单独打不开）；`plain` = delete-journal 生产形制。
if (mode === 'wal') db.exec('PRAGMA journal_mode=WAL')
db.exec("INSERT INTO workspaces VALUES ('ws-2', 'WAL-TAIL-ROW')")
db.exec(`PRAGMA user_version = ${Number(versionRaw) | 0}`)
process.stdout.write('ready\n')
setInterval(() => {}, 1000)
