import RedeemCard from "@/components/RedeemCard";

export default function RedeemPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 pb-20 pt-6 text-center sm:px-6">
      <h1 className="text-3xl font-bold sm:text-4xl">Redeem Activation Key</h1>
      <p className="text-sm text-[#A5B5A9]">
        Enter your 16-character alphanumeric key below to unlock and deliver your product immediately.
      </p>
      <RedeemCard />
    </main>
  );
}
