import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const USERNAME = "tenchiift";
const OUT_DIR = path.resolve("assets");
const MEDIA_DIR = path.join(OUT_DIR, "media");
const WIDTH = 840;

const MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function loadMediaDataUri(stem) {
  for (const [ext, mime] of Object.entries(MIME_BY_EXT)) {
    const file = path.join(MEDIA_DIR, `${stem}${ext}`);
    if (fs.existsSync(file)) {
      const b64 = fs.readFileSync(file).toString("base64");
      return `data:${mime};base64,${b64}`;
    }
  }
  return null;
}

function wrapText(text, maxChars) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

const GRAPHQL_QUERY = `
query($login: String!) {
  user(login: $login) {
    login
    name
    location
    createdAt
    publicRepos: repositories(privacy: PUBLIC) { totalCount }
    followers { totalCount }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
    repositories(
      first: 50
      ownerAffiliations: OWNER
      privacy: PUBLIC
      isFork: false
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      nodes {
        name
        description
        url
        pushedAt
        stargazerCount
        primaryLanguage { name }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node { name }
          }
        }
      }
    }
  }
}
`;

// Repos whose byte counts are dominated by decompiled artifacts (e.g. APK Smali/Java)
// are excluded from the language breakdown so the chart reflects authored source code.
const EXCLUDED_FROM_LANG_BYTES = new Set(["Tee-V"]);

const THEMES = {
  dark: {
    id: "dark",
    bgTop: "#161b26",
    bgBottom: "#0d1017",
    border: "rgba(255,255,255,0.11)",
    rule: "rgba(255,255,255,0.12)",
    text: "#f8fafc",
    textSoft: "#a6aec0",
    textMuted: "#6c7388",
    pink: "#f9a8d4",
    pinkStrong: "#fbcfe8",
    pinkTextOnFill: "#0d1017",
    pillBg: "rgba(249,168,212,0.12)",
    pillBorder: "rgba(249,168,212,0.32)",
    chipBg: "rgba(255,255,255,0.05)",
    chipBorder: "rgba(255,255,255,0.11)",
    chipText: "#cbd5e1",
    dotColor: "#f9a8d4",
    heat: ["#1c2230", "#4a2338", "#8f3d67", "#cf6fa0", "#f9a8d4"],
    barColors: ["#f9a8d4", "#e2e8f0", "#f472b6", "#94a3b8", "#475569"],
    barTrack: "#1e2433",
  },
  light: {
    id: "light",
    bgTop: "#ffffff",
    bgBottom: "#fbfbfd",
    border: "rgba(13,16,23,0.12)",
    rule: "rgba(13,16,23,0.13)",
    text: "#0d1017",
    textSoft: "#454b5c",
    textMuted: "#6c7388",
    pink: "#db2777",
    pinkStrong: "#be185d",
    pinkTextOnFill: "#ffffff",
    pillBg: "#fce7f3",
    pillBorder: "rgba(219,39,119,0.28)",
    chipBg: "#f1f3f7",
    chipBorder: "rgba(13,16,23,0.10)",
    chipText: "#334155",
    dotColor: "#f472b6",
    heat: ["#edf0f5", "#fce7f3", "#f9a8d4", "#ec4899", "#be185d"],
    barColors: ["#db2777", "#0d1017", "#f472b6", "#64748b", "#cbd5e1"],
    barTrack: "#e8ecf2",
  },
};

const FONT_DISPLAY = "'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const FONT_BODY = "'Barlow', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'SFMono-Regular', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

const ICONS_DIR = path.resolve("scripts", "icons");

const STACK_GROUPS = [
  {
    title: "LANGUAGES",
    items: [
      { id: "typescript", label: "TS" },
      { id: "javascript", label: "JS" },
      { id: "python", label: "Python" },
      { id: "php", label: "PHP" },
      { id: "html5", label: "HTML" },
      { id: "css3", label: "CSS" },
    ],
  },
  {
    title: "FRAMEWORKS & UI",
    items: [
      { id: "react", label: "React" },
      { id: "tailwindcss", label: "Tailwind" },
      { id: "laravel", label: "Laravel" },
      { id: "flutter", label: "Flutter" },
    ],
  },
  {
    title: "BACKEND & DATABASE",
    items: [
      { id: "nodejs", label: "Node.js" },
      { id: "supabase", label: "Supabase" },
      { id: "mysql", label: "MySQL" },
    ],
  },
  {
    title: "PLATFORMS & TOOLS",
    items: [
      { id: "apple", label: "iOS" },
      { id: "android", label: "Android" },
      { id: "figma", label: "Figma" },
      { id: "recto", label: "Recto" },
      { id: "git", label: "Git" },
      { id: "github", label: "GitHub" },
    ],
  },
];

// Monochrome icons whose original SVG fills are black need light fills in dark mode.
const MONO_DARK_OVERRIDE = new Set(["apple", "github"]);

function inlineIconGraphic(iconId, x, y, size, t, prefix) {
  // Prefer SVG vector icon; fall back to PNG (e.g. recto.png) as base64 <image>
  const pngFile = path.join(ICONS_DIR, `${iconId}.png`);
  const svgFile = path.join(ICONS_DIR, `${iconId}.svg`);

  if (fs.existsSync(svgFile)) {
    const raw = fs.readFileSync(svgFile, "utf8");
    const vbMatch = raw.match(/viewBox="([^"]+)"/i);
    const [minX, minY, vbW, vbH] = (vbMatch ? vbMatch[1] : "0 0 128 128")
      .trim()
      .split(/[\s,]+/)
      .map(Number);

    let inner = raw.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>[\s\S]*$/i, "");

    // Namespace internal IDs (gradients, clipPaths, filters) so icons never collide
    const ids = [...inner.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    for (const oldId of new Set(ids)) {
      const newId = `${prefix}-${iconId}-${oldId}`;
      inner = inner
        .replaceAll(`id="${oldId}"`, `id="${newId}"`)
        .replaceAll(`url(#${oldId})`, `url(#${newId})`)
        .replaceAll(`href="#${oldId}"`, `href="#${newId}"`);
    }

    // Ensure monochrome dark-filled icons stay crisp in dark mode
    if (MONO_DARK_OVERRIDE.has(iconId)) {
      const fillColor = t.id === "dark" ? "#f1f5f9" : "#0d1017";
      inner = inner.replaceAll('fill="#181616"', `fill="${fillColor}"`);
      inner = inner.replaceAll('fill="#000"', `fill="${fillColor}"`);
      inner = inner.replaceAll('fill="#000000"', `fill="${fillColor}"`);
      inner = `<g fill="${fillColor}">${inner}</g>`;
    }

    // Flat <g transform> (no nested <svg>) so GitHub camo and all browsers render reliably
    const scale = Math.min(size / (vbW || 128), size / (vbH || 128));
    const tx = x + (size - (vbW || 128) * scale) / 2 - (minX || 0) * scale;
    const ty = y + (size - (vbH || 128) * scale) / 2 - (minY || 0) * scale;
    return `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">${inner}</g>`;
  }

  if (fs.existsSync(pngFile)) {
    const b64 = fs.readFileSync(pngFile).toString("base64");
    const clipId = `${prefix}-${iconId}-clip`;
    return (
      `<clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="6" ry="6" /></clipPath>` +
      `<image href="data:image/png;base64,${b64}" x="${x}" y="${y}" width="${size}" height="${size}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice" />`
    );
  }

  return "";
}

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function formatMonth(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
}

function cardDefs(t, idPrefix) {
  return `
    <linearGradient id="${idPrefix}-bg" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${t.bgTop}" />
      <stop offset="100%" stop-color="${t.bgBottom}" />
    </linearGradient>
    <clipPath id="${idPrefix}-clip">
      <rect x="0.75" y="0.75" width="${WIDTH - 1.5}" height="__HEIGHT__" rx="14" ry="14" />
    </clipPath>
  `;
}

function cardShell(height, t, idPrefix, inner, extraDefs = "") {
  const defs = (cardDefs(t, idPrefix) + extraDefs).replaceAll("__HEIGHT__", String(height - 1.5));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img">
  <defs>${defs}</defs>
  <rect x="0.75" y="0.75" width="${WIDTH - 1.5}" height="${height - 1.5}" rx="14" ry="14" fill="url(#${idPrefix}-bg)" stroke="${t.border}" stroke-width="1.2" />
  <g clip-path="url(#${idPrefix}-clip)">
    ${inner}
  </g>
</svg>
`;
}

function heroDotMatrix(t, height) {
  const step = 11;
  const size = 6;
  const maxOpacity = t.id === "dark" ? 0.55 : 0.36;
  const rects = [];

  for (let y = 104; y < height - 2; y += step) {
    const ny = (y - 104) / (height - 104); // 0 top fade -> 1 bottom
    for (let x = 6; x < WIDTH - 6; x += step) {
      const distLeft = Math.hypot(x / 290, (height - y) / 195);
      const distRight = Math.hypot((WIDTH - x) / 290, (height - y) / 195);
      const d = Math.min(distLeft, distRight);
      if (d > 1.08) continue;

      const falloff = Math.pow(Math.max(0, 1 - d / 1.08), 1.65) * Math.pow(ny, 0.85);
      const opacity = falloff * maxOpacity;
      if (opacity < 0.03) continue;

      rects.push(
        `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="1.5" fill="${t.dotColor}" fill-opacity="${opacity.toFixed(3)}" />`
      );
    }
  }
  return rects.join("");
}

function renderHero(user, t, avatarUri) {
  const hasAvatar = Boolean(avatarUri);
  const height = hasAvatar ? 376 : 296;
  const shiftY = hasAvatar ? 80 : 0;
  const repos = user.publicRepos?.totalCount ?? 0;
  const contribs = user.contributionsCollection?.contributionCalendar?.totalContributions ?? 0;
  const activeSince = new Date(user.createdAt).getUTCFullYear() || 2025;
  const avSize = 84;
  const avX = Math.round((WIDTH - avSize) / 2);
  const avY = 54;

  const extraDefs = `
    <radialGradient id="hero-${t.id}-glow" cx="50%" cy="100%" r="58%">
      <stop offset="0%" stop-color="${t.dotColor}" stop-opacity="${t.id === "dark" ? "0.14" : "0.09"}" />
      <stop offset="100%" stop-color="${t.dotColor}" stop-opacity="0" />
    </radialGradient>
    ${hasAvatar ? `<clipPath id="hero-${t.id}-av"><rect x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" rx="20" ry="20" /></clipPath>` : ""}
  `;

  const avatarBlock = hasAvatar
    ? `
    <!-- Centered avatar (Profile A, no outline) -->
    <image href="${avatarUri}" x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" clip-path="url(#hero-${t.id}-av)" preserveAspectRatio="xMidYMid slice" />
    `
    : "";

  const inner = `
    <rect x="0" y="0" width="${WIDTH}" height="${height}" fill="url(#hero-${t.id}-glow)" />
    ${heroDotMatrix(t, height)}

    <!-- Top meta row (clean text, no glass pills) -->
    <text x="36" y="42" fill="${t.text}" font-family="${FONT_DISPLAY}" font-size="13" font-weight="700" letter-spacing="1.2">AKMAL IZZAT</text>
    <circle cx="154" cy="37.5" r="3" fill="${t.pink}" />
    <text x="170" y="42" fill="${t.pink}" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="0.8">OPEN FOR INTERN</text>

    <text x="${WIDTH - 36}" y="42" text-anchor="end" fill="${t.text}" font-family="${FONT_MONO}" font-size="11" font-weight="600" letter-spacing="0.3">Jertih, Terengganu <tspan fill="${t.pink}">·</tspan> MYT +08</text>

    ${avatarBlock}

    <!-- Focal handle -->
    <text x="${WIDTH / 2}" y="${128 + shiftY}" text-anchor="middle" fill="${t.pink}" font-family="${FONT_DISPLAY}" font-size="56" font-weight="700" letter-spacing="-1.6">@tenchiift</text>

    <!-- Bio -->
    <text x="${WIDTH / 2}" y="${166 + shiftY}" text-anchor="middle" fill="${t.textSoft}" font-family="${FONT_BODY}" font-size="15.5" font-weight="400">
      Diploma in Computer Science student at KPMIM.
    </text>
    <text x="${WIDTH / 2}" y="${189 + shiftY}" text-anchor="middle" fill="${t.textSoft}" font-family="${FONT_BODY}" font-size="15.5" font-weight="400">
      Building practical, local-first tools, iOS tweaks, and web apps from Terengganu.
    </text>

    <!-- Divider -->
    <line x1="180" y1="${216 + shiftY}" x2="${WIDTH - 180}" y2="${216 + shiftY}" stroke="${t.rule}" stroke-width="1" stroke-dasharray="3 4" />

    <!-- Real telemetry stats -->
    <g transform="translate(0, ${240 + shiftY})">
      <text x="270" y="0" text-anchor="middle" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10" font-weight="600" letter-spacing="1.1">PUBLIC REPOS</text>
      <text x="270" y="29" text-anchor="middle" fill="${t.text}" font-family="${FONT_DISPLAY}" font-size="25" font-weight="700">${repos}</text>

      <text x="${WIDTH / 2}" y="0" text-anchor="middle" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10" font-weight="600" letter-spacing="1.1">CONTRIBUTIONS (12M)</text>
      <text x="${WIDTH / 2}" y="29" text-anchor="middle" fill="${t.text}" font-family="${FONT_DISPLAY}" font-size="25" font-weight="700">${contribs}</text>

      <text x="570" y="0" text-anchor="middle" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10" font-weight="600" letter-spacing="1.1">ACTIVE SINCE</text>
      <text x="570" y="29" text-anchor="middle" fill="${t.text}" font-family="${FONT_DISPLAY}" font-size="25" font-weight="700">${activeSince}</text>
    </g>
  `;

  return cardShell(height, t, `hero-${t.id}`, inner, extraDefs);
}

function renderWorkCard(project, t, thumbUri) {
  const w = 272;
  const h = 248;
  const imgH = 146;
  const cid = `work-${project.slug}-${t.id}`;
  const lines = wrapText(project.description, 38);

  const pills = [];
  let px = 14;
  for (const tag of project.tags.slice(0, 2)) {
    const pw = Math.round(tag.length * 5.9 + 14);
    pills.push(
      `<rect x="${px}" y="${h - 32}" width="${pw}" height="20" rx="5" fill="${t.chipBg}" stroke="${t.chipBorder}" stroke-width="1" />` +
      `<text x="${px + pw / 2}" y="${h - 18.5}" text-anchor="middle" fill="${t.chipText}" font-family="${FONT_MONO}" font-size="9.2" font-weight="500">${esc(tag)}</text>`
    );
    px += pw + 6;
  }

  const topBlock = thumbUri
    ? `<image href="${thumbUri}" x="0" y="0" width="${w}" height="${imgH}" preserveAspectRatio="xMidYMid slice" />`
    : `<rect x="0" y="0" width="${w}" height="${imgH}" fill="${t.pillBg}" fill-opacity="0.4" />` +
      `<text x="${w / 2}" y="${imgH / 2 + 4}" text-anchor="middle" fill="${t.pink}" font-family="${FONT_MONO}" font-size="10" font-weight="600">${esc(project.status)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
  <defs>
    <linearGradient id="${cid}-bg" x1="0" y1="0" x2="0.2" y2="1">
      <stop offset="0%" stop-color="${t.bgTop}" />
      <stop offset="100%" stop-color="${t.bgBottom}" />
    </linearGradient>
    <clipPath id="${cid}-clip">
      <rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="12" ry="12" />
    </clipPath>
  </defs>
  <rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="12" ry="12" fill="url(#${cid}-bg)" stroke="${t.border}" stroke-width="1.2" />
  <g clip-path="url(#${cid}-clip)">
    ${topBlock}
    <line x1="0" y1="${imgH}" x2="${w}" y2="${imgH}" stroke="${t.border}" stroke-width="1" />

    <text x="14" y="${imgH + 23}" fill="${t.text}" font-family="${FONT_DISPLAY}" font-size="14" font-weight="700">${esc(project.title)}</text>
    <text x="14" y="${imgH + 42}" fill="${t.textSoft}" font-family="${FONT_BODY}" font-size="11.4">${esc(lines[0] || "")}</text>
    ${lines[1] ? `<text x="14" y="${imgH + 57}" fill="${t.textSoft}" font-family="${FONT_BODY}" font-size="11.4">${esc(lines[1])}</text>` : ""}

    ${pills.join("")}
    <text x="${w - 14}" y="${h - 18.5}" text-anchor="end" fill="${t.pink}" font-family="${FONT_MONO}" font-size="9.6" font-weight="600">${esc(project.cta)}</text>
  </g>
</svg>
`;
}

function renderEmptySlotCard(t) {
  const w = 272;
  const h = 248;
  const slotBg = t.id === "dark" ? "rgba(255,255,255,0.02)" : "rgba(13,16,23,0.015)";
  const slotBorder = t.id === "dark" ? "rgba(255,255,255,0.10)" : "rgba(13,16,23,0.12)";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
  <rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="12" ry="12" fill="${slotBg}" stroke="${slotBorder}" stroke-width="1.2" stroke-dasharray="5 5" />
  <text x="${w / 2}" y="${h / 2 + 4}" text-anchor="middle" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10" font-weight="500">open slot</text>
</svg>
`;
}

function computeLanguageBreakdown(repos) {
  const totals = new Map();
  for (const repo of repos) {
    if (EXCLUDED_FROM_LANG_BYTES.has(repo.name)) continue;
    for (const edge of repo.languages?.edges ?? []) {
      const name = edge.node.name;
      totals.set(name, (totals.get(name) ?? 0) + edge.size);
    }
  }
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  const sum = top.reduce((acc, [, size]) => acc + size, 0) || 1;
  return top.map(([name, size], idx) => ({
    name,
    size,
    pct: (size / sum) * 100,
    idx,
  }));
}

function renderStackCard(repos, t) {
  const height = 438;
  const langs = computeLanguageBreakdown(repos);

  const subBg = t.id === "dark" ? "rgba(255,255,255,0.025)" : "#f7f8fa";
  const tileBg = t.id === "dark" ? "#1b2130" : "#ffffff";
  const tileBorder = t.id === "dark" ? "rgba(255,255,255,0.09)" : "rgba(13,16,23,0.09)";

  // 2x2 grid of category boxes (with text labels below every icon)
  const boxW = 386;
  const boxH = 119;
  const gap = 14;
  const originX = 27;
  const originY = 48;

  const groupBlocks = STACK_GROUPS.map((group, gi) => {
    const col = gi % 2;
    const row = Math.floor(gi / 2);
    const bx = originX + col * (boxW + gap);
    const by = originY + row * (boxH + gap);

    const tileSize = 40;
    const tileGap = group.items.length >= 6 ? 16 : 24;
    const totalW = group.items.length * tileSize + (group.items.length - 1) * tileGap;
    const startTileX = bx + Math.round((boxW - totalW) / 2);
    const tileY = by + 42;

    const iconTiles = group.items.map((item, ii) => {
      const tx = startTileX + ii * (tileSize + tileGap);
      const iconSize = 25;
      const ix = tx + (tileSize - iconSize) / 2;
      const iy = tileY + (tileSize - iconSize) / 2;
      return `
        <g>
          <rect x="${tx}" y="${tileY}" width="${tileSize}" height="${tileSize}" rx="10" fill="${tileBg}" stroke="${tileBorder}" stroke-width="1" />
          ${inlineIconGraphic(item.id, ix, iy, iconSize, t, `sk-${t.id}`)}
          <text x="${tx + tileSize / 2}" y="${tileY + tileSize + 15}" text-anchor="middle" fill="${t.textSoft}" font-family="${FONT_MONO}" font-size="9.2" font-weight="500">${esc(item.label)}</text>
        </g>
      `;
    });

    return `
      <rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="12" fill="${subBg}" stroke="${t.border}" stroke-width="1" />
      <text x="${bx + boxW / 2}" y="${by + 25}" text-anchor="middle" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10.2" font-weight="600" letter-spacing="1.2">${esc(group.title)}</text>
      ${iconTiles.join("")}
    `;
  });

  // Bottom Languages inner panel
  const langBoxX = originX;
  const langBoxY = originY + 2 * (boxH + gap);
  const langBoxW = boxW * 2 + gap;
  const langBoxH = 104;

  const barX = langBoxX + 22;
  const barY = langBoxY + 42;
  const barW = langBoxW - 44;
  const barH = 11;
  let segX = barX;
  const segs = langs.map((lang, i) => {
    const isLast = i === langs.length - 1;
    const w = isLast ? Math.max(0, barX + barW - segX) : Math.max(4, Math.round((lang.pct / 100) * barW));
    const el = `<rect x="${segX}" y="${barY}" width="${w}" height="${barH}" fill="${t.barColors[i % t.barColors.length]}" />`;
    segX += w;
    return el;
  });

  const legendCols = langs.map((lang, i) => {
    const lx = barX + i * 151;
    const color = t.barColors[i % t.barColors.length];
    return `
      <rect x="${lx}" y="${langBoxY + 70}" width="9" height="9" rx="2.5" fill="${color}" />
      <text x="${lx + 15}" y="${langBoxY + 78}" fill="${t.text}" font-family="${FONT_BODY}" font-size="12.5" font-weight="600">${esc(lang.name)}</text>
      <text x="${lx + 15}" y="${langBoxY + 93}" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10.5">${lang.pct.toFixed(1)}%</text>
    `;
  });

  const extraDefs = `
    <clipPath id="stack-bar-${t.id}">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5.5" ry="5.5" />
    </clipPath>
  `;

  const inner = `
    <rect x="27" y="21" width="7" height="7" rx="2" fill="${t.pink}" />
    <text x="42" y="29" fill="${t.text}" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="1.1">TECH STACK &amp; LANGUAGES</text>
    <text x="${WIDTH - 27}" y="29" text-anchor="end" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10.5">synced daily</text>

    ${groupBlocks.join("")}

    <rect x="${langBoxX}" y="${langBoxY}" width="${langBoxW}" height="${langBoxH}" rx="12" fill="${subBg}" stroke="${t.border}" stroke-width="1" />
    <text x="${barX}" y="${langBoxY + 26}" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.1">TOP ${langs.length} LANGUAGES</text>
    <text x="${barX + barW}" y="${langBoxY + 26}" text-anchor="end" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10">source repos · excludes Tee-V APK dump</text>

    <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5.5" fill="${t.barTrack}" />
    <g clip-path="url(#stack-bar-${t.id})">
      ${segs.join("")}
    </g>

    ${legendCols.join("")}
  `;

  return cardShell(height, t, `stack-${t.id}`, inner, extraDefs);
}

function heatLevel(count) {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

function renderActivityCard(calendar, t) {
  const height = 186;
  const weeks = calendar?.weeks ?? [];
  const total = calendar?.totalContributions ?? 0;

  // Show up to 53 weeks centered cleanly across the card
  const cell = 11.2;
  const gap = 3.5;
  const pitch = cell + gap;
  const gridWidth = weeks.length * pitch - gap;
  const startX = Math.round((WIDTH - gridWidth) / 2);
  const startY = 58;

  const monthLabels = [];
  let lastMonth = "";
  let lastLabelWeek = -10;
  const cells = [];

  weeks.forEach((week, wi) => {
    const firstDay = week.contributionDays?.[0];
    if (firstDay) {
      const m = formatMonth(firstDay.date);
      const nextMonth = weeks[wi + 1]?.contributionDays?.[0]
        ? formatMonth(weeks[wi + 1].contributionDays[0].date)
        : m;
      const isStubStart = wi === 0 && nextMonth !== m;
      if (!isStubStart && m !== lastMonth) {
        if (wi - lastLabelWeek >= 3 && wi <= weeks.length - 2) {
          monthLabels.push(
            `<text x="${startX + wi * pitch}" y="48" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="9.5">${m}</text>`
          );
          lastLabelWeek = wi;
        }
        lastMonth = m;
      }
    }
    (week.contributionDays ?? []).forEach((day, di) => {
      const x = startX + wi * pitch;
      const y = startY + di * pitch;
      const level = heatLevel(day.contributionCount);
      cells.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell}" height="${cell}" rx="2.6" fill="${t.heat[level]}">` +
        `<title>${day.date}: ${day.contributionCount} contribution${day.contributionCount === 1 ? "" : "s"}</title></rect>`
      );
    });
  });

  // Legend bottom-right
  const legendY = startY + 7 * pitch + 14;
  const legendX = startX + gridWidth - 134;
  const swatches = t.heat.map(
    (c, idx) => `<rect x="${legendX + 34 + idx * 14}" y="${legendY - 9}" width="10" height="10" rx="2.2" fill="${c}" />`
  );

  const inner = `
    <text x="28" y="30" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" letter-spacing="1.2">CONTRIBUTION ACTIVITY</text>
    <text x="${WIDTH - 28}" y="30" text-anchor="end" fill="${t.textSoft}" font-family="${FONT_MONO}" font-size="10.5"><tspan fill="${t.pink}" font-weight="700">${total}</tspan> contributions in the last year</text>

    ${monthLabels.join("")}
    ${cells.join("")}

    <text x="${startX}" y="${legendY}" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="9.5">Synced daily via GitHub Actions</text>
    <text x="${legendX}" y="${legendY}" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="9.5">Less</text>
    ${swatches.join("")}
    <text x="${legendX + 108}" y="${legendY}" fill="${t.textMuted}" font-family="${FONT_MONO}" font-size="9.5">More</text>
  `;

  return cardShell(height, t, `activity-${t.id}`, inner);
}

function buildFeaturedProjects(repos) {
  const byName = new Map(repos.map((r) => [r.name, r]));
  const artview = byName.get("ArtView");
  const teev = byName.get("Tee-V");
  const clipture = byName.get("clipture");

  return [
    {
      slug: "skorplus",
      title: "Project SkorPlus",
      featured: true,
      status: "LIVE WEB APP",
      description: "Study companion for KPMIM & MAT1113 with AI study buddy.",
      tags: ["React 19", "Supabase"],
      stars: 0,
      updated: "Dec 5, 2026",
      cta: "Live ↗",
    },
    {
      slug: "teev",
      title: "Tee-V",
      featured: true,
      status: "ANDROID",
      description: "Android TV and mobile media companion maintained on GitHub.",
      tags: ["Smali", "Android"],
      stars: teev?.stargazerCount ?? 0,
      updated: formatShortDate(teev?.pushedAt),
      cta: "Repo ↗",
    },
    {
      slug: "clipture",
      title: "Clipture",
      featured: true,
      status: "DESKTOP TOOL",
      description: "100% local clipboard manager with API key masking on device.",
      tags: ["TypeScript", "Tauri"],
      stars: clipture?.stargazerCount ?? 0,
      updated: formatShortDate(clipture?.pushedAt),
      cta: "Repo ↗",
    },
    {
      slug: "artview",
      title: "ArtView",
      featured: true,
      status: "IOS TWEAK",
      description: "iOS 12 Lock Screen Now Playing tweak with .fbskin themes.",
      tags: ["iOS 12", ".fbskin"],
      stars: artview?.stargazerCount ?? 0,
      updated: formatShortDate(artview?.pushedAt),
      cta: "Repo ↗",
    },
  ];
}

async function fetchGitHubData() {
  const inputIdx = process.argv.indexOf("--input");
  if (inputIdx !== -1 && process.argv[inputIdx + 1]) {
    const raw = fs.readFileSync(process.argv[inputIdx + 1], "utf8");
    return JSON.parse(raw);
  }

  const token = process.env.GITHUB_TOKEN;
  if (token) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": `${USERNAME}-profile-generator`,
      },
      body: JSON.stringify({ query: GRAPHQL_QUERY, variables: { login: USERNAME } }),
    });
    if (!res.ok) {
      throw new Error(`GitHub GraphQL failed: ${res.status} ${await res.text()}`);
    }
    const json = await res.json();
    if (json.errors?.length) {
      throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
    }
    return json;
  }

  // Fallback for local runs using authenticated gh CLI
  const out = execFileSync(
    "gh",
    ["api", "graphql", "-f", `query=${GRAPHQL_QUERY}`, "-f", `login=${USERNAME}`],
    { encoding: "utf8" }
  );
  return JSON.parse(out);
}

async function main() {
  const payload = await fetchGitHubData();
  const user = payload?.data?.user;
  if (!user) throw new Error("Missing data.user in GitHub GraphQL response");

  const repos = user.repositories?.nodes ?? [];
  const calendar = user.contributionsCollection?.contributionCalendar;
  const projects = buildFeaturedProjects(repos);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  const avatarUri = loadMediaDataUri("avatar");
  const projectThumbs = Object.fromEntries(
    projects.map((p) => [p.slug, loadMediaDataUri(p.slug)])
  );

  for (const theme of Object.values(THEMES)) {
    fs.writeFileSync(path.join(OUT_DIR, `hero-${theme.id}.svg`), renderHero(user, theme, avatarUri));
    fs.writeFileSync(path.join(OUT_DIR, `stack-${theme.id}.svg`), renderStackCard(repos, theme));
    fs.writeFileSync(path.join(OUT_DIR, `activity-${theme.id}.svg`), renderActivityCard(calendar, theme));
    for (const project of projects) {
      fs.writeFileSync(
        path.join(OUT_DIR, `work-${project.slug}-${theme.id}.svg`),
        renderWorkCard(project, theme, projectThumbs[project.slug])
      );
    }
    fs.writeFileSync(path.join(OUT_DIR, `work-slot-${theme.id}.svg`), renderEmptySlotCard(theme));
  }

  console.log(
    `Generated ${2 * (3 + projects.length)} SVGs in ${OUT_DIR} ` +
    `(repos=${user.publicRepos?.totalCount}, contribs=${calendar?.totalContributions})`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
