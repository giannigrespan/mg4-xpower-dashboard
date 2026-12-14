import type { Metadata } from "next";
import { MonthView } from "@/components/month-view";
import { formatMonth } from "@/lib/format";
import { isMonthKey } from "@/lib/month";

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const { month } = await params;
  if (!isMonthKey(month)) return { title: "Mese non valido · MG4 XPOWER" };
  const label = formatMonth(month);
  return { title: `${label.charAt(0).toUpperCase()}${label.slice(1)} · MG4 XPOWER` };
}

export default async function Page({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  return <MonthView month={month} />;
}
