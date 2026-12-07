import { Menu, Search, X } from "lucide-react";
import { useState } from "react";
import { ThemeToggle } from "./theme-toggle";
import heroImage from "@assets/chappaqua_station_hero.jpg";

type TabKey = "events" | "specials" | "retailers" | "chamber";

const SECTION_TABS: { key: TabKey; label: string }[] = [
  { key: "events", label: "Events" },
  { key: "specials", label: "Dining & Specials" },
  { key: "retailers", label: "Retailers" },
  { key: "chamber", label: "Chamber" },
];

interface HeaderProps {
  activeTab?: TabKey;
  onTabChange?: (tab: TabKey) => void;
  onToday?: () => void;
  onSearch?: (query: string) => void;
}

export function Header({ activeTab = "events", onTabChange, onToday, onSearch }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const selectTab = (tab: TabKey) => {
    onTabChange?.(tab);
    setMenuOpen(false);
  };
  const openCommunity = () => {
    selectTab("events");
    window.setTimeout(() => {
      document.getElementById("community-updates")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  };

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-black/10 bg-white/95 text-black backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-5 md:px-10">
          <div className="flex min-h-[78px] items-center justify-between gap-5">
            <a href="/" className="font-editorial text-[19px] font-medium tracking-[-.055em] text-[#ed7e32]" data-testid="text-app-title">Chappaqua Pulse</a>
            <nav className="hidden items-center gap-4 xl:flex" aria-label="Primary navigation">
              <a href="#get-involved" className="pulse-nav-link" data-testid="link-nav-get-involved">Get involved</a>
              <a href="#community-updates" onClick={openCommunity} className="pulse-nav-link" data-testid="link-nav-community">Community updates</a>
              <a href="mailto:hello@chappaquadaily.com?subject=Submit%20an%20Event" className="pulse-nav-link">Submit event</a>
            </nav>
            <div className="flex items-center gap-2">
              <form
                role="search"
                className="hidden sm:block relative"
                onSubmit={(event) => {
                  event.preventDefault();
                  const q = searchText.trim();
                  if (!q) return;
                  onSearch?.(q);
                  setMenuOpen(false);
                }}
              >
                <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/55" />
                <input type="search" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search businesses" aria-label="Search businesses" className="h-10 w-[170px] rounded-full border border-[#ed7e32]/40 bg-transparent pl-9 pr-3 text-[12px] outline-none transition focus:w-[210px] focus:border-[#ed7e32]" data-testid="input-global-search" />
              </form>
              <ThemeToggle />
              <button type="button" onClick={() => setMenuOpen(!menuOpen)} className="grid h-9 w-9 place-items-center xl:hidden" aria-expanded={menuOpen} aria-label="Toggle navigation">{menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
            </div>
          </div>
          <nav className="grid grid-cols-2 gap-2 pb-3 sm:flex sm:flex-wrap" aria-label="Sections" data-testid="nav-section-tabs">
            {SECTION_TABS.map(({ key, label }) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectTab(key)}
                  aria-current={isActive ? "page" : undefined}
                  className={`rounded-full border px-4 py-2 text-[14px] font-semibold transition-colors md:px-5 md:text-[15px] ${
                    isActive
                      ? "border-black bg-black text-white"
                      : "border-[#ed7e32]/50 bg-white text-[#ed7e32] hover:border-[#ed7e32] hover:bg-[#ed7e32]/10"
                  }`}
                  data-testid={`tab-section-${key}`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
          {menuOpen && <nav className="grid border-t border-black/10 py-3 xl:hidden" aria-label="Mobile navigation">
            <a href="#get-involved" onClick={() => setMenuOpen(false)} className="pulse-mobile-link">Get involved</a>
            <a href="#community-updates" onClick={openCommunity} className="pulse-mobile-link">Community updates</a>
            <button onClick={() => selectTab("events")} className="pulse-mobile-link">Events</button><button onClick={() => selectTab("specials")} className="pulse-mobile-link">Dining &amp; Specials</button><button onClick={() => selectTab("retailers")} className="pulse-mobile-link">Retailers</button><button onClick={() => selectTab("chamber")} className="pulse-mobile-link" data-testid="link-mobile-chamber">Chamber</button><a href="mailto:hello@chappaquadaily.com?subject=Submit%20an%20Event" className="pulse-mobile-link">Submit event</a>
          </nav>}
        </div>
      </header>

      {activeTab === "events" && (
       <section className="relative w-full min-h-[510px] overflow-hidden md:min-h-[590px]" data-testid="hero-banner">
        <img
          src={heroImage}
           alt="Chappaqua train station in autumn"
           className="absolute inset-0 w-full h-full object-cover"
        />
          <div className="absolute inset-0 bg-black/55" />
          <div className="relative mx-auto flex min-h-[510px] max-w-4xl flex-col items-center justify-center px-5 pb-4 text-center text-white md:min-h-[590px]">
             <h2 className="max-w-4xl font-editorial text-[40px] font-light leading-[1.02] tracking-[-.055em] md:text-6xl lg:text-7xl" data-testid="text-hero-title">
              A town where everyone knows your name.
          </h2>
             <p className="mt-7 max-w-xl text-[12px] font-normal leading-relaxed text-white/90 md:text-[13px]">
               From town events and restaurant specials to new openings, find what&apos;s happening in Chappaqua and be part of the community.
          </p>
            <button type="button" onClick={onToday} className="mt-8 w-full max-w-[270px] rounded-full bg-[#ed7e32] px-8 py-4 text-[11px] font-medium text-white transition-transform hover:scale-[1.025] focus:outline-none focus:ring-2 focus:ring-white" data-testid="button-happening-today">happening today</button>
        </div>
       </section>
      )}
    </>
  );
}
