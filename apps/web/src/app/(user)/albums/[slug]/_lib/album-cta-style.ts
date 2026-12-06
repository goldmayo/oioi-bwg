export function albumCtaStyle(color: string) {
  const hex = color.replace(/^#/, "");
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return { color: "#ffffff" };
  const full = hex.length === 3 ? [...hex].map((part) => part + part).join("") : hex;
  return { backgroundColor: `#${full}`, color: "#ffffff" };
}
