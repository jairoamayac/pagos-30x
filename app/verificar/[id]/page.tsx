import VerifyScreen from "@/src/ui/screens/VerifyScreen";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VerifyScreen id={id} />;
}
