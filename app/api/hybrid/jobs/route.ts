// Hybrid Wallet updates follow staff actions. Retire the former scheduled sender.
export async function POST() {
  return new Response(null, { status: 410 });
}
