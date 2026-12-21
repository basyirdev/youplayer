// Subtitle -> WebVTT. Murni.

/** SRT (atau VTT) -> teks VTT. Koma milidetik jadi titik; nomor urut dibiarkan (cue identifier sah di VTT). */
export function toVtt(text: string): string {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (t.startsWith('WEBVTT')) return t + '\n';
  return 'WEBVTT\n\n' + t.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2') + '\n';
}
