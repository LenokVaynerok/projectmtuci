# AI Alt Text Generator Extension

A Chrome extension that generates accessible alt text for images using Google's Gemini AI.

## Features
- Right-click context menu option to generate alt text for individual images
- "Scan All Images" button to process all images on a page
- Floating cards to display and edit generated alt text
- Persistent storage of alt text per domain
- Background image support
- Automatic cleanup of old entries

## Installation
1. Clone/download this repository
2. Open Chrome and navigate to `chrome://extensions`
3. Enable "Developer mode"
4. Click "Load unpacked" and select this folder

## Setup
1. Click the extension icon in the toolbar
2. Click "Settings" 
3. Enter your Gemini API key (format: AI-xxxxxxxxx)
4. Save the key

## Usage
- **Single image**: Right-click any image and select "Generate Alt Text with AI"
- **All images**: Click extension icon → "Scan All Images"
- **Edit alt text**: Use the floating card's text area and click "Edit"

## Technical Details
- Manifest V3
- Uses Gemini Pro Vision API for image analysis
- Stores data locally with 12-hour cleanup
- Supports both `<img>` tags and CSS background images