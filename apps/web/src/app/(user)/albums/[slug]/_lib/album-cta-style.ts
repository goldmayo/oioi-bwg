export function albumCtaStyle(color: string) {
  const hex = color.replace(/^#/, "");
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return {};
  const full = hex.length === 3 ? [...hex].map((part) => part + part).join("") : hex;
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(full.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return { backgroundColor: color, color: luminance > 0.179 ? "#000000" : "#ffffff" };
}
