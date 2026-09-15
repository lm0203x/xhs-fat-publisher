---
name: xhs-fat-publisher
description: Build and prepare Xiaohongshu image-note draft packages from raw text, Markdown files, or existing local packages. Use when Codex should turn source content into a reusable Xiaohongshu post folder, generate or reuse images, validate the package, and open the creator publish page with images/title/body filled in while stopping before publish. This skill is self-contained and should be used instead of relying on separate XHS publishing skills.
---

# XHS Fat Publisher

## Overview

Use this skill to create a Xiaohongshu posting package that another user can install and run quickly. The skill owns the full local workflow: environment checks, profile bootstrap, package build, validation, and browser preparation up to the manual publish step.

## Install

Run these commands in the skill directory before first use:

```bash
npm install
npx playwright install chromium
```

Then initialize the local profile:

```bash
node scripts/xhs_fat_publisher.js init
```

If the creator profile is not logged in, open the login session once and finish login in the opened browser:

```bash
node scripts/xhs_fat_publisher.js open-login --keep-open
```

## Workflow

1. Run `node scripts/xhs_fat_publisher.js doctor` to inspect Node, Playwright and local profile paths. Check `playwrightInstalled` separately: top-level `ok: true` is not a browser-readiness or login check.
2. Run `scripts/xhs_fat_publisher.js init` once to create a default local profile and workspace.
3. Build a package from one of these inputs:
   - `--source-file <article.md>`
   - `--raw-content-file <content.txt>`
   - `--package-dir <existing package dir>` for local regeneration
4. Run `validate` on the package directory.
5. Run `prepare` to open Xiaohongshu creator, upload images, fill title/body, and stop before publishing.

Before first use, read [README.md](README.md) for the quickstart and current limitations. Before `prepare`, visually inspect every image and the final text. Without `--image-dir`, `build` makes solid-color placeholder PNGs, not illustrated content. Stop at local preparation until real images are supplied. Validation checks package structure and file existence, not editorial quality, image decoding or platform acceptance.

`prepare` uses the first title candidate and appends tags as plain text to the body; it does not verify topic selection or remote draft persistence. Select a title by editing the first candidate in `content.md`. Do not rely on `--title-override` when rebuilding a package with existing candidates. Prefer editing `content.md` directly; rebuilding requires explicitly supplying intended images and a separate output directory to preserve edited work.

## Inputs

Prefer this input order:

- Structured fields passed to the script flags.
- A Markdown source file with frontmatter or ordinary headings.
- A raw text file.
- An existing package directory to rebuild locally.

The skill supports:

- Existing local images via `--image-dir`.
- Generated placeholder card images when no images are provided.
- A local profile config with defaults that can be overridden by flags.
- Local regeneration without mutating an already-open publish page.

## Output Contract

The build step writes a package directory with:

```text
<package>/
  content.md
  meta.json
  images/
  diagnostics/
```

`content.md` contains:

- `## 推荐标题`
- `## 正文`
- `## 标签`
- `## 图片`
- `## 发布策略`

## Commands

```bash
node scripts/xhs_fat_publisher.js doctor
node scripts/xhs_fat_publisher.js init
node scripts/xhs_fat_publisher.js build --source-file path/to/article.md
node scripts/xhs_fat_publisher.js build --raw-content-file path/to/content.txt --output-dir ./out
node scripts/xhs_fat_publisher.js build --package-dir ./out --title-override "新标题"
node scripts/xhs_fat_publisher.js validate --package-dir ./out
node scripts/xhs_fat_publisher.js open-login --keep-open
node scripts/xhs_fat_publisher.js prepare --package-dir ./out --keep-open
node scripts/xhs_fat_publisher.js prepare --package-dir ./out --wait-ms 20000 --nav-timeout-ms 15000
```

## Defaults

- Use a persistent Playwright profile under the user's home directory.
- Stop before publish. Never click the publish button automatically.
- Reuse local images when present. Generate placeholder images only when no image directory is provided.
- Read defaults from `assets/profile.example.json` and allow command-line overrides.

## References

- Read [references/profile.md](./references/profile.md) when the user needs to customize defaults or understand the local config file.

## Validation And Failure Handling

- If `doctor` reports `playwrightInstalled: false`, install dependencies before browser operations; a zero exit status alone is insufficient.
- If `build` fails, keep partial output and report which input field is missing.
- If `validate` fails, report the exact missing section, file, or image.
- If `prepare` fails, keep diagnostics under `diagnostics/` and report the screenshot and HTML dump paths.
- If `prepare` fails because the creator page redirects to login, run `open-login` first on the same local profile.
- Do not delete the user's source file or package directory on failure.
- After an ambiguous page/upload failure, inspect the page before retrying. Do not loop uploads. Keep browser profiles and diagnostics private; they may contain session or account information.
- Report local validation and browser filling separately. This script cannot establish public publication or remote draft persistence.

## Boundaries

- This skill is for Xiaohongshu draft preparation only.
- This skill does not publish automatically.
- This skill does not depend on other skills at runtime.
- This skill may be bulky; prefer local bundled scripts over external path dependencies.
