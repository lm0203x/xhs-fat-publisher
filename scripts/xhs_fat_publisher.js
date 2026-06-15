#!/usr/bin/env node

const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");

const DEFAULT_CREATOR_PUBLISH_URL =
  "https://creator.xiaohongshu.com/publish/publish?source=&published=true";

function usage() {
  console.log(`Usage:
  node scripts/xhs_fat_publisher.js doctor
  node scripts/xhs_fat_publisher.js init
  node scripts/xhs_fat_publisher.js open-login [--keep-open] [--headless] [--wait-ms <ms>] [--nav-timeout-ms <ms>]
  node scripts/xhs_fat_publisher.js build [--source-file <path> | --raw-content-file <path> | --package-dir <dir>] [--output-dir <dir>] [--image-dir <dir>] [--title-override <title>]
  node scripts/xhs_fat_publisher.js validate --package-dir <dir>
  node scripts/xhs_fat_publisher.js prepare --package-dir <dir> [--keep-open] [--headless] [--wait-ms <ms>] [--nav-timeout-ms <ms>]
`);
}

function parseArgs(argv) {
  const out = { _: [] };
  const booleanKeys = new Set(["headless", "keep-open"]);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      out._.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const eq = key.indexOf("=");
    if (eq >= 0) {
      out[key.slice(0, eq)] = key.slice(eq + 1);
      continue;
    }
    if (booleanKeys.has(key)) {
      out[key] = true;
      continue;
    }
    out[key] = argv[i + 1];
    i += 1;
  }
  return out;
}

function homeDir() {
  return os.homedir();
}

function skillRoot() {
  return path.resolve(__dirname, "..");
}

function defaultProfileFile() {
  return path.join(homeDir(), ".xhs-fat-publisher", "profile.json");
}

function defaultBrowserProfileDir() {
  return path.join(homeDir(), ".xhs-fat-publisher", "playwright-profile");
}

function defaultWorkspaceDir() {
  return path.join(homeDir(), ".xhs-fat-publisher", "workspace");
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function loadProfile() {
  const file = defaultProfileFile();
  if (!fs.existsSync(file)) return null;
  return readJson(file);
}

function loadEffectiveProfile() {
  const template = readJson(path.join(skillRoot(), "assets", "profile.example.json"));
  const local = loadProfile() || {};
  const merged = { ...template, ...local };
  if (!merged.browser_profile_dir) merged.browser_profile_dir = defaultBrowserProfileDir();
  if (!merged.workspace_dir) merged.workspace_dir = defaultWorkspaceDir();
  return merged;
}

function sanitizeBaseName(name) {
  return String(name || "")
    .replace(/[<>:"/\\|?*\n\r]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 50) || "xhs-post";
}

function readText(file) {
  return fs.readFileSync(file, "utf8");
}

function stripFrontmatter(text) {
  return text.replace(/^---[\s\S]*?---\s*/, "");
}

function splitLines(text) {
  return String(text || "").split(/\r?\n/);
}

function firstParagraph(text) {
  return stripFrontmatter(text)
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .find(Boolean) || "";
}

function collectTags(text) {
  const tags = [];
  const re = /#([^\s#]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    tags.push(m[1]);
  }
  return Array.from(new Set(tags));
}

function titleCandidatesFromText(text, profile, overrideTitle) {
  if (overrideTitle) return [overrideTitle];
  const firstLine = splitLines(stripFrontmatter(text)).map((s) => s.trim()).find(Boolean) || "小红书图文";
  const seed = firstLine.replace(/^#+\s*/, "").slice(0, 24) || "小红书图文";
  const prefix = profile.default_title_prefix ? `${profile.default_title_prefix} ` : "";
  return [
    `${prefix}${seed}`.trim(),
    `${prefix}${seed} 值得收藏`.trim(),
    `${prefix}${seed} 一次讲清`.trim(),
  ];
}

function bodyFromText(text) {
  const body = stripFrontmatter(text).trim();
  return body || "（待补充正文）";
}

function findImagesInDir(imageDir) {
  if (!imageDir) return [];
  const abs = path.resolve(imageDir);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return [];
  return fs.readdirSync(abs)
    .filter((name) => /\.(png|jpg|jpeg|webp)$/i.test(name))
    .map((name) => path.join(abs, name));
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writeSolidPng(file, width, height, rgba) {
  const [r, g, b, a] = rgba;
  const row = Buffer.alloc(width * 4 + 1);
  row[0] = 0;
  for (let x = 0; x < width; x += 1) {
    const offset = 1 + x * 4;
    row[offset] = r;
    row[offset + 1] = g;
    row[offset + 2] = b;
    row[offset + 3] = a;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const compressed = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const png = Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(file, png);
}

function createPlaceholderPng(file, _title, index) {
  const palette = [
    [244, 239, 230, 255],
    [237, 242, 247, 255],
    [255, 244, 229, 255],
    [236, 253, 245, 255],
    [239, 246, 255, 255],
  ];
  const rgba = palette[(index - 1) % palette.length];
  writeSolidPng(file, 1080, 1440, rgba);
}

function ensureImages(outputDir, imageDir, title, profile) {
  const imagesDir = path.join(outputDir, "images");
  ensureDir(imagesDir);
  const reused = findImagesInDir(imageDir);
  if (reused.length) {
    const finalPaths = [];
    for (const src of reused) {
      const dest = path.join(imagesDir, path.basename(src));
      fs.copyFileSync(src, dest);
      finalPaths.push(dest);
    }
    return finalPaths;
  }
  const count = Math.max(1, Math.min(Number(profile.max_images || 4), 9));
  const finalPaths = [];
  for (let i = 1; i <= count; i += 1) {
    const dest = path.join(imagesDir, `placeholder-${i}.png`);
    createPlaceholderPng(dest, title, i);
    finalPaths.push(dest);
  }
  return finalPaths;
}

function buildContentMarkdown(titleCandidates, body, tags, imagePaths) {
  const images = imagePaths.map((p) => `- \`${path.basename(p)}\``).join("\n");
  const titleBlock = titleCandidates.map((t, i) => `${i + 1}. ${t}`).join("\n");
  const tagLine = tags.length ? tags.map((t) => `#${t}`).join(" ") : "#小红书";
  return [
    "## 推荐标题",
    "",
    titleBlock,
    "",
    "## 正文",
    "",
    body,
    "",
    "## 标签",
    "",
    tagLine,
    "",
    "## 图片",
    "",
    images,
    "",
    "## 发布策略",
    "",
    "- 自动上传图片并填充标题、正文、标签。",
    "- 停在发布前，由用户手动确认。",
    "",
  ].join("\n");
}

function parseContentMarkdown(markdown) {
  function extractSection(heading) {
    const lines = splitLines(markdown);
    const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
    if (start < 0) return "";
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i += 1) {
      if (/^##\s+/.test(lines[i])) {
        end = i;
        break;
      }
    }
    return lines.slice(start + 1, end).join("\n").trim();
  }

  const titleCandidates = extractSection("推荐标题")
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*\d+\.\s+(.+?)\s*$/))
    .filter(Boolean)
    .map((m) => m[1]);
  const body = extractSection("正文");
  const tags = extractSection("标签").replace(/\s+/g, " ").trim();
  const images = extractSection("图片")
    .split(/\r?\n/)
    .map((line) => line.match(/`([^`]+\.(?:png|jpg|jpeg|webp))`/i))
    .filter(Boolean)
    .map((m) => m[1]);
  return { titleCandidates, body, tags, images };
}

function commandDoctor() {
  let playwrightInstalled = true;
  let playwrightMessage = "ok";
  try {
    requirePlaywright();
  } catch (error) {
    playwrightInstalled = false;
    playwrightMessage = error.message;
  }
  const profile = loadEffectiveProfile();
  const profileFile = defaultProfileFile();
  const playwrightProfile = profile.browser_profile_dir || defaultBrowserProfileDir();
  const status = {
    ok: true,
    node: process.version,
    skillRoot: skillRoot(),
    profileFile,
    profileExists: fs.existsSync(profileFile),
    browserProfileDir: playwrightProfile,
    browserProfileExists: fs.existsSync(playwrightProfile),
    workspaceDir: profile.workspace_dir,
    workspaceExists: fs.existsSync(profile.workspace_dir),
    playwrightInstalled,
    playwrightMessage,
  };
  console.log(JSON.stringify(status, null, 2));
}

function commandInit() {
  const targetDir = path.dirname(defaultProfileFile());
  ensureDir(targetDir);
  const profile = loadEffectiveProfile();
  ensureDir(profile.browser_profile_dir);
  ensureDir(profile.workspace_dir);
  writeJson(defaultProfileFile(), profile);
  console.log(JSON.stringify({
    ok: true,
    profileFile: defaultProfileFile(),
    browserProfileDir: profile.browser_profile_dir,
    workspaceDir: profile.workspace_dir,
  }, null, 2));
}

function resolveOutputDir(args, profile, sourceName) {
  if (args["output-dir"]) return path.resolve(args["output-dir"]);
  const base = sanitizeBaseName(sourceName);
  return path.join(profile.workspace_dir, base);
}

function buildFromInput(args) {
  const profile = loadEffectiveProfile();
  let sourceText = "";
  let sourceName = "xhs-post";
  let sourceMode = "";

  if (args["package-dir"]) {
    const pkg = path.resolve(args["package-dir"]);
    const contentFile = path.join(pkg, "content.md");
    if (!fs.existsSync(contentFile)) {
      throw new Error(`Missing content.md in package dir: ${pkg}`);
    }
    sourceText = readText(contentFile);
    sourceName = path.basename(pkg);
    sourceMode = "package";
  } else if (args["source-file"]) {
    const file = path.resolve(args["source-file"]);
    sourceText = readText(file);
    sourceName = path.basename(file, path.extname(file));
    sourceMode = "source-file";
  } else if (args["raw-content-file"]) {
    const file = path.resolve(args["raw-content-file"]);
    sourceText = readText(file);
    sourceName = path.basename(file, path.extname(file));
    sourceMode = "raw-content-file";
  } else {
    throw new Error("One of --source-file, --raw-content-file, or --package-dir is required");
  }

  const outputDir = resolveOutputDir(args, profile, sourceName);
  ensureDir(outputDir);
  ensureDir(path.join(outputDir, "diagnostics"));
  const parsed = sourceMode === "package" ? parseContentMarkdown(sourceText) : null;
  const titleCandidates = sourceMode === "package"
    ? (parsed.titleCandidates.length ? parsed.titleCandidates : titleCandidatesFromText(sourceText, profile, args["title-override"]))
    : titleCandidatesFromText(sourceText, profile, args["title-override"]);
  const body = sourceMode === "package" ? parsed.body : bodyFromText(sourceText);
  const tagItems = sourceMode === "package"
    ? parsed.tags.split(/\s+/).filter(Boolean).map((t) => t.replace(/^#/, ""))
    : Array.from(new Set([...collectTags(sourceText), ...(profile.default_tags || [])]));
  const images = ensureImages(outputDir, args["image-dir"], titleCandidates[0], profile);
  const content = buildContentMarkdown(titleCandidates, body, tagItems, images);
  fs.writeFileSync(path.join(outputDir, "content.md"), content, "utf8");
  writeJson(path.join(outputDir, "meta.json"), {
    sourceMode,
    sourceName,
    builtAt: new Date().toISOString(),
    title: titleCandidates[0],
    imageCount: images.length,
    outputDir,
  });
  console.log(JSON.stringify({
    ok: true,
    outputDir,
    title: titleCandidates[0],
    imageCount: images.length,
    sourceMode,
  }, null, 2));
}

function validatePackage(packageDir) {
  const pkg = path.resolve(packageDir);
  const contentFile = path.join(pkg, "content.md");
  if (!fs.existsSync(contentFile)) throw new Error(`Missing content.md: ${contentFile}`);
  const parsed = parseContentMarkdown(readText(contentFile));
  if (!parsed.titleCandidates.length) throw new Error("Missing title candidates in content.md");
  if (!parsed.body) throw new Error("Missing body in content.md");
  if (!parsed.images.length) throw new Error("Missing image list in content.md");
  const imageReport = [];
  for (const rel of parsed.images) {
    const abs = path.join(pkg, "images", path.basename(rel));
    if (!fs.existsSync(abs)) throw new Error(`Missing image file: ${abs}`);
    imageReport.push({ path: abs, bytes: fs.statSync(abs).size });
  }
  console.log(JSON.stringify({
    ok: true,
    packageDir: pkg,
    title: parsed.titleCandidates[0],
    imageCount: imageReport.length,
    images: imageReport,
  }, null, 2));
}

function requirePlaywright() {
  try {
    return require("playwright");
  } catch (error) {
    throw new Error(`Cannot load playwright. Install it in the current runtime first. ${error.message}`);
  }
}

async function fillFirst(page, selectors, value, label) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    try {
      if ((await locator.count()) === 0) continue;
      await locator.fill(value, { timeout: 3000 });
      return selector;
    } catch (_error) {
      try {
        await locator.click({ timeout: 1500 });
        await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
        await page.keyboard.type(value, { delay: 0 });
        return selector;
      } catch (_innerError) {
      }
    }
  }
  throw new Error(`Could not fill ${label}`);
}

async function saveDiagnostics(page, packageDir, reason) {
  const directory = path.join(packageDir, "diagnostics");
  ensureDir(directory);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const screenshotPath = path.join(directory, `prepare-${stamp}.png`);
  const htmlPath = path.join(directory, `prepare-${stamp}.html`);
  await page.screenshot({ path: screenshotPath, fullPage: false });
  fs.writeFileSync(htmlPath, await page.content(), "utf8");
  return { reason, screenshotPath, htmlPath };
}

async function waitUntilContextClosed(context) {
  await new Promise((resolve) => {
    const keepAlive = setInterval(() => {}, 60 * 1000);
    context.once("close", () => {
      clearInterval(keepAlive);
      resolve();
    });
  });
}

async function commandOpenLogin(args) {
  const profile = loadEffectiveProfile();
  const { chromium } = requirePlaywright();
  const waitMs = Number(args["wait-ms"] || 600000);
  const navTimeoutMs = Number(args["nav-timeout-ms"] || Math.min(waitMs, 30000));
  ensureDir(profile.browser_profile_dir);
  const context = await chromium.launchPersistentContext(profile.browser_profile_dir, {
    headless: Boolean(args.headless),
    viewport: { width: 1440, height: 1000 },
    args: ["--disable-blink-features=AutomationControlled"],
  });
  const page = context.pages()[0] || (await context.newPage());
  try {
    await page.goto(DEFAULT_CREATOR_PUBLISH_URL, { waitUntil: "domcontentloaded", timeout: navTimeoutMs });
    console.log(JSON.stringify({
      ok: true,
      browserProfileDir: profile.browser_profile_dir,
      waitMs,
      navTimeoutMs,
      message: "Browser opened for Xiaohongshu creator login. Finish login in this profile, then rerun prepare.",
    }, null, 2));
    if (args["keep-open"]) {
      console.log("Browser kept open because --keep-open was set. Close the browser after login is complete.");
      await waitUntilContextClosed(context);
      return;
    }
    await page.waitForTimeout(waitMs);
  } finally {
    if (!args["keep-open"]) {
      await context.close();
    }
  }
}

async function commandPrepare(args) {
  if (!args["package-dir"]) throw new Error("Missing --package-dir");
  const pkg = path.resolve(args["package-dir"]);
  const content = parseContentMarkdown(readText(path.join(pkg, "content.md")));
  const title = content.titleCandidates[0] || "小红书图文";
  const body = [content.body, content.tags].filter(Boolean).join("\n\n");
  const imagePaths = content.images.map((rel) => path.join(pkg, "images", path.basename(rel)));
  const profile = loadEffectiveProfile();
  const { chromium } = requirePlaywright();
  const waitMs = Number(args["wait-ms"] || 600000);
  const navTimeoutMs = Number(args["nav-timeout-ms"] || Math.min(waitMs, 30000));
  ensureDir(profile.browser_profile_dir);
  const context = await chromium.launchPersistentContext(profile.browser_profile_dir, {
    headless: Boolean(args.headless),
    viewport: { width: 1440, height: 1000 },
    args: ["--disable-blink-features=AutomationControlled"],
  });
  const page = context.pages()[0] || (await context.newPage());
  let failed = false;
  try {
    await page.goto(DEFAULT_CREATOR_PUBLISH_URL, { waitUntil: "domcontentloaded", timeout: navTimeoutMs });
    await Promise.race([
      page.getByText("上传图文", { exact: true }).first().waitFor({ timeout: waitMs }),
      page.locator('input[type="file"]').first().waitFor({ timeout: waitMs }),
    ]);
    const tab = page.getByText("上传图文", { exact: true });
    if ((await tab.count()) > 0) {
      await tab.last().click({ timeout: 15000 });
      await page.waitForTimeout(800);
    }
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles(imagePaths, { timeout: 30000 });
    await page.waitForTimeout(5000);
    const titleSelector = await fillFirst(page, [
      'input[placeholder*="标题"]',
      'textarea[placeholder*="标题"]',
      '[contenteditable="true"][placeholder*="标题"]',
      '.title input',
      '.title textarea',
    ], title, "title");
    const bodySelector = await fillFirst(page, [
      'textarea[placeholder*="正文"]',
      'textarea[placeholder*="描述"]',
      'textarea[placeholder*="分享"]',
      '[contenteditable="true"][placeholder*="正文"]',
      '[contenteditable="true"][data-placeholder*="正文"]',
      '.ql-editor',
      '.ProseMirror',
      '[contenteditable="true"]',
    ], body, "body");

    console.log(JSON.stringify({
      ok: true,
      packageDir: pkg,
      title,
      imageCount: imagePaths.length,
      selectors: { titleSelector, bodySelector },
      browserProfileDir: profile.browser_profile_dir,
      waitMs,
      navTimeoutMs,
      message: "Draft is prepared in the browser. Review manually and publish manually.",
    }, null, 2));
  } catch (error) {
    const diagnostics = await saveDiagnostics(page, pkg, error.message);
    console.error(JSON.stringify({ ok: false, error: error.message, diagnostics }, null, 2));
    failed = true;
  } finally {
    if (args["keep-open"]) {
      console.log("Browser kept open because --keep-open was set. Close the browser after review is complete.");
      await waitUntilContextClosed(context);
    } else {
      await context.close();
    }
  }
  if (failed) process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];
  if (!command || command === "help" || command === "--help") {
    usage();
    return;
  }
  if (command === "doctor") {
    commandDoctor();
    return;
  }
  if (command === "init") {
    commandInit();
    return;
  }
  if (command === "open-login") {
    await commandOpenLogin(args);
    return;
  }
  if (command === "build") {
    buildFromInput(args);
    return;
  }
  if (command === "validate") {
    if (!args["package-dir"]) throw new Error("Missing --package-dir");
    validatePackage(args["package-dir"]);
    return;
  }
  if (command === "prepare") {
    await commandPrepare(args);
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
