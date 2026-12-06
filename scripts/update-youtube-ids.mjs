import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SEARCH_WINDOW_DAYS = 45;
const SEARCH_MAX_RESULTS = 10;
const REQUEST_DELAY_MS = 150;
const SUMMARY_FILE_NAME = "youtube-update-summary.json";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePositiveInteger(raw, label) {
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error(`${label} は 1 以上の整数を指定してください。`);
  }

  return limit;
}

function parseLimit(argv = process.argv.slice(2), env = process.env) {
  const flagIndex = argv.findIndex(
    (argument) => argument === "--limit" || argument.startsWith("--limit="),
  );
  let raw;
  let label = "MAX_ITEMS";

  if (flagIndex !== -1) {
    raw = argv[flagIndex].startsWith("--limit=")
      ? argv[flagIndex].slice("--limit=".length)
      : argv[flagIndex + 1];
    label = "--limit";
  } else if (env.MAX_ITEMS) {
    raw = env.MAX_ITEMS;
    label = "MAX_ITEMS";
  } else if (env.LIMIT) {
    raw = env.LIMIT;
    label = "LIMIT";
  }

  if (raw == null || String(raw).trim() === "") {
    return null;
  }

  return parsePositiveInteger(String(raw).trim(), label);
}

function findFoodsFile() {
  const candidates = [
    path.join(rootDir, "src/data/foods.ts"),
    path.join(rootDir, "data/foods.ts"),
  ];

  return candidates.find((filePath) => existsSync(filePath)) ?? null;
}

function extractQuotedValue(source, key) {
  const match = source.match(new RegExp(`${key}:\\s*"([^"]*)"`));
  return match ? match[1] : undefined;
}

function extractPrefectures(source) {
  const match = source.match(/prefectures:\s*\[([^\]]*)\]/);
  if (!match) {
    return [];
  }

  return [...match[1].matchAll(/"([^"]*)"/g)].map((item) => item[1]);
}

function splitTopLevelObjects(arrayInner) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < arrayInner.length; index += 1) {
    const char = arrayInner[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "{") {
      if (depth === 0) {
        start = index;
      }
      depth += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        objects.push({
          start,
          end: index + 1,
          text: arrayInner.slice(start, index + 1),
        });
        start = -1;
      }
    }
  }

  return objects;
}

function locateFoodsArray(source) {
  const headerMatch = source.match(
    /export\s+const\s+foods\s*:\s*Food\s*\[\s*\]\s*=\s*\[/,
  );
  if (!headerMatch || headerMatch.index == null) {
    throw new Error("foods 配列の export 宣言が見つかりません。");
  }

  const bracketIndex = headerMatch.index + headerMatch[0].length - 1;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = bracketIndex; index < source.length; index += 1) {
    const char = source[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "[") {
      depth += 1;
    } else if (char === "]") {
      depth -= 1;
      if (depth === 0) {
        return {
          innerStart: bracketIndex + 1,
          innerEnd: index,
          inner: source.slice(bracketIndex + 1, index),
        };
      }
    }
  }

  throw new Error("foods 配列の終端が見つかりません。");
}

function parseFoods(source) {
  const array = locateFoodsArray(source);
  const objects = splitTopLevelObjects(array.inner);

  const foods = objects.map((object) => {
    const id = extractQuotedValue(object.text, "id");
    const name = extractQuotedValue(object.text, "name");

    if (!id || !name) {
      throw new Error("id または name が欠けている食材オブジェクトがあります。");
    }

    return {
      id,
      name,
      prefectures: extractPrefectures(object.text),
      youtubeId: extractQuotedValue(object.text, "youtubeId"),
      object,
    };
  });

  return { array, foods };
}

function applyYoutubeId(objectText, youtubeId) {
  if (/youtubeId:\s*"/.test(objectText)) {
    return objectText.replace(/youtubeId:\s*"[^"]*"/, `youtubeId: "${youtubeId}"`);
  }

  if (/,\s*\}/.test(objectText)) {
    return objectText.replace(/,(\s*)\}/, `,\n    youtubeId: "${youtubeId}",$1}`);
  }

  return objectText.replace(/(\s*)\}/, `,\n    youtubeId: "${youtubeId}",$1}`);
}

function buildSearchQuery(food) {
  const prefecture = food.prefectures[0] ?? "";
  return [prefecture, food.name].filter(Boolean).join(" ").trim();
}

class YoutubeApiError extends Error {
  constructor(pathname, status, payload) {
    const message = payload?.error?.message ?? `HTTP ${status}`;
    super(`YouTube API ${pathname} が失敗しました: ${message}`);
    this.name = "YoutubeApiError";
    this.pathname = pathname;
    this.status = status;
    this.payload = payload;
  }

  get quotaExceeded() {
    if (this.status !== 403) {
      return false;
    }

    const reasons = (this.payload?.error?.errors ?? []).map(
      (item) => item?.reason,
    );
    return reasons.includes("quotaExceeded");
  }
}

function isQuotaExceededError(error) {
  return error instanceof YoutubeApiError && error.quotaExceeded;
}

async function youtubeGet(pathname, params) {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${pathname}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url);
  let payload = {};

  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  if (!response.ok) {
    throw new YoutubeApiError(pathname, response.status, payload);
  }

  return payload;
}

function youtubeWatchUrl(videoId) {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

function escapeMarkdownTableCell(text) {
  return String(text)
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
}

function markdownVideoLink(title, videoId) {
  if (!videoId) {
    return "（未設定）";
  }

  const label = escapeMarkdownTableCell(title || videoId);
  return `[${label}](${youtubeWatchUrl(videoId)})`;
}

async function fetchVideoTitles(apiKey, videoIds) {
  const uniqueIds = [...new Set(videoIds.filter(Boolean))];
  const titles = new Map();

  for (let offset = 0; offset < uniqueIds.length; offset += 50) {
    const chunk = uniqueIds.slice(offset, offset + 50);
    const result = await youtubeGet("videos", {
      part: "snippet",
      id: chunk.join(","),
      key: apiKey,
    });

    for (const item of result.items ?? []) {
      const title = item?.snippet?.title;
      if (item?.id) {
        titles.set(item.id, typeof title === "string" && title ? title : item.id);
      }
    }

    if (offset + 50 < uniqueIds.length) {
      await delay(REQUEST_DELAY_MS);
    }
  }

  return titles;
}

async function findLatestEmbeddableVideo(apiKey, query, publishedAfter) {
  const searchResult = await youtubeGet("search", {
    part: "snippet",
    type: "video",
    order: "date",
    publishedAfter,
    maxResults: String(SEARCH_MAX_RESULTS),
    q: query,
    key: apiKey,
  });

  const searchItems = (searchResult.items ?? [])
    .map((item) => ({
      videoId: item?.id?.videoId,
      title: item?.snippet?.title,
    }))
    .filter((item) => typeof item.videoId === "string" && item.videoId.length > 0);

  if (searchItems.length === 0) {
    return null;
  }

  await delay(REQUEST_DELAY_MS);

  const videoIds = searchItems.map((item) => item.videoId);
  const videosResult = await youtubeGet("videos", {
    part: "status,snippet",
    id: videoIds.join(","),
    key: apiKey,
  });

  const details = new Map(
    (videosResult.items ?? []).map((item) => [
      item.id,
      {
        status: item.status ?? {},
        title: item.snippet?.title,
      },
    ]),
  );

  for (const searchItem of searchItems) {
    const detail = details.get(searchItem.videoId);
    if (
      detail?.status?.embeddable === true &&
      detail?.status?.privacyStatus === "public"
    ) {
      return {
        id: searchItem.videoId,
        title: detail.title || searchItem.title || searchItem.videoId,
      };
    }
  }

  return null;
}

function buildPrBody(summary) {
  const rows = summary.changes
    .filter((change) => change.updated)
    .map(
      (change) =>
        `| \`${change.id}\` | ${escapeMarkdownTableCell(change.name)} | ${markdownVideoLink(
          change.oldTitle,
          change.oldId ?? change.previousYoutubeId,
        )} | ${markdownVideoLink(
          change.newTitle,
          change.newId ?? change.youtubeId,
        )} |`,
    )
    .join("\n");

  const summaryLines = [
    "## Summary",
    "",
    `直近${SEARCH_WINDOW_DAYS}日以内の埋め込み可能な公開動画で \`youtubeId\` を更新しました。`,
    "",
    `- 更新件数: ${summary.updatedCount}`,
    `- 維持件数: ${summary.unchangedCount}`,
    `- 対象件数: ${summary.processedCount}${summary.limit == null ? "" : `（limit=${summary.limit}）`}`,
    `- 対象ファイル: \`${summary.foodsFile}\``,
  ];

  if (summary.quotaExceeded) {
    summaryLines.push(
      "- 注意: YouTube API のクォータ超過のため、途中で検索を打ち切りました。",
    );
  }

  return [
    ...summaryLines,
    "",
    "## Changes",
    "",
    "| id | 食材名 | 変更前（動画リンク） | 変更後（動画リンク） |",
    "| --- | --- | --- | --- |",
    rows || "| — | — | — | — |",
    "",
    "## Test plan",
    "",
    "- [ ] 更新した食材の詳細モーダルで新しい YouTube 埋め込みが再生できる",
    "- [ ] 更新されなかった食材の既存 `youtubeId` が残っている",
    "",
  ].join("\n");
}

async function main() {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY が設定されていません。");
  }

  const foodsFile = findFoodsFile();
  if (!foodsFile) {
    throw new Error("data/foods.ts または src/data/foods.ts が見つかりません。");
  }

  const source = readFileSync(foodsFile, "utf8");
  const { array, foods } = parseFoods(source);
  const limit = parseLimit();
  const targetFoods = limit == null ? foods : foods.slice(0, limit);
  const publishedAfter = new Date(
    Date.now() - SEARCH_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();

  const replacements = [];
  const changes = [];
  let quotaExceeded = false;

  for (const [index, food] of targetFoods.entries()) {
    let foundVideo = null;

    try {
      foundVideo = await findLatestEmbeddableVideo(
        apiKey,
        buildSearchQuery(food),
        publishedAfter,
      );
    } catch (error) {
      if (isQuotaExceededError(error)) {
        quotaExceeded = true;
        console.warn(
          `YouTube API のクォータ超過のため検索を打ち切ります（${food.id} 以降は未処理）。`,
        );
        for (const remaining of targetFoods.slice(index)) {
          changes.push({
            id: remaining.id,
            name: remaining.name,
            previousYoutubeId: remaining.youtubeId ?? null,
            youtubeId: remaining.youtubeId ?? null,
            updated: false,
            reason: "skipped_quota_exceeded",
          });
        }
        break;
      }

      console.warn(
        `${food.id} の検索をスキップします: ${
          error instanceof Error ? error.message : error
        }`,
      );
      changes.push({
        id: food.id,
        name: food.name,
        previousYoutubeId: food.youtubeId ?? null,
        youtubeId: food.youtubeId ?? null,
        updated: false,
        reason: "skipped_error",
      });

      if (index < targetFoods.length - 1) {
        await delay(REQUEST_DELAY_MS);
      }
      continue;
    }

    const foundId = foundVideo?.id ?? null;

    if (!foundId || foundId === food.youtubeId) {
      changes.push({
        id: food.id,
        name: food.name,
        previousYoutubeId: food.youtubeId ?? null,
        youtubeId: food.youtubeId ?? null,
        updated: false,
        reason: foundId
          ? "already_latest"
          : "kept_existing_no_candidate",
      });
    } else {
      replacements.push({
        start: food.object.start,
        end: food.object.end,
        text: applyYoutubeId(food.object.text, foundId),
      });
      changes.push({
        id: food.id,
        name: food.name,
        previousYoutubeId: food.youtubeId ?? null,
        youtubeId: foundId,
        oldId: food.youtubeId ?? null,
        newId: foundId,
        oldTitle: food.youtubeId ?? null,
        newTitle: foundVideo.title || foundId,
        oldUrl: food.youtubeId ? youtubeWatchUrl(food.youtubeId) : null,
        newUrl: youtubeWatchUrl(foundId),
        updated: true,
        reason: "updated",
      });
    }

    if (index < targetFoods.length - 1) {
      await delay(REQUEST_DELAY_MS);
    }
  }

  const updatedChanges = changes.filter((change) => change.updated);
  const oldIds = updatedChanges
    .map((change) => change.oldId ?? change.previousYoutubeId)
    .filter(Boolean);

  if (oldIds.length > 0 && !quotaExceeded) {
    try {
      await delay(REQUEST_DELAY_MS);
      const oldTitles = await fetchVideoTitles(apiKey, oldIds);
      for (const change of updatedChanges) {
        const oldId = change.oldId ?? change.previousYoutubeId;
        if (!oldId) {
          continue;
        }
        change.oldTitle = oldTitles.get(oldId) ?? oldId;
        change.oldUrl = youtubeWatchUrl(oldId);
      }
    } catch (error) {
      if (isQuotaExceededError(error)) {
        quotaExceeded = true;
        console.warn(
          "変更前タイトル取得中にクォータ超過となったため、取得できない旧タイトルは動画IDで代替します。",
        );
      } else {
        console.warn(
          `変更前タイトルの取得をスキップします: ${
            error instanceof Error ? error.message : error
          }`,
        );
      }
      for (const change of updatedChanges) {
        const oldId = change.oldId ?? change.previousYoutubeId;
        if (oldId && (!change.oldTitle || change.oldTitle === oldId)) {
          change.oldTitle = oldId;
        }
      }
    }
  }

  const updatedCount = changes.filter((change) => change.updated).length;
  let nextSource = source;

  if (updatedCount > 0) {
    const inner = array.inner;
    const pieces = [];
    let cursor = 0;

    for (const replacement of replacements.sort((a, b) => a.start - b.start)) {
      pieces.push(inner.slice(cursor, replacement.start), replacement.text);
      cursor = replacement.end;
    }

    pieces.push(inner.slice(cursor));
    nextSource =
      source.slice(0, array.innerStart) +
      pieces.join("") +
      source.slice(array.innerEnd);
    writeFileSync(foodsFile, nextSource);
  }

  const relativeFoodsFile = path.relative(rootDir, foodsFile);
  const summary = {
    generatedAt: new Date().toISOString(),
    publishedAfter,
    foodsFile: relativeFoodsFile,
    limit,
    quotaExceeded,
    processedCount: targetFoods.length,
    updatedCount,
    unchangedCount: changes.length - updatedCount,
    changes,
  };
  summary.prBody = buildPrBody(summary);

  writeFileSync(
    path.join(rootDir, SUMMARY_FILE_NAME),
    `${JSON.stringify(summary, null, 2)}\n`,
  );

  const messages = [];
  if (updatedCount > 0) {
    messages.push(`${relativeFoodsFile} を ${updatedCount} 件更新しました。`);
  } else {
    messages.push("更新対象の youtubeId はありませんでした。");
  }
  if (quotaExceeded) {
    messages.push("YouTube API クォータ超過のため、一部の検索は未実施です。");
  }
  console.log(messages.join(" "));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
