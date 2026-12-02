import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface PostsManifest {
  posts: unknown;
}

const STATUS_URL_PATTERN =
  /^https:\/\/(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/([0-9]{15,25})$/;
const POOL_FLOOR_POST_ID = 2127530658725556464n;

function resolvePaths(): { sourcePath: string; targetDir: string; targetPath: string } {
  const botDir = process.env.MAKEFUN_BOT_DIR ?? '/bot';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  return {
    sourcePath: join(botDir, 'POSTS.json'),
    targetDir: outputDir,
    targetPath: join(outputDir, 'POSTS.json'),
  };
}

function parseAndValidatePosts(rawBytes: Buffer): string[] {
  const parsed = JSON.parse(rawBytes.toString('utf8')) as Partial<PostsManifest>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.posts)) {
    throw new Error('POSTS.json must hold a top-level {"posts": [...]} array.');
  }
  if (parsed.posts.length < 1 || parsed.posts.length > 4) {
    throw new Error(`POSTS.json must list 1 to 4 URLs, received ${parsed.posts.length}.`);
  }

  let expectedHandle: string | null = null;
  const seenStatusIds = new Set<string>();
  const validatedUrls: string[] = [];

  for (const item of parsed.posts) {
    if (typeof item !== 'string') {
      throw new Error('Every item in POSTS.json must be a string URL.');
    }
    const match = STATUS_URL_PATTERN.exec(item.trim());
    if (!match) {
      throw new Error(`Invalid X status URL in POSTS.json: ${item}`);
    }
    const handle = match[1].toLowerCase();
    const statusId = match[2];
    if (handle === 'makefunai') {
      throw new Error('POSTS.json must list entrant posts, never @makefunai posts.');
    }
    if (BigInt(statusId) <= POOL_FLOOR_POST_ID) {
      throw new Error(`Status ID ${statusId} predates pool floor ${POOL_FLOOR_POST_ID.toString()}.`);
    }
    if (seenStatusIds.has(statusId)) {
      throw new Error(`Duplicate status ID in POSTS.json: ${statusId}`);
    }
    seenStatusIds.add(statusId);
    if (expectedHandle === null) {
      expectedHandle = handle;
    } else if (expectedHandle !== handle) {
      throw new Error(`All posts must come from one X handle (${expectedHandle} vs ${handle}).`);
    }
    validatedUrls.push(item.trim());
  }

  return validatedUrls;
}

function run(): void {
  const { sourcePath, targetDir, targetPath } = resolvePaths();
  const rawBytes = readFileSync(sourcePath);
  parseAndValidatePosts(rawBytes);
  mkdirSync(targetDir, { recursive: true });
  writeFileSync(targetPath, rawBytes);
}

try {
  run();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`boost-x manifest error: ${message}\n`);
  process.exit(1);
}
