import { Check, Clock, Home, Plus, Users } from "lucide-react";

export function PhoneMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[320px]">
      {/* soft glow behind the phone */}
      <div
        aria-hidden="true"
        className="absolute -inset-8 -z-10 rounded-full bg-mint/50 blur-3xl"
      />

      <div className="rounded-[2.4rem] border border-charcoal/10 bg-charcoal p-2 shadow-[0_30px_60px_-25px_rgba(17,82,63,0.45)]">
        <div className="overflow-hidden rounded-[2rem] bg-[#f8fbf9]">
          {/* app header */}
          <div className="flex items-center justify-between border-b border-border bg-white px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-forest">
                <svg viewBox="0 0 32 32" fill="none" className="h-4 w-4" aria-hidden="true">
                  <path
                    d="M7 10C7 8.34315 8.34315 7 10 7H22C23.6569 7 25 8.34315 25 10V18C25 19.6569 23.6569 21 22 21H14L9 25.5V21H10C8.34315 21 7 19.6569 7 18V10Z"
                    fill="#BDE8D3"
                  />
                  <path
                    d="M11.5 14.2L14.5 17.2L20.5 11.2"
                    stroke="#176B52"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="font-heading text-xs font-bold tracking-tight text-charcoal">
                REKORA
              </span>
            </div>
            <span className="rounded-full bg-mint-soft px-2 py-0.5 text-[9px] font-semibold text-forest">
              Local preview
            </span>
          </div>

          <div className="space-y-3 px-3 py-3">
            {/* hero balance card */}
            <div className="rounded-2xl bg-forest p-3.5 text-white">
              <p className="text-[9px] font-medium text-mint">
                Your business, in good hands
              </p>
              <p className="mt-1 font-heading text-lg font-bold tracking-tight">
                ₦15,000 still to collect
              </p>
              <p className="mt-1 text-[10px] leading-snug text-mint/95">
                Across 2 open sales. You don&apos;t have to keep everything in
                your head.
              </p>
              <div className="mt-3 flex gap-1.5">
                <span className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-white py-2 text-[10px] font-bold text-forest">
                  <Plus className="h-3 w-3 stroke-[2.5]" /> Record a sale
                </span>
                <span className="flex items-center justify-center gap-1 rounded-lg border border-white/25 bg-forest-dark/40 px-2.5 py-2 text-[10px] font-semibold text-white">
                  <Clock className="h-3 w-3" /> Owing (2)
                </span>
              </div>
            </div>

            {/* quick stats */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-border bg-white p-2.5">
                <p className="text-[9px] font-medium text-muted">Customers</p>
                <p className="font-heading text-sm font-bold text-charcoal">24</p>
              </div>
              <div className="rounded-xl border border-border bg-white p-2.5">
                <p className="text-[9px] font-medium text-muted">Recorded this month</p>
                <p className="font-heading text-sm font-bold text-charcoal">₦248,500</p>
              </div>
            </div>

            {/* recent sales */}
            <div className="rounded-xl border border-border bg-white">
              <div className="flex items-center justify-between border-b border-border px-2.5 py-2">
                <p className="text-[10px] font-semibold text-charcoal">Recent sales</p>
                <p className="text-[9px] font-medium text-forest">See all</p>
              </div>
              <div className="divide-y divide-border">
                <div className="flex items-center justify-between px-2.5 py-2">
                  <div>
                    <p className="text-[10px] font-semibold text-charcoal">Ada Obi</p>
                    <p className="text-[9px] text-muted">3 shirts · Today</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-charcoal">₦45,000</p>
                    <span className="rounded-full bg-cream px-1.5 py-0.5 text-[8px] font-semibold text-charcoal">
                      ₦15,000 left
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between px-2.5 py-2">
                  <div>
                    <p className="text-[10px] font-semibold text-charcoal">Chidi Nwosu</p>
                    <p className="text-[9px] text-muted">2 bags · Yesterday</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-charcoal">₦12,000</p>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-mint-soft px-1.5 py-0.5 text-[8px] font-semibold text-forest">
                      <Check className="h-2 w-2 stroke-[3]" /> Paid
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* bottom nav */}
          <div className="grid grid-cols-4 border-t border-border bg-white px-2 pb-3 pt-2 text-muted">
            {[
              { icon: Home, label: "Home", active: true },
              { icon: Plus, label: "Record" },
              { icon: Clock, label: "Owing" },
              { icon: Users, label: "Customers" },
            ].map(({ icon: Icon, label, active }) => (
              <div
                key={label}
                className={`flex flex-col items-center gap-0.5 text-[8px] font-medium ${
                  active ? "text-forest" : ""
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* floating cards */}
      <div className="absolute -left-4 top-24 hidden rounded-xl border border-border bg-white px-3 py-2 shadow-lg sm:block">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mint-soft">
            <Check className="h-3.5 w-3.5 stroke-[3] text-forest" />
          </span>
          <div>
            <p className="text-[10px] font-bold text-charcoal">₦30,000 received</p>
            <p className="text-[9px] text-muted">Transfer · just now</p>
          </div>
        </div>
      </div>

      <div className="absolute -right-5 bottom-16 hidden rounded-xl border border-border bg-white px-3 py-2 shadow-lg sm:block">
        <p className="text-[9px] font-medium text-muted">Balance updated</p>
        <p className="font-heading text-sm font-bold text-charcoal">₦0 left</p>
        <p className="text-[9px] font-semibold text-forest">Paid in full</p>
      </div>
    </div>
  );
}
