/** Home screen before the first dive is ever published. */
export function NoDive() {
  return (
    <section className="flex flex-col items-center gap-5 pt-6 text-center">
      <h1 className="text-2xl font-medium leading-tight text-heading">No dive yet. Check back soon.</h1>
    </section>
  );
}
