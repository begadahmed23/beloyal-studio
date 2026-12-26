export function isBebo(cafe: { businessType: string; slug: string }) {
  return cafe.businessType === "BARBERSHOP" && ["bebo", "bebo-barbershop", "bebo-barber-shop"].includes(cafe.slug);
}
