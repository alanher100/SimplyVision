//MOSTLY FOR DEMO
//SAVES METADATA ONLY IN localStorage
//NO ACTUAL VIDEO UPLOADED AS OF THIS SPRINT
//NEEDS BACKEND API STUFF

const fileInput = document.getElementById("videoFile");
const fileInfo = document.getElementById("selectedFileInfo");
const fileName = document.getElementById("selectedFileName");
const fileError = document.getElementById("fileError");
const dropZone = document.getElementById("fileDropZone");
const removeButton = document.getElementById("removeFileButton");
const notes = document.getElementById("additionalNotes");
const notesCount = document.getElementById("notesCount");
const gameInformationSection = document.getElementById("gameInformationSection");
const uploadForm = document.getElementById("uploadForm");
const uploadSection = document.getElementById("uploadSection");
const uploadSuccess = document.getElementById("uploadSuccess");
const uploadAnotherButton = document.getElementById("uploadAnotherButton");
const successDetails = document.getElementById("successDetails");

//DROP PROMPT SECTION Sprint 4
const dropPrompt = document.getElementById("dropPrompt");
const chooseFileButton = document.getElementById("chooseFileButton");
const selectedThumbnail = document.getElementById("selectedThumbnail");
const progressPanel = document.getElementById("uploadProgressPanel");
const progressBar = document.getElementById("uploadProgress");
const percentage = document.getElementById("uploadPercentage");
const uploadStatus = document.getElementById("uploadStatus");
const cancelButton = document.getElementById("cancelUploadButton");
const submitButton = uploadForm.querySelector('button[type="submit"]');
const recentList = document.getElementById("recentUploadsList");
const recentMessage = document.getElementById("recentUploadsMessage");

const STORAGE_KEY = "simplyvisionVideos"; //storing video record in browser's localStorage
const MAX_FILE_SIZE = 4 * 1024 * 1024 * 1024; // 4 GB (demo limit)
let selectedFile = null; //tracks selected file, nothing is selected at first

const RECENT_LIMIT = 3; //sets the preview list to three uploads for now
let uploadTimer = null; //this holds the interval ID while the upload is going on. null means so current attempt at upload
let releasePreview = null; //holds cleanup function while browser is reading the video selection to get a thumbnail

function showThumbnail(file) {
    //creates temporary URL for selected file
    //loads it into js <video> element
    //draws frame onto a small <canvas> and turns it into a jpeg for the preview
    //placeholder stays if browser can't capture a frame
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.preload = "auto";
    video.muted = true;

    function cleanup() {
        clearTimeout(timeout);
        video.onloadeddata = null;
        video.onerror = null;
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
        releasePreview = null;
    }

    const timeout = setTimeout(cleanup, 5000);
    releasePreview = cleanup;
    video.onerror = cleanup;
    video.onloadeddata = () => {
        try {
            if (!video.videoWidth || !video.videoHeight) return;
            const canvas = document.createElement("canvas");
            const scale = Math.min(160 / video.videoWidth, 90 / video.videoHeight, 1);
            canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
            canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
            selectedThumbnail.src = canvas.toDataURL("image/jpeg", 0.65);
            selectedThumbnail.hidden = false;
        } catch {
            // placeholder stays visible if browser can't capture a frame.
        } finally {
            cleanup();
        }
    };
    video.src = url;
} //end function showThumbnail(){}

function readVideos() {
    const records = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(records)) throw new Error("Invalid video records");
    return records;
}

//runs when the page opens, after a successful save, and when another tab on the same origin changes the saved records
function renderRecentUploads() {
    //reads saved records
    //sorts them by upload time
    //takes the newest three
    //creates each row with name, matchup, upload time, thumbnail/placehoder
    recentList.replaceChildren();
    recentList.hidden = true;
    recentMessage.hidden = false;
    recentMessage.textContent = "No footage uploaded yet."; //if array is empty

    let records;
    try {
        records = readVideos()
            .filter(record => record?.id && record.fileName)
            .reverse()
            .sort((first, second) => Date.parse(second.uploadedAt) - Date.parse(first.uploadedAt))
            .slice(0, RECENT_LIMIT);
    } catch {
        recentMessage.textContent = "Recently uploaded footage could not be loaded."; //if storage can't be read
        return;
    }

    for (const record of records) {
        const row = document.createElement("li");
        const disclosure = document.createElement("details");
        const summary = document.createElement("summary");
        summary.className = "recent_upload_link";

        const thumbnail = document.createElement("span");
        thumbnail.className = "footage_thumbnail";
        thumbnail.setAttribute("aria-hidden", "true");
        thumbnail.textContent = "▶";
        if (record.thumbnail?.startsWith("data:image/jpeg;base64,")) {
            const image = document.createElement("img");
            image.src = record.thumbnail;
            image.alt = "";
            thumbnail.append(image);
        }

        const details = document.createElement("span");
        const title = document.createElement("strong");
        title.className = "recent_upload_name";
        title.textContent = record.fileName;
        const matchup = document.createElement("span");
        matchup.className = "recent_upload_matchup";
        matchup.textContent = [record.homeTeam, record.awayTeam].filter(Boolean).join(" vs. ");
        details.append(title, matchup);

        const date = new Date(record.uploadedAt);
        const time = document.createElement("time");
        time.className = "recent_upload_time";
        if (Number.isFinite(date.getTime())) {
            time.dateTime = date.toISOString();
            time.textContent = date.toLocaleString(undefined, {
                dateStyle: "medium", timeStyle: "short"
            });
        } else {
            time.textContent = "Upload date unavailable";
        }

        const arrow = document.createElement("span");
        arrow.textContent = "›";
        arrow.setAttribute("aria-hidden", "true");
        summary.append(thumbnail, details, time, arrow);

        const gameInfo = document.createElement("p");
        gameInfo.className = "recent_upload_details";
        const fields = [
            record.gameID && `Game ID: ${record.gameID}`,
            record.gameDate && `Game date: ${record.gameDate}`,
            record.additionalNotes && `Notes: ${record.additionalNotes}`
        ].filter(Boolean);
        gameInfo.textContent = fields.join(" · ") || "No additional game details.";

        disclosure.append(summary, gameInfo);
        row.append(disclosure);
        recentList.append(row);
    }

    recentList.hidden = records.length === 0;
    recentMessage.hidden = records.length > 0;
}

//updates <progress> bar and the visible percentage
function setProgress(value) {
    progressBar.value = value;
    percentage.textContent = `${value}%`;
}

//disables form controls and shows the cancel while the timer is running
function setUploadControls(active) {
    for (const control of uploadForm.elements) {
        control.disabled = active;
    }
    submitButton.disabled = active || !selectedFile;
    removeButton.hidden = active;
    cancelButton.hidden = !active;
}

cancelButton.addEventListener("click", () => {
    //clears the interval
    clearInterval(uploadTimer);
    uploadTimer = null; //resets the timer
    progressPanel.hidden = true; //hides progress bar
    setProgress(0);
    setUploadControls(false);
    uploadStatus.textContent = "Upload Cancelled"; //displays this
    submitButton.focus(); //returns keyboard focus to Upload Video
    //clicking Upload Video again starts new attempt at 0%
});

chooseFileButton.addEventListener("click", () => fileInput.click());

//file errors section
function showFileError(message) {
    fileError.textContent = message;
    fileError.hidden = false;
}

function clearFileError() {
    fileError.textContent = "";
    fileError.hidden = true;
}

//clearing selected video
//Sprint 4 change: now cleans up pending review
//brings back drop prompt
function clearSelectedFile() {
    releasePreview?.();
    selectedThumbnail.removeAttribute("src");
    selectedThumbnail.hidden = true;
    dropPrompt.hidden = false;
    progressPanel.hidden = true;
    setProgress(0);
    uploadStatus.textContent = "";
    submitButton.disabled = true;
    selectedFile = null; //removes reference
    fileInput.value = "";
    fileName.textContent = "";
    fileInfo.hidden = true;
    clearFileError(); //removes the error
}

//video selection and validation
function selectVideo(file) { //checks for MP4/MOV extension
    // start with clearing previous selection
    clearSelectedFile();
    if (!file) return; //exits function if no file is given

    const extension = file.name.split(".").pop().toLowerCase();
      //example:
        //"game_1.MP4" file given
        //.split (".") -- "game_1" "MP4"
        //.pop() -- "MP4"
        //.toLowerCase() -- "mp4"
    
    //format check
    //this does not prove the file is valid tho, just that the extension matches
    //this is good for frontend demo at the moment
    if (!["mp4", "mov"].includes(extension)) {
        showFileError("Select an MP4 or MOV video file.");
        return;
      
    }

    //file size check
    if (file.size > MAX_FILE_SIZE) {
        showFileError("Video file size must be 4 GB or smaller.");
        return;
    }

    //reject empty file
    if (file.size === 0) {
        showFileError("Selected file is empty.");
        return;
    }

    //this part for storing file ref, size, and displaying both
    selectedFile = file;
    const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
    fileName.textContent = `${file.name} (${sizeMB} MB)`;
    dropPrompt.hidden = true; //after the checks, hide the drop prompt
    fileInfo.hidden = false; //show the selected file info in the drop zone
    submitButton.disabled = false; //enables Upload Video again
    showThumbnail(file); //this is called again
} //end of function selectVideo(file){}

//choose a file via the OS file finder
fileInput.addEventListener("change", () => {
    selectVideo(fileInput.files[0]);
});

// drag-and-drop handler: prevents browser from opening the video
["dragenter", "dragover", "dragleave", "drop"].forEach(eventName => {
    dropZone.addEventListener(eventName, event => {
        event.preventDefault(); //prevents browser from opening the file, which is default
        event.stopPropagation();//prevents parent elements from being affected
    });
});

//adds .drag_over from CSS so that box highlights when file is hovered over it
dropZone.addEventListener("dragenter", () => {
    if (uploadTimer === null) dropZone.classList.add("drag_over");
});
dropZone.addEventListener("dragover", () => {
    if (uploadTimer === null) dropZone.classList.add("drag_over");
});

//removes .drag_over form CSS so box isn't highlighted anymore when not hovering
dropZone.addEventListener("dragleave", event => {
    if (!dropZone.contains(event.relatedTarget)) {
        dropZone.classList.remove("drag_over");
    }
});

//dropped file handler
dropZone.addEventListener("drop", event => {
    dropZone.classList.remove("drag_over");
    if (uploadTimer !== null) return;
    const files = event.dataTransfer.files; //dataTransfer has info about dragged items
    if (files.length !== 1) { //checks only 1 file was dropped in
        clearSelectedFile();
        showFileError("Please drop exactly one video file at a time.");
        return;
    }
    selectVideo(files[0]);
});

//remove button handler
removeButton.addEventListener("click", () => {
    clearSelectedFile();
    chooseFileButton.focus();
});

//for character counter to actually count the characters
notes.addEventListener("input", () => {
    notesCount.textContent = notes.value.length;
});

//form reset handler
uploadForm.addEventListener("reset", event => {
    if (uploadTimer !== null) {
        event.preventDefault();
        return;
    }
    clearSelectedFile();
    notesCount.textContent = "0";
});

//DEMO SIMULATION SECTION
//builds the videoDetails object form the form and selected file
//then calls setProgress(0), shows progress panel, starts a timer
uploadForm.addEventListener("submit", event => {
    event.preventDefault(); //so browser doesn't reload page
    if (uploadTimer !== null) return;
    clearFileError();

    if (!selectedFile) { //checking that video was selected
        showFileError("Please choose or drop a video before uploading.");
        dropZone.scrollIntoView({ behavior: "smooth", block: "center" }); //to see the error
        return;
    }
    if (!uploadForm.reportValidity()) return; //if form is invalid, js stops the submission

    //creating a js object
    const videoDetails = {
        //creating id for each saved video record
        id: (typeof crypto !== "undefined" && crypto.randomUUID)
            ? crypto.randomUUID() //generates UUID
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`, //or uses current timestamp and random string, for when objects have same name
        gameID: document.getElementById("gameID").value.trim(), //.trim removes white space
        gameDate: document.getElementById("gameDate").value,
        sport: document.getElementById("sport").value,
        homeTeam: document.getElementById("homeTeam").value.trim(),
        awayTeam: document.getElementById("awayTeam").value.trim(),
        gameLevel: document.getElementById("gameLevel").value,
        gender: document.getElementById("gender").value,
        additionalNotes: notes.value.trim(),
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        fileType: selectedFile.type,
        status: "Uploaded (Demo)",
        //uploadedAt: new Date().toISOString() //date in ISO 8601 format ex: 2026-11-15T16:30:00.000Z
    };

    setProgress(0);
    progressPanel.hidden = false;
    uploadStatus.textContent = "Simulated upload in progress";
    setUploadControls(true);
    cancelButton.focus();

    //adds 5 percent points every 150ms. Typical demo is 3 seconds
    uploadTimer = setInterval(() => {
        setProgress(progressBar.value + 5);
        if (progressBar.value < 100) return;
        //when timer reaches 100%, it is stopped

        clearInterval(uploadTimer);
        uploadTimer = null;
        videoDetails.uploadedAt = new Date().toISOString(); //assigned after 100%
        if (!selectedThumbnail.hidden) videoDetails.thumbnail = selectedThumbnail.src;

        try {
            //adds thumbnail to the record if captured
            const records = readVideos();
            records.push(videoDetails);
            try { //reads existing array from localStorage
                localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
            } catch (error) {
                if (error.name !== "QuotaExceededError" || !videoDetails.thumbnail) throw error;
                delete videoDetails.thumbnail;
                localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
            }
        } catch (error) {
            console.error("Unable to save video metadata:", error);
            progressPanel.hidden = true;
            uploadStatus.textContent = "";
            showFileError("Could not save video details in this browser. Try again after checking browser storage.");
            setUploadControls(false);
            submitButton.focus();
            return;
        }

        releasePreview?.();
        setUploadControls(false);
        successDetails.textContent = `100% · Details for ${videoDetails.fileName} were saved in this browser.`;
        uploadSection.hidden = true;
        gameInformationSection.hidden = true;
        uploadSuccess.hidden = false;
        renderRecentUploads();
        uploadAnotherButton.focus();
    }, 150);
});

//resets the form and restores drop zone to start over
uploadAnotherButton.addEventListener("click", () => {
    uploadForm.reset();
    uploadSuccess.hidden = true;
    uploadSection.hidden = false;
    gameInformationSection.hidden = false;
    chooseFileButton.focus();
});

renderRecentUploads();
window.addEventListener("storage", event => {
    if (event.key === STORAGE_KEY || event.key === null) renderRecentUploads();
});