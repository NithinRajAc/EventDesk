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

const SHEET_NAME = "Events"; // Change if your tab has a different name, or keep 'Events'
const DRIVE_FOLDER_ID = ""; // Optional: paste a Google Drive folder ID, or leave '' to auto-create
const DRIVE_FOLDER_NAME = "EventDesk Media";
const API_SECRET = ""; // Optional: set a shared secret string and enter the same one in the app

const MAX_IMAGES = 5;

const HEADERS = [
  "ID",
  "Program",
  "Time",
  "Participants",
  "Category",
  "Completed",
  "First Position",
  "Second Position",
  "Image Link",
  "Audio Link",
  "YouTube Link",
  "Updated At",
];

const COL = {
  ID: 0,
  PROGRAM: 1,
  TIME: 2,
  PARTICIPANTS: 3,
  CATEGORY: 4,
  COMPLETED: 5,
  FIRST_POSITION: 6,
  SECOND_POSITION: 7,
  IMAGE_LINK: 8,
  AUDIO_LINK: 9,
  YOUTUBE_LINK: 10,
  UPDATED_AT: 11,
};

/**
 * Handles GET requests from the React Native app to fetch all events from the Sheet.
 * Any manual edits made directly in the Google Sheet will be returned here on sync.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (API_SECRET && params.secret !== API_SECRET) {
      return jsonResponse({ ok: false, error: "Unauthorized: invalid secret" });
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

    // Keep rows sorted chronologically even when events were added directly in the Sheet
    sortSheetByTimeAndFindRow_(sheet, '');

    const range = sheet.getRange(2, 1, lastRow - 1, HEADERS.length);
    const values = range.getValues();
    const displayValues = range.getDisplayValues();
    const events = [];

    for (let i = 0; i < values.length; i++) {
      const row = values[i];
      const displayRow = displayValues[i];
      const rowNumber = i + 2;

      const program = String(row[COL.PROGRAM] || '').trim();
      const time = formatTimeLabel_(row[COL.TIME], displayRow[COL.TIME], getSheetTimeZone_(sheet));
      const participants = String(row[COL.PARTICIPANTS] || '').trim();
      const category = String(row[COL.CATEGORY] || '').trim().toLowerCase();
      const completed = parseCompleted_(row[COL.COMPLETED]);
      const firstPosition = String(row[COL.FIRST_POSITION] || '').trim();
      const secondPosition = String(row[COL.SECOND_POSITION] || '').trim();
      const imageUrls = parseImageLinks_(row[COL.IMAGE_LINK]);
      const imageUrl = imageUrls.join('\n');
      const audioUrl = String(row[COL.AUDIO_LINK] || '').trim();
      const youtubeUrl = String(row[COL.YOUTUBE_LINK] || '').trim();
      const updatedAt = formatTimestampLocal_(row[COL.UPDATED_AT], getSheetTimeZone_(sheet));

      // Skip completely blank rows
      if (
        !program &&
        !time &&
        !participants &&
        imageUrls.length === 0 &&
        !audioUrl &&
        !youtubeUrl &&
        !category &&
        !firstPosition &&
        !secondPosition
      ) {
        continue;
      }

      // If the user added a row manually in Google Sheets without an ID,
      // generate and backfill one so future updates stay linked.
      let id = String(row[COL.ID] || "").trim();
      if (!id) {
        id = Utilities.getUuid();
        sheet.getRange(rowNumber, COL.ID + 1).setValue(id);
      }

      events.push({
        id: id,
        rowNumber: rowNumber,
        program: program,
        time: time,
        participants: participants,
        category: category,
        firstPosition: firstPosition,
        secondPosition: secondPosition,
        completed: completed,
        imageUrl: imageUrl,
        imageUrls: imageUrls,
        audioUrl: audioUrl,
        youtubeUrl: youtubeUrl,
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
 * - action: 'reorder' -> reorders rows according to orderedIds
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const rawBody =
      e && e.postData && e.postData.contents ? e.postData.contents : "{}";
    const payload = JSON.parse(rawBody);

    if (API_SECRET && payload.secret !== API_SECRET) {
      return jsonResponse({ ok: false, error: "Unauthorized: invalid secret" });
    }

    const action = payload.action || "create";
    const sheet = getOrInitSheet_();

    if (action === "delete") {
      return handleDelete_(sheet, payload);
    }

    if (action === "reorder") {
      return handleReorder_(sheet, payload);
    }

    if (action === "update") {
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
  const program = String(payload.program || "").trim();
  const time = String(payload.time || "").trim();
  const participants = String(payload.participants || "").trim();
  const updatedAt = formatTimestampLocal_(new Date(), getSheetTimeZone_(sheet));

  if (!program) {
    return jsonResponse({ ok: false, error: "Program name is required." });
  }

  const imageUrls = resolveImageUrls_(payload, "", id);
  const imageUrl = imageUrls.join("\n");
  let audioUrl = String(payload.audioUrl || "").trim();
  const youtubeUrl = String(payload.youtubeUrl || "").trim();
  const category = String(payload.category || "").trim().toLowerCase();
  const firstPosition = category === "game" ? String(payload.firstPosition || "").trim() : "";
  const secondPosition = category === "game" ? String(payload.secondPosition || "").trim() : "";
  const completed = parseCompleted_(payload.completed);

  if (payload.audio && payload.audio.base64) {
    audioUrl = uploadMediaToDrive_(payload.audio, "audio", id);
  }

  const nextRow = sheet.getLastRow() + 1;
  sheet.getRange(nextRow, COL.TIME + 1).setNumberFormat("@");
  sheet
    .getRange(nextRow, 1, 1, HEADERS.length)
    .setValues([
      [
        id,
        program,
        time,
        participants,
        category,
        formatCompletedLabel_(completed),
        firstPosition,
        secondPosition,
        imageUrl,
        audioUrl,
        youtubeUrl,
        updatedAt,
      ],
    ]);

  const sortedRowNumber = sortSheetByTimeAndFindRow_(sheet, id, id);

  return jsonResponse({
    ok: true,
    event: {
      id: id,
      rowNumber: sortedRowNumber !== -1 ? sortedRowNumber : nextRow,
      program: program,
      time: time,
      participants: participants,
      category: category,
      firstPosition: firstPosition,
      secondPosition: secondPosition,
      completed: completed,
      imageUrl: imageUrl,
      imageUrls: imageUrls,
      audioUrl: audioUrl,
      youtubeUrl: youtubeUrl,
      updatedAt: updatedAt,
    },
  });
}

/**
 * Updates an existing event row (matched by ID or rowNumber).
 */
function handleUpdate_(sheet, payload) {
  const id = String(payload.id || "").trim();
  if (!id) {
    return jsonResponse({
      ok: false,
      error: "Event id is required for update.",
    });
  }

  const rowNumber = findRowById_(sheet, id);
  if (rowNumber === -1) {
    // If the row was removed from the sheet, recreate it cleanly
    return handleCreate_(sheet, payload);
  }

  const existingRange = sheet.getRange(rowNumber, 1, 1, HEADERS.length);
  const existingRow = existingRange.getValues()[0];
  const existingDisplayRow = existingRange.getDisplayValues()[0];
  const tz = getSheetTimeZone_(sheet);
  const program =
    payload.program !== undefined
      ? String(payload.program).trim()
      : String(existingRow[COL.PROGRAM] || "");
  const time =
    payload.time !== undefined
      ? String(payload.time).trim()
      : formatTimeLabel_(existingRow[COL.TIME], existingDisplayRow[COL.TIME], tz);
  const participants =
    payload.participants !== undefined
      ? String(payload.participants).trim()
      : String(existingRow[COL.PARTICIPANTS] || "");

  const oldImageUrls = parseImageLinks_(existingRow[COL.IMAGE_LINK]);
  const oldAudioUrl = String(existingRow[COL.AUDIO_LINK] || "").trim();

  const imageUrls = resolveImageUrls_(payload, existingRow[COL.IMAGE_LINK], id);
  const imageUrl = imageUrls.join("\n");
  let audioUrl =
    payload.audioUrl !== undefined
      ? String(payload.audioUrl).trim()
      : oldAudioUrl;
  const youtubeUrl =
    payload.youtubeUrl !== undefined
      ? String(payload.youtubeUrl).trim()
      : String(existingRow[COL.YOUTUBE_LINK] || "");
  const category =
    payload.category !== undefined
      ? String(payload.category).trim().toLowerCase()
      : String(existingRow[COL.CATEGORY] || "").trim().toLowerCase();
  const completed =
    payload.completed !== undefined
      ? parseCompleted_(payload.completed)
      : parseCompleted_(existingRow[COL.COMPLETED]);
  const firstPosition =
    category === "game"
      ? payload.firstPosition !== undefined
        ? String(payload.firstPosition).trim()
        : String(existingRow[COL.FIRST_POSITION] || "").trim()
      : "";
  const secondPosition =
    category === "game"
      ? payload.secondPosition !== undefined
        ? String(payload.secondPosition).trim()
        : String(existingRow[COL.SECOND_POSITION] || "").trim()
      : "";

  if (payload.audio && payload.audio.base64) {
    audioUrl = uploadMediaToDrive_(payload.audio, "audio", id);
  }

  const updatedAt = formatTimestampLocal_(new Date(), tz);
  sheet.getRange(rowNumber, COL.TIME + 1).setNumberFormat("@");
  sheet
    .getRange(rowNumber, 1, 1, HEADERS.length)
    .setValues([
      [
        id,
        program,
        time,
        participants,
        category,
        formatCompletedLabel_(completed),
        firstPosition,
        secondPosition,
        imageUrl,
        audioUrl,
        youtubeUrl,
        updatedAt,
      ],
    ]);

  const removedMediaUrls = [];
  for (let i = 0; i < oldImageUrls.length; i++) {
    if (imageUrls.indexOf(oldImageUrls[i]) === -1) {
      removedMediaUrls.push(oldImageUrls[i]);
    }
  }
  if (oldAudioUrl && oldAudioUrl !== audioUrl) {
    removedMediaUrls.push(oldAudioUrl);
  }
  if (removedMediaUrls.length > 0) {
    trashUnreferencedDriveFiles_(sheet, removedMediaUrls);
  }

  const sortedRowNumber = sortSheetByTimeAndFindRow_(sheet, id, id);

  return jsonResponse({
    ok: true,
    event: {
      id: id,
      rowNumber: sortedRowNumber !== -1 ? sortedRowNumber : rowNumber,
      program: program,
      time: time,
      participants: participants,
      category: category,
      firstPosition: firstPosition,
      secondPosition: secondPosition,
      completed: completed,
      imageUrl: imageUrl,
      imageUrls: imageUrls,
      audioUrl: audioUrl,
      youtubeUrl: youtubeUrl,
      updatedAt: updatedAt,
    },
  });
}

/**
 * Deletes an event row matched by ID.
 */
function handleDelete_(sheet, payload) {
  const id = String(payload.id || "").trim();
  if (!id) {
    return jsonResponse({
      ok: false,
      error: "Event id is required for delete.",
    });
  }

  const rowNumber = findRowById_(sheet, id);
  if (rowNumber === -1) {
    return jsonResponse({
      ok: true,
      deleted: false,
      message: "Row not found in sheet.",
    });
  }

  const rowValues = sheet.getRange(rowNumber, 1, 1, HEADERS.length).getValues()[0];
  const mediaUrls = parseImageLinks_(rowValues[COL.IMAGE_LINK]);
  const audioUrl = String(rowValues[COL.AUDIO_LINK] || "").trim();
  if (audioUrl) {
    mediaUrls.push(audioUrl);
  }

  sheet.deleteRow(rowNumber);

  const trashedCount = trashUnreferencedDriveFiles_(sheet, mediaUrls);
  return jsonResponse({ ok: true, deleted: true, id: id, trashedFiles: trashedCount });
}

/**
 * Decodes base64 media from the mobile app, uploads it to Google Drive,
 * sets link-sharing to Anyone with the link (Viewer), and returns the Drive URL.
 */
function uploadMediaToDrive_(mediaObj, kind, eventId) {
  const folder = getOrCreateMediaFolder_();
  const base64Data = stripDataUriPrefix_(String(mediaObj.base64 || ""));
  const bytes = Utilities.base64Decode(base64Data);

  const defaultMime = kind === "audio" ? "audio/mp4" : "image/jpeg";
  const mimeType = String(mediaObj.mimeType || defaultMime);
  const ext = guessExtension_(mimeType, kind);
  const safeBaseName = String(
    mediaObj.fileName || kind + "_" + eventId + "_" + Date.now() + "." + ext,
  ).replace(/[^a-zA-Z0-9._-]/g, "_");

  const blob = Utilities.newBlob(bytes, mimeType, safeBaseName);
  const file = folder.createFile(blob);

  // Make readable via link so the app and anyone opening the sheet link can view/play it
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return (
    "https://drive.google.com/file/d/" + file.getId() + "/view?usp=sharing"
  );
}

function extractDriveFileId_(url) {
  if (!url) return null;
  const trimmed = String(url).trim();
  if (!trimmed) return null;

  const filePathMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (filePathMatch && filePathMatch[1]) {
    return filePathMatch[1];
  }

  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryIdMatch && queryIdMatch[1]) {
    return queryIdMatch[1];
  }

  return null;
}

/**
 * Moves Drive files in candidateUrls to Trash if no remaining row in the sheet still references them.
 */
function trashUnreferencedDriveFiles_(sheet, candidateUrls) {
  if (!Array.isArray(candidateUrls) || candidateUrls.length === 0) return 0;

  const stillReferencedIds = {};
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const mediaCols = sheet.getRange(2, COL.IMAGE_LINK + 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < mediaCols.length; i++) {
      const imgUrls = parseImageLinks_(mediaCols[i][0]);
      for (let j = 0; j < imgUrls.length; j++) {
        const imgId = extractDriveFileId_(imgUrls[j]);
        if (imgId) stillReferencedIds[imgId] = true;
      }
      const audId = extractDriveFileId_(mediaCols[i][1]);
      if (audId) stillReferencedIds[audId] = true;
    }
  }

  const trashedIds = {};
  let trashedCount = 0;
  for (let i = 0; i < candidateUrls.length; i++) {
    const fileId = extractDriveFileId_(candidateUrls[i]);
    if (!fileId || stillReferencedIds[fileId] || trashedIds[fileId]) continue;
    trashedIds[fileId] = true;
    try {
      DriveApp.getFileById(fileId).setTrashed(true);
      trashedCount++;
    } catch (err) {
      // Ignore missing or inaccessible Drive files so row deletion still succeeds
    }
  }
  return trashedCount;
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
    headerRange.setFontWeight("bold");
    headerRange.setBackground("#1F2937");
    headerRange.setFontColor("#FFFFFF");
    sheet.setFrozenRows(1);
  } else {
    migrateSheetColumnsIfNeeded_(sheet);
  }

  setupTimeColumnPicker_(sheet);

  if (!sheet.isColumnHiddenByUser(COL.ID + 1)) {
    sheet.hideColumns(COL.ID + 1);
  }

  return sheet;
}

/**
 * Ensures existing sheets match HEADERS order (moving links & Updated At to the end)
 * without losing or misaligning existing row values.
 */
function migrateSheetColumnsIfNeeded_(sheet) {
  const currentColCount = Math.max(sheet.getLastColumn(), 1);
  const existingHeaders = sheet.getRange(1, 1, 1, currentColCount).getValues()[0];

  let needsMigration = currentColCount < HEADERS.length;
  if (!needsMigration) {
    for (let i = 0; i < HEADERS.length; i++) {
      if (String(existingHeaders[i] || "").trim() !== HEADERS[i]) {
        needsMigration = true;
        break;
      }
    }
  }
  if (!needsMigration) return;

  const headerIndexByKey = {};
  for (let c = 0; c < existingHeaders.length; c++) {
    const key = String(existingHeaders[c] || "").trim().toLowerCase();
    if (key && headerIndexByKey[key] === undefined) {
      headerIndexByKey[key] = c;
    }
  }

  const lastRow = sheet.getLastRow();
  const maxRows = Math.min(sheet.getMaxRows(), 500);
  if (maxRows >= 2) {
    sheet
      .getRange(2, 1, maxRows - 1, Math.max(currentColCount, HEADERS.length))
      .clearDataValidations();
  }

  if (lastRow > 1) {
    const tz = getSheetTimeZone_(sheet);
    const oldValues = sheet.getRange(2, 1, lastRow - 1, currentColCount).getValues();
    const oldDisplays = sheet.getRange(2, 1, lastRow - 1, currentColCount).getDisplayValues();
    const remapped = [];

    for (let r = 0; r < oldValues.length; r++) {
      const newRow = [];
      for (let h = 0; h < HEADERS.length; h++) {
        const srcIdx = headerIndexByKey[HEADERS[h].toLowerCase()];
        let val = srcIdx !== undefined ? oldValues[r][srcIdx] : "";
        if (h === COL.TIME && srcIdx !== undefined) {
          val = formatTimeLabel_(val, oldDisplays[r][srcIdx], tz);
        } else if (h === COL.UPDATED_AT && srcIdx !== undefined) {
          val = formatTimestampLocal_(val, tz);
        } else if (h === COL.COMPLETED && srcIdx !== undefined) {
          val = formatCompletedLabel_(val);
        }
        newRow.push(val);
      }
      remapped.push(newRow);
    }

    sheet.getRange(2, COL.TIME + 1, remapped.length, 1).setNumberFormat("@");
    sheet.getRange(2, 1, remapped.length, HEADERS.length).setValues(remapped);
  }

  const headerRange = sheet.getRange(1, 1, 1, HEADERS.length);
  headerRange.setValues([HEADERS]);
  headerRange.setFontWeight("bold");
  headerRange.setBackground("#1F2937");
  headerRange.setFontColor("#FFFFFF");
  sheet.setFrozenRows(1);
}

/**
 * Configures Time as plain text with a 15-minute dropdown picker and Completed as an Upcoming/Completed dropdown.
 */
function setupTimeColumnPicker_(sheet) {
  const maxRows = Math.min(sheet.getMaxRows(), 500);
  if (maxRows < 2) return;

  const timeColRange = sheet.getRange(2, COL.TIME + 1, maxRows - 1, 1);
  timeColRange.setNumberFormat("@");

  if (!timeColRange.getDataValidation()) {
    const slots = [];
    for (let mins = 6 * 60; mins < 24 * 60; mins += 15) {
      slots.push(formatHourMinute12h_(Math.floor(mins / 60), mins % 60));
    }
    for (let mins = 0; mins < 6 * 60; mins += 15) {
      slots.push(formatHourMinute12h_(Math.floor(mins / 60), mins % 60));
    }

    const timeRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(slots, true)
      .setAllowInvalid(true)
      .build();
    timeColRange.setDataValidation(timeRule);
  }

  const completedColRange = sheet.getRange(2, COL.COMPLETED + 1, maxRows - 1, 1);
  if (!completedColRange.getDataValidation()) {
    const statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(["Upcoming", "Completed"], true)
      .setAllowInvalid(true)
      .build();
    completedColRange.setDataValidation(statusRule);
  }
}

/**
 * Finds the 1-based row number for an event ID, or -1 if not found.
 */
function findRowById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || "").trim() === id) {
      return i + 2;
    }
  }
  return -1;
}

function parseImageLinks_(val) {
  if (!val) return [];
  const rawList = Array.isArray(val) ? val : String(val).split(/[\r\n,]+/);
  const seen = {};
  const result = [];
  for (let i = 0; i < rawList.length; i++) {
    const trimmed = String(rawList[i] || "").trim();
    if (!trimmed || seen[trimmed]) continue;
    seen[trimmed] = true;
    result.push(trimmed);
    if (result.length >= MAX_IMAGES) break;
  }
  return result;
}

/**
 * Resolves kept + newly uploaded image URLs (up to MAX_IMAGES).
 */
function resolveImageUrls_(payload, existingCellValue, eventId) {
  let baseUrls;
  if (Array.isArray(payload.keptImageUrls)) {
    baseUrls = parseImageLinks_(payload.keptImageUrls);
  } else if (payload.imageUrl !== undefined) {
    baseUrls = parseImageLinks_(payload.imageUrl);
  } else {
    baseUrls = parseImageLinks_(existingCellValue);
  }

  const newUploads = [];
  if (Array.isArray(payload.images)) {
    for (let i = 0; i < payload.images.length; i++) {
      if (baseUrls.length + newUploads.length >= MAX_IMAGES) break;
      const img = payload.images[i];
      if (img && img.base64) {
        newUploads.push(uploadMediaToDrive_(img, "image", eventId));
      }
    }
  } else if (payload.image && payload.image.base64 && baseUrls.length < MAX_IMAGES) {
    newUploads.push(uploadMediaToDrive_(payload.image, "image", eventId));
  }

  return baseUrls.concat(newUploads).slice(0, MAX_IMAGES);
}

function parseCompleted_(val) {
  if (val === true) return true;
  const str = String(val || "").trim().toLowerCase();
  return str === "true" || str === "yes" || str === "done" || str === "completed" || str === "1";
}

function formatCompletedLabel_(val) {
  return parseCompleted_(val) ? "Completed" : "Upcoming";
}

function stripDataUriPrefix_(str) {
  const commaIdx = str.indexOf(",");
  if (str.startsWith("data:") && commaIdx !== -1) {
    return str.slice(commaIdx + 1);
  }
  return str;
}

function guessExtension_(mimeType, kind) {
  const lower = mimeType.toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("heic")) return "heic";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("aac")) return "aac";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  return kind === "audio" ? "m4a" : "jpg";
}

function getSheetTimeZone_(sheet) {
  try {
    return sheet.getParent().getSpreadsheetTimeZone();
  } catch (err) {
    return "Asia/Kolkata";
  }
}

function formatTimestampLocal_(val, tz) {
  if (val instanceof Date) {
    if (typeof Utilities !== "undefined" && tz) {
      return Utilities.formatDate(val, tz, "dd MMM yyyy, h:mm a");
    }
    return val.toISOString();
  }
  const str = String(val || "").trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime()) && typeof Utilities !== "undefined" && tz) {
      return Utilities.formatDate(parsed, tz, "dd MMM yyyy, h:mm a");
    }
  }
  return str;
}

function formatCellValue_(val) {
  if (val instanceof Date) {
    return val.toISOString();
  }
  return String(val || "").trim();
}

function formatHourMinute12h_(hour24, minute) {
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return hour12 + ":" + (minute < 10 ? "0" : "") + minute + " " + period;
}

function formatTimeLabel_(rawVal, displayVal, tz) {
  const disp = String(displayVal || "").trim();
  if (rawVal instanceof Date) {
    if (disp && !/^\d{4}-\d{2}-\d{2}T/.test(disp)) {
      return disp;
    }
    if (typeof Utilities !== "undefined" && tz) {
      return Utilities.formatDate(rawVal, tz, "h:mm a");
    }
    return formatHourMinute12h_(rawVal.getHours(), rawVal.getMinutes());
  }
  const str = String(disp || rawVal || "").trim();
  if (!str) return "";
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      if (typeof Utilities !== "undefined" && tz) {
        return Utilities.formatDate(parsed, tz, "h:mm a");
      }
      return formatHourMinute12h_(parsed.getHours(), parsed.getMinutes());
    }
  }
  return str;
}

function parseTimeMinutes_(val, tz) {
  if (val instanceof Date) {
    if (typeof Utilities !== "undefined" && tz) {
      const hhmm = Utilities.formatDate(val, tz, "HH:mm").split(":");
      return Number(hhmm[0]) * 60 + Number(hhmm[1]);
    }
    return val.getHours() * 60 + val.getMinutes();
  }
  const str = String(val || "").trim();
  if (!str) return null;

  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const isoDate = new Date(str);
    if (!isNaN(isoDate.getTime())) {
      if (typeof Utilities !== "undefined" && tz) {
        const hhmm = Utilities.formatDate(isoDate, tz, "HH:mm").split(":");
        return Number(hhmm[0]) * 60 + Number(hhmm[1]);
      }
      return isoDate.getHours() * 60 + isoDate.getMinutes();
    }
  }

  const twelveHour = str.match(
    /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)\b/i,
  );
  if (twelveHour) {
    let hour = Number(twelveHour[1]);
    const minute = twelveHour[2] ? Number(twelveHour[2]) : 0;
    const period = twelveHour[3].toUpperCase();
    if (period === "AM" && hour === 12) hour = 0;
    if (period === "PM" && hour !== 12) hour += 12;
    return hour * 60 + minute;
  }

  const twentyFourHour = str.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (twentyFourHour) {
    return Number(twentyFourHour[1]) * 60 + Number(twentyFourHour[2]);
  }

  return null;
}

/**
 * Reorders sheet rows to match payload.orderedIds (used after dragging untimed items in the app).
 */
function handleReorder_(sheet, payload) {
  const orderedIds = Array.isArray(payload.orderedIds) ? payload.orderedIds : [];
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1 || orderedIds.length === 0) {
    return jsonResponse({ ok: true });
  }

  const range = sheet.getRange(2, 1, lastRow - 1, HEADERS.length);
  const rows = range.getValues();
  const byId = {};
  for (let i = 0; i < rows.length; i++) {
    const rowId = String(rows[i][0] || '').trim();
    if (rowId) {
      byId[rowId] = rows[i];
    }
  }

  const reordered = [];
  const used = {};
  for (let i = 0; i < orderedIds.length; i++) {
    const id = String(orderedIds[i] || '').trim();
    if (id && byId[id] && !used[id]) {
      reordered.push(byId[id]);
      used[id] = true;
    }
  }

  for (let i = 0; i < rows.length; i++) {
    const rowId = String(rows[i][0] || '').trim();
    if (!rowId || !used[rowId]) {
      reordered.push(rows[i]);
    }
  }

  if (reordered.length === rows.length) {
    range.setValues(reordered);
  }

  return jsonResponse({ ok: true });
}

/**
 * Sorts timed rows chronologically while preserving manual positions of untimed rows.
 */
function sortSheetByTimeAndFindRow_(sheet, targetId, newlyAddedId) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;

  const range = sheet.getRange(2, 1, lastRow - 1, HEADERS.length);
  const rows = range.getValues();
  const displayRows = range.getDisplayValues();
  const tz = getSheetTimeZone_(sheet);
  let cellsNormalized = false;

  const entries = rows.map(function (row, idx) {
    const rawTime = row[COL.TIME];
    const cleanTime = formatTimeLabel_(rawTime, displayRows[idx][COL.TIME], tz);
    if (rawTime instanceof Date || /^\d{4}-\d{2}-\d{2}T/.test(String(rawTime || "").trim())) {
      row[COL.TIME] = cleanTime;
      cellsNormalized = true;
    }
    const rawUpdated = row[COL.UPDATED_AT];
    if (rawUpdated instanceof Date || /^\d{4}-\d{2}-\d{2}T/.test(String(rawUpdated || "").trim())) {
      row[COL.UPDATED_AT] = formatTimestampLocal_(rawUpdated, tz);
      cellsNormalized = true;
    }
    const cleanCompletedLabel = formatCompletedLabel_(row[COL.COMPLETED]);
    if (row[COL.COMPLETED] !== cleanCompletedLabel) {
      row[COL.COMPLETED] = cleanCompletedLabel;
      cellsNormalized = true;
    }

    return {
      idx: idx,
      id: String(row[COL.ID] || '').trim(),
      row: row,
      minutes: parseTimeMinutes_(cleanTime || rawTime, tz),
      updatedAt: String(row[COL.UPDATED_AT] || ''),
    };
  });

  const existingWithoutNew = newlyAddedId
    ? entries.filter(function (item) {
        return item.id !== newlyAddedId;
      })
    : entries;

  let lastTimedExistingIdx = -1;
  for (let i = 0; i < existingWithoutNew.length; i++) {
    if (existingWithoutNew[i].minutes !== null) {
      lastTimedExistingIdx = i;
    }
  }

  const topUntimed = [];
  const bottomUntimed = [];
  const anchoredAfterTimed = {};
  let lastSeenTimedId = null;

  for (let i = 0; i < existingWithoutNew.length; i++) {
    const item = existingWithoutNew[i];
    if (item.minutes !== null) {
      lastSeenTimedId = item.id;
      continue;
    }
    if (i > lastTimedExistingIdx) {
      bottomUntimed.push(item);
    } else if (lastSeenTimedId === null) {
      topUntimed.push(item);
    } else {
      if (!anchoredAfterTimed[lastSeenTimedId]) {
        anchoredAfterTimed[lastSeenTimedId] = [];
      }
      anchoredAfterTimed[lastSeenTimedId].push(item);
    }
  }

  if (newlyAddedId) {
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].id === newlyAddedId && entries[i].minutes === null) {
        bottomUntimed.push(entries[i]);
        break;
      }
    }
  }

  const sortedTimed = entries
    .filter(function (item) {
      return item.minutes !== null;
    })
    .sort(function (a, b) {
      if (a.minutes !== b.minutes) return a.minutes - b.minutes;
      const cmp = a.updatedAt.localeCompare(b.updatedAt);
      if (cmp !== 0) return cmp;
      return a.idx - b.idx;
    });

  const sortedEntries = [];
  for (let i = 0; i < topUntimed.length; i++) sortedEntries.push(topUntimed[i]);
  for (let i = 0; i < sortedTimed.length; i++) {
    const timed = sortedTimed[i];
    sortedEntries.push(timed);
    const attached = anchoredAfterTimed[timed.id];
    if (attached) {
      for (let j = 0; j < attached.length; j++) sortedEntries.push(attached[j]);
    }
  }
  for (let i = 0; i < bottomUntimed.length; i++) sortedEntries.push(bottomUntimed[i]);

  const orderChanged = sortedEntries.some(function (entry, idx) {
    return entry.idx !== idx;
  });

  const sortedRows = sortedEntries.map(function (entry) {
    return entry.row;
  });

  if (orderChanged || cellsNormalized) {
    sheet.getRange(2, COL.TIME + 1, lastRow - 1, 1).setNumberFormat("@");
    range.setValues(sortedRows);
  }

  if (!targetId) return -1;
  for (let i = 0; i < sortedRows.length; i++) {
    if (String(sortedRows[i][COL.ID] || '').trim() === targetId) {
      return i + 2;
    }
  }
  return -1;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
