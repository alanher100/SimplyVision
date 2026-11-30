// =========================================
// SV-226: Interactive Processing Controls
// =========================================

// Select clip checkboxes and save button
const clipCheckboxes = document.querySelectorAll(".clip-checkbox");
const saveButton = document.getElementById("save-selected-clips");

// Update the number of selected clips
function updateSelectedCount() {
    const selectedCount = document.querySelectorAll(
        ".clip-checkbox:checked"
    ).length;

    saveButton.textContent = `Save Selected Clips (${selectedCount})`;

    // Disable the button when no clips are selected
    saveButton.disabled = selectedCount === 0;
}

// Listen for checkbox changes
clipCheckboxes.forEach(checkbox => {
    checkbox.addEventListener("change", updateSelectedCount);
});

// Initialize the counter when the page loads
updateSelectedCount();

// Save selected AI-generated clips
saveButton.addEventListener("click", () => {
    const selectedClips = [];

    document.querySelectorAll(".clip-checkbox:checked")
        .forEach(checkbox => {
            const card = checkbox.closest(".ai-clip-card");

            selectedClips.push({
                title: card.querySelector("h3").textContent.trim(),
                timeRange: card.querySelector("p").textContent.trim(),
                player: card.dataset.player,
                game: card.dataset.game,
                status: "Pending Review",
                simulated: true
            });
        });

    if (selectedClips.length === 0) return;

    try {
        localStorage.setItem(
            "simplyvisionAISelectedClips",
            JSON.stringify(selectedClips)
        );

        alert(`${selectedClips.length} selected clip(s) saved successfully!`);
    } catch (error) {
        console.error("Unable to save clips:", error);
        alert("Unable to save selected clips. Please try again.");
    }
});

// Grid and List View Controls
const gridViewButton = document.getElementById("grid-view");
const listViewButton = document.getElementById("list-view");
const suggestedClips = document.getElementById("suggested-clips");

function setClipView(isListView) {
    suggestedClips.classList.toggle("list-view", isListView);

    gridViewButton.classList.toggle("active", !isListView);
    listViewButton.classList.toggle("active", isListView);

    gridViewButton.setAttribute("aria-pressed", String(!isListView));
    listViewButton.setAttribute("aria-pressed", String(isListView));
}

gridViewButton.addEventListener("click", () => {
    setClipView(false);
});

listViewButton.addEventListener("click", () => {
    setClipView(true);
});

// Search and Filter Controls
const searchInput = document.getElementById("ai-search");
const gameFilter = document.getElementById("game-filter");
const playerFilter = document.getElementById("player-filter");
const statusFilter = document.getElementById("status-filter");
const clipCards = document.querySelectorAll(".ai-clip-card");

function filterClips() {
    const searchTerm = searchInput.value.trim().toLowerCase();
    const selectedGame = gameFilter.value;
    const selectedPlayer = playerFilter.value;
    const selectedStatus = statusFilter.value;

    let visibleCount = 0;

    clipCards.forEach(card => {
        const gameName = Array.from(gameFilter.options)
            .find(option => option.value === card.dataset.game)
            ?.textContent || "";

        const searchableText = (
            card.textContent + " " + gameName
        ).toLowerCase();

        const matchesSearch = searchableText.includes(searchTerm);

        const matchesGame =
            selectedGame === "all" ||
            card.dataset.game === selectedGame;

        const matchesPlayer =
            selectedPlayer === "all" ||
            card.dataset.player === selectedPlayer;

        const matchesStatus =
            selectedStatus === "all" ||
            card.dataset.status === selectedStatus;

        const isVisible =
            matchesSearch &&
            matchesGame &&
            matchesPlayer &&
            matchesStatus;

        card.style.display = isVisible ? "" : "none";

        if (isVisible) visibleCount++;
    });

    document.querySelector(".ai-suggested h2").textContent =
        `Suggested Results (${visibleCount})`;
}

// Listen for search and filter changes
searchInput.addEventListener("input", filterClips);
gameFilter.addEventListener("change", filterClips);
playerFilter.addEventListener("change", filterClips);
statusFilter.addEventListener("change", filterClips);

// Sorting Controls
const sortFilter = document.getElementById("sort-filter");

// Store the original mock clip order
const originalClipOrder = Array.from(clipCards);

sortFilter.addEventListener("change", () => {
    const sortedClips = [...originalClipOrder];

    if (sortFilter.value === "oldest") {
        sortedClips.reverse();
    }

    sortedClips.forEach(card => {
        suggestedClips.appendChild(card);
    });
});

// Empty Results Message
const emptyMessage = document.createElement("p");

emptyMessage.className = "ai-empty-message";
emptyMessage.textContent = "No clips match your search or filters.";
emptyMessage.hidden = true;

suggestedClips.after(emptyMessage);

function updateEmptyMessage() {
    const hasVisibleClips = Array.from(clipCards).some(
        card => card.style.display !== "none"
    );

    emptyMessage.hidden = hasVisibleClips;
}

searchInput.addEventListener("input", updateEmptyMessage);
gameFilter.addEventListener("change", updateEmptyMessage);
playerFilter.addEventListener("change", updateEmptyMessage);
statusFilter.addEventListener("change", updateEmptyMessage);

updateEmptyMessage();

// Simulated AI Processing
const startProcessingButton = document.getElementById("start-processing");
const processingStatus = document.getElementById("processing-status");
const processingPercent = document.getElementById("processing-percent");
const processingProgress = document.getElementById("processing-progress");
const analysisStatus = document.querySelector(".ai-status");

startProcessingButton.addEventListener("click", () => {
    let progress = 0;

    startProcessingButton.disabled = true;
    startProcessingButton.textContent = "Processing...";

    processingProgress.value = 0;
    processingProgress.classList.remove("complete");
    processingPercent.textContent = "0%";

    analysisStatus.textContent = "Processing...";
    analysisStatus.classList.remove("completed");

    processingStatus.textContent = "Preparing footage...";

    const processingTimer = setInterval(() => {
        progress = Math.min(progress + 5, 100);

        processingProgress.value = progress;
        processingPercent.textContent = `${progress}%`;

        if (progress < 25) {
            processingStatus.textContent = "Preparing footage...";
        } else if (progress < 50) {
            processingStatus.textContent = "Detecting players...";
        } else if (progress < 75) {
            processingStatus.textContent = "Identifying key moments...";
        } else if (progress < 100) {
            processingStatus.textContent = "Generating suggested clips...";
        } else {
            clearInterval(processingTimer);

            processingStatus.textContent = "Simulated analysis complete!";
            processingProgress.classList.add("complete");

            analysisStatus.textContent = "Analysis Complete (Demo)";
            analysisStatus.classList.add("completed");

            startProcessingButton.disabled = false;
            startProcessingButton.textContent = "Process Again";
        }
    }, 300);
});

// =========================================
// SV-227: Footage Information & Mock Results
// =========================================

// Read uploaded footage metadata
function getUploadedFootage() {
    try {
        const videos = JSON.parse(
            localStorage.getItem("simplyvisionVideos") || "[]"
        );

        return Array.isArray(videos) ? videos : [];
    } catch (error) {
        console.error("Unable to load footage:", error);
        return [];
    }
}

const uploadedFootage = getUploadedFootage();

console.log("Available uploaded footage:", uploadedFootage);

// Populate uploaded footage dropdown
const footageSelect = document.getElementById("footage-select");
const footageFileInfo = document.getElementById("footage-file-info");

function populateFootageDropdown() {
    uploadedFootage.forEach(video => {
        const option = document.createElement("option");

        option.value = video.id;
        option.textContent =
            `${video.homeTeam} vs. ${video.awayTeam} (${video.gameLevel})`;

        footageSelect.appendChild(option);
    });
}

populateFootageDropdown();

// Display selected footage information
const footageTitle = document.getElementById("footage-title");
const footageDescription = document.querySelector(".ai-video-info > p");
const footageDetails = document.querySelector(".ai-video-details");

function updateFootageInformation() {
    const selectedVideo = uploadedFootage.find(
        video => video.id === footageSelect.value
    );

    if (!selectedVideo) {
        footageTitle.textContent = "Sac High vs. Elk Grove (Varsity)";
        footageDescription.textContent = "Basketball · Varsity Game";

        footageFileInfo.textContent =
            "Currently displaying sample footage metadata.";

        footageDetails.textContent =
            "Sample duration: 48:32 · Sample resolution: 1080p";

        return;
    }

    const fileSizeMB = (
        selectedVideo.fileSize / (1024 * 1024)
    ).toFixed(2);

    footageTitle.textContent =
        `${selectedVideo.homeTeam} vs. ${selectedVideo.awayTeam}`;

    footageDescription.textContent =
        `${selectedVideo.sport} · ${selectedVideo.gameLevel}`;

    footageFileInfo.textContent =
        `${selectedVideo.fileName} (${fileSizeMB} MB)`;

    footageDetails.textContent =
        `Game ID: ${selectedVideo.gameID} | ` +
        `Game Date: ${selectedVideo.gameDate} | ` +
        `Status: ${selectedVideo.status}`;
}

footageSelect.addEventListener("change", updateFootageInformation);

updateFootageInformation();

// Local Video Preview
const localVideoInput = document.getElementById("local-video-input");
const analysisVideo = document.getElementById("analysis-video");

let localVideoURL = null;

localVideoInput.addEventListener("change", () => {
    const file = localVideoInput.files[0];

    if (!file) return;

    // Release the previous video URL
    if (localVideoURL) {
        URL.revokeObjectURL(localVideoURL);
    }

    // Create a temporary URL for the selected video
    localVideoURL = URL.createObjectURL(file);

    analysisVideo.src = localVideoURL;
    analysisVideo.load();
});

analysisVideo.addEventListener("error", () => {
    alert("Unable to play this video. Please try an MP4 file.");
});

// Hide mock detection overlays when local footage is selected
const mockDetectionOverlay = document.getElementById(
    "mock-detection-overlay"
);

localVideoInput.addEventListener("change", () => {
    if (localVideoInput.files.length > 0) {
        mockDetectionOverlay.style.display = "none";
    }
});