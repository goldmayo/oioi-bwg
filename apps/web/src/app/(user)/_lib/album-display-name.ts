export function albumDisplayName(name: string) {
  return name
    .replace(/^(?:\d+(?:st|nd|rd|th) (?:Mini|Single) Album|Digital Single)\s*:?\s*/i, "")
    .replace(/^['"]|['"]$/g, "");
}
