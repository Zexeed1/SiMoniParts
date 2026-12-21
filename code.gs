/**
 * Google Apps Script - SiMoniParts V2.1.6 Enterprise & Mobile (Server Auth + OTP Store + Upsert Row + Backup Drive + Reminder) (Database Google Sheets + Stock + Trash + Audit Log + Email OTP)
 * Pasang di Google Sheets: Extensions > Apps Script > Deploy as Web App
 */
// Helper untuk auto-detect URL /exec saat dijalankan di dalam Google Apps Script HtmlService
function getWebAppUrl() {
  try {
    return ScriptApp.getService().getUrl() || "";
  } catch (e) {
    return "";
  }
}

function hashPasswordGas_(userId, rawPwd) {
  var s = String(rawPwd || "");
  if (/^sha256:[a-f0-9]{64}$/i.test(s)) return s.toLowerCase();
  var uid = String(userId || "").trim().toLowerCase();
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    "SiMoniParts_v215::" + uid + "::" + s,
    Utilities.Charset.UTF_8
  );
  var hex = bytes.map(function(b) {
    var v = (b < 0) ? b + 256 : b;
    return ("0" + v.toString(16)).slice(-2);
  }).join("");
  return "sha256:" + hex;
}

function ensureCoreSheets_(ss) {
  ss = ss || SpreadsheetApp.getActiveSpreadsheet();
  // 1. Pastikan sheet "Akun User" SELALU ada (10 kolom V2.1.6)
  var accSh = ss.getSheetByName("Akun User");
  var aHeaders = ["User ID", "Nama Lengkap", "Role", "Password (SHA-256 Hash)", "Email OTP", "Dibuat Oleh", "Updated At", "Status", "Wajib Ganti Password", "Password Changed At"];
  if (!accSh) {
    accSh = ss.insertSheet("Akun User");
  }
  if (accSh.getLastRow() === 0) {
    var nowIso = new Date().toISOString();
    accSh.getRange(2, 4, 1, 1).setNumberFormat("@");
    accSh.getRange(1, 1, 2, aHeaders.length).setValues([
      aHeaders,
      ["kabeng", "Kepala Bengkel", "Kepala Bengkel", hashPasswordGas_("kabeng", "12345"), "cscdri06524@gmail.com", "system", nowIso, "Aktif", "Tidak", nowIso]
    ]);
    accSh.getRange(1, 1, 1, aHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
    accSh.setFrozenRows(1);
    accSh.autoResizeColumns(1, aHeaders.length);
  }
  // 2. Pastikan sheet "Pengaturan Cabang" SELALU ada (7 kolom V2.1.6)
  var brSh = ss.getSheetByName("Pengaturan Cabang");
  var bHeaders = ["Kode Cabang", "Nama Cabang", "Email Notifikasi OTP", "Alamat Cabang", "No WA Resmi", "Logo Base64", "Updated At"];
  if (!brSh) {
    brSh = ss.insertSheet("Pengaturan Cabang");
  }
  if (brSh.getLastRow() === 0) {
    brSh.getRange(1, 1, 2, bHeaders.length).setValues([
      bHeaders,
      ["CSCDRI", "Capella Service Center", "cscdri06524@gmail.com", "", "", "", new Date().toISOString()]
    ]);
    brSh.getRange(1, 1, 1, bHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
    brSh.setFrozenRows(1);
    brSh.autoResizeColumns(1, 6);
  }
  return { accSh: accSh, brSh: brSh };
}

function readBranchConfig_(ss) {
  var cfg = { code: "CSCDRI", name: "Capella Service Center", otpEmail: "cscdri06524@gmail.com", address: "", wa: "", logo: "", updatedAt: "" };
  var brSh = ss.getSheetByName("Pengaturan Cabang");
  if (brSh && brSh.getLastRow() >= 2) {
    var cols = Math.max(7, brSh.getLastColumn());
    var r = brSh.getRange(2, 1, 1, cols).getValues()[0];
    // Backwards-compatible: V2.1.5 had Updated At at col 4 (index 3)
    var isLegacy4 = cols <= 4 || (r[3] instanceof Date) || (/^\d{4}-\d{2}-\d{2}T/.test(String(r[3] || "")));
    cfg = {
      code: String(r[0] || "CSCDRI").trim() || "CSCDRI",
      name: String(r[1] || "Capella Service Center").trim() || "Capella Service Center",
      otpEmail: String(r[2] || "cscdri06524@gmail.com").trim() || "cscdri06524@gmail.com",
      address: isLegacy4 ? "" : String(r[3] || "").trim(),
      wa: isLegacy4 ? "" : String(r[4] || "").trim(),
      logo: isLegacy4 ? "" : String(r[5] || ""),
      updatedAt: isLegacy4
        ? (r[3] instanceof Date ? r[3].toISOString() : String(r[3] || ""))
        : (r[6] instanceof Date ? r[6].toISOString() : String(r[6] || ""))
    };
  }
  return cfg;
}

function readSafeAccounts_(ss) {
  var map = {};
  var accSh = ss.getSheetByName("Akun User");
  if (accSh && accSh.getLastRow() >= 2) {
    var cols = Math.max(10, accSh.getLastColumn());
    var rows = accSh.getRange(2, 1, accSh.getLastRow() - 1, cols).getValues();
    rows.forEach(function(r) {
      var uid = String(r[0] || "").trim().toLowerCase();
      if (!uid) return;
      map[uid] = {
        userId: uid,
        name: String(r[1] || uid),
        role: String(r[2] || "Part Keeper"),
        // KEAMANAN V2.1.6: password hash TIDAK dikirim ke browser!
        email: String(r[4] || "cscdri06524@gmail.com"),
        createdBy: String(r[5] || "kabeng"),
        updatedAt: r[6] instanceof Date ? r[6].toISOString() : String(r[6] || ""),
        status: String(r[7] || "Aktif").trim() || "Aktif",
        mustChangePassword: String(r[8] || "Tidak").trim().toLowerCase() === "ya",
        passwordChangedAt: r[9] instanceof Date ? r[9].toISOString() : String(r[9] || "")
      };
    });
  }
  return map;
}

function readRawAccountsWithHash_(ss) {
  var map = {};
  var accSh = ss.getSheetByName("Akun User");
  if (accSh && accSh.getLastRow() >= 2) {
    var cols = Math.max(10, accSh.getLastColumn());
    var rows = accSh.getRange(2, 1, accSh.getLastRow() - 1, cols).getValues();
    rows.forEach(function(r) {
      var uid = String(r[0] || "").trim().toLowerCase();
      if (!uid) return;
      map[uid] = {
        userId: uid,
        name: String(r[1] || uid),
        role: String(r[2] || "Part Keeper"),
        passwordHash: hashPasswordGas_(uid, r[3] || "12345"),
        email: String(r[4] || "cscdri06524@gmail.com"),
        createdBy: String(r[5] || "kabeng"),
        updatedAt: r[6] instanceof Date ? r[6].toISOString() : String(r[6] || ""),
        status: String(r[7] || "Aktif").trim() || "Aktif",
        mustChangePassword: String(r[8] || "Tidak").trim().toLowerCase() === "ya",
        passwordChangedAt: r[9] instanceof Date ? r[9].toISOString() : String(r[9] || "")
      };
    });
  }
  return map;
}

function writeAccountsSheet_(ss, rowsArr) {
  var aSheet = ss.getSheetByName("Akun User") || ss.insertSheet("Akun User");
  var aHeaders = ["User ID", "Nama Lengkap", "Role", "Password (SHA-256 Hash)", "Email OTP", "Dibuat Oleh", "Updated At", "Status", "Wajib Ganti Password", "Password Changed At"];
  aSheet.clear();
  var finalA = [aHeaders].concat(rowsArr);
  if (finalA.length >= 2) {
    aSheet.getRange(2, 4, finalA.length - 1, 1).setNumberFormat("@");
  }
  aSheet.getRange(1, 1, finalA.length, aHeaders.length).setValues(finalA);
  aSheet.getRange(1, 1, 1, aHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
  aSheet.setFrozenRows(1);
  aSheet.autoResizeColumns(1, aHeaders.length);
}

// Jalankan fungsi ini 1x dari editor Apps Script (tombol Run) jika ingin langsung membuat sheet Akun User & Pengaturan Cabang
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureCoreSheets_(ss);
  SpreadsheetApp.flush();
  return "OK: Sheet 'Akun User' dan 'Pengaturan Cabang' V2.1.6 siap digunakan.";
}

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var isApiRequest = params.api === "1" || Boolean(params.callback) || params.format === "json";
  if (!isApiRequest) {
    try {
      var rawHtml = HtmlService.createHtmlOutputFromFile("index").getContent();
      var liveExecUrl = getWebAppUrl();
      if (liveExecUrl) {
        rawHtml = rawHtml.replace(
          /const DEFAULT_GAS_URL = '[^']*';/,
          "const DEFAULT_GAS_URL = '" + String(liveExecUrl).replace(/'/g, "") + "';"
        );
      }
      return HtmlService.createHtmlOutput(rawHtml)
        .setTitle("SiMoniParts V2.1.6 - Aplikasi Monitor HLO")
        .addMetaTag("viewport", "width=device-width, initial-scale=1")
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    } catch (htmlErr) {
      // Fallback ke JSON API jika file HTML "index" belum dibuat di Apps Script
    }
  }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureCoreSheets_(ss);
    // Baca fallback dari sheet "Jadwal Janji Pasang"
    var apptFallback = {};
    var apptSheetRead = ss.getSheetByName("Jadwal Janji Pasang");
    if (apptSheetRead && apptSheetRead.getLastRow() >= 2) {
      var apData = apptSheetRead.getRange(2, 1, apptSheetRead.getLastRow() - 1, Math.max(6, apptSheetRead.getLastColumn())).getValues();
      apData.forEach(function(r) {
        var prqKey = String(r[3] || "").trim().toUpperCase();
        if (!prqKey) return;
        var dtVal = r[1] instanceof Date
          ? Utilities.formatDate(r[1], Session.getScriptTimeZone(), "yyyy-MM-dd")
          : String(r[1] || "").trim();
        var pitVal = String(r[2] || "").trim();
        if (pitVal === "-") pitVal = "";
        if (dtVal) {
          apptFallback[prqKey] = { apptDate: dtVal, apptPit: pitVal };
        }
      });
    }

    // Baca fallback dari sheet "Claim C2" agar No Claim tidak pernah hilang
    var claimFallback = {};
    var claimSheetRead = ss.getSheetByName("Claim C2");
    if (claimSheetRead && claimSheetRead.getLastRow() >= 2) {
      var clData = claimSheetRead.getRange(2, 1, claimSheetRead.getLastRow() - 1, Math.max(4, claimSheetRead.getLastColumn())).getValues();
      clData.forEach(function(r) {
        var prqKey = String(r[2] || "").trim().toUpperCase();
        var clNo = String(r[3] || "").trim();
        if (prqKey && clNo) claimFallback[prqKey] = clNo;
      });
    }

    var sheet = ss.getSheetByName("Monitor Hotline");
    var orderList = [];

    if (sheet && sheet.getLastRow() >= 2) {
      var cols = Math.max(22, sheet.getLastColumn());
      var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, cols).getValues();
      var grouped = {};

      data.forEach(function(row, idx) {
        var noPrq = String(row[2] || "").trim();
        if (!noPrq) return;
        if (!grouped[noPrq]) {
          var tgl = row[1] instanceof Date ? Utilities.formatDate(row[1], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(row[1] || "");
          var eta = row[8] instanceof Date ? Utilities.formatDate(row[8], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(row[8] || "");
          var prqUpper = noPrq.toUpperCase();
          var apptDate = row[12] instanceof Date ? Utilities.formatDate(row[12], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(row[12] || "").trim();
          var apptPit = String(row[13] || "").trim();
          if (!apptDate && apptFallback[prqUpper]) {
            apptDate = apptFallback[prqUpper].apptDate;
            if (!apptPit) apptPit = apptFallback[prqUpper].apptPit;
          }
          grouped[noPrq] = {
            id: "gs-" + idx + "-" + noPrq.replace(/[^a-zA-Z0-9]/g, ""),
            noPrq: noPrq,
            tanggal: tgl,
            konsumen: String(row[3] || "-"),
            hp: String(row[4] || ""),
            eta: eta,
            panjar: Number(row[9] || 0),
            catatan: String(row[10] || ""),
            apptDate: apptDate,
            apptPit: apptPit,
            lastWaAt: String(row[14] || ""),
            jaringan: String(row[15] || "CAPELLA SERVICE CENTER"),
            nopol: String(row[16] || ""),
            tipeSm: String(row[17] || ""),
            noRangka: String(row[18] || ""),
            noMesin: String(row[19] || ""),
            noClaim: String(row[20] || "").trim() || (claimFallback[prqUpper] || ""),
            fuHistory: (function() { try { return row[21] ? JSON.parse(String(row[21])) : []; } catch (e) { return []; } })(),
            items: []
          };
          orderList.push(grouped[noPrq]);
        }
        grouped[noPrq].items.push({
          id: "gs-it-" + idx,
          kodeBarang: String(row[5] || "-"),
          namaBarang: String(row[6] || "Part"),
          status: String(row[7] || "None"),
          qty: Number(row[11] || 1)
        });
      });
    }

    // Baca Stock Part jika ada
    var stockItems = [];
    var stockPeriode = "";
    var stockSheet = ss.getSheetByName("Stock Part");
    if (stockSheet && stockSheet.getLastRow() >= 2) {
      var sData = stockSheet.getRange(2, 1, stockSheet.getLastRow() - 1, 10).getValues();
      sData.forEach(function(r) {
        if (!r[1]) return;
        if (!stockPeriode && r[9]) stockPeriode = String(r[9]);
        stockItems.push({
          no: Number(r[0] || 0),
          noPart: String(r[1] || ""),
          namaPart: String(r[2] || ""),
          awal: Number(r[3] || 0),
          masuk: Number(r[4] || 0),
          keluar: Number(r[5] || 0),
          adjust: Number(r[6] || 0),
          akhir: Number(r[7] || 0),
          keterangan: String(r[8] || "")
        });
      });
    }

    // Baca Riwayat Hapus (Trash) jika ada
    var trashList = [];
    var trashSheet = ss.getSheetByName("Riwayat Hapus");
    if (trashSheet && trashSheet.getLastRow() >= 2) {
      var tData = trashSheet.getRange(2, 1, trashSheet.getLastRow() - 1, 8).getValues();
      tData.forEach(function(r) {
        if (r[7]) {
          try { trashList.push(JSON.parse(String(r[7]))); } catch (err) {}
        }
      });
    }

    // Baca Audit Log jika ada
    var logList = [];
    var logSheet = ss.getSheetByName("Audit Log");
    if (logSheet && logSheet.getLastRow() >= 2) {
      var lData = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 6).getValues();
      lData.forEach(function(r) {
        if (!r[0]) return;
        logList.push({
          time: String(r[0] || ""),
          user: String(r[1] || ""),
          role: String(r[2] || ""),
          noPrq: String(r[3] || ""),
          kodePart: String(r[4] || ""),
          detail: String(r[5] || "")
        });
      });
    }

    // Baca Profil User (termasuk foto Base64)
    var profileMap = {};
    var profSheetRead = ss.getSheetByName("Profil User");
    if (profSheetRead && profSheetRead.getLastRow() >= 2) {
      var pCols = Math.max(8, profSheetRead.getLastColumn());
      var pRows = profSheetRead.getRange(2, 1, profSheetRead.getLastRow() - 1, pCols).getValues();
      pRows.forEach(function(r) {
        var uid = String(r[0] || "").trim().toLowerCase();
        if (!uid) return;
        profileMap[uid] = {
          userId: uid,
          name: String(r[1] || ""),
          role: String(r[2] || ""),
          hp: String(r[3] || ""),
          jabatan: String(r[4] || ""),
          bio: String(r[5] || ""),
          photo: String(r[6] || ""),
          updatedAt: String(r[7] || "")
        };
      });
    }

    // Baca Akun User (TANPA password hash - keamanan V2.1.6)
    var accountMap = readSafeAccounts_(ss);
    // Baca Pengaturan Cabang lengkap (7 kolom V2.1.6)
    var branchCfg = readBranchConfig_(ss);

    var outStr = JSON.stringify({
      status: "success",
      orders: orderList,
      stock: stockItems,
      stockPeriode: stockPeriode,
      trash: trashList,
      logs: logList,
      profiles: profileMap,
      accounts: accountMap,
      branch: branchCfg
    });
    if (e && e.parameter && e.parameter.callback) {
      return ContentService.createTextOutput(e.parameter.callback + "(" + outStr + ")")
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
    return ContentService.createTextOutput(outStr)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    var payload = JSON.parse(e.postData.contents);

    // 0. Simpan / Hapus Jadwal Janji Pasang langsung ke Database (cepat & aman)
    if (payload.action === "save_appointment") {
      var ssAppt = SpreadsheetApp.getActiveSpreadsheet();
      var targetPrq = String(payload.noPrq || "").trim();
      var targetPrqUpper = targetPrq.toUpperCase();
      var newApptDate = String(payload.apptDate || "").trim();
      var newApptPit = String(payload.apptPit || "").trim();
      var isDoneOrder = Boolean(payload.isComplete);
      var updatedRows = 0;

      // Update kolom Janji Pasang (M / 13) & Pit/Mekanik (N / 14) di "Monitor Hotline"
      var mhSheet = ssAppt.getSheetByName("Monitor Hotline");
      if (mhSheet && mhSheet.getLastRow() >= 2 && targetPrqUpper) {
        var mhRows = mhSheet.getLastRow() - 1;
        var mhPrqs = mhSheet.getRange(2, 3, mhRows, 1).getValues();
        for (var rIdx = 0; rIdx < mhPrqs.length; rIdx++) {
          if (String(mhPrqs[rIdx][0] || "").trim().toUpperCase() === targetPrqUpper) {
            var dtCell = mhSheet.getRange(rIdx + 2, 13);
            dtCell.setNumberFormat("@");
            dtCell.setValue(isDoneOrder ? "" : newApptDate);
            mhSheet.getRange(rIdx + 2, 14).setValue(isDoneOrder ? "" : newApptPit);
            updatedRows++;
          }
        }
      }

      // Upsert / Hapus di sheet "Jadwal Janji Pasang"
      var apSheet = ssAppt.getSheetByName("Jadwal Janji Pasang") || ssAppt.insertSheet("Jadwal Janji Pasang");
      var apHeaders = ["No", "Tanggal Janji Pasang", "Pit / Mekanik", "No Part Request", "Nama Konsumen", "No HP", "No Polisi", "Jml Item", "Status Ringkas", "Keterangan"];
      var keptRows = [];
      if (apSheet.getLastRow() >= 2) {
        var existingAp = apSheet.getRange(2, 1, apSheet.getLastRow() - 1, apHeaders.length).getValues();
        existingAp.forEach(function(row) {
          var rowPrq = String(row[3] || "").trim().toUpperCase();
          if (rowPrq && rowPrq !== targetPrqUpper) {
            keptRows.push(row);
          }
        });
      }
      if (!isDoneOrder && newApptDate && targetPrq) {
        keptRows.push([
          keptRows.length + 1,
          newApptDate,
          newApptPit || "-",
          targetPrq,
          String(payload.konsumen || "-"),
          String(payload.hp || ""),
          String(payload.nopol || "-"),
          Number(payload.totalItems || 1),
          String(payload.statusSummary || "-"),
          String(payload.catatan || "-")
        ]);
      }
      apSheet.clear();
      var finalAp = [apHeaders];
      keptRows.forEach(function(row, idx) {
        row[0] = idx + 1;
        if (row[1] instanceof Date) {
          row[1] = Utilities.formatDate(row[1], Session.getScriptTimeZone(), "yyyy-MM-dd");
        }
        finalAp.push(row);
      });
      apSheet.getRange(1, 1, finalAp.length, apHeaders.length).setValues(finalAp);
      if (finalAp.length >= 2) {
        apSheet.getRange(2, 2, finalAp.length - 1, 1).setNumberFormat("@");
      }
      apSheet.getRange(1, 1, 1, apHeaders.length).setBackground("#1e3a8a").setFontColor("#ffffff").setFontWeight("bold");
      apSheet.setFrozenRows(1);
      apSheet.autoResizeColumns(1, apHeaders.length);

      // Update sheet "Laporan Hotline" kolom Janji Pasang (N / 14) jika ada
      var lapSheet = ssAppt.getSheetByName("Laporan Hotline");
      if (lapSheet && lapSheet.getLastRow() >= 2 && targetPrqUpper) {
        var lapRows = lapSheet.getLastRow() - 1;
        var lapPrqs = lapSheet.getRange(2, 2, lapRows, 1).getValues();
        for (var lIdx = 0; lIdx < lapPrqs.length; lIdx++) {
          if (String(lapPrqs[lIdx][0] || "").trim().toUpperCase() === targetPrqUpper) {
            var lapDtCell = lapSheet.getRange(lIdx + 2, 14);
            lapDtCell.setNumberFormat("@");
            lapDtCell.setValue((!isDoneOrder && newApptDate) ? newApptDate : "-");
          }
        }
      }

      // Tambah Audit Log jika dikirim
      if (payload.log && payload.log.time) {
        var lgSheet = ssAppt.getSheetByName("Audit Log") || ssAppt.insertSheet("Audit Log");
        if (lgSheet.getLastRow() === 0) {
          lgSheet.getRange(1, 1, 1, 6).setValues([["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"]]);
          lgSheet.getRange(1, 1, 1, 6).setBackground("#1e293b").setFontColor("#ffffff").setFontWeight("bold");
        }
        lgSheet.insertRowAfter(1);
        lgSheet.getRange(2, 1, 1, 6).setValues([[
          payload.log.time || "",
          payload.log.user || "",
          payload.log.role || "",
          payload.log.noPrq || targetPrq,
          payload.log.kodePart || "-",
          payload.log.detail || ""
        ]]);
      }

      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        appointmentSaved: true,
        noPrq: targetPrq,
        apptDate: isDoneOrder ? "" : newApptDate,
        apptPit: isDoneOrder ? "" : newApptPit,
        updatedRows: updatedRows
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0d. Simpan Profil User & Foto (Base64 terkompresi) ke sheet "Profil User"
    if (payload.action === "save_profile") {
      var ssP = SpreadsheetApp.getActiveSpreadsheet();
      var pUid = String(payload.userId || "").trim().toLowerCase();
      if (!pUid) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "User ID kosong" }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var pSheet = ssP.getSheetByName("Profil User") || ssP.insertSheet("Profil User");
      var pHeaders = ["User ID", "Nama Lengkap", "Role", "No HP / WA", "Jabatan", "Bio / Catatan", "Foto Profil (Base64)", "Updated At"];
      var keptP = [];
      if (pSheet.getLastRow() >= 2) {
        var pReadCols = Math.max(pHeaders.length, pSheet.getLastColumn());
        var existingP = pSheet.getRange(2, 1, pSheet.getLastRow() - 1, pReadCols).getValues();
        existingP.forEach(function(row) {
          var rid = String(row[0] || "").trim().toLowerCase();
          if (rid && rid !== pUid) {
            var updStr = row[7] instanceof Date
              ? row[7].toISOString()
              : String(row[7] || "");
            keptP.push([
              rid,
              String(row[1] || ""),
              String(row[2] || ""),
              String(row[3] || ""),
              String(row[4] || ""),
              String(row[5] || ""),
              String(row[6] || ""),
              updStr
            ]);
          }
        });
      }
      var photoStr = String(payload.photo || "").trim();
      if (photoStr.length > 49000) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          message: "Ukuran foto (" + photoStr.length + " karakter) melebihi batas sel Google Sheets (maks 49.000). Pilih foto lain."
        })).setMimeType(ContentService.MimeType.JSON);
      }
      keptP.push([
        pUid,
        String(payload.name || ""),
        String(payload.role || ""),
        String(payload.hp || ""),
        String(payload.jabatan || ""),
        String(payload.bio || ""),
        photoStr,
        String(payload.updatedAt || new Date().toISOString())
      ]);
      pSheet.clear();
      var finalP = [pHeaders].concat(keptP);
      // Format kolom No HP (4) dan Foto Profil (7) sebagai teks polos (@) SEBELUM setValues
      if (finalP.length >= 2) {
        pSheet.getRange(2, 4, finalP.length - 1, 1).setNumberFormat("@");
        pSheet.getRange(2, 7, finalP.length - 1, 1).setNumberFormat("@");
      }
      pSheet.getRange(1, 1, finalP.length, pHeaders.length).setValues(finalP);
      pSheet.getRange(1, 1, 1, pHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
      pSheet.setFrozenRows(1);
      pSheet.setColumnWidth(7, 180);

      if (payload.log && payload.log.time) {
        var lgP = ssP.getSheetByName("Audit Log") || ssP.insertSheet("Audit Log");
        if (lgP.getLastRow() === 0) {
          lgP.getRange(1, 1, 1, 6).setValues([["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"]]);
        }
        lgP.insertRowAfter(1);
        lgP.getRange(2, 1, 1, 6).setValues([[
          payload.log.time || "", payload.log.user || "", payload.log.role || "",
          payload.log.noPrq || "-", payload.log.kodePart || "-", payload.log.detail || ""
        ]]);
      }

      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success", profileSaved: true, userId: pUid, photoLen: photoStr.length
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0b. Simpan No Claim C2 langsung ke Database (cepat & aman)
    if (payload.action === "save_claim") {
      var ssCl = SpreadsheetApp.getActiveSpreadsheet();
      var clPrq = String(payload.noPrq || "").trim();
      var clPrqUpper = clPrq.replace(/^'+/, "").trim().toUpperCase();
      var newClaimNo = String(payload.noClaim || "").trim();
      var clUpdated = 0;

      var mhCl = ssCl.getSheetByName("Monitor Hotline");
      if (mhCl && mhCl.getLastRow() >= 1) {
        // Pastikan header kolom U (21) & V (22) tersedia pada sheet lama
        if (!String(mhCl.getRange(1, 21).getValue() || "").trim()) {
          mhCl.getRange(1, 21).setValue("No Claim").setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
        }
        if (!String(mhCl.getRange(1, 22).getValue() || "").trim()) {
          mhCl.getRange(1, 22).setValue("Riwayat Follow Up").setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
        }
        if (mhCl.getLastRow() >= 2 && clPrqUpper) {
          var mhClRows = mhCl.getLastRow() - 1;
          var mhClPrqs = mhCl.getRange(2, 3, mhClRows, 1).getValues();
          for (var cIdx = 0; cIdx < mhClPrqs.length; cIdx++) {
            var rowPrqNorm = String(mhClPrqs[cIdx][0] || "").replace(/^'+/, "").trim().toUpperCase();
            if (rowPrqNorm === clPrqUpper) {
              var clCell = mhCl.getRange(cIdx + 2, 21);
              clCell.setNumberFormat("@");
              clCell.setValue(newClaimNo);
              clUpdated++;
            }
          }
        }
      }

      var clSheet = ssCl.getSheetByName("Claim C2") || ssCl.insertSheet("Claim C2");
      var clHeaders = ["No", "Tanggal", "No Part Request", "No Claim C2", "Nama Konsumen", "No HP", "No Polisi", "Tipe S/M", "Jml Item", "Status Ringkas", "Keterangan"];
      var keptCl = [];
      if (clSheet.getLastRow() >= 2) {
        var existingCols = Math.max(clHeaders.length, clSheet.getLastColumn());
        var existingCl = clSheet.getRange(2, 1, clSheet.getLastRow() - 1, existingCols).getValues();
        existingCl.forEach(function(row) {
          var rp = String(row[2] || "").replace(/^'+/, "").trim().toUpperCase();
          if (rp && rp !== clPrqUpper) {
            var tglStr = row[1] instanceof Date
              ? Utilities.formatDate(row[1], Session.getScriptTimeZone(), "yyyy-MM-dd")
              : String(row[1] || "");
            keptCl.push([
              0,
              tglStr,
              String(row[2] || "").trim(),
              String(row[3] || "").trim(),
              String(row[4] || "-"),
              String(row[5] || ""),
              String(row[6] || "-"),
              String(row[7] || "-"),
              Number(row[8] || 1),
              String(row[9] || "-"),
              String(row[10] || "-")
            ]);
          }
        });
      }
      if (newClaimNo && clPrq) {
        keptCl.push([
          keptCl.length + 1,
          String(payload.tanggal || ""),
          clPrq,
          newClaimNo,
          String(payload.konsumen || "-"),
          String(payload.hp || ""),
          String(payload.nopol || "-"),
          String(payload.tipeSm || "-"),
          Number(payload.totalItems || 1),
          String(payload.statusSummary || "-"),
          String(payload.catatan || "-")
        ]);
      }
      clSheet.clear();
      var finalCl = [clHeaders];
      keptCl.forEach(function(row, idx) { row[0] = idx + 1; finalCl.push(row); });
      clSheet.getRange(1, 1, finalCl.length, clHeaders.length).setValues(finalCl);
      if (finalCl.length >= 2) {
        clSheet.getRange(2, 3, finalCl.length - 1, 2).setNumberFormat("@");
      }
      clSheet.getRange(1, 1, 1, clHeaders.length).setBackground("#581c87").setFontColor("#ffffff").setFontWeight("bold");
      clSheet.setFrozenRows(1);
      clSheet.autoResizeColumns(1, clHeaders.length);

      if (payload.log && payload.log.time) {
        var lgCl = ssCl.getSheetByName("Audit Log") || ssCl.insertSheet("Audit Log");
        if (lgCl.getLastRow() === 0) {
          lgCl.getRange(1, 1, 1, 6).setValues([["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"]]);
        }
        lgCl.insertRowAfter(1);
        lgCl.getRange(2, 1, 1, 6).setValues([[
          payload.log.time || "", payload.log.user || "", payload.log.role || "",
          payload.log.noPrq || clPrq, payload.log.kodePart || "-", payload.log.detail || ""
        ]]);
      }

      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success", claimSaved: true, noPrq: clPrq, noClaim: newClaimNo, updatedRows: clUpdated
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0c. Simpan Riwayat Follow Up (Timeline) langsung ke Database
    if (payload.action === "save_followup") {
      var ssFu = SpreadsheetApp.getActiveSpreadsheet();
      var fuPrq = String(payload.noPrq || "").trim();
      var fuPrqUpper = fuPrq.toUpperCase();
      var fuNote = String(payload.catatan || "").trim();
      var fuHistJson = JSON.stringify(Array.isArray(payload.fuHistory) ? payload.fuHistory : []);

      var mhFu = ssFu.getSheetByName("Monitor Hotline");
      if (mhFu && mhFu.getLastRow() >= 2 && fuPrqUpper) {
        if (mhFu.getLastColumn() < 22) {
          mhFu.getRange(1, 22).setValue("Riwayat Follow Up");
        }
        var mhFuRows = mhFu.getLastRow() - 1;
        var mhFuPrqs = mhFu.getRange(2, 3, mhFuRows, 1).getValues();
        for (var fIdx = 0; fIdx < mhFuPrqs.length; fIdx++) {
          if (String(mhFuPrqs[fIdx][0] || "").trim().toUpperCase() === fuPrqUpper) {
            mhFu.getRange(fIdx + 2, 11).setValue(fuNote);
            mhFu.getRange(fIdx + 2, 22).setValue(fuHistJson);
          }
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ status: "success", followupSaved: true }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // === V2.1.6: SERVER-SIDE LOGIN (Hash TIDAK pernah dikirim ke browser) ===
    if (payload.action === "login") {
      var ssL = SpreadsheetApp.getActiveSpreadsheet();
      ensureCoreSheets_(ssL);
      var lUid = String(payload.userId || "").trim().toLowerCase();
      var lPwd = String(payload.password || "");
      var rawAccs = readRawAccountsWithHash_(ssL);
      var accRec = rawAccs[lUid];
      if (!accRec) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error", message: "password yang anda masukkan salah"
        })).setMimeType(ContentService.MimeType.JSON);
      }
      if (String(accRec.status || "Aktif").toLowerCase() === "nonaktif") {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error", message: "Akun ini sedang dinonaktifkan oleh Kepala Bengkel."
        })).setMimeType(ContentService.MimeType.JSON);
      }
      var candidateHash = hashPasswordGas_(lUid, lPwd);
      if (candidateHash !== accRec.passwordHash.toLowerCase()) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error", message: "password yang anda masukkan salah"
        })).setMimeType(ContentService.MimeType.JSON);
      }
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        user: {
          userId: accRec.userId,
          name: accRec.name,
          role: accRec.role,
          email: accRec.email,
          status: accRec.status,
          mustChangePassword: accRec.mustChangePassword
        },
        branch: readBranchConfig_(ssL)
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // === V2.1.6: TOGGLE STATUS AKUN (Aktif / Nonaktif tanpa hapus Audit Log) ===
    if (payload.action === "toggle_account_status") {
      var ssT = SpreadsheetApp.getActiveSpreadsheet();
      ensureCoreSheets_(ssT);
      var tUid = String(payload.userId || "").trim().toLowerCase();
      var newStat = String(payload.status || "Aktif").trim();
      if (!tUid || tUid === "kabeng") {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Akun kabeng tidak dapat dinonaktifkan." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var rawT = readRawAccountsWithHash_(ssT);
      if (!rawT[tUid]) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Akun tidak ditemukan." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      rawT[tUid].status = newStat;
      rawT[tUid].updatedAt = new Date().toISOString();
      var tRows = Object.keys(rawT).map(function(k) {
        var a = rawT[k];
        return [a.userId, a.name, a.role, a.passwordHash, a.email, a.createdBy, a.updatedAt, a.status, a.mustChangePassword ? "Ya" : "Tidak", a.passwordChangedAt || ""];
      });
      writeAccountsSheet_(ssT, tRows);
      if (payload.log && payload.log.time) {
        var lgT = ssT.getSheetByName("Audit Log") || ssT.insertSheet("Audit Log");
        if (lgT.getLastRow() === 0) lgT.getRange(1, 1, 1, 6).setValues([["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"]]);
        lgT.insertRowAfter(1);
        lgT.getRange(2, 1, 1, 6).setValues([[payload.log.time || "", payload.log.user || "", payload.log.role || "", payload.log.noPrq || "-", payload.log.kodePart || "-", payload.log.detail || ""]]);
      }
      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({ status: "success", updated: true, userId: tUid, newStatus: newStat }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // === V2.1.6: VERIFIKASI OTP DI SERVER & UPDATE PASSWORD ===
    if (payload.action === "verify_otp_reset_password") {
      var ssV = SpreadsheetApp.getActiveSpreadsheet();
      ensureCoreSheets_(ssV);
      var vUid = String(payload.userId || "").trim().toLowerCase();
      var vOtp = String(payload.otp || "").trim();
      var vNewPwd = String(payload.newPassword || "");
      if (!vUid || vNewPwd.length < 4) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Data tidak valid." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var propsV = PropertiesService.getScriptProperties();
      var rawStore = propsV.getProperty("OTP_" + vUid);
      if (!rawStore) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Kode OTP belum diminta atau sudah kedaluwarsa." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var storedObj = JSON.parse(rawStore);
      if (Date.now() > Number(storedObj.exp || 0)) {
        propsV.deleteProperty("OTP_" + vUid);
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Kode OTP sudah kedaluwarsa (lebih dari 10 menit)." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      if (String(storedObj.otp || "") !== vOtp) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Kode OTP tidak cocok." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var rawV = readRawAccountsWithHash_(ssV);
      if (!rawV[vUid]) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Akun tidak ditemukan." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var nowV = new Date().toISOString();
      rawV[vUid].passwordHash = hashPasswordGas_(vUid, vNewPwd);
      rawV[vUid].mustChangePassword = false;
      rawV[vUid].passwordChangedAt = nowV;
      rawV[vUid].updatedAt = nowV;
      var vRows = Object.keys(rawV).map(function(k) {
        var a = rawV[k];
        return [a.userId, a.name, a.role, a.passwordHash, a.email, a.createdBy, a.updatedAt, a.status, a.mustChangePassword ? "Ya" : "Tidak", a.passwordChangedAt || ""];
      });
      writeAccountsSheet_(ssV, vRows);
      propsV.deleteProperty("OTP_" + vUid);
      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({ status: "success", passwordUpdated: true, userId: vUid }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // === V2.1.6: BACKUP SNAPSHOT JSON KE GOOGLE DRIVE ===
    if (payload.action === "backup_now") {
      var bkRes = backupDatabaseToDrive();
      return ContentService.createTextOutput(JSON.stringify(bkRes))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // === V2.1.6: AKTIFKAN PENGINGAT HARIAN OTOMATIS (08:00) ===
    if (payload.action === "setup_daily_reminder") {
      var trgRes = setupDailyReminderTrigger();
      return ContentService.createTextOutput(JSON.stringify(trgRes))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // === V2.1.6: UPSERT ORDER PER BARIS (TANPA sheet.clear()) ===
    if (payload.action === "upsert_order" && payload.order && payload.order.noPrq) {
      var ssU = SpreadsheetApp.getActiveSpreadsheet();
      var uSheet = ssU.getSheetByName("Monitor Hotline");
      if (uSheet && uSheet.getLastRow() >= 2) {
        var ordU = payload.order;
        var targetPrq = String(ordU.noPrq || "").trim().toUpperCase();
        var uHeadersLen = Math.max(22, uSheet.getLastColumn());
        var uData = uSheet.getRange(2, 1, uSheet.getLastRow() - 1, uHeadersLen).getValues();
        var keepRows = uData.filter(function(r) {
          return String(r[0] || "").trim().toUpperCase() !== targetPrq;
        });
        var newItems = Array.isArray(ordU.items) && ordU.items.length > 0 ? ordU.items : [{ kodePart: "-", namaPart: "-", qty: 1, harga: 0, status: "None", catatan: "" }];
        newItems.forEach(function(it) {
          keepRows.push([
            ordU.noPrq || "", ordU.tanggalOrder || "", ordU.konsumen || "", ordU.hp || "",
            ordU.panjar || 0, ordU.estimasi || "", ordU.catatanOrder || "",
            it.kodePart || "", it.namaPart || "", it.qty || 1, it.harga || 0,
            it.status || "None", it.catatan || "", ordU.updatedBy || "", ordU.updatedAt || new Date().toISOString(),
            ordU.jaringan || "", ordU.nopol || "", ordU.tipeSm || "", ordU.noRangka || "", ordU.noMesin || "",
            ordU.apptDate || "", ordU.noClaim || ""
          ]);
        });
        // Tulis ulang hanya baris data dengan aman (header row 1 utuh)
        if (uSheet.getLastRow() > 1) {
          uSheet.getRange(2, 1, uSheet.getLastRow() - 1, uHeadersLen).clearContent();
        }
        if (keepRows.length > 0) {
          uSheet.getRange(2, 1, keepRows.length, 22).setValues(keepRows.map(function(rr) {
            while (rr.length < 22) rr.push("");
            return rr.slice(0, 22);
          }));
        }
        SpreadsheetApp.flush();
        return ContentService.createTextOutput(JSON.stringify({ status: "success", upserted: true, noPrq: ordU.noPrq }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    // 0e. Simpan / Buat / Update Akun & Password ke sheet "Akun User" (V2.1.6)
    if (payload.action === "save_account") {
      var ssA = SpreadsheetApp.getActiveSpreadsheet();
      ensureCoreSheets_(ssA);
      var aUid = String(payload.userId || "").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "");
      if (!aUid) {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "User ID tidak valid." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var rawAll = readRawAccountsWithHash_(ssA);
      var prevA = rawAll[aUid] || null;
      var nowA = new Date().toISOString();
      var nextPwdHash = payload.password
        ? hashPasswordGas_(aUid, payload.password)
        : (prevA ? prevA.passwordHash : hashPasswordGas_(aUid, "12345"));
      rawAll[aUid] = {
        userId: aUid,
        name: String(payload.name || (prevA ? prevA.name : aUid)),
        role: String(payload.role || (prevA ? prevA.role : (aUid === "kabeng" ? "Kepala Bengkel" : "Part Keeper"))),
        passwordHash: nextPwdHash,
        email: String(payload.email || (prevA ? prevA.email : "cscdri06524@gmail.com")),
        createdBy: String(payload.createdBy || (prevA ? prevA.createdBy : "kabeng")),
        updatedAt: nowA,
        status: String(payload.status || (prevA ? prevA.status : "Aktif")),
        mustChangePassword: payload.mustChangePassword !== undefined ? Boolean(payload.mustChangePassword) : (prevA ? prevA.mustChangePassword : false),
        passwordChangedAt: payload.password ? nowA : (prevA ? prevA.passwordChangedAt : nowA)
      };
      var rowsA = Object.keys(rawAll).map(function(k) {
        var a = rawAll[k];
        return [a.userId, a.name, a.role, a.passwordHash, a.email, a.createdBy, a.updatedAt, a.status, a.mustChangePassword ? "Ya" : "Tidak", a.passwordChangedAt || ""];
      });
      writeAccountsSheet_(ssA, rowsA);
      if (payload.log && payload.log.time) {
        var lgA = ssA.getSheetByName("Audit Log") || ssA.insertSheet("Audit Log");
        if (lgA.getLastRow() === 0) lgA.getRange(1, 1, 1, 6).setValues([["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"]]);
        lgA.insertRowAfter(1);
        lgA.getRange(2, 1, 1, 6).setValues([[payload.log.time || "", payload.log.user || "", payload.log.role || "", payload.log.noPrq || "-", payload.log.kodePart || "-", payload.log.detail || ""]]);
      }
      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success", accountSaved: true, userId: aUid
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0f. Hapus Akun non-kabeng dari sheet "Akun User" (V2.1.5)
    if (payload.action === "delete_account") {
      var ssD = SpreadsheetApp.getActiveSpreadsheet();
      var delUid = String(payload.userId || "").trim().toLowerCase();
      if (!delUid || delUid === "kabeng") {
        return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "Akun utama kabeng tidak dapat dihapus." }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var dSheet = ssD.getSheetByName("Akun User");
      if (dSheet && dSheet.getLastRow() >= 2) {
        var dHeaders = ["User ID", "Nama Lengkap", "Role", "Password", "Email OTP", "Dibuat Oleh", "Updated At"];
        var keptD = [];
        var existingD = dSheet.getRange(2, 1, dSheet.getLastRow() - 1, Math.max(dHeaders.length, dSheet.getLastColumn())).getValues();
        existingD.forEach(function(row) {
          var rid = String(row[0] || "").trim().toLowerCase();
          if (rid && rid !== delUid) {
            keptD.push([
              rid, String(row[1] || rid), String(row[2] || "Part Keeper"), hashPasswordGas_(rid, row[3] || "12345"),
              String(row[4] || "cscdri06524@gmail.com"), String(row[5] || "kabeng"),
              row[6] instanceof Date ? row[6].toISOString() : String(row[6] || "")
            ]);
          }
        });
        dSheet.clear();
        var finalD = [dHeaders].concat(keptD);
        if (finalD.length >= 2) dSheet.getRange(2, 4, finalD.length - 1, 1).setNumberFormat("@");
        dSheet.getRange(1, 1, finalD.length, dHeaders.length).setValues(finalD);
        dSheet.getRange(1, 1, 1, dHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
        dSheet.setFrozenRows(1);
      }
      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success", accountDeleted: true, userId: delUid
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0g. Simpan Pengaturan Cabang Lengkap (7 kolom Multi-Cabang V2.1.6)
    if (payload.action === "save_branch_config") {
      var ssB = SpreadsheetApp.getActiveSpreadsheet();
      var bSheet = ssB.getSheetByName("Pengaturan Cabang") || ssB.insertSheet("Pengaturan Cabang");
      var bHeaders = ["Kode Cabang", "Nama Cabang", "Email Notifikasi OTP", "Alamat Cabang", "No WA Resmi", "Logo Base64", "Updated At"];
      var bCode = String(payload.code || "CSCDRI").trim().toUpperCase() || "CSCDRI";
      var bName = String(payload.name || "Capella Service Center").trim() || "Capella Service Center";
      var bEmail = String(payload.otpEmail || "cscdri06524@gmail.com").trim() || "cscdri06524@gmail.com";
      var bAddr = String(payload.address || "").trim();
      var bWa = String(payload.wa || "").trim();
      var bLogo = String(payload.logo || "");
      if (bLogo.length > 35000) bLogo = "";
      var nowIsoB = new Date().toISOString();
      bSheet.clear();
      bSheet.getRange(2, 5, 1, 2).setNumberFormat("@");
      bSheet.getRange(1, 1, 2, bHeaders.length).setValues([
        bHeaders,
        [bCode, bName, bEmail, bAddr, bWa, bLogo, nowIsoB]
      ]);
      bSheet.getRange(1, 1, 1, bHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
      bSheet.setFrozenRows(1);
      bSheet.autoResizeColumns(1, 5);
      if (payload.log && payload.log.time) {
        var bLogSheet = ssB.getSheetByName("Audit Log") || ssB.insertSheet("Audit Log");
        if (bLogSheet.getLastRow() === 0) {
          bLogSheet.getRange(1, 1, 1, 6).setValues([["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"]]);
          bLogSheet.getRange(1, 1, 1, 6).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
        }
        bLogSheet.insertRowAfter(1);
        bLogSheet.getRange(2, 1, 1, 6).setValues([[
          payload.log.time || "", payload.log.user || "", payload.log.role || "",
          payload.log.noPrq || "-", payload.log.kodePart || "-", payload.log.detail || ""
        ]]);
      }
      SpreadsheetApp.flush();
      return ContentService.createTextOutput(JSON.stringify({
        status: "success", branchSaved: true, code: bCode, name: bName, otpEmail: bEmail, address: bAddr, wa: bWa, logo: bLogo, updatedAt: nowIsoB
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 1. Jika permintaan kirim email OTP Lupa Password
    if (payload.action === "send_reset_email") {
      var ssE = SpreadsheetApp.getActiveSpreadsheet();
      var reqUid = String(payload.userId || "").trim().toLowerCase();
      var dbEmail = "";
      var accShE = ssE.getSheetByName("Akun User");
      if (reqUid && accShE && accShE.getLastRow() >= 2) {
        var rowsE = accShE.getRange(2, 1, accShE.getLastRow() - 1, Math.max(5, accShE.getLastColumn())).getValues();
        for (var ie = 0; ie < rowsE.length; ie++) {
          if (String(rowsE[ie][0] || "").trim().toLowerCase() === reqUid) {
            dbEmail = String(rowsE[ie][4] || "").trim();
            break;
          }
        }
      }
      var targetEmail = dbEmail || String(payload.email || "").trim();
      if (!targetEmail || targetEmail.indexOf("@") === -1) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error", message: "Email untuk User ID ini belum terdaftar di database."
        })).setMimeType(ContentService.MimeType.JSON);
      }
      var purposeLabel = payload.purpose === "change_password" ? "Ganti Password" : "Reset Password";
      var brLabel = String(payload.branchName || "SiMoniParts");
      var serverOtp = String(Math.floor(100000 + Math.random() * 900000));
      if (reqUid) {
        PropertiesService.getScriptProperties().setProperty("OTP_" + reqUid, JSON.stringify({
          otp: serverOtp,
          exp: Date.now() + 10 * 60 * 1000
        }));
      }
      payload.otp = serverOtp;
      MailApp.sendEmail({
        to: targetEmail,
        subject: "Kode OTP " + purposeLabel + " - " + brLabel + " (" + payload.userId + ")",
        body: "Halo Kepala Bengkel / Admin " + brLabel + ",\n\n"
          + "Terdapat permintaan " + purposeLabel + " untuk akun: " + payload.userId + "\n"
          + "Kode OTP (6 angka): " + payload.otp + "\n\n"
          + "Masukkan kode OTP ini di aplikasi SiMoniParts V2.1.6 untuk melanjutkan. Jika bukan Anda, abaikan email ini."
      });
      return ContentService.createTextOutput(JSON.stringify({ status: "sent", email: targetEmail }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // PROTEKSI ANTI-HAPUS (WAJIB): Jangan pernah menghapus sheet jika payload.action tidak dikenal
    // atau jika payload.data bukan array yang valid!
    if (payload.action && payload.action !== "full_sync") {
      return ContentService.createTextOutput(JSON.stringify({
        status: "ignored",
        message: "Action tidak dikenal (data sheet aman & tidak disentuh): " + payload.action
      })).setMimeType(ContentService.MimeType.JSON);
    }
    if (!Array.isArray(payload.data)) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Ditolak demi keamanan: payload.data tidak valid. Data spreadsheet tidak disentuh."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Export Data Hotline (Format Spreadsheet Standar + Appointment & WA)
    var rows = payload.data;
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Monitor Hotline") || ss.insertSheet("Monitor Hotline");

    // Proteksi tambahan: cegah penghapusan massal tanpa konfirmasi eksplisit
    if (rows.length === 0 && sheet.getLastRow() >= 2 && payload.allowClear !== true) {
      return ContentService.createTextOutput(JSON.stringify({
        status: "error",
        message: "Ditolak demi keamanan: mengirim data kosong ke sheet yang masih berisi data."
      })).setMimeType(ContentService.MimeType.JSON);
    }
    sheet.clear();

    var headers = [
      "NO", "Tanggal", "No Part Request", "Nama Konsumen", "No HP",
      "Kode Barang", "Nama Barang", "Status Barang", "ETA",
      "Panjar Konsumen", "Keterangan Follow UP", "Qty",
      "Janji Pasang", "Pit / Mekanik", "Terakhir WA",
      "Jaringan", "No Polisi", "Tipe S/M", "No Rangka", "No Mesin", "No Claim", "Riwayat Follow Up"
    ];

    var statusColors = {
      "None": "#fecaca",
      "Pending": "#fde68a",
      "Ready": "#bfdbfe",
      "Complete": "#a7f3d0"
    };

    var values = [headers];
    var counts = { None: 0, Pending: 0, Ready: 0, Complete: 0 };

    rows.forEach(function(r, idx) {
      var st = r.status || "None";
      if (counts[st] !== undefined) counts[st]++;
      values.push([
        idx + 1,
        r.tanggal || "",
        r.noPrq || "",
        r.konsumen || "",
        r.hp || "",
        r.kodeBarang || "",
        r.namaBarang || "",
        st,
        r.eta || "",
        Number(r.panjar || 0),
        r.catatan || "",
        Number(r.qty || 1),
        r.apptDate || "",
        r.apptPit || "",
        r.lastWaAt || "",
        r.jaringan || "CAPELLA SERVICE CENTER",
        r.nopol || "",
        r.tipeSm || "",
        r.noRangka || "",
        r.noMesin || "",
        r.noClaim || "",
        r.fuHistory ? JSON.stringify(r.fuHistory) : "[]"
      ]);
    });

    sheet.getRange(1, 1, values.length, headers.length).setValues(values);
    if (values.length >= 2) {
      sheet.getRange(2, 13, values.length - 1, 1).setNumberFormat("@");
      sheet.getRange(2, 21, values.length - 1, 1).setNumberFormat("@");
    }
    sheet.getRange(1, 1, 1, headers.length)
      .setBackground("#0f172a")
      .setFontColor("#ffffff")
      .setFontWeight("bold");
    sheet.setFrozenRows(1);

    for (var i = 1; i < values.length; i++) {
      var stVal = values[i][7];
      if (statusColors[stVal]) {
        sheet.getRange(i + 1, 8).setBackground(statusColors[stVal]).setFontWeight("bold");
      }
    }
    sheet.autoResizeColumns(1, headers.length);

    // 3. Sheet Laporan Rekap Per Konsumen / PRQ
    var lap = ss.getSheetByName("Laporan Hotline") || ss.insertSheet("Laporan Hotline");
    lap.clear();
    var lapHeaders = [
      "No", "No Part Request", "Tanggal", "Nama Konsumen", "No HP",
      "Jml Item", "None", "Pending", "Ready", "Complete",
      "ETA", "Status SLA", "Panjar Konsumen", "Janji Pasang", "Keterangan Follow UP"
    ];
    var groupedLap = {};
    var lapList = [];
    var todayStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    rows.forEach(function(r) {
      var prq = r.noPrq || "-";
      if (!groupedLap[prq]) {
        groupedLap[prq] = {
          noPrq: prq, tanggal: r.tanggal || "", konsumen: r.konsumen || "", hp: r.hp || "",
          total: 0, None: 0, Pending: 0, Ready: 0, Complete: 0,
          eta: r.eta || "", panjar: Number(r.panjar || 0), apptDate: r.apptDate || "", catatan: r.catatan || ""
        };
        lapList.push(groupedLap[prq]);
      }
      var g = groupedLap[prq];
      g.total++;
      var st = r.status || "None";
      if (g[st] !== undefined) g[st]++;
    });
    var lapValues = [lapHeaders];
    lapList.forEach(function(g, idx) {
      var isDone = g.Complete === g.total && g.total > 0;
      var hasPendingOrNone = (g.None + g.Pending) > 0;
      var isOverdue = hasPendingOrNone && g.eta && g.eta < todayStr;
      var sla = isDone ? "Selesai" : (isOverdue ? "OVERDUE (Lewat ETA)" : "On Track");
      lapValues.push([
        idx + 1, g.noPrq, g.tanggal, g.konsumen, g.hp,
        g.total, g.None, g.Pending, g.Ready, g.Complete,
        g.eta || "-", sla, g.panjar, g.apptDate || "-", g.catatan
      ]);
    });
    lap.getRange(1, 1, lapValues.length, lapHeaders.length).setValues(lapValues);
    lap.getRange(1, 1, 1, lapHeaders.length).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
    lap.setFrozenRows(1);
    lap.autoResizeColumns(1, lapHeaders.length);

    // 3b. Sheet Khusus Jadwal Janji Pasang
    var apptSheet = ss.getSheetByName("Jadwal Janji Pasang") || ss.insertSheet("Jadwal Janji Pasang");
    apptSheet.clear();
    var apptHeaders = ["No", "Tanggal Janji Pasang", "Pit / Mekanik", "No Part Request", "Nama Konsumen", "No HP", "No Polisi", "Jml Item", "Status Ringkas", "Keterangan"];
    var apptValues = [apptHeaders];
    var apptIdx = 1;
    lapList.forEach(function(g) {
      var isDoneAppt = g.Complete === g.total && g.total > 0;
      if (g.apptDate && !isDoneAppt) {
        var matchingRow = rows.filter(function(x) { return x.noPrq === g.noPrq; })[0] || {};
        var stSummary = "Ready: " + g.Ready + " | Pending: " + g.Pending + " | None: " + g.None + " | Complete: " + g.Complete;
        apptValues.push([
          apptIdx++,
          g.apptDate,
          matchingRow.apptPit || "-",
          g.noPrq,
          g.konsumen,
          g.hp,
          matchingRow.nopol || "-",
          g.total,
          stSummary,
          g.catatan || "-"
        ]);
      }
    });
    apptSheet.getRange(1, 1, apptValues.length, apptHeaders.length).setValues(apptValues);
    if (apptValues.length >= 2) {
      apptSheet.getRange(2, 2, apptValues.length - 1, 1).setNumberFormat("@");
    }
    apptSheet.getRange(1, 1, 1, apptHeaders.length).setBackground("#1e3a8a").setFontColor("#ffffff").setFontWeight("bold");
    apptSheet.setFrozenRows(1);
    apptSheet.autoResizeColumns(1, apptHeaders.length);

    // 3c. Sheet Khusus Barang Claim C2
    var claimSheet = ss.getSheetByName("Claim C2") || ss.insertSheet("Claim C2");
    claimSheet.clear();
    var claimHeaders = ["No", "Tanggal", "No Part Request", "No Claim C2", "Nama Konsumen", "No HP", "No Polisi", "Tipe S/M", "Jml Item", "Status Ringkas", "Keterangan"];
    var claimValues = [claimHeaders];
    var claimIdx = 1;
    lapList.forEach(function(g) {
      var gPrqUpper = String(g.noPrq || "").replace(/^'+/, "").trim().toUpperCase();
      var matchingClaimRows = rows.filter(function(x) { return String(x.noPrq || "").replace(/^'+/, "").trim().toUpperCase() === gPrqUpper; });
      var matchingClaimRow = matchingClaimRows.filter(function(x) { return String(x.noClaim || "").trim(); })[0] || matchingClaimRows[0] || {};
      var clNoVal = String(matchingClaimRow.noClaim || "").trim();
      if (clNoVal) {
        var stSum = "Ready: " + g.Ready + " | Pending: " + g.Pending + " | None: " + g.None + " | Complete: " + g.Complete;
        claimValues.push([
          claimIdx++,
          g.tanggal || "",
          g.noPrq,
          clNoVal,
          g.konsumen,
          g.hp,
          matchingClaimRow.nopol || "-",
          matchingClaimRow.tipeSm || "-",
          g.total,
          stSum,
          g.catatan || "-"
        ]);
      }
    });
    claimSheet.getRange(1, 1, claimValues.length, claimHeaders.length).setValues(claimValues);
    if (claimValues.length >= 2) {
      claimSheet.getRange(2, 4, claimValues.length - 1, 1).setNumberFormat("@");
    }
    claimSheet.getRange(1, 1, 1, claimHeaders.length).setBackground("#581c87").setFontColor("#ffffff").setFontWeight("bold");
    claimSheet.setFrozenRows(1);
    claimSheet.autoResizeColumns(1, claimHeaders.length);

    // 4. Sheet Ringkasan
    var dash = ss.getSheetByName("Dashboard Ringkasan") || ss.insertSheet("Dashboard Ringkasan");
    dash.clear();
    dash.getRange(1, 1, 6, 3).setValues([
      ["RINGKASAN STATUS BARANG", "Jumlah Item", "Keterangan"],
      ["Total Item Hotline", rows.length, "Seluruh item part yang dipesan"],
      ["1. None", counts.None, "Barang belum masuk DOP (Perlu follow up MD)"],
      ["2. Pending", counts.Pending, "Barang sudah masuk ke dalam DOP"],
      ["3. Ready", counts.Ready, "Barang sudah ada di gudang"],
      ["4. Complete", counts.Complete, "Barang sudah di tangan konsumen"]
    ]);
    dash.getRange(1, 1, 1, 3).setBackground("#0f172a").setFontColor("#ffffff").setFontWeight("bold");
    dash.autoResizeColumns(1, 3);

    // 5. Sheet Stock Part
    if (Array.isArray(payload.stock)) {
      var stockSheet = ss.getSheetByName("Stock Part") || ss.insertSheet("Stock Part");
      stockSheet.clear();
      var sHeaders = ["NO", "NO PART", "NAMA PART", "AWAL", "MASUK", "KELUAR", "ADJUST", "AKHIR", "KETERANGAN", "PERIODE"];
      var sValues = [sHeaders];
      payload.stock.forEach(function(s, i) {
        sValues.push([
          s.no || (i + 1), s.noPart || "", s.namaPart || "",
          Number(s.awal || 0), Number(s.masuk || 0), Number(s.keluar || 0),
          Number(s.adjust || 0), Number(s.akhir || 0), s.keterangan || "", payload.stockPeriode || ""
        ]);
      });
      stockSheet.getRange(1, 1, sValues.length, sHeaders.length).setValues(sValues);
      stockSheet.getRange(1, 1, 1, sHeaders.length).setBackground("#0f766e").setFontColor("#ffffff").setFontWeight("bold");
      stockSheet.setFrozenRows(1);
      stockSheet.autoResizeColumns(1, sHeaders.length);
    }

    // 6. Sheet Riwayat Hapus (Recycle Bin)
    if (Array.isArray(payload.trash)) {
      var trashSheet = ss.getSheetByName("Riwayat Hapus") || ss.insertSheet("Riwayat Hapus");
      trashSheet.clear();
      var tHeaders = ["No PRQ", "Tanggal", "Konsumen", "No HP", "Jml Item", "Alasan Hapus", "Waktu Hapus", "JSON Backup"];
      var tValues = [tHeaders];
      payload.trash.forEach(function(t) {
        tValues.push([
          t.noPrq || "", t.tanggal || "", t.konsumen || "", t.hp || "",
          (t.items || []).length, t.deletedReason || "", t.deletedAt || "", JSON.stringify(t)
        ]);
      });
      trashSheet.getRange(1, 1, tValues.length, tHeaders.length).setValues(tValues);
      trashSheet.getRange(1, 1, 1, tHeaders.length).setBackground("#b45309").setFontColor("#ffffff").setFontWeight("bold");
      trashSheet.setFrozenRows(1);
    }

    // 7. Sheet Audit Log
    if (Array.isArray(payload.logs)) {
      var logSheet = ss.getSheetByName("Audit Log") || ss.insertSheet("Audit Log");
      logSheet.clear();
      var lHeaders = ["Waktu", "User", "Role", "No PRQ", "Kode Part", "Aktivitas / Detail"];
      var lValues = [lHeaders];
      payload.logs.slice(0, 200).forEach(function(l) {
        lValues.push([l.time || "", l.user || "", l.role || "", l.noPrq || "", l.kodePart || "", l.detail || ""]);
      });
      logSheet.getRange(1, 1, lValues.length, lHeaders.length).setValues(lValues);
      logSheet.getRange(1, 1, 1, lHeaders.length).setBackground("#1e293b").setFontColor("#ffffff").setFontWeight("bold");
      logSheet.setFrozenRows(1);
      logSheet.autoResizeColumns(1, lHeaders.length);
    }

    SpreadsheetApp.flush();
    return ContentService.createTextOutput(JSON.stringify({ status: "success", total: rows.length }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

// === Native Apps Script RPC Helpers (Bebas CORS lintas akun Gmail & browser) ===
function apiGetBootstrap() {
  return doGet({ parameter: { api: "1" } }).getContent();
}

function apiPostAction(payloadStr) {
  return doPost({ postData: { contents: String(payloadStr || "{}") } }).getContent();
}

function apiGetAccountsQuick() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureCoreSheets_(ss);
    return JSON.stringify({
      status: "success",
      accounts: readSafeAccounts_(ss),
      branch: readBranchConfig_(ss)
    });
  } catch (err) {
    return JSON.stringify({ status: "error", message: err.toString() });
  }
}

function apiLogin(userId, plainPassword) {
  return doPost({
    postData: { contents: JSON.stringify({ action: "login", userId: userId, password: plainPassword }) }
  }).getContent();
}

// === V2.1.6: Backup Otomatis Snapshot JSON ke Folder Google Drive ===
function backupDatabaseToDrive() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var folders = DriveApp.getFoldersByName("SiMoniParts Backup");
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder("SiMoniParts Backup");
    var payload = JSON.parse(doGet({ parameter: { api: "1" } }).getContent());
    var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd_HHmm");
    var brCode = (payload.branch && payload.branch.code) ? payload.branch.code : "CABANG";
    var fname = "SiMoniParts_Backup_" + brCode + "_" + stamp + ".json";
    var file = folder.createFile(fname, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);
    return { status: "success", fileName: fname, url: file.getUrl() };
  } catch (err) {
    return { status: "error", message: err.toString() };
  }
}

// === V2.1.6: Pengingat Harian H-1 Janji Pasang & Aging Part None > 3 Hari ===
function sendDailyReminderEmail() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var br = readBranchConfig_(ss);
  var toEmail = br.otpEmail || "cscdri06524@gmail.com";
  var sh = ss.getSheetByName("Monitor Hotline");
  if (!sh || sh.getLastRow() < 2) return { status: "empty" };
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(22, sh.getLastColumn())).getValues();
  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var tomorrow = new Date(today.getTime() + 86400000);
  var tmrStr = Utilities.formatDate(tomorrow, Session.getScriptTimeZone(), "yyyy-MM-dd");
  var h1List = [];
  var agingList = [];
  var seenH1 = {};
  var seenAg = {};
  rows.forEach(function(r) {
    var prq = String(r[0] || "").trim();
    var kons = String(r[2] || "").trim();
    var st = String(r[11] || "None").trim();
    var appt = r[20] instanceof Date ? Utilities.formatDate(r[20], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(r[20] || "").trim();
    if (appt === tmrStr && !seenH1[prq]) {
      seenH1[prq] = true;
      h1List.push("- " + prq + " | " + kons + " (Janji Pasang Besok: " + appt + ")");
    }
    if (st === "None" && r[1] && !seenAg[prq]) {
      var ordDate = r[1] instanceof Date ? r[1] : new Date(r[1]);
      var diffDays = Math.floor((today.getTime() - ordDate.getTime()) / 86400000);
      if (diffDays >= 3) {
        seenAg[prq] = true;
        agingList.push("- " + prq + " | " + kons + " (Status None selama " + diffDays + " hari)");
      }
    }
  });
  if (h1List.length === 0 && agingList.length === 0) return { status: "none_due" };
  var body = "Ringkasan Pengingat Harian - " + br.name + " (" + br.code + ")\n\n";
  if (h1List.length > 0) body += "JANJI PASANG BESOK (H-1):\n" + h1List.join("\n") + "\n\n";
  if (agingList.length > 0) body += "PERINGATAN PART NONE >= 3 HARI:\n" + agingList.join("\n") + "\n\n";
  body += "— SiMoniParts V2.1.6";
  MailApp.sendEmail({ to: toEmail, subject: "Pengingat Harian Hotline Parts - " + br.name, body: body });
  return { status: "sent", h1: h1List.length, aging: agingList.length };
}

function setupDailyReminderTrigger() {
  try {
    var existing = ScriptApp.getProjectTriggers();
    existing.forEach(function(t) {
      if (t.getHandlerFunction() === "sendDailyReminderEmail") ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger("sendDailyReminderEmail").timeBased().everyDays(1).atHour(8).create();
    return { status: "success", message: "Pengingat harian aktif setiap pukul 08:00." };
  } catch (err) {
    return { status: "error", message: err.toString() };
  }
}
