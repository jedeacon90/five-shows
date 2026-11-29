"use client";

import { ArrowLeft, ExternalLink, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { externalLabel, formatClock, formatDuration, formatUpdated, formatWhen } from "@/lib/format";
import type { FeedFile, FeedItem, MediaKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
type KindFilter = "all" | MediaKind;
type Hint = "unknown" | "show" | "hide";

function subscribeHint(onChange: () => void) {
  window.addEventListener("five-shows-hint", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("five-shows-hint", onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readHint(): Hint {
  return window.localStorage.getItem("five-shows-install-hint") === "hide" ? "hide" : "show";
}

export function FeedApp() {
  const [feed, setFeed] = useState<FeedFile | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [personId, setPersonId] = useState("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [active, setActive] = useState<FeedItem | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const hint = useSyncExternalStore(subscribeHint, readHint, () => "unknown" as const);
  const [audioItem, setAudioItem] = useState<FeedItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioError, setAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioId = useRef<string | null>(null);

  useEffect(() => {
    let cancel = false;
    fetch(`${basePath}/feed.json`, { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<FeedFile>;
      })
      .then((data) => {
        if (!cancel) {
          setFeed(data);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (!cancel) setStatus("error");
      });
    return () => {
      cancel = true;
    };
  }, [attempt]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register(`${basePath}/sw.js`).catch(() => undefined);
    }
    const onPop = () => {
      setActive(null);
      setSourcesOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const visible = useMemo(() => {
    const items = feed?.items ?? [];
    return items.filter((item) => {
      if (personId !== "all" && item.personId !== personId) return false;
      if (kind !== "all" && item.kind !== kind) return false;
      return true;
    });
  }, [feed, personId, kind]);

  function openPanel() {
    window.history.pushState({ panel: true }, "");
  }

  function closePanel() {
    if (window.history.state?.panel) window.history.back();
    else {
      setActive(null);
      setSourcesOpen(false);
    }
  }

  function startAudio(item: FeedItem) {
    const element = audioRef.current;
    setAudioItem(item);
    if (!element || !item.audioUrl) {
      setAudioError(true);
      return;
    }
    setAudioError(false);
    if (audioId.current !== item.id) {
      audioId.current = item.id;
      element.src = item.audioUrl;
      setProgress(0);
      setDuration(item.durationSeconds || 0);
    }
    void element.play().catch(() => setAudioError(true));
  }

  function openItem(item: FeedItem) {
    openPanel();
    setSourcesOpen(false);
    setActive(item);
    if (item.kind === "podcast") startAudio(item);
    else audioRef.current?.pause();
  }

  function openSources() {
    openPanel();
    setActive(null);
    setSourcesOpen(true);
  }

  function toggleAudio() {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => setAudioError(true));
    else element.pause();
  }

  const people = feed?.people ?? [];
  const staleFeeds = (feed?.feeds ?? []).filter((entry) => entry.stale);

  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg overflow-x-hidden bg-background text-foreground">
      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={() => setProgress(audioRef.current?.currentTime || 0)}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => setAudioError(true)}
      />

      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0c0d11]/95 backdrop-blur-md">
        <div className="flex items-end justify-between gap-3 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] text-[#e2b15a]">FIVE SHOWS</p>
            <h1 className="text-[1.65rem] font-semibold leading-tight tracking-tight">
              Latest videos and episodes
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {feed ? `Updated ${formatUpdated(feed.generatedAt)}` : "Loading the latest shows"}
            </p>
          </div>
          <Button variant="outline" className="h-11 shrink-0 px-4 text-base" onClick={openSources}>
            Sources
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 px-4 pb-3">
          <Chip selected={personId === "all"} color="#e2b15a" onClick={() => setPersonId("all")}>
            Everyone
          </Chip>
          {people.map((person) => (
            <Chip
              key={person.id}
              selected={personId === person.id}
              color={person.color}
              onClick={() => setPersonId(person.id)}
            >
              {person.name.split(" ")[0]}
            </Chip>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1 px-4 pb-3" role="group" aria-label="Video or podcast">
          {(
            [
              ["all", "All"],
              ["video", "Video"],
              ["podcast", "Podcast"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
              className={cn(
                "h-12 rounded-xl text-base font-semibold",
                kind === value ? "bg-[#e2b15a] text-[#1a1408]" : "bg-secondary text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className={cn("px-4 py-4", audioItem ? "pb-28" : "pb-8")}>
        {hint === "show" && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-[#e2b15a]/30 bg-[#e2b15a]/10 px-4 py-3">
            <p className="min-w-0 flex-1 text-sm leading-snug">
              Add this to your home screen and it opens like an app.
            </p>
            <Button className="h-11 shrink-0 px-4 text-base" onClick={openSources}>
              How
            </Button>
            <Button
              variant="ghost"
              className="h-11 px-3 text-base"
              onClick={() => {
                window.localStorage.setItem("five-shows-install-hint", "hide");
                window.dispatchEvent(new Event("five-shows-hint"));
              }}
            >
              Hide
            </Button>
          </div>
        )}

        {staleFeeds.length > 0 && (
          <p className="mb-4 rounded-2xl bg-secondary px-4 py-3 text-sm leading-relaxed text-muted-foreground">
            Showing a saved copy for {staleFeeds.map((entry) => entry.source).join(", ")}. The live
            download did not answer.
          </p>
        )}

        {status === "loading" && (
          <div className="space-y-4" aria-busy="true" aria-live="polite">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="overflow-hidden rounded-2xl border border-white/10 bg-card">
                <div className="aspect-video animate-pulse bg-secondary" />
                <div className="space-y-3 px-4 py-4">
                  <div className="h-5 w-4/5 animate-pulse rounded bg-secondary" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-secondary" />
                </div>
              </div>
            ))}
          </div>
        )}

        {status === "error" && (
          <div className="rounded-2xl border border-white/10 bg-card px-5 py-8 text-center">
            <h2 className="text-xl font-semibold">The show list did not load</h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              Check your connection, then try again. The list is saved on the phone after the first
              successful open.
            </p>
            <Button className="mt-5 h-12 px-6 text-base" onClick={() => {
              setStatus("loading");
              setAttempt((value) => value + 1);
            }}>
              Try again
            </Button>
          </div>
        )}

        {status === "ready" && visible.length === 0 && (
          <div className="rounded-2xl border border-white/10 bg-card px-5 py-8 text-center">
            <h2 className="text-xl font-semibold">Nothing in this view</h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              Try Everyone, or switch between Video and Podcast.
            </p>
          </div>
        )}

        {status === "ready" && visible.length > 0 && (
          <ul className="space-y-4">
            {visible.map((item) => (
              <li key={item.id}>
                <ShowCard item={item} onOpen={() => openItem(item)} />
              </li>
            ))}
          </ul>
        )}
      </main>

      {audioItem && !active && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex w-full max-w-lg items-center gap-3 border-t border-white/10 bg-[#14151b] px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openItem(audioItem)}>
            <p className="truncate text-base font-semibold">{audioItem.title}</p>
            <p className="truncate text-sm text-muted-foreground">
              {audioError ? "Could not play here" : audioItem.personName}
            </p>
          </button>
          <Button
            className="size-14 rounded-full"
            aria-label={playing ? "Pause" : "Play"}
            onClick={toggleAudio}
          >
            {playing ? <Pause className="size-6" /> : <Play className="size-6" />}
          </Button>
        </div>
      )}

      {active && (
        <Player
          item={active}
          playing={playing && audioItem?.id === active.id}
          progress={audioItem?.id === active.id ? progress : 0}
          duration={audioItem?.id === active.id ? duration : active.durationSeconds || 0}
          audioError={audioItem?.id === active.id && audioError}
          onClose={closePanel}
          onToggle={() => (audioItem?.id === active.id && playing ? toggleAudio() : startAudio(active))}
          onSeek={(value) => {
            const element = audioRef.current;
            if (!element) return;
            element.currentTime = value;
            setProgress(value);
          }}
        />
      )}

      {sourcesOpen && feed && <Sources feed={feed} onClose={closePanel} />}
    </div>
  );
}

function Chip({
  selected,
  color,
  onClick,
  children,
}: {
  selected: boolean;
  color: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="h-11 shrink-0 rounded-full border px-4 text-base font-semibold"
      style={
        selected
          ? { background: color, borderColor: color, color: "#1a1408" }
          : { borderColor: "rgba(255,255,255,0.16)", color: "#f6f3ec" }
      }
    >
      {children}
    </button>
  );
}

function ShowCard({ item, onOpen }: { item: FeedItem; onOpen: () => void }) {
  const length = formatDuration(item.durationSeconds);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full overflow-hidden rounded-2xl border border-white/10 bg-card text-left shadow-[0_10px_30px_rgba(0,0,0,0.25)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e2b15a]"
    >
      <div className="relative aspect-video bg-black">
        <Artwork item={item} />
        <span
          className="absolute left-3 top-3 rounded-full px-3 py-1 text-sm font-semibold"
          style={{ background: item.color, color: "#1a1408" }}
        >
          {item.kind === "video" ? "Video" : "Podcast"}
        </span>
        {length && (
          <span className="absolute bottom-3 right-3 rounded-md bg-black/75 px-2 py-1 text-sm font-medium text-white">
            {length}
          </span>
        )}
      </div>
      <div className="space-y-2 px-4 py-4">
        <h2 className="text-[1.15rem] font-semibold leading-snug tracking-tight">{item.title}</h2>
        <p className="text-base text-muted-foreground">
          <span style={{ color: item.color }}>{item.personName}</span>
          {" · "}
          {item.source}
          {" · "}
          {formatWhen(item.publishedAt)}
        </p>
      </div>
    </button>
  );
}

function Artwork({ item }: { item: FeedItem }) {
  const [failed, setFailed] = useState(false);
  if (!item.thumbnail || failed) {
    return (
      <div
        className="flex h-full w-full items-center justify-center text-3xl font-semibold text-[#1a1408]"
        style={{ background: item.color }}
      >
        {item.personName
          .split(" ")
          .map((part) => part[0])
          .join("")
          .slice(0, 2)}
      </div>
    );
  }
  return (
    // Episode art comes from many hosts. A plain image avoids the image optimizer, which a static site cannot run.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.thumbnail}
      alt=""
      className="h-full w-full object-cover"
      onError={() => setFailed(true)}
    />
  );
}

function Player({
  item,
  playing,
  progress,
  duration,
  audioError,
  onClose,
  onToggle,
  onSeek,
}: {
  item: FeedItem;
  playing: boolean;
  progress: number;
  duration: number;
  audioError: boolean;
  onClose: () => void;
  onToggle: () => void;
  onSeek: (value: number) => void;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : item.durationSeconds || 0;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#0c0d11]">
      <div className="mx-auto min-h-dvh w-full max-w-lg px-4 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Button variant="ghost" className="h-12 px-2 text-base" onClick={onClose}>
          <ArrowLeft className="size-5" />
          Back to the list
        </Button>

        <p className="mt-3 text-sm font-semibold tracking-wide" style={{ color: item.color }}>
          {item.personName} · {item.source}
        </p>
        <h2 className="mt-1 text-2xl font-semibold leading-tight tracking-tight">{item.title}</h2>
        <p className="mt-2 text-base text-muted-foreground">
          {formatWhen(item.publishedAt)}
          {formatDuration(item.durationSeconds) ? ` · ${formatDuration(item.durationSeconds)}` : ""}
        </p>

        {item.kind === "video" && item.source !== "YouTube" && (
          <div className="mt-5 overflow-hidden rounded-2xl">
            <div className="aspect-video">
              <Artwork item={item} />
            </div>
          </div>
        )}

        {item.kind === "video" && item.source === "YouTube" && item.embedUrl && (
          <div className="mt-5 aspect-video overflow-hidden rounded-2xl bg-black">
            <iframe
              src={item.embedUrl}
              title={item.title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )}

        {item.kind === "podcast" && (
          <div className="mt-5">
            <div className="overflow-hidden rounded-2xl">
              <div className="aspect-square max-h-80">
                <Artwork item={item} />
              </div>
            </div>
            <div className="mt-5 flex items-center gap-4">
              <Button
                className="size-16 rounded-full"
                aria-label={playing ? "Pause" : "Play"}
                onClick={onToggle}
              >
                {playing ? <Pause className="size-7" /> : <Play className="size-7" />}
              </Button>
              <div className="min-w-0 flex-1">
                <input
                  className="seek"
                  type="range"
                  min={0}
                  max={safeDuration || 0}
                  step={1}
                  value={Math.min(progress, safeDuration || 0)}
                  aria-label="Playback position"
                  disabled={!safeDuration}
                  onChange={(event) => onSeek(Number(event.target.value))}
                />
                <div className="flex justify-between text-sm text-muted-foreground">
                  <span>{formatClock(progress)}</span>
                  <span>{formatClock(safeDuration)}</span>
                </div>
              </div>
            </div>
            {audioError && (
              <p className="mt-3 text-base leading-relaxed text-[#e7b3bc]">
                This episode would not play in the app. Use the button below to open it.
              </p>
            )}
            {!item.audioUrl && (
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                This feed did not include a playable audio file. Open the episode page instead.
              </p>
            )}
          </div>
        )}

        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            buttonVariants({ variant: item.kind === "video" ? "default" : "outline" }),
            "mt-5 h-14 w-full text-base",
          )}
        >
          <ExternalLink className="size-4" />
          {externalLabel(item)}
        </a>

        {item.summary && (
          <div className="mt-5">
            <p className={cn("text-base leading-relaxed text-muted-foreground", !notesOpen && "line-clamp-4")}>
              {item.summary}
            </p>
            <button
              type="button"
              className="mt-2 h-11 text-base font-semibold text-[#e2b15a]"
              onClick={() => setNotesOpen((open) => !open)}
            >
              {notesOpen ? "Hide notes" : "Show notes"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Sources({ feed, onClose }: { feed: FeedFile; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#0c0d11]">
      <div className="mx-auto min-h-dvh w-full max-w-lg px-4 pb-12 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Button variant="ghost" className="h-12 px-2 text-base" onClick={onClose}>
          <ArrowLeft className="size-5" />
          Back to the list
        </Button>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight">Add it to your home screen</h2>
        <ol className="mt-3 list-decimal space-y-3 pl-5 text-base leading-relaxed text-muted-foreground">
          <li>On iPhone, open this page in Safari. Tap the Share button, then Add to Home Screen.</li>
          <li>On Android, open this page in Chrome. Tap the menu, then Install app or Add to Home screen.</li>
        </ol>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          The list refreshes on its own a few times a day once the site is published. Updated{" "}
          {formatUpdated(feed.generatedAt)}.
        </p>

        <h2 className="mt-8 text-2xl font-semibold tracking-tight">Where each show comes from</h2>
        <div className="mt-4 space-y-4">
          {feed.people.map((person) => {
            const feeds = feed.feeds.filter((entry) => entry.personId === person.id);
            return (
              <section key={person.id} className="rounded-2xl border border-white/10 bg-card p-4">
                <h3 className="text-lg font-semibold" style={{ color: person.color }}>
                  {person.name}
                </h3>
                <p className="text-sm text-muted-foreground">{person.show}</p>
                <p className="mt-2 text-base leading-relaxed">{person.note}</p>
                <ul className="mt-3 space-y-2">
                  {feeds.map((entry) => (
                    <li key={entry.id} className="text-sm leading-relaxed text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {entry.source} · {entry.kind}
                        {entry.ok ? "" : " · not updated"}
                      </span>
                      <a className="mt-1 block break-all underline" href={entry.url}>
                        {entry.url}
                      </a>
                    </li>
                  ))}
                </ul>
                {person.home && (
                  <a className="mt-3 inline-flex h-11 items-center text-base font-semibold text-[#e2b15a]" href={person.home}>
                    Open their page
                  </a>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
