// SV-90: Dashboard UI enhancements (profile menu, delete confirmation, empty state)
// Frontend prototype only. Uses the sample rows on the page, no database needed.

document.addEventListener("DOMContentLoaded", function () {
    const $ = (id) => document.getElementById(id);
    const UPLOAD_PAGE = "../upload-footage-review/uploadfootage.html";
    const REVIEW_PAGE = "../frontend/editor-review/editor-review.html";

    // SV-208: role-based dashboard view. The role comes from the backend (GET /api/me).
    // Without the server (double-clicked file) use index.html?role=editor to preview a role.
    const subtitles = {
        manager: "Overview of your footage, team, and what needs review.",
        editor: "Your review queue and recent footage."
    };
    function applyRole(role, username) {
        const label = role.charAt(0).toUpperCase() + role.slice(1);
        document.body.dataset.role = role;
        $("profileButton").textContent = label;
        $("menuUser").textContent = (username ? username + " \u00b7 " : "") + label;
        const subtitle = document.querySelector(".heading p");
        if (subtitle && subtitles[role]) subtitle.textContent = subtitles[role];
    }
    fetch("/api/me", { credentials: "same-origin" })
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((data) => applyRole(data.user.role, data.user.username))
        .catch(() => {
            const preview = new URLSearchParams(window.location.search).get("role");
            applyRole(preview === "editor" ? "editor" : "manager");
        });

    // Buttons that open other pages
    $("uploadButton").addEventListener("click", () => { window.location.href = UPLOAD_PAGE; });
    document.querySelectorAll(".review-btn").forEach((btn) => {
        btn.addEventListener("click", () => { window.location.href = REVIEW_PAGE; });
    });

    // Profile dropdown: My Profile, Settings, Sign Out
    const profileButton = $("profileButton");
    const dropdown = $("profileDropdown");
    function setMenu(open) {
        dropdown.hidden = !open;
        profileButton.setAttribute("aria-expanded", String(open));
    }
    profileButton.addEventListener("click", (e) => { e.stopPropagation(); setMenu(dropdown.hidden); });
    dropdown.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
    document.addEventListener("click", (e) => { if (!dropdown.contains(e.target)) setMenu(false); });

    // Sign Out: use the same request as the sidebar Log Out button.
    // logout.js sends POST /api/logout (ends the server session) and then opens the login page.
    $("signOutLink").addEventListener("click", (e) => {
        const sidebarLogout = $("logoutButton");
        if (sidebarLogout) {
            e.preventDefault();
            sidebarLogout.click();
        }
    });

    // If the browser restores this page from the Back button, reload it so the server
    // can check the session again (a signed-out user is sent to the login page).
    window.addEventListener("pageshow", (e) => { if (e.persisted) window.location.reload(); });

    // Delete confirmation dialog
    const modal = $("deleteModal");
    const list = $("footageList");
    const emptyState = $("emptyState");
    const counterFor = { processing: "countProcessing", review: "countReview", approved: "countApproved" };
    let pendingRow = null;

    function closeModal() { modal.hidden = true; pendingRow = null; }
    function adjust(id, change) {
        const el = $(id);
        if (el) el.textContent = Math.max(0, Number(el.textContent) + change);
    }

    list.addEventListener("click", (e) => {
        const btn = e.target.closest(".delete-btn");
        if (!btn) return;
        pendingRow = btn.closest(".row");
        const name = pendingRow.querySelector(".name").textContent;
        $("deleteMessage").textContent = '"' + name + '" will be removed from your dashboard. This can\'t be undone.';
        modal.hidden = false;
        $("cancelDelete").focus();
    });

    $("cancelDelete").addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { setMenu(false); closeModal(); }
    });

    $("confirmDelete").addEventListener("click", () => {
        if (!pendingRow) return;
        adjust("countUploaded", -1);
        adjust(counterFor[pendingRow.dataset.status], -1);
        pendingRow.remove();
        closeModal();
        // Empty state when nothing is left
        if (!list.querySelector(".row")) {
            list.hidden = true;
            emptyState.hidden = false;
        }
    });
});
