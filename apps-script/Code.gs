/**
 * EventDesk — Google Apps Script Backend (Google Sheets + Google Drive)
 *
 * SETUP:
 * 1. Open your Google Sheet -> Extensions -> Apps Script.
 * 2. Paste this entire file into Code.gs (replacing any default code).
 * 3. Optional: Set DRIVE_FOLDER_ID below, or leave it blank to auto-create
 *    an "EventDesk Media" folder in your Google Drive.
 * 4. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Authorize Google Sheets & Google Drive permissions when prompted.
 * 6. Copy the Web App URL into the EventDesk app Settings screen.
 */

const SHEET_NAME = 'Events'; // Change if your tab has a different name, or keep 'Events'
const DRIVE_FOLDER_ID = ''; // Optional: paste a Google Drive folder ID, or leave '' to auto-create
const DRIVE_FOLDER_NAME = 'EventDesk Media';
const API_SECRET = ''; // Optional: set a shared secret string and enter the same one in the app

const HEADERS = [
  'ID',
  'Program',
  'Time',
  'Participants',
  'Image Link',
  'Audio Link',
  'Updated At',
];

/**
 * Handles GET requests from the React Native app to fetch all events from the Sheet.
 * Any manual edits made directly in the Google Sheet will be returned here on sync.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (API_SECRET && params.secret !== API_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized: invalid secret' });
    }

    const sheet = getOrInitSheet_();
    const lastRow = sheet.getLastRow();

    if (lastRow <= 1) {
      return jsonResponse({
        ok: true,
        events: [],
        syncedAt: new Date().toISOString(),
      });
    }

    const range = sheet.getRange(2, 1, lastRow - 1, HEADERS.length);
    const values = range.getValues();
    const events = [];

    for (let i = 0; i < values.length; i++) {
      const row = values[i];
      const rowNumber = i + 2;

      const program = String(row[1] || '').trim();
      const time = formatCellValue_(row[2]);
      const participants = String(row[3] || '').trim();
      const imageUrl = String(row[4] || '').trim();
      const audioUrl = String(row[5] || '').trim();
      const updatedAt = formatCellValue_(row[6]);

      // Skip completely blank rows
      if (!program && !time && !participants && !imageUrl && !audioUrl) {
        continue;
      }

      // If the user added a row manually in Google Sheets without an ID,
      // generate and backfill one so future updates stay linked.
      let id = String(row[0] || '').trim();
      if (!id) {
        id = Utilities.getUuid();
        sheet.getRange(rowNumber, 1).setValue(id);
      }

      events.push({
        id: id,
        rowNumber: rowNumber,
        program: program,
        time: time,
        participants: participants,
        imageUrl: imageUrl,
        audioUrl: audioUrl,
        updatedAt: updatedAt || new Date().toISOString(),
      });
    }

    return jsonResponse({
      ok: true,
      events: events,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

/**
 * Handles POST requests from the React Native app:
 * - action: 'create' (default) -> uploads image/audio to Drive and appends a row
 * - action: 'update' -> updates an existing row (and uploads new media if provided)
 * - action: 'delete' -> deletes an existing row by ID
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (API_SECRET && payload.secret !== API_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized: invalid secret' });
    }

    const action = payload.action || 'create';
    const sheet = getOrInitSheet_();

    if (action === 'delete') {
      return handleDelete_(sheet, payload);
    }

    if (action === 'update') {
      return handleUpdate_(sheet, payload);
    }

    return handleCreate_(sheet, payload);
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Creates a new event row and uploads attached image/audio files to Google Drive.
 */
function handleCreate_(sheet, payload) {
  const id = String(payload.id || Utilities.getUuid()).trim();
  const program = String(payload.program || '').trim();
  const time = String(payload.time || '').trim();
  const participants = String(payload.participants || '').trim();
  const updatedAt = new Date().toISOString();

  if (!program) {
    return jsonResponse({ ok: false, error: 'Program name is required.' });
  }

  let imageUrl = String(payload.imageUrl || '').trim();
  let audioUrl = String(payload.audioUrl || '').trim();

  if (payload.image && payload.image.base64) {
    imageUrl = uploadMediaToDrive_(payload.image, 'image', id);
  }

  if (payload.audio && payload.audio.base64) {
    audioUrl = uploadMediaToDrive_(payload.audio, 'audio', id);
  }

  const nextRow = sheet.getLastRow() + 1;
  sheet
    .getRange(nextRow, 1, 1, HEADERS.length)
    .setValues([[id, program, time, participants, imageUrl, audioUrl, updatedAt]]);

  return jsonResponse({
    ok: true,
    event: {
      id: id,
      rowNumber: nextRow,
      program: program,
      time: time,
      participants: participants,
      imageUrl: imageUrl,
      audioUrl: audioUrl,
      updatedAt: updatedAt,
    },
  });
}

/**
 * Updates an existing event row (matched by ID or rowNumber).
 */
function handleUpdate_(sheet, payload) {
  const id = String(payload.id || '').trim();
  if (!id) {
    return jsonResponse({ ok: false, error: 'Event id is required for update.' });
  }

  const rowNumber = findRowById_(sheet, id);
  if (rowNumber === -1) {
    // If the row was removed from the sheet, recreate it cleanly
    return handleCreate_(sheet, payload);
  }

  const existingRow = sheet.getRange(rowNumber, 1, 1, HEADERS.length).getValues()[0];
  const program =
    payload.program !== undefined ? String(payload.program).trim() : String(existingRow[1] || '');
  const time =
    payload.time !== undefined ? String(payload.time).trim() : formatCellValue_(existingRow[2]);
  const participants =
    payload.participants !== undefined
      ? String(payload.participants).trim()
      : String(existingRow[3] || '');

  let imageUrl =
    payload.imageUrl !== undefined ? String(payload.imageUrl).trim() : String(existingRow[4] || '');
  let audioUrl =
    payload.audioUrl !== undefined ? String(payload.audioUrl).trim() : String(existingRow[5] || '');

  if (payload.image && payload.image.base64) {
    imageUrl = uploadMediaToDrive_(payload.image, 'image', id);
  }

  if (payload.audio && payload.audio.base64) {
    audioUrl = uploadMediaToDrive_(payload.audio, 'audio', id);
  }

  const updatedAt = new Date().toISOString();
  sheet
    .getRange(rowNumber, 1, 1, HEADERS.length)
    .setValues([[id, program, time, participants, imageUrl, audioUrl, updatedAt]]);

  return jsonResponse({
    ok: true,
    event: {
      id: id,
      rowNumber: rowNumber,
      program: program,
      time: time,
      participants: participants,
      imageUrl: imageUrl,
      audioUrl: audioUrl,
      updatedAt: updatedAt,
    },
  });
}

/**
 * Deletes an event row matched by ID.
 */
function handleDelete_(sheet, payload) {
  const id = String(payload.id || '').trim();
  if (!id) {
    return jsonResponse({ ok: false, error: 'Event id is required for delete.' });
  }

  const rowNumber = findRowById_(sheet, id);
  if (rowNumber === -1) {
    return jsonResponse({ ok: true, deleted: false, message: 'Row not found in sheet.' });
  }

  sheet.deleteRow(rowNumber);
  return jsonResponse({ ok: true, deleted: true, id: id });
}

/**
 * Decodes base64 media from the mobile app, uploads it to Google Drive,
 * sets link-sharing to Anyone with the link (Viewer), and returns the Drive URL.
 */
function uploadMediaToDrive_(mediaObj, kind, eventId) {
  const folder = getOrCreateMediaFolder_();
  const base64Data = stripDataUriPrefix_(String(mediaObj.base64 || ''));
  const bytes = Utilities.base64Decode(base64Data);

  const defaultMime = kind === 'audio' ? 'audio/mp4' : 'image/jpeg';
  const mimeType = String(mediaObj.mimeType || defaultMime);
  const ext = guessExtension_(mimeType, kind);
  const safeBaseName = String(mediaObj.fileName || kind + '_' + eventId + '_' + Date.now() + '.' + ext)
    .replace(/[^a-zA-Z0-9._-]/g, '_');

  const blob = Utilities.newBlob(bytes, mimeType, safeBaseName);
  const file = folder.createFile(blob);

  // Make readable via link so the app and anyone opening the sheet link can view/play it
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=sharing';
}

/**
 * Returns the configured Drive folder, or finds/creates DRIVE_FOLDER_NAME in root Drive.
 */
function getOrCreateMediaFolder_() {
  if (DRIVE_FOLDER_ID) {
    return DriveApp.getFolderById(DRIVE_FOLDER_ID);
  }

  const existing = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (existing.hasNext()) {
    return existing.next();
  }

  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

/**
 * Gets the target sheet tab (creating it and/or header row if needed).
 */
function getOrInitSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    // Use the first sheet if it is blank, otherwise create a new tab
    const firstSheet = ss.getSheets()[0];
    if (firstSheet && firstSheet.getLastRow() === 0) {
      firstSheet.setName(SHEET_NAME);
      sheet = firstSheet;
    } else {
      sheet = ss.insertSheet(SHEET_NAME);
    }
  }

  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
    headerRange.setValues([HEADERS]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#1F2937');
    headerRange.setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
  }

  return sheet;
}

/**
 * Finds the 1-based row number for an event ID, or -1 if not found.
 */
function findRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === id) {
      return i + 2;
    }
  }
  return -1;
}

function stripDataUriPrefix_(str) {
  const commaIdx = str.indexOf(',');
  if (str.startsWith('data:') && commaIdx !== -1) {
    return str.slice(commaIdx + 1);
  }
  return str;
}

function guessExtension_(mimeType, kind) {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('heic')) return 'heic';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('aac')) return 'aac';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  return kind === 'audio' ? 'm4a' : 'jpg';
}

function formatCellValue_(val) {
  if (val instanceof Date) {
    return val.toISOString();
  }
  return String(val || '').trim();
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
