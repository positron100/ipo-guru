import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getIpo, getIpoDetail } from "@/lib/ipo-data";
import { deriveIpo, referencePrice } from "@/lib/gmp";
import { breadcrumbLd, ipoMetadata, STATUS_LABEL } from "@/lib/seo";
import { crore, dateOnly, dateTimeIST, rupee, signedRupee, times } from "@/lib/format";
import { siteUrl } from "@/lib/site";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { JsonLd } from "@/components/JsonLd";
import { Unavailable } from "@/components/Unavailable";
import { GmpChart } from "@/components/GmpChart";
import { GmpHero } from "@/components/GmpHero";
import { Metric } from "@/components/Metric";
import { Timeline } from "@/components/Timeline";
import { SubscriptionSection } from "@/components/subscription/SubscriptionSection";
import { buildSubscription } from "@/lib/subscription";
import { Disclaimer, Empty, Section, StatusBadge } from "@/components/ui";
import { GlassPanel } from "@/components/glass/GlassStatic";
import { PctPill, gmpText } from "@/components/Gmp";
import { CardItem, CardPop, CardStagger } from "@/components/motion/CardStagger";
import type { Ipo } from "@/lib/types";
import { Odometer } from "@/components/Odometer";

// Details read the same cached collection at request time. Pre-rendering every
// IPO would invoke the rate-limited upstream concurrently during builds.
export const revalidate = 0;

type Props = { params: Promise<{ slug: string }> };

/**
 * Build no provider-dependent pages. The free plan allows one request per minute,
 * while static-generation workers do not share an in-flight request. Detail pages
 * still render on demand from the collection fetch cached by the provider.
 */
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const found = await getIpo(slug);
    return found ? ipoMetadata(found.ipo) : { robots: { index: false } };
  } catch {
    return { title: "IPO data temporarily unavailable", robots: { index: false } }; // body shows <Unavailable />
  }
}

function summary(i: Ipo): string {
  const board = i.board === "SME" ? "an SME" : i.board === "MAINBOARD" ? "a mainboard" : "an";
  const bits = [`${i.name} is ${board} IPO. Its status is ${STATUS_LABEL[i.status].toLowerCase()}.`];
  if (i.dates.open && i.dates.close) bits.push(`Bidding runs from ${dateOnly(i.dates.open)} to ${dateOnly(i.dates.close)}.`);
  if (i.priceBand.max !== null) {
    const band = i.priceBand.min !== null && i.priceBand.min !== i.priceBand.max ? `${rupee(i.priceBand.min)} to ${rupee(i.priceBand.max)}` : rupee(i.priceBand.max);
    bits.push(`The price band is ${band} per share${i.lotSize ? `, with a lot of ${i.lotSize} shares` : ""}.`);
  }
  if (i.issueSizeCr !== null) bits.push(`The issue size is ${crore(i.issueSizeCr)}.`);
  if (i.dates.listing) bits.push(`${i.status === "listed" ? "It listed" : "Listing is expected"} on ${dateOnly(i.dates.listing)}.`);
  return bits.join(" ");
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  let found;
  try {
    found = await getIpoDetail(slug);
  } catch {
    return <Unavailable />; // only reachable with a cold data cache; metadata marks this noindex
  }
  if (!found) notFound();
  const { ipo, fetchedAt } = found;
  const d = deriveIpo(ipo);
  const reference = ipo.listing.issuePrice !== null ? "final issue price" : "upper price band";
  const gmp = ipo.gmp?.value ?? null;
  const gmpUpdatedAt = ipo.gmp?.updatedAt ?? null;
  const board = ipo.board === "SME" ? "SME" : ipo.board === "MAINBOARD" ? "Mainboard" : null;

  const timeline = [
    { label: "Opens", date: ipo.dates.open }, { label: "Closes", date: ipo.dates.close }, { label: "Allotment", date: ipo.dates.allotment },
    { label: "Refunds", date: ipo.dates.refund }, { label: "Credit to demat", date: ipo.dates.demat }, { label: "Listing", date: ipo.dates.listing },
  ] as const;

  const faq: { q: string; a: string }[] = [];
  if (ipo.priceBand.max !== null)
    faq.push({ q: `What is the ${ipo.name} IPO price band?`, a: `The upper end of the price band is ${rupee(ipo.priceBand.max)} per share${ipo.priceBand.min !== null && ipo.priceBand.min !== ipo.priceBand.max ? ` and the lower end is ${rupee(ipo.priceBand.min)}` : ""}.` });
  if (d.minInvestment !== null)
    faq.push({ q: `What is the minimum investment for the ${ipo.name} IPO?`, a: `The minimum application is ${ipo.minimumApplicationShares ?? ipo.lotSize} shares, which at the ${reference} comes to ${rupee(d.minInvestment)}.` });
  if (ipo.dates.open && ipo.dates.close)
    faq.push({ q: `When does the ${ipo.name} IPO open and close?`, a: `Subscription opens on ${dateOnly(ipo.dates.open)} and closes on ${dateOnly(ipo.dates.close)}.` });
  if (ipo.dates.listing)
    faq.push({ q: `When is the ${ipo.name} listing date?`, a: `The listing date is ${dateOnly(ipo.dates.listing)}.` });
  if (d.estListingPrice !== null)
    faq.push({ q: `How is the estimated listing price calculated?`, a: `We add the reported GMP (${signedRupee(gmp)}) to the ${reference} (${rupee(referencePrice(ipo))}), giving ${rupee(d.estListingPrice)} as an unofficial estimate.` });

  const bandLabel =
    ipo.priceBand.max === null ? null
    : ipo.priceBand.min !== null && ipo.priceBand.min !== ipo.priceBand.max ? `${rupee(ipo.priceBand.min)} – ${rupee(ipo.priceBand.max)}`
    : rupee(ipo.priceBand.max);

  const url = `${siteUrl()}/ipo/${ipo.slug}`;
  return (
    <>
      <JsonLd data={breadcrumbLd(siteUrl(), [{ name: "Home", path: "/" }, { name: "IPO GMP today", path: "/ipo-gmp-today" }, { name: ipo.name, path: `/ipo/${ipo.slug}` }])} />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebPage", name: `${ipo.name} IPO GMP, Price Band, Dates & Status`, url, dateModified: gmpUpdatedAt ?? fetchedAt, inLanguage: "en-IN" }} />
      {faq.length > 0 && (
        <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }} />
      )}

      <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "IPO GMP today", path: "/ipo-gmp-today" }, { name: ipo.name }]} />
      <header className="mt-5">
        <CardStagger gap={0.055}>
          <CardItem tilt={false}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <h1 className="t-h1">{ipo.name} IPO GMP</h1>
              <StatusBadge status={ipo.status} />
              {board && <span className="t-caption rounded-full border border-line px-2.5 py-1">{board}</span>}
            </div>
          </CardItem>
          <CardItem tilt={false}>
            <p className="t-small mt-3 text-faint">
              Data fetched: <time dateTime={fetchedAt}>{dateTimeIST(fetchedAt)}</time>
              {gmpUpdatedAt && <> · GMP updated: <time dateTime={gmpUpdatedAt}>{dateTimeIST(gmpUpdatedAt)}</time></>}
            </p>
          </CardItem>
          <CardItem tilt={false}>
            <p className="t-body mt-4 max-w-4xl text-base sm:mt-5 sm:text-lg">{summary(ipo)}</p>
          </CardItem>
        </CardStagger>
      </header>

      <CardStagger delay={0.06} gap={0.06} className="mt-8 grid gap-3 sm:mt-10 sm:gap-5 sm:grid-cols-6 lg:mt-14 lg:grid-cols-12 lg:gap-6">
        <CardItem className="sm:col-span-6 lg:col-span-5">
          <Metric label="Price band" icon="tag" size="lg" value={bandLabel} sub="per share" />
        </CardItem>
        <CardItem className="sm:col-span-3 lg:col-span-3">
          <Metric label="Lot size" icon="layers" value={ipo.lotSize !== null ? `${ipo.lotSize} shares` : null} sub={d.minInvestment !== null ? `Min. ${rupee(d.minInvestment)}` : null} />
        </CardItem>
        <CardItem className="sm:col-span-3 lg:col-span-4">
          <Metric label="Issue size" icon="pie" value={crore(ipo.issueSizeCr)} sub={ipo.freshIssueCr !== null ? `Fresh ${crore(ipo.freshIssueCr)}` : null} />
        </CardItem>
      </CardStagger>

      <div className="mt-6"><Disclaimer /></div>

      <Section title="Grey-market premium (unofficial)">
        {gmp === null ? (
          <Empty>
            {ipo.status === "upcoming" || ipo.status === "open"
              ? "No GMP has been reported for this IPO yet. It is shown as unavailable, not as zero."
              : "No GMP is available for this IPO. It is shown as unavailable, not as zero."}
          </Empty>
        ) : (
          <CardPop inView tilt>
            <GmpHero ipo={ipo} />
          </CardPop>
        )}
      </Section>

      <div className={ipo.history && ipo.history.length > 0 ? "xl:grid xl:grid-cols-2 xl:gap-x-12" : ""}>
      {/* Rendered only when history is populated (Standard plan, not enabled on the Free MVP). */}
      {ipo.history && ipo.history.length > 0 && (
        <Section title="GMP history">
          <CardPop inView>
          <GlassPanel className="space-y-5 p-4 sm:space-y-6 sm:p-8">
            <p className="t-small text-faint">Unofficial grey-market readings reported by {ipo.gmp?.source ?? ipo.history[0]?.source ?? "the data provider"}; not exchange data.</p>
            <GmpChart points={ipo.history} />
            <details className="group border-t border-line pt-4">
              <summary className="hit-text t-small cursor-pointer select-none font-medium text-muted transition-colors hover:text-fg">Show readings as a table</summary>
              <table className="mt-3 w-full max-w-md text-left text-sm">
                <thead><tr className="border-b border-line"><th scope="col" className="t-caption py-2">Date</th><th scope="col" className="t-caption py-2 text-right">GMP (₹/share)</th></tr></thead>
                <tbody>
                  {ipo.history.map((p) => (
                    <tr key={p.observedAt} className="border-b border-line last:border-0">
                      <td className="py-2">{dateOnly(p.observedAt)}</td>
                      <td className="num py-2 text-right">{gmpText(p.gmp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </GlassPanel>
          </CardPop>
        </Section>
      )}

      <Section title="Issue details">
        <div className="@container"><CardStagger inView className="grid grid-cols-2 gap-3 sm:gap-4 @xl:grid-cols-3 @4xl:grid-cols-4">
          <CardItem><Metric size="sm" label="Upper price band" value={rupee(ipo.priceBand.max)} /></CardItem>
          <CardItem><Metric size="sm" label="Lower price band" value={rupee(ipo.priceBand.min)} /></CardItem>
          <CardItem><Metric size="sm" label="Fresh issue" value={crore(ipo.freshIssueCr)} /></CardItem>
          <CardItem><Metric size="sm" label="Offer for sale" value={ipo.offerForSale ? (ipo.offerForSale.cr !== null ? crore(ipo.offerForSale.cr) : ipo.offerForSale.raw) : null} /></CardItem>
          <CardItem><Metric size="sm" label="Listing on" value={ipo.listingExchange} /></CardItem>
          <CardItem><Metric size="sm" label="Minimum investment" value={rupee(d.minInvestment)} sub={ipo.minimumApplicationShares ? `${ipo.minimumApplicationShares.toLocaleString("en-IN")} shares per minimum application` : null} /></CardItem>
          <CardItem><Metric size="sm" label="Board" value={board} /></CardItem>
          <CardItem><Metric size="sm" label="Issue size" value={crore(ipo.issueSizeCr)} /></CardItem>
        </CardStagger></div>
        <p className="t-small mt-4 text-faint">Minimum investment = {reference} × minimum application shares.</p>
      </Section>

      </div>

      <Section title="Timeline">
        <Timeline stages={timeline} />
      </Section>

      <Section title="Subscription" note="Investor demand across the issue." className="subscription-scroll">
        {ipo.subscription && buildSubscription(ipo.subscription) ? (
          <SubscriptionSection data={ipo.subscription} />
        ) : ipo.subscriptionTotalX !== null ? (
          <CardPop inView>
          <GlassPanel className="flex items-baseline gap-3 p-4 sm:p-6">
            <span className="t-metric text-2xl sm:text-3xl"><Odometer value={times(ipo.subscriptionTotalX)!} /></span>
            <span className="t-body">overall subscription. A category-wise breakdown is not available.</span>
          </GlassPanel>
          </CardPop>
        ) : (
          <Empty>Subscription figures have not been reported for this IPO.</Empty>
        )}
      </Section>

      {ipo.status === "listed" && (
        <Section title="Listing outcome">
          {ipo.listing.listingPrice !== null ? (
            <CardPop inView>
              <GlassPanel className="grid gap-4 p-5 sm:grid-cols-3 sm:gap-6 sm:p-6">
                <Out label="Final issue price" value={rupee(ipo.listing.issuePrice)} />
                <Out label="Listing price" value={rupee(ipo.listing.listingPrice)} />
                <div>
                  <div className="t-caption">Listing gain</div>
                  <div className="mt-2"><PctPill value={ipo.listing.gainPct} still className="!px-3 !py-1.5 !text-lg" />{ipo.listing.gainPct === null && <span className="text-faint">Not available</span>}</div>
                </div>
              </GlassPanel>
            </CardPop>
          ) : <Empty>The listing price has not been reported for this IPO.</Empty>}
        </Section>
      )}

      {faq.length > 0 && (
        <Section title="Quick answers">
          <CardStagger inView gap={0.055} className="grid items-start gap-3 lg:grid-cols-2 lg:gap-4">
            {faq.map((f) => (
              <CardItem key={f.q} tilt={false}>
                <details className="glass glass-card group transition-colors open:bg-[var(--surface-hover)]">
                  <summary className="group flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-4 text-[0.9375rem] font-medium sm:px-6 sm:py-5 sm:text-base [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-line text-muted transition-transform duration-300 group-hover:scale-110 group-open:rotate-45">+</span>
                  </summary>
                  <p className="t-body px-4 pb-4 text-[0.875rem] sm:px-6 sm:pb-5 sm:text-[1rem]">{f.a}</p>
                </details>
              </CardItem>
            ))}
          </CardStagger>
        </Section>
      )}
    </>
  );
}

const Out = ({ label, value }: { label: string; value: string | null }) => (
  <div>
    <div className="t-caption">{label}</div>
    <div className="t-metric mt-2 text-2xl sm:text-3xl">{value === null ? <span className="text-base font-normal text-faint">Not available</span> : <Odometer value={value} />}</div>
  </div>
);
