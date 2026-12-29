import type { Metadata } from "next";
import { PilotPage } from "./PilotPage";

export const metadata: Metadata = {
  title: "Your Axon pilot",
  description: "Mark Axon's answers and say what you think.",
  // The address is the only key to this page, so it must not reach a search engine or another site.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PilotPage token={token} />;
}
