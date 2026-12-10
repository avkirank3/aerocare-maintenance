# AeroCare Maintenance — 100% Free Deployment Guide

This guide deploys the full-stack app for **$0 (no credit card required)** and links it to your Hostinger subdomain (`aero.avkirankumar.in`).

- **Frontend (React + Vite):** Vercel (Free Hobby tier, global CDN, free automatic SSL)
- **Backend (FastAPI + Gemini):** Render (Free Web Service, 750 hrs/month, no credit card)
- **Custom Subdomain DNS:** Hostinger hPanel (`CNAME` record)

> **Domain tip:** Use **`aero.avkirankumar.in`** (recommended) instead of `www.aero.avkirankumar.in` so standard single-level CNAME + automatic SSL works cleanly on Vercel and Hostinger.

---

## Step 1: Push Project to GitHub

`backend/.env` is excluded by `.gitignore` so your `GEMINI_API_KEY` stays private.

1. Create a new repository on GitHub (e.g., `aerocare-maintenance`).
2. From `d:\AeroCare_Maintenance_Project`, run:
   ```powershell
   git add .
   git commit -m "Prepare AeroCare Maintenance for free deployment"
   git branch -M main
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/aerocare-maintenance.git
   git push -u origin main
   ```

---

## Step 2: Deploy Backend on Render (Free, No Card)

1. Sign in at https://render.com with GitHub.
2. Click **New + → Blueprint** (uses `render.yaml` automatically) **or** **New + → Web Service** and connect your GitHub repo:
   - **Root Directory:** `backend`
   - **Runtime:** `Python 3`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** `Free`
3. Under **Environment Variables**, add:
   - `GEMINI_API_KEY` = your Google AI Studio key
   - `GEMINI_MODEL` = `gemini-3.6-flash`
   - `CORS_ORIGINS` = `https://aero.avkirankumar.in` (or `*` while testing)
4. Deploy and copy your live backend URL, e.g.:
   `https://aerocare-maintenance-api.onrender.com`
   Test `https://aerocare-maintenance-api.onrender.com/testing/health` in your browser to confirm `"status": "ok"`.

> **Note on Render Free Tier:** Free instances sleep after 15 minutes of inactivity and take ~30–50 seconds to wake on the first visit. The frontend automatically retries while waking and shows `Connecting...`. (Optional: use a free monitor like https://uptimerobot.com to ping `/testing/health` every 14 minutes before recruiter interviews so it stays warm.)

---

## Step 3: Deploy Frontend on Vercel (Free, No Card)

1. Sign in at https://vercel.com with GitHub.
2. Click **Add New... → Project** and import your `aerocare-maintenance` repo.
3. Configure:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add **Environment Variable**:
   - `VITE_API_BASE_URL` = `https://aerocare-maintenance-api.onrender.com` *(no trailing slash)*
5. Click **Deploy**.

---

## Step 4: Link `aero.avkirankumar.in` on Hostinger

1. In your Vercel project, open **Settings → Domains**, type `aero.avkirankumar.in`, and click **Add**.
2. Vercel will show a `CNAME` record (`aero` → `cname.vercel-dns.com`, or project-specific `.vercel-dns-*.com` target).
3. Log in to **Hostinger hPanel → Domains → `avkirankumar.in` → DNS / Nameservers → Manage DNS records**.
4. Add a new DNS record:
   - **Type:** `CNAME`
   - **Name:** `aero`
   - **Target / Points to:** `cname.vercel-dns.com` *(or the exact CNAME value shown in Vercel)*
   - **TTL:** `3600` (or default)
5. Save and return to Vercel **Settings → Domains** → click **Refresh**. Within a few minutes, Vercel issues a free SSL certificate and `https://aero.avkirankumar.in` goes live!
