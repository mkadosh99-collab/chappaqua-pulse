import { ArrowRight, ExternalLink, Newspaper, TrainFront } from "lucide-react";
import { useCommunity, useTrains, type CommunitySource } from "@/hooks/use-community";

const timeZone = "America/New_York";
const mtaUrl = "https://www.mta.info/schedules/metro-north-railroad";

function formatDate(value: string | null, withTime = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Not yet available";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } as const : {}),
  }).format(new Date(value));
}

function formatTime(value: string) {
  if (!Number.isFinite(Date.parse(value))) return "Time unavailable";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function LoadingLines({ label }: { label: string }) {
  return <div role="status" className="space-y-4 py-5">
    <span className="sr-only">{label}</span>
    {[1, 2, 3].map((line) => <div key={line} className="motion-safe:animate-pulse space-y-2" aria-hidden="true">
      <div className="h-3 w-4/5 rounded bg-muted" />
      <div className="h-2 w-2/5 rounded bg-muted" />
    </div>)}
  </div>;
}

function RetryNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div role="status" className="rounded-lg border border-secondary/25 bg-secondary/5 p-4 text-sm">
    <p>{message}</p>
    <button type="button" onClick={onRetry} className="community-link mt-2 font-medium underline">Try again</button>
  </div>;
}

function SourceStatus({ source }: { source: CommunitySource }) {
  return <li className="border-t border-border py-3 first:border-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <a className="community-link inline-flex items-center gap-1.5 font-medium" href={source.url} target="_blank" rel="noopener noreferrer">
        {source.name}<ExternalLink className="h-3 w-3" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
      </a>
      <span className={source.status === "unavailable" ? "text-foreground" : "text-muted-foreground"}>
        {source.status === "unavailable" ? "Source unavailable" : `${source.count} items cached`}
      </span>
    </div>
    {source.message && <p className="mt-1 text-muted-foreground">{source.message}</p>}
    <p className="mt-1 text-muted-foreground">Last successful update: {formatDate(source.lastSuccess, true)}</p>
    {source.lastAttempt && <p className="text-muted-foreground">Last checked: {formatDate(source.lastAttempt, true)}</p>}
  </li>;
}

export function CommunityUpdates() {
  const community = useCommunity();
  const trains = useTrains();
  const now = Date.now();
  const sources = community.data?.sources ?? [];
  const hasTrains = (trains.data?.departures ?? []).some(trip => Date.parse(trip.departsAt) > now);

  return <section id="community-updates" className="scroll-mt-28 border-t border-border py-10 md:py-14 mt-10" aria-labelledby="community-heading">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="font-utility text-[10px] uppercase tracking-[.17em] text-secondary">The local briefing</p>
        <h2 id="community-heading" className="mt-2 font-editorial text-3xl md:text-4xl font-bold">Community updates</h2>
      </div>
      <p className="max-w-md text-xs leading-relaxed text-muted-foreground">A few headlines, your next train, and links to the source.</p>
    </div>

    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.25fr_1fr]">
      <div className="community-panel p-5 md:p-7">
        <div className="mb-5 flex items-center gap-2 text-secondary"><Newspaper className="h-4 w-4" aria-hidden="true" /><span className="text-[10px] uppercase tracking-[.14em]">Around Chappaqua</span></div>
        {community.isLoading && <LoadingLines label="Checking the latest community headlines" />}
        {community.isError && community.data && <p className="mb-5 text-sm">Showing previously saved updates.</p>}
        {(["town", "local"] as const).map((section) => {
          const news = (community.data?.news ?? []).filter((item) => item.section === section).slice(0, 4);
          const failedSources = sources.filter((source) => source.kind === section && source.status === "unavailable");
          return <section key={section} className="mb-6 last:mb-0" aria-labelledby={`${section}-news-heading`}>
            <h3 id={`${section}-news-heading`} className="font-editorial text-2xl font-semibold">{section === "town" ? "Town News" : "Local News"}</h3>
            {section === "town" && <a href="https://www.mynewcastleny.gov/CivicAlerts.aspx?AID=16" target="_blank" rel="noopener noreferrer" className="community-link mt-2 inline-flex text-xs underline">Read or subscribe to the Town &amp; Events newsletters</a>}
            {news.length > 0 && <ul className="mt-2 divide-y divide-border">
              {news.map((item) => {
                const source = sources.find((entry) => entry.id === item.sourceId);
                return <li key={item.id} className="py-3">
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="community-link group flex items-start justify-between gap-3 text-sm font-medium leading-relaxed">
                    <span>{item.title}<span className="sr-only"> (opens in a new tab)</span></span><ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />
                  </a>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {source?.name ?? "Original source"}{item.publishedAt ? ` · ${formatDate(item.publishedAt)}` : " · Publication date not provided"}
                    {source?.status === "unavailable" ? " · Cached headline" : ""}
                  </p>
                </li>;
              })}
            </ul>}
            {!community.isLoading && news.length === 0 && <a className="community-link mt-3 inline-flex items-center gap-2 text-sm underline" href={section === "town" ? "https://www.mynewcastleny.gov/CivicAlerts.aspx" : "https://www.theinsidepress.com/category/happenings/"} target="_blank" rel="noopener noreferrer">{section === "town" ? "Read Town news and announcements" : "Read Inside Press happenings"}<ExternalLink className="h-3 w-3" aria-hidden="true" /></a>}
            {news.length > 0 && failedSources.map((source) => <div key={source.id} className="mt-3 rounded-lg bg-muted/60 p-3 text-xs leading-relaxed">
              <p>Showing saved headlines from {source.name}.</p>
              <p className="mt-1 text-muted-foreground">Last successful update: {formatDate(source.lastSuccess, true)}</p>
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="community-link mt-2 inline-flex items-center gap-1.5 font-medium">Visit {source.name}<ExternalLink className="h-3 w-3" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
            </div>)}
          </section>;
        })}
        <div className="mt-5 border-t border-border pt-4 text-sm">
          <h3 className="font-medium">Community event sources</h3>
          <p className="mt-2"><a className="community-link underline" href="https://rotaryofchappaqua.com/events" target="_blank" rel="noopener noreferrer">Rotary Club of Chappaqua events</a> · <a className="community-link underline" href="mailto:rotaryofchappaqua@gmail.com">Email Rotary</a></p>
          <p className="mt-2"><a className="community-link underline" href="https://chappaquapac.org/upcoming-events/" target="_blank" rel="noopener noreferrer">ChappPac upcoming events</a></p>
        </div>
        <p className="mt-5 border-t border-border pt-4 text-[11px] leading-relaxed text-muted-foreground">Refresh schedule: {community.data?.schedule ?? "Monday and Thursday at 7:00 a.m. America/New_York"}. Headlines link to the original publishers.</p>
        {sources.length > 0 && <details className="mt-4 text-xs leading-relaxed">
          <summary className="cursor-pointer font-medium community-link">Sources &amp; last successful updates</summary>
          <p className="mt-3 text-muted-foreground">Saved results may remain available when a source cannot be reached. All update times use America/New_York.</p>
          <ul className="mt-2">{sources.map((source) => <SourceStatus key={source.id} source={source} />)}</ul>
        </details>}
      </div>

      {!hasTrains && !trains.isLoading ? <div className="self-start p-5">
        <a href={mtaUrl} target="_blank" rel="noopener noreferrer" className="community-link inline-flex items-center gap-2 text-sm underline">Chappaqua trains: official Metro-North schedule<ExternalLink className="h-4 w-4" aria-hidden="true" /></a>
      </div> : <section className="community-panel self-start overflow-hidden" aria-labelledby="trains-heading">
        <div className="border-b border-border bg-secondary/5 p-5 md:px-7">
          <div className="mb-3 flex items-center gap-2 text-secondary"><TrainFront className="h-4 w-4" aria-hidden="true" /><span className="text-[10px] uppercase tracking-[.14em]">Metro-North · Harlem Line</span></div>
          <h3 id="trains-heading" className="font-editorial text-2xl font-semibold">Next trains</h3>
          <p className="mt-2 inline-block rounded-full border border-secondary/30 px-2.5 py-1 text-[10px] font-medium">Scheduled · not real-time</p>
          <p className="mt-2 text-[11px] text-muted-foreground">All times America/New_York (Eastern Time).</p>
        </div>
        <div className="p-5 md:p-7">
          {trains.isLoading && <LoadingLines label="Looking up scheduled Metro-North departures" />}
          {trains.isError && <div className="mb-5"><RetryNotice message={trains.data ? "The schedule couldn't be refreshed. Cached scheduled times are shown below." : "The train schedule couldn't be loaded. Check Metro-North before travelling."} onRetry={() => { void trains.refetch(); }} /></div>}
          {trains.data?.status === "ok" && <p className="mb-4 text-xs leading-relaxed text-muted-foreground">{trains.data.message}</p>}
          {trains.data?.status === "unavailable" && <p role="status" className="mb-5 rounded-lg bg-muted p-3 text-xs leading-relaxed">{trains.data.message || "The schedule source is temporarily unavailable."} {trains.data.departures.length > 0 ? "Cached scheduled times are shown below." : "Use the official schedule below."}</p>}
          {(["to-gct", "from-gct"] as const).map((direction) => {
            const departures = (trains.data?.departures ?? [])
              .filter((trip) => trip.direction === direction && Date.parse(trip.departsAt) > now)
              .sort((a, b) => Date.parse(a.departsAt) - Date.parse(b.departsAt))
              .slice(0, 3);
            return <div key={direction} className="mb-6 last:mb-0">
              <h4 className="text-sm font-medium">{direction === "to-gct" ? "Chappaqua to Grand Central" : "Grand Central to Chappaqua"}</h4>
              {departures.length > 0 && <ul className="mt-2 divide-y divide-border">
                {departures.map((trip) => <li key={`${trip.tripId}-${trip.departsAt}`} className="py-3">
                  <p className="mb-1 text-[10px] text-muted-foreground">{formatDate(trip.departsAt)} · Scheduled</p>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    <div><time dateTime={trip.departsAt} className="font-editorial text-xl font-semibold tabular-nums">{formatTime(trip.departsAt)}</time><p className="mt-0.5 text-[10px] text-muted-foreground">Departs {trip.origin}</p></div>
                    <ArrowRight className="h-4 w-4 text-secondary" aria-hidden="true" />
                    <div className="text-right"><time dateTime={trip.arrivesAt} className="font-editorial text-xl font-semibold tabular-nums">{formatTime(trip.arrivesAt)}</time><p className="mt-0.5 text-[10px] text-muted-foreground">Arrives {trip.destination}</p><p className="text-[10px] text-muted-foreground">{formatDate(trip.arrivesAt)}</p></div>
                  </div>
                </li>)}
              </ul>}
              {!trains.isLoading && departures.length === 0 && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">No upcoming departures are available in the saved schedule for this direction. Check Metro-North for your journey.</p>}
            </div>;
          })}
          <div className="mt-5 border-t border-border pt-4">
            <a href={trains.data?.sourceUrl || mtaUrl} target="_blank" rel="noopener noreferrer" className="community-link inline-flex items-center gap-2 text-xs font-medium">Official Metro-North schedule<ExternalLink className="h-3 w-3" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">Schedule last updated: {formatDate(trains.data?.updatedAt ?? null, true)}. This page checks saved schedules every minute; delays, cancellations and track changes are not shown.</p>
          </div>
        </div>
      </section>}
    </div>
  </section>;
}
