#!/data/data/com.termux/files/usr/bin/bash
set -e

echo "==> Updating Termux packages and installing dependencies (nodejs-lts, git, cloudflared)..."
pkg update -y
pkg install -y nodejs-lts git cloudflared

echo "==> Installing Node.js dependencies..."
npm install --omit=dev

if [ ! -f config.json ] && [ -f config.example.json ]; then
  cp config.example.json config.json
  echo "==> Created config.json from config.example.json"
  echo "    Edit config.json and add your API key before starting."
fi

echo ""
echo "==> Termux setup complete!"
echo "    Start (localhost only): npm start"
echo "    Keep alive in background: termux-wake-lock"
echo "    Allow LAN access: HOST=0.0.0.0 AUTH_PASSWORD=yourpass npm start"
echo "    Optional shared storage access: termux-setup-storage"
