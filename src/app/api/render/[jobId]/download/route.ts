import fs from "node:fs";
import fsp from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { getJob, jobOutputPath } from "@/lib/server/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/render/[jobId]/download — the finished MP4. */
export async function GET(
  request: NextRequest,
  { params }: { params: { jobId: string } },
): Promise<Response> {
  const job = await getJob(params.jobId);
  if (!job) return NextResponse.json({ error: "job not found" }, { status: 404 });
  if (job.status !== "done") {
    return NextResponse.json({ error: `job is ${job.status}` }, { status: 409 });
  }

  const filePath = jobOutputPath(params.jobId);
  let stat: fs.Stats;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return NextResponse.json({ error: "output file missing" }, { status: 404 });
  }

  const inline = request.nextUrl.searchParams.get("inline") === "1";
  const stream = fs.createReadStream(filePath);
  const webStream = new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on("data", (chunk) => controller.enqueue(new Uint8Array(chunk as Buffer)));
      stream.on("end", () => controller.close());
      stream.on("error", (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });

  return new Response(webStream, {
    status: 200,
    headers: {
      "content-type": "video/mp4",
      "content-length": String(stat.size),
      "content-disposition": inline
        ? "inline"
        : `attachment; filename="insta-feed-${params.jobId}.mp4"`,
    },
  });
}
