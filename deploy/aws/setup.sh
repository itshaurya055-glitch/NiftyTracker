#!/usr/bin/env bash
set -euo pipefail

# One-shot AWS EC2 / Lightsail (Ubuntu 22.04 or 24.04) setup for NiftyTracker.
# Run from the repository root (recommended path: /opt/niftytracker):
#   sudo bash deploy/aws/setup.sh

APP_DIR="$(pwd)"
APP_USER="${SUDO_USER:-ubuntu}"

echo "==> 1. Setting server timezone to Asia/Kolkata (IST) for NSE schedule"
sudo timedatectl set-timezone Asia/Kolkata || true

echo "==> 2. Installing system packages (Nginx, SQLite, curl, Certbot)"
sudo apt-get update -y
sudo apt-get install -y nginx sqlite3 curl ca-certificates git

# Install Node.js 22 LTS if not already installed
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d'.' -f1 | tr -d 'v')" -lt 20 ]; then
  echo "==> 3. Installing Node.js 22 LTS"
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
else
  echo "==> 3. Node.js already installed: $(node -v)"
fi

echo "==> 4. Installing uv & syncing Python 3.13 environment"
sudo -u "$APP_USER" bash -c "curl -LsSf https://astral.sh/uv/install.sh | sh"
UV_BIN="/home/$APP_USER/.local/bin/uv"
if [ ! -x "$UV_BIN" ]; then
  UV_BIN="$(command -v uv)"
fi
sudo -u "$APP_USER" bash -c "cd '$APP_DIR' && '$UV_BIN' sync --frozen --no-dev"

echo "==> 5. Building Stipple Orb React landing frontend"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR/frontend' && npm ci --no-audit --no-fund && npm run build"

echo "==> 6. Preparing .env file"
if [ ! -f "$APP_DIR/.env" ]; then
  sudo -u "$APP_USER" cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  echo "    Created $APP_DIR/.env from .env.example — fill in your real API keys!"
else
  echo "    Existing $APP_DIR/.env preserved."
fi

echo "==> 7. Configuring systemd service (keeps app + APScheduler running 24/7)"
sed "s|/opt/niftytracker|$APP_DIR|g; s|User=ubuntu|User=$APP_USER|g; s|Group=ubuntu|Group=$APP_USER|g" \
  "$APP_DIR/deploy/aws/niftytracker.service" | sudo tee /etc/systemd/system/niftytracker.service >/dev/null

chmod +x "$APP_DIR/deploy/aws/backup_db.sh"
sudo systemctl daemon-reload
sudo systemctl enable niftytracker
sudo systemctl restart niftytracker

echo "==> 8. Configuring Nginx reverse proxy (with SSE support for /api/live-feed)"
sudo cp "$APP_DIR/deploy/aws/nginx.conf" /etc/nginx/sites-available/niftytracker
sudo ln -sf /etc/nginx/sites-available/niftytracker /etc/nginx/sites-enabled/niftytracker
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx

echo ""
echo "================================================================"
echo "NiftyTracker is deployed and running!"
echo "  Landing page:  http://<YOUR-PUBLIC-IP>/"
echo "  30-min demo:   http://<YOUR-PUBLIC-IP>/demo"
echo "  Scheduler log: sudo journalctl -u niftytracker -f"
echo ""
echo "NEXT IMPORTANT STEP:"
echo "  Edit $APP_DIR/.env and set GROQ_API_KEY, TAVILY_API_KEY,"
echo "  and (optional) SMTP_* credentials, then run:"
echo "    sudo systemctl restart niftytracker"
echo "================================================================"
