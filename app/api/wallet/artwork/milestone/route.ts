import sharp from "sharp";
import { milestoneStrip } from "@/lib/business/milestone";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  let svg: string;
  try {
    svg = milestoneStrip(
      Number(q.get("s")),
      Number(q.get("t")),
      Number(q.get("a")),
      q.get("l") ?? "",
      q.get("u") === "1",
      undefined, q.get("phone")==="1",
    );
  } catch {
    return new Response(null, { status: 400 });
  }
  const image = await sharp(Buffer.from(svg))
    .resize(1000, 400, { fit: "contain", background: "#050505" })
    .png()
    .toBuffer();
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public,max-age=86400",
    },
  });
}
