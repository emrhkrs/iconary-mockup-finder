import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { supabaseAdmin as db } from "@/lib/supabaseAdmin";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const reply = (data: object, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => reply({ error }, status);
export async function POST(req: NextRequest) {
  if (
    req.headers.get("origin") !== req.nextUrl.origin ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return fail("Invalid request", 403);
  try {
    const body = await req.json();
    const ip =
      req.headers.get("x-vercel-forwarded-for") ||
      req.headers.get("x-forwarded-for")?.split(",")[0] ||
      "local";
    const access = body.action === "unlock";
    const { data: ok, error } = await db.rpc("video_limit", {
      client: hash((access ? "viewer" : "admin") + ip),
    });
    if (error) throw error;
    if (!ok) return fail("Please try again in five minutes.", 429);
    if (access) {
      const code = String(body.code).trim().toUpperCase();
      const cookie = req.cookies.get("iconary_device")?.value;
      const device =
        cookie && /^[a-f0-9]{64}$/.test(cookie)
          ? cookie
          : randomBytes(32).toString("hex");
      const { data: path, error } = await db.rpc("video_unlock", {
        code_digest: hash(code),
        device_digest: hash(device),
      });
      if (error) throw error;
      if (!path) return fail("Invalid or inactive code.", 403);
      if (path === "LIMIT")
        return fail("Browser limit reached. Contact Iconary for a reset.", 403);
      const { data, error: signError } = await db.storage
        .from("video-mockups")
        .createSignedUrl(path, 60);
      if (signError) throw signError;
      const res = reply({ url: data.signedUrl });
      res.cookies.set("iconary_device", device, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/api/video",
        maxAge: 31536000,
      });
      return res;
    }
    const secret = process.env.ADMIN_PASSWORD;
    if (
      !secret ||
      !timingSafeEqual(
        Buffer.from(hash(secret)),
        Buffer.from(hash(String(body.password || ""))),
      )
    )
      return fail("Invalid password", 403);
    const codes = db.from("video_access_codes");
    if (body.action === "list") {
      const videos = await db
        .from("video_mockups")
        .select("id,video_id,title,settings")
        .eq("is_active", true)
        .order("video_id");
      const rows = await codes
        .select(
          "id,order_number,code_last_four,video_id,is_active,usage_count,video_devices(count)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (videos.error || rows.error) throw Error();
      return reply({ videos: videos.data.map(v => v.video_id === "V001" ? { ...v, title: "White Oversized T-Shirt" } : v), rows: rows.data });
    }
    if (body.action === "register") {
      const id = String(body.slug).trim().toUpperCase(),
        title = String(body.title || "").trim();
      if (!/^V[0-9]{3,8}$/.test(id) || !title || title.length > 100)
        return fail("Provide V001 style ID and title.");
      const bucket = db.storage.from("video-mockups");
      const check = await db.storage.getBucket("video-mockups");
      if (check.error || check.data.public)
        return fail("Private bucket required.");
      const files = await bucket.list(id);
      if (!files.data?.some((f) => f.name === "editor.html"))
        return fail("Upload " + id + "/editor.html first.");
      const { error } = await db.from("video_mockups").insert({
        video_id: id,
        title,
        video_path: id + "/editor.html",
        tracking_path: id + "/editor.html",
        settings: { format: "embedded" },
      });
      if (error) return fail("Registration failed. Check video ID.");
      return reply({ ok: true });
    }
    if (body.action === "preview") {
      const { data: video, error } = await db
        .from("video_mockups")
        .select("id,video_id,settings")
        .eq("id", body.video)
        .eq("is_active", true)
        .single();
      if (error || !video) return fail("Unknown video");
      const input = String(body.listing || "").trim();
      const listing = /^\d{5,15}$/.test(input)
        ? input
        : input.match(
            /^https:\/\/(?:www\.)?etsy\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?listing\/(\d{5,15})(?:[/?#]|$)/i,
          )?.[1];
      if (input && !listing)
        return fail("Enter an Etsy listing URL or numeric ID.");
      const settings = { ...video.settings, listing: listing || null };
      if (body.preview) {
        const bytes = Buffer.from(body.preview, "base64");
        if (bytes.length > 3000000 || bytes.toString("ascii", 4, 8) !== "ftyp")
          return fail("Use an MP4 up to 3 MB.");
        const path =
          "gallery/" +
          video.video_id +
          "-" +
          randomBytes(12).toString("hex") +
          ".mp4";
        const result = await db.storage
          .from("video-mockups")
          .upload(path, bytes, { contentType: "video/mp4", upsert: false });
        if (result.error) return fail("Preview upload failed.");
        settings.previewPath = path;
      }
      if (!settings.previewPath && video.video_id !== "V001")
        return fail("Upload a printed preview first.");
      const saved = await db
        .from("video_mockups")
        .update({ settings })
        .eq("id", video.id);
      if (saved.error) throw saved.error;
      return reply({ ok: true });
    }
    if (body.action === "issue") {
      const order = String(body.order || "").trim();
      if (!/^\d{1,30}$/.test(order))
        return fail("Enter a numeric Etsy order number.");
      const code =
        "ICN-" +
        randomBytes(12).toString("hex").toUpperCase().match(/.{4}/g)!.join("-");
      const { error } = await codes.insert({
        order_number: order,
        video_id: body.video,
        code_hash: hash(code),
        code_last_four: code.slice(-4),
      });
      if (error?.code === "23505")
        return fail("Active code exists. Revoke it before replacing.");
      if (error) throw error;
      return reply({ code });
    }
    if (body.action === "reset" || body.action === "revoke") {
      const { error } =
        body.action === "reset"
          ? await db
              .from("video_devices")
              .delete()
              .eq("access_code_id", body.id)
          : await codes
              .update({
                is_active: false,
                revoked_at: new Date().toISOString(),
              })
              .eq("id", body.id);
      if (error) throw error;
      return reply({ ok: true });
    }
    return fail("Unknown action");
  } catch {
    return fail("Service unavailable. Check video setup.", 503);
  }
}
