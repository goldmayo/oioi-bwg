import type { WaveformData } from "@oioi-bwg/contracts/waveform";
import type { QueryClient } from "@tanstack/react-query";

import { songQueries } from "@/entities/song/api";
import { waveformQueries } from "@/entities/waveform";

/** 등록 전에 시작한 조회나 캐시를 근거로 등록 여부를 판단하지 않는다. */
export async function checkWaveformImport(
  client: QueryClient,
  accountId: string,
  songId: string,
  submitted: WaveformData,
) {
  const song = songQueries.adminInformation(songId);
  const waveform = waveformQueries.song(accountId, songId);
  await Promise.all([
    client.cancelQueries({ queryKey: song.queryKey, exact: true }),
    client.cancelQueries({ queryKey: waveform.queryKey, exact: true }),
  ]);
  const fresh = { staleTime: 0, retry: false, networkMode: "always" } as const;
  const [current, stored] = await Promise.all([
    client.fetchQuery({ ...song, ...fresh }),
    client.fetchQuery({ ...waveform, ...fresh }),
  ]);
  if (
    current.id !== songId ||
    current.youtubeId !== submitted.source.id ||
    (stored && stored.source.id !== submitted.source.id)
  )
    return "changed";
  if (!stored) return "missing";
  // 동일한 waveformDataSchema로 검증한 두 DTO의 메타데이터와 모든 표본을 비교한다.
  return JSON.stringify(stored) === JSON.stringify(submitted) ? "matches" : "differs";
}
