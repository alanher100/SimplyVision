# Video Library Feature

## Overview

The Video Library feature lets SimplyVision users save approved basketball clips, browse and search them, view clip details, delete clips safely, and download or export them.

## Jira Stories

* SV-40: Save and Organize Approved Clips
* SV-46: Browse, Search, and Filter the Video Library
* SV-51: View Clip Details
* SV-56: Delete Clips with Confirmation
* SV-61: Download Clips and Handle Empty/Error States

## Planned Features

### SV-40: Save and Organize Approved Clips
* SV-41: Design Save New Content Interface
* SV-42: Implement Save New Content Form
* SV-43: Connect Clip Storage to Database
* SV-44: Implement Move to Folder and Storage Indicator
* SV-45: Test Save and Organize Functionality

### SV-46: Browse, Search, and Filter the Video Library
* SV-47: Build the library grid card component
* SV-48: Implement search and filter controls: connect the search bar and dropdowns to the clip query.
* SV-49: Implement sorting and the grid/list toggle
* SV-50: Add pagination

### SV-51: View Clip Details
* SV-52: Build the Clip Details page layout
* SV-53: Integrate the video player
* SV-54: Fetch and display clip metadata
* SV-55: Add navigation and action buttons

### SV-56: Delete Clips with Confirmation
* SV-57: Build the delete confirmation modal
* SV-58: Implement the delete API and file removal
* SV-59: Implement multi-select and bulk delete
* SV-60: Refresh the UI after deletion

### SV-61: Download Clips and Handle Empty/Error States
* SV-62: Implement single and bulk download/export
* SV-63: Build the download-failed error banner
* SV-64: Build the empty-library state
* SV-65: Add loading and error handling for library fetches

## Current Status

* Figma UI mockups completed
* Jira stories and subtasks created
* GitHub feature branch created
* Implementation pending team technology decisions

For script.js
// ===================================================================
// Video Library prototype (SV-40 / SV-46 / SV-56 / SV-61)
// Data comes from the Upload Footage page (upload-footage-review/uploadfootage.js),
// which saves each upload's details in localStorage under "simplyvisionVideos".
// The library only READS that key; it never changes a teammate's data.
// Deleted items are remembered in our own key so they stay deleted after refresh.
// Folders (SV-44) are also stored in the library's own key. A folder holds a list
// of clip ids, and a clip can be in several folders. See FOLDERS.md for details.
// ===================================================================
