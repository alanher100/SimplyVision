
const UPLOADS_KEY = "simplyvisionVideos";            // written by the upload page
const DELETED_KEY = "simplyvision-library-deleted";  // written by the library (array of ids)
const FOLDERS_KEY = "simplyvision-library-folders";  // written by the library ({ version, folders })
const FOLDER_NAME_MAX = 40;
const PAGE_SIZE = 6;
const STORAGE_TOTAL_GB = 50;
const SAVE_ERROR = "Couldn’t save folders in this browser. Check your browser storage settings.";

// ----- localStorage + small helpers -----
// The stored value parsed from JSON, or null if it is missing or unreadable.
function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch (err) {
    console.warn(`Could not read ${key} from localStorage`, err);
    return null;
  }
}

// Returns false (and logs) if the browser refuses to save, e.g. storage is full or blocked.
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Could not save ${key} to localStorage`, err);
    return false;
  }
}

const asArray = (value) => (Array.isArray(value) ? value : []);
const getDeletedIds = () => asArray(readJSON(DELETED_KEY)).map(String);
const clipWord = (n) => `${n} clip${n === 1 ? "" : "s"}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One card per upload. The upload page gives every submit a brand-new random id, so
// submitting the same video for the same game more than once (e.g. while testing)
// leaves several records that look identical. Those are grouped by their content into
// ONE card (the newest). allIds lists every id in the group, so a delete hides all of
// them and folder membership survives a newer duplicate changing the card's main id.
function loadClips() {
  const deleted = new Set(getDeletedIds());
  const groups = new Map(); // content signature -> newest clip

  asArray(readJSON(UPLOADS_KEY)).forEach((u, index) => {
    const id = `upload-${u.id || u.uploadedAt || index}`;
    if (deleted.has(id)) return;

    const matchup = [u.homeTeam, u.awayTeam].map((t) => String(t || "").trim()).filter(Boolean).join(" vs ");
    const clip = {
      id,
      allIds: [id],
      title: matchup || u.fileName || "Untitled upload",
      game: matchup || "Unknown game",
      player: "Unassigned",           // the upload form doesn't capture players yet
      number: null,
      details: [u.gameLevel, u.gender, u.sport].filter(Boolean).join(" · "),
      gameID: u.gameID || "",
      fileName: u.fileName || "",
      date: u.gameDate || (u.uploadedAt || "").slice(0, 10),
      uploadedAt: u.uploadedAt || "",
      duration: null,                 // not captured on upload
      resolution: null,               // not captured on upload
      status: "Processing",           // raw footage waiting for AI processing / review
      sizeGB: (Number(u.fileSize) || 0) / 1e9,
      thumb: null,
      failsRemaining: 0
    };

    const key = [u.fileName, u.fileSize, u.gameID, u.gameDate, u.homeTeam, u.awayTeam]
      .map((v) => String(v ?? "").trim().toLowerCase())
      .join("|");
    const existing = groups.get(key);
    if (existing) {
      const newest = clip.uploadedAt > existing.uploadedAt ? clip : existing;
      newest.allIds = existing.allIds.concat(id);
      groups.set(key, newest);
    } else {
      groups.set(key, clip);
    }
  });

  return [...groups.values()];
}

let clips = loadClips();

//
// Folders (SV-44): data layer
// Only the functions in this section read or write FOLDERS_KEY. When a backend
// exists, these become API calls and the rest of the page stays the same.
//
// Stored shape:
//   { version: 1, folders: [ { id, name, createdAt, videoIds: ["upload-<uuid>", ...] } ] }
// videoIds holds clip ids (the same format as DELETED_KEY), never titles.
//

function loadFolders() {
  return asArray(readJSON(FOLDERS_KEY)?.folders)
    .filter((f) => f && typeof f.id === "string" && typeof f.name === "string")
    .map((f) => ({
      id: f.id,
      name: f.name,
      createdAt: f.createdAt || "",
      videoIds: [...new Set(asArray(f.videoIds).map(String))]
    }));
}

let folders = loadFolders();

// Save first, then update memory, so a failed save never leaves the page
// showing something that won't survive a refresh.
function commitFolders(next) {
  if (!writeJSON(FOLDERS_KEY, { version: 1, folders: next })) return false;
  folders = next;
  return true;
}

function findFolder(id) {
  return folders.find((f) => f.id === id) || null;
}

const currentFolder = () => (state.folder ? findFolder(state.folder) : null);
const withoutIds = (folder, gone) => ({ ...folder, videoIds: folder.videoIds.filter((id) => !gone.has(id)) });

// A card counts as "in" a folder if ANY of its ids is listed (see loadClips).
function clipInFolder(clip, folder) {
  return clip.allIds.some((id) => folder.videoIds.includes(id));
}

// Counts use the cards that exist right now, so deleted videos never inflate them.
function folderClips(folder) {
  return clips.filter((c) => clipInFolder(c, folder));
}

function validateFolderName(raw) {
  const name = String(raw).trim().replace(/\s+/g, " ");
  if (!name) return { error: "Enter a folder name." };
  if (name.length > FOLDER_NAME_MAX) return { error: `Folder names can be up to ${FOLDER_NAME_MAX} characters.` };
  const existing = folders.find((f) => f.name.toLowerCase() === name.toLowerCase());
  if (existing) return { error: `A folder named “${existing.name}” already exists.` };
  return { name };
}

// target: an existing folder id, or { name } to create a new folder.
// Creating and adding happen in ONE save, so nothing is half-done on failure.
// Clips already in the folder are skipped, so a clip is never listed twice.
function addToFolder(target, chosenClips) {
  const isNew = typeof target !== "string";
  const folder = isNew ? {
    id: "f-" + (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`),
    name: target.name,
    createdAt: new Date().toISOString(),
    videoIds: []
  } : findFolder(target);
  if (!folder) return { error: "That folder no longer exists." };

  const toAdd = chosenClips.filter((c) => !clipInFolder(c, folder));
  const updated = { ...folder, videoIds: folder.videoIds.concat(toAdd.map((c) => c.id)) };
  const next = isNew ? folders.concat(updated) : folders.map((f) => (f.id === folder.id ? updated : f));
  if (!commitFolders(next)) return { error: SAVE_ERROR };
  return { folder: updated, added: toAdd.length, skipped: chosenClips.length - toAdd.length };
}

function removeFromFolder(folderId, chosenClips) {
  const folder = findFolder(folderId);
  if (!folder) return { error: "That folder no longer exists." };
  const inFolder = chosenClips.filter((c) => clipInFolder(c, folder));
  const drop = new Set(inFolder.flatMap((c) => c.allIds));
  if (!commitFolders(folders.map((f) => (f.id === folderId ? withoutIds(f, drop) : f)))) return { error: SAVE_ERROR };
  return { folder, removed: inFolder.length };
}

// Deleting a folder never deletes the videos in it.
function deleteFolder(folderId) {
  return commitFolders(folders.filter((f) => f.id !== folderId)) ? {} : { error: SAVE_ERROR };
}

// Called when videos are deleted from the library, so no folder keeps their ids.
function pruneFolders(deletedIds) {
  const gone = new Set(deletedIds);
  if (folders.some((f) => f.videoIds.some((id) => gone.has(id)))) {
    commitFolders(folders.map((f) => withoutIds(f, gone)));
  }
}

//  State
const state = {
  search: "",
  game: "",
  player: "",
  status: "",
  folder: "",             // id of the folder being viewed ("" = all folders)
  sort: "newest",
  view: "grid",
  page: 1,
  selected: new Set()
};

//  Elements
const byId = (id) => document.getElementById(id);
const el = {
  grid: byId("clip-grid"), count: byId("clip-count"), heading: byId("library-heading"),
  folderCrumb: byId("folder-crumb"), pagination: byId("pagination"), toast: byId("toast"),
  // toolbar
  search: byId("search-input"), sort: byId("sort-by"), viewGrid: byId("view-grid"), viewList: byId("view-list"),
  filterGame: byId("filter-game"), filterPlayer: byId("filter-player"),
  filterStatus: byId("filter-status"), filterFolder: byId("filter-folder"),
  // bulk + folder actions
  exportBtn: byId("export-button"), bulkDeleteBtn: byId("bulk-delete-button"), folderBulkBtn: byId("folder-bulk-button"),
  removeFromFolderBtn: byId("remove-from-folder-button"), deleteFolderBtn: byId("delete-folder-button"),
  // storage meter
  storagePercent: byId("storage-percent"), storageFill: byId("storage-fill"), storageDetail: byId("storage-detail"),
  // empty state
  empty: byId("empty-state"), emptyTitle: byId("empty-title"), emptyText: byId("empty-text"),
  emptyUpload: byId("empty-upload"), emptyClear: byId("empty-clear"), emptyShowAll: byId("empty-show-all"),
  // download banner
  banner: byId("download-banner"), bannerText: byId("banner-text"), retry: byId("retry-button"), dismiss: byId("dismiss-button"),
  // confirmation modal
  modal: byId("delete-modal"), modalTitle: byId("modal-title"), modalText: byId("modal-text"),
  modalCancel: byId("modal-cancel"), modalConfirm: byId("modal-confirm"),
  // card menu + Add to folder dialog
  menu: byId("clip-menu"),
  folderModal: byId("folder-modal"), folderForm: byId("folder-form"), folderTitle: byId("folder-modal-title"),
  folderEmpty: byId("folder-empty"), folderOptions: byId("folder-options"), folderNewRadio: byId("folder-new-radio"),
  folderNewName: byId("folder-new-name"), folderError: byId("folder-error"),
  folderCancel: byId("folder-cancel"), folderSubmit: byId("folder-submit")
};

// The filters that narrow the list: state key -> control.
const filterControls = {
  search: el.search, game: el.filterGame, player: el.filterPlayer, status: el.filterStatus, folder: el.filterFolder
};

let failedClip = null;
let bannerTimer;
let toastTimer;

//  Helpers
// Create an element. content is its text, or an array of child nodes / strings.
function createEl(tag, className, content, attrs = {}) {
  const node = document.createElement(tag);
  if (tag === "button") node.type = "button"; // every button built here is a plain button, never a submit
  if (className) node.className = className;
  if (Array.isArray(content)) node.append(...content);
  else if (content != null) node.textContent = content;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  return node;
}

function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2500);
}

const findInCard = (clipId, selector) =>
  el.grid.querySelector(`[data-clip-id="${CSS.escape(clipId)}"] ${selector}`);

// ----- Focus helpers (SV-44, also used by the confirmation modal for SV-57) -----
// render() rebuilds every card, so a saved button may no longer be on the page.
// A focus target is { el, clipId, selector }: if el is gone, look up the same
// control on the re-rendered card; if the card is gone too, use the heading.
function restoreFocus(target) {
  let node = target?.el;
  if (!node?.isConnected && target?.clipId) node = findInCard(target.clipId, target.selector);
  if (!node?.isConnected || node.disabled || node.hidden) node = el.heading;
  node.focus();
}

// Shared open/close for the confirmation modal and the folder dialog.
// While a dialog is open, Tab / Shift+Tab wrap around inside it.
const openModals = new Map(); // backdrop -> { release, returnFocus }

function openModal(backdrop, returnFocus) {
  const dialog = backdrop.querySelector(".modal");
  const reachable = (n) => !n.disabled && n.getClientRects().length > 0;
  const onKeydown = (e) => {
    if (e.key !== "Tab") return;
    // Controls a user can Tab to. In a radio group only the checked radio (or the first one) is in the Tab order.
    const radios = [...dialog.querySelectorAll("input[type='radio']")].filter(reachable);
    const nodes = [...dialog.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
      .filter((n) => {
        if (!reachable(n)) return false;
        if (n.type !== "radio") return true;
        const group = radios.filter((r) => r.name === n.name);
        return n === (group.find((r) => r.checked) || group[0]);
      });
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };
  dialog.addEventListener("keydown", onKeydown);
  backdrop.hidden = false;
  openModals.set(backdrop, {
    release: () => dialog.removeEventListener("keydown", onKeydown),
    returnFocus: returnFocus || null
  });
}

// Pass restore = false when the caller re-renders first and restores focus after.
// Returns the saved focus target either way.
function closeModal(backdrop, restore = true) {
  backdrop.hidden = true;
  const entry = openModals.get(backdrop);
  if (!entry) return null;
  entry.release();
  openModals.delete(backdrop);
  if (restore) restoreFocus(entry.returnFocus);
  return entry.returnFocus;
}

// ----- Filtering, sorting, paging -----
function getVisibleClips() {
  const q = state.search.trim().toLowerCase();
  const folder = currentFolder();
  const when = (c) => c.date + "|" + c.uploadedAt; // game date, then upload time as a tie-breaker
  return clips
    .filter((c) =>
      (!folder || clipInFolder(c, folder)) &&
      ["game", "player", "status"].every((key) => !state[key] || c[key] === state[key]) &&
      (!q || [c.title, c.game, c.player, c.details, c.gameID, c.fileName].join(" ").toLowerCase().includes(q)))
    .sort((a, b) => {
      switch (state.sort) {
        case "oldest":  return when(a).localeCompare(when(b));
        case "title":   return a.title.localeCompare(b.title);
        case "longest": return (b.duration || 0) - (a.duration || 0);
        default:        return when(b).localeCompare(when(a)); // newest
      }
    });
}

// ----- Rendering -----
// Redraw everything that depends on the clip / folder data (filter options,
// folder counts, storage meter), then the grid.
function renderAll() {
  // Keeps the wanted option selected if it still exists, otherwise picks "All …".
  const fill = (select, label, options, wanted = select.value) => {
    select.replaceChildren(new Option(label, ""), ...options);
    select.value = options.some((o) => o.value === wanted) ? wanted : "";
  };
  const distinct = (key) => [...new Set(clips.map((c) => c[key]))].sort().map((v) => new Option(v, v));
  fill(el.filterGame, "All games", distinct("game"));
  fill(el.filterPlayer, "All players", distinct("player"));
  // Folder filter (SV-44): one option per folder with its clip count
  fill(el.filterFolder, "All folders",
    folders.map((f) => new Option(`${f.name} (${folderClips(f).length})`, f.id)), state.folder);
  state.folder = el.filterFolder.value; // leaves the folder view if that folder was deleted

  const usedGB = clips.reduce((sum, c) => sum + c.sizeGB, 0);
  const percent = Math.round((usedGB / STORAGE_TOTAL_GB) * 100) + "%";
  el.storagePercent.textContent = percent;
  el.storageFill.style.width = percent;
  el.storageDetail.textContent = `${usedGB.toFixed(1)} GB of ${STORAGE_TOTAL_GB} GB used`;
  render();
}

// After clips or folders change: redraw, put focus back, and confirm with a toast.
function finishChange(returnFocus, message) {
  renderAll();
  restoreFocus(returnFocus);
  showToast(message);
}

function buildCard(clip) {
  const isSelected = state.selected.has(clip.id);
  const card = createEl("article", "clip-card" + (isSelected ? " selected" : ""));
  card.dataset.clipId = clip.id;

  // Selection checkbox. role="checkbox" + aria-checked lets screen readers
  // announce "checked" / "not checked". Space toggles it, as on a real checkbox.
  const check = createEl("button", "clip-check", [createEl("span", "", isSelected ? "✓" : "", { "aria-hidden": "true" })], {
    role: "checkbox", "aria-checked": String(isSelected), "aria-label": "Select " + clip.title
  });
  check.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.selected.has(clip.id)) state.selected.delete(clip.id);
    else state.selected.add(clip.id);
    render();
    restoreFocus({ clipId: clip.id, selector: ".clip-check" }); // render() rebuilt the card
  });

  // Thumbnail, with duration / resolution badges only when we actually know them
  const thumb = createEl("div", "clip-thumb", [
    clip.thumb ? Object.assign(createEl("img"), { src: clip.thumb, alt: clip.title }) : createEl("div", "court"),
    check,
    clip.duration != null && createEl("span", "clip-badge clip-duration",
      [Math.floor(clip.duration / 60), clip.duration % 60].map((n) => String(n).padStart(2, "0")).join(":")),
    clip.resolution && createEl("span", "clip-badge clip-res", clip.resolution)
  ].filter(Boolean));
  thumb.addEventListener("click", () => openDetails(clip));

  // Player row
  const extra = clip.number != null ? "#" + clip.number : clip.details;
  const menu = createEl("button", "clip-menu", "⋯", {
    "aria-label": "More options", "aria-haspopup": "menu", "aria-expanded": "false", "aria-controls": "clip-menu"
  });
  menu.addEventListener("click", () => openClipMenu(clip, menu));
  const playerRow = createEl("div", "clip-player", [
    createEl("span", "", [createEl("strong", "", clip.player), ...(extra ? [" · " + extra] : [])]),
    menu
  ]);

  const title = createEl("p", "clip-title", clip.title);
  title.addEventListener("click", () => openDetails(clip));

  const day = new Date(clip.date + "T00:00:00");
  const dateText = !clip.date ? "No date"
    : isNaN(day) ? clip.date
    : day.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const date = createEl("p", "clip-date", "· " + dateText + (clip.fileName ? " · " + clip.fileName : ""));

  // Footer
  const statusClass = { Approved: "status-approved", Processing: "status-processing" }[clip.status] || "status-pending";
  const download = createEl("button", "download-button", "Download");
  download.addEventListener("click", () => runDownload(clip, download, "Downloading…"));
  const del = createEl("button", "delete-button", "Delete");
  del.addEventListener("click", () =>
    openDeleteModal([clip.id], { el: del, clipId: clip.id, selector: ".delete-button" }));

  card.append(thumb, createEl("div", "clip-body", [
    createEl("div", "clip-info", [playerRow, title, date]),
    createEl("div", "clip-footer", [
      createEl("span", "status " + statusClass, clip.status),
      createEl("div", "clip-actions", [download, del])
    ])
  ]));
  return card;
}

function renderPagination(totalPages) {
  const make = (label, page, { disabled = false, active = false } = {}) => {
    const b = createEl("button", active ? "active" : "", label);
    b.disabled = disabled;
    b.addEventListener("click", () => { state.page = page; render(); });
    return b;
  };
  el.pagination.replaceChildren(...(totalPages <= 1 ? [] : [
    make("‹", state.page - 1, { disabled: state.page === 1 }),
    ...Array.from({ length: totalPages }, (_, i) => make(String(i + 1), i + 1, { active: i + 1 === state.page })),
    make("›", state.page + 1, { disabled: state.page === totalPages })
  ]));
}

function renderEmpty(show) {
  el.empty.hidden = !show;
  el.grid.hidden = show;
  if (!show) return;

  const folder = currentFolder();
  const [action, title, text] =
    clips.length === 0 ? ["upload", "No footage yet", "Upload a game video and it will show up here."]
    // SV-44: the folder itself is empty (not just filtered down to nothing)
    : folder && folderClips(folder).length === 0 ? ["showAll", "No clips in this folder yet", "Use ⋯ → Add to folder on any clip to put it here."]
    : ["clear", "No clips match", "Try a different search or clear your filters."];
  el.emptyTitle.textContent = title;
  el.emptyText.textContent = text;
  el.emptyUpload.hidden = action !== "upload";
  el.emptyShowAll.hidden = action !== "showAll";
  el.emptyClear.hidden = action !== "clear";
}

function render() {
  closeClipMenu(false); // the menu's button is about to be replaced
  const visible = getVisibleClips();
  const total = visible.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  state.page = Math.min(state.page, totalPages);
  const start = (state.page - 1) * PAGE_SIZE;

  el.grid.replaceChildren(...visible.slice(start, start + PAGE_SIZE).map(buildCard));
  el.grid.classList.toggle("list-view", state.view === "list");
  const filtered = Object.keys(filterControls).some((key) => state[key].trim());
  el.count.textContent = clipWord(total) + (filtered && total !== clips.length ? ` of ${clips.length}` : "");
  renderEmpty(total === 0);
  renderPagination(totalPages);

  // Bulk buttons. SV-44: Add to folder uses the whole selection; Remove counts only the
  // selected clips in the folder being viewed. Folder controls only show inside a folder.
  const folder = currentFolder();
  const n = state.selected.size;
  const inFolder = folder ? selectedClips().filter((c) => clipInFolder(c, folder)).length : 0;
  for (const [button, label, count] of [
    [el.exportBtn, "↧ Export", n],
    [el.bulkDeleteBtn, "🗑 Delete", n],
    [el.folderBulkBtn, "📁 Add to folder", n],
    [el.removeFromFolderBtn, "Remove from folder", inFolder]
  ]) {
    button.disabled = count === 0;
    button.textContent = count ? `${label} (${count})` : label;
  }
  el.folderCrumb.textContent = folder ? " › " + folder.name : "";
  el.folderCrumb.hidden = el.deleteFolderBtn.hidden = el.removeFromFolderBtn.hidden = !folder;
}

function selectedClips() {
  return clips.filter((c) => state.selected.has(c.id));
}

// ----- Clip details (SV-51 placeholder) -----
function openDetails(clip) {
  showToast("Clip Details (SV-51) isn’t built yet: " + clip.title);
}

// ----- Download simulation + banner (SV-62, SV-63) -----
// failed: the clip to offer a Retry for, or null for a success message.
function showBanner(failed, message) {
  failedClip = failed;
  el.bannerText.replaceChildren(createEl("strong", "", failed ? "Download failed" : "Download complete"), " — " + message);
  el.banner.classList.toggle("success", !failed);
  el.retry.hidden = !failed;
  el.banner.hidden = false;
  clearTimeout(bannerTimer);
  if (!failed) bannerTimer = setTimeout(() => { el.banner.hidden = true; }, 5000);
}

async function runDownload(clip, trigger, busyLabel) {
  const original = trigger.textContent;
  trigger.disabled = el.retry.disabled = true;
  trigger.textContent = busyLabel;

  await wait(1200); // simulated network request; failsRemaining makes a clip fail that many times
  const ok = clip.failsRemaining <= 0;
  if (!ok) clip.failsRemaining--;

  trigger.disabled = el.retry.disabled = false;
  trigger.textContent = original;

  if (ok) {
    showBanner(null, `“${clip.title}” was saved to your device.`);
    const btn = findInCard(clip.id, ".download-button");
    if (btn) { btn.textContent = "Downloaded ✓"; btn.classList.add("done"); }
    showToast("Downloaded: " + clip.title);
  } else {
    showBanner(clip, `“${clip.title}” couldn’t be downloaded. Check your connection and try again.`);
  }
}

// ----- Confirmation modal: delete clips (SV-57–SV-60) or a folder (SV-44) -----
let confirmAction = null; // runs with the saved focus target when Confirm is clicked

// returnFocus: where focus goes when the modal closes (see restoreFocus).
function openConfirmModal(title, text, confirmLabel, returnFocus, action) {
  el.modalTitle.textContent = title;
  el.modalText.textContent = text;
  el.modalConfirm.textContent = confirmLabel;
  confirmAction = action;
  openModal(el.modal, returnFocus);
  el.modalConfirm.focus();
}

function closeConfirmModal(restore) {
  confirmAction = null;
  return closeModal(el.modal, restore);
}

function openDeleteModal(ids, returnFocus) {
  const chosen = clips.filter((c) => ids.includes(c.id));
  openConfirmModal(
    chosen.length === 1 ? "Delete clip?" : `Delete ${clipWord(chosen.length)}?`,
    chosen.map((c) => `“${c.title}”`).join(", ") + " will be permanently removed from the library. This can’t be undone.",
    "Delete",
    returnFocus,
    (focusAfter) => {
      const removed = clips.filter((c) => ids.includes(c.id));
      clips = clips.filter((c) => !ids.includes(c.id));
      ids.forEach((id) => state.selected.delete(id));

      // Remember deletions so they survive a refresh (SV-56), and take them out of every folder (SV-44)
      const hiddenIds = removed.flatMap((c) => c.allIds);
      writeJSON(DELETED_KEY, [...new Set(getDeletedIds().concat(hiddenIds))]);
      pruneFolders(hiddenIds);

      // If the failed-download banner refers to a deleted clip, clear it
      if (failedClip && ids.includes(failedClip.id)) {
        failedClip = null;
        el.banner.hidden = true;
      }
      finishChange(focusAfter, removed.length === 1 ? "Deleted: " + removed[0].title : "Deleted " + clipWord(removed.length));
    });
}

// ===================================================================
// Folders (SV-44): card "⋯" menu
// One shared menu element with position: fixed. Cards use overflow: hidden, so
// a menu placed inside a card would be cut off.
// ===================================================================
let menuButton = null; // the ⋯ button that opened the menu

function openClipMenu(clip, button) {
  // Clicking the same ⋯ again closes the menu
  if (menuButton === button && !el.menu.hidden) { closeClipMenu(true); return; }
  closeClipMenu(false);

  const returnFocus = { el: button, clipId: clip.id, selector: ".clip-menu" };
  const folder = currentFolder();
  const items = [["Add to folder…", () => openFolderDialog([clip.id], returnFocus, false)]];
  if (folder && clipInFolder(clip, folder)) {
    items.push(["Remove from this folder", () => removeFromCurrentFolder([clip], returnFocus, false)]);
  }
  el.menu.replaceChildren(...items.map(([label, action]) => {
    // tabindex -1: arrow keys move between items, not Tab
    const item = createEl("button", "clip-menu-item", label, { role: "menuitem", tabindex: "-1" });
    item.addEventListener("click", () => { closeClipMenu(false); action(); });
    return item;
  }));

  menuButton = button;
  button.setAttribute("aria-expanded", "true");
  el.menu.hidden = false;

  // Open below the ⋯ button, right-aligned, kept inside the viewport (flipped above if it won't fit).
  const pad = 8;
  const r = button.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = el.menu;
  const below = r.bottom + 4;
  el.menu.style.left = Math.max(pad, Math.min(r.right - w, window.innerWidth - pad - w)) + "px";
  el.menu.style.top = (below + h > window.innerHeight - pad ? Math.max(pad, r.top - 4 - h) : below) + "px";
  el.menu.firstElementChild.focus();
}

function closeClipMenu(returnFocus) {
  if (el.menu.hidden) return;
  el.menu.hidden = true;
  menuButton?.setAttribute("aria-expanded", "false");
  if (returnFocus && menuButton?.isConnected) menuButton.focus({ preventScroll: true });
  menuButton = null;
}

el.menu.addEventListener("keydown", (e) => {
  const items = [...el.menu.children];
  const i = items.indexOf(document.activeElement);
  const next = { ArrowDown: i + 1, ArrowUp: i - 1 + items.length, Home: 0, End: items.length - 1 }[e.key];
  if (next !== undefined) {
    e.preventDefault();
    items[next % items.length].focus();
  } else if (e.key === "Escape" || e.key === "Tab") {
    e.preventDefault();
    e.stopPropagation();
    closeClipMenu(true);
  }
});

// Click outside closes the menu (clicks on its own ⋯ button are handled by openClipMenu)
document.addEventListener("click", (e) => {
  if (!el.menu.hidden && !el.menu.contains(e.target) && !menuButton?.contains(e.target)) closeClipMenu(false);
});
// A fixed menu would drift away from its card, so close it on scroll / resize
window.addEventListener("resize", () => closeClipMenu(false));
window.addEventListener("scroll", () => closeClipMenu(el.menu.contains(document.activeElement)), true);

// ===================================================================
// Folders (SV-44): "Add to folder" dialog
// Used for one clip (⋯ menu) and for the selection (bulk button).
// ===================================================================
const folderDialog = {
  chosen: [],        // clip objects being added
  fromBulk: false    // clear the selection after a successful bulk add
};

function openFolderDialog(ids, returnFocus, fromBulk) {
  const chosen = clips.filter((c) => ids.includes(c.id));
  if (chosen.length === 0) return;
  folderDialog.chosen = chosen;
  folderDialog.fromBulk = fromBulk;

  el.folderTitle.textContent = chosen.length === 1
    ? `Add “${chosen[0].title}” to a folder`
    : `Add ${clipWord(chosen.length)} to a folder`;
  el.folderNewName.value = "";
  el.folderNewRadio.checked = false;
  el.folderOptions.replaceChildren(); // forget the choice from the last time it was open
  setFolderError("");
  renderFolderOptions();
  openModal(el.folderModal, returnFocus);
  (el.folderOptions.querySelector("input[type='radio']:not(:disabled)") || el.folderNewName).focus();
}

function closeFolderDialog(restore) {
  folderDialog.chosen = [];
  return closeModal(el.folderModal, restore);
}

// One radio per folder. A folder that already holds every chosen clip is
// disabled, so the same clip can't be added to the same folder twice.
function renderFolderOptions() {
  const chosen = folderDialog.chosen;
  const checkedId = el.folderOptions.querySelector("input:checked")?.value;
  el.folderEmpty.hidden = folders.length > 0;
  el.folderNewRadio.hidden = folders.length === 0; // with no folders, the name field is the only choice

  el.folderOptions.replaceChildren(...folders.map((f) => {
    const already = chosen.filter((c) => clipInFolder(c, f)).length;
    const full = already === chosen.length;
    const note = full ? " · " + (chosen.length === 1 ? "Already added" : "All already added")
      : already ? ` · ${already} of ${chosen.length} already here`
      : "";
    return createEl("label", "folder-option" + (full ? " is-full" : ""), [
      Object.assign(createEl("input"), {
        type: "radio", name: "folder-choice", value: f.id, disabled: full, checked: !full && f.id === checkedId
      }),
      createEl("span", "folder-option-name", f.name),
      createEl("span", "folder-option-meta", clipWord(folderClips(f).length) + note)
    ]);
  }));
  updateFolderSubmit();
}

// "new" = create a folder from the name field; otherwise a folder id; "" = nothing chosen yet.
function folderChoice() {
  if (folders.length === 0) return "new";
  return el.folderForm.querySelector("input[name='folder-choice']:checked")?.value || "";
}

function updateFolderSubmit() {
  const choice = folderChoice();
  el.folderSubmit.disabled = !choice;
  el.folderSubmit.textContent = choice === "new" ? "Create & add" : "Add";
}

// Shows a message under the new-folder name field; "" clears it.
function setFolderError(message) {
  el.folderError.textContent = message;
  el.folderError.hidden = !message;
  if (message) el.folderNewName.setAttribute("aria-invalid", "true");
  else el.folderNewName.removeAttribute("aria-invalid");
}

el.folderForm.addEventListener("change", (e) => {
  if (e.target.name !== "folder-choice") return;
  if (e.target !== el.folderNewRadio) setFolderError("");
  updateFolderSubmit();
});

// Typing a name selects "New folder" and checks the name as you type.
// An empty name is only reported on submit, so the field isn't red before you start.
el.folderNewName.addEventListener("input", () => {
  if (folders.length) el.folderNewRadio.checked = true;
  const value = el.folderNewName.value;
  setFolderError((value.trim() && validateFolderName(value).error) || "");
  updateFolderSubmit();
});
el.folderNewName.addEventListener("focus", () => {
  if (folders.length && !el.folderNewRadio.checked) {
    el.folderNewRadio.checked = true;
    updateFolderSubmit();
  }
});

el.folderForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const choice = folderChoice();
  if (!choice) return;

  let target = choice;
  if (choice === "new") {
    const check = validateFolderName(el.folderNewName.value);
    if (check.error) {
      setFolderError(check.error);
      el.folderNewName.focus();
      return;
    }
    target = { name: check.name };
  }

  const result = addToFolder(target, folderDialog.chosen);
  if (result.error) {
    setFolderError(result.error);
    renderFolderOptions(); // e.g. the folder was deleted in another tab
    return;
  }

  if (folderDialog.fromBulk) state.selected.clear(); // same as Export: a finished bulk action clears the selection
  const { added, skipped, folder } = result;
  finishChange(closeFolderDialog(false), `Added ${clipWord(added)} to ${folder.name}` +
    (skipped ? ` · ${skipped} ${skipped === 1 ? "was" : "were"} already there` : ""));
});

el.folderCancel.addEventListener("click", () => closeFolderDialog());
el.folderModal.addEventListener("click", (e) => { if (e.target === el.folderModal) closeFolderDialog(); });

// ----- Remove from the folder being viewed (SV-44) -----
// No confirmation: the clips stay in the library and can be added back.
function removeFromCurrentFolder(chosen, returnFocus, fromBulk) {
  const folder = currentFolder();
  if (!folder) return;
  const result = removeFromFolder(folder.id, chosen);
  if (result.error) {
    showToast(result.error);
    return;
  }
  if (result.removed === 0) return;

  if (fromBulk) chosen.forEach((c) => state.selected.delete(c.id));
  // the card left this folder view, so focus usually lands on the heading
  finishChange(returnFocus, `Removed ${clipWord(result.removed)} from ${folder.name}`);
}

// ----- Events -----
// Filters copy their value into state and go back to page 1; sort keeps the page.
for (const [key, control] of Object.entries(filterControls)) {
  control.addEventListener(control === el.search ? "input" : "change", () => {
    state[key] = control.value;
    state.page = 1;
    render();
  });
}
el.sort.addEventListener("change", () => { state.sort = el.sort.value; render(); });

for (const [view, button] of [["grid", el.viewGrid], ["list", el.viewList]]) {
  button.addEventListener("click", () => {
    state.view = view;
    el.viewGrid.classList.toggle("active", view === "grid");
    el.viewList.classList.toggle("active", view === "list");
    render();
  });
}

el.exportBtn.addEventListener("click", async () => {
  const n = selectedClips().length;
  if (n === 0) return;
  el.exportBtn.disabled = true;
  el.exportBtn.textContent = "Exporting…";
  await wait(1200);
  showBanner(null, `${clipWord(n)} exported to your device.`);
  showToast("Exported " + clipWord(n));
  state.selected.clear();
  render();
});
el.bulkDeleteBtn.addEventListener("click", () => openDeleteModal([...state.selected], { el: el.bulkDeleteBtn }));

// SV-44 bulk + folder actions
el.folderBulkBtn.addEventListener("click", () =>
  openFolderDialog([...state.selected], { el: el.folderBulkBtn }, true));
el.removeFromFolderBtn.addEventListener("click", () =>
  removeFromCurrentFolder(selectedClips(), { el: el.removeFromFolderBtn }, true));

// The confirmation modal also confirms deleting a folder. The videos are kept.
el.deleteFolderBtn.addEventListener("click", () => {
  const folder = currentFolder();
  if (!folder) return;
  const n = folderClips(folder).length;
  openConfirmModal(
    "Delete folder?",
    `The folder “${folder.name}” will be deleted. ` +
      (n ? `The ${clipWord(n)} in it will stay in your library.` : "It’s empty, so no clips are affected."),
    "Delete folder",
    { el: el.deleteFolderBtn },
    (focusAfter) => {
      if (!findFolder(folder.id)) { render(); restoreFocus(focusAfter); return; } // already deleted in another tab
      const result = deleteFolder(folder.id);
      if (result.error) {
        restoreFocus(focusAfter);
        showToast(result.error);
        return;
      }
      if (state.folder === folder.id) { state.folder = ""; state.page = 1; }
      // the Delete folder button is hidden now, so focus lands on the heading
      finishChange(focusAfter, "Deleted folder: " + folder.name);
    });
});

el.emptyClear.addEventListener("click", () => {
  for (const [key, control] of Object.entries(filterControls)) state[key] = control.value = "";
  state.page = 1;
  render();
});

el.emptyShowAll.addEventListener("click", () => {
  state.folder = el.filterFolder.value = "";
  state.page = 1;
  render();
  el.heading.focus(); // the button that was clicked is now hidden
});

el.retry.addEventListener("click", () => {
  if (failedClip) runDownload(failedClip, el.retry, "Retrying…");
});
el.dismiss.addEventListener("click", () => { el.banner.hidden = true; clearTimeout(bannerTimer); });

el.modalCancel.addEventListener("click", () => closeConfirmModal());
el.modalConfirm.addEventListener("click", () => {
  const action = confirmAction;
  const returnFocus = closeConfirmModal(false);
  if (action) action(returnFocus);
});
el.modal.addEventListener("click", (e) => { if (e.target === el.modal) closeConfirmModal(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!el.folderModal.hidden) closeFolderDialog();
    else if (!el.modal.hidden) closeConfirmModal();
    else if (!el.menu.hidden) closeClipMenu(true);
  }
  // Ctrl and K jumps to search, but not while a dialog is open
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && openModals.size === 0) {
    e.preventDefault();
    el.search.focus();
  }
});

// ----- Start -----
// If an upload, delete or folder change happens in another tab, refresh automatically.
// (e.key is null when another tab clears all of localStorage.)
window.addEventListener("storage", (e) => {
  if (e.key !== null && ![UPLOADS_KEY, DELETED_KEY, FOLDERS_KEY].includes(e.key)) return;
  clips = loadClips();
  folders = loadFolders();
  const ids = new Set(clips.map((c) => c.id));
  state.selected.forEach((id) => { if (!ids.has(id)) state.selected.delete(id); });
  renderAll(); // also leaves the folder view if that folder was deleted
  if (!el.folderModal.hidden) renderFolderOptions(); // keep an open dialog's list current
});

renderAll();
