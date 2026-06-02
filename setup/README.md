# Setup

Run the installer from the **repo root** (one level up from this folder).

## Linux / macOS

```bash
bash setup/install.sh
```

## Windows

```powershell
powershell -ExecutionPolicy Bypass -File setup/install.ps1
```

The installer:

1. Verifies you have Node 20+, Python 3.11, and warns if MongoDB / Redis / Terraform are missing.
2. Runs `npm install` in `server/` and `client/`.
3. Creates `python-service/.venv` and installs `python-service/requirements.txt`.
4. Generates `server/.env` with a fresh `PLATFORM_MASTER_KEY` (the master key
   used by `secretStore.js` to encrypt AWS credentials at rest). **The key is
   only generated on first run — do not delete it without rotating all
   encrypted secrets.**

After the installer finishes:

1. Start MongoDB and Redis.
2. Seed the admin: `cd server && ADMIN_USERNAME=admin ADMIN_PASSWORD='<strong>' npm run seed`.
3. Start the python service: `cd python-service && .venv/bin/python main.py`.
4. Start the Node server: `cd server && npm start`.
5. Start the client: `cd client && npm run dev`.
6. Browse to `http://localhost:5173`. Log in as the admin you just seeded.

The first login lands on `/admin/setup` — walk through engine pick → AWS keys
→ (optional) EC2 fleet → retail master upload → rules confirm → done.
