import Link from "next/link";
import { ReactNode } from "react";

const nav = [
  { href: "/", label: "Match Center" },
  { href: "/basket/prematch-bets", label: "Prematch Bets" },
  { href: "/live", label: "Live" },
  { href: "/signals", label: "Signals" },
  { href: "/performance", label: "Stats" },
  { href: "/edge-atlas", label: "Edge Atlas" },
  { href: "/alerts", label: "Alerts" }
];

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="appShell">
      <header className="topbar">
        <Link href="/" className="brand">
          <span className="brandMark">P</span>
          <span>
            <strong>PER100</strong>
            <small>Basketball Intelligence</small>
          </span>
        </Link>
        <nav className="desktopNav">
          {nav.map((item) => (
            <Link href={item.href} key={item.href}>
              {item.label}
            </Link>
          ))}
          <Link href="/settings">Settings</Link>
        </nav>
      </header>
      <main>{children}</main>
      <nav className="bottomNav" aria-label="Mobile navigation">
        {nav.map((item) => (
          <Link href={item.href} key={item.href}>
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
