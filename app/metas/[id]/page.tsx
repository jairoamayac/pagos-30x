import GoalScreen from "@/src/ui/screens/GoalScreen";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GoalScreen id={id} />;
}
