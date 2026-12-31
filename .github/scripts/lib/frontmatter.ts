export interface BlogFrontmatter {
  title: string;
  pubDatetime: string;
  draft?: boolean;
  tags?: string[];
  sns_shared?: boolean;
  description?: string;
}

export interface ParsedFrontmatter {
  frontmatter: BlogFrontmatter;
  body: string;
}

/**
 * Parse YAML frontmatter from markdown content
 */
export function parseFrontmatter(content: string): ParsedFrontmatter | null {
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return null;

  const [, frontmatterStr, body] = match;
  const frontmatter: Record<string, unknown> = {};

  let currentKey = "";
  let inArray = false;
  const arrayValues: string[] = [];

  for (const line of frontmatterStr.split("\n")) {
    if (inArray) {
      if (line.startsWith("  - ")) {
        arrayValues.push(line.slice(4).trim());
        continue;
      } else {
        frontmatter[currentKey] = arrayValues.slice();
        arrayValues.length = 0;
        inArray = false;
      }
    }

    const keyMatch = line.match(/^(\w+):\s*(.*)$/);
    if (keyMatch) {
      const [, key, value] = keyMatch;
      currentKey = key;

      if (value === "") {
        // Could be start of array
        inArray = true;
      } else if (value === "true") {
        frontmatter[key] = true;
      } else if (value === "false") {
        frontmatter[key] = false;
      } else if (value.startsWith('"') && value.endsWith('"')) {
        frontmatter[key] = value.slice(1, -1);
      } else if (value.startsWith("[") && value.endsWith("]")) {
        // Inline array
        frontmatter[key] = value
          .slice(1, -1)
          .split(",")
          .map(s => s.trim());
      } else {
        frontmatter[key] = value;
      }
    }
  }

  if (inArray) {
    frontmatter[currentKey] = arrayValues;
  }

  return { frontmatter: frontmatter as BlogFrontmatter, body };
}
