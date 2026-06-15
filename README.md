# xhs-fat-publisher

A bulky but practical Xiaohongshu draft-preparation skill.

This repository packages one self-contained workflow:

- check local environment
- initialize a persistent Playwright profile
- build a Xiaohongshu post package from Markdown or raw text
- validate the package
- open the creator page, upload images, fill title/body, and stop before publish

## Install

```bash
npm install
npx playwright install chromium
```

## First-time setup

```bash
node scripts/xhs_fat_publisher.js init
node scripts/xhs_fat_publisher.js open-login --keep-open
```

Log into Xiaohongshu creator in the opened browser profile once.

## Example

```bash
node scripts/xhs_fat_publisher.js build --source-file assets/sample-input.md --output-dir ./out
node scripts/xhs_fat_publisher.js validate --package-dir ./out
node scripts/xhs_fat_publisher.js prepare --package-dir ./out --keep-open
```

## Notes

- This tool does not click publish automatically.
- It is intended for draft preparation only.
- The repository keeps the workflow self-contained instead of depending on other skills at runtime.
