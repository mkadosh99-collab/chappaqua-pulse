interface ChamberSectionProps {
  onViewMembers?: () => void;
}

export function ChamberSection({ onViewMembers }: ChamberSectionProps) {
  return (
    <div id="chamber" className="py-8 scroll-mt-24" data-testid="section-chamber">
      <div className="pb-7">
        <p className="font-utility text-[10px] uppercase tracking-[.17em] text-secondary mb-2">Local business</p>
        <h2 className="font-editorial text-3xl md:text-4xl font-bold tracking-tight mb-2">
          Chappaqua-Millwood Chamber of Commerce
        </h2>
        <p className="text-muted-foreground max-w-2xl">
          The Chamber&apos;s home on Chappaqua Pulse is coming soon. In the meantime, browse the businesses in town,
          including Chamber members, under Retailers.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onViewMembers}
          className="rounded-full bg-[#ed7e32] px-6 py-3 text-[12px] font-medium text-white transition-transform hover:scale-[1.025] focus:outline-none focus:ring-2 focus:ring-[#ed7e32]/40"
          data-testid="button-chamber-view-members"
        >
          View local businesses
        </button>
      </div>
    </div>
  );
}
