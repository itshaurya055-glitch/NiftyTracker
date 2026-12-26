# Deploying NiftyTracker on AWS (Automatic Daily Collection)

## Recommended Option: AWS Lightsail or EC2 (Mumbai `ap-south-1`)

Because NiftyTracker uses **SQLite (`market_news.db`)**, an **in-process APScheduler** (runs automatically every 15 min / 60 min during NSE market hours), and **Server-Sent Events (`/api/live-feed`)**, a single always-on Ubuntu server is the simplest, cheapest, and most reliable AWS option:

- **AWS Lightsail** (`Ubuntu 24.04 LTS`, 1–2 GB RAM, `ap-south-1` Mumbai, ~\$5–\$10/mo) **or**
- **AWS EC2** (`t3.micro` or `t3.small`, `Ubuntu 24.04 LTS`, `ap-south-1` Mumbai, 20 GB gp3 EBS volume)

> **Why not Lambda or App Runner?** Serverless containers scale to zero (stopping the daily scheduler) and wipe local SQLite files on restarts unless you add RDS/Postgres or EFS.

---

## Step 1: Launch & Open Ports

In AWS Console (**EC2** or **Lightsail**, region **ap-south-1 / Mumbai**):

1. Launch **Ubuntu 24.04 LTS**.
2. Open inbound firewall / Security Group ports:
   - **SSH (`22`)** — restricted to your IP if possible
   - **HTTP (`80`)** — `0.0.0.0/0`
   - **HTTPS (`443`)** — `0.0.0.0/0` (for SSL later)
3. Connect via SSH:
   ```bash
   ssh -i your-key.pem ubuntu@<YOUR-PUBLIC-IP>
   ```

---

## Step 2: Clone & Run the One-Shot Setup Script

```bash
sudo mkdir -p /opt/niftytracker
sudo chown ubuntu:ubuntu /opt/niftytracker
git clone https://github.com/itshaurya055-glitch/ConsensusIQ.git /opt/niftytracker
cd /opt/niftytracker
sudo bash deploy/aws/setup.sh
```

What [setup.sh](setup.sh) does automatically:
- Sets server timezone to **`Asia/Kolkata` (IST)** so SQLite `localtime` and NSE market hours (`Mon–Fri, 09:15–15:30 IST`) match.
- Installs Nginx, SQLite, Node.js 22 LTS, and `uv`.
- Installs **Python 3.13** and exact locked dependencies via `uv sync --frozen --no-dev`.
- Builds the **Stipple Orb React landing page** (`frontend/dist`).
- Enables `niftytracker.service` via `systemd` with **`--workers 1 --threads 8`** so **APScheduler runs exactly once** and never double-calls Tavily/Groq.
- Configures Nginx with **unbuffered SSE streaming** for `/api/live-feed`.

*(Optional)* To upload your existing week-1 local `market_news.db` instead of starting empty:
```bash
scp -i your-key.pem market_news.db ubuntu@<YOUR-PUBLIC-IP>:/opt/niftytracker/market_news.db
ssh -i your-key.pem ubuntu@<YOUR-PUBLIC-IP> "sudo systemctl restart niftytracker"
```

---

## Step 3: Add Your API Keys & Email Settings

Edit `/opt/niftytracker/.env`:
```bash
nano /opt/niftytracker/.env
```

Set at minimum:
```env
GROQ_API_KEY=your_real_groq_api_key
TAVILY_API_KEY=your_real_tavily_api_key

# Request Access email delivery
REQUEST_ACCESS_EMAIL=thisbug069@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_gmail_address@gmail.com
SMTP_PASS=your_16_char_gmail_app_password
SMTP_FROM=your_gmail_address@gmail.com
SMTP_USE_TLS=true

DEMO_DURATION_MINUTES=30
```

> **Note:** For Gmail SMTP, create an **App Password** (Google Account → Security → 2-Step Verification → App passwords). Until `SMTP_*` is configured, requests are still saved in SQLite and visitors get a one-click `mailto:` fallback to `thisbug069@gmail.com`.

Restart to load the new `.env`:
```bash
sudo systemctl restart niftytracker
```

---

## Step 4: Verify Automatic Daily Collection

Check that the service and scheduler started cleanly:
```bash
sudo systemctl status niftytracker
sudo journalctl -u niftytracker -n 50 --no-pager
```

Look for:
```text
[Scheduler] Started ✔ Snapshot every 15 min | Full pipeline every 60 min (NSE Market Hours: Mon-Fri 09:15-15:30 IST).
```

Check API & scheduler status from anywhere:
```bash
curl http://<YOUR-PUBLIC-IP>/api/scheduler-status
curl http://<YOUR-PUBLIC-IP>/api/data-summary
```

Check daily database integrity any time:
```bash
cd /opt/niftytracker && .venv/bin/python check_daily.py
```

---

## Step 5: Automatic Daily Backups (Recommended)

Add a cron job (`crontab -e`) to safely back up `market_news.db` every weekday at **16:00 IST** (after NSE closes):

```cron
0 16 * * 1-5 /opt/niftytracker/deploy/aws/backup_db.sh >> /opt/niftytracker/backups/backup.log 2>&1
```

Optional: export `S3_BACKUP_BUCKET=s3://your-bucket/niftytracker` (with an EC2 IAM role that allows `s3:PutObject`) to copy every daily backup to Amazon S3.

---

## Step 6: Optional HTTPS with Your Domain

Once your domain's `A` record points to `<YOUR-PUBLIC-IP>`:
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
```

---

## Updating Later

```bash
cd /opt/niftytracker
git pull
/home/ubuntu/.local/bin/uv sync --frozen --no-dev
cd frontend && npm ci --no-audit --no-fund && npm run build && cd ..
sudo systemctl restart niftytracker
```

---

## Alternative: Container / Docker

A multi-stage [Dockerfile](../../Dockerfile) is included at the repository root if you prefer running on an EC2 instance via Docker with a persistent volume:

```bash
docker build -t niftytracker .
docker run -d --name niftytracker --restart unless-stopped \
  -p 80:5000 \
  --env-file .env \
  -v niftytracker-data:/data \
  niftytracker
```

Always keep a **single replica / `--workers 1`** so the scheduler never duplicates daily news collection runs.
