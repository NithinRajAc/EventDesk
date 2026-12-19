# Google Apps Script & Drive Setup Guide

Follow these steps to connect your **EventDesk** React Native app to Google Sheets and Google Drive.

---

## Step 1: Create a Google Sheet

1. Go to [Google Sheets](https://sheets.google.com) and create a new spreadsheet (e.g., **Event Manager DB**).
2. You can leave the sheet empty — the Apps Script will automatically create an `Events` tab, hide the internal `ID` column, and add the header columns (`Program`, `Time`, `Participants`, `Category`, `Completed`, `First Position`, `Second Position`, `Image Link`, `Audio Link`, `YouTube Link`, `Updated At`) on the first request.

---

## Step 2: Add the Google Apps Script Webhook & Drive Functions

1. In your Google Sheet, click **Extensions → Apps Script**.
2. Delete any starter code in `Code.gs`.
3. Copy and paste the full contents of [`apps-script/Code.gs`](./apps-script/Code.gs).
4. *(Optional)* Customize the constants at the top of `Code.gs`:
   - `DRIVE_FOLDER_ID`: Leave as `''` to auto-create a folder called **EventDesk Media** in your Google Drive, or paste a specific Drive folder ID from its URL (`https://drive.google.com/drive/folders/<FOLDER_ID>`).
   - `API_SECRET`: Leave as `''` for quick testing, or set a secret passphrase and enter the same passphrase in the app's **Settings** tab.
5. Press **Cmd+S** (or **Ctrl+S**) to save the script.

---

## Step 3: Deploy as a Web App

1. In Apps Script, click **Deploy → New deployment**.
2. Click the gear icon next to *Select type* and choose **Web app**.
3. Configure:
   - **Description**: `EventDesk Webhook v1`
   - **Execute as**: `Me (<your-email>)`
   - **Who has access**: `Anyone`
4. Click **Deploy**.
5. Click **Authorize access**, choose your Google account, and if you see *"Google hasn't verified this app"*, click **Advanced → Go to <Project Name> (unsafe) → Allow** (required so the script can write to your Sheet and upload files to your Drive).
6. Copy the **Web app URL** (it looks like `https://script.google.com/macros/s/AKfycb.../exec`).

> **Important:** Whenever you edit `Code.gs` later, choose **Deploy → Manage deployments → Edit (pencil icon) → Version: New version → Deploy** so the live URL runs your updated code.

---

## Step 4: Connect the App

1. Open the **EventDesk** app.
2. Go to the **Settings** tab.
3. Paste your **Web App URL** (and optional **API Secret**) and tap **Save & Test Connection**.
4. Now:
   - **Adding an event** in the app uploads any attached photo/audio to Google Drive, gets shareable Drive links, and appends a new row to your Google Sheet.
   - **Editing the Google Sheet directly** (changing `Program`, `Time`, `Participants`, or even adding a new row) automatically syncs into the app whenever you open/foreground the app or pull to refresh.
