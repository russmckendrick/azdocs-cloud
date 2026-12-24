import { statSync } from "node:fs";

/** A file in public/contoso, with the words a download link needs. */
export function download(file: string) {
  const { size } = statSync("public/contoso/" + file);
  return {
    href: "/contoso/" + file,
    extension: file.split(".").pop()!.toUpperCase(),
    bytes:
      size >= 1_000_000
        ? (size / 1_000_000).toFixed(1) + " MB"
        : Math.ceil(size / 1_000) + " KB",
  };
}
