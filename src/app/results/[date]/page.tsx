import { ResultsView } from "./ResultsView";

export default async function ResultsPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  return <ResultsView date={date} />;
}
