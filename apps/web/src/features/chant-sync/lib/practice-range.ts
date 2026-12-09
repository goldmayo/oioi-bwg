export function parsePracticeTime(value: string): number | null {
  const input = value.trim();
  if (/^\d+$/.test(input)) return Number(input);
  if (!/^\d+:[0-5]\d$/.test(input)) return null;
  const [minutes, seconds] = input.split(":").map(Number);
  return minutes * 60 + seconds;
}
export function practiceTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
