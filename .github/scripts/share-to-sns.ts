import {
  getChangedFiles,
  getPostsToShare,
  formatPostContent,
} from "./lib/posts.ts";
import { postToX } from "./lib/x.ts";
import { postToBluesky } from "./lib/bluesky.ts";

/**
 * Main function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const specificFile = args.find(arg => !arg.startsWith("--"));

  console.log("Starting SNS share process...");

  const changedFiles = getChangedFiles(specificFile);
  console.log(`Found ${changedFiles.length} changed file(s):`, changedFiles);

  const postsToShare = getPostsToShare(changedFiles, {
    isManual: Boolean(specificFile),
  });
  console.log(`Posts to share: ${postsToShare.length}`);

  // Wait for Cloudflare deployment to complete before sharing
  if (postsToShare.length > 0 && !dryRun) {
    console.log("Waiting 60 seconds for deployment to complete...");
    await new Promise(resolve => setTimeout(resolve, 60000));
    console.log(
      "Deployment should be complete, proceeding with SNS sharing..."
    );
  }

  for (const post of postsToShare) {
    const content = formatPostContent(post);
    console.log(`\n--- Posting ---`);
    console.log(content);
    console.log(`---------------\n`);

    if (dryRun) {
      console.log("[DRY RUN] Would post to X and Bluesky");
      continue;
    }

    // Post to both platforms in parallel
    const [xSuccess, blueskySuccess] = await Promise.all([
      postToX(content),
      postToBluesky(content),
    ]);

    console.log(`X: ${xSuccess ? "success" : "failed"}`);
    console.log(`Bluesky: ${blueskySuccess ? "success" : "failed"}`);

    if (!xSuccess || !blueskySuccess) {
      console.error(`Failed to post: ${post.frontmatter.title}`);
      if (!xSuccess) console.error("  - X posting failed");
      if (!blueskySuccess) console.error("  - Bluesky posting failed");
      process.exit(1);
    }
  }

  console.log("Done!");
}

main().catch(error => {
  console.error("Unhandled error:", error);
  process.exit(1);
});
