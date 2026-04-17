# OmniStudio Component IDX Downloader (Chrome Extension)

This project contains a Chrome extension that helps you export OmniStudio components as `.idx` files.

The extension:
- Reads the active tab and attempts to auto-detect OmniStudio component JSON from visible page content.
- Lets you edit component metadata (name, type, namespace, version).
- Downloads a normalized `.idx` document for import/share workflows.

## What the `.idx` file contains

Each downloaded `.idx` file is JSON with this structure:
- `format`: `omnistudio-idx`
- `version`: schema version (`1.0.0`)
- `generatedAt`: export timestamp
- `source`: source URL and tab title
- `component`: metadata (id, name, type, namespace, version)
- `definition`: component JSON payload
- `metadata`: extraction method and extension version

## Install the extension locally

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder:
   - `/Users/baibhav.kumar/Documents/OmnistudioExtension/-ChromeExtension-omnistudiocomponentDownloader`

## Usage

1. Open your OmniStudio component page in Chrome.
2. Click the extension icon and open **OmniStudio IDX Downloader**.
3. Click **Auto-detect Component**.
4. Review/edit detected metadata and JSON.
5. Click **Download .idx File**.
6. Save the downloaded file.

## Notes

- Auto-detection works by scanning visible/embedded JSON in the current page (for example JSON in editors, `pre/code` blocks, and JSON script tags).
- If auto-detect does not find a payload, paste the component JSON manually and download.
- The extension requires only:
  - `activeTab` (inspect current tab)
  - `scripting` (run extraction script in current tab)
  - `downloads` (save the `.idx` file)
