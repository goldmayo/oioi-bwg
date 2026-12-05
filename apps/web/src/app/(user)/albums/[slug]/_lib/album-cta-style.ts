export function albumCtaStyle(color: string) {
  const hex = color.replace(/^#/, "");
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(hex)) return { color: "#ffffff" };
  const full = hex.length === 3 ? [...hex].map((part) => part + part).join("") : hex;
  let channels = [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16));
  const luminance = () => {
    const linear = channels.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  // 앨범색에 검정을 섞어 흰 본문 글씨의 최소 대비(4.5:1)를 확보한다.
  while (1.05 / (luminance() + 0.05) < 4.5) {
    channels = channels.map((channel) => Math.floor(channel * 0.98));
  }
  const backgroundColor = `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  return { backgroundColor, color: "#ffffff" };
}
