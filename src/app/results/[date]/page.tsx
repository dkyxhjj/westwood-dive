import { ResultsView } from "./ResultsView";

/** /results/{dive number} */
export default async function ResultsPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  return <ResultsView dive={date} />;
}
