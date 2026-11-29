export type MediaKind = "video" | "podcast";

export type Person = {
  id: string;
  name: string;
  show: string;
  color: string;
  home?: string | null;
  note: string;
};

export type FeedReport = {
  id: string;
  personId: string;
  personName: string;
  source: string;
  kind: MediaKind;
  url: string;
  parser: string;
  ok: boolean;
  stale: boolean;
  itemCount: number;
  error: string | null;
};

export type FeedItem = {
  id: string;
  feedId: string;
  personId: string;
  personName: string;
  showName: string;
  color: string;
  kind: MediaKind;
  source: string;
  title: string;
  url: string;
  audioUrl?: string | null;
  videoFile?: string | null;
  embedUrl?: string | null;
  thumbnail?: string | null;
  publishedAt: string;
  durationSeconds?: number | null;
  summary?: string | null;
  stale?: boolean;
};

export type FeedFile = {
  generatedAt: string;
  people: Person[];
  feeds: FeedReport[];
  errors: {
    feedId: string;
    personName: string;
    source: string;
    message: string;
    keptPrevious: boolean;
  }[];
  items: FeedItem[];
};
