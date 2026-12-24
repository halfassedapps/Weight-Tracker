// Ported from V1's fetchBodyScans (index.html:717-735) — body-scan progress
// videos live as files in this repo's own `body-scans/` directory (relocated
// from V1's repo so V2 no longer depends on V1 existing at all), read
// anonymously via the public GitHub Contents API. Unrelated to the Gist.
import { useQuery } from '@tanstack/react-query';

const BODY_SCANS_RE = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})(?:_(.+))?\.mp4$/i;
const SCAN_IMAGE_RE = /^(\d{4}-\d{2}-\d{2})\.png$/i;

export interface BodyScanVideo {
  startDate: string;
  endDate: string;
  label?: string;
  url: string;
}

export interface BodyScanImage {
  date: string;
  url: string;
}

interface GithubContentFile {
  name: string;
  download_url: string;
}

async function fetchBodyScans(): Promise<BodyScanVideo[]> {
  const res = await fetch('https://api.github.com/repos/halfassedapps/Weight-Tracker/contents/body-scans?ref=main', {
    headers: { Accept: 'application/vnd.github.v3+json' },
  });
  if (!res.ok) return [];
  const files: GithubContentFile[] = await res.json();
  return files
    .filter((f) => BODY_SCANS_RE.test(f.name))
    .map((f) => {
      const match = f.name.match(BODY_SCANS_RE)!;
      const [, startDate, endDate, rawLabel] = match;
      const label = rawLabel ? rawLabel.replace(/[-_]/g, ' ') : undefined;
      return { startDate, endDate, label, url: f.download_url };
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function useBodyScans() {
  return useQuery({
    queryKey: ['body-scans'],
    queryFn: fetchBodyScans,
    staleTime: 5 * 60_000,
  });
}

// ZOZOFit 3D-scan measurement screenshots, one PNG per scan date — named
// `YYYY-MM-DD.png` (see body-scans/static-scans/) so they sort and parse the
// same way the morph videos' date-prefixed names do, without the "_to_"
// second date a single-point-in-time image doesn't have.
async function fetchBodyScanImages(): Promise<BodyScanImage[]> {
  const res = await fetch('https://api.github.com/repos/halfassedapps/Weight-Tracker/contents/body-scans/static-scans?ref=main', {
    headers: { Accept: 'application/vnd.github.v3+json' },
  });
  if (!res.ok) return [];
  const files: GithubContentFile[] = await res.json();
  return files
    .filter((f) => SCAN_IMAGE_RE.test(f.name))
    .map((f) => ({ date: f.name.match(SCAN_IMAGE_RE)![1], url: f.download_url }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function useBodyScanImages() {
  return useQuery({
    queryKey: ['body-scan-images'],
    queryFn: fetchBodyScanImages,
    staleTime: 5 * 60_000,
  });
}
