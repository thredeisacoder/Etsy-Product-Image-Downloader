# Etsy Product Image Downloader

A Chrome Extension (Manifest V3) that helps you quickly collect assets from Etsy listing pages.

## Features

- Automatically collects all product images from Etsy listing URLs (`/listing/...`)
- Shows image previews directly in the popup
- Downloads all images as a single ZIP file named after the product title
- Extracts the product description and lets you copy it with one click

## Installation

1. Open Chrome and go to `chrome://extensions/`
2. Enable `Developer mode`
3. Click `Load unpacked`
4. Select this folder (`etsy extension`)

## Usage

1. Open an Etsy product page, for example: `https://www.etsy.com/listing/...`
2. Click the extension icon to open the popup
3. Wait for the extension to scan and list all detected images
4. Click `Download ZIP` to save all images in one archive
5. (Optional) Click `Copy Description` to copy the listing description

## Output

The extension saves a ZIP file to your default Downloads folder:

`Downloads/<product-title>.zip`
