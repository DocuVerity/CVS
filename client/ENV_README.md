# Environment Configuration - Simple Guide

## Files:

1. **`.env.local`** - LOCAL development only (NOT in git)
   - Used when: Running `npm run dev`
   - API URL: `http://localhost:5000/api`

2. **`.env.production`** - PRODUCTION deployment (IN git)
   - Used when: Vercel builds for production
   - API URL: `https://zoho-portal-management-system.onrender.com/api`

3. **`.env.example`** - Documentation only
   - Shows what variables are needed

## What NOT to have:
- ❌ `.env` (delete if exists)
- ❌ `.env.development`

## Current Setup:
- Local dev → localhost:5000 backend
- Vercel deployed → Render backend
- Fallback in api.js → Render backend
