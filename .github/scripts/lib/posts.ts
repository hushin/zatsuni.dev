import * as fs from "node:fs";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { parseFrontmatter, type BlogFrontmatter } from "./frontmatter.ts";

// Configuration
const SITE_URL = "https://zatsuni.dev";
const MAX_TAGS = 3;

export interface ParsedPost {
  filePath: string;
  frontmatter: BlogFrontmatter;
  slug: string;
}

export interface CommitRange {
  before: string;
  after: string;
}

export interface GetPostsOptions {
  isManual?: boolean;
  beforeRef?: string;
}

/**
 * Get slug from file path
 */
export function getSlugFromPath(filePath: string): string {
  // src/data/blog/2026/01/article-slug.md -> 2026/01/article-slug
  const relativePath = filePath
    .replace(/\\/g, "/")
    .replace(/^.*src\/data\/blog\//, "")
    .replace(/\.(md|mdx)$/, "");
  return relativePath;
}

/**
 * Generate post URL from slug
 */
export function generatePostUrl(slug: string): string {
  return `${SITE_URL}/posts/${slug}/`;
}

/**
 * Resolve commit range for push comparison
 */
export function getCommitRange(): CommitRange {
  const beforeSha = process.env.GITHUB_BEFORE_SHA;
  const afterSha = process.env.GITHUB_AFTER_SHA;

  if (beforeSha && afterSha && !beforeSha.startsWith("0000000")) {
    return { before: beforeSha, after: afterSha };
  }

  return { before: "HEAD~1", after: "HEAD" };
}

/**
 * Get changed files from git
 */
export function getChangedFiles(specificFile?: string): string[] {
  if (specificFile) {
    // Manual execution with specific file
    if (fs.existsSync(specificFile)) {
      return [specificFile];
    }
    console.error(`File not found: ${specificFile}`);
    return [];
  }

  // Get files changed in the push (may include multiple commits)
  const { before, after } = getCommitRange();

  try {
    console.log(
      `Comparing commits: ${before.slice(0, 7)}..${after.slice(0, 7)}`
    );

    const output = execFileSync(
      "git",
      [
        "diff",
        "--name-only",
        "--diff-filter=AM",
        before,
        after,
        "--",
        "src/data/blog/**/*.md",
        "src/data/blog/**/*.mdx",
      ],
      { encoding: "utf-8" }
    ).trim();

    if (!output) return [];
    return output.split("\n").filter(Boolean);
  } catch (error) {
    console.error("Failed to get git diff:", error);
    return [];
  }
}

/**
 * Convert a file path to a git repository-relative POSIX path
 */
function toGitRelativePath(filePath: string): string {
  const resolved = path.isAbsolute(filePath)
    ? path.relative(process.cwd(), filePath)
    : filePath;
  return resolved.replace(/\\/g, "/");
}

/**
 * Check whether a post was already published (existed and not draft) at the given git ref.
 * Throws if `ref` itself is not a valid commit.
 */
export function wasPublishedAtRef(filePath: string, ref: string): boolean {
  // Ensure the commit ref itself exists before checking the file
  execFileSync("git", ["rev-parse", "--verify", `${ref}^{commit}`], {
    stdio: ["ignore", "ignore", "pipe"],
  });

  const gitPath = toGitRelativePath(filePath);
  const spec = `${ref}:${gitPath}`;

  // Check if the file existed at ref
  try {
    execFileSync("git", ["cat-file", "-e", spec], {
      stdio: ["ignore", "ignore", "pipe"],
    });
  } catch {
    // File did not exist at ref -> newly added post
    return false;
  }

  const previousContent = execFileSync("git", ["show", spec], {
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = parseFrontmatter(previousContent);

  if (!parsed) {
    console.warn(
      `Failed to parse previous frontmatter at ${ref} for ${filePath}; skipping to avoid duplicate share`
    );
    return true;
  }

  // If draft was true previously, it was not published yet
  return !parsed.frontmatter.draft;
}

/**
 * Get posts to share from changed files
 */
export function getPostsToShare(
  changedFiles: string[],
  options: GetPostsOptions = {}
): ParsedPost[] {
  const postsToShare: ParsedPost[] = [];
  const beforeRef = options.beforeRef ?? getCommitRange().before;

  for (const filePath of changedFiles) {
    const absolutePath = path.resolve(filePath);
    if (!fs.existsSync(absolutePath)) {
      console.log(`File not found: ${absolutePath}`);
      continue;
    }

    const content = fs.readFileSync(absolutePath, "utf-8");
    const parsed = parseFrontmatter(content);

    if (!parsed) {
      console.log(`Failed to parse frontmatter: ${filePath}`);
      continue;
    }

    const { frontmatter } = parsed;

    // Skip if draft
    if (frontmatter.draft) {
      console.log(`Skipping draft: ${filePath}`);
      continue;
    }

    // Skip if explicitly marked as already shared (legacy / opt-out)
    if (frontmatter.sns_shared) {
      console.log(`Already shared (sns_shared: true): ${filePath}`);
      continue;
    }

    // On push events, only share posts transitioning from unpublished -> published
    if (!options.isManual) {
      try {
        if (wasPublishedAtRef(filePath, beforeRef)) {
          console.log(
            `Already published before ${beforeRef.slice(0, 7)}: ${filePath}`
          );
          continue;
        }
      } catch (error) {
        console.error(
          `Failed to check previous publish state for ${filePath} at ${beforeRef}; skipping to avoid duplicate share:`,
          error
        );
        continue;
      }
    }

    const slug = getSlugFromPath(filePath);
    postsToShare.push({
      filePath: absolutePath,
      frontmatter,
      slug,
    });
  }

  return postsToShare;
}

/**
 * Format post content for SNS
 */
export function formatPostContent(post: ParsedPost): string {
  const url = generatePostUrl(post.slug);
  const tags = (post.frontmatter.tags || [])
    .slice(0, MAX_TAGS)
    .map(tag => {
      // Replace hyphens with underscores for hashtag compatibility
      const normalizedTag = tag.replace(/-/g, "_");
      return `#${normalizedTag}`;
    })
    .join(" ");

  const parts = [`ブログ書いた / ${post.frontmatter.title}`, url];

  if (tags) {
    parts.push(tags);
  }

  return parts.join("\n");
}
