import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ROOT, readMediaOnly } from "@/features/content/store";

/** Where a tour's phone originals go (git-ignored). */
export const rawDir = (slug: string) => path.join(ROOT, "raw", slug);

const SAFE_NAME = /[^A-Za-z0-9._ -]+/g;
const MEDIA_EXT = /\.(jpe?g|png|webp|heic|heif|mp4|mov|m4v|3gp|webm|mkv)$/i;

/** Saves uploaded files into raw/<slug>/, keeping their names. */
export async function saveUploads(slug: string, files: File[]) {
  const dir = rawDir(slug);
  await fs.mkdir(dir, { recursive: true });
  const saved: string[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    const name = path
      .basename(file.name)
      .replace(SAFE_NAME, "-")
      .replace(/^\.+/, "")
      .slice(0, 120);
    if (!name || !MEDIA_EXT.test(name)) {
      skipped.push(file.name);
      continue;
    }
    await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
    saved.push(name);
  }
  return { saved, skipped };
}

export type ImportOptions = { only?: string; sweep?: number; cover?: string };

/**
 * Runs scripts/import_media.py and returns its summary plus the
 * updated media list. Python and Pillow must be installed.
 */
export async function runImporter(slug: string, opts: ImportOptions = {}) {
  const args = [path.join(ROOT, "scripts", "import_media.py"), slug];
  if (opts.cover) args.push("--cover", opts.cover);
  if (opts.only) args.push("--only", opts.only);
  if (opts.sweep !== undefined) args.push("--sweep", String(opts.sweep));

  const python = process.env.PYTHON || "python3";
  const { code, stdout, stderr } = await new Promise<{
    code: number | null;
    stdout: string;
    stderr: string;
  }>((resolve) => {
    const child = spawn(python, args, { cwd: ROOT });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => resolve({ code: -1, stdout: "", stderr: String(e) }));
    child.on("close", (c) => resolve({ code: c, stdout: out, stderr: err }));
  });

  if (code !== 0) {
    const last = stderr.trim().split("\n").filter(Boolean).at(-1) ?? "";
    const hint = /No module named|ENOENT|not found/.test(stderr)
      ? " Run: pip install -r scripts/requirements.txt"
      : "";
    throw new Error((last || `Importer failed (exit ${code}).`) + hint);
  }
  let summary: unknown = null;
  try {
    summary = JSON.parse(stdout);
  } catch {
    summary = { note: stdout.trim() };
  }
  return { summary, media: await readMediaOnly(slug) };
}
