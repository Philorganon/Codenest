/**
 * Utility untuk ekstraksi perintah cmd=<command> dari teks pesan (user atau AI),
 * serta pemformatan output terminal untuk dikirim sebagai chat.
 */

export function extractCmdCommands(text) {
  if (typeof text !== "string" || !text.trim()) return [];

  // Hapus blok reasoning & tool_call/write_file/DSML agar tidak mengekstrak kode contoh atau isi file
  const cleanedText = text
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
    .replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/gi, "")
    .replace(/<(?:write_file|writefile)\b[\s\S]*?(?:<\/(?:write_file|writefile)>|$)/gi, "")
    .replace(/<[|\uff5c]{1,2}\s*DSML[\s\S]*$/gi, "");

  const commands = [];

  const fencedRegex = /(?:^|\n)\s*cmd\s*=\s*```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)```/gi;
  let fencedMatch;
  while ((fencedMatch = fencedRegex.exec(cleanedText)) !== null) {
    const blockCmd = fencedMatch[1].trim();
    if (blockCmd && !commands.includes(blockCmd)) {
      commands.push(blockCmd);
    }
  }

  // Hapus cmd=```...``` dan seluruh blok ```...``` lainnya agar kode dalam markdown tidak dianggap command
  const remainingText = cleanedText
    .replace(/(?:^|\n)\s*cmd\s*=\s*```(?:[a-zA-Z0-9_-]+)?\r?\n[\s\S]*?```/gi, "\n")
    .replace(/```[\s\S]*?```/g, "\n");

  // Hanya cocokkan baris mandiri yang dimulai dengan cmd=
  const lines = remainingText.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(/^(?:`{1,3})?\s*cmd\s*=\s*(.+?)(?:`{1,3})?$/i);
    if (match) {
      const cleanCmd = cleanCommand(match[1]);
      if (cleanCmd && !commands.includes(cleanCmd)) {
        commands.push(cleanCmd);
      }
    }
  }

  return commands;
}

function cleanCommand(raw) {
  let cmd = String(raw || "").trim();
  // Hapus tanda kutip luar jika dibungkus
  if (
    (cmd.startsWith('"') && cmd.endsWith('"') && cmd.length >= 2) ||
    (cmd.startsWith("'") && cmd.endsWith("'") && cmd.length >= 2)
  ) {
    cmd = cmd.slice(1, -1).trim();
  }
  return cmd;
}

export function formatTerminalChat({ command, exitCode, stdout, stderr, killed, killReason }) {
  const parts = [];
  if (stdout && stdout.trim()) {
    parts.push(stdout.trim());
  }
  if (stderr && stderr.trim()) {
    parts.push(`[stderr]\n${stderr.trim()}`);
  }
  if (killed) {
    parts.push(`[Proses dihentikan: ${killReason || "timeout / cancel"}]`);
  }
  const body = parts.join("\n\n") || "(tidak ada output)";
  return {
    command,
    exitCode: typeof exitCode === "number" ? exitCode : -1,
    output: body,
    killed: Boolean(killed),
    killReason: killReason || null,
  };
}
