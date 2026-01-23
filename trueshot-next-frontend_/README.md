# Trueshot Frontend (Next.js)

This is a Next.js frontend that mirrors the **NiceGUI** workflow you had:

- **Camera**: Start camera → Take picture
- **Workflow**:
  - Take photo (sets "active" captured file)
  - Hash / Watermark / Store (uses captured photo)
  - Verify (separate file picker)
  - Edit + C2PA (separate file picker, ops JSON)

It calls your existing **Python Azure Functions**.

## 1) Install

```bash
npm install
```

## 2) Configure environment

Copy `.env.example` to `.env.local` and adjust:

### Recommended (proxy mode)
Proxy mode avoids CORS and hides your function base URL from the browser.

`.env.local`:
```
FUNCTION_BASE_URL="https://trueshot.azurewebsites.net/api"
NEXT_PUBLIC_API_MODE="proxy"
```

### Direct mode (browser calls functions)
Direct mode requires CORS allowed for your frontend origin.

`.env.local`:
```
NEXT_PUBLIC_FUNCTION_BASE_URL="https://trueshot.azurewebsites.net/api"
NEXT_PUBLIC_API_MODE="direct"
```

## 3) Run

```bash
npm run dev
```

Open: http://localhost:3000

## Notes

- If you run in **direct** mode and requests fail with CORS errors:
  - Add `http://localhost:3000` (and your production domain later) to the Function App CORS settings in Azure.
- If your function endpoints require auth/keys, **keep proxy mode** and implement auth on the Next.js server side (API routes).
