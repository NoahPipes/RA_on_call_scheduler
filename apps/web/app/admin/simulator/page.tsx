import { SimulatorForm } from './SimulatorForm';

export default function SimulatorPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Simulator</h1>
      <p className="text-slate-600">
        Test the scheduler with fake RAs before real use. <b>Quick report</b> runs everything in your browser and saves nothing.{' '}
        <b>Create sandbox term</b> makes a practice term filled with fake RAs (who can never sign in or get email) so you can try the
        Submissions, Comments, Generate and Results pages. Delete it from its Settings tab when you&apos;re done.
      </p>
      <SimulatorForm />
    </div>
  );
}
