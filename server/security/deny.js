const DENIED_PATTERNS = [
  { re: /\bformat\s+[a-z]:/i, reason: "Format drive" },
  { re: /\bmkfs(\.[a-z0-9]+)?\b/i, reason: "Membuat filesystem" },
  { re: /\bdd\s+if=.*of=\/dev\//i, reason: "Menulis ke block device" },
  { re: /:\(\)\s*\{.*:\|:&.*\}\s*;?\s*:/, reason: "Fork bomb" },
  {
    re: /rm\s+(-[a-z]*[rf][a-z]*\s+)+(?:\/|\/\*|~|~\/|\$HOME\b)/i,
    reason: "Recursive delete root atau home",
  },
  { re: /\brmdir\s+\/s\s+\/q\s+[a-z]:[\\/]?\s*$/i, reason: "Hapus isi drive" },
  {
    re: /Remove-Item\s+.*-Recurse.*-Force.*[A-Z]:[\\/]?\s*$/i,
    reason: "Hapus isi drive",
  },
  { re: /\b(shutdown|reboot|halt|poweroff)\b/i, reason: "Matikan sistem" },
  { re: /\breg\s+delete\s+HKLM/i, reason: "Modifikasi registry sistem" },
  { re: /\bdiskpart\b/i, reason: "Manajemen partisi" },
  { re: /\bnet\s+user\s+.*\/add\b/i, reason: "Menambah user sistem" },
  { re: /\brunas\b/i, reason: "Menjalankan sebagai user lain" },
  { re: /curl\s+[^|]*\|\s*(ba|z)?sh\b/i, reason: "Pipe download ke shell" },
  { re: /wget\s+[^|]*\|\s*(ba|z)?sh\b/i, reason: "Pipe download ke shell" },
  { re: /\biwr\b.*\|\s*\biex\b/i, reason: "PowerShell download dan eksekusi" },
  {
    re: /Invoke-WebRequest\s+.*\|\s*Invoke-Expression/i,
    reason: "PowerShell download dan eksekusi",
  },
  { re: /chmod\s+-R\s+777\s+\//i, reason: "Recursive chmod 777 di root" },
  { re: /\b(wevtutil|Clear-EventLog)\b/i, reason: "Menghapus event log" },
  {
    re: /(?:^|[;&|]\s*)(?:cat|type|head|tail|less|more|grep|egrep|fgrep|sed|awk|Get-Content|gc|Select-String|bat|nl|xxd|od|strings)\b.*(?:^|[\s"'/\\])(?:\.env(?!\.(?:example|sample|template)\b)|config\.json\b|mcp-(?:config|oauth|tunnel|workspaces)\.json(?:\.bak)?\b|ui-state\.json\b|secrets?\.(?:json|ya?ml)\b|credentials.*\.json\b|\.npmrc\b|\.netrc\b|\.pypirc\b|\.ssh[\\/]|id_(?:rsa|ed25519|ecdsa|dsa)\b)/i,
    reason: "Membaca file sensitif/kredensial lewat shell",
  },
  {
    re: /\b(?:node|python3?|perl|ruby)\b.*(?:\.env(?!\.(?:example|sample|template)\b)|config\.json\b|mcp-(?:config|oauth|tunnel|workspaces)\.json\b|\.ssh[\\/]|id_(?:rsa|ed25519|ecdsa|dsa)\b)/i,
    reason: "Membaca file sensitif/kredensial lewat skrip",
  },
  {
    re: /^\s*(?:env|printenv|set)\s*$/i,
    reason: "Dump environment variables",
  },
  {
    re: /\b(?:Get-ChildItem|gci|dir|ls)\s+Env:/i,
    reason: "Dump environment variables (PowerShell Env:)",
  },
  {
    re: /\bprocess\.env\b|\$env:AUTH_PASSWORD\b|\$AUTH_PASSWORD\b/i,
    reason: "Akses environment variable sensitif",
  },
];

const DANGEROUS_PATTERNS = [
  // File & folder deletion
  { re: /(^|[;&|]\s*)rm\b/i, reason: "Menghapus file/folder (rm)" },
  { re: /(^|[;&|]\s*)(del|erase)\b/i, reason: "Menghapus file (del/erase)" },
  { re: /(^|[;&|]\s*)(rmdir|rd)\b/i, reason: "Menghapus direktori (rmdir/rd)" },
  { re: /\bRemove-Item\b/i, reason: "Menghapus item (Remove-Item)" },
  { re: /(^|[;&|]\s*)ri\s+/i, reason: "Menghapus item (PowerShell alias ri)" },

  // Destructive git operations
  { re: /\bgit\s+reset\s+--hard\b/i, reason: "Git reset --hard (menghapus perubahan)" },
  { re: /\bgit\s+push\b.*(\s--force\b|\s-f\b|\s--force-with-lease\b)/i, reason: "Git force push" },
  { re: /\bgit\s+clean\b.*-[a-z]*f/i, reason: "Git clean (menghapus untracked files)" },
  { re: /\bgit\s+branch\s+-D\b/, reason: "Menghapus branch paksa (git branch -D)" },
  { re: /\bgit\s+checkout\s+--\s+/i, reason: "Menimpa perubahan lokal (git checkout --)" },
  { re: /\bgit\s+rebase\b/i, reason: "Mengubah riwayat commit (git rebase)" },

  // Process & service control
  { re: /\b(taskkill|Stop-Process|pkill|killall)\b/i, reason: "Menghentikan proses sistem" },
  { re: /(^|[;&|]\s*)kill\s+-/i, reason: "Menghentikan proses (kill)" },
  { re: /\b(Stop-Service|Restart-Service|sc\s+(delete|stop|config)|net\s+stop)\b/i, reason: "Mengubah/menghentikan layanan sistem" },

  // System, registry, permissions, environment
  { re: /\breg\s+(add|delete|import)\b/i, reason: "Modifikasi Windows Registry" },
  { re: /\b(netsh|icacls|takeown|bcdedit|schtasks|Set-ExecutionPolicy)\b/i, reason: "Perubahan konfigurasi sistem/keamanan" },
  { re: /\b(chmod|chown)\b/i, reason: "Mengubah izin file (chmod/chown)" },
  { re: /\bsetx\b/i, reason: "Mengubah environment variable permanen" },
  { re: /\b(sudo|Start-Process\b.*-Verb\s+RunAs)\b/i, reason: "Eksekusi dengan hak administrator" },

  // Global installs & package managers
  { re: /\b(npm|pnpm|yarn)\s+(install|i|add|uninstall|remove)\b.*(\s-g\b|\s--global\b)/i, reason: "Instalasi/hapus paket global" },
  { re: /\b(winget|choco|scoop|msiexec)\s+(install|uninstall|upgrade|remove)\b/i, reason: "Instalasi/hapus aplikasi sistem" },

  // Dynamic execution & outbound network mutation
  { re: /\b(Invoke-Expression|iex)\b/i, reason: "Eksekusi kode dinamis (Invoke-Expression)" },
  { re: /\bcurl\b.*(\s-X\s*(POST|PUT|DELETE|PATCH)\b|\s-d\b|\s--data|\s-F\b)/i, reason: "Permintaan HTTP mutasi/upload (curl)" },
  { re: /\bInvoke-RestMethod\b.*-Method\s+(Post|Put|Delete|Patch)\b/i, reason: "Permintaan HTTP mutasi (Invoke-RestMethod)" },
  { re: /\b(ssh|scp|sftp|ftp)\s+/i, reason: "Koneksi remote (ssh/scp/ftp)" },

  // Database & container destructive ops
  { re: /\b(DROP\s+(TABLE|DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i, reason: "Operasi database destruktif" },
  { re: /\bdocker\s+(rm|rmi|system\s+prune|volume\s+rm)\b/i, reason: "Menghapus resource Docker" },
];

export function checkCommandRisk(command) {
  if (typeof command !== "string") {
    return { dangerous: true, reason: "Command tidak valid" };
  }
  const trimmed = command.trim();
  for (const { re, reason } of DANGEROUS_PATTERNS) {
    if (re.test(trimmed)) {
      return { dangerous: true, reason };
    }
  }
  return { dangerous: false, reason: null };
}

export function checkCommand(command, opts = {}) {
  if (typeof command !== "string") {
    return { denied: true, reason: "Command bukan string." };
  }
  const trimmed = command.trim();
  if (trimmed.length === 0) {
    return { denied: true, reason: "Command kosong." };
  }
  const rawMax = Number(opts?.maxLength);
  const maxLength = Number.isFinite(rawMax)
    ? Math.max(256, Math.min(65536, Math.floor(rawMax)))
    : 8192;
  if (trimmed.length > maxLength) {
    return { denied: true, reason: `Command terlalu panjang (maks ${maxLength}).` };
  }
  for (const { re, reason } of DENIED_PATTERNS) {
    if (re.test(trimmed)) {
      return { denied: true, reason };
    }
  }
  return { denied: false };
}