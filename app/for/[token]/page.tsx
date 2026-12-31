import type { Metadata } from "next";
import { CompanyPage } from "./CompanyPage";

export const metadata: Metadata = {
  title: "Axon for your team",
  description:
    "A two-minute video about your work, an Axon demo that fits it, and answers to your questions.",
  // The address is the only key to this page, so it must not reach a search engine or another site.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  return <CompanyPage token={token} preview={"preview" in (await searchParams)} />;
}
